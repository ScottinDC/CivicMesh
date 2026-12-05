import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { initialize, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { createNodeServer, httpTransport } from '../src/federation/http.js';
import { bootstrapStaff, authenticateStaff, staffAction } from '../src/federation/staff.js';

const rehearsal = process.argv.includes('--rehearse');
if (!rehearsal && (!process.stdin.isTTY || !process.stdout.isTTY)) {
  throw new Error('Start the human drill in an interactive terminal.');
}
const root = mkdtempSync(join(tmpdir(), 'civicmesh-pair-'));
const desks = [];
let interruptedId;
let interruptedAt;

async function startDesk(id, peer, peerUrl) {
  const config = loadConfig(join(root, id, 'node.json'));
  config.peers = { [peer]: config.peers[peer] };
  if (peerUrl) config.peers[peer].url = peerUrl + '/peer';
  const send = httpTransport(config.peers);
  const node = new FederationNode(config, { transport: async (target, request) => {
    const reply = await send(target, request);
    if (id === 'harbor' && request.operation === 'commit' && !interruptedId &&
        reply.payload?.result?.status === 'committed') {
      interruptedId = request.payload.id;
      interruptedAt = Date.now();
      throw new Error('Connection interrupted before confirmation arrived');
    }
    return reply;
  } });
  const {server} = createNodeServer(config, {node, oauth:null});
  const desk = {node, server};
  desks.push(desk);
  const admin = bootstrapStaff(node, 'Drill setup');
  const principal = authenticateStaff(node, 'Bearer ' + admin.credential);
  desk.credential = node.actorContext.run(principal, () => staffAction(node, {
    action:'staff-create', name:id + ' participant', role:'approver'
  })).credential;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  desk.url = 'http://127.0.0.1:' + server.address().port;
  return desk;
}

try {
  initialize(root);
  const garden = await startDesk('garden', 'harbor');
  const harbor = await startDesk('harbor', 'garden', garden.url);
  garden.node.peers.harbor.url = harbor.url + '/peer';
  function score() {
    const intents = harbor.node.store.all('intents');
    const reservations = garden.node.store.all('reservations');
    const remaining = garden.node.state().ownOffers.find(o => o.id === 'offer-garden').remaining;
    const recovered = records => records.length === 1 && records[0].id === interruptedId &&
      records[0].status === 'fulfilled' && records[0].terms.quantity === 40;
    return {passed:Boolean(interruptedId && recovered(intents) && recovered(reservations) && remaining === 20),
      interruptedId, interruptedAt:interruptedAt && new Date(interruptedAt).toISOString(), remaining,
      outgoing:intents.map(({id,status}) => ({id,status})),
      incoming:reservations.map(({id,status}) => ({id,status}))};
  }
  if (rehearsal) {
    async function action(desk, command) {
      const response = await fetch(desk.url + '/dashboard/api', {method:'POST',
        headers:{Origin:desk.url, Authorization:'Bearer ' + desk.credential,'Content-Type':'application/json'},
        body:JSON.stringify(command)});
      assert.equal(response.status, 200);
      return (await response.json()).result;
    }
    await action(harbor,{action:'sync',peer:'garden'});
    const {id} = await action(harbor,{action:'prepare',peer:'garden',offerId:'offer-garden',quantity:40,key:'drill'});
    await action(harbor,{action:'approve-intent',id});
    await action(harbor,{action:'coordinate',id});
    await action(garden,{action:'approve-reservation',id});
    assert.equal((await action(harbor,{action:'coordinate',id})).status,'uncertain');
    assert.equal(score().passed,false);
    assert.equal((await action(harbor,{action:'status',id})).status,'committed');
    await action(harbor,{action:'fulfill',id});
    assert.equal(score().passed,true);
    console.log('Rehearsal passed.', score());
  } else {
    for (const desk of desks) console.log(desk.node.id, desk.url, desk.credential);
    console.log('Facilitator commands: score or quit. Record results before quitting.');
    const lines = createInterface({input:process.stdin,output:process.stdout});
    const stop = () => lines.close();
    process.once('SIGTERM',stop);
    lines.once('SIGINT',stop);
    try {
      for await (const line of lines) {
        if (line.trim() === 'quit') break;
        if (line.trim() === 'score') console.log(score());
      }
    } finally {lines.close(); process.off('SIGTERM',stop);}
  }
} finally {
  for (const {server,node} of desks) {
    if (server.listening) await new Promise(resolve => server.close(resolve));
    node.close();
  }
  rmSync(root,{recursive:true,force:true});
}
