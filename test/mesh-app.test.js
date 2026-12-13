import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { initializeOne,loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { createNodeServer } from '../src/federation/http.js';
import { recordReceipt,verifyHistory } from '../src/federation/ledger.js';
import { issueApp,revokeApp } from '../src/app/api.js';
import { scopedClient } from '../src/app/scoped.js';
import food from '../profiles/food.json' with { type:'json' };
import housing from '../profiles/housing.json' with { type:'json' };

async function mesh(t) {
  const root = mkdtempSync(join(tmpdir(),'mesh-app-'));
  const nodes = {}, configs = {};
  let lose = false, now = Date.now();
  t.after(() => {
    for (const n of Object.values(nodes)) n.close();
    rmSync(root,{recursive:true,force:true});
  });
  for (const [i,id] of ['supplier','pantry','rides'].entries())
    configs[id] = loadConfig(initializeOne(root,id,id,18100+i).config);
  for (const c of Object.values(configs)) {
    c.groups = { partners:['pantry'], transport:['rides','pantry'] };
    for (const other of Object.values(configs)) if (other !== c)
      c.peers[other.id] = {publicKey:other.publicKey,url:'http://127.0.0.1:' + other.port + '/peer'};
    nodes[c.id] = new FederationNode(c,{clock:()=>now,transport:async (peer,message)=>{
      const response = nodes[peer].receive(message);
      if (lose && message.operation === 'commit') { lose = false; throw new Error('Lost reply'); }
      return response;
    }});
  }
  const {server} = createNodeServer(configs.pantry,{node:nodes.pantry,oauth:null});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections(); await new Promise(resolve=>server.close(resolve));});
  const baseUrl = 'http://127.0.0.1:' + server.address().port;
  const grant = (profile,scopes) => {
    const a = issueApp(nodes.pantry,{profile,scopes,peers:['supplier'],days:1});
    return {...a,baseUrl,call:scopedClient({baseUrl,token:a.token})};
  };
  const offer = {id:'allocation',category:'prepared_meals',unit:'meal',quantity:40,zone:'West',
    availableFrom:now,availableUntil:now+3600000,visibility:'network',audience:{peers:[],groups:['partners']}};
  const query = {category:offer.category,unit:offer.unit,quantity:40,zone:'West',from:now,until:now+60000};
  return {...nodes,grant,offer,query,loseReply:()=>lose=true,advance:ms=>now+=ms};
}

test('three nodes enforce group access, recover a lost commit and reconcile signed observations',async t=>{
  const {supplier,pantry,rides,grant,offer,query,loseReply} = await mesh(t);
  supplier.publishOffer(offer);
  supplier.publishOffer({...offer,id:'trip',category:'transport',unit:'trip',quantity:1,audience:{peers:['rides'],groups:[]}});
  const visible = await rides.sync('supplier');
  assert.deepEqual(visible.offers.map(o=>o.id),['trip']);
  assert.doesNotMatch(JSON.stringify(visible),/partners|audience|privateCaseNote/);
  const {call} = grant(food,['sync','draft','search','coordinate','report','slot','activity']);
  await call('sync','supplier');
  const [m] = await call('search',query);
  const draft = {peer:m.owner,offerId:m.offerId,key:randomUUID(),quantity:40,window:{from:m.from,until:m.until}};
  const {id} = await call('draft',draft);
  assert.equal((await call('draft',draft)).id,id);
  await assert.rejects(call('coordinate',id));
  pantry.approveIntent(id);
  await call('coordinate',id);
  supplier.approveReservation(id);
  loseReply();
  assert.equal((await call('coordinate',id)).status,'uncertain');
  assert.equal((await call('coordinate',id)).status,'committed');
  assert.equal(supplier.used(offer.id),40);
  await call('slot',{reservationId:id,slotId:randomUUID()});
  await assert.rejects(call('slot',{reservationId:id,slotId:randomUUID()}));
  const report = {reservationId:id,eventId:randomUUID(),unit:'meal',outcome:'collected',quantity:40};
  const pickup = recordReceipt(supplier,report);
  assert.deepEqual(recordReceipt(pantry,pickup,true),pickup);
  assert.throws(()=>recordReceipt(pantry,{...pickup,quantity:39},true));
  const received = {...report,eventId:randomUUID(),outcome:'received',quantity:38,reason:'shortage'};
  const receipt = await call('report',received);
  assert.deepEqual(await call('report',received),receipt);
  const [pickupStatus] = await call('activity');
  assert.equal(pickupStatus.claimed,true);
  assert.deepEqual(pickupStatus.report,{eventId:received.eventId,outcome:'received',quantity:38});
  recordReceipt(supplier,receipt,true);
  const resolution = await call('report',{...received,eventId:randomUUID(),corrects:received.eventId,outcome:'resolved'});
  recordReceipt(supplier,resolution,true);
  assert.equal(supplier.store.count('receipts'),3);
  assert.equal(rides.store.count('receipts'),0);
  assert.ok(verifyHistory(supplier).sequence > 0);
  const event = supplier.store.all('audit')[0];
  supplier.store.put('audit',{...event,action:'modified'});
  assert.throws(()=>verifyHistory(supplier));
});

test('scoped MCP preview rejects personal fields, cannot approve or publish and respects revocation',async t=>{
  const {grant,pantry,offer,query,advance} = await mesh(t);
  const a = grant(food,['preview']);
  const client = new Client({name:'test',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:['src/app/mcp.js'],
    env:{CIVICMESH_NODE_URL:a.baseUrl,CIVICMESH_APP_TOKEN:a.token}}));
  try {
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['civicmesh_preview']);
    const input = {...offer,audience:{peers:['supplier'],groups:[]}};
    const preview = await client.callTool({name:'civicmesh_preview',arguments:{input}});
    assert.equal(preview.structuredContent.result.offer.quantity,40);
    assert.equal(pantry.store.count('offers'),0);
    await assert.rejects(a.call('preview',{...input,residentName:'private'}));
    await assert.rejects(a.call('search',query));
    await assert.rejects(a.call('approve-intent',randomUUID()));
    revokeApp(pantry,a.id);
    await assert.rejects(a.call('check'));
    const b = grant(housing,['search']);
    await assert.rejects(b.call('activity'));
    await assert.rejects(b.call('search',query));
    advance(86400001);
    await assert.rejects(b.call('check'));
  } finally { await client.close(); }
});

test('a change to group membership blocks a previously held bed at commitment',async t=>{
  const {supplier,pantry,offer} = await mesh(t);
  supplier.publishOffer({...offer,category:'housing:emergency_bed',unit:'bed',quantity:1});
  await pantry.sync('supplier');
  const {id} = pantry.prepare('supplier',offer.id,1,'bed');
  pantry.approveIntent(id);
  await pantry.act(id);
  supplier.approveReservation(id);
  supplier.groups.partners = [];
  assert.equal((await pantry.act(id)).status,'rejected');
  assert.equal((await pantry.sync('supplier')).offers.length,0);
});

test('forwarded introductions remain untrusted and conflicting endpoints fail', async t => {
  const {supplier,pantry} = await mesh(t);
  const { createPeerCard,inspectIntroductions } = await import('../src/federation/peer-card.js');
  const config = {...supplier.identity, publicKey:supplier.publicKey, port:18100};
  const card = createPeerCard(config);
  delete pantry.peers.supplier;
  const [candidate] = inspectIntroductions(JSON.parse(JSON.stringify([card])));
  assert.equal(candidate.trusted,false);
  await assert.rejects(pantry.sync(candidate.id),/Untrusted/);
  assert.throws(()=>inspectIntroductions([card,createPeerCard({...config,port:18199})]),/Conflicting/);
});

test('housing clients compete for one bed with separate grants and human approval',async t=>{
  const {supplier,pantry,grant,offer,query} = await mesh(t);
  const item = {...offer,category:'housing:emergency_bed',unit:'bed',quantity:1};
  supplier.publishOffer(item);
  await pantry.sync('supplier');
  const scopes = ['search','draft','coordinate','report','activity'];
  const first = grant(housing,scopes), second = grant(housing,scopes);
  const [m] = await first.call('search',{...query,category:item.category,unit:item.unit,quantity:1});
  const request = {peer:m.owner,offerId:m.offerId,key:randomUUID(),quantity:1,window:{from:m.from,until:m.until}};
  const {id} = await first.call('draft',request);
  const other = await second.call('draft',request);
  assert.notEqual(id,other.id);
  assert.deepEqual((await second.call('activity')).map(i=>i.id),[other.id]);
  for (const [client,key] of [[first,id],[second,other.id]]) {
    pantry.approveIntent(key);
    await client.call('coordinate',key);
  }
  assert.equal(supplier.approveReservation(id).status,'held');
  assert.equal(supplier.approveReservation(other.id).status,'rejected');
  await assert.rejects(second.call('coordinate',id));
  assert.equal((await first.call('coordinate',id)).status,'committed');
  const ack = await first.call('report',{reservationId:id,eventId:randomUUID(),unit:'bed',quantity:1,outcome:'accepted'});
  const [referral] = await first.call('activity');
  assert.equal(referral.status,'committed');
  assert.equal(referral.report.outcome,'accepted');
  assert.equal(recordReceipt(supplier,ack,true).outcome,'accepted');
});
