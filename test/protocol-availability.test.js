import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { availabilitySchema, offerInputSchema, signed } from '../src/federation/protocol.js';
import { initializeOne, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';

const now = 1_800_000_000_000;
const offer = { id: 'batch-1', owner: 'farm', category: 'produce', unit: 'kg', zone: 'Alameda', remaining: 5, availableFrom: now, availableUntil: now + 3600000, revision: 1, observedAt: now };
const snapshot = item => ({ owner: 'farm', sequence: 1, issuedAt: now, validUntil: now + 120000, offers: [item] });

test('received availability accepts the same fixed and namespaced category/unit mappings as local offers', () => {
  for (const [category, unit, valid] of [
    ['produce', 'kg', true], ['produce', 'box', false],
    ['prepared_meals', 'meal', true], ['prepared_meals', 'kg', false],
    ['unknown', 'item', false], ['mobility:delivery', 'parcel', true]
  ]) {
    const item = { ...offer, category, unit };
    const local = { id: item.id, category, unit, zone: item.zone, quantity: item.remaining, availableFrom: item.availableFrom, availableUntil: item.availableUntil };
    assert.equal(offerInputSchema.safeParse(local).success, valid, `local ${category}/${unit}`);
    assert.equal(availabilitySchema.safeParse(snapshot(item)).success, valid, `peer ${category}/${unit}`);
  }
});

function availabilityPeers(t) {
  const root = mkdtempSync(join(tmpdir(), 'civicmesh-availability-'));
  const nodes = {};
  t.after(() => { for (const node of Object.values(nodes)) node.close(); rmSync(root, { recursive: true, force: true }); });
  const supplier = loadConfig(initializeOne(root, 'farm', 'Test Farm', 19220).config);
  const requester = loadConfig(initializeOne(root, 'pantry', 'Test Pantry', 19221).config);
  supplier.peers.pantry = { publicKey: requester.publicKey };
  requester.peers.farm = { publicKey: supplier.publicKey };
  let response;
  nodes.farm = new FederationNode(supplier, { clock: () => now });
  nodes.pantry = new FederationNode(requester, { clock: () => now, transport: async (_peer, request) => {
    if (!response) return nodes.farm.receive(request);
    return signed(nodes.farm.identity, 'pantry', 'response', 'availability', {
      inReplyTo: request.id, ok: true, result: response
    }, now);
  } });
  nodes.farm.publishOffer({ id: offer.id, category: offer.category, unit: offer.unit, quantity: 5, zone: offer.zone, availableFrom: now, availableUntil: offer.availableUntil, visibility: 'network' });
  return { farm: nodes.farm, pantry: nodes.pantry, respondWith(result) { response = result; } };
}

test('omitted visibility keeps a new offer local even with an explicit audience', async t => {
  const { farm, pantry } = availabilityPeers(t);
  const local = farm.publishOffer({
    id: 'local', category: 'produce', unit: 'kg', quantity: 2, zone: offer.zone,
    availableFrom: now, availableUntil: offer.availableUntil, audience: { peers: ['pantry'], groups: [] }
  });
  assert.equal(local.visibility, 'private');
  assert.deepEqual((await pantry.sync('farm')).offers.map(o => o.id), [offer.id]);
});

test('network sharing respects the audience and an update must opt in again', async t => {
  const { farm, pantry } = availabilityPeers(t);
  const input = {
    id: offer.id, category: offer.category, unit: offer.unit, quantity: 3, zone: offer.zone,
    availableFrom: now, availableUntil: offer.availableUntil
  };
  farm.publishOffer({ ...input, visibility: 'network', audience: { peers: [], groups: [] } });
  assert.deepEqual((await pantry.sync('farm')).offers, []);

  const targeted = { ...input, audience: { peers: ['pantry'], groups: [] } };
  farm.publishOffer({ ...targeted, visibility: 'network' });
  assert.deepEqual((await pantry.sync('farm')).offers.map(o => o.id), [offer.id]);

  farm.publishOffer(targeted);
  assert.deepEqual((await pantry.sync('farm')).offers, []);
  assert.equal(farm.store.get('offers', offer.id).visibility, 'private');
});

test('a trusted peer with an invalid food unit cannot replace a valid cached snapshot', async t => {
  const { pantry, respondWith } = availabilityPeers(t);
  const before = await pantry.sync('farm');
  assert.equal(before.offers[0].unit, 'kg');
  respondWith({ ...snapshot({ ...offer, unit: 'box' }), sequence: before.sequence + 1 });
  await assert.rejects(pantry.sync('farm'), /Invalid category\/unit mapping/);
  assert.deepEqual(pantry.store.get('cache', 'farm').snapshot, before);
  assert.equal(pantry.store.get('sync_health', 'farm').ok, false);
});

test('a mixed signed snapshot preserves the entire cache and proof until a valid retry succeeds', async t => {
  const { pantry, respondWith } = availabilityPeers(t);
  const before = await pantry.sync('farm');
  const cached = structuredClone(pantry.store.get('cache', 'farm'));
  assert.ok(cached.proof.signature);
  const updated = { ...offer, remaining: 3, revision: 2 };
  const invalid = { ...offer, id: 'batch-2', category: 'unknown', unit: 'item' };
  const next = { ...snapshot(updated), sequence: before.sequence + 1 };

  respondWith({ ...next, offers: [updated, invalid] });
  await assert.rejects(pantry.sync('farm'), /Invalid category\/unit mapping/);
  assert.deepEqual(pantry.store.get('cache', 'farm'), cached);
  assert.equal(pantry.store.get('sync_health', 'farm').ok, false);

  respondWith(next);
  assert.deepEqual(await pantry.sync('farm'), next);
  const recovered = pantry.store.get('cache', 'farm');
  assert.deepEqual(recovered.snapshot, next);
  assert.deepEqual(recovered.proof.payload.result, next);
  assert.equal(pantry.store.get('sync_health', 'farm').ok, true);
});
