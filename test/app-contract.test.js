import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeOne, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { matchOffers } from '../src/federation/logistics.js';
import { appOffer, appRequest, appReservation, appOutcome, profileSchema, APP_CONTRACT,
  appOfferSchema, appRequestSchema, appReservationSchema, appOutcomeSchema } from '../src/app/contract.js';
import { createAppClient } from '../src/app/client.js';
import { createPeerCard, inspectPeerCard } from '../src/federation/peer-card.js';
import { bootstrapStaff } from '../src/federation/staff.js';
import { createNodeServer } from '../src/federation/http.js';
import { previewFileImport, applyFileImport } from '../src/federation/file-import.js';

const food = JSON.parse(readFileSync(new URL('../profiles/food.json', import.meta.url), 'utf8'));
const housing = JSON.parse(readFileSync(new URL('../profiles/housing.json', import.meta.url), 'utf8'));

test('app v1 still agrees with the five published schemas', () => {
  assert.equal(APP_CONTRACT, 'civicmesh-app/1');
  const schemas = {profile:profileSchema, offer:appOfferSchema, request:appRequestSchema,
    reservation:appReservationSchema, outcome:appOutcomeSchema};
  for (const [name, schema] of Object.entries(schemas)) {
    const path = new URL('../schemas/app-v1/' + name + '.schema.json', import.meta.url);
    assert.deepEqual(z.toJSONSchema(schema), JSON.parse(readFileSync(path, 'utf8')), name);
  }
});

test('a new domain uses the same bounded request without supplier or personal fields', async t => {
  const { supplier, requester } = pair(t);
  const profile = {contract:APP_CONTRACT, id:'language', version:1,
    resources:[{category:'language:interpretation', unit:'hour', label:'Interpretation'}]};
  const from = Date.now() + 60000, until = from + 3600000;
  const resource = {category:'language:interpretation', unit:'hour', quantity:1, zone:'West'};
  const {request} = appRequest(profile, {...resource, from, until});
  for (const extra of [{peer:supplier.id}, {offerId:'source'}, {clientName:'example'}, {unit:'bed'}])
    assert.throws(() => appRequest(profile, {...request, ...extra}));
  supplier.publishOffer(appOffer(profile, {...resource, id:'allocation', availableFrom:from, availableUntil:until,
    visibility:'network', audience:{peers:[requester.id],groups:[]}}).offer);
  await requester.sync(supplier.id);
  assert.equal(matchOffers(requester, request).length, 1);
  for (const change of [{quantity:2}, {zone:'East'}, {from:until, until:until+1000}])
    assert.deepEqual(matchOffers(requester, {...request, ...change}), []);
});

function pair(t) {
  const root = mkdtempSync(join(tmpdir(), 'cm-app-contract-'));
  const supplier = initializeOne(root, 'supplier', 'Supplier Organization', 19041);
  const requester = initializeOne(root, 'requester', 'Requester Organization', 19042);
  const nodes = new Map();
  for (const [self, other] of [[supplier, requester], [requester, supplier]]) {
    const config = JSON.parse(readFileSync(self.config, 'utf8'));
    config.peers[other.id] = { name: other.name, publicKey: other.publicKey, url: `http://127.0.0.1:${other.port}/peer` };
    writeFileSync(self.config, JSON.stringify(config));
    nodes.set(self.id, new FederationNode(loadConfig(self.config), { transport: async (peer, request) => nodes.get(peer).receive(request) }));
  }
  t.after(() => { for (const node of nodes.values()) node.close(); rmSync(root, { recursive: true, force: true }); });
  return { supplier: nodes.get('supplier'), requester: nodes.get('requester'), config: loadConfig(supplier.config) };
}

for (const [profile, category, unit] of [[food, 'pantry_boxes', 'box'], [housing, 'housing:emergency_bed', 'bed']]) {
  test(`${profile.id} app can publish, discover and complete a signed cross-node reservation`, async t => {
    const { supplier, requester } = pair(t), now = Date.now();
    const offer = appOffer(profile, { id: `${profile.id}-001`, category, unit, quantity: 3,
      zone: 'Berkeley', availableFrom: now, availableUntil: now + 3600000, visibility: 'network' });
    assert.equal(offer.contract, APP_CONTRACT);
    supplier.publishOffer(offer.offer);
    const signedSnapshot = await requester.sync(supplier.id);
    assert.equal(signedSnapshot.offers.length, 1);
    const request = appRequest(profile, { category, unit, quantity: 1, zone: 'Berkeley', from: now, until: now + 300000 });
    const matches = matchOffers(requester, request.request);
    assert.equal(matches.length, 1);
    const intent = requester.prepare(supplier.id, matches[0].offerId, 1, `${profile.id}-request`,
      { from: matches[0].from, until: matches[0].until });
    requester.approveIntent(intent.id);
    assert.equal((await requester.act(intent.id)).status, 'proposed');
    supplier.approveReservation(intent.id);
    assert.equal((await requester.act(intent.id)).status, 'committed');
    assert.equal((await requester.act(intent.id, 'fulfill')).status, 'fulfilled');
    const reservation = supplier.store.get('reservations', intent.id);
    assert.equal(appReservation(profile, reservation).reservation.status, 'fulfilled');
    assert.equal(appOutcome(profile, { reservationId: intent.id, status: 'fulfilled',
      category, quantity: 1, unit, zone: 'Berkeley', observedAt: Date.now() }).outcome.quantity, 1);
  });
}

test('profiles reject unit confusion and unknown fields', () => {
  assert.equal(profileSchema.parse(housing).id, 'housing');
  const now = Date.now();
  const offer = { id: 'bed-1', category: 'housing:emergency_bed', unit: 'bed', quantity: 1,
    zone: 'Berkeley', availableFrom: now, availableUntil: now + 3600000 };
  assert.throws(() => appOffer(housing, { ...offer, unit: 'meal' }), /not in the selected app profile/);
  assert.throws(() => appOffer(housing, { ...offer, clientName: 'private' }));
  assert.throws(() => appRequest(food, { category: 'pantry_boxes', unit: 'bed', quantity: 1,
    zone: 'Berkeley', from: now, until: now + 3600000 }));
});

test('a housing tool can use the reviewed provider-neutral file boundary', async t => {
  const { supplier, requester } = pair(t), now = Date.now();
  const offer = appOffer(housing, { id: 'example-bed', category: 'housing:emergency_bed', unit: 'bed',
    quantity: 2, zone: 'Berkeley', availableFrom: now, availableUntil: now + 3600000, visibility: 'network' }).offer;
  const snapshot = { format: 'civicmesh-offers/1', owner: supplier.id,
    source: { system: 'housing-tool', revision: 1, observedAt: now },
    offers: [{ sourceId: 'approved-allocation-1', ...Object.fromEntries(Object.entries(offer).filter(([key]) => key !== 'id')) }] };
  const preview = previewFileImport(supplier, snapshot);
  assert.equal(supplier.store.count('offers'), 0);
  applyFileImport(supplier, snapshot, preview.fingerprint);
  await requester.sync(supplier.id);
  const matches = matchOffers(requester, appRequest(housing, { category: 'housing:emergency_bed', unit: 'bed',
    quantity: 1, zone: 'Berkeley', from: now, until: now + 300000 }).request);
  assert.equal(matches.length, 1);
});

test('peer cards prove key control but never establish trust or accept tampering', t => {
  const { config, requester } = pair(t), now = Date.now();
  const card = createPeerCard(config, now);
  const inspected = inspectPeerCard(card, now);
  assert.equal(inspected.trusted, false);
  assert.equal(inspected.id, 'supplier');
  assert.equal(requester.peers.supplier.publicKey, inspected.publicKey);
  assert.throws(() => inspectPeerCard({ ...card, url: 'https://changed.example/peer' }, now), /signature/);
  assert.throws(() => inspectPeerCard(card, now + 86400001), /Expired/);
  assert.throws(() => createPeerCard(config, now, 86400000, 'http://remote.example/peer'));
});

test('starter app client sends a validated profile offer only to a local node', async () => {
  const calls = [];
  const client = createAppClient({ baseUrl: 'http://127.0.0.1:8810', staffToken: 'test-staff',
    fetcher: async (url, options) => { calls.push({ url: String(url), ...options }); return { ok: true, json: async () => ({ result: { id: 'test' } }) }; } });
  const now = Date.now();
  await client.publish(housing, { id: 'bed-1', category: 'housing:emergency_bed', unit: 'bed', quantity: 1,
    zone: 'Berkeley', availableFrom: now, availableUntil: now + 3600000, visibility: 'network' });
  assert.equal(calls[0].url, 'http://127.0.0.1:8810/admin');
  assert.equal(JSON.parse(calls[0].body).action, 'publish');
  assert.throws(() => createAppClient({ baseUrl: 'https://example.org', staffToken: 'test-staff' }), /Local node URL/);
});

test('housing starter client publishes through the real node staff boundary', async t => {
  const { supplier, config } = pair(t);
  const credential = bootstrapStaff(supplier, 'Housing administrator').credential;
  const { server } = createNodeServer(config, { node: supplier, oauth: null });
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  try {
    const client = createAppClient({ baseUrl: `http://127.0.0.1:${server.address().port}`, staffToken: credential });
    const now = Date.now();
    const result = await client.publish(housing, { id: 'housing-bed-1', category: 'housing:emergency_bed', unit: 'bed',
      quantity: 2, zone: 'Berkeley', availableFrom: now, availableUntil: now + 3600000, visibility: 'network' });
    assert.equal(result.owner, supplier.id);
    assert.equal(supplier.available().offers[0].category, 'housing:emergency_bed');
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
