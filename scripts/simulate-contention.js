import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialize, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { createNodeServer, httpTransport } from '../src/federation/http.js';

async function simulate(concurrency) {
  const root = mkdtempSync(join(tmpdir(), 'civicmesh-contention-'));
  const nodes = [];
  let server;
  try {
    const entries = initialize(root);
    const config = loadConfig(join(root, 'garden', 'node.json'));
    const owner = new FederationNode(config);
    nodes.push(owner);
    ({ server } = createNodeServer(config, { node: owner }));
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const jobs = [];
    for (const entry of entries.filter(entry => entry.id !== 'garden')) {
      const peer = loadConfig(entry.config);
      peer.peers.garden.url = 'http://127.0.0.1:' + server.address().port + '/peer';
      const node = new FederationNode(peer, { transport: httpTransport(peer.peers) });
      nodes.push(node);
      await node.sync('garden');
      for (let i = 0; i < 20; i++) {
        const intent = node.prepare('garden', 'offer-garden', 1, 'drill-' + i);
        node.approveIntent(intent.id);
        jobs.push({ node, id: intent.id, order: i });
      }
    }
    jobs.sort((a, b) => a.order - b.order);
    const times = [];
    async function stage(work) {
      for (let i = 0; i < jobs.length; i += concurrency) {
        await Promise.all(jobs.slice(i, i + concurrency).map(async job => {
          const start = performance.now();
          await work(job);
          times.push(performance.now() - start);
        }));
      }
    }
    const start = performance.now();
    await stage(async ({node, id}) => assert.equal((await node.act(id)).status, 'proposed'));
    for (const job of jobs) job.held = owner.approveReservation(job.id).status === 'held';
    assert.equal(jobs.filter(job => job.held).length, 60);
    await stage(async ({node, id, held}) => assert.equal((await node.act(id)).status, held ? 'committed' : 'rejected'));
    await stage(async ({node, id, held}) => {
      if (held) assert.equal((await node.act(id, 'fulfill')).status, 'fulfilled');
      else assert.equal((await node.act(id, 'status')).status, 'rejected');
    });
    assert.equal(owner.used('offer-garden'), 60);
    const rows = owner.store.all('reservations');
    assert.equal(rows.length, 100);
    assert.equal(rows.filter(row => row.status === 'fulfilled').length, 60);
    assert.equal(rows.filter(row => row.status === 'rejected').length, 40);
    times.sort((a, b) => a - b);
    console.log({concurrency, fulfilled:60, rejected:40, elapsedMs:Math.round(performance.now()-start), actionP95Ms:Math.round(times[Math.ceil(times.length*.95)-1])});
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    for (const node of nodes) node.close();
    rmSync(root, {recursive:true, force:true});
  }
}
for (const concurrency of [1, 8, 24]) await simulate(concurrency);
