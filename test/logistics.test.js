import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initialize,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {matchOffers,proposeRun,approveRun,pickupRun,deliverRun,cancelRun} from '../src/federation/logistics.js';
async function fixture(fn){
 const root=mkdtempSync(join(tmpdir(),'cm-logistics-'));const nodes={};let now=Date.now(),offline=false;
 try{initialize(root,19900);for(const id of ['harbor','garden','wheels'])nodes[id]=new FederationNode(loadConfig(join(root,id,'node.json')),{clock:()=>now,transport:async(peer,request)=>{if(offline)throw new Error('Offline');return nodes[peer].receive(request);}});
 const publish=(id,category,unit)=>nodes[id].publishOffer({visibility:'network',id:'test-'+id,category,unit,quantity:10,zone:'Alameda',availableFrom:now-1000,availableUntil:now+3600000});
 publish('garden','prepared_meals','meal');publish('wheels','transport','trip');
 const reserve=async(peer,qty,key)=>{await nodes.harbor.sync(peer);const i=nodes.harbor.prepare(peer,'test-'+peer,qty,key);nodes.harbor.approveIntent(i.id);await nodes.harbor.act(i.id);nodes[peer].approveReservation(i.id);await nodes.harbor.act(i.id);return i.id;};
 const food=await reserve('garden',4,'food'),trip=await reserve('wheels',1,'trip');
 await fn({nodes,food,trip,reserve,now:()=>now,advance:n=>now+=n,offline:v=>offline=v,plan:key=>({key,reservations:[food,trip],pickupAt:now+1000,deliverBy:now+60000})});
 }finally{for(const n of Object.values(nodes))n.close();rmSync(root,{recursive:true,force:true});}
}
test('matching filters stale, untrusted, insufficient and mismatched offers',()=>fixture(async f=>{
 const n=f.nodes.harbor,q={category:'prepared_meals',quantity:4,zone:'Alameda',from:f.now(),until:f.now()+60000};
 assert.ok(matchOffers(n,q).some(o=>o.offerId==='test-garden'));
 assert.equal(matchOffers(n,{...q,quantity:10000}).length,0);assert.equal(matchOffers(n,{...q,zone:'Oakland'}).length,0);
 delete n.peers.garden;assert.equal(matchOffers(n,q).length,0);f.advance(121000);assert.throws(()=>matchOffers(n,q),/expired/);
}));
test('owner commitments, competing assignments, immutable retry keys and cancellation',()=>fixture(async f=>{
 const n=f.nodes.harbor,p=f.plan('one'),r=proposeRun(n,p);assert.equal(proposeRun(n,p).id,r.id);
 assert.throws(()=>proposeRun(n,{...p,deliverBy:p.deliverBy+1}),/reused/);
 approveRun(n,r.id);const second=proposeRun(n,f.plan('two'));assert.throws(()=>approveRun(n,second.id),/already assigned/);
 const before=JSON.stringify(f.nodes.garden.state().reservations);cancelRun(n,r.id);assert.equal(JSON.stringify(f.nodes.garden.state().reservations),before);
 assert.equal(approveRun(n,second.id).status,'approved');
}));
test('offline pickup fails closed, handoff retries same reservations and duplicate delivery is safe',()=>fixture(async f=>{
 const n=f.nodes.harbor,r=proposeRun(n,f.plan('one'));approveRun(n,r.id);await assert.rejects(pickupRun(n,r.id),/not started/);f.advance(1000);f.offline(true);
 await assert.rejects(pickupRun(n,r.id),/unavailable/);assert.equal(n.state().deliveryRuns[0].status,'approved');f.offline(false);
 assert.equal((await pickupRun(n,r.id)).status,'picked_up');f.offline(true);await assert.rejects(deliverRun(n,r.id),/incomplete/);f.offline(false);
 assert.equal((await deliverRun(n,r.id)).status,'delivered');assert.equal((await deliverRun(n,r.id)).status,'delivered');
 assert.equal(f.nodes.garden.state().reservations.filter(r=>r.status==='fulfilled').length,1);
}));
test('missed windows and post-pickup cancellation never reassign or release stock',()=>fixture(async f=>{
 const n=f.nodes.harbor,r=proposeRun(n,f.plan('one'));approveRun(n,r.id);f.advance(61000);await assert.rejects(pickupRun(n,r.id),/window missed/);cancelRun(n,r.id);
 const second=proposeRun(n,f.plan('two'));approveRun(n,second.id);f.advance(1000);await pickupRun(n,second.id);assert.equal(cancelRun(n,second.id).status,'attention');
 const third=proposeRun(n,f.plan('three'));assert.throws(()=>approveRun(n,third.id),/already assigned/);
 assert.equal(f.nodes.garden.state().reservations[0].status,'committed');
}));
test('proposals reject missing transport, duplicate reservations and uncommitted approval',()=>fixture(async f=>{
 const n=f.nodes.harbor,p=f.plan('bad');assert.throws(()=>proposeRun(n,{...p,reservations:[f.food,f.food]}));
 const r=proposeRun(n,p),i=n.store.get('intents',f.food);i.status='uncertain';n.store.put('intents',i);assert.throws(()=>approveRun(n,r.id),/Every owner/);
}));
