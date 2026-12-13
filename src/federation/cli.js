import { register } from './register.js';
import { fingerprint } from './protocol.js';
import {FederationNode} from './node.js';
import {bootstrapStaff,recoverStaff} from './staff.js';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { initialize, initializeOne, loadConfig, configPath } from './config.js';

const [org, action, ...args] = process.argv.slice(2);
try {
  if (!org || ['help', '--help'].includes(org)) console.log(`CivicMesh federation operator CLI (synthetic local nodes)

Initialize: npm run federation:init
Register:   npm run federation -- register ORG_ID "Organization name" PORT "Administrator name"
One node:   npm run federation -- init-one ORG_ID "Organization name" PORT
Start:      npm start -- harbor     (another terminal: npm run node -- garden)
Bootstrap:  npm run federation -- harbor staff-bootstrap "Administrator name"  (local first-time setup)
Staff:      npm run federation -- harbor staff-list
Create:     npm run federation -- harbor staff-create "Staff name" viewer
Change:     npm run federation -- harbor staff-update STAFF_ID coordinator true
Rotate:     npm run federation -- harbor staff-rotate STAFF_ID
Recovery:   npm run federation -- harbor staff-recover ADMIN_ID --confirm  (local OS admin)
Credentials: set CIVICMESH_STAFF_TOKEN for HTTP commands; never use shared node.json tokens.
App access: npm run federation -- harbor app-issue GRANT.json | app-revoke ID
Evidence:   npm run federation -- harbor ledger-check | receipt-sign REPORT.json | receipt-import RECEIPT.json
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
Review export: npm run federation -- garden import-preview /absolute/path/to/export.json
Apply export:  npm run federation -- garden import-apply /absolute/path/to/export.json PREVIEW_FINGERPRINT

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
  else if (org === 'register') {
    if (args.length !== 3) throw Error('Supply organization ID, name, port and administrator name');
    const result = register(undefined, action, args[0], Number(args[1]), args[2]);
    console.error('Save this individual credential privately. It is shown only once.');
    console.log(JSON.stringify(result, null, 2));
  }
  else if (org === 'init-one') console.log(JSON.stringify(initializeOne(undefined, action, args[0], Number(args[1])), null, 2));
  else {
    const config = loadConfig(configPath(org));
    if(action==='staff-bootstrap'||action==='staff-recover') {
      if(action==='staff-recover'&&args[1]!=='--confirm')throw new Error('Local recovery requires ADMIN_ID --confirm');
      const node=new FederationNode(config);
      try {console.log(JSON.stringify(action==='staff-bootstrap'?bootstrapStaff(node,args[0]):recoverStaff(node,args[0]),null,2));}finally{node.close();}
      process.exit(0);
    }
    const credential=process.env.CIVICMESH_STAFF_TOKEN;
    if(!credential)throw new Error('Set CIVICMESH_STAFF_TOKEN to your individual staff credential; node.json adminToken is no longer accepted');
    let command = { action };
    if (['app-issue','receipt-sign','receipt-import'].includes(action)) command.input=JSON.parse(readFileSync(args[0],'utf8'));
    else if (action==='app-revoke') command.id=args[0];
    else if (action==='staff-create')command={action,name:args[0],role:args[1]};
    else if(action==='staff-update') {if(!['true','false'].includes(args[2]))throw new Error('Active must be true or false');command={action,id:args[0],role:args[1],active:args[2]==='true'};}
    else if(action==='staff-rotate')command={action,id:args[0]};
    else if (['match-offers','propose-run'].includes(action)) command={action,[action==='match-offers'?'query':'run']:JSON.parse(readFileSync(args[0],'utf8'))};
    else if (['approve-run','pickup-run','deliver-run','cancel-run'].includes(action)) command.id=args[0];
    else if (action === 'sync') command.peer = args[0];
    else if (action === 'prepare') command = { action, peer: args[0], offerId: args[1], quantity: Number(args[2]), key: args[3] || randomUUID(), ...((args[4] !== undefined || args[5] !== undefined) ? { window: { from: Number(args[4]), until: Number(args[5]) } } : {}) };
    else if (['approve-intent', 'approve-reservation', 'coordinate', 'status', 'cancel', 'fulfill'].includes(action)) command.id = args[0];
    else if (action === 'connection') command = { action, provider: args[0], state: args[1] };
    else if (action === 'visibility') command = { action, offerId: args[0], visibility: args[1] };
    else if (action === 'publish-reviewed') {
      const review = JSON.parse(readFileSync(args[0],'utf8'));
      if (!review.offer || fingerprint(review.offer) !== args[1] || review.fingerprint !== args[1]) throw new Error('Review fingerprint mismatch');
      command = { action:'publish', offer:review.offer };
    }
    else if (action === 'publish') command = { action, offer: JSON.parse(readFileSync(args[0], 'utf8')) };
    else if (['import-preview', 'import-apply'].includes(action)) {
      const raw = readFileSync(args[0]);
      if (raw.length > 256 * 1024) throw new Error('Export exceeds 256 KiB');
      command = { action, export: JSON.parse(raw.toString('utf8')), ...(action === 'import-apply' ? { fingerprint: args[1] } : {}) };
    }
    else if (!['state', 'flush','staff-list','ledger-check'].includes(action)) throw new Error('Usage: node cli.js ORG state|sync PEER|prepare PEER OFFER QTY [KEY [FROM_MS UNTIL_MS]]|approve-intent ID|approve-reservation ID|coordinate ID|status ID|cancel ID|fulfill ID|flush|connection PROVIDER STATE|visibility OFFER network|private');
    const response = await fetch(`http://127.0.0.1:${config.port}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credential}` }, body: JSON.stringify(command), signal: AbortSignal.timeout(6000) });
    const body = await response.json(); if (!response.ok) throw new Error(body.error); console.log(JSON.stringify(body.result, null, 2));
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
