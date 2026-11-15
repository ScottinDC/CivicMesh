import {staffCommands} from './staff.js';
import { reservationWindowSchema } from './protocol.js';
import {matchSchema,runSchema} from './logistics.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { organizations } from '../fixtures.js';

const id = z.string().uuid();
const action = name => z.object({ action: z.literal(name), id }).strict();
export const dashboardCommand = z.discriminatedUnion('action', [
  ...staffCommands,
  z.object({action:z.literal('match-offers'),query:matchSchema}).strict(),
  z.object({action:z.literal('propose-run'),run:runSchema}).strict(),
  ...['approve-run','pickup-run','deliver-run','cancel-run'].map(action),
  z.object({ action: z.literal('state') }).strict(),
  z.object({ action: z.literal('sync'), peer: z.string().min(1).max(40) }).strict(),
  z.object({ action: z.literal('prepare'), peer: z.string().min(1).max(40), offerId: z.string().min(1).max(120),
    quantity: z.number().int().positive().max(100000), key: z.string().min(1).max(120), window: reservationWindowSchema.optional() }).strict(),
  ...['approve-intent', 'approve-reservation', 'coordinate', 'status', 'cancel', 'fulfill'].map(action),
  z.object({ action: z.literal('flush') }).strict(),
  ...['airtable-status','airtable-connect','airtable-disconnect','airtable-bases','airtable-preview'].map(name=>z.object({action:z.literal(name)}).strict()),
  z.object({action:z.literal('airtable-tables'),baseId:z.string().regex(/^app[A-Za-z0-9]{14}$/)}).strict(),
  z.object({action:z.literal('airtable-configure'),mapping:z.object({baseId:z.string(),tableId:z.string(),fields:z.record(z.string(),z.string())}).strict()}).strict()
]);

const assets = new Map([
  ['/staff.js',['staff.js','text/javascript; charset=utf-8']],
  ['/map-positions.css', ['map-positions.css', 'text/css; charset=utf-8']],
  ['/alameda-geography.geojson', ['alameda-geography.geojson', 'application/geo+json; charset=utf-8']],
  ['/neighborhood.js', ['neighborhood.js', 'text/javascript; charset=utf-8']],
  ['/neighborhood-model.js', ['neighborhood-model.js', 'text/javascript; charset=utf-8']],
  ['/neighborhood.css', ['neighborhood.css', 'text/css; charset=utf-8']],
  ['/alameda-island.svg', ['alameda-island.svg', 'image/svg+xml']],
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/airtable.js', ['airtable.js', 'text/javascript; charset=utf-8']],
  ['/dashboard.js', ['dashboard.js', 'text/javascript; charset=utf-8']],
  ['/dashboard-view.js', ['dashboard-view.js', 'text/javascript; charset=utf-8']],
  ['/dashboard.css', ['dashboard.css', 'text/css; charset=utf-8']]
]);
export function dashboardAsset(path) {
  const asset = assets.get(path);
  if (!asset) return null;
  return { type: asset[1], body: readFileSync(new URL(`../../public/federation/${asset[0]}`, import.meta.url), 'utf8') };
}
export function dashboardState(node) {
  return { ...node.state(), now: node.clock(), organization: organizations.find(o => o.id === node.id),
    peerNames: Object.fromEntries(organizations.filter(o => Object.hasOwn(node.peers, o.id)).map(o => [o.id, o.name])) };
}
