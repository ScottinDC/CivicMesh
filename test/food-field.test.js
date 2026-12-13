import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {request} from 'node:https';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {createNodeServer} from '../src/federation/http.js';
import {startRemote} from '../src/federation/remote.js';
import {bootstrapStaff} from '../src/federation/staff.js';
import {partnerAction} from '../src/federation/partners.js';
import {createPeerCard} from '../src/federation/peer-card.js';
import {dashboardState} from '../src/federation/dashboard.js';
import {foodAction} from '../src/federation/food.js';
import {boardAction,boardState,cleanBoard,submitGuest} from '../src/federation/board.js';
import {rescuePlans} from '../public/federation/board.js';
import {intake} from '../src/federation/intake.js';
import {notifier} from '../src/federation/reminders.js';
import {rotateBackups} from '../src/federation/recovery.js';
import {weeklyTemplates} from '../public/federation/pilot.js';
import {health,pairedStops,matches,evaluation} from '../public/federation/daily.js';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'food-field-'));
  const nodes=[],listeners=[];
  t.after(async()=>{
    for(const server of listeners){
      const closed=once(server,'close');
      server.close();server.closeAllConnections();await closed;
    }
    for(const node of nodes)node.close();
    rmSync(dir,{recursive:true,force:true});
  });
  function create(id,remote=null){
    const config=loadConfig(initializeOne(dir,id,'Test '+id,18000+nodes.length).config);
    const app=createNodeServer(config,{oauth:null,remote});
    nodes.push(app.node);
    return {...app,config,remote};
  }
  return {create,dir,listeners};
}

test('two HTTPS organizations recover a lost commit reply and verify a partial volunteer delivery',async t=>{
  const {create,dir,listeners}=fixture(t);
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem'),opts=join(dir,'test.cnf');
  writeFileSync(opts,'[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=IP:127.0.0.1\n');
  execFileSync('openssl',['req','-new','-x509','-newkey','rsa:2048','-nodes','-days','1','-config',opts,'-keyout',key,'-out',cert],{stdio:'ignore'});
  const ca=readFileSync(cert);
  async function host(id){
    const remote=new URL('https://127.0.0.1:0');
    const app=create(id,remote);
    const listener=startRemote(remote,app.handler,{CIVICMESH_TLS_CERT:cert,CIVICMESH_TLS_KEY:key});
    listeners.push(listener);
    await once(listener,'listening');remote.port=String(listener.address().port);
    return app;
  }
  const farm=await host('farm'),pantry=await host('pantry');
  const post=(url,body,headers={})=>new Promise((resolve,reject)=>{
    const r=request(url,{ca,method:'POST',headers:{...headers,'Content-Type':'application/json'}},async res=>{
      try{
        let text='';for await(const chunk of res)text+=chunk;
        assert.equal(res.statusCode,200);resolve(JSON.parse(text));
      }catch(error){reject(error);}
    });
    r.on('error',reject);r.end(JSON.stringify(body));
  });
  let lost=false;
  for(const [local,peer] of [[farm,pantry],[pantry,farm]]){
    const card=JSON.stringify(createPeerCard(peer.config,Date.now(),60000,peer.remote.origin+'/peer'));
    const {keyFingerprint}=partnerAction(local.node,{action:'partner-inspect',card});
    partnerAction(local.node,{action:'partner-accept',card,fingerprint:keyFingerprint});
    local.node.transport=async(id,msg)=>{
      const result=await post(local.node.peers[id].url,msg);
      if(msg.operation==='commit'&&!lost){lost=true;throw Error('Simulated dropped reply');}
      return result;
    };
  }
  const n=pantry.node;
  const {credential}=bootstrapStaff(n,'Pilot lead');
  pantry.server.listen(0,'127.0.0.1');listeners.push(pantry.server);await once(pantry.server,'listening');
  const origin='http://127.0.0.1:'+pantry.server.address().port;
  const desk=async body=>{
    const reply=await fetch(origin+'/dashboard/api',{method:'POST',headers:{origin,authorization:'Bearer '+credential},body:JSON.stringify(body)});
    assert.equal(reply.status,200);return (await reply.json()).result;
  };
  const now=Date.now();
  intake(farm.node,{action:'food-intake',rows:[{reference:'HARVEST',category:'produce',zone:'Alameda',quantity:20,storage:'chilled',weekly:false,expires:now+3600000}]});
  const [lot]=farm.node.state().ownOffers;
  farm.node.publishOffer({id:lot.id,quantity:20,category:'produce',unit:'kg',zone:'Alameda',availableFrom:lot.availableFrom,
    availableUntil:lot.availableUntil,visibility:'network',audience:{peers:['pantry'],groups:[]}},lot.revision);
  await farm.node.sync('pantry');await desk({action:'sync',peer:'farm'});
  assert.equal(health(dashboardState(n),'farm',Date.now()),'Verified');
  await desk({action:'desk-profile',areas:['Alameda','Berkeley'],hours:'Test'});
  intake(farm.node,{action:'desk-profile',areas:['Alameda','Oakland'],hours:'Test'});
  const demand={action:'board-need',category:'produce',peer:'farm',zone:'Alameda',quantity:16,capacity:12,deadline:now+3500000};
  await desk(demand);await desk({...demand,zone:'Berkeley'});
  await boardAction(farm.node,{action:'board-fetch',peer:'pantry'});
  const [feed]=boardState(farm.node,true).feeds;
  assert.deepEqual(feed.areas,['Alameda']);
  assert.equal(feed.needs.length,1);
  assert.equal(feed.needs[0].capacity,12);
  await desk({action:'food-shift',volunteer:'V-012',from:now,until:now+3600000,zone:'Alameda',unit:'kg',capacity:14});
  const before=await desk({action:'state'});
  const [plan]=rescuePlans(before,now);
  assert.equal(plan.quantity,12);
  assert.equal(plan.volunteer,'V-012');
  assert.deepEqual(rescuePlans(before,now+200000),[]);
  assert.equal(n.store.count('intents'),0);
  const {id}=n.prepare('farm',lot.id,12,crypto.randomUUID());
  n.approveIntent(id);await n.act(id);farm.node.approveReservation(id);
  assert.equal((await n.act(id)).status,'uncertain');
  assert.equal(lost,true);
  assert.equal((await n.act(id,'status')).status,'committed');
  assert.equal(farm.node.store.count('reservations'),1);
  const slotId=crypto.randomUUID(),at=Date.now()+1000;
  await desk({action:'food-assign',id,slotId,volunteer:'V-012',at});
  const link=await desk({action:'pickup-link',id,slotId});
  assert.equal(link.origin,pantry.remote.origin);
  const pickup=body=>post(link.origin+'/pickup',body,{origin:link.origin,authorization:'Bearer '+link.token});
  assert.equal((await pickup({stage:'check'})).quantity,12);
  await pickup({stage:'accepted'});
  n.clock=()=>at+1000;
  await pickup({stage:'collected',collected:11});
  assert.equal((await pickup({stage:'check'})).quantity,11);
  assert.throws(()=>foodAction(n,{action:'food-step',id,slotId,stage:'delivered',received:12,minutes:20}),/actual quantity/);
  await pickup({stage:'delivered',received:10,minutes:23});
  assert.equal((await n.act(id,'fulfill')).status,'fulfilled');
  const state=await desk({action:'state'});
  assert.equal(state.food.report.received.kg,10);
  assert.equal(state.deliveries[0].collected,11);
  assert.equal(state.food.outcomes.completed,1);
  assert.equal(farm.node.state().ownOffers[0].remaining,8);
  assert.equal(state.food.rolling.volunteers,1);
  assert.equal(state.food.rolling.received.kg,10);
  assert.equal(state.food.rolling.issues,1);
  const send={action:'board-send',id,reason:'missing'};
  await desk(send);
  assert.equal(boardState(farm.node,false).incoming[0].row.received,10);
  await boardAction(farm.node,{action:'board-decide',id,version:0,decision:'disputed'});
  await desk(send);
  assert.equal((await desk({action:'state'})).board.outgoing[0].decision,'disputed');
  await desk({action:'food-correct',id,version:0,received:11,diverted:false,shortage:0,reason:'measurement'});
  await desk({...send,reason:'count'});
  await boardAction(farm.node,{action:'board-decide',id,version:1,decision:'accepted'});
  await desk({...send,reason:'count'});
  assert.equal((await desk({action:'state'})).board.outgoing[0].decision,'accepted');
  assert.equal(farm.node.state().ownOffers[0].remaining,8);
  assert.ok(farm.node.store.get('food_incoming',id).proof.signature);
  assert.equal(dashboardState(n).food.rolling.received.kg,11);
  n.transport=async()=>{throw Error('offline');};
  await assert.rejects(n.sync('farm'));
  assert.equal(health(dashboardState(n),'farm',at),'Last refresh failed');
});

test('template pause, conflict checks and resume leave stock and handling notes intact',t=>{
  const {node}=fixture(t).create('farm');
  const now=Date.now();
  intake(node,{action:'food-intake',rows:[{reference:'A',category:'produce',zone:'Alameda',quantity:20,storage:'chilled',weekly:true,
    allergens:'unknown',restrictions:'contact desk',expires:now+3600000}]});
  const [{due}]=weeklyTemplates(dashboardState(node));
  const edit={action:'food-schedule',reference:'A',due,nextDue:due+60000,paused:true,version:0};
  intake(node,edit);
  assert.equal(weeklyTemplates(dashboardState(node)).length,0);
  assert.throws(()=>intake(node,edit),/Refresh/);
  intake(node,{...edit,due:edit.nextDue,paused:false,version:1});
  const state=dashboardState(node);
  assert.equal(weeklyTemplates(state)[0].due,edit.nextDue);
  assert.equal(state.food.donations[0].restrictions,'contact desk');
  assert.equal(state.ownOffers.length,1);
  assert.doesNotMatch(JSON.stringify(node.state()),/contact desk/);
});

test('shift suggestions exclude conflicting windows, unlike units and loads over capacity',t=>{
  const {node}=fixture(t).create('pantry');
  const now=Date.now(),start=now+120000;
  foodAction(node,{action:'food-shift',volunteer:'V-011',from:now,until:now+3600000,unit:'kg',capacity:9,zone:'Alameda'});
  const state=dashboardState(node);
  const terms={supplier:'farm',quantity:4,zone:'Alameda',unit:'kg',availableFrom:now,availableUntil:now+3600000};
  const pair=[{id:'one',terms},{id:'two',terms}];
  assert.equal(pairedStops(state,pair)[0].quantity,8);
  for(const changes of [{quantity:10},{zone:'Oakland'},{unit:'box'}])assert.deepEqual(matches(state,{...terms,...changes},start),[]);
  state.food.pickups.push({id:'other',volunteer:'V-011',at:now,until:now+900000});
  assert.deepEqual(matches(state,terms,start),[]);
  assert.deepEqual(pairedStops(state,pair),[]);
});

test('preferences filter changed digests across midnight and staff can record structured feedback',async t=>{
  const {node}=fixture(t).create('pantry');
  foodAction(node,{action:'food-preferences',stock:true,pickups:false,interval:60,start:22,end:6});
  foodAction(node,{action:'food-feedback',role:'volunteer',rating:4,topic:'pickup'});
  const state=dashboardState(node);
  assert.match(evaluation(state,[]).join(' '),/4.0\/5/);
  state.food.targets=[{category:'produce',zone:'Alameda',minimum:4}];
  const sent=[],check=notifier('demo@example.invalid',async(_,items)=>sent.push(items));
  state.now=Date.UTC(2026,11,1,23);await check(state);
  assert.equal(sent.length,0);
  state.now+=7*3600000;await check(state);
  state.food.targets[0].minimum++;await check(state);
  assert.equal(sent.length,1);
  state.now+=3600000;await check(state);
  assert.equal(sent.length,2);
  state.food.preferences.stock=false;
  assert.deepEqual(await check(state),[]);
});

test('rotation retains seven verified days and leaves unrelated directories untouched',t=>{
  const {config}=fixture(t).create('pantry');
  const root=join(config.database,'..','snapshots');
  const dir=join(root,'pantry','automatic');
  for(let day=1;day<=9;day++)rotateBackups(config,root,Date.UTC(2026,11,day));
  writeFileSync(join(dir,'notes'),'keep');
  rotateBackups(config,root,Date.UTC(2026,11,9));
  assert.equal(readdirSync(dir).length,8);
  assert.ok(readdirSync(dir).includes('day-2026-12-03'));
  assert.ok(readdirSync(dir).includes('notes'));
});

test('public review is opt-in, bounded, private and idempotent with time-limited retention',async t=>{
  const {create,listeners}=fixture(t);
  const {node,server}=create('garden');
  let now=Date.now();node.clock=()=>now;
  intake(node,{action:'desk-profile',areas:['Alameda'],hours:'test'});
  server.listen(0,'127.0.0.1');listeners.push(server);await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const row={id:crypto.randomUUID(),category:'produce',quantity:4,zone:'Alameda',storage:'chilled',expires:now+10*86400000};
  const post=(data,source=origin)=>fetch(origin+'/donate',{method:'POST',headers:{origin:source},body:JSON.stringify(data)});
  assert.equal((await post(row)).status,404);
  await boardAction(node,{action:'board-public',enabled:true});
  assert.equal((await post(row,'https://other.invalid')).status,403);
  assert.equal((await post({...row,name:'Private'})).status,400);
  assert.equal((await post({...row,zone:'Elsewhere'})).status,400);
  assert.equal((await post(row)).status,202);
  assert.equal((await post(row)).status,202);
  assert.equal(boardState(node,true).pending.length,1);
  assert.equal(boardState(node,false).pending.length,0);
  assert.equal(node.state().ownOffers.length,0);
  await boardAction(node,{action:'board-review',id:row.id,accept:true});
  assert.equal(node.state().ownOffers[0].visibility,'private');
  await assert.rejects(boardAction(node,{action:'board-review',id:row.id,accept:true}));
  const id=crypto.randomUUID();
  submitGuest(node,{...row,id});
  assert.equal((await boardAction(node,{action:'board-export'})).pending.length,1);
  await boardAction(node,{action:'board-delete',id});
  assert.equal(boardState(node,true).pending.length,0);
  submitGuest(node,{...row,id:crypto.randomUUID()});
  now+=8*86400000;cleanBoard(node);
  assert.equal(boardState(node,true).pending.length,0);
  assert.equal(node.state().ownOffers.length,1);
});

test('desk invitations expire, can be revoked and activate once without administrator grants',async t=>{
  const {create,listeners}=fixture(t);
  const {node,server}=create('pantry');
  let now=Date.now();node.clock=()=>now;
  const {credential}=bootstrapStaff(node,'Lead');
  server.listen(0,'127.0.0.1');listeners.push(server);await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const command=(body,key=credential)=>fetch(origin+'/dashboard/api',{method:'POST',headers:{origin,authorization:'Bearer '+key},body:JSON.stringify(body)});
  const activate=token=>fetch(origin+'/activate',{method:'POST',headers:{origin,authorization:'Bearer '+token}});
  const invite={action:'staff-invite',name:'Test helper',role:'coordinator'};
  const issue=async()=> (await (await command(invite)).json()).result;
  assert.equal((await command({...invite,role:'administrator'})).status,400);
  const expired=await issue();now+=3600001;
  assert.equal((await activate(expired.token)).status,403);
  const canceled=await issue();
  await command({action:'staff-revoke-invite',id:canceled.id});
  assert.equal((await activate(canceled.token)).status,403);
  const active=await issue();
  const staff=await (await activate(active.token)).json();
  assert.equal(staff.account.role,'coordinator');
  assert.equal((await activate(active.token)).status,403);
  assert.equal((await command({action:'board-export'},staff.credential)).status,403);
  assert.equal((await command({action:'state'},staff.credential)).status,200);
});

test('a mirrored release must match the pinned steward key, app, version and complete archive',async()=>{
  const {generateKeyPairSync}=await import('node:crypto');
  const {release,checkRelease}=await import('../scripts/app-release.js');
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const bytes=Buffer.from('example archive');
  const record=release(bytes,'food','1.0.0',privateKey);
  assert.equal(checkRelease(bytes,'food','1.0.0',publicKey,record).app,'food');
  for(const args of [[Buffer.from('changed'),'food','1.0.0',publicKey],[bytes,'food','1.0.1',publicKey],
    [bytes,'housing','1.0.0',publicKey],[bytes,'food','1.0.0',generateKeyPairSync('ed25519').publicKey]])
    assert.throws(()=>checkRelease(...args,record),/mismatch/);
});
