import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initialize, loadConfig, configPath } from './config.js';

const [org, action, ...args] = process.argv.slice(2);
try {
  if (!org || ['help', '--help'].includes(org)) console.log(`CivicMesh federation operator CLI (synthetic local nodes)

Initialize: npm run federation:init
Start:      npm start -- harbor     (another terminal: npm run node -- garden)
Inspect:    npm run federation -- harbor state
Discover:   npm run federation -- harbor sync garden
Prepare:    npm run federation -- harbor prepare garden offer-garden 40 my-request
Approve:    npm run federation -- harbor approve-intent RESERVATION_ID
Send:       npm run federation -- harbor coordinate RESERVATION_ID
Owner:      npm run federation -- garden approve-reservation RESERVATION_ID
Commit:     npm run federation -- harbor coordinate RESERVATION_ID
Recover:    npm run federation -- harbor status RESERVATION_ID
Fulfill:    npm run federation -- harbor fulfill RESERVATION_ID
Notify:     npm run federation -- harbor flush
Publish:    npm run federation -- garden publish /absolute/path/to/offer.json

Match:      npm run federation -- harbor match-offers /absolute/path/to/query.json
Plan:       npm run federation -- harbor propose-run /absolute/path/to/run.json
Dispatch:   npm run federation -- harbor approve-run RUN_ID
Pickup:     npm run federation -- harbor pickup-run RUN_ID
Handoff:    npm run federation -- harbor deliver-run RUN_ID
Cancel run: npm run federation -- harbor cancel-run RUN_ID

Optional prepare window: append FROM_MS UNTIL_MS after the request key (UTC epoch milliseconds).
After a timeout, retry the SAME reservation ID. Do not create a replacement.
For an automated walkthrough with cleanup: npm run federation:demo`);
  else if (org === 'init') console.log(JSON.stringify(initialize(undefined, Number(process.env.CIVICMESH_BASE_PORT || 8800)), null, 2));
  else {
    const config = loadConfig(configPath(org));
    let command = { action };
    if (['match-offers','propose-run'].includes(action)) command={action,[action==='match-offers'?'query':'run']:JSON.parse(readFileSync(args[0],'utf8'))};
    else if (['approve-run','pickup-run','deliver-run','cancel-run'].includes(action)) command.id=args[0];
    else if (action === 'sync') command.peer = args[0];
    else if (action === 'prepare') command = { action, peer: args[0], offerId: args[1], quantity: Number(args[2]), key: args[3] || randomUUID(), ...((args[4] !== undefined || args[5] !== undefined) ? { window: { from: Number(args[4]), until: Number(args[5]) } } : {}) };
    else if (['approve-intent', 'approve-reservation', 'coordinate', 'status', 'cancel', 'fulfill'].includes(action)) command.id = args[0];
    else if (action === 'connection') command = { action, provider: args[0], state: args[1] };
    else if (action === 'visibility') command = { action, offerId: args[0], visibility: args[1] };
    else if (action === 'publish') command = { action, offer: JSON.parse(readFileSync(args[0], 'utf8')) };
    else if (!['state', 'flush'].includes(action)) throw new Error('Usage: node cli.js ORG state|sync PEER|prepare PEER OFFER QTY [KEY [FROM_MS UNTIL_MS]]|approve-intent ID|approve-reservation ID|coordinate ID|status ID|cancel ID|fulfill ID|flush|connection PROVIDER STATE|visibility OFFER network|private');
    const response = await fetch(`http://127.0.0.1:${config.port}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.adminToken}` }, body: JSON.stringify(command), signal: AbortSignal.timeout(6000) });
    const body = await response.json(); if (!response.ok) throw new Error(body.error); console.log(JSON.stringify(body.result, null, 2));
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
