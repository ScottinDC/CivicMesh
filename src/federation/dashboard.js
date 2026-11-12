import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { organizations } from '../fixtures.js';

const id = z.string().uuid();
const action = name => z.object({ action: z.literal(name), id }).strict();
export const dashboardCommand = z.discriminatedUnion('action', [
  z.object({ action: z.literal('state') }).strict(),
  z.object({ action: z.literal('sync'), peer: z.string().min(1).max(40) }).strict(),
  z.object({ action: z.literal('prepare'), peer: z.string().min(1).max(40), offerId: z.string().min(1).max(120),
    quantity: z.number().int().positive().max(100000), key: z.string().min(1).max(120) }).strict(),
  ...['approve-intent', 'approve-reservation', 'coordinate', 'status', 'cancel', 'fulfill'].map(action),
  z.object({ action: z.literal('flush') }).strict()
]);

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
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
