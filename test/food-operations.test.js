import test from 'node:test';
import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync,utimesSync} from 'node:fs';
import {setup} from '../scripts/setup.js';
import {loadConfig,initializeOne} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {sheet} from '../src/federation/sheet.js';
import {notifier} from '../src/federation/reminders.js';
import {dashboardState} from '../src/federation/dashboard.js';
import {createNodeServer} from '../src/federation/http.js';
import {bootstrapStaff} from '../src/federation/staff.js';

function folder(t){
  const root=mkdtempSync(join(tmpdir(),'food-operations-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return root;
}
async function listen(server){
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return 'http://127.0.0.1:'+server.address().port;
}
test('single-use local registration requires the private link and same origin',async t=>{
  const root=folder(t),{server,key}=setup(root);
  const url=await listen(server);
  t.after(()=>server.close());
  const submit=(origin,token)=>fetch(url+'/register',{method:'POST',headers:{origin,authorization:'Bearer '+token},
    body:JSON.stringify({id:'pantry',name:'Test pantry',admin:'Pilot lead',port:18970})});
  assert.equal((await submit('null',key)).status,403);
  assert.equal((await submit(url,'wrong')).status,403);
  const result=await (await submit(url,key)).json();
  assert.match(result.credential,/^cmstaff\./);
  assert.equal(loadConfig(result.config).id,'pantry');
  assert.equal(server.listening,false);
});

test('review changes before applying a linked food spreadsheet and withdraw removed rows',t=>{
  const root=folder(t);
  const config=loadConfig(initializeOne(root,'org','Organization',18200).config);
  const node=new FederationNode(config);
  const path=join(dirname(config.database),'food.csv');
  const header='reference,category,quantity,zone,from,until,peer\n';
  const now=Date.now(),iso=offset=>new Date(now+offset).toISOString();
  function write(n){
    writeFileSync(path,header+(n?'pantry,pantry_boxes,'+n+',Alameda,'+iso(-60000)+','+iso(3600000)+',':''));
    utimesSync(path,now/1000,(now-n*1000)/1000);
  }
  try{
    assert.equal(sheet(node,config).missing,true);
    write(8);
    const first=sheet(node,config);
    assert.equal(node.state().ownOffers.length,0);
    write(6);
    assert.throws(()=>sheet(node,config,first.review),/changed/);
    sheet(node,config,sheet(node,config).review);
    assert.equal(sheet(node,config).alreadyApplied,true);
    assert.equal(node.state().ownOffers[0].quantity,6);
    write(4);
    sheet(node,config,sheet(node,config).review);
    assert.equal(node.state().ownOffers.length,1);
    assert.equal(node.state().ownOffers[0].quantity,4);
    write(0);
    sheet(node,config,sheet(node,config).review);
    assert.equal(node.state().ownOffers[0].sourceStatus,'withdrawn');
  }finally{node.close();}
});

test('changed reminder digests are opt-in and unchanged reminders are suppressed',async t=>{
  const config=loadConfig(initializeOne(folder(t),'org','Test',18200).config);
  const node=new FederationNode(config);
  const state=dashboardState(node);
  node.close();
  const sent=[];
  const mock=async(address,items)=>sent.push({address,items});
  state.food.targets=[{category:'produce',minimum:3,zone:'Alameda'}];
  await notifier(undefined,mock)(state);
  assert.equal(sent.length,0);
  const check=notifier('test@example.invalid',mock);
  await check(state);await check(state);
  assert.equal(sent.length,1);
  state.food.targets[0].minimum++;
  await check(state);
  assert.equal(sent.length,2);
});

test('volunteer link is scoped, replaceable, time limited and cannot authorize the desk',async t=>{
  const config=loadConfig(initializeOne(folder(t),'pantry','Test',18200).config);
  let now=Date.now();
  const node=new FederationNode(config,{clock:()=>now});
  const {credential}=bootstrapStaff(node,'Test lead');
  const id=crypto.randomUUID(),slotId=crypto.randomUUID();
  node.store.put('intents',{id,status:'committed',terms:{supplier:'farm',category:'produce',quantity:8,unit:'kg',zone:'Alameda',availableUntil:now+1800000}});
  node.store.put('pickup_slots',{id,slotId,volunteer:'V-001',at:now,until:now+900000,stage:'assigned'});
  const {server}=createNodeServer(config,{node,oauth:null});
  const url=await listen(server);
  t.after(()=>{server.close();node.close();});
  const post=(path,token,body)=>fetch(url+path,{method:'POST',headers:{origin:url,authorization:'Bearer '+token},body:JSON.stringify(body)});
  const issue=async()=> (await (await post('/dashboard/api',credential,{action:'pickup-link',id,slotId})).json()).result.token;
  const revoked=await issue();
  const revoke={action:'pickup-link',id,slotId,revoke:true};
  assert.equal((await post('/dashboard/api',credential,revoke)).status,200);
  assert.equal((await post('/pickup',revoked,{stage:'check'})).status,403);
  const original=node.store.get('pickup_slots',id);
  const declined=await issue();
  assert.equal((await post('/pickup',declined,{stage:'accepted'})).status,200);
  assert.equal((await post('/pickup',declined,{stage:'declined'})).status,200);
  assert.equal(node.store.get('pickup_slots',id),undefined);
  assert.equal(node.store.get('intents',id).status,'committed');
  node.store.put('pickup_slots',original);
  assert.equal((await post('/pickup',declined,{stage:'accepted'})).status,403);
  const old=await issue(),token=await issue();
  const call=(stage,extra={})=>post('/pickup',token,{stage,...extra});
  assert.equal((await post('/pickup',old,{stage:'check'})).status,403);
  assert.equal((await post('/dashboard/api',token,{action:'state'})).status,403);
  const details=await (await call('check')).json();
  assert.equal(details.zone,'Alameda');
  assert.equal(details.volunteer,undefined);
  assert.equal((await call('accepted',{id})).status,403);
  assert.equal((await call('accepted')).status,200);
  assert.equal((await call('collected')).status,200);
  assert.equal((await call('declined')).status,403);
  now+=1800001;
  assert.equal((await call('delivered',{minutes:20,received:7})).status,403);
});
