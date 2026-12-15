import {reportCommand} from './reporting.js';
import {taskCommands} from './followups.js';
import {pluginCommands} from '../app/management.js';
import {reviewCommand} from './receipt-review.js';
import {threadCommands} from './coordination.js';
import {communityCommands,communityState} from './community.js';
import {updateCommands,updateState} from './updates.js';
import {boardCommands} from './board.js';
import {reconcileCommand,deliveries} from './reconcile.js';
import {intakeCommands} from './intake.js';
import {foodCommands, foodState} from './food.js';
import {staffCommands} from './staff.js';
import { catalog } from '../app/policy.js';
import { offerInputSchema, reservationWindowSchema } from './protocol.js';
import {matchSchema,runSchema} from './logistics.js';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { organizations } from '../fixtures.js';

export function saveInventory(node, {offer, revision}) {
  if (!catalog.some(p => p.resources.some(r => r.category === offer.category && r.unit === offer.unit)))
    throw Error('Unknown app resource');
  if (offer.visibility === 'network' && (offer.audience?.peers.length !== 1 ||
      offer.audience.groups.length || !Object.hasOwn(node.peers, offer.audience.peers[0])))
    throw Error('Choose one trusted peer');
  return node.publishOffer(offer, revision);
}

const id = z.string().uuid();
const action = name => z.object({ action: z.literal(name), id }).strict();
export const dashboardCommand = z.discriminatedUnion('action', [
  ...pluginCommands,reviewCommand,reportCommand,
  ...threadCommands,...taskCommands,
  z.object({action:z.literal('thread-list')}).strict(),
  reconcileCommand,
  z.object({action:z.literal('partner-inspect'),card:z.string().max(8192),credential:z.string().max(4096).optional()}).strict(),
  z.object({action:z.literal('partner-accept'),card:z.string().max(8192),fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
  z.object({action:z.literal('partner-remove'),id:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)}).strict(),
  z.object({action:z.literal('live-review'),provider:z.enum(['google','airtable']),review:z.string().regex(/^[a-f0-9]{64}$/).optional()}).strict(),
  z.object({action:z.literal('pickup-link'),id,slotId:id,revoke:z.boolean().optional()}).strict(),
  z.object({action:z.literal('sheet-preview')}).strict(),
  z.object({action:z.literal('sheet-apply'),review:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
  z.object({action:z.literal('food-alerts')}).strict(),
  ...updateCommands,...communityCommands,...boardCommands,...staffCommands, ...foodCommands, ...intakeCommands,
  z.object({action:z.literal('desk-invite')}).strict(),
  z.object({action:z.literal('publish'),revision:z.number().int().nonnegative(),
    offer:offerInputSchema.refine(o=>z.string().uuid().safeParse(o.id).success)}).strict(),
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
  ['/plugins.js',['plugins.js','text/javascript; charset=utf-8']],
  ['/reports.css',['../../apps/web/reports.css','text/css; charset=utf-8']],
  ['/reports.js',['../../apps/web/reports.js','text/javascript; charset=utf-8']],
  ['/metrics.js',['../../apps/web/metrics.js','text/javascript; charset=utf-8']],
  ['/plugin-ui.js',['../../apps/web/ui.js','text/javascript; charset=utf-8']],
  ['/plugin.css',['../../apps/web/style.css','text/css; charset=utf-8']],
  ...catalog.map(p=>['/plugins/'+p.id+'.js',['../../apps/web/'+p.id+'.js','text/javascript; charset=utf-8']]),
  ['/followups.js',['followups.js','text/javascript; charset=utf-8']],
  ['/coordination.js',['coordination.js','text/javascript; charset=utf-8']],
  ['/donate',['donate.html','text/html; charset=utf-8']],
  ['/donate.js',['donate.js','text/javascript; charset=utf-8']],
  ['/activate',['activate.html','text/html; charset=utf-8']],
  ['/activate.js',['activate.js','text/javascript; charset=utf-8']],
  ['/harvest.js',['harvest.js','text/javascript; charset=utf-8']],
  ['/community.js',['community.js','text/javascript; charset=utf-8']],
  ['/board.js',['board.js','text/javascript; charset=utf-8']],
  ['/pickup',['pickup.html','text/html; charset=utf-8']],
  ['/pickup.js',['pickup.js','text/javascript; charset=utf-8']],
  ['/daily.js',['daily.js','text/javascript; charset=utf-8']],
  ['/network.js',['network.js','text/javascript; charset=utf-8']],
  ['/pilot-map.svg',['../../design/alameda-map/alameda-island.svg','image/svg+xml']],
  ['/pilot-pins.css',['../../design/alameda-map/map-positions.css','text/css']],
  ['/operations.js',['operations.js','text/javascript; charset=utf-8']],
  ['/pilot.js',['pilot.js','text/javascript; charset=utf-8']],
  ['/food.js',['food.js','text/javascript; charset=utf-8']],
  ['/workspace.js',['workspace.js','text/javascript; charset=utf-8']],
  ['/staff.js',['staff.js','text/javascript; charset=utf-8']],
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
  const state=node.state({ desk: true });
  return { ...updateState(node,catalog), community:communityState(node), ...state, syncHealth:state.peers.map(id=>node.store.get('sync_health',id)).filter(Boolean), deliveries:deliveries(node), profile:node.store.get('meta','desk-profile'), food:foodState(node,state), now: node.clock(), organization: { id: node.id, name: node.name },
    directoryPeers:Object.keys(node.peers).filter(id=>node.peers[id].explicitOnly),
    peerNames: Object.fromEntries(Object.entries(node.peers).map(([id, peer]) => [id, peer.name || organizations.find(o => o.id === id)?.name || id])) };
}
