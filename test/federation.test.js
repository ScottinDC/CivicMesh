import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sign } from 'node:crypto';
import { initialize, initializeOne, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { dashboardState } from '../src/federation/dashboard.js';
import { signed, verified, HOLD_MS, TTL, canonical } from '../src/federation/protocol.js';

function network(t) {
  const dir = mkdtempSync(join(tmpdir(), 'civicmesh-federation-'));
  initialize(dir, 18800);
  let now = Date.now(); const nodes = new Map(), configs = new Map(), offline = new Set();
  let dropAfter, dropBefore, responseTransform;
  const open = id => {
    const config = loadConfig(join(dir, id, 'node.json')); configs.set(id, config);
    const node = new FederationNode(config, { clock: () => now, transport: async (peer, request) => {
      if (offline.has(peer) || !nodes.has(peer)) throw new Error('Peer offline');
      if (dropBefore === request.operation) { dropBefore = undefined; throw new Error('Request lost'); }
      const response = nodes.get(peer).receive(request);
      if (dropAfter === request.operation) { dropAfter = undefined; throw new Error('Reply lost after owner applied operation'); }
      return responseTransform ? responseTransform(response, request, peer) : response;
    } }); nodes.set(id, node); return node;
  };
  const restart = id => { nodes.get(id).close(); nodes.delete(id); return open(id); };
  const harbor = open('harbor'), garden = open('garden'), bridge = open('bridge');
  t.after(() => { for (const node of nodes.values()) node.close(); rmSync(dir, { recursive: true, force: true }); });
  return { dir, nodes, configs, harbor, garden, bridge, restart, offline,
    advance: ms => { now += ms; }, now: () => now,
    dropAfter: op => { dropAfter = op; }, dropBefore: op => { dropBefore = op; }, transform: fn => { responseTransform = fn; } };
}
async function propose(n, requester = n.harbor, quantity = 40, key = 'request') {
  await requester.sync('garden'); const i = requester.prepare('garden', 'offer-garden', quantity, key);
  requester.approveIntent(i.id); assert.equal((await requester.act(i.id)).status, 'proposed'); return i;
}
async function committed(n) { const i = await propose(n); n.garden.approveReservation(i.id); assert.equal((await n.harbor.act(i.id)).status, 'committed'); return i; }

test('federation: six separate databases and keys, only owned private/source records', t => {
  const n = network(t); const identities = ['harbor', 'garden', 'kitchen', 'wheels', 'bridge', 'east'];
  const keys = identities.map(id => readFileSync(join(n.dir, id, 'private.pem'), 'utf8'));
  assert.equal(new Set(keys).size, 6);
  for (const id of identities) assert.ok(statSync(join(n.dir, id, 'node.sqlite')).size > 0);
  assert.equal(n.harbor.store.all('offers').length, 0);
  assert.ok(n.garden.store.all('offers').every(o => o.owner === 'garden'));
  assert.equal(n.harbor.store.get('private', 'notes').owner, 'harbor');
  assert.equal(n.garden.store.get('private', 'notes').owner, 'garden');
  if (process.platform !== 'win32') assert.equal(statSync(join(n.dir, 'garden', 'private.pem')).mode & 0o777, 0o600);
  assert.throws(() => initialize(n.dir), /already exist/);
});
test('new node configurations omit the retired token and old configurations still load', t => {
  const n = network(t), path = join(n.dir, 'harbor', 'node.json');
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(Object.hasOwn(raw, 'adminToken'), false);
  raw.adminToken = 'a'.repeat(64);
  writeFileSync(path, JSON.stringify(raw));
  assert.equal(Object.hasOwn(loadConfig(path), 'adminToken'), false);
});
test('organizations initialize their own unseeded nodes and coordinate using pinned peer keys', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'civicmesh-own-node-'));
  const nodes = new Map();
  t.after(() => { for (const node of nodes.values()) node.close(); rmSync(dir, { recursive: true, force: true }); });
  const north = initializeOne(dir, 'north-aid', 'North Aid', 18820);
  const south = initializeOne(dir, 'south-aid', 'South Aid', 18821);
  assert.throws(() => initializeOne(dir, 'north-aid', 'North Aid', 18820), /already exists/);
  for (const [self, other] of [[north, south], [south, north]]) {
    const config = JSON.parse(readFileSync(self.config, 'utf8'));
    config.peers[other.id] = { name: other.name, publicKey: other.publicKey, url: `http://127.0.0.1:${other.port}/peer` };
    writeFileSync(self.config, JSON.stringify(config));
    const node = new FederationNode(loadConfig(self.config), { transport: async (peer, request) => nodes.get(peer).receive(request) });
    assert.equal(node.store.all('offers').length, 0);
    assert.equal(dashboardState(node).organization.name, self.name);
    assert.equal(dashboardState(node).peerNames[other.id], other.name);
    nodes.set(self.id, node);
  }
  const supplier = nodes.get(south.id), requester = nodes.get(north.id), now = Date.now();
  supplier.publishOffer({visibility:'network', id: 'pantry-batch', category: 'pantry_boxes', unit: 'box', quantity: 5, zone: 'Alameda', availableFrom: now, availableUntil: now + 3600000 });
  await requester.sync(south.id);
  const intent = requester.prepare(south.id, 'pantry-batch', 2, 'first-batch');
  requester.approveIntent(intent.id);
  assert.equal((await requester.act(intent.id)).status, 'proposed');
  supplier.approveReservation(intent.id);
  assert.equal((await requester.act(intent.id)).status, 'committed');
});
test('desk state omits audit payloads and bounds completed history without hiding active work', t => {
  const n = network(t), node = n.harbor;
  for (let i = 0; i < 60; i++) node.store.put('intents', { id: `finished-${i}`, status: 'fulfilled' });
  node.store.put('intents', { id: 'active-older', status: 'uncertain' });
  for (let i = 0; i < 100; i++) node.audit('history_size_check', String(i));
  const full = node.state(), desk = dashboardState(node);
  assert.equal(full.intents.length, 61);
  assert.equal(full.audit.length, 100);
  assert.equal(desk.intents.length, 51);
  assert.equal(desk.historyHidden.intents, 10);
  assert.ok(desk.intents.some(record => record.id === 'active-older'));
  assert.equal(Object.hasOwn(desk, 'audit'), false);
  assert.ok(Buffer.byteLength(JSON.stringify(desk)) < Buffer.byteLength(JSON.stringify(full)));
});
test('federation: signed availability keeps its exact lifetime as the supplier clock advances', async t => {
  const { harbor, garden, now } = network(t);
  let tick = now();
  garden.clock = () => tick++;
  const snapshot = await harbor.sync('garden');
  assert.equal(snapshot.validUntil - snapshot.issuedAt, TTL);
});

test('federation: signed availability omits private/expired records and private provider fields', async t => {
  const n = network(t); const s = await n.harbor.sync('garden');
  assert.deepEqual(s.offers.map(o => o.id), ['offer-garden']);
  assert.doesNotMatch(JSON.stringify(s), /privateCaseNote|internalNote|Private synthetic|private.pem/);
  const cache = n.harbor.store.get('cache', 'garden');
  assert.equal(verified(cache.proof, 'harbor', n.harbor.keys, n.now()).issuer, 'garden');
});
test('federation: forged signature, wrong audience, untrusted peer and envelope replay conflict rejected', t => {
  const n = network(t); const request = signed(n.harbor.identity, 'garden', 'request', 'availability', {}, n.now());
  assert.throws(() => n.garden.receive({ ...request, operation: 'commit' }), /signature/);
  assert.throws(() => n.bridge.receive(request), /audience/);
  const keys = n.garden.keys; n.garden.keys = {};
  assert.throws(() => n.garden.receive(request), /Untrusted/); n.garden.keys = keys;
  n.garden.receive(request);
  const { signature, ...body } = request;
  body.payload = { bad: true };
  const changed = { ...body, signature: sign(null, Buffer.from(canonical(body)), n.harbor.identity.privateKey).toString('base64') };
  assert.throws(() => n.garden.receive(changed), /Envelope ID reused/);
});
test('federation: replayed envelopes expire and stale cache cannot create reservations', async t => {
  const n = network(t); const request = signed(n.harbor.identity, 'garden', 'request', 'availability', {}, n.now());
  await n.harbor.sync('garden'); n.advance(TTL + 1);
  assert.throws(() => n.garden.receive(request), /Expired/);
  assert.throws(() => n.harbor.prepare('garden', 'offer-garden', 1, 'x'), /Refresh/);
  assert.equal(n.harbor.state().availability[0].stale, true);
});
test('federation: withdrawal replaces cache; out-of-order signed snapshot cannot resurrect it', async t => {
  const n = network(t); const old = await n.harbor.sync('garden');
  n.garden.setVisibility('offer-garden', 'private'); await n.harbor.sync('garden');
  assert.equal(n.harbor.state().availability[0].offers.length, 0);
  n.transform((response, request, peer) => signed(n.nodes.get(peer).identity, request.issuer, 'response', request.operation, { inReplyTo: request.id, ok: true, result: old }, n.now()));
  await assert.rejects(() => n.harbor.sync('garden'), /Out-of-order/);
});
test('federation: two human approvals precede owner commitment and fulfillment', async t => {
  const n = network(t); await n.harbor.sync('garden'); const i = n.harbor.prepare('garden', 'offer-garden', 40, 'x');
  await assert.rejects(() => n.harbor.act(i.id), /human approval/);
  n.harbor.approveIntent(i.id); assert.equal((await n.harbor.act(i.id)).status, 'proposed');
  assert.equal(n.garden.used('offer-garden'), 0);
  n.garden.approveReservation(i.id); assert.equal(n.garden.used('offer-garden'), 40);
  assert.equal((await n.harbor.act(i.id)).status, 'committed');
  assert.equal((await n.harbor.act(i.id, 'fulfill')).status, 'fulfilled');
  assert.equal((await n.harbor.act(i.id, 'fulfill')).status, 'fulfilled');
  n.harbor.flush(); n.garden.flush(); n.garden.flush();
  assert.equal(n.garden.state().writebacks.length, 2); assert.equal(n.harbor.state().messages.length, 2);
  assert.equal(n.garden.state().ownOffers.find(o => o.id === 'offer-garden').remaining, 20);
});
test('federation: a held reservation cannot commit after its source is withdrawn or disconnected', async t => {
  for (const change of ['withdraw', 'disconnect']) {
    const n = network(t);
    const i = await propose(n, n.harbor, 40, `source-${change}`);
    assert.equal(n.garden.approveReservation(i.id).status, 'held');
    if (change === 'withdraw') n.garden.setVisibility('offer-garden', 'private');
    else n.garden.setConnection('airtable', 'offline');
    assert.equal((await n.harbor.act(i.id)).status, 'rejected');
    assert.equal(n.garden.store.get('reservations', i.id).status, 'rejected');
    assert.equal(n.garden.used('offer-garden'), 0);
    assert.equal((await n.harbor.act(i.id)).status, 'rejected');
    assert.equal(n.garden.state().writebacks.length, 0);
  }
});
test('federation: repeated prepare key returns same intent; changed payload is rejected', async t => {
  const n = network(t); await n.harbor.sync('garden'); const a = n.harbor.prepare('garden', 'offer-garden', 40, 'same');
  assert.equal(n.harbor.prepare('garden', 'offer-garden', 40, 'same').id, a.id);
  assert.throws(() => n.harbor.prepare('garden', 'offer-garden', 20, 'same'), /different terms/);
});
test('federation: peer cannot inspect, commit or fulfill another requester’s reservation', async t => {
  const n = network(t); const i = await propose(n); n.garden.approveReservation(i.id);
  for (const op of ['status', 'commit', 'cancel', 'fulfill']) await assert.rejects(() => n.bridge.exchange('garden', op, { id: i.id }), /not permitted/);
  const altered = { ...i.terms, requester: 'bridge' };
  await assert.rejects(() => n.bridge.exchange('garden', 'reserve', altered), /different terms/);
  assert.equal(n.garden.store.get('reservations', i.id).status, 'held');
});
test('federation: competing requests do not over-allocate owner stock', async t => {
  const n = network(t); const a = await propose(n), b = await propose(n, n.bridge, 40, 'second');
  assert.equal(n.garden.approveReservation(a.id).status, 'held');
  assert.equal(n.garden.approveReservation(b.id).status, 'rejected');
  assert.equal((await n.harbor.act(a.id)).status, 'committed');
  assert.equal((await n.bridge.act(b.id)).status, 'rejected');
  assert.equal(n.garden.used('offer-garden'), 40);
});
test('federation: offline owner does not turn cached availability into a commitment', async t => {
  const n = network(t); const i = await propose(n); n.offline.add('garden');
  const uncertain = await n.harbor.act(i.id); assert.equal(uncertain.status, 'uncertain');
  assert.equal(n.garden.used('offer-garden'), 0); assert.equal(n.harbor.state().messages.length, 0);
  // Local state remains available while a peer is offline.
  assert.equal(n.harbor.state().node, 'harbor');
  n.offline.delete('garden'); n.garden.approveReservation(i.id);
  assert.equal((await n.harbor.act(i.id)).status, 'committed');
});
test('federation: requester offline causes uncommitted hold to expire and release stock', async t => {
  const n = network(t); const i = await propose(n); n.garden.approveReservation(i.id);
  n.advance(HOLD_MS + 1);
  assert.equal(n.garden.state().reservations[0].status, 'expired'); assert.equal(n.garden.used('offer-garden'), 0);
  assert.equal((await n.harbor.act(i.id)).status, 'expired');
});
test('federation: commit request lost before arrival leaves an expiring hold, never a commitment', async t => {
  const n = network(t); const i = await propose(n); n.garden.approveReservation(i.id); n.dropBefore('commit');
  assert.equal((await n.harbor.act(i.id)).status, 'uncertain');
  assert.equal(n.garden.store.get('reservations', i.id).status, 'held');
  n.advance(HOLD_MS + 1); assert.equal((await n.harbor.act(i.id)).status, 'expired');
  assert.equal(n.garden.used('offer-garden'), 0);
});
test('federation: lost commit reply survives both node restarts and cannot double-allocate', async t => {
  const n = network(t); const i = await propose(n); n.garden.approveReservation(i.id); n.dropAfter('commit');
  assert.equal((await n.harbor.act(i.id)).status, 'uncertain');
  assert.equal(n.garden.store.get('reservations', i.id).status, 'committed');
  const garden = n.restart('garden'), harbor = n.restart('harbor'); n.advance(HOLD_MS + 1);
  assert.equal(garden.state().reservations[0].status, 'committed');
  assert.equal((await harbor.act(i.id)).status, 'committed'); assert.equal(garden.store.all('reservations').length, 1);
  assert.equal(garden.used('offer-garden'), 40);
  assert.equal((await harbor.act(i.id)).status, 'committed'); garden.flush(); harbor.flush();
  assert.equal(garden.state().messages.length, 1); assert.equal(harbor.state().messages.length, 1);
});
test('federation: delayed older signed reservation response cannot roll back a committed state', async t => {
  const n = network(t); const i = await propose(n); const old = n.garden.store.get('reservations', i.id);
  n.garden.approveReservation(i.id); await n.harbor.act(i.id);
  n.transform((reply, request, peer) => signed(n.nodes.get(peer).identity, request.issuer, 'response', request.operation, { inReplyTo: request.id, ok: true, result: old }, n.now()));
  const after = await n.harbor.act(i.id, 'status');
  assert.equal(after.status, 'uncertain'); assert.equal(after.remote.status, 'committed'); assert.match(after.lastError, /rolled back/);
});
test('federation: lost fulfillment reply is recovered idempotently', async t => {
  const n = network(t); const i = await committed(n); n.dropAfter('fulfill');
  assert.equal((await n.harbor.act(i.id, 'fulfill')).status, 'uncertain');
  assert.equal((await n.harbor.act(i.id, 'fulfill')).status, 'fulfilled');
  n.garden.flush(); assert.equal(n.garden.state().writebacks.length, 2);
});
test('federation: cancellation releases only uncommitted holds; committed stock never expires', async t => {
  const n = network(t); const i = await propose(n); n.garden.approveReservation(i.id);
  assert.equal((await n.harbor.act(i.id, 'cancel')).status, 'canceled'); assert.equal(n.garden.used('offer-garden'), 0);
  const j = await propose(n, n.harbor, 40, 'second'); n.garden.approveReservation(j.id); await n.harbor.act(j.id);
  const canceled = await n.harbor.act(j.id, 'cancel'); assert.equal(canceled.status, 'uncertain'); assert.equal(canceled.remote.status, 'committed');
  n.advance(24 * 3600000); assert.equal(n.garden.state().reservations.find(r => r.id === j.id).status, 'committed');
});
test('federation: changing advertised source revision invalidates owner approval', async t => {
  const n = network(t); const i = await propose(n);
  n.garden.setVisibility('offer-garden', 'private');
  assert.equal(n.garden.approveReservation(i.id).status, 'rejected'); assert.equal(n.garden.used('offer-garden'), 0);
});
test('federation: revoked peer cannot make new requests or refresh cache', async t => {
  const n = network(t); delete n.garden.keys.harbor; await assert.rejects(() => n.harbor.sync('garden'), /Untrusted/);
  delete n.harbor.peers.garden;
  assert.throws(() => n.harbor.prepare('garden', 'offer-garden', 1, 'x'), /Untrusted/);
});
test('federation: persisted snapshot sequence increases after owner restart', async t => {
  const n = network(t); const old = await n.harbor.sync('garden'); n.restart('garden');
  assert.ok((await n.harbor.sync('garden')).sequence > old.sequence);
});
test('federation adaptability: dining seats and bulk meal quantities use the same signed reservation lifecycle', async t => {
  const n = network(t);
  for (const [category, unit, quantity] of [['dining_seats', 'seat', 2], ['meal_batch', 'meal', 50]]) {
    n.garden.publishOffer({visibility:'network', id: category, category, unit, quantity, zone: 'Alameda', availableFrom: n.now(), availableUntil: n.now() + 3600000 });
    await n.harbor.sync('garden'); const i = n.harbor.prepare('garden', category, quantity, category); n.harbor.approveIntent(i.id);
    assert.equal((await n.harbor.act(i.id)).status, 'proposed'); n.garden.approveReservation(i.id);
    assert.equal((await n.harbor.act(i.id)).status, 'committed'); assert.equal((await n.harbor.act(i.id, 'fulfill')).status, 'fulfilled');
    assert.equal(n.garden.used(category), quantity);
    assert.throws(() => n.garden.publishOffer({visibility:'network', id: category, category, unit, quantity, zone: 'Alameda', availableFrom: n.now(), availableUntil: n.now() + 3600000 }), /allocated stock/);
  }
});
test('federation security: publishing rejects private data and mismatched resource units', t => {
  const n = network(t); const offer = { id: 'seats', category: 'dining_seats', unit: 'seat', quantity: 2, zone: 'Alameda', availableFrom: n.now(), availableUntil: n.now() + 3600000 };
  assert.throws(() => n.garden.publishOffer({ ...offer, streetAddress: '123 Private Street' }));
  assert.throws(() => n.garden.publishOffer({ ...offer, unit: 'meal' }));
  assert.throws(() => n.garden.publishOffer({ ...offer, owner: 'harbor' }));
});
test('federation security: response must match request, signature and peer before caching', async t => {
  const n = network(t);
  n.transform((reply) => ({ ...reply, signature: 'A'.repeat(86) + '==' }));
  await assert.rejects(() => n.harbor.sync('garden'), /signature/);
  n.transform((reply, request) => signed(n.garden.identity, 'harbor', 'response', request.operation, { ...reply.payload, inReplyTo: '00000000-0000-4000-8000-000000000000' }, n.now()));
  await assert.rejects(() => n.harbor.sync('garden'), /does not match/);
  assert.equal(n.harbor.store.all('cache').length, 0);
});
test('federation security: retries do not extend an approved lease and expired signed approval cannot acquire stock', async t => {
  const n = network(t); const i = await propose(n); const held = n.garden.approveReservation(i.id);
  n.advance(1000); assert.equal(n.garden.approveReservation(i.id).holdUntil, held.holdUntil);
  n.advance(HOLD_MS); assert.throws(() => n.garden.approveReservation(i.id), /no longer proposed/);
  assert.equal((await n.harbor.act(i.id)).status, 'expired');
});
test('federation security: authenticated peer traffic is rate-limited durably across restart', t => {
  const n = network(t); const request = signed(n.harbor.identity, 'garden', 'request', 'availability', {}, n.now());
  for (let count = 0; count < 120; count++) n.garden.receive(request);
  assert.throws(() => n.garden.receive(request), /rate limit/);
  const restarted = n.restart('garden'); assert.throws(() => restarted.receive(request), /rate limit/);
  n.advance(60000); assert.ok(restarted.receive(signed(n.harbor.identity, 'garden', 'request', 'availability', {}, n.now())));
});
test('federation security: boolean approval cannot authorize an outgoing reservation', async t => {
  const n = network(t); await n.harbor.sync('garden'); const i = n.harbor.prepare('garden', 'offer-garden', 1, 'not-approved');
  n.harbor.store.put('intents', { ...i, approved: true });
  await assert.rejects(() => n.harbor.act(i.id), /human approval/);
  assert.equal(n.garden.store.all('reservations').length, 0);
});

test('explicit reservation windows survive approval, restart and immutable retries', async t => {
  const n = network(t), now = n.now();
  n.garden.publishOffer({visibility:'network',id:'timed',category:'prepared_meals',unit:'meal',quantity:10,zone:'Alameda',availableFrom:now,availableUntil:now+3600000});
  await n.harbor.sync('garden');
  const window = {from:now+600000,until:now+1200000};
  const i = n.harbor.prepare('garden','timed',1,'timed-key',window);
  assert.equal(i.terms.availableFrom,window.from); assert.equal(i.terms.availableUntil,window.until);
  for (const bad of [{from:window.until,until:window.from},{from:now-1,until:window.until},{from:window.from,until:now+3600001},{from:window.from},{from:NaN,until:window.until}]) {
    assert.throws(()=>n.harbor.prepare('garden','timed',1,'bad',bad));
  }
  assert.throws(()=>n.harbor.prepare('garden','timed',1,'timed-key',{...window,until:window.until+1}),/different terms/);
  assert.throws(()=>n.harbor.prepare('garden','timed',1,'timed-key'),/different terms/);
  n.harbor.approveIntent(i.id); assert.equal((await n.harbor.act(i.id)).status,'proposed');
  assert.deepEqual(n.garden.state().reservations.find(r=>r.id===i.id).terms,i.terms);
  n.garden.approveReservation(i.id); assert.equal((await n.harbor.act(i.id)).status,'committed');
  const reopened=n.restart('harbor'); n.advance(121000);
  assert.equal(reopened.prepare('garden','timed',1,'timed-key',window).id,i.id);
  assert.equal(reopened.state().intents.find(x=>x.id===i.id).terms.availableUntil,window.until);
  // Untimed callers retain their old payload fingerprint and persisted retry behavior.
  await reopened.sync('garden'); const legacy=reopened.prepare('garden','timed',1,'untimed');
  n.advance(1000); assert.equal(reopened.prepare('garden','timed',1,'untimed').id,legacy.id);
  n.advance(3600000); await reopened.sync('garden');
  assert.throws(()=>reopened.prepare('garden','timed',1,'expired-window',window));
});
