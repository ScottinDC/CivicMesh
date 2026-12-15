import {operationsReport} from '../src/federation/reporting.js';
import {reportCSV} from '../apps/web/reports.js';
import {taskAction,taskDirectory} from '../src/federation/followups.js';
import {schedule} from '../public/federation/workspace.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {bootstrapStaff,authenticateStaff,staffAction} from '../src/federation/staff.js';
import {staffThreads,threadAction} from '../src/federation/coordination.js';
import {recordReceipt,verifyHistory} from '../src/federation/ledger.js';
import {HOLD_MS,TTL,REQUEST_MS,fingerprint} from '../src/federation/protocol.js';
import {proposeRun} from '../src/federation/logistics.js';
import {appAction,authenticateApp,issueApp,revokeApp} from '../src/app/api.js';
import {catalog,grantPolicy} from '../src/app/policy.js';

const profile=id=>catalog.find(p=>p.id===id);
const link=(ids,kind='co_required',extra={})=>({action:'thread-link',ids,kind,key:randomUUID(),...extra});
function trial(t){
  const root=mkdtempSync(join(tmpdir(),'coordination-'));
  const nodes={};
  t.after(()=>{
    for(const n of Object.values(nodes))n.close();
    rmSync(root,{recursive:true,force:true});
  });
  let now=Date.now(),drop;
  const configs=['desk','first','second'].map((id,n)=>loadConfig(initializeOne(root,id,id,18700+n).config));
  function open(c){
    return new FederationNode(c,{clock:()=>now,transport:async(peer,msg)=>{
      const fault=drop&&msg.operation==='commit'?drop:null;
      if(fault)drop=null;
      if(fault==='before')throw Error('Lost request');
      const reply=nodes[peer].receive(msg);
      if(fault==='after')throw Error('Lost reply');
      return reply;
    }});
  }
  for(const c of configs){
    for(const p of configs)if(c!==p)c.peers[p.id]={publicKey:p.publicKey};
    nodes[c.id]=open(c);
  }
  const login=credential=>authenticateStaff(nodes.desk,'Bearer '+credential);
  const admin=login(bootstrapStaff(nodes.desk,'Local setup').credential);
  const as=(actor,fn)=>nodes.desk.actorContext.run(actor,fn);
  const create=role=>login(as(admin,()=>staffAction(nodes.desk,{action:'staff-create',role,name:'Test '+role})).credential);
  const staff=create('coordinator');
  const act=(c,user=staff)=>as(user,()=>threadAction(nodes.desk,c));
  const list=(user=staff)=>as(user,()=>staffThreads(nodes.desk));
  async function offer(domain,peer='first',options={}){
    const {category,unit}=profile(domain).resources[options.index??0];
    const item={id:randomUUID(),category,unit,quantity:2,zone:'Alameda',availableFrom:now,availableUntil:now+3600000,visibility:'network'};
    nodes[peer].publishOffer(item);
    await nodes.desk.sync(peer);
    return item;
  }
  async function draft(domain,peer='first',options={}){
    const item=await offer(domain,peer,options);
    return nodes.desk.prepare(peer,item.id,1,randomUUID(),options.window).id;
  }
  async function hold(id){
    const i=nodes.desk.approveIntent(id);
    assert.equal((await nodes.desk.act(id)).status,'proposed');
    nodes[i.terms.supplier].approveReservation(id);
    assert.equal((await nodes.desk.act(id,'status')).status,'held');
  }
  async function commit(id,fault){
    await hold(id);
    drop=fault;
    assert.equal((await nodes.desk.act(id)).status,fault?'uncertain':'committed');
  }
  function observe(id,outcome,quantity=0,extra={}){
    const {unit}=nodes.desk.store.get('intents',id).terms;
    return recordReceipt(nodes.desk,{reservationId:id,eventId:randomUUID(),unit,quantity,outcome,...extra});
  }
  const task=(c,user=staff)=>as(user,()=>taskAction(nodes.desk,c));
  return {nodes,create,act,list,as,staff,admin,task,offer,draft,hold,commit,observe,now,
    advance:ms=>now+=ms,restart:()=>{nodes.desk.close();nodes.desk=open(configs[0]);}};
}

const cases={food:'mobility',housing:'goods',mobility:'health',health:'mobility',goods:'mobility',
  skills:'spaces',spaces:'gather',resilience:'mobility',gather:'spaces',exchange:'exchange'};
for(const [id,other] of Object.entries(cases))test(id+' uses the shared contract for paired requests and follow-ups',async t=>{
  const a=trial(t);
  const x=await a.draft(id),y=await a.draft(other,'second');
  const c=link([x,y]);
  const thread=a.act(c);
  assert.equal(a.act(c).id,thread.id);
  assert.equal(a.act(link([y,x])).id,thread.id);
  assert.throws(()=>a.act({...c,kind:'follow_up'}),/key/);
  assert.equal(a.list()[0].summary,'In progress');
  await a.commit(x);
  await a.commit(y);
  const row=a.list()[0];
  assert.equal(row.committed,2);
  assert.equal(row.members.find(m=>m.id===x).terms.unit,profile(id).resources[0].unit);
  assert.ok(row.profiles.some(p=>p.profile===id&&p.digest.length===64));
  const transfer=grantPolicy(profile(id)).outcomes.includes('missed');
  assert.throws(()=>a.observe(x,transfer?'accepted':'received',1),/policy/);
  a.observe(x,transfer?'missed':'declined',0,{reason:'other'});
  assert.equal(a.list()[0].flags.blocked,true);
  const z=await a.draft(id,'second');
  assert.throws(()=>a.act(link([x,z],'follow_up')),/Already/);
  const next=a.act(link([x,z],'follow_up',{replaces:thread.id}));
  assert.equal(a.list()[1].state,'superseded');
  assert.equal(a.list()[0].summary,'Follow-up pending');
  assert.equal(a.list()[0].flags.priorActive,true);
  assert.equal(a.list()[0].committed,undefined);
  a.restart();
  assert.equal(a.list()[0].id,next.id);
  await a.commit(z);
  assert.equal(a.list()[0].summary,'Follow-up commitment secured');
  assert.equal(a.list()[0].flags.priorActive,true);
  assert.equal(a.nodes.first.store.get('reservations',x).status,'committed');
  assert.equal(a.nodes.first.store.count('coordination_threads'),0);
  const end={action:'thread-end',state:'closed',id:next.id};
  assert.equal(a.act(end).state,'closed');
  assert.equal(a.act(end).state,'closed');
  assert.throws(()=>a.act(link([z,x],'follow_up')),/earlier/);
  assert.equal(a.act(c).state,'superseded');
  assert.equal(a.nodes.desk.store.count('intents'),3);
  assert.ok(verifyHistory(a.nodes.desk).sequence>0);
});

for(const fault of ['before','after'])test('Food + Mobility, commit lost '+fault+' owner decision',async t=>{
  const a=trial(t);
  const x=await a.draft('food'),y=await a.draft('mobility','second',{index:2});
  a.act(link([x,y], 'co_required',{sharedWindow:true}));
  await a.commit(x);
  await a.commit(y,fault);
  a.restart();
  a.advance(HOLD_MS+1);
  const r=a.list()[0];
  assert.equal(r.flags.partial,true);
  assert.equal(r.flags.uncertain,true);
  const missing=r.members.find(m=>m.id===y);
  assert.equal(missing.ownerStatus,'held');
  assert.match(missing.next,/Reconcile/);
  const desk=a.nodes.desk;
  const result=await desk.act(y,'status');
  assert.equal(result.status,fault==='before'?'expired':'committed');
  assert.equal(a.list()[0].flags.blocked,fault==='before');
  assert.equal(a.list()[0].committed,fault==='before'?1:2);
  assert.equal(a.nodes.second.store.count('reservations'),1);
  assert.equal(desk.store.count('intents'),2);
  assert.equal(a.nodes.second.used(result.terms.offerId),fault==='before'?0:1);
  assert.throws(()=>proposeRun(desk,{key:'trial',reservations:[x,y],pickupAt:desk.clock()+5000,deliverBy:desk.clock()+60000}),/transport trip/);
});

test('Skills + Spaces, expired hold, unexpired commitment and conflicting evidence',async t=>{
  const a=trial(t);
  const x=await a.draft('skills'),y=await a.draft('spaces','second');
  const c=link([x,y]);
  a.act(c);
  await a.commit(x);
  await a.hold(y);
  a.advance(TTL+1);
  assert.equal(a.list()[0].committed,1);
  assert.equal(a.list()[0].flags.blocked,false);
  a.advance(HOLD_MS);
  a.restart();
  let r=a.list()[0];
  assert.ok(r.flags.blocked&&r.flags.partial&&!r.flags.uncertain);
  assert.equal(r.members.find(m=>m.id===y).elapsed,true);
  assert.equal((await a.nodes.desk.act(y,'status')).status,'expired');
  const i=a.nodes.desk.store.get('intents',x);
  const before=a.nodes.desk.store.count('audit');
  a.list();
  assert.equal(a.nodes.desk.store.count('audit'),before);
  a.nodes.desk.store.put('intents',{...i,pendingAction:'fulfill'});
  assert.equal(a.list()[0].flags.uncertain,true);
  a.nodes.desk.store.put('intents',{...i,proof:null});
  assert.equal(a.list()[0].flags.uncertain,true);
  a.nodes.desk.store.put('intents',{...i,remote:{...i.remote,version:99}});
  assert.equal(a.list()[0].committed,0);
});

test('Housing corrections stay issuer-specific and branching evidence stays disputed',async t=>{
  const a=trial(t);
  const x=await a.draft('housing');
  await a.commit(x);
  const beforeDecline=await a.draft('housing','second');
  a.advance(1000);
  const declined=a.observe(x,'declined');
  assert.throws(()=>a.act(link([x,beforeDecline],'follow_up')),/earlier/);
  const y=await a.draft('housing','second');
  a.act(link([x,y],'follow_up'));
  const original={eventId:randomUUID(),reservationId:x,unit:'bed',outcome:'accepted',quantity:1};
  const imported=recordReceipt(a.nodes.first,original);
  recordReceipt(a.nodes.desk,imported,true);
  assert.equal(a.list()[0].flags.disputed,true);
  a.observe(x,'resolved',1,{corrects:declined.eventId,reason:'correction'});
  assert.equal(a.list()[0].flags.disputed,false);
  assert.equal(a.list()[0].flags.reasonChanged,true);
  a.observe(x,'resolved',0,{corrects:declined.eventId,reason:'correction'});
  a.restart();
  const r=a.list()[0];
  assert.equal(r.summary,'Conflicting reports');
  assert.equal(r.members[0].history.length,4);
  assert.equal(r.members[0].history.filter(h=>h.current).length,3);
});

test('staff isolation, non-overlap, rejection, void and fulfilled history',async t=>{
  const a=trial(t),viewer=a.create('viewer');
  const x=await a.draft('food','first',{window:{from:a.now,until:a.now+900000}});
  const y=await a.draft('goods','second',{window:{from:a.now+900000,until:a.now+1200000}});
  const c=link([x,y]);
  assert.throws(()=>a.list(viewer),/permission/);
  assert.throws(()=>a.act(c,viewer),/permission/);
  assert.throws(()=>a.act(link([x,randomUUID()])),/distinct/);
  assert.throws(()=>a.act(link([x,x])),/distinct/);
  assert.throws(()=>a.act({...c,sharedWindow:true}),/window/);
  const thread=a.act(c);
  await a.commit(x);
  const i=a.nodes.desk.approveIntent(y);
  a.nodes.second.setVisibility(i.terms.offerId,'private');
  assert.equal((await a.nodes.desk.act(y)).status,'rejected');
  const row=a.list()[0];
  assert.ok(row.flags.partial&&row.flags.blocked);
  await a.nodes.desk.act(x,'fulfill');
  assert.equal(a.list()[0].fulfilled,1);
  a.act({action:'thread-end',id:thread.id,state:'voided'});
  assert.equal(a.list()[0].state,'voided');
  assert.equal(a.nodes.desk.store.get('intents',x).status,'fulfilled');
  const z=await a.draft('goods');
  a.act(link([x,z]));
  a.advance(REQUEST_MS+1);
  assert.ok(a.list()[0].flags.blocked);
});

test('grants stay isolated across links, policy changes, reissue, revocation and expiry',async t=>{
  const a=trial(t),node=a.nodes.desk;
  const offer=await a.offer('goods');
  const input={profile:profile('goods'),peers:['first'],scopes:['draft','activity','report']};
  assert.throws(()=>issueApp(node,{...input,profile:{...input.profile,id:'housing'}}),/reviewed/);
  assert.throws(()=>issueApp(node,{...input,profile:{...input.profile,version:2}}),/reviewed/);
  const issue=()=>authenticateApp(node,'Bearer '+issueApp(node,input).token);
  const first=issue(),other=issue();
  const call=(g,action,arg)=>a.as({id:g.id,type:'app',name:'Test',role:'app'},()=>appAction(node,g,{action,input:arg}));
  const {id}=await call(first,'draft',{peer:'first',offerId:offer.id,key:randomUUID(),quantity:1,
    window:{from:offer.availableFrom,until:offer.availableUntil}});
  await a.commit(id);
  const y=await a.draft('health','second');
  const before=await call(first,'activity');
  const thread=a.act(link([id,y]));
  const cmd={action:'task-create',key:randomUUID(),threadId:thread.id,owner:a.staff.id,kind:'outcome',dueAt:a.now+60000};
  a.task(cmd);
  await assert.rejects(call(first,'task-create',cmd));
  assert.deepEqual(await call(first,'activity'),before);
  assert.deepEqual(await call(other,'activity'),[]);
  for(const key of [thread.id,randomUUID()])await assert.rejects(call(first,'thread-list',key));
  const report={reservationId:id,eventId:randomUUID(),quantity:1,unit:offer.unit,outcome:'received'};
  await assert.rejects(call(other,'report',report));
  await call(first,'report',report);
  const policyKey=fingerprint(node.store.get('intents',id).terms);
  const pinned=node.store.get('reservation_policies',policyKey);
  assert.equal(pinned.policy.version,1);
  node.store.put('apps',{...first,policy:{...first.policy,version:2,outcomes:['accepted']}});
  await assert.rejects(call(first,'report',{...report,eventId:randomUUID(),outcome:'accepted'}),/policy/);
  node.store.put('apps',first);
  revokeApp(node,first.id);
  await assert.rejects(call(first,'activity'));
  assert.deepEqual(node.store.get('reservation_policies',policyKey),pinned);
  a.advance(8*86400000);
  await assert.rejects(call(other,'activity'));
  assert.equal(a.list()[0].members.length,2);
});

test('a legacy grant keeps its existing vocabulary while new grants use reviewed policy',async t=>{
  const a=trial(t),node=a.nodes.desk;
  const offer=await a.offer('goods');
  const issued=issueApp(node,{profile:profile('goods'),peers:['first'],scopes:['draft','activity','report']});
  const {policy,...old}=node.store.get('apps',issued.id);
  node.store.put('apps',old);
  const call=(action,input)=>a.as({type:'app',role:'app',name:'Goods',id:old.id},()=>appAction(node,old,{action,input}));
  assert.equal((await call('check')).policyVersion,0);
  const {id}=await call('draft',{peer:'first',offerId:offer.id,key:randomUUID(),quantity:1,
    window:{from:offer.availableFrom,until:offer.availableUntil}});
  await a.commit(id);
  const original=await call('report',{reservationId:id,eventId:randomUUID(),unit:offer.unit,outcome:'accepted',quantity:1});
  assert.equal(original.outcome,'accepted');
  assert.equal(policy.version,1);
  assert.equal(node.store.all('receipts')[0].policy.version,0);
  const update={...profile('goods'),resources:profile('goods').resources.map(r=>({...r,label:'Reviewed label'}))};
  assert.deepEqual(grantPolicy(update),policy);
  assert.deepEqual(grantPolicy(profile('goods')),policy);
});

test('valid signatures do not override the receiving node policy',async t=>{
  const a=trial(t);
  const x=await a.draft('health');
  await a.commit(x);
  const owner=a.nodes.first;
  const key=fingerprint(owner.store.get('reservations',x).terms);
  const snap=owner.store.get('reservation_policies',key);
  owner.store.put('reservation_policies',{...snap,policy:{...snap.policy,outcomes:['received'],version:0}});
  const report=recordReceipt(owner,{reservationId:x,eventId:randomUUID(),outcome:'received',quantity:1,unit:'visit'});
  assert.throws(()=>recordReceipt(a.nodes.desk,report,true),/policy/);
  assert.equal(a.nodes.desk.store.count('receipts'),0);
  assert.throws(()=>a.observe(x,'resolved',1,{reason:'correction'}),/identify/);
});

for(const p of catalog)test(p.id+' · shared follow-ups across plugins keep a local owner and deadline',async t=>{
  const a=trial(t),partner=p.id==='mobility'?'food':'mobility';
  const x=await a.draft(p.id),y=await a.draft(partner,'second');
  const thread=a.act(link([x,y]));
  const colleague=a.create('approver');
  const c={action:'task-create',threadId:thread.id,key:randomUUID(),kind:'owner',memberId:x,
    owner:colleague.id,dueAt:a.now+60000};
  const {id}=a.task(c);
  assert.equal(a.task(c).id,id);
  assert.throws(()=>a.task({...c,dueAt:c.dueAt+100}),/key/);
  assert.throws(()=>a.task({...c,key:randomUUID()}),/already open/);
  const change=(state,revision)=>({action:'task-state',id,state,revision});
  a.task(change('waiting',1),colleague);
  a.restart();
  a.advance(60000);
  const row=a.list(colleague)[0];
  const [task]=row.tasks;
  assert.ok(task.overdue&&task.pending&&task.ownerAvailable);
  assert.equal(task.memberId,x);
  assert.equal(task.changedBy,colleague.id);
  assert.equal(task.owner,colleague.id);
  const agenda=()=>schedule({threads:a.list(),intents:[],reservations:[],ownOffers:[]},a.nodes.desk.clock());
  assert.equal(agenda()[0].at,c.dueAt);
  assert.match(agenda()[0].label,/Reconcile owner status/);
  const assign={action:'task-assign',id,revision:2,owner:a.staff.id,dueAt:c.dueAt+60000};
  a.task(assign);
  assert.throws(()=>a.task(change('done',2)),/changed/);
  assert.equal(a.list()[0].tasks[0].overdue,false);
  a.task(change('done',3));
  assert.deepEqual(agenda(),[]);
  a.task(change('open',4));
  a.task(change('canceled',5));
  const history=a.list()[0].tasks[0].history;
  assert.deepEqual(history.map(v=>v.state),['open','waiting','waiting','done','open','canceled']);
  assert.equal(history[0].owner,colleague.id);
  assert.equal(history[2].owner,a.staff.id);
  assert.equal(a.nodes.first.store.count('followup_tasks'),0);
  assert.equal(a.nodes.second.store.count('reservations'),0);
  assert.equal(a.nodes.desk.store.count('receipts'),0);
  assert.ok(a.nodes.desk.store.all('intents').every(i=>i.status==='draft'&&!i.approved));
  assert.ok(history.every(item=>a.nodes.desk.store.all('audit').some(e=>e.entity===fingerprint(item))));
  assert.ok(verifyHistory(a.nodes.desk).sequence);
});

test('follow-up ownership checks, inactive accounts and outstanding work after link replacement',async t=>{
  const a=trial(t),desk=a.nodes.desk;
  const x=await a.draft('skills'),y=await a.draft('spaces','second'),z=await a.draft('gather');
  const thread=a.act(link([x,y]));
  const colleague=a.create('coordinator'),viewer=a.create('viewer');
  const input={action:'task-create',threadId:thread.id,key:randomUUID(),kind:'timing',owner:colleague.id,dueAt:a.now+3000};
  assert.throws(()=>a.task(input,viewer),/permission/);
  assert.throws(()=>a.as(viewer,()=>taskDirectory(desk)),/permission/);
  assert.throws(()=>a.task({...input,memberId:z}),/member/);
  assert.throws(()=>a.task({...input,owner:viewer.id}),/active staff/);
  assert.throws(()=>a.task({...input,threadId:randomUUID()}),/unavailable/);
  assert.throws(()=>a.task({...input,dueAt:a.now}),/future/);
  assert.throws(()=>a.task({...input,notes:'private'}));
  const task=a.task(input);
  a.as(a.admin,()=>staffAction(desk,{action:'staff-update',id:colleague.id,role:'coordinator',active:false}));
  assert.equal(a.list()[0].tasks[0].ownerAvailable,false);
  assert.throws(()=>a.task({...input,kind:'shortage',key:randomUUID()}),/active staff/);
  assert.throws(()=>a.task(input,colleague),/permission/);
  const replaced=a.act(link([x,z],'co_required',{replaces:thread.id}));
  assert.deepEqual(a.list().find(t=>t.id===replaced.id).tasks,[]);
  assert.throws(()=>a.task({...input,key:randomUUID()}),/active link/);
  for(let i=0;i<51;i++){
    const next=a.act(link([x,i%2?z:y],'co_required',{replaces:a.list()[0].id}));
    assert.equal(next.state,'active');
  }
  assert.equal(a.list().find(t=>t.id===thread.id).tasks[0].id,task.id);
  a.advance(4000);
  a.task({action:'task-assign',id:task.id,revision:1,owner:a.staff.id,dueAt:task.dueAt});
  a.task({action:'task-state',id:task.id,revision:2,state:'done'});
  assert.equal(a.list().some(t=>t.id===thread.id),false);
  assert.throws(()=>a.task({action:'task-state',id:task.id,revision:3,state:'open'}),/active link/);
});

test('staff see local blockers and counts separately while the originating app stays isolated',async t=>{
  const a=trial(t),node=a.nodes.desk;
  const offer=await a.offer('mobility','first',{index:1});
  const issued=issueApp(node,{profile:profile('mobility'),peers:['first'],scopes:['draft','activity','workflow']});
  const grant=authenticateApp(node,'Bearer '+issued.token);
  const call=(action,input={})=>a.as({type:'app',id:grant.id,role:'app',name:'Mobility'},()=>appAction(node,grant,{action,input}));
  const window={from:offer.availableFrom,until:offer.availableUntil};
  const {id}=await call('draft',{peer:'first',offerId:offer.id,key:randomUUID(),quantity:1,window});
  const save=(revision,step,fields={})=>call('workflow',{reservationId:id,version:1,revision,step,...fields});
  await save(0,'prepare',{option:'ramp'});
  await save(1,'block',{reason:'resource'});
  const before=await call('activity');
  const other=await a.draft('health','second');
  const thread=a.act(link([id,other]));
  const check=()=>a.list()[0].members.find(m=>m.id===id).localCheck;
  assert.equal(check().blocker,'Access mismatch');
  a.task({action:'task-create',threadId:thread.id,memberId:id,key:randomUUID(),kind:'blocker',
    owner:a.staff.id,dueAt:a.now+60000});
  assert.deepEqual(await call('activity'),before);
  await a.commit(id);
  await save(2,'resume');
  await save(3,'plan',{checked:true,window});
  await save(4,'count',{quantity:0,reason:'resource'});
  assert.equal(check().blocker,undefined);
  assert.deepEqual(check().count,{label:'Accessible seats used',quantity:0,reason:'Access mismatch'});
  assert.deepEqual(check().window,window);
  assert.equal(a.list()[0].tasks[0].state,'open');
  assert.equal(a.list()[0].committed,1);
  assert.equal(node.store.count('receipts'),0);
});

test('report filters tasks by current deadline and target, counting shared work once across profiles',async t=>{
  const a=trial(t);
  const food=await a.draft('food'),ride=await a.draft('mobility','second');
  const thread=a.act(link([food,ride]));
  const report=(filters={})=>a.as(a.staff,()=>operationsReport(a.nodes.desk,{action:'operations-report',...filters}));
  const dueAt=a.now+10000;
  const create=(kind,extra={})=>a.task({action:'task-create',kind,threadId:thread.id,key:randomUUID(),owner:a.staff.id,dueAt,...extra});
  const pair=create('timing');
  const onlyFood=create('shortage',{memberId:food});
  const onlyRide=create('owner',{memberId:ride});
  const later=create('outcome',{dueAt:dueAt+1});
  const transition=(task,state)=>a.task({action:'task-state',id:task.id,revision:task.revision,state});
  transition(pair,'done');
  transition(onlyFood,'waiting');
  transition(later,'canceled');
  a.advance(10001);
  const done=transition(onlyRide,'done');
  a.act({action:'thread-end',id:thread.id,state:'closed'});
  const all=report({from:dueAt,until:dueAt+1});
  assert.equal(all.totals.requests,0);
  assert.deepEqual(all.totals.tasks,{total:3,open:0,waiting:1,overdue:1,done:2,onTime:1,canceled:0});
  assert.equal(all.plugins.find(p=>p.profile==='mobility').tasks.total,2);
  assert.equal(all.plugins.find(p=>p.profile==='food').tasks.total,2);
  assert.equal(report({profile:'food'}).totals.tasks.canceled,1);
  assert.equal(report({profile:'mobility'}).totals.tasks.overdue,0);
  assert.equal(report({profile:'health'}).totals.tasks.total,0);
  assert.equal(report({direction:'incoming'}).totals.tasks,undefined);
  assert.equal(report({until:dueAt}).totals.tasks.total,0);
  const data=JSON.stringify(all)+reportCSV(all);
  for(const privateField of [thread.id,pair.id,food,a.staff.id,a.staff.name,done.id])assert.ok(!data.includes(privateField));
  assert.ok(reportCSV(all).includes('tasks_onTime'));
});

test('a pair inside one plugin contributes one task, including after a deadline edit',async t=>{
  const a=trial(t);
  const first=await a.draft('housing'),second=await a.draft('housing','second');
  const thread=a.act(link([first,second]));
  const input={action:'task-create',kind:'outcome',threadId:thread.id,key:randomUUID(),owner:a.staff.id,dueAt:a.now+5000};
  const task=a.task(input);
  const read=until=>a.as(a.staff,()=>operationsReport(a.nodes.desk,{action:'operations-report',profile:'housing',until}));
  assert.equal(read(input.dueAt+1).plugins[0].tasks.total,1);
  a.task({action:'task-assign',id:task.id,revision:1,owner:a.staff.id,dueAt:input.dueAt+6000});
  assert.equal(read(input.dueAt+1).totals.tasks.total,0);
  assert.equal(read(input.dueAt+6001).totals.tasks.open,1);
});
