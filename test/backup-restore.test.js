import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { initialize, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { NodeStore } from '../src/federation/store.js';
import { verifyBackup, backupNode, restoreNode, reconcileNode } from '../src/federation/recovery.js';
import { bootstrapStaff, authenticateStaff, recoverStaff } from '../src/federation/staff.js';
function setup(t) {
 const root=mkdtempSync(join(tmpdir(),'cm-backup-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 initialize(join(root,'nodes'),19300);
 return {root,config:loadConfig(join(root,'nodes','garden','node.json')),backup:join(root,'backup'),stage:join(root,'stage')};
}
const receipt=sourceHash=>({sourceHash,operator:'Synthetic operator',evidence:'Compared all surviving peer records and inventory ledger.',commitments:true,fulfillments:true,uncertainRequests:true,inventory:true,sequenceHistory:true,staffAccess:true});
test('snapshot captures committed WAL, preserves coordination, isolates HTTP/MCP and invalidates restored staff',async t=>{
 const {root,config,backup,stage}=setup(t);const nodes={};
 try {
  for(const id of ['harbor','garden'])nodes[id]=new FederationNode(loadConfig(join(root,'nodes',id,'node.json')),{transport:async(peer,m)=>nodes[peer].receive(m)});
  const staff=bootstrapStaff(nodes.garden,'Original administrator');
  await nodes.harbor.sync('garden');
  const intent=nodes.harbor.prepare('garden','offer-garden',10,'recover-test');nodes.harbor.approveIntent(intent.id);await nodes.harbor.act(intent.id);nodes.garden.approveReservation(intent.id);await nodes.harbor.act(intent.id);
  const fulfilled=nodes.harbor.prepare('garden','offer-garden',5,'fulfilled-test');
  nodes.harbor.approveIntent(fulfilled.id);await nodes.harbor.act(fulfilled.id);nodes.garden.approveReservation(fulfilled.id);await nodes.harbor.act(fulfilled.id);
  assert.equal((await nodes.harbor.act(fulfilled.id,'fulfill')).status,'fulfilled');
  // Lost response leaves a real uncertain intent, including its immutable retry key.
  nodes.harbor.transport=async(peer,m)=>{nodes[peer].receive(m);throw new Error('Reply lost');};
  assert.equal((await nodes.harbor.act(intent.id,'status')).status,'uncertain');
  const requesterConfig=loadConfig(join(root,'nodes','harbor','node.json'));
  const requesterBackup=join(root,'requester-backup'),requesterStage=join(root,'requester-stage');
  backupNode(requesterConfig,requesterBackup);restoreNode(requesterConfig,requesterBackup,requesterStage);
  const requesterStore=new NodeStore(join(requesterStage,'node.sqlite'));
  try {for(const bucket of ['intents','prepare_keys','meta']) {
   for(const record of nodes.harbor.store.all(bucket))assert.deepEqual(requesterStore.get(bucket,record.id),record);
  }} finally {requesterStore.close();}
  const before=nodes.garden.store.all('reservations');
  // Writer remains open: snapshot must include committed WAL, not just main file bytes.
  const manifest=backupNode(config,backup);
  assert.throws(()=>new FederationNode({...config,database:join(backup,'node.sqlite')}),/quarantined/);
  restoreNode(config,backup,stage);const staged=loadConfig(join(stage,'node.json'));
  assert.equal(statSync(join(stage,'private.pem')).mode&0o777,0o600);
  for(const entry of ['server.js','mcp.js']) {
   const run=spawnSync(process.execPath,[resolve('src/federation',entry)],{env:{...process.env,CIVICMESH_NODE_CONFIG:join(stage,'node.json')},encoding:'utf8',timeout:5000});
   assert.equal(run.status,1,run.stderr);assert.match(run.stderr,/quarantined/);assert.equal(run.stdout,'');
  }
  assert.throws(()=>reconcileNode(staged,receipt('wrong')),/match/);
  assert.throws(()=>reconcileNode(staged,{...receipt(manifest.sha256),inventory:false}),/receipt/);
  assert.throws(()=>new FederationNode(staged),/quarantined/);
  reconcileNode(staged,receipt(manifest.sha256));
  const restored=new FederationNode(staged);
  try {
   assert.deepEqual(restored.store.all('reservations'),before);
   assert.equal(restored.state().ownOffers.find(o=>o.id==='offer-garden').remaining,45);
   assert.equal(authenticateStaff(restored,'Bearer '+staff.credential),null);
   const fresh=recoverStaff(restored,staff.account.id);assert.ok(authenticateStaff(restored,'Bearer '+fresh.credential));
  } finally {restored.close();}
  assert.ok(authenticateStaff(nodes.garden,'Bearer '+staff.credential));
  assert.throws(()=>reconcileNode(staged,receipt(manifest.sha256)),/match/);
 } finally {for(const node of Object.values(nodes))node.close();}
});
test('stale snapshots remain quarantined; fulfilled, uncertain and sequence records survive; no overwrite',t=>{
 const {config,backup,stage}=setup(t);const node=new FederationNode(config);
 const records=[['reservations',{id:'fulfilled',status:'fulfilled'}],['intents',{id:'uncertain',status:'uncertain'}],['meta',{id:'sequence',value:99}]];
 for(const [bucket,record] of records)node.store.put(bucket,record);
 node.close();const manifest=backupNode(config,backup);const original=readFileSync(config.database);
 assert.equal(verifyBackup(config,backup,manifest.createdAt).stale,false);
 assert.equal(verifyBackup(config,backup,manifest.createdAt+86400000).stale,true);
 restoreNode(config,backup,stage);
 assert.throws(()=>backupNode(config,backup));assert.throws(()=>restoreNode(config,backup,stage));
 assert.deepEqual(readFileSync(config.database),original);
 const staged=loadConfig(join(stage,'node.json'));assert.throws(()=>new FederationNode(staged),/quarantined/);
 const store=new NodeStore(staged.database);try{for(const [bucket,record] of records)assert.deepEqual(store.get(bucket,record.id),record);}finally{store.close();}
 assert.equal(JSON.parse(readFileSync(join(backup,'manifest.json'))).sha256,manifest.sha256);
});
test('wrong identity, tampered snapshot and corrupt database are rejected',t=>{
 const {root,config,backup,stage}=setup(t);backupNode(config,backup);
 const other=loadConfig(join(root,'nodes','harbor','node.json'));
 assert.throws(()=>restoreNode(other,backup,stage),/mismatch/);
 writeFileSync(join(backup,'node.sqlite'),'corrupt');assert.throws(()=>restoreNode(config,backup,stage),/checksum/);
 assert.throws(()=>verifyBackup(config,backup),/checksum/);
 writeFileSync(config.database,'corrupt');assert.throws(()=>backupNode(config,join(root,'bad')));
});
