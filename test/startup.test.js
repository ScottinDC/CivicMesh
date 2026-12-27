import {bootstrapStaff} from '../src/federation/staff.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fork,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {FederationNode} from '../src/federation/node.js';
import {initialize,loadConfig} from '../src/federation/config.js';
import {freePort,stopPeerProcess} from '../src/federation/process.js';

// Execute the entry point selected by npm start; never touch real node data.
test('default startup serves the selected independent node and CLI preserves timing', async () => {
 const root=mkdtempSync(join(tmpdir(),'cm-startup-'));let child;
 try {
  const scripts=JSON.parse(readFileSync('package.json')).scripts;
  assert.equal(scripts.start,'node src/federation/server.js');
  assert.equal(scripts.demo,'node src/server.js');
  const entry=resolve(scripts.start.slice('node '.length));
  const env={...process.env,CIVICMESH_FEDERATION_DIR:root};delete env.CIVICMESH_NODE_CONFIG;
  const missing=spawnSync(process.execPath,[entry],{env,encoding:'utf8',timeout:10000});
  assert.equal(missing.status,1);assert.match(missing.stderr,/federation:init/);assert.equal(existsSync(join(root,'harbor')),false);
  initialize(root,19800);
  const path=join(root,'garden','node.json'),config=JSON.parse(readFileSync(path));config.port=await freePort();writeFileSync(path,JSON.stringify(config));
  const now=Date.now(),window={from:now+600000,until:now+1200000};
  const owner=new FederationNode(loadConfig(join(root,'harbor','node.json')));
  const requester=new FederationNode(loadConfig(path),{transport:async(_,message)=>owner.receive(message)});
  env.CIVICMESH_STAFF_TOKEN=bootstrapStaff(requester,'Test administrator').credential;
  try{owner.publishOffer({visibility:'network',id:'timed',category:'prepared_meals',unit:'meal',quantity:10,zone:'Alameda',availableFrom:now,availableUntil:now+3600000});await requester.sync('harbor');}finally{requester.close();owner.close();}
  child=fork(entry,['garden'],{env,stdio:['ignore','ignore','ignore','ipc']});
  const [ready]=await once(child,'message',{signal:AbortSignal.timeout(10000)});assert.equal(ready.node,'garden');
  const response=await fetch(`http://127.0.0.1:${config.port}/health`);assert.equal((await response.json()).node,'garden');
  assert.equal((await fetch(`http://127.0.0.1:${config.port}/`)).status,200);
  const cli=spawnSync(process.execPath,['src/federation/cli.js','garden','prepare','harbor','timed','1','cli-window',String(window.from),String(window.until)],{env,encoding:'utf8',timeout:10000});
  assert.equal(cli.status,0,cli.stderr);const draft=JSON.parse(cli.stdout);
  assert.equal(draft.terms.availableFrom,window.from);assert.equal(draft.terms.availableUntil,window.until);
 }finally{await stopPeerProcess(child);rmSync(root,{recursive:true,force:true});}
});
