import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeOne, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { applyFileImport, previewFileImport } from '../src/federation/file-import.js';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'civicmesh-file-import-'));
  const supplier = initializeOne(dir, 'source-org', 'Source Organization', 18831);
  const requester = initializeOne(dir, 'request-org', 'Request Organization', 18832);
  const nodes = new Map();
  for (const [self, other] of [[supplier, requester], [requester, supplier]]) {
    const config = JSON.parse(readFileSync(self.config, 'utf8'));
    config.peers[other.id] = { name: other.name, publicKey: other.publicKey, url: `http://127.0.0.1:${other.port}/peer` };
    writeFileSync(self.config, JSON.stringify(config));
    nodes.set(self.id, new FederationNode(loadConfig(self.config), { transport: async (peer, request) => nodes.get(peer).receive(request) }));
  }
  t.after(() => { for (const node of nodes.values()) node.close(); rmSync(dir, { recursive: true, force: true }); });
  const now = Date.now();
  const make = (revision = 1, offers = [{ sourceId: 'batch-001', category: 'pantry_boxes', unit: 'box', quantity: 10,
    zone: 'Alameda', availableFrom: now, availableUntil: now + 3600000, visibility: 'network' }]) => ({
    format: 'civicmesh-offers/1', owner: supplier.id,
    source: { system: 'pantry-export', revision, observedAt: now + revision - 1 }, offers
  });
  return { source: nodes.get(supplier.id), requester: nodes.get(requester.id), make };
}

test('file export requires exact review, validates fields, and applies idempotently by source revision', t => {
  const { source, make } = fixture(t);
  const exportData = make(), preview = previewFileImport(source, exportData);
  assert.equal(source.store.all('offers').length, 0);
  assert.equal(preview.changes[0].action, 'create');
  assert.throws(() => applyFileImport(source, exportData, '0'.repeat(64)), /changed after review/);
  assert.equal(source.store.all('offers').length, 0);
  assert.equal(applyFileImport(source, exportData, preview.fingerprint).changes[0].action, 'create');
  assert.equal(applyFileImport(source, exportData, preview.fingerprint).alreadyApplied, true);
  assert.equal(source.store.all('offers').length, 1);
  assert.throws(() => previewFileImport(source, { ...exportData, owner: 'other-org' }), /another organization/);
  assert.throws(() => previewFileImport(source, { ...exportData, offers: [{ ...exportData.offers[0], privateCaseNote: 'do not share' }] }));
  assert.throws(() => previewFileImport(source, { ...exportData, offers: [{ ...exportData.offers[0], quantity: 20 }] }), /conflicts/);
  assert.throws(() => previewFileImport(source, { ...exportData, source: { ...exportData.source, revision: 0 } }));
  const refreshed = make(2);
  const result = applyFileImport(source, refreshed, previewFileImport(source, refreshed).fingerprint);
  assert.equal(result.changes[0].action, 'refresh');
  assert.equal(source.store.all('offers')[0].revision, 1);
});

test('missing exported stock withdraws a held offer and prevents commitment', async t => {
  const { source, requester, make } = fixture(t);
  const first = make();
  applyFileImport(source, first, previewFileImport(source, first).fingerprint);
  await requester.sync(source.id);
  const offer = source.store.all('offers')[0];
  const intent = requester.prepare(source.id, offer.id, 4, 'withdrawal-check');
  requester.approveIntent(intent.id);
  assert.equal((await requester.act(intent.id)).status, 'proposed');
  assert.equal(source.approveReservation(intent.id).status, 'held');
  const removed = make(2, []);
  const result = applyFileImport(source, removed, previewFileImport(source, removed).fingerprint);
  assert.equal(result.changes[0].action, 'quarantine');
  assert.equal((await requester.act(intent.id)).status, 'rejected');
  assert.equal(source.used(offer.id), 0);
  assert.equal(source.store.get('offers', offer.id).visibility, 'private');
});

test('changed allocation after commitment is quarantined; a new source ID can publish fresh capacity', async t => {
  const { source, requester, make } = fixture(t);
  const first = make();
  applyFileImport(source, first, previewFileImport(source, first).fingerprint);
  await requester.sync(source.id);
  const offer = source.store.all('offers')[0];
  const intent = requester.prepare(source.id, offer.id, 4, 'commit-check');
  requester.approveIntent(intent.id);
  await requester.act(intent.id);
  source.approveReservation(intent.id);
  assert.equal((await requester.act(intent.id)).status, 'committed');
  const reduced = make(2, [{ ...first.offers[0], quantity: 5 }]);
  const result = applyFileImport(source, reduced, previewFileImport(source, reduced).fingerprint);
  assert.equal(result.changes[0].action, 'quarantine');
  assert.equal(source.store.get('offers', offer.id).quantity, 10);
  assert.equal(source.used(offer.id), 4);
  assert.equal(source.available().offers.length, 0);
  const newBatch = make(3, [{ ...first.offers[0], sourceId: 'batch-002', quantity: 5 }]);
  applyFileImport(source, newBatch, previewFileImport(source, newBatch).fingerprint);
  assert.equal(source.available().offers.length, 1);
  assert.notEqual(source.available().offers[0].id, offer.id);
  assert.equal(source.store.get('reservations', intent.id).status, 'committed');
});
