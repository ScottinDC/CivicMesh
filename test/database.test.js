import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

for (const mode of ['legacy', 'federation']) {
  test(`${mode} startup waits for a competing database lock without losing data`, { timeout: 10000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'civicmesh-startup-'));
    const path = join(dir, 'state.sqlite'); const holder = new DatabaseSync(path);
    let worker, release, locked = false;
    try {
      if (mode === 'federation') holder.exec('CREATE TABLE node_objects (bucket TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(bucket,id))');
      holder.exec("CREATE TABLE startup_marker(value TEXT); INSERT INTO startup_marker VALUES('retained'); BEGIN EXCLUSIVE;");
      locked = true;
      const result = await new Promise((resolve, reject) => {
        worker = new Worker(new URL('./helpers/open-worker.js', import.meta.url), { workerData: { path, mode } });
        let outcome;
        worker.on('message', message => {
          if (message.starting) release = setTimeout(() => { holder.exec('COMMIT'); locked = false; }, 200);
          else outcome = message;
        });
        worker.on('error', reject);
        worker.on('exit', code => code ? reject(new Error(`Worker exit ${code}`)) : resolve(outcome));
      });
      assert.deepEqual(result, { opened: true, journalMode: 'wal', marker: 'retained' });
    } finally {
      clearTimeout(release); if (worker) await worker.terminate();
      if (locked) holder.exec('ROLLBACK'); holder.close(); rmSync(dir, { recursive: true, force: true });
    }
  });
}
