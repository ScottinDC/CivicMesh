import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {createNodeServer} from '../src/federation/http.js';
import {bootstrapStaff,authenticateStaff,staffAction} from '../src/federation/staff.js';
import {catalog} from '../src/app/policy.js';
import {reviewQueue,reviewReceipt} from '../src/federation/receipt-review.js';
import {managePlugin,pluginState} from '../src/app/management.js';
import {appAction,authenticateApp} from '../src/app/api.js';
import {verifyHistory} from '../src/federation/ledger.js';
import {HOLD_MS,REQUEST_MS} from '../src/federation/protocol.js';

function setup(t){
  const root=mkdtempSync(join(tmpdir(),'plugin-'));
  const configs=['desk','owner'].map((id,i)=>loadConfig(initializeOne(root,id,id,19715+i).config));
  const nodes={},wire=[];
  let now=Date.now(),drop;
  function open(c){
    return new FederationNode(c,{clock:()=>now,transport:async(peer,msg)=>{
      wire.push(msg.operation);
      if(drop==='reserve'&&msg.operation==='reserve'){drop=null;throw Error('request lost');}
      const reply=nodes[peer].receive(msg);
      if(drop==='commit'&&msg.operation==='commit'){drop=null;throw Error('reply lost');}
      return reply;
    }});
  }
  for(const c of configs){
    const other=configs.find(v=>v!==c);
    c.peers[other.id]={publicKey:other.publicKey};
    nodes[c.id]=open(c);
  }
  t.after(()=>{for(const node of Object.values(nodes))node.close();rmSync(root,{recursive:true,force:true});});
  const admin=bootstrapStaff(nodes.desk,'Administrator');
  const as=(account,fn)=>nodes.desk.actorContext.run(authenticateStaff(nodes.desk,'Bearer '+account.credential),fn);
  const member=role=>as(admin,()=>staffAction(nodes.desk,{action:'staff-create',role,name:'Test '+role}));
  const coord=member('coordinator'),viewer=member('viewer');
  const action=(c,actor=admin)=>as(actor,()=>managePlugin(nodes.desk,c));
  const grant=(profile,extra={})=>action({action:'plugin-grant',profile,staffId:coord.account.id,
    days:7,scopes:['search','draft','sync','coordinate','activity','report'],peers:['owner'],...extra});
  const client=(id,user=coord)=>(actionName,input={})=>action({action:'plugin-call',id,request:{action:actionName,input}},user);
  async function request(p,extra){
    const {category,unit}=p.resources[0];
    const {id}=grant(p.id,extra);
    const call=client(id);
    const offerId=randomUUID();
    nodes.owner.publishOffer({category,unit,id:offerId,quantity:8,zone:'Alameda',availableFrom:now,
      availableUntil:now+3600000,visibility:'network'});
    await call('sync','owner');
    const [match]=await call('search',{category,unit,quantity:2,zone:'Alameda',from:now,until:now+3600000});
    const input={peer:'owner',offerId,quantity:2,key:randomUUID(),window:{from:match.from,until:match.until}};
    const draft=await call('draft',input);
    return {id:draft.id,grantId:id,input,call,offerId,unit};
  }
  return {nodes,wire,admin,coord,viewer,as,action,grant,client,request,config:configs[0],
    drop:op=>drop=op,advance:ms=>now+=ms,restart:()=>{nodes.desk.close();nodes.desk=open(configs[0]);}};
}

for(const p of catalog)test(p.id+' · assign, prevent duplicate, reconcile without committing, correct, pause and renew',async t=>{
  const n=setup(t);
  const {call,id,input,unit,offerId,grantId}=await n.request(p);
  const duplicate=await call('draft',{...input,key:randomUUID()});
  assert.equal(duplicate.id,id);
  assert.equal(duplicate.existing,true);
  assert.equal(n.nodes.desk.store.count('intents'),1);
  assert.throws(()=>n.client(grantId,n.viewer)('activity'),/unavailable/);
  await assert.rejects(call('status',id),/approval/);
  n.nodes.desk.approveIntent(id);
  await call('coordinate',id);
  n.nodes.owner.approveReservation(id);
  assert.equal((await call('status',id)).status,'held');
  assert.equal(n.wire.at(-1),'status');
  assert.equal(n.wire.includes('commit'),false);
  n.drop('commit');
  assert.equal((await call('coordinate',id)).status,'uncertain');
  n.restart();
  const [unknown]=await call('activity');
  assert.equal(unknown.ownerStatus,'held');
  assert.ok(unknown.holdUntil&&unknown.verifiedAt&&unknown.requestUntil);
  await assert.rejects(call('draft',{...input,key:randomUUID()}),/original/);
  const count=n.wire.length;
  assert.equal((await call('status',id)).status,'committed');
  assert.deepEqual(n.wire.slice(count),['status']);
  const transfer=['goods','food'].includes(p.id);
  const report=(outcome,quantity,extra={})=>call('report',{reservationId:id,unit,eventId:randomUUID(),outcome,quantity,...extra});
  await report(transfer?'collected':'accepted',2);
  const second=await report(transfer?'received':'declined',transfer?1:0,{reason:transfer?'shortage':'other'});
  const [r]=await call('activity');
  assert.ok(r.disputed&&r.history.length===2);
  const queue=()=>n.as(n.admin,()=>reviewQueue(n.nodes.desk));
  const review=(row,decision)=>n.as(n.admin,()=>reviewReceipt(n.nodes.desk,{action:'receipt-review',id,evidence:row.evidence,decision}));
  const [initial]=queue();
  assert.ok(initial.pending);
  assert.throws(()=>n.as(n.coord,()=>reviewQueue(n.nodes.desk)),/permission/);
  review(initial,'needs_partner');
  assert.throws(()=>review(initial,'correction_verified'),/correction/);
  review(initial,'confirmed_difference');
  assert.equal((await call('activity'))[0].review,'confirmed_difference');
  assert.equal(queue()[0].pending,false);
  await report('resolved',2,{reason:'correction',corrects:second.eventId});
  await assert.rejects(report('resolved',1,{reason:'correction',corrects:second.eventId}),/already corrected/);
  assert.throws(()=>review(initial,'confirmed_difference'),/changed/);
  assert.ok(queue()[0].pending&&queue()[0].changed);
  review(queue()[0],'correction_verified');
  const [corrected]=await call('activity');
  assert.equal(corrected.disputed,false);
  assert.equal(corrected.history.length,3);
  assert.equal(n.nodes.owner.used(offerId),2);
  const toggle=enabled=>n.action({action:'plugin-toggle',profile:p.id,enabled});
  toggle(false);
  assert.throws(()=>call('activity'),/unavailable/);
  assert.equal((await n.nodes.desk.act(id,'status')).status,'committed');
  toggle(true);
  n.action({action:'plugin-renew',id:grantId,revision:0,days:14});
  assert.equal((await call('activity'))[0].id,id);
  const download=n.action({action:'plugin-export',profile:p.id});
  assert.equal(download.receipts.length,3);
  assert.equal(download.reviews.length,3);
  assert.ok(download.audit.some(e=>e.action==='app_renewed'));
  assert.doesNotMatch(JSON.stringify(download),/cmapp\.|cmstaff\.|credentialHash/);
  n.action({action:'plugin-revoke',id:grantId});
  assert.throws(()=>call('check'),/unavailable/);
  assert.equal(n.nodes.desk.store.count('intents'),1);
  assert.ok(verifyHistory(n.nodes.desk).sequence);
});

test('lost reserve, elapsed holds and deadlines never silently start a new request',async t=>{
  const n=setup(t);
  const {call,id}=await n.request(catalog[0]);
  n.nodes.desk.approveIntent(id);
  n.drop('reserve');
  assert.equal((await call('coordinate',id)).status,'uncertain');
  assert.equal((await call('status',id)).status,'uncertain');
  assert.equal((await call('coordinate',id)).status,'proposed');
  n.nodes.owner.approveReservation(id);
  await call('status',id);
  n.advance(HOLD_MS+1);
  assert.ok((await call('activity'))[0].elapsed);
  assert.equal((await call('coordinate',id)).status,'expired');
  assert.equal(n.wire.at(-1),'status');
  const draft=await n.request(catalog[1]);
  n.nodes.desk.approveIntent(draft.id);
  n.advance(REQUEST_MS+1);
  assert.ok((await draft.call('activity'))[0].elapsed);
  await assert.rejects(draft.call('coordinate',draft.id),/deadline/);
  assert.equal(n.nodes.owner.store.count('reservations'),1);
  assert.equal(n.wire.includes('commit'),false);
});

test('standalone credentials rotate in place, remain private, expire, and honor pause and revocation',async t=>{
  const n=setup(t),desk=n.nodes.desk;
  const g=n.grant('goods',{staffId:undefined});
  const login=token=>authenticateApp(desk,'Bearer '+token);
  const old=login(g.token);
  const renew={action:'plugin-renew',id:g.id,revision:0,days:1};
  const replacement=n.action(renew);
  assert.throws(()=>n.action(renew),/changed/);
  assert.equal(login(g.token),undefined);
  await assert.rejects(appAction(desk,old,{action:'check',input:{}}));
  assert.equal(login(replacement.token).id,g.id);
  n.action({action:'plugin-toggle',profile:'goods',enabled:false});
  assert.equal(login(replacement.token),undefined);
  n.action({action:'plugin-toggle',profile:'goods',enabled:true});
  assert.doesNotMatch(JSON.stringify(n.as(n.admin,()=>pluginState(desk))),/digest|token|cmapp\.|credentialHash/);
  assert.deepEqual(n.as(n.viewer,()=>pluginState(desk)),{grants:[]});
  n.advance(86400001);
  assert.equal(login(replacement.token),undefined);
  n.action({action:'plugin-revoke',id:g.id});
  assert.throws(()=>n.action({...renew,revision:1}),/changed/);
});

test('desk HTTP onboarding enforces roles, ownership and bundled app routes',async t=>{
  const n=setup(t);
  const {server}=createNodeServer(n.config,{node:n.nodes.desk,oauth:null});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const url='http://127.0.0.1:'+server.address().port;
  async function post(actor,c,code=200){
    const response=await fetch(url+'/dashboard/api',{method:'POST',headers:{Origin:url,Authorization:'Bearer '+actor.credential},body:JSON.stringify(c)});
    assert.equal(response.status,code);
    return (await response.json()).result;
  }
  for(const path of ['plugins.js','plugin-ui.js','plugin.css',...catalog.map(p=>'plugins/'+p.id+'.js')])
    assert.equal((await fetch(url+'/'+path)).status,200,path);
  const c={action:'plugin-grant',profile:'skills',peers:['owner'],staffId:n.viewer.account.id,days:2,scopes:['activity','draft']};
  await post(n.viewer,c,403);
  await post(n.admin,c,400);
  const g=await post(n.admin,{...c,scopes:['activity']});
  assert.equal(g.token,undefined);
  const state=await post(n.viewer,{action:'state'});
  assert.equal(state.plugins.grants[0].launch,true);
  assert.equal(state.plugins.staff,undefined);
  const invoke={action:'plugin-call',id:g.id,request:{action:'activity',input:{}}};
  assert.deepEqual(await post(n.viewer,invoke),[]);
  await post(n.viewer,{...invoke,request:{action:'draft',input:{}}},400);
  await post(n.coord,invoke,400);
  await post(n.admin,{action:'plugin-toggle',profile:'skills',enabled:false});
  await post(n.viewer,invoke,400);
});

const workflowAccess={scopes:['search','draft','sync','coordinate','activity','workflow']};
test('resource checks survive restart, stay local to one grant and retain corrected history',async t=>{
  const n=setup(t);
  const goods=catalog.find(p=>p.id==='goods');
  const {id,call,offerId,input}=await n.request(goods,workflowAccess);
  const other=n.client(n.grant('goods',{...workflowAccess,staffId:n.admin.account.id}).id,n.admin);
  const read=async()=>(await call('activity'))[0].workflow;
  const save=(revision,step,fields={})=>call('workflow',{reservationId:id,version:1,revision,step,...fields});
  const plan={checked:true,window:input.window};
  assert.equal((await read()).step,'prepare');
  await assert.rejects(save(0,'prepare',{option:'dock',notes:'private'}));
  await assert.rejects(save(0,'prepare',{option:'lift'}),/option/);
  await assert.rejects(other('workflow',{reservationId:id,version:1,revision:0,step:'prepare',option:'dock'}),/denied/i);
  assert.deepEqual(await other('activity'),[]);
  await save(0,'prepare',{option:'dock'});
  await assert.rejects(save(0,'block',{reason:'other'}),/changed/);
  await assert.rejects(save(1,'plan',plan),/commitment/);
  await save(1,'block',{reason:'resource'});
  await assert.rejects(save(2,'plan',plan),/current workflow/);
  n.restart();
  assert.equal((await read()).blocker,'resource');
  await save(2,'resume');
  n.nodes.desk.approveIntent(id);
  await call('coordinate',id);
  n.nodes.owner.approveReservation(id);
  n.drop('commit');
  await call('coordinate',id);
  await assert.rejects(save(3,'plan',plan),/owner status/);
  await call('status',id);
  const before=n.wire.length;
  await assert.rejects(save(3,'plan',{...plan,checked:false}));
  await assert.rejects(save(3,'plan',{...plan,window:{...input.window,until:input.window.until+1}}),/inside/);
  await save(3,'plan',{...plan,window:{...input.window,from:input.window.from+5000}});
  await assert.rejects(save(4,'count',{quantity:2}),/window starts/);
  n.advance(5000);
  await assert.rejects(save(4,'count',{quantity:1}),/shortfall/);
  await assert.rejects(save(4,'count',{quantity:3}),/quantity/);
  await save(4,'count',{quantity:1,reason:'resource'});
  await save(5,'undo');
  await save(6,'count',{quantity:2});
  assert.deepEqual((await read()).count,{quantity:2});
  assert.equal(n.wire.length,before);
  assert.equal(n.nodes.owner.used(offerId),2);
  assert.equal(n.nodes.owner.store.count('workflows'),0);
  assert.equal(n.nodes.desk.store.count('receipts'),0);
  assert.equal(n.nodes.desk.store.get('intents',id).status,'committed');
  const exported=n.action({action:'plugin-export',profile:'goods'});
  assert.equal(exported.workflows.length,7);
  assert.equal(exported.workflows[4].state.count.quantity,1);
  assert.ok(exported.workflows.every(w=>exported.audit.some(a=>a.entity===w.id)));
  assert.deepEqual(n.action({action:'plugin-export',profile:'health'}).workflows,[]);
  assert.ok(verifyHistory(n.nodes.desk).sequence);
});

test('workflow access is explicit and skills plans distinguish individual and team hours',async t=>{
  const n=setup(t);
  assert.throws(()=>n.grant('health',{scopes:['search','workflow']}),/activity/);
  assert.throws(()=>n.grant('health',{...workflowAccess,staffId:n.viewer.account.id}),/Viewer/);
  const old=await n.request(catalog.find(p=>p.id==='food'));
  assert.equal((await old.call('activity'))[0].workflow,undefined);
  await assert.rejects(old.call('workflow',{}),/Scope denied/);
  const {id,call,input}=await n.request(catalog.find(p=>p.id==='skills'),workflowAccess);
  const save=(revision,step,fields={})=>call('workflow',{reservationId:id,version:1,revision,step,...fields});
  await save(0,'prepare',{option:'individual'});
  n.nodes.desk.approveIntent(id);
  await call('coordinate',id);
  n.nodes.owner.approveReservation(id);
  await call('coordinate',id);
  const plan={window:input.window,checked:true};
  await assert.rejects(save(1,'plan',plan),/hours/);
  await save(1,'undo');
  await save(2,'prepare',{option:'team'});
  assert.equal((await save(3,'plan',plan)).step,'count');
});
