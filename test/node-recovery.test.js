import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,unlinkSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {initialize,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {NodeStore} from '../src/federation/store.js';

function fixture(t) {
 const root=mkdtempSync(join(tmpdir(),'cm-recovery-'));
 initialize(root,19200);t.after(()=>rmSync(root,{recursive:true,force:true}));
 const config=loadConfig(join(root,'harbor','node.json'));
 return {root,config,path:config.database};
}

test('HTTP and MCP startup refuse a missing database without reseeding or changing keys', t=>{
 const {root,config,path}=fixture(t);
 const keyPath=join(root,'harbor','private.pem'),key=readFileSync(keyPath);
 unlinkSync(path);
 // Lost-main-file recovery must not delete surviving evidence sidecars.
 writeFileSync(path+'-wal','recovery evidence');
 const env={...process.env,CIVICMESH_NODE_CONFIG:join(root,'harbor','node.json')};
 for(const entry of ['src/federation/server.js','src/federation/mcp.js']) {
  const run=spawnSync(process.execPath,[resolve(entry)],{env,encoding:'utf8',timeout:5000});
  assert.equal(run.status,1,run.stderr);assert.match(run.stderr,/node-recovery\.md/);
  assert.equal(run.stdout,'');assert.equal(existsSync(path),false);
  assert.deepEqual(readFileSync(keyPath),key);assert.equal(readFileSync(path+'-wal','utf8'),'recovery evidence');
 }
 assert.throws(()=>new FederationNode(config),/database unavailable/);
 assert.throws(()=>initialize(root),/already exist/);
 assert.equal(existsSync(path),false);
});

for(const kind of ['empty','corrupt','schema-only','missing-identity','wrong-owner']) {
 test(`node refuses ${kind} database without synthetic reseeding`,t=>{
  const {config,path}=fixture(t);
  if(['empty','corrupt','schema-only'].includes(kind)) {
   unlinkSync(path);
   if(kind==='empty')writeFileSync(path,'');
   else if(kind==='corrupt')writeFileSync(path,'not a database');
   else {const db=new DatabaseSync(path);db.exec('CREATE TABLE node_objects(bucket TEXT,id TEXT,body TEXT NOT NULL,PRIMARY KEY(bucket,id))');db.close();}
  }else{
   const db=new DatabaseSync(path);
   if(kind==='missing-identity')db.exec("DELETE FROM node_objects WHERE bucket='meta' AND id='identity'");
   else {const r=JSON.parse(db.prepare("SELECT body FROM node_objects WHERE bucket='meta' AND id='identity'").get().body);r.owner='garden';db.prepare("UPDATE node_objects SET body=? WHERE bucket='meta' AND id='identity'").run(JSON.stringify(r));}
   db.close();
  }
  assert.throws(()=>new FederationNode(config),/database unavailable|identity is missing|another identity/);
  if(!['empty','corrupt'].includes(kind)) {
   const db=new DatabaseSync(path,{readOnly:true});
   const count=db.prepare("SELECT count(*) AS n FROM node_objects WHERE bucket='meta' AND id='identity'").get().n;
   assert.equal(count,kind==='wrong-owner'?1:0);db.close();
  }
 });
}

test('restoring complete stopped-node state preserves commitments and signing identity',async t=>{
 const {root,config,path}=fixture(t);const nodes={};
 try {
  for(const id of ['harbor','garden'])nodes[id]=new FederationNode(loadConfig(join(root,id,'node.json')),{transport:async(peer,m)=>nodes[peer].receive(m)});
  await nodes.harbor.sync('garden');const i=nodes.harbor.prepare('garden','offer-garden',40,'recover');
  nodes.harbor.approveIntent(i.id);await nodes.harbor.act(i.id);nodes.garden.approveReservation(i.id);
  assert.equal((await nodes.harbor.act(i.id)).status,'committed');
  const supplierPath=join(root,'garden','node.sqlite');
  const before=nodes.garden.state();nodes.garden.close();delete nodes.garden;
  // Closing the only writer checkpoints the DB: this is not a live-file copy.
  const backup=readFileSync(supplierPath);unlinkSync(supplierPath);
  const supplierConfig=loadConfig(join(root,'garden','node.json'));
  assert.throws(()=>new FederationNode(supplierConfig),/database unavailable/);
  assert.equal(existsSync(supplierPath),false);
  writeFileSync(supplierPath,backup,{mode:0o600,flag:'wx'});
  nodes.garden=new FederationNode(supplierConfig);
  assert.deepEqual(nodes.garden.state().reservations,before.reservations);
  assert.equal(nodes.garden.state().ownOffers.find(o=>o.id==='offer-garden').remaining,20);
  assert.equal((await nodes.harbor.act(i.id)).status,'committed');
  assert.equal(nodes.garden.state().reservations.length,1);
 }finally{for(const n of Object.values(nodes))n.close();}
});

test('existing-only opening handles URI punctuation and initialization refuses overwrite',t=>{
 const root=mkdtempSync(join(tmpdir(),'cm-path-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const path=join(root,'state ?mode=rwc#test.sqlite');
 assert.throws(()=>new NodeStore(path),/database unavailable/);assert.equal(existsSync(path),false);
 const created=new NodeStore(path,{initialize:true});created.put('test',{id:'keep',value:7});created.close();
 assert.throws(()=>new NodeStore(path,{initialize:true}),/database unavailable/);
 const reopened=new NodeStore(path);assert.equal(reopened.get('test','keep').value,7);reopened.close();
 const missing=join(root,'absent','node.sqlite');assert.throws(()=>new NodeStore(missing),/database unavailable/);assert.equal(existsSync(join(root,'absent')),false);
});
