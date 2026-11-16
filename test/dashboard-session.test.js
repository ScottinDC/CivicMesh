import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {requestActions,offerUsable} from '../public/federation/dashboard-view.js';
const source=readFileSync(new URL('../public/federation/dashboard.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const response=(result,status=200)=>({ok:status===200,status,json:async()=>status===200?{result}:{error:'Old request denied'}});
const stateFor=(name='Coordinator',permissions=['state','sync','prepare','match-offers'])=>({node:'harbor',organization:{name:'Harbor'},staff:{id:name,name,role:name},permissions,now:Date.now(),peerNames:{garden:'Garden'},availability:[],deliveryRuns:[],intents:[],reservations:[],ownOffers:[],connections:[],outbox:[],messages:[],writebacks:[]});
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
 const context=vm.createContext({document,crypto:{randomUUID:()=> 'synthetic-key'},Date,console,setInterval:()=>0,requestActions,offerUsable,createNeighborhood:()=>({clear(){},update(){},tick(){}}),renderAirtable:airtable,renderStaff:staff,fetch:async(url,options)=>{const command=JSON.parse(options.body);calls.push({command,credential:options.headers.Authorization});return fetcher(command,options);}});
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
