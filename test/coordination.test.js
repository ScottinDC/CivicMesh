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
  return {nodes,create,act,list,as,staff,offer,draft,hold,commit,observe,now,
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
