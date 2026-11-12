import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Mesh } from '../src/domain.js';

test('real MCP stdio handshake, discovery, scoped calls and complete handoff', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'civicmesh-mcp-')); const path = join(dir, 'test.sqlite');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const connect = async actor => {
    const client = new Client({ name: 'acceptance-client', version: '1.0.0' });
    const transport = new StdioClientTransport({ command: process.execPath, args: [resolve('src/mcp.js')], env: { ...process.env, CIVICMESH_DB: path, CIVICMESH_ORG: actor }, stderr: 'pipe' });
    await client.connect(transport); return client;
  };
  let client = await connect('harbor');
  const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); assert.ok(!r.isError, JSON.stringify(r)); return r.structuredContent.data; };
  try {
    const tools = await client.listTools(); assert.ok(tools.tools.some(x => x.name === 'find_matches'));
    assert.ok(!tools.tools.some(x => /approve|switch|set_connection/.test(x.name)));
    assert.equal((await call('list_services')).length, 6);
    assert.ok(!(await call('get_capacity')).some(i => i.id === 'offer-private'));
    const resources = await client.listResources(); assert.equal(resources.resources[0].uri, 'civicmesh://guide');
    const now = Date.now();
    const need = await call('create_item', { kind: 'need', item: { category: 'pantry_boxes', unit: 'box', quantity: 40, zone: 'Alameda', availableFrom: now + 3600000, availableUntil: now + 7200000 }, idempotencyKey: 'n' });
    const match = await call('propose_match', { needId: need.id, offerId: 'offer-garden', idempotencyKey: 'm' });
    const bad = await client.callTool({ name: 'accept_match', arguments: { matchId: match.id, idempotencyKey: 'a', approved: true, actor: 'garden' } }); assert.ok(bad.isError);
    await client.close(); client = await connect('garden');
    const unapproved = await client.callTool({ name: 'accept_match', arguments: { matchId: match.id, idempotencyKey: 'a' } }); assert.ok(unapproved.isError);
    // Simulates the human console, outside the MCP tool interface.
    const mesh = new Mesh(path); mesh.approve('harbor', match.id); mesh.approve('garden', match.id); mesh.close();
    assert.equal((await call('accept_match', { matchId: match.id, idempotencyKey: 'a' })).status, 'accepted');
    await call('flush_deliveries'); await client.close(); client = await connect('harbor');
    assert.equal((await call('complete_match', { matchId: match.id, idempotencyKey: 'c' })).status, 'fulfilled');
    await call('flush_deliveries');
    const summary = await call('get_network_summary'); assert.equal(summary.messages.length, 2);
    assert.doesNotMatch(JSON.stringify(summary), /privateCaseNote|internalNote/);
  } finally { await client.close(); }
});
