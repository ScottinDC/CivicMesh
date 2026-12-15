import {renderReports} from '../apps/web/reports.js';
import {summarize} from '../apps/web/metrics.js';
import {renderThreads} from '../public/federation/coordination.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {renderWorkspace,renderAgenda} from '../public/federation/workspace.js';
import {domains} from '../apps/domains.js';
import vm from 'node:vm';
import {requestActions,offerUsable} from '../public/federation/dashboard-view.js';
const source=readFileSync(new URL('../public/federation/dashboard.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const response=(result,status=200)=>({ok:status===200,status,json:async()=>status===200?{result}:{error:'Old request denied'}});
const stateFor=(name='Coordinator',permissions=['state','sync','prepare','match-offers'])=>({node:'harbor',organization:{name:'Harbor'},staff:{id:name,name,role:name},permissions,now:Date.now(),peers:['garden'],peerNames:{garden:'Garden'},availability:[],deliveryRuns:[],intents:[],reservations:[],ownOffers:[],connections:[],outbox:[],messages:[],writebacks:[]});
function setup(fetcher,{airtable=async()=>{},staff=async()=>{}}={}){
 let document;
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.disabled=false;this.hidden=false;this.value='';this._text='';}
  set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  append(...nodes){this.children.push(...nodes);}prepend(...nodes){this.children.unshift(...nodes);}replaceChildren(...nodes){this.children=nodes;this._text='';}
  setAttribute(k,v){this[k]=v;}addEventListener(k,v){this['on'+k]=v;}focus(){document.activeElement=this;}close(){this.open=false;}showModal(){this.open=true;}
 }
 const elements=new Map();const all=n=>n.children.flatMap(c=>[c,...all(c)]);
 const get=id=>{if(!elements.has(id)){const e=new Element(id==='token'?'input':id==='lock'||id==='refresh'?'button':'div');e.id=id;elements.set(id,e);}return elements.get(id);};
 document={activeElement:null,getElementById:get,createElement:tag=>new Element(tag),querySelectorAll:selector=>{
  const nodes=[...new Set([...elements.values()].flatMap(e=>[e,...all(e)]))];
  return nodes.filter(n=>selector==='button'?n.tagName==='BUTTON':selector==='[data-permission]'?n.dataset.permission!==undefined:selector==='[data-record-id]'?n.dataset.recordId!==undefined:n.dataset.deadline!==undefined);
 }};
 const calls=[];
 let keyNumber=0;
 const context=vm.createContext({document,crypto:{randomUUID:()=> `synthetic-key-${++keyNumber}`},Date,console,renderReports,renderThreads,renderWorkspace,renderAgenda,setInterval:()=>0,requestActions,offerUsable,createNeighborhood:()=>({clear(){},update(){},tick(){}}),renderAirtable:airtable,renderStaff:staff,fetch:async(url,options)=>{const command=JSON.parse(options.body);calls.push({command,credential:options.headers.Authorization});return fetcher(command,options);}});
 vm.runInContext(source+'\nthis.audit={run,lock,api,refresh,renderRuns,read:()=>({busy,generation,token,state})};',context);
 const login=async credential=>{get('token').value=credential;await get('unlock').onsubmit({preventDefault(){}});};
 return {get,all,document,calls,login,...context.audit};
}
for(const status of [200,403,500])test(`lock during pending work and ignore stale ${status} completion after account switch`,async()=>{
 const old=deferred(),current=deferred();let syncs=0;
 const app=setup(async c=>c.action==='state'?response(stateFor()):++syncs===1?old.promise:current.promise);
 await app.login('old-token');const pending=app.run({action:'sync',peer:'garden'});
 assert.equal(app.get('lock').disabled,false,'Lock must stay usable');
 app.lock();assert.equal(app.read().busy,false);assert.equal(app.document.activeElement,app.get('token'));assert.equal(app.read().token,'');
 await app.login('new-token');assert.equal(app.document.activeElement,app.get('identity'));
 const active=app.run({action:'sync',peer:'garden'});assert.equal(app.read().busy,true);
 const beforeCalls=app.calls.length;old.resolve(response({},status));await pending;
 assert.equal(app.read().token,'new-token');assert.equal(app.read().busy,true,'old finally cannot clear new operation');assert.equal(app.get('desk').hidden,false);
 assert.equal(app.get('notice').textContent,'Unlocked this organization.');assert.equal(app.calls.length,beforeCalls,'old response cannot refresh under new identity');
 current.resolve(response({}));await active;assert.equal(app.read().busy,false);
 assert.equal(app.document.activeElement,app.get('peers'));
});
test('locking during post-action refresh prevents stale notice, focus and busy changes',async()=>{
 const gate=deferred();let states=0;
 const app=setup(async c=>c.action==='state'?(++states===2?gate.promise:response(stateFor())):response({}));
 await app.login('one');const pending=app.run({action:'sync'});await new Promise(r=>setImmediate(r));
 app.lock();await app.login('two');gate.resolve(response(stateFor('Old')));await pending;
 assert.equal(app.read().state.staff.name,'Coordinator');assert.equal(app.get('notice').textContent,'Unlocked this organization.');assert.equal(app.document.activeElement,app.get('identity'));
});
test('late supplemental render never starts staff fetch with a new session',async()=>{
 const gate=deferred(),entered=deferred();let staffCalls=0,first=true;
 const app=setup(async()=>response(stateFor('Administrator',['state','airtable-connect','staff-list'])),{airtable:async options=>{if(first){first=false;entered.resolve();await gate.promise;options.notice('Stale provider notice');}},staff:async()=>{staffCalls++;}});
 const pending=app.login('one');await entered.promise;app.lock();await app.login('two');const count=staffCalls;
 gate.resolve();await pending;assert.equal(staffCalls,count);assert.equal(app.read().token,'two');assert.equal(app.get('notice').textContent,'Unlocked this organization.');
});
test('viewer matching explains read-only access; coordinator gets actionable results',async()=>{
 for(const allowed of [false,true]){
  const app=setup(async c=>response(c.action==='state'?stateFor('Staff',allowed?['state','match-offers','prepare']:['state','match-offers']):[{owner:'garden',offerId:'offer-garden',from:Date.now(),until:Date.now()+60000,quantity:1,reason:'Eligible'}]));
  await app.login('credential');const form=app.all(app.get('delivery-runs')).find(e=>e.tagName==='FORM');await form.onsubmit({preventDefault(){}});
  const nodes=app.all(app.get('delivery-runs'));assert.equal(nodes.some(n=>n.textContent==='Prepare reservation draft'),allowed);
  assert.equal(nodes.some(n=>n.textContent==='Read-only access. Ask a coordinator to prepare this reservation.'),!allowed);
 }
});
test('received cards keep historical hold timing collapsed and receive action focus',async()=>{
 const s=stateFor();s.intents=[{id:'request',status:'fulfilled',remote:{holdUntil:12345},terms:{id:'request',supplier:'garden',requester:'harbor',quantity:1,unit:'box',category:'pantry_boxes',zone:'Alameda',availableFrom:1,availableUntil:99999,requestUntil:99999}}];
 const app=setup(async c=>response(c.action==='state'?s:{id:'request'}));await app.login('credential');
 await app.run({action:'prepare'});const card=app.get('intents').children[0];assert.equal(app.document.activeElement,card);
 const nodes=app.all(card);assert.ok(nodes.some(n=>n.textContent==='Received'));
 const details=nodes.find(n=>n.tagName==='DETAILS');assert.ok(details);assert.ok(!details.open);assert.match(details.textContent,/Previous hold deadline/);
 assert.ok(!card.children.some(n=>n.tagName==='P'&&n.textContent.startsWith('Hold deadline:')));
});
test('a completed draft allows another same-quantity attempt while a failed response keeps its retry key',async()=>{
 const s=stateFor();s.availability=[{owner:'garden',trusted:true,validUntil:Date.now()+60000,issuedAt:Date.now(),offers:[{id:'offer-garden',category:'pantry_boxes',unit:'box',zone:'Alameda',remaining:10,availableFrom:Date.now(),availableUntil:Date.now()+60000}]}];
 let attempts=0;
 const app=setup(async c=>c.action==='state'?response(s):c.action==='prepare'?(++attempts===1?response(null,500):response({id:`intent-${attempts}`})):response({}));
 await app.login('credential');
 const submit=async()=>{const form=app.all(app.get('peers')).find(e=>e.tagName==='FORM');await form.onsubmit({preventDefault(){}});};
 await submit();await submit();await submit();
 const keys=app.calls.filter(c=>c.command.action==='prepare').map(c=>c.command.key);
 assert.equal(keys.length,3);assert.equal(keys[0],keys[1]);assert.notEqual(keys[1],keys[2]);
});

test('desk launches all profiles, pairs Food with Mobility and clears data on lock',async()=>{
 const s=stateFor('Admin',['state','prepare','publish','desk-profile','desk-invite','food-intake','update-stage','community-save','community-event','community-read']);
 s.board={needs:[],feeds:[],incoming:[],outgoing:[],pending:[]};
 s.community={offline:[],divisions:[],peers:[],events:[]};
 s.updates={configured:true,rows:[]};
 s.catalog=[...domains.keys()].map(id=>JSON.parse(readFileSync(new URL('../profiles/'+id+'.json',import.meta.url))));
 s.directoryPeers=[];s.deliveries=[];s.peerNames={garden:'Test garden'};
 s.food={donations:[],report:{deliveries:0,minutes:0,received:{},diverted:{},shortageUnits:{}},targets:[{id:'pantry_boxes:Alameda',category:'pantry_boxes',zone:'Alameda',minimum:20}],pickups:[]};
 s.food.rolling={assigned:0,received:{},verified:0,volunteers:0,issues:0,missed:0};
 const offers=['pantry_boxes','mobility:delivery'].map(category=>({
   ...s.catalog.flatMap(p=>p.resources).find(r=>r.category===category),id:category,
   zone:'Alameda',remaining:5,availableFrom:s.now,availableUntil:s.now+3600000}));
 s.availability=[{owner:'garden',trusted:true,issuedAt:s.now,validUntil:s.now+120000,offers}];
 const app=setup(async c=>response(c.action==='state'?s:{}));
 await app.login('credential');
 const root=app.get('workspace');
 const buttons=()=>app.all(root).filter(n=>n.tagName==='BUTTON');
 for(const p of [...s.catalog].reverse()){
   buttons().find(b=>b.textContent.toLowerCase()===p.id).onclick();
   assert.ok(root.textContent.includes(p.resources[0].label));
 }
 assert.match(root.textContent,/Community map and referrals/);
 assert.match(root.textContent,/Harvests, volunteers and transport/);
 assert.match(root.textContent,/Offline requests/);
 assert.match(root.textContent,/Profile updates/);
 assert.match(root.textContent,/Today ·/);
 assert.match(root.textContent,/Setup and partner health/);
 assert.match(root.textContent,/Pilot performance and feedback/);
 assert.match(root.textContent,/Pilot readiness/);
 assert.match(root.textContent,/Short by 20/);
 assert.match(root.textContent,/Organization setup/);
 assert.match(root.textContent,/Receive donation/);
 assert.match(root.textContent,/Export impact CSV/);
 assert.match(root.textContent,/Draft food request/);
 assert.ok(app.all(root).some(n=>n.href?.startsWith('sms:?body=')));
 const form=app.all(root).filter(n=>n.tagName==='FORM').at(-1);
 app.all(form).find(n=>n.tagName==='SELECT').value='pantry_boxes';
 form.onsubmit({preventDefault(){}});
 assert.ok(buttons().some(b=>b.textContent==='Draft Shared delivery'));
 await buttons().find(b=>b.textContent==='Draft Pantry box').onclick();
 assert.equal(app.calls.find(c=>c.command.action==='prepare').command.offerId,'pantry_boxes');
 app.lock();
 assert.equal(root.textContent,'');
 assert.equal(app.get('agenda').textContent,'');
});

test('staff confirm exact link IDs, check the original owner and clear the view on lock',async()=>{
 const s=stateFor('Staff',['state','thread-list','thread-link','thread-end','status']);
 s.intents=['food','rides'].map((id,n)=>({id,approved:true,status:n?'uncertain':'committed',
   terms:{id,supplier:n?'shuttle':'garden',requester:'harbor',quantity:1,unit:n?'parcel':'box',
   category:n?'mobility:delivery':'pantry_boxes',zone:'Alameda',availableFrom:s.now,availableUntil:s.now+600000,requestUntil:s.now+60000}}));
 s.threads=[];
 const app=setup(async c=>{
   if(c.action==='state')return response(s);
   if(c.action==='thread-link')s.threads=[{id:'local-link',kind:c.kind,state:'active',summary:'Reconcile with owner',
     profiles:[{profile:'food'},{profile:'mobility'}],changedAt:s.now,changedBy:'coordinator',
     members:s.intents.map(i=>({...i,history:[],next:'Review'})),flags:{partial:true,uncertain:true},committed:1,fulfilled:0}];
   return response({id:'local-link'});
 });
 await app.login('test');
 const root=app.get('coordination');
 const selects=app.all(root).filter(n=>n.tagName==='SELECT');
 ['co_required','food','rides',''].forEach((v,i)=>selects[i].value=v);
 app.all(root).find(n=>n.tagName==='FORM').onsubmit({preventDefault(){}});
 assert.equal(app.calls.length,1);
 assert.match(app.get('review-body').textContent,/food.*rides/);
 app.get('confirm').onclick();
 await new Promise(r=>setImmediate(r));
 assert.deepEqual([...app.calls[1].command.ids],['food','rides']);
 assert.match(root.textContent,/Uncertain · Partial/);
 assert.doesNotMatch(root.textContent,/ready for|Commit handoff/i);
 await app.all(root).filter(n=>n.textContent==='Check owner status').at(-1).onclick();
 assert.equal(app.calls.at(-2).command.action,'status');
 assert.equal(app.calls.at(-2).command.id,'rides');
 app.lock();
 assert.equal(root.textContent,'');
 assert.equal(root.hidden,true);
});

test('follow-up controls review the target and assignee, filter, navigate and clear on lock',async()=>{
 const s=stateFor('Coordinator',['state','thread-list','task-create','task-assign','task-state']);
 const owners=[{id:s.staff.id,name:'Coordinator'},{id:'another-id',name:'Second coordinator'}];
 s.followups={owners,kinds:{owner:'Reconcile owner status'}};
 const members=['a','b'].map((id,n)=>({id,terms:{id,supplier:'garden',requester:'harbor',quantity:1,
  category:n?'mobility:delivery':'pantry_boxes',unit:n?'parcel':'box',zone:'Alameda',availableFrom:s.now,
  availableUntil:s.now+3600000,requestUntil:s.now+300000},status:'draft',history:[],next:'Review'}));
 members[1].deadline=s.now+600000;
 const thread={id:'pair',kind:'co_required',state:'active',summary:'In progress',flags:{},members,
  profiles:[{profile:'food'},{profile:'mobility'}],changedBy:'Coordinator',changedAt:s.now,committed:0,fulfilled:0,tasks:[]};
 s.threads=[thread];
 const app=setup(async c=>{
  if(c.action==='state')return response(s);
  if(c.action==='task-create')thread.tasks=[{...c,id:'todo',revision:1,ownerName:owners[1].name,
    ownerAvailable:true,label:s.followups.kinds.owner,state:'open',pending:true,history:[]}];
  if(c.action==='task-state')Object.assign(thread.tasks[0],{state:c.state,pending:false,changedAt:s.now});
  return response({id:'todo'});
 });
 await app.login('fixture');
 const root=app.get('coordination'),find=text=>app.all(root).find(e=>e.textContent===text&&e.tagName==='BUTTON');
 const form=app.all(root).find(e=>e.tagName==='FORM');
 const [kind,member,owner]=app.all(form).filter(e=>e.tagName==='SELECT');
 kind.value='owner';member.value='b';owner.value=owners[1].id;
 const due=app.all(form).find(e=>e.type==='datetime-local');
 due.value='2035-01-02T10:30';
 form.onsubmit({preventDefault(){}});
 assert.equal(app.calls.length,1);
 assert.match(app.get('review-body').textContent,/Second coordinator.*mobility:delivery/);
 assert.doesNotMatch(app.get('review-body').textContent,/pantry_boxes/);
 assert.match(app.get('review-body').textContent,/Request deadline is at or before this task/);
 app.get('confirm').onclick();
 await new Promise(resolve=>setImmediate(resolve));
 const c=app.calls[1].command;
 assert.equal(c.action,'task-create');
 assert.equal(c.memberId,'b');
 assert.equal(c.dueAt,Date.parse(due.value));
 assert.equal(c.owner,owners[1].id);
 assert.equal(c.threadId,'pair');
 assert.match(root.textContent,/Shared follow-ups · 1/);
 const mine=app.all(root).find(e=>e.type==='checkbox');
 mine.checked=true;mine.onchange();
 assert.equal(find('Open task'),undefined);
 mine.checked=false;mine.onchange();
 find('Open task').onclick();
 assert.equal(app.document.activeElement.dataset.recordId,'todo');
 find('Mark done').onclick();
 app.get('confirm').onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(app.calls.at(-2).command,{action:'task-state',id:'todo',revision:1,state:'done'});
 assert.match(root.textContent,/Shared follow-ups · 0/);
 assert.ok(find('Reopen task'));
 app.lock();
 assert.equal(root.textContent,'');
});

test('operations report filters are inclusive local dates and changing them removes prior downloads',async()=>{
 const state=stateFor('Coordinator',['state','operations-report']);
 const profiles=[...domains.keys()].map(id=>JSON.parse(readFileSync(new URL('../profiles/'+id+'.json',import.meta.url))));
 const app=setup(async command=>{
   if(command.action==='state')return response(state);
   const {action,...filters}=command;
   return response(summarize({at:state.now,profiles,rows:[],followups:[],filters}));
 });
 state.catalog=profiles;
 await app.login('staff');
 const root=app.get('reports');
 assert.equal(root.hidden,false,app.get('notice').textContent);
 const form=app.all(root).find(n=>n.tagName==='FORM');
 const [profile,direction]=app.all(form).filter(n=>n.tagName==='SELECT');
 profile.value='food';direction.value='outgoing';
 const [first,last]=app.all(form).filter(n=>n.type==='date');
 first.value='2026-03-08';last.value='2026-03-08';
 await form.onsubmit({preventDefault(){}});
 assert.deepEqual(app.calls.at(-1).command,{action:'operations-report',profile:'food',direction:'outgoing',
   from:Date.parse('2026-03-08T00:00'),until:Date.parse('2026-03-09T00:00')});
 assert.match(root.textContent,/Download CSV.*Download JSON/);
 assert.match(root.textContent,/Staff follow-ups/);
 form.oninput();
 assert.doesNotMatch(root.textContent,/Download CSV/);
 last.value='2026-03-07';
 await form.onsubmit({preventDefault(){}});
 assert.match(root.textContent,/on or after/);
 app.lock();
 assert.equal(root.textContent,'');
});
