import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {request} from 'node:https';
import {once} from 'node:events';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {initializeOne,loadConfig} from '../src/federation/config.js';
import {createNodeServer} from '../src/federation/http.js';
import {remoteOrigin,startRemote} from '../src/federation/remote.js';
import {createPeerCard} from '../src/federation/peer-card.js';
import {partnerAction} from '../src/federation/partners.js';
import {bootstrapStaff} from '../src/federation/staff.js';
import {googleRows,liveReview} from '../src/federation/live.js';
import {fresh,distance,simulate} from '../public/federation/network.js';

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'mesh-connected-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=initializeOne(dir,'farm','Test farm',17865).config;
  return {dir,file,config:loadConfig(file)};
}

test('HTTPS guest listener serves pickup assets and blocks staff and operator routes',async t=>{
  const {dir,config}=fixture(t);
  const key=join(dir,'key.pem'),cert=join(dir,'cert.pem'),opts=join(dir,'test.cnf');
  writeFileSync(opts,'[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=IP:127.0.0.1,DNS:other.invalid\n');
  execFileSync('openssl',['req','-new','-x509','-newkey','rsa:2048','-nodes','-days','1','-config',opts,'-keyout',key,'-out',cert],{stdio:'ignore'});
  const env={CIVICMESH_TLS_CERT:cert,CIVICMESH_TLS_KEY:key,CIVICMESH_PUBLIC_ORIGIN:'https://127.0.0.1:0'};
  const remote=remoteOrigin(env);
  assert.throws(()=>remoteOrigin({CIVICMESH_PUBLIC_ORIGIN:'http://example.invalid'}));
  const {node,handler}=createNodeServer(config,{remote,oauth:null});
  const server=startRemote(remote,handler,env);
  t.after(()=>{server.close();node.close();});
  await once(server,'listening');
  const call=(method,path,host=remote.host)=>new Promise((resolve,reject)=>{
    const r=request({hostname:'127.0.0.1',port:server.address().port,ca:readFileSync(cert),method,path,headers:{host}},res=>{
      res.resume();res.on('end',()=>resolve(res.statusCode));
    });
    r.on('error',reject);r.end();
  });
  assert.equal(await call('GET','/pickup'),200);
  assert.equal(await call('GET','/pickup.js'),200);
  assert.equal(await call('GET','/pickup','other.invalid'),404);
  assert.equal(await call('POST','/pickup'),403);
  assert.equal(await call('POST','/peer'),400);
  for(const path of ['/admin','/dashboard/api','/app/v1'])assert.equal(await call('POST',path),404);
  assert.equal(await call('GET','/'),404);
});

test('signed partner acceptance survives restart, requires explicit audience and supports removal',t=>{
  const {dir,config,file}=fixture(t);
  const peer=loadConfig(initializeOne(dir,'pantry','Test pantry',17866).config);
  const card=JSON.stringify(createPeerCard(peer));
  let {node}=createNodeServer(config,{oauth:null});
  try{
    const {keyFingerprint}=partnerAction(node,{action:'partner-inspect',card});
    assert.throws(()=>partnerAction(node,{action:'partner-accept',card,fingerprint:'wrong'}));
    const accept={action:'partner-accept',card,fingerprint:keyFingerprint};
    partnerAction(node,accept);
    assert.throws(()=>partnerAction(node,accept));
    node.close();
    node=createNodeServer(loadConfig(file),{oauth:null}).node;
    assert.equal(node.keys.pantry,peer.publicKey);
    assert.equal(node.canShare({visibility:'network'},'pantry'),false);
    assert.equal(node.canShare({visibility:'network',audience:{peers:['pantry'],groups:[]}},'pantry'),true);
    partnerAction(node,{action:'partner-remove',id:'pantry'});
    assert.ok(!node.keys.pantry);
  }finally{node.close();}
});

test('Sheets preview and approved Airtable refresh use private inventory and reject changed input',async t=>{
  const {config}=fixture(t);
  const header=['id','category','unit','quantity','zone','availableFrom','availableUntil'];
  const row=['donation','produce','kg','4','Alameda',new Date().toISOString(),new Date(Date.now()+86400000).toISOString()];
  const rows=await googleRows({CIVICMESH_SHEET_ID:'test-sheet-id',CIVICMESH_SHEET_TOKEN:'synthetic'},async(url,opts)=>{
    assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
    assert.equal(new URL(url).hostname,'sheets.googleapis.com');
    return Response.json({values:[header,row]});
  });
  let quantity=6;
  const oauth={preview:async()=>({rows:[{...rows[0],quantity}]})};
  const {node,server}=createNodeServer(config,{oauth});
  t.after(()=>{server.close();node.close();});
  const google=liveReview(node,'google',rows);
  assert.equal(node.state().ownOffers.length,0);
  liveReview(node,'google',rows,google.review);
  assert.equal(liveReview(node,'google',rows).changed,false);
  const {credential}=bootstrapStaff(node,'Test administrator');
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const call=review=>fetch(origin+'/dashboard/api',{method:'POST',headers:{origin,authorization:'Bearer '+credential},
    body:JSON.stringify({action:'live-review',provider:'airtable',review})});
  const first=(await (await call()).json()).result;
  quantity++;
  assert.equal((await call(first.review)).status,400);
  const next=(await (await call()).json()).result;
  assert.equal((await call(next.review)).status,200);
  assert.equal(node.state().ownOffers.length,2);
  assert.equal(node.available('any').offers.length,0);
});

test('pilot map excludes stale inventory and keeps simulation isolated',()=>{
  const s={peers:['garden'],availability:[{owner:'garden',trusted:true,validUntil:20,offers:[{remaining:2,availableUntil:50}]}]};
  assert.equal(fresh(s,'garden',10).length,1);
  assert.equal(fresh(s,'garden',20).length,0);
  assert.equal(distance('garden','east'),null);
  assert.ok(distance('garden','harbor')>2);
  assert.deepEqual(simulate(40,30,25,22),{planned:25,delivered:22,shortfall:8,discrepancy:3});
});
