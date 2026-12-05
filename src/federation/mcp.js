import { readFileSync } from 'node:fs';
import { reservationWindowSchema } from './protocol.js';
import {matchOffers,proposeRun} from './logistics.js';
import { loadOAuth } from '../connectors/airtable-oauth.js';
import { previewAirtable } from '../connectors/airtable-client.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { loadConfig, configPath } from './config.js';
import { FederationNode } from './node.js';
import { httpTransport } from './http.js';

const config = loadConfig(process.env.CIVICMESH_NODE_CONFIG || configPath(process.env.CIVICMESH_ORG || 'harbor'));
const node = new FederationNode(config, { transport: httpTransport(config.peers) });
const server = new McpServer({ name: `civicmesh-federated-${config.id}`, version: '0.2.0' });
const id = z.string().uuid(), peer = z.string().min(1).max(40);
function tool(name, description, shape, fn, readOnly = false) {
  server.registerTool(name, { description, inputSchema: z.object(shape).strict(), annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: true } }, async args => {
    try { const result = await fn(args); return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: { result } }; }
    catch (error) { return { isError: true, content: [{ type: 'text', text: error.message }] }; }
  });
}
tool('match_offers', 'Rank eligible fresh signed offers by category, quantity, zone and deadline. Not a reservation or route optimizer.', {query:z.unknown()}, a=>matchOffers(node,a.query),true);
tool('propose_delivery_run', 'Draft a local run from existing food and transport reservations. Human approval and capacity review required.', {run:z.unknown()}, a=>proposeRun(node,a.run));
tool('node_state', 'Read this organization’s local offers, cached peer availability, reservation states and mock connector outcomes. Cached records do not guarantee capacity.', {}, () => node.state(), true);
tool('sync_peer_availability', 'Fetch signed availability from an explicitly trusted peer; verify signature, audience, expiry and sequence.', { peer }, a => node.sync(a.peer));
tool('prepare_reservation', 'Draft an immutable reservation from cached availability. Pass window {from,until} from match_offers to preserve matched timing; omission uses the remaining offer window. A human must approve locally before sending it.', { peer, offerId: z.string().min(1).max(120), quantity: z.number().int().positive(), requestKey: z.string().min(1).max(120), window: reservationWindowSchema.optional() }, a => node.prepare(a.peer, a.offerId, a.quantity, a.requestKey, a.window));
tool('coordinate_reservation', 'Send/retry the SAME approved reservation ID. Owner approval creates a lease; commitment requires an online owner. An uncertain result is not a confirmed commitment.', { id }, a => node.act(a.id));
tool('reconcile_reservation', 'Query signed owner status after a lost reply or restart. Retains an uncertain state if the owner cannot be contacted.', { id }, a => node.act(a.id, 'status'));
tool('cancel_reservation', 'Cancel an uncommitted proposal/hold at its owner. Cannot release committed stock.', { id }, a => node.act(a.id, 'cancel'));
tool('fulfill_reservation', 'Confirm receipt at the authoritative owner. Retries use the same ID and are idempotent.', { id }, a => node.act(a.id, 'fulfill'));
tool('flush_mock_outcomes', 'Deliver this node’s queued mock Slack/Airtable outcomes without real provider calls.', {}, () => node.flush());
const oauth = loadOAuth(config);
if (oauth || process.env.CIVICMESH_AIRTABLE_CONFIG) {
  let previewRunning = false;
  tool('preview_airtable_inventory', 'Read configured Airtable inventory as an unshared preview. Does not change offers or reservations.', {}, async () => {
    if (previewRunning) throw new Error('Airtable preview already running');
    previewRunning = true;
    try { return oauth ? await oauth.preview() : await previewAirtable(process.env.CIVICMESH_AIRTABLE_CONFIG, config.id); }
    finally { previewRunning = false; }
  }, true);
}
const skillFile = new URL('../../skills/civicmesh-first-handoff/SKILL.md', import.meta.url);
let walkthrough;
try { walkthrough = readFileSync(skillFile, 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim(); }
catch (error) { if (error.code !== 'ENOENT') throw error; console.error('Optional first-handoff guide is missing; bundle skills/civicmesh-first-handoff/SKILL.md to enable it.'); }
if (walkthrough) {
  server.registerResource('first-handoff', 'civicmesh://first-handoff', {
    description: 'Practice a first handoff and recover a lost reply with two temporary desks.',
    mimeType: 'text/markdown'
  }, async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: walkthrough }] }));
  server.registerPrompt('first_handoff', {
    description: 'Coach me through the disposable two-desk practice handoff.'
  }, async () => ({ messages: [{ role: 'user', content: { type: 'text', text: walkthrough } }] }));
}
// Human approval deliberately absent from the MCP interface.
server.registerResource('federation-guide', 'civicmesh://federation', { mimeType: 'text/plain' }, async uri => ({ contents: [{ uri: uri.href, text: `Node ${config.id}. ${walkthrough ? 'For guided practice read civicmesh://first-handoff or select the first_handoff prompt. ' : ''}Each node has independent storage and an Ed25519 key. Sync, prepare, obtain local human approval via the operator CLI, coordinate, obtain supplier approval, coordinate again, then fulfill. Never substitute a new reservation ID after a timeout. Committed stock does not automatically expire. Private keys and operator approvals are not exposed as tools.` }] }));
let closed = false; const close = () => { if (!closed) { closed = true; node.close(); } };
process.on('SIGINT', () => { close(); process.exit(0); }); process.on('SIGTERM', () => { close(); process.exit(0); });
await server.connect(new StdioServerTransport());
server.onclose = close;
