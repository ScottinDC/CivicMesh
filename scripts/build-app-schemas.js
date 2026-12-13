import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { appOfferSchema, appOutcomeSchema, appRequestSchema, appReservationSchema, profileSchema } from '../src/app/contract.js';

const schemas = { profile: profileSchema, offer: appOfferSchema, request: appRequestSchema,
  reservation: appReservationSchema, outcome: appOutcomeSchema };
mkdirSync('schemas/app-v1', { recursive: true });
for (const [name, schema] of Object.entries(schemas)) {
  writeFileSync(`schemas/app-v1/${name}.schema.json`, `${JSON.stringify(z.toJSONSchema(schema), null, 2)}\n`);
}
