import {bootstrapStaff} from '../src/federation/staff.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createNetServer } from 'node:net';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { initialize, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { createNodeServer, httpTransport } from '../src/federation/http.js';
import { startPeerProcess, stopPeerProcess } from '../src/federation/process.js';
import { signed } from '../src/federation/protocol.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function freePort() { const s = createNetServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening'); const port = s.address().port; await new Promise(resolve => s.close(resolve)); return port; }
test('federation HTTP: isolated supplier process crashes, requester stays usable and same reservation recovers', { timeout: 20000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'civicmesh-federation-http-'));
  let child, local, localServer;
  try {
    const entries = initialize(root, 19800), port = await freePort();
    for (const entry of entries) {
      const c = JSON.parse(readFileSync(entry.config, 'utf8'));
      if (c.id === 'garden') c.port = port;
      if (c.peers.garden) c.peers.garden.url = `http://127.0.0.1:${port}/peer`;
      writeFileSync(entry.config, JSON.stringify(c));
    }
    const path = join(root, 'garden', 'node.json'), harbor = loadConfig(join(root, 'harbor', 'node.json'));
    const setup=new FederationNode(loadConfig(path));const credential=bootstrapStaff(setup,'Test administrator').credential;setup.close();
    child = await startPeerProcess(path);
    const transport = httpTransport(harbor.peers, { timeout: 300 });
    local = new FederationNode(harbor, { transport });
    ({ server: localServer } = createNodeServer(harbor, { node: local }));
    localServer.listen(0, '127.0.0.1'); await once(localServer, 'listening');
    const localUrl = `http://127.0.0.1:${localServer.address().port}`;
    const garden = loadConfig(path);
    const admin = async (command, token = credential) => {
      const response = await fetch(`http://127.0.0.1:${port}/admin`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
      const body = await response.json(); return { status: response.status, ...body };
    };
    assert.equal((await admin({ action: 'state' }, 'wrong')).status, 403);
    assert.equal((await fetch(`http://127.0.0.1:${port}/admin`, { method: 'POST', headers: { Origin: 'https://untrusted.invalid', Authorization: `Bearer ${credential}` }, body: '{}' })).status, 403);
    const malformed = await fetch(`http://127.0.0.1:${port}/peer`, { method: 'POST', body: '{broken' }); assert.equal(malformed.status, 400);
    const large = await fetch(`http://127.0.0.1:${port}/peer`, { method: 'POST', body: JSON.stringify({ large: 'x'.repeat(270000) }) }); assert.equal(large.status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
    const request = signed(local.identity, 'garden', 'request', 'availability', {}); request.payload = { attack: 'mutated' };
    const tampered = await fetch(`http://127.0.0.1:${port}/peer`, { method: 'POST', body: JSON.stringify(request) }); assert.equal(tampered.status, 400);
    await local.sync('garden'); const i = local.prepare('garden', 'offer-garden', 40, 'http-request'); local.approveIntent(i.id);
    assert.equal((await local.act(i.id)).status, 'proposed');
    assert.equal((await admin({ action: 'approve-reservation', id: i.id })).result.status, 'held');
    await stopPeerProcess(child, 'SIGKILL'); child = undefined;
    const outcome = await local.act(i.id); assert.equal(outcome.status, 'uncertain');
    assert.equal((await fetch(`${localUrl}/health`)).status, 200);
    assert.equal(local.state().node, 'harbor');
    child = await startPeerProcess(path);
    assert.equal((await local.act(i.id)).status, 'committed');
    const supplier = (await admin({ action: 'state' })).result;
    assert.equal(supplier.reservations.length, 1); assert.equal(supplier.ownOffers.find(o => o.id === 'offer-garden').remaining, 20);
    assert.equal((await local.act(i.id, 'fulfill')).status, 'fulfilled');
    await stopPeerProcess(child, 'SIGKILL'); child = undefined;
    child = await startPeerProcess(path);
    assert.equal((await local.act(i.id, 'status')).status, 'fulfilled');
    assert.equal((await admin({ action: 'flush' })).result.length, 4);
    assert.equal((await admin({ action: 'flush' })).result.length, 4);
    const bridgeConfig = loadConfig(join(root, 'bridge', 'node.json'));
    const bridge = new FederationNode(bridgeConfig, { transport: httpTransport(bridgeConfig.peers) });
    try {
      await local.sync('garden'); await bridge.sync('garden');
      const a = local.prepare('garden', 'offer-garden', 15, 'competing-a'), b = bridge.prepare('garden', 'offer-garden', 15, 'competing-b');
      local.approveIntent(a.id); bridge.approveIntent(b.id); await local.act(a.id); await bridge.act(b.id);
      // Intentional simultaneous requests verify the owner's transaction boundary.
      const approvals = await Promise.all([admin({ action: 'approve-reservation', id: a.id }), admin({ action: 'approve-reservation', id: b.id })]);
      assert.deepEqual(approvals.map(a => a.result.status).sort(), ['held', 'rejected']);
      assert.equal((await admin({ action: 'state' })).result.ownOffers.find(o => o.id === 'offer-garden').remaining, 5);
    } finally { bridge.close(); }
    await local.sync('garden');
    // Close the supplier before spawning the MCP process: only one temporary child at a time.
    await stopPeerProcess(child); child = undefined;
    await new Promise(resolve => localServer.close(resolve)); localServer = undefined; local.close(); local = undefined;
    const client = new Client({ name: 'federation-test', version: '1.0.0' });
    const mcp = new StdioClientTransport({ command: process.execPath, args: [resolve('src/federation/mcp.js')], env: { ...process.env, CIVICMESH_NODE_CONFIG: join(root, 'harbor', 'node.json') }, stderr: 'pipe' });
    try {
      await client.connect(mcp); const tools = await client.listTools();
      const guideUri = 'civicmesh://first-handoff';
      assert.ok((await client.listResources()).resources.some(resource => resource.uri === guideUri));
      assert.ok((await client.listPrompts()).prompts.some(prompt => prompt.name === 'first_handoff'));
      const guide = await client.readResource({uri:guideUri});
      const prompt = await client.getPrompt({name:'first_handoff'});
      const skill = readFileSync(resolve('skills/civicmesh-first-handoff/SKILL.md'), 'utf8');
      assert.ok(guide.contents[0].text.startsWith('# Practice'));
      assert.ok(skill.trimEnd().endsWith(guide.contents[0].text));
      assert.equal(prompt.messages[0].content.text, guide.contents[0].text);
      assert.ok(tools.tools.some(t => t.name === 'coordinate_reservation'));
      assert.ok(!tools.tools.some(t => /approve|admin|key|staff/.test(t.name)));
      const result = await client.callTool({ name: 'node_state', arguments: {} }); assert.equal(result.structuredContent.result.node, 'harbor');
      assert.doesNotMatch(JSON.stringify(result), /PRIVATE KEY|adminToken|Private synthetic/);
      const cached=result.structuredContent.result.availability.find(s=>s.owner==='garden').offers.find(o=>o.id==='offer-garden');
      const window={from:cached.availableFrom+60000,until:cached.availableUntil-60000};
      const args={peer:'garden',offerId:cached.id,quantity:1,requestKey:'mcp-timing',window};
      const prepared=await client.callTool({name:'prepare_reservation',arguments:args});
      assert.ok(!prepared.isError,JSON.stringify(prepared));
      assert.equal(prepared.structuredContent.result.terms.availableFrom,window.from);
      assert.equal(prepared.structuredContent.result.terms.availableUntil,window.until);
      const changed=await client.callTool({name:'prepare_reservation',arguments:{...args,window:{...window,until:window.until-1}}});
      assert.ok(changed.isError);

      const bad = await client.callTool({ name: 'coordinate_reservation', arguments: { id: i.id, approved: true, actor: 'garden' } }); assert.ok(bad.isError);
    } finally { await client.close(); }
  } finally {
    await stopPeerProcess(child);
    if (localServer) { localServer.closeAllConnections(); await new Promise(resolve => localServer.close(resolve)); }
    if (local) local.close(); rmSync(root, { recursive: true, force: true });
  }
});
