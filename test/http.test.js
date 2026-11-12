import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { Mesh } from '../src/domain.js';
import { createConsole } from '../src/server.js';

test('malformed request targets return 400 and leave the console usable', async () => {
  const mesh = new Mesh(':memory:'); const server = createConsole(mesh, { port: 0 });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port;
  try {
    for (const path of ['//%', 'http://[']) {
      const status = await new Promise((resolve, reject) => {
        // Pass the raw request target; fetch would normalize/reject it locally.
        const req = request({ hostname: '127.0.0.1', port, path }, res => {
          res.resume(); res.on('end', () => resolve(res.statusCode));
        });
        req.on('error', reject); req.end();
      });
      assert.equal(status, 400);
    }
    const base = `http://127.0.0.1:${port}`;
    const page = await fetch(base); assert.equal(page.status, 200);
    const token = (await page.text()).match(/name="civicmesh-token" content="([^"]+)"/)[1];
    const response = await fetch(`${base}/api/state`, { headers: { 'x-civicmesh-token': token } });
    assert.equal(response.status, 200); assert.equal((await response.json()).actor, 'harbor');
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); mesh.close(); }
});

test('local console serves assets, rejects foreign origins, and supports human approval workflow', async () => {
  const mesh = new Mesh(':memory:'); const server = createConsole(mesh, { port: 0 });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(base); const html = await page.text(); assert.match(html, /SYNTHETIC DEMO/);
    const token = html.match(/name="civicmesh-token" content="([^"]+)"/)[1];
    assert.equal((await fetch(`${base}/app.js`)).status, 200); assert.equal((await fetch(`${base}/style.css`)).status, 200);
    assert.equal((await fetch(`${base}/api/state`)).status, 403);
    const headers = { 'x-civicmesh-token': token, 'Content-Type': 'application/json' };
    assert.equal((await fetch(`${base}/api/state`, { headers: { ...headers, Origin: 'https://evil.invalid' } })).status, 403);
    // fetch normalizes Host; use the raw HTTP client to exercise DNS-rebinding protection.
    const foreignHost = await new Promise((resolve, reject) => {
      const req = request(`${base}/api/state`, { headers: { ...headers, Host: 'evil.invalid' } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
      req.on('error', reject); req.end();
    });
    assert.equal(foreignHost, 403);
    const state = await (await fetch(`${base}/api/state?org=harbor`, { headers })).json(); assert.equal(state.organizations.length, 6);
    const post = async payload => { const res = await fetch(`${base}/api/action`, { method: 'POST', headers, body: JSON.stringify(payload) }); const data = await res.json(); assert.equal(res.status, 200, JSON.stringify(data)); return data.result; };
    const now = Date.now();
    const n = await post({ actor: 'harbor', action: 'create', kind: 'need', key: 'n', item: { category: 'pantry_boxes', unit: 'box', quantity: 40, zone: 'Alameda', availableFrom: now + 3600000, availableUntil: now + 7200000 } });
    const m = await post({ actor: 'harbor', action: 'propose', needId: n.id, offerId: 'offer-garden', key: 'm' });
    for (const actor of ['harbor', 'garden']) await post({ actor, action: 'approve', matchId: m.id });
    assert.equal((await post({ actor: 'garden', action: 'accept', matchId: m.id, key: 'a' })).status, 'accepted');
    assert.equal((await post({ actor: 'harbor', action: 'complete', matchId: m.id, key: 'c' })).status, 'fulfilled');
  } finally { await new Promise(resolve => server.close(resolve)); mesh.close(); }
});
