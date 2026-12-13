import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {intake} from '../src/federation/intake.js';
import {boardAction,boardState} from '../src/federation/board.js';
import {communityAction,communityState} from '../src/federation/community.js';
import {dashboardState,dashboardCommand} from '../src/federation/dashboard.js';
import {createPeerCard} from '../src/federation/peer-card.js';
import {partnerAction} from '../src/federation/partners.js';
import {updateAction} from '../src/federation/updates.js';
import {allocation,overlap,crew} from '../public/federation/harvest.js';
import {release} from '../scripts/app-release.js';
import {attest} from '../scripts/organization-credential.js';
import food from '../profiles/food.json' with {type:'json'};

function fixture(t,ids=['farm','north','south','west']){
  const root=mkdtempSync(join(tmpdir(),'community-')),nodes={},configs={};
  const clock={now:Date.now()},keys=generateKeyPairSync('ed25519');
  t.after(()=>{for(const n of Object.values(nodes))n.close();rmSync(root,{recursive:true,force:true});});
  for(const [i,id] of ids.entries())configs[id]=loadConfig(initializeOne(root,id,id,19100+i).config);
  for(const id of ids){
    for(const peer of ids)if(peer!==id)configs[id].peers[peer]={publicKey:configs[peer].publicKey};
    const n=nodes[id]=new FederationNode(configs[id],{clock:()=>clock.now,transport:async(peer,msg)=>nodes[peer].receive(msg)});
    n.steward=keys.publicKey;
    intake(n,{action:'desk-profile',hours:'pilot',areas:[id==='farm'?'ZIP:94501':'ZIP:94501:West']});
  }
  return {...nodes,configs,clock,keys};
}
const run=(n,c)=>communityAction(n,dashboardCommand.parse(c));
const update=(n,c)=>updateAction(n,dashboardCommand.parse({...c,app:'food'}));
const zone='ZIP:94501';
async function fulfill(pantry,supplier,offer,quantity){
  const {id}=pantry.prepare(supplier.id,offer.id,quantity,randomUUID());
  pantry.approveIntent(id);
  assert.equal((await pantry.act(id)).status,'proposed');
  supplier.approveReservation(id);
  assert.equal((await pantry.act(id)).status,'committed');
  assert.equal((await pantry.act(id,'fulfill')).status,'fulfilled');
}
test('100 kg splits 40/35/25 with three approvals, audience isolation and no duplicate stock',async t=>{
  const {farm,north,south,west,clock}=fixture(t);
  intake(farm,{action:'food-intake',rows:[{reference:'oranges',quantity:100,category:'produce',zone,
    expires:clock.now+86400000,storage:'ambient',weekly:false}]});
  const [lot]=farm.state().ownOffers;
  for(const [node,quantity,capacity] of [[north,42,40],[south,35,40],[west,30,40]]){
    await boardAction(node,{action:'board-need',category:'produce',zone:zone+':West',quantity,capacity,deadline:clock.now+7200000,peer:'farm'});
    await boardAction(farm,{action:'board-fetch',peer:node.id});
  }
  const rows=allocation(lot,boardState(farm,true).feeds,clock.now);
  assert.deepEqual(rows.map(r=>r.quantity),[40,35,25]);
  const cmd={action:'community-divide',id:lot.id,revision:lot.revision,rows};
  await assert.rejects(run(farm,{...cmd,rows:rows.slice(0,2)}),/Refresh/);
  assert.equal(farm.state().ownOffers.length,1);
  const split=await run(farm,cmd);
  assert.equal(split.remaining,0);
  await assert.rejects(run(farm,cmd),/Refresh/);
  for(const [i,node] of [north,south,west].entries()){
    const {offers}=await node.sync('farm');
    assert.equal(offers.length,1);
    assert.equal(offers[0].remaining,rows[i].quantity);
    await fulfill(node,farm,offers[0],rows[i].quantity);
  }
  assert.equal(farm.state().ownOffers.reduce((sum,r)=>sum+r.remaining,0),0);
  assert.equal(farm.store.count('reservations'),3);
});
test('referrals require issuer consent, never grant trust and expire along with steward attestations',async t=>{
  const {farm,north,south,configs,keys,clock}=fixture(t);
  delete south.peers.farm;delete south.keys.farm;
  const card=createPeerCard(configs.farm,clock.now,60000,'https://farm.invalid/peer');
  const raw=JSON.stringify(card);
  await assert.rejects(run(south,{action:'community-introduce',peer:'north',card:raw}));
  await run(farm,{action:'community-introduce',peer:'north',card:raw});
  await run(south,{action:'community-read',peer:'north'});
  assert.equal(communityState(south).peers[0].cards[0].id,'farm');
  assert.ok(!south.peers.farm);
  const inspect={action:'partner-inspect',card:raw,credential:JSON.stringify(attest(card,keys.privateKey,clock.now))};
  assert.equal(partnerAction(south,inspect).attested,true);
  assert.throws(()=>partnerAction(south,{...inspect,credential:'{}'}));
  assert.ok(!south.peers.farm);
  clock.now+=61000;
  assert.equal(communityState(south).peers[0].cards.length,0);
  assert.throws(()=>partnerAction(south,inspect));
});
test('signed profile is staged, approved, shared, verified independently and rolled back locally',async t=>{
  const {farm,north,keys}=fixture(t);
  const profile=structuredClone(food);profile.resources[0].label='Orchard box';
  const text=JSON.stringify(profile),record=release(Buffer.from(text),'food','1.2.0',keys.privateKey);
  const stage={action:'update-stage',bundle:{text,record}};
  await assert.rejects(update(farm,{...stage,bundle:{text:text+' ',record}}));
  await update(farm,stage);
  const label=n=>dashboardState(n).catalog.find(p=>p.id==='food').resources[0].label;
  assert.notEqual(label(farm),'Orchard box');
  const digest=record.body.sha256;
  await update(farm,{action:'update-apply',digest});
  const fetch={action:'update-fetch',peer:'farm'};
  await assert.rejects(update(north,fetch));
  await update(farm,{action:'update-share',digest,enabled:true});
  await update(north,fetch);
  await update(north,{action:'update-apply',digest});
  assert.equal(label(north),'Orchard box');
  await update(north,{action:'update-rollback',digest});
  assert.equal(label(north),food.resources[0].label);
  assert.equal(label(farm),'Orchard box');
  await assert.rejects(update(north,fetch),/newer/);
});
test('harvest locations and two supporting app matches are opt-in, scoped, fresh and cancellable',async t=>{
  const {farm,north,south,clock}=fixture(t);
  assert.ok(overlap('94501','ZIP:94501:West'));
  assert.equal(overlap('ZIP:94501:West','ZIP:94501:East'),false);
  assert.equal(overlap('Alameda','AlamedaCounty'),false);
  const point={lat:37.77,lon:-122.26,zone};
  await run(farm,{action:'community-location',point});
  await run(farm,{action:'community-event',zone,kind:'orchard',start:clock.now+3600000,end:clock.now+7200000,people:3,parcels:4});
  await run(north,{action:'community-read',peer:'farm'});
  const [peer]=communityState(north).peers;
  assert.deepEqual(peer.point,point);
  const [event]=peer.events;
  for(const [node,category,unit,quantity] of [[north,'skills:time','hour',3],[south,'mobility:delivery','parcel',4]]){
    node.publishOffer({id:randomUUID(),category,unit,quantity,zone:zone+':West',availableFrom:clock.now,availableUntil:event.end,visibility:'network',audience:{peers:['farm'],groups:[]}});
    await farm.sync(node.id);
  }
  assert.deepEqual(crew(event,farm.state().availability,clock.now).map(r=>r.offer.peer),['north','south']);
  assert.ok(crew(event,farm.state().availability,clock.now+130000).every(r=>!r.offer));
  await run(farm,{action:'community-cancel',id:event.id});
  await run(farm,{action:'community-location',point:null});
  await run(north,{action:'community-read',peer:'farm'});
  assert.equal(communityState(north).peers[0].events.length,0);
  assert.equal(communityState(north).peers[0].point,null);
});
test('offline plans preserve local intent across failed sync and block changed lots before creating a draft',async t=>{
  const {farm,north,clock}=fixture(t);
  const lot={id:randomUUID(),zone,category:'produce',unit:'kg',quantity:8,availableFrom:clock.now,availableUntil:clock.now+86400000,visibility:'network'};
  farm.publishOffer(lot);await north.sync('farm');clock.now+=150000;
  const save={action:'community-save',peer:'farm',offerId:lot.id,revision:1,quantity:4};
  await run(north,save);
  const [item]=communityState(north).offline;
  const review={action:'community-review',id:item.id};
  const transport=north.transport;north.transport=async()=>{throw Error('Disconnected');};
  await assert.rejects(run(north,review));
  north.transport=transport;farm.publishOffer({...lot,quantity:7},1);
  assert.equal((await run(north,review)).conflict,true);
  assert.equal(north.store.count('intents'),0);
  await run(north,{action:'community-discard',id:item.id});
  await run(north,{...save,revision:2});
  const next={...review,id:communityState(north).offline[0].id};
  assert.equal((await run(north,next)).status,'draft');
  await assert.rejects(run(north,next));
  assert.equal(north.store.count('intents'),1);assert.equal(farm.store.count('reservations'),0);
});

test('unused stock stays private and can be used separately after a smaller split',async t=>{
  const {farm,north,south,clock}=fixture(t);
  const expires=clock.now+86400000;
  intake(farm,{action:'food-intake',rows:[{reference:'extra',quantity:100,category:'produce',zone,expires,storage:'ambient',weekly:false}]});
  for(const pantry of [north,south]){
    await boardAction(pantry,{action:'board-need',category:'produce',zone:zone+':West',quantity:30,capacity:20,deadline:expires,peer:'farm'});
    await boardAction(farm,{action:'board-fetch',peer:pantry.id});
  }
  const [lot]=farm.state().ownOffers;
  const rows=allocation(lot,boardState(farm,true).feeds,clock.now);
  await run(farm,{action:'community-divide',id:lot.id,revision:1,rows});
  const state=farm.state();
  const rest=state.ownOffers.find(o=>o.visibility==='private'&&o.remaining>0);
  assert.equal(rest.remaining,60);
  assert.equal(state.ownOffers.reduce((sum,o)=>sum+o.remaining,0),100);
  assert.equal(allocation(rest,boardState(farm,true).feeds,clock.now).length,0);
  assert.equal((await north.sync('farm')).offers.length,1);
  assert.throws(()=>farm.setVisibility(lot.id,'network'));
});

test('directory imports inspect candidates without connecting or trusting them',async t=>{
  const {configs,south,clock}=fixture(t);
  delete south.peers.farm;delete south.keys.farm;
  const card=createPeerCard(configs.farm,clock.now,60000,'https://farm.invalid/peer');
  const inspect=list=>run(south,{action:'community-directory',cards:JSON.stringify(list)});
  assert.equal((await inspect([card])).cards.length,1);
  await assert.rejects(inspect([{...card,name:'Changed'}]));
  assert.ok(!south.peers.farm);
  assert.equal(south.store.count('sent'),0);
});
