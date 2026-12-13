import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { register } from '../src/federation/register.js';
import { loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { authenticateStaff } from '../src/federation/staff.js';
import { dashboardState, dashboardCommand, saveInventory } from '../src/federation/dashboard.js';
import { suggestions, schedule } from '../public/federation/workspace.js';

test('registration and private stock for all ten applications',t=>{
  const root=mkdtempSync(join(tmpdir(),'desk-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const create=name=>register(root,'pilot','Pilot pantry',18990,name);
  assert.throws(()=>create(' '));
  assert.equal(existsSync(join(root,'pilot')),false);
  const org=create('Pilot lead');
  assert.throws(()=>create('Another lead'),/already exists/);
  const node=new FederationNode(loadConfig(org.config));
  try {
    assert.equal(authenticateStaff(node,'Bearer '+org.credential).role,'administrator');
    const {catalog}=dashboardState(node);
    assert.equal(catalog.length,10);
    for (const profile of catalog) {
      const {category,unit}=profile.resources[0];
      const offer={id:randomUUID(),category,unit,quantity:3,zone:'Alameda',visibility:'private',
        availableFrom:Date.now(),availableUntil:Date.now()+3600000};
      const command=dashboardCommand.parse({action:'publish',offer,revision:0});
      saveInventory(node,command);
      assert.throws(()=>saveInventory(node,command),/Refresh/);
      saveInventory(node,{revision:1,offer:{...offer,quantity:5}});
      assert.throws(()=>saveInventory(node,{revision:2,offer:{...offer,visibility:'network'}}),/trusted peer/);
    }
    assert.equal(node.available('partner').offers.length,0);
    assert.equal(node.state().ownOffers.length,10);
    assert.ok(node.state().ownOffers.every(o=>o.remaining===5));
  } finally { node.close(); }
});

test('pair pantry and delivery quantities only during overlapping signed availability',()=>{
  const food={category:'pantry_boxes',unit:'box',quantity:4};
  const ride={category:'mobility:delivery',unit:'parcel',quantity:1};
  const offer={...food,id:'box',remaining:4,zone:'Alameda',availableFrom:10,availableUntil:90};
  const delivery={...offer,...ride,id:'van',availableFrom:25,availableUntil:110};
  const s={owner:'supplier',trusted:true,validUntil:65,offers:[offer,delivery]};
  const find=(snapshot=s)=>suggestions([snapshot],food,ride,'Alameda',20,15,80);
  assert.deepEqual(find()[0].window,{from:25,until:80});
  assert.deepEqual(find()[0].items.map(i=>i.quantity),[4,1]);
  for(const change of [{zone:'Oakland'},{remaining:0},{unit:'box'},{availableFrom:80}])
    assert.equal(find({...s,offers:[offer,{...delivery,...change}]}).length,0);
  for(const change of [{trusted:false},{validUntil:20},{stale:true}])
    assert.equal(find({...s,...change}).length,0);
});

test('schedule orders uncertain requests, hold deadlines, handoffs and stock expiry',()=>{
  const terms={supplier:'garden',category:'produce',quantity:3,unit:'kg',availableFrom:40,availableUntil:60};
  const state={node:'pilot',intents:[{terms,status:'committed'},{terms,status:'uncertain'},{terms,status:'fulfilled'}],
    reservations:[{terms,status:'held',holdUntil:30}],ownOffers:[{...terms,remaining:2,availableUntil:50}]};
  assert.deepEqual(schedule(state,10).map(e=>e.at),[0,30,40,50,60]);
  assert.deepEqual(schedule(state,55).map(e=>e.at),[0,30,60]);
});
