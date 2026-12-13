import { z } from 'zod';
import { category, unit, zone, offerInputSchema, reservationSchema, validResource } from '../federation/protocol.js';
import { matchSchema } from '../federation/logistics.js';

export const APP_CONTRACT = 'civicmesh-app/1';
const time = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const profileId = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const resource = z.object({ category, unit, label: z.string().trim().min(1).max(80) }).strict()
  .refine(value => validResource(value.category, value.unit), 'Invalid resource unit');
export const profileSchema = z.object({
  contract: z.literal(APP_CONTRACT), id: profileId, version: z.number().int().positive(),
  resources: z.array(resource).min(1).max(20)
}).strict().refine(value => new Set(value.resources.map(item => item.category)).size === value.resources.length,
  'Duplicate resource category');

const profileVersion = z.number().int().positive();
export const appOfferSchema = z.object({ contract: z.literal(APP_CONTRACT), profile: profileId, profileVersion, offer: offerInputSchema }).strict();
export const appRequestSchema = z.object({ contract: z.literal(APP_CONTRACT), profile: profileId, profileVersion,
  request: matchSchema.required({ unit: true }) }).strict();
export const appReservationSchema = z.object({ contract: z.literal(APP_CONTRACT), profile: profileId, profileVersion,
  reservation: reservationSchema }).strict();
export const appOutcomeSchema = z.object({ contract: z.literal(APP_CONTRACT), profile: profileId, profileVersion,
  outcome: z.object({ reservationId: z.string().uuid(), status: z.enum(['fulfilled', 'rejected', 'canceled']),
    category, quantity: z.number().int().nonnegative().max(100000), unit, zone, observedAt: time }).strict() }).strict();

function inProfile(profile, kind, measure) {
  const parsed = profileSchema.parse(profile);
  if (!parsed.resources.some(item => item.category === kind && item.unit === measure)) throw new Error('Resource is not in the selected app profile');
  return parsed;
}
export function appOffer(profile, raw) {
  const offer = offerInputSchema.parse(raw);
  const selected = inProfile(profile, offer.category, offer.unit);
  return appOfferSchema.parse({ contract: APP_CONTRACT, profile: selected.id, profileVersion: selected.version, offer });
}
export function appRequest(profile, raw) {
  const request = matchSchema.required({ unit: true }).parse(raw);
  const selected = inProfile(profile, request.category, request.unit);
  return appRequestSchema.parse({ contract: APP_CONTRACT, profile: selected.id, profileVersion: selected.version, request });
}
export function appReservation(profile, raw) {
  const reservation = reservationSchema.parse(raw);
  const selected = inProfile(profile, reservation.terms.category, reservation.terms.unit);
  return appReservationSchema.parse({ contract: APP_CONTRACT, profile: selected.id, profileVersion: selected.version, reservation });
}
export function appOutcome(profile, raw) {
  const outcome = appOutcomeSchema.shape.outcome.parse(raw);
  const selected = inProfile(profile, outcome.category, outcome.unit);
  return appOutcomeSchema.parse({ contract: APP_CONTRACT, profile: selected.id, profileVersion: selected.version, outcome });
}
