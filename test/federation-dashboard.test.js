import {bootstrapStaff} from '../src/federation/staff.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { initialize, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { createNodeServer } from '../src/federation/http.js';
import { requestActions, offerUsable } from '../public/federation/dashboard-view.js';

test('dashboard access, two-party approval, lost commit response and same-ID recovery', async () => {
 const root=mkdtempSync(join(tmpdir(),'civicmesh-dashboard-'));const nodes={},servers=[],urls={},configs={},credentials={};let loseReply=false;
 try {initialize(root,19880);
 for(const id of ['harbor','garden']){const config=configs[id]=loadConfig(join(root,id,'node.json'));nodes[id]=new FederationNode(config,{transport:async(peer,message)=>{const result=nodes[peer].receive(message);if(loseReply&&message.operation==='commit')throw new Error('Lost reply');return result;}});credentials[id]=bootstrapStaff(nodes[id],'Test administrator').credential;const {server}=createNodeServer(config,{node:nodes[id]});servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening');urls[id]=`http://127.0.0.1:${server.address().port}`;}
 const post=async(id,command,headers={})=>{const r=await fetch(urls[id]+'/dashboard/api',{method:'POST',headers:{Origin:urls[id],Authorization:`Bearer ${credentials[id]}`,...headers},body:JSON.stringify(command)});return {status:r.status,...await r.json()};};
 for(const path of ['/neighborhood.js','/neighborhood-model.js','/neighborhood.css','/alameda-island.svg','/map-positions.css','/alameda-geography.geojson']) assert.equal((await fetch(urls.harbor+path)).status,404);
 for(const path of ['/','/dashboard.js','/coordination.js','/dashboard-view.js','/workspace.js','/food.js','/pilot.js','/operations.js','/network.js','/pilot-map.svg','/pilot-pins.css','/pickup','/pickup.js','/dashboard.css']){const r=await fetch(urls.harbor+path);assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.equal(r.headers.get('cache-control'),'no-store');assert.ok(!(await r.text()).includes(credentials.harbor));}
 for(const origin of ['null','https://evil.invalid',urls.garden,''])assert.equal((await post('harbor',{action:'state'},{Origin:origin})).status,403);
 assert.equal((await post('harbor',{action:'state'},{Authorization:`Bearer ${credentials.garden}`})).status,403);
 assert.equal((await post('harbor',{action:'state'},{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await post('harbor',{action:'state',actor:'garden'})).status,400);
 assert.equal((await post('harbor',{action:'publish',offer:{}})).status,400);
 assert.equal((await fetch(urls.harbor+'/admin',{method:'POST',headers:{Origin:urls.harbor,Authorization:`Bearer ${credentials.harbor}`},body:'{}'})).status,403);
 const state=(await post('harbor',{action:'state'})).result;assert.equal(state.node,'harbor');assert.doesNotMatch(JSON.stringify(state),/PRIVATE KEY|adminToken/);
 const lot={action:'publish',revision:0,offer:{id:crypto.randomUUID(),category:'produce',unit:'kg',
   quantity:8,zone:'Alameda',availableFrom:Date.now(),availableUntil:Date.now()+3600000,
   visibility:'network',audience:{peers:['harbor'],groups:[]}}};
 assert.equal((await post('garden',lot)).status,200);
 assert.equal((await post('garden',lot)).status,400);
 const viewer=(await post('garden',{action:'staff-create',role:'viewer',name:'Observer'})).result;
 assert.equal((await post('garden',{...lot,revision:1},{Authorization:'Bearer '+viewer.credential})).status,403);
 const target={action:'food-target',category:'produce',zone:'Alameda',minimum:12};
 const observer={Authorization:'Bearer '+viewer.credential};
 const profile={action:'desk-profile',areas:['Alameda','Oakland'],hours:'Mon–Fri 9am–4pm'};
 for(const command of [{action:'food-shift'},{action:'food-schedule'},{action:'food-preferences'},{action:'food-feedback'},{action:'live-review'},{action:'partner-accept'},{action:'partner-remove'},{action:'food-alerts'},{action:'sheet-preview'},{action:'food-correct'},{action:'pickup-link'},profile,{action:'desk-invite'},{action:'food-intake'}])
   assert.equal((await post('garden',command,observer)).status,403);
 assert.equal((await post('garden',profile)).status,200);
 assert.deepEqual((await post('garden',{action:'state'})).result.profile.areas,profile.areas);
 const invite=await post('garden',{action:'desk-invite'});
 assert.equal(invite.result.format,'civicmesh-peer-card/1');
 assert.ok(invite.result.signature);
 assert.equal(invite.result.privateKey,undefined);
 assert.equal((await post('garden',target,observer)).status,403);
 assert.equal((await post('garden',{action:'food-assign'},observer)).status,403);
 assert.equal((await post('garden',{...target,category:'housing:emergency_bed'})).status,400);
 assert.equal((await post('garden',target)).status,200);
 assert.equal((await post('garden',{action:'state'})).result.food.targets[0].minimum,12);
 assert.ok(nodes.garden.available('harbor').offers.some(o=>o.id===lot.offer.id));
 assert.ok(!nodes.garden.available('bridge').offers.some(o=>o.id===lot.offer.id));
 const limited=(await post('harbor',{action:'staff-create',role:'viewer',name:'Read only'})).result;
 const restricted={Authorization:'Bearer '+limited.credential};
 for(const id of ['harbor','garden'])credentials[id]=(await post(id,{action:'staff-create',name:`${id} Approver`,role:'approver'})).result.credential;
 await post('harbor',{action:'sync',peer:'garden'});
 const offer=nodes.garden.state().ownOffers.find(o=>o.id==='offer-garden');
 const query={category:offer.category,quantity:40,zone:offer.zone,from:Math.max(Date.now(),offer.availableFrom)+60000,until:offer.availableUntil-60000};
 const matched=(await post('harbor',{action:'match-offers',query})).result.find(o=>o.offerId==='offer-garden');
 assert.equal(matched.from,query.from);assert.equal(matched.until,query.until);
 const command={action:'prepare',peer:'garden',offerId:'offer-garden',quantity:40,key:'dashboard-request',window:{from:matched.from,until:matched.until}};
 assert.equal((await post('harbor',{...command,window:{from:matched.from}})).status,400);
 const draft=(await post('harbor',command)).result;assert.equal((await post('harbor',command)).result.id,draft.id);
 assert.equal(draft.terms.availableFrom,query.from);assert.equal(draft.terms.availableUntil,query.until);
 assert.equal((await post('harbor',{...command,window:{...command.window,until:query.until-1}})).status,400);
 const second=(await post('harbor',{action:'prepare',peer:'garden',offerId:lot.offer.id,quantity:1,key:'second-request'})).result;
 const link={action:'thread-link',key:crypto.randomUUID(),kind:'co_required',ids:[draft.id,second.id]};
 assert.equal((await post('harbor',link,restricted)).status,403);
 assert.equal((await post('harbor',{...link,actor:'forged'})).status,400);
 const thread=(await post('harbor',link)).result;
 assert.equal((await post('harbor',link)).result.id,thread.id);
 assert.equal((await post('harbor',{action:'state'},restricted)).result.threads,undefined);
 assert.equal((await post('harbor',{action:'thread-list'},restricted)).status,403);
 assert.equal((await post('harbor',{action:'thread-list'})).result.length,1);
 assert.equal((await post('garden',{action:'thread-list'})).result.length,0);
 const act=(id,action)=>post(id,{action,id:draft.id});
 assert.equal((await act('harbor','coordinate')).status,400);
 await act('harbor','approve-intent');assert.equal((await act('harbor','coordinate')).result.status,'proposed');
 assert.equal((await act('harbor','approve-reservation')).status,400);
 assert.equal((await act('garden','approve-reservation')).result.status,'held');
 const decision=nodes.garden.state().audit.find(e=>e.action==='owner_human_decision');assert.equal(decision.actor.name,'garden Approver');assert.equal(decision.actor.role,'approver');
 loseReply=true;assert.equal((await act('harbor','coordinate')).result.status,'uncertain');loseReply=false;
 assert.equal((await post('harbor',{action:'state'})).result.threads[0].flags.uncertain,true);
 assert.equal((await act('harbor','coordinate')).result.status,'committed');
 assert.equal(nodes.garden.state().reservations.length,1);assert.equal(nodes.garden.state().ownOffers.find(o=>o.id==='offer-garden').remaining,20);
 assert.equal((await act('harbor','fulfill')).result.status,'fulfilled');await post('garden',{action:'flush'});const count=nodes.garden.state().messages.length;await post('garden',{action:'flush'});assert.equal(nodes.garden.state().messages.length,count);
 } finally {for(const s of servers){s.closeAllConnections();await new Promise(r=>s.close(r));}for(const n of Object.values(nodes))n.close();rmSync(root,{recursive:true,force:true});}
});
test('dashboard actions distinguish uncertainty, approval, receipt and stale discovery',()=>{
 const draft={status:'draft',approved:false,terms:{requestUntil:100}};
 assert.deepEqual(requestActions(draft,101),[]);assert.equal(requestActions(draft,99)[0][0],'approve-intent');
 assert.equal(requestActions({...draft,approved:true},99)[0][0],'coordinate');
 assert.equal(requestActions({status:'committed'},99)[0][0],'fulfill');
 assert.equal(requestActions({status:'uncertain',pendingAction:'fulfill'},99)[1][0],'fulfill');
 assert.deepEqual(requestActions({status:'held',remote:{holdUntil:99}},99),[['status','Check owner status']]);
 assert.deepEqual(requestActions({status:'held',pendingAction:'commit'},99),[['status','Check owner status']]);
 assert.deepEqual(requestActions({status:'fulfilled'},99),[]);
 assert.equal(offerUsable({trusted:true,validUntil:100},{availableUntil:200,remaining:1},100),false);
 assert.equal(offerUsable({trusted:false,validUntil:200},{availableUntil:200,remaining:1},100),false);
});
