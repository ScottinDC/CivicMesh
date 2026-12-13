import { z } from 'zod';
import { fingerprint, nodeId, offerInputSchema } from './protocol.js';

const sourceId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/);
const fileExportSchema = z.object({
  format: z.literal('civicmesh-offers/1'),
  owner: nodeId,
  source: z.object({ system: sourceId, revision: z.number().int().positive(), observedAt: z.number().int().nonnegative() }).strict(),
  offers: z.array(z.object({ sourceId, audience: offerInputSchema.shape.audience, category: offerInputSchema.shape.category, unit: offerInputSchema.shape.unit,
    quantity: offerInputSchema.shape.quantity, zone: offerInputSchema.shape.zone,
    availableFrom: offerInputSchema.shape.availableFrom, availableUntil: offerInputSchema.shape.availableUntil,
    visibility: z.enum(['network', 'private']) }).strict()).max(100)
}).strict();

function plan(node, raw) {
  const snapshot = fileExportSchema.parse(raw);
  if (snapshot.owner !== node.id) throw new Error('Export belongs to another organization');
  if (snapshot.source.observedAt > node.clock() + 5000 || node.clock() - snapshot.source.observedAt > 7 * 86400000) throw new Error('Export observation is future-dated or stale');
  if (new Set(snapshot.offers.map(row => row.sourceId)).size !== snapshot.offers.length) throw new Error('Duplicate source record ID');
  const system = snapshot.source.system, digest = fingerprint(snapshot);
  const previous = node.store.get('source_exports', system);
  if (previous && snapshot.source.observedAt < previous.observedAt) throw new Error('Export observation moved backwards');
  if (previous && snapshot.source.revision <= previous.revision) {
    if (snapshot.source.revision === previous.revision && digest === previous.fingerprint) return { snapshot, fingerprint: digest, changes: [], alreadyApplied: true };
    throw new Error('Export revision is older or conflicts with the applied revision');
  }
  const existing = node.store.all('offers').filter(offer => offer.source?.provider === 'file-export' && offer.source.system === system);
  const byId = new Map(existing.map(offer => [offer.id, offer]));
  const seen = new Set(), changes = [];
  for (const row of snapshot.offers) {
    const id = `file-${fingerprint([node.id, system, row.sourceId]).slice(0, 24)}`;
    const input = offerInputSchema.parse({ id, ...Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'sourceId')) });
    if (input.availableUntil <= node.clock()) throw new Error('Export contains an expired offer');
    const old = byId.get(id);
    if (!old && node.store.get('offers', id)) throw new Error('Offer ID belongs to another source');
    if (old && (old.source.recordId !== row.sourceId || old.owner !== node.id)) throw new Error('Source mapping conflict');
    seen.add(id);
    const changed = !old || fingerprint(old.audience ?? null) !== fingerprint(input.audience ?? null) || ['category', 'unit', 'quantity', 'zone', 'availableFrom', 'availableUntil', 'visibility'].some(key => old[key] !== input[key]);
    const consumed = old ? node.used(id) : 0;
    const quarantine = Boolean(old && changed && consumed > 0);
    const next = quarantine ? { ...old, visibility: 'private', revision: old.revision + 1, sourceStatus: 'quarantined' } : {
      ...(old || {}), ...input, audience: input.audience, owner: node.id, kind: 'offer', status: 'open', revision: (old?.revision || 0) + (changed ? 1 : 0),
      reserved: 0, fulfilled: 0, observedAt: snapshot.source.observedAt, expiresAt: input.availableUntil,
      source: { provider: 'file-export', system, recordId: row.sourceId, exportRevision: snapshot.source.revision }, sourceStatus: 'current'
    };
    if (old?.audience && !input.audience) throw new Error('Explicit audience required for previously restricted offer');
    if (quarantine) next.source.exportRevision = snapshot.source.revision;
    changes.push({ id, sourceId: row.sourceId, action: quarantine ? 'quarantine' : !old ? 'create' : changed ? 'update' : 'refresh', next });
  }
  for (const old of existing.filter(offer => !seen.has(offer.id))) {
    const quarantine = node.used(old.id) > 0;
    const next = { ...old, visibility: 'private', revision: old.revision + (old.visibility === 'network' ? 1 : 0),
      sourceStatus: quarantine ? 'quarantined' : 'withdrawn', source: { ...old.source, exportRevision: snapshot.source.revision } };
    changes.push({ id: old.id, sourceId: old.source.recordId, action: quarantine ? 'quarantine' : 'withdraw', next });
  }
  if (node.store.count('offers') + changes.filter(change => change.action === 'create').length > 1000) throw new Error('Node offer limit reached');
  return { snapshot, fingerprint: digest, changes, alreadyApplied: false };
}

function summary(result) {
  return { fingerprint: result.fingerprint, source: result.snapshot.source.system, revision: result.snapshot.source.revision,
    alreadyApplied: result.alreadyApplied, changes: result.changes.map(({ id, sourceId, action }) => ({ id, sourceId, action })) };
}

export function previewFileImport(node, raw) {
  return node.store.transaction(() => summary(plan(node, raw)));
}

export function applyFileImport(node, raw, approvedFingerprint) {
  if (typeof approvedFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(approvedFingerprint)) throw new Error('Exact preview fingerprint required');
  return node.store.transaction(() => {
    const result = plan(node, raw);
    if (approvedFingerprint !== result.fingerprint) throw new Error('Export changed after review');
    if (result.alreadyApplied) return summary(result);
    for (const change of result.changes) node.store.put('offers', change.next);
    node.store.put('source_exports', { id: result.snapshot.source.system, revision: result.snapshot.source.revision,
      fingerprint: result.fingerprint, observedAt: result.snapshot.source.observedAt, appliedAt: node.clock() });
    node.audit('file_export_applied', `${result.snapshot.source.system}:${result.snapshot.source.revision}`);
    return summary(result);
  });
}
