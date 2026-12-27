import { createHash, sign, verify, randomUUID } from 'node:crypto';
import { z } from 'zod';

export const TTL = 120_000;
export const HOLD_MS = 300_000;
export const REQUEST_MS = 900_000;
export const nodeId = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const recordId = z.string().min(1).max(120);
const timestamp = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const resourceUnits = Object.freeze({ pantry_boxes: 'box', prepared_meals: 'meal', produce: 'kg', transport: 'trip', storage: 'slot', dining_seats: 'seat', meal_batch: 'meal' });
// Existing categories retain their fixed units. New applications use a
// namespaced category and agree on its unit in their versioned app profile.
export const category = z.string().regex(/^(?:[a-z][a-z0-9_]{0,39}|[a-z][a-z0-9_]{0,39}:[a-z][a-z0-9_]{0,39})$/);
export const unit = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
export const zone = z.string().regex(/^[A-Za-z][A-Za-z0-9_:-]{0,79}$/);
export const validResource = (kind, measure) => Object.hasOwn(resourceUnits, kind)
  ? resourceUnits[kind] === measure : kind.includes(':');
export const reservationWindowSchema = z.object({ from: timestamp, until: timestamp }).strict()
  .refine(v => v.until > v.from, 'Invalid reservation window');
export const offerInputSchema = z.object({
  audience: z.object({ peers: z.array(nodeId).max(100), groups: z.array(nodeId).max(50) }).strict().optional(),
  id: recordId, category, unit, quantity: z.number().int().positive().max(100000), zone,
  availableFrom: timestamp, availableUntil: timestamp, visibility: z.enum(['network', 'private']).default('private')
}).strict().refine(v => v.availableUntil > v.availableFrom && validResource(v.category, v.unit), 'Invalid time window or category/unit mapping');
export const operationSchema = z.enum(['community','introduction','app-package','food-board','food-receipt','availability', 'reserve', 'status', 'commit', 'cancel', 'fulfill']);
export const termsSchema = z.object({
  id: z.string().uuid(), requester: nodeId, supplier: nodeId, offerId: recordId,
  quantity: z.number().int().positive().max(100000), category, unit,
  zone, availableFrom: timestamp, availableUntil: timestamp,
  offerRevision: z.number().int().positive(), requestUntil: timestamp
}).strict().refine(v => v.availableUntil > v.availableFrom && v.requester !== v.supplier && validResource(v.category, v.unit), 'Invalid time window or participants');
export const reservationSchema = z.object({
  id: z.string().uuid(), terms: termsSchema,
  status: z.enum(['proposed', 'held', 'committed', 'fulfilled', 'expired', 'rejected', 'canceled']),
  version: z.number().int().positive(), holdUntil: timestamp.nullable(), reason: z.string().max(120).nullable()
}).strict();
export const availabilitySchema = z.object({
  owner: nodeId, sequence: z.number().int().positive(), issuedAt: timestamp, validUntil: timestamp,
  offers: z.array(z.object({
    id: recordId, owner: nodeId, category, unit, zone,
    remaining: z.number().int().nonnegative(), availableFrom: timestamp, availableUntil: timestamp,
    revision: z.number().int().positive(), observedAt: timestamp
  }).strict().refine(v => validResource(v.category, v.unit), 'Invalid category/unit mapping')).max(1000)
}).strict();
export const envelopeSchema = z.object({
  protocol: z.literal('civicmesh-federation/0.1'), id: z.string().uuid(), issuer: nodeId, audience: nodeId,
  issuedAt: timestamp, expiresAt: timestamp, kind: z.enum(['request', 'response']),
  operation: operationSchema, payload: z.unknown(), signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/)
}).strict();

// Canonical JSON profile for this protocol: sorted object keys, JSON finite numbers,
// no undefined values. Not a claim of general RFC 8785 interoperability.
export function canonical(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  throw new Error('Unsupported canonical JSON value');
}
export const fingerprint = value => createHash('sha256').update(canonical(value)).digest('hex');
export function signed(identity, audience, kind, operation, payload, now = Date.now()) {
  const body = { protocol: 'civicmesh-federation/0.1', id: randomUUID(), issuer: identity.id, audience,
    issuedAt: now, expiresAt: now + TTL, kind, operation, payload };
  return { ...body, signature: sign(null, Buffer.from(canonical(body)), identity.privateKey).toString('base64') };
}
export function verified(raw, audience, peerKeys, now = Date.now()) {
  const e = envelopeSchema.parse(raw);
  if (e.audience !== audience) throw new Error('Wrong audience');
  const key = Object.hasOwn(peerKeys, e.issuer) ? peerKeys[e.issuer] : undefined; if (!key) throw new Error('Untrusted peer');
  if (e.issuedAt > now + 5000 || e.expiresAt <= now || e.expiresAt <= e.issuedAt || e.expiresAt - e.issuedAt > TTL) throw new Error('Expired or invalid envelope lifetime');
  const { signature, ...body } = e;
  if (!verify(null, Buffer.from(canonical(body)), key, Buffer.from(signature, 'base64'))) throw new Error('Invalid signature');
  return e;
}
