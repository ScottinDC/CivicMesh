import {reconcile} from '../src/federation/reconcile.js';
import {intake} from '../src/federation/intake.js';
import {previousMonth,weeklyTemplates,donationDraft,readDonations,recommendations,reportRows} from '../public/federation/pilot.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {dashboardState} from '../src/federation/dashboard.js';
import {foodAction} from '../src/federation/food.js';
import {missed,pickupCalendar,draftLinks,shortages,stockStatus} from '../public/federation/food.js';
import {areaMatches,schedule} from '../public/federation/workspace.js';

test('Food pilot · pantry, supplier and delivery partner coordinate two handoffs',async t=>{
  const root=mkdtempSync(join(tmpdir(),'food-pilot-'));
  const nodes={};
  t.after(()=>{
    for(const node of Object.values(nodes)) node.close();
    rmSync(root,{recursive:true,force:true});
  });
  let now=Date.now();
  const configs=['pantry','farm','rides'].map((id,i)=>loadConfig(initializeOne(root,id,id,18200+i).config));
  for(const c of configs){
    for(const peer of configs) if(c!==peer) c.peers[peer.id]={publicKey:peer.publicKey};
    nodes[c.id]=new FederationNode(c,{clock:()=>now,transport:async(peer,msg)=>nodes[peer].receive(msg)});
  }
  const {pantry,farm,rides}=nodes;
  const lot={id:'boxes',category:'pantry_boxes',unit:'box',quantity:20,zone:'Alameda',
    availableFrom:now,availableUntil:now+3600000,visibility:'network',audience:{peers:['pantry'],groups:[]}};
  const trip={...lot,id:'delivery',category:'mobility:delivery',unit:'parcel',quantity:5};
  farm.publishOffer(lot);
  farm.publishOffer({...lot,id:'east',zone:'Oakland'});
  rides.publishOffer(trip);
  const target={action:'food-target',category:lot.category,zone:lot.zone,minimum:16};
  foodAction(farm,target);
  assert.equal(shortages(dashboardState(farm),now).length,0);
  await pantry.sync('farm');
  await pantry.sync('rides');
  const find=()=>areaMatches(dashboardState(pantry).availability,{...lot,quantity:6},{...trip,quantity:1},now,now,now+3600000);
  assert.deepEqual([...find().keys()],['Alameda']);
  rides.publishOffer({...trip,id:'east-van',zone:'Oakland'});
  await pantry.sync('rides');
  assert.deepEqual([...find().keys()],['Alameda','Oakland']);
  const recommended=recommendations(dashboardState(pantry),{...lot,missing:6},now);
  assert.equal(recommended.length,1);
  assert.equal(recommended[0].quantity,6);
  assert.equal(recommended[0].trip.peer,'rides');
  assert.deepEqual(recommendations(dashboardState(pantry),{...lot,missing:6},now+121000),[]);
  const [pair]=find().get('Alameda');
  async function commit(item) {
    const {peer,offerId,quantity}=item;
    const {id}=pantry.prepare(peer,offerId,quantity,randomUUID(),pair.window);
    pantry.approveIntent(id);
    assert.equal((await pantry.act(id)).status,'proposed');
    nodes[peer].approveReservation(id);
    assert.equal((await pantry.act(id)).status,'committed');
    return id;
  }
  const id=await commit(pair.items[0]);
  const ride=await commit(pair.items[1]);
  assert.equal(shortages(dashboardState(farm),now)[0].missing,2);
  const slot={action:'food-assign',id,volunteer:'V-001',at:now+60000,slotId:randomUUID()};
  assert.throws(()=>foodAction(pantry,{...slot,id:ride}),/confirmed food/);
  assert.throws(()=>foodAction(pantry,{...slot,at:now+3500000}),/15 minutes/);
  foodAction(pantry,slot);
  assert.equal(foodAction(pantry,slot).slotId,slot.slotId);
  assert.throws(()=>foodAction(pantry,{...slot,slotId:randomUUID()}),/claimed/);
  assert.ok(schedule(dashboardState(pantry),now).some(e=>e.at===slot.at && e.label.includes('V-001')));
  const second=await commit(pair.items[0]);
  const other={...slot,id:second,slotId:randomUUID()};
  assert.throws(()=>foodAction(pantry,other),/already scheduled/);
  assert.throws(()=>foodAction(pantry,{action:'food-release',id,slotId:randomUUID()}),/Refresh/);
  const backup={...other,volunteer:'V-002',slotId:randomUUID()};
  foodAction(pantry,backup);
  assert.throws(()=>foodAction(pantry,{...other,replaces:backup.slotId}),/already scheduled/);
  assert.equal(pantry.store.get('pickup_slots',second).volunteer,'V-002');
  foodAction(pantry,{action:'food-release',id,slotId:slot.slotId});
  foodAction(pantry,{...other,replaces:backup.slotId});
  assert.throws(()=>foodAction(pantry,{...other,replaces:backup.slotId}),/Refresh/);
  foodAction(pantry,other);
  const step=(stage,data={})=>foodAction(pantry,{action:'food-step',id:second,slotId:other.slotId,stage,...data});
  assert.throws(()=>step('collected'),/stage/);
  step('accepted');
  assert.throws(()=>step('collected'),/slot/);
  now+=61000;
  step('collected');
  assert.throws(()=>foodAction(pantry,{action:'food-release',id:second,slotId:other.slotId}),/collected/);
  assert.throws(()=>step('delivered',{received:7,minutes:10}),/quantity/);
  step('delivered',{received:5,minutes:30,shortage:3,diverted:true});
  assert.equal(dashboardState(pantry).food.report.deliveries,0);
  assert.equal((await pantry.act(id,'fulfill')).status,'fulfilled');
  assert.equal((await pantry.act(ride,'fulfill')).status,'fulfilled');
  assert.equal((await pantry.act(second,'fulfill')).status,'fulfilled');
  assert.equal(dashboardState(pantry).food.pickups.length,0);
  const {report,months}=dashboardState(pantry).food;
  assert.deepEqual(months[new Date(now).toISOString().slice(0,7)],report);
  assert.deepEqual(report,{deliveries:1,minutes:30,received:{box:5},shortageUnits:{box:3},diverted:{box:5}});
  assert.deepEqual(reportRows(report)[2],['volunteer_time','hours','0.50']);
  const correction={action:'food-correct',id:second,version:0,received:4,shortage:2,diverted:false,reason:'measurement'};
  reconcile(pantry,correction);
  assert.throws(()=>reconcile(pantry,correction),/Refresh/);
  assert.equal(dashboardState(pantry).food.report.received.box,4);
  assert.equal(pantry.store.all('food_corrections')[0].before,5);
  assert.deepEqual(dashboardState(pantry).deliveries[0].history,[{version:1,before:5,received:4,reason:'measurement'}]);
  const saved=pantry.store.get('pickup_slots',second);
  delete saved.deliveredAt;
  pantry.store.put('pickup_slots',saved);
  assert.equal(dashboardState(pantry).food.months.undated.received.box,4);
  assert.equal(farm.used('boxes'),12);
  assert.equal(rides.used('delivery'),1);
  assert.doesNotMatch(JSON.stringify(farm.state()),/V-001/);
  now+=3600000;
  assert.equal(find().size,0);
  assert.equal(shortages(dashboardState(farm),now)[0].missing,16);
  foodAction(farm,{...target,minimum:0});
  assert.deepEqual(shortages(dashboardState(farm),now),[]);
});

test('Food pilot · exclude unusable stock and identify the next day of expirations',()=>{
  const now=900000000,lot={availableFrom:now,availableUntil:now+86400000,observedAt:now,remaining:2};
  assert.equal(stockStatus(lot,[],now),'Expires within 24 hours');
  for(const [field,value,label] of [['expiresAt',now,'Expired'],['observedAt',0,'Stale'],
    ['remaining',0,'Allocated'],['availableFrom',now+1,'Upcoming'],['sourceStatus','withdrawn','Unavailable'],
    ['source',{provider:'mock-airtable'},'Disconnected']])
    assert.equal(stockStatus({...lot,[field]:value},[],now),label);
});

test('Food pilot · draft links leave recipients blank and encode message content',()=>{
  const links=draftLinks('Pickup & update?\r\nbcc=example@example.invalid');
  assert.ok(links[0][1].startsWith('mailto:?subject='));
  assert.ok(links[1][1].startsWith('sms:?body='));
  for(const [,href] of links){
    assert.doesNotMatch(href,/&bcc=|%0A|%0D/i);
    assert.match(href,/Pickup%20%26%20update%3F/);
  }
});

test('Food pilot · donation batch rollback, private inventory and duplicate protection',t=>{
  const root=mkdtempSync(join(tmpdir(),'food-intake-'));
  const node=new FederationNode(loadConfig(initializeOne(root,'farm','Farm',18400).config));
  t.after(()=>{node.close();rmSync(root,{recursive:true,force:true});});
  const header='reference,category,quantity,zone,expires,storage,weekly';
  const line='A1,produce,12,Alameda,2099-01-01T12:00Z,chilled,yes';
  const [row]=readDonations(header+'\n'+line);
  assert.throws(()=>readDonations(header+'\n'+line+',extra'),/line/);
  const submit=(...rows)=>intake(node,{action:'food-intake',rows});
  assert.throws(()=>submit(row,{...row,reference:'A2',expires:1}),/expired/);
  assert.equal(node.state().ownOffers.length,0);
  assert.throws(()=>submit({...row,category:'transport'}));
  submit(row);
  assert.throws(()=>submit(row),/Already/);
  const state=dashboardState(node);
  assert.equal(state.ownOffers[0].unit,'kg');
  assert.equal(state.ownOffers[0].quantity,12);
  assert.equal(state.food.donations[0].weekly,true);
  assert.equal(weeklyTemplates(state)[0].due,state.food.donations[0].receivedAt+7*86400000);
  assert.equal(state.food.donations[0].storage,'chilled');
  assert.equal(node.available('pantry').offers.length,0);
  const skip={action:'food-skip',reference:'A1',due:weeklyTemplates(state)[0].due};
  assert.equal(intake(node,skip).nextDue,skip.due+7*86400000);
  assert.throws(()=>intake(node,skip),/Refresh/);
  assert.equal(node.state().ownOffers.length,1);
  assert.throws(()=>readDonations([header,line,line].join('\n')),/duplicate.*3/);
  assert.throws(()=>readDonations([header,line].join('\n'),state.food.donations),/duplicate.*2/);
});

test('intake recovery stays scoped to one staff account and excludes recorded donations',()=>{
  const state={node:'farm',staff:{id:'one'},food:{donations:[]}};
  const data=new Map();
  const storage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k),removeItem:k=>data.delete(k)};
  const draft=donationDraft(state,storage);
  assert.equal(draft.save({ref:'ABC'}),true);
  assert.equal(donationDraft({...state,staff:{id:'two'}},storage).read(),undefined);
  assert.equal(draft.read().ref,'ABC');
  state.food.donations.push({id:'ABC'});
  assert.equal(draft.read(),undefined);
  assert.equal(data.size,0);
});

test('pickup calendar uses UTC without volunteer details and missed status ends on collection',()=>{
  const slot={slotId:randomUUID(),at:0,until:900000,volunteer:'V-111',stage:'accepted'};
  const event=pickupCalendar(slot,0);
  assert.ok(event.includes('DTSTART:19700101T000000Z\r\nDTEND:19700101T001500Z'));
  assert.ok(!event.includes(slot.volunteer));
  assert.equal(missed(slot,900000),true);
  assert.equal(missed({...slot,stage:'collected'},900000),false);
  assert.equal(missed(slot,899999),false);
});

test('calendar comparison handles January and undated records',()=>{
  assert.equal(previousMonth('2026-01'),'2025-12');
  assert.equal(previousMonth('undated'),undefined);
});

test('urgent food ranks ahead of later stock with an overlapping ride',()=>{
  const gap={category:'produce',unit:'kg',zone:'Alameda',missing:4};
  const lot={...gap,remaining:3,availableFrom:0,availableUntil:90000000};
  const offers=[lot,{...lot,availableUntil:5000},{...lot,availableFrom:6000,category:'mobility:delivery',unit:'parcel'}];
  const result=recommendations({availability:[{owner:'farm',trusted:true,validUntil:1000,offers}]},gap,10);
  assert.equal(result[0].availableUntil,5000);
  assert.equal(result[1].trip.peer,'farm');
});
