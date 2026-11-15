import {bootstrapStaff} from './staff.js';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialize, loadConfig } from './config.js';
import { FederationNode } from './node.js';
import { httpTransport } from './http.js';
import { startPeerProcess, stopPeerProcess, freePort } from './process.js';

const root = mkdtempSync(join(tmpdir(), 'civicmesh-guided-'));
let child, requester;
try {
  console.log('CivicMesh federation walkthrough — synthetic data, simulated human approvals.');
  const entries = initialize(root, 20800); const port = await freePort();
  for (const e of entries) {
    const config = JSON.parse(readFileSync(e.config, 'utf8'));
    if (config.id === 'garden') config.port = port;
    if (config.peers.garden) config.peers.garden.url = `http://127.0.0.1:${port}/peer`;
    writeFileSync(e.config, JSON.stringify(config));
  }
  const supplierPath = join(root, 'garden', 'node.json');
  const setup=new FederationNode(loadConfig(supplierPath));const credential=bootstrapStaff(setup,'Walkthrough operator').credential;setup.close();
  child = await startPeerProcess(supplierPath);
  const config = loadConfig(join(root, 'harbor', 'node.json'));
  requester = new FederationNode(config, { transport: httpTransport(config.peers, { timeout: 500 }) });
  console.log('1. Six separate node databases and signing keys created. Garden runs in a separate process.');
  const availability = await requester.sync('garden');
  assert.equal(availability.offers.find(o => o.id === 'offer-garden').remaining, 60);
  console.log('2. Harbor verifies Garden’s signature and discovers 60 shared pantry boxes.');
  const intent = requester.prepare('garden', 'offer-garden', 40, 'walkthrough'); requester.approveIntent(intent.id);
  assert.equal((await requester.act(intent.id)).status, 'proposed');
  const approved = await fetch(`http://127.0.0.1:${port}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credential}` }, body: JSON.stringify({ action: 'approve-reservation', id: intent.id }) });
  assert.equal((await approved.json()).result.status, 'held');
  console.log('3. Simulated human operators approve; Garden creates a temporary 40-box hold.');
  await stopPeerProcess(child, 'SIGKILL'); child = undefined;
  assert.equal((await requester.act(intent.id)).status, 'uncertain');
  console.log('4. Garden crashes. Harbor stays usable and reports UNCERTAIN, not a confirmed handoff.');
  child = await startPeerProcess(supplierPath);
  assert.equal((await requester.act(intent.id)).status, 'committed');
  console.log('5. Garden restarts with the same database and key. Harbor retries the SAME ID; one commitment exists.');
  assert.equal((await requester.act(intent.id, 'fulfill')).status, 'fulfilled'); requester.flush();
  const after = await requester.sync('garden'); assert.equal(after.offers.find(o => o.id === 'offer-garden').remaining, 20);
  console.log('6. Receipt confirmed. Garden has 20 boxes left; local mock Slack/Airtable outcomes are recorded.');
  console.log('PASS — independent storage, signed exchange, crash recovery, no duplicate allocation.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await stopPeerProcess(child); if (requester) requester.close(); rmSync(root, { recursive: true, force: true }); console.log('Temporary node process and data cleaned up.'); }
