import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hubs,hubAvailability} from '../design/alameda-map/neighborhood-model.js';
import {organizations} from '../src/fixtures.js';
import {initialize,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {dashboardState} from '../src/federation/dashboard.js';
const state={node:'harbor',peers:['garden'],availability:[]};

test('six illustrative hubs match independent node identities; Oakland stays an inset',()=>{
 assert.deepEqual(hubs.map(h=>h.id).sort(),organizations.map(o=>o.id).sort());
 assert.equal(new Set(hubs.map(h=>h.id)).size,6);assert.match(hubs.find(h=>h.id==='east').place,/Oakland.*inset/);
 assert.ok(hubs.every(h=>!('url' in h)&&!('quantity' in h)&&!('address' in h)));
});
test('map never invents live stock, trust or online status from its illustration',()=>{
 assert.equal(hubAvailability(state,'harbor',100).kind,'local');
 assert.equal(hubAvailability(state,'garden',100).kind,'unknown');
 assert.equal(hubAvailability(state,'east',100).kind,'untrusted');
 const s={...state,availability:[{owner:'garden',trusted:true,validUntil:200,offers:[{remaining:3,availableUntil:190},{remaining:0,availableUntil:190},{remaining:8,availableUntil:99}]}]};
 assert.deepEqual(hubAvailability(s,'garden',100),{kind:'cached',label:'1 cached offer',count:1});
 assert.equal(hubAvailability(s,'garden',190).count,0);assert.equal(hubAvailability(s,'garden',200).kind,'stale');
 s.availability[0].trusted=false;assert.equal(hubAvailability(s,'garden',100).kind,'untrusted');
 s.availability[0].trusted=true;s.peers=[];assert.equal(hubAvailability(s,'garden',100).kind,'untrusted');
});
test('map projection preserves signed peer ownership and expires safely when the owner goes offline',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cm-map-'));const nodes={};let offline=false,now=Date.now();
 try{initialize(root,19880);for(const id of ['harbor','garden'])nodes[id]=new FederationNode(loadConfig(join(root,id,'node.json')),{clock:()=>now,transport:async(peer,request)=>{if(offline)throw new Error('Offline');return nodes[peer].receive(request);}});
 await nodes.harbor.sync('garden');let s=dashboardState(nodes.harbor);assert.equal(hubAvailability(s,'garden',now).kind,'cached');
 const snapshot=s.availability.find(a=>a.owner==='garden');assert.ok(snapshot.offers.length);assert.ok(!snapshot.offers.some(o=>o.id==='offer-private'));
 const offersBefore=JSON.stringify(nodes.harbor.state().ownOffers);offline=true;await assert.rejects(nodes.harbor.sync('garden'));
 s=dashboardState(nodes.harbor);assert.equal(hubAvailability(s,'garden',now).kind,'cached');assert.doesNotMatch(hubAvailability(s,'garden',now).label,/online/i);
 now=snapshot.validUntil;assert.equal(hubAvailability(s,'garden',now).kind,'stale');assert.equal(hubAvailability(s,'garden',now).count,0);
 assert.equal(JSON.stringify(nodes.harbor.state().ownOffers),offersBefore);assert.equal(nodes.harbor.state().reservations.length,0);
 }finally{for(const n of Object.values(nodes))n.close();rmSync(root,{recursive:true,force:true});}
});
test('illustration is self-contained and labels fictional locations with source attribution',()=>{
 const svg=readFileSync(new URL('../design/alameda-map/alameda-island.svg',import.meta.url),'utf8');assert.match(svg,/Not for navigation/);assert.match(svg,/Map data © OpenStreetMap contributors/);assert.match(svg,/ODbL 1.0/);assert.match(svg,/Oakland partner/);assert.doesNotMatch(svg,/<script|<foreignObject|\bon\w+=|(?:href|src)="https?:/i);
});
