import { DatabaseSync } from 'node:sqlite';
import { chmodSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';

// WAL discovery/transition can return SQLITE_BUSY_RECOVERY immediately even
// with a busy handler. Retry only initialization, never business transactions.
export function openDatabase(path, { fileMode, mustExist = false } = {}) {
  // SQLite enforces existence at open time, avoiding an exists-check/create race.
  // Encode the filesystem path so '?' and '#' cannot inject URI options.
  let location = path;
  if (mustExist) {
    if (path === ':memory:') throw new Error('An existing file-backed database is required');
    const uri = pathToFileURL(path); uri.searchParams.set('mode', 'rw'); location = uri.href;
  }
  const db = new DatabaseSync(location);
  const deadline = performance.now() + 5000;
  const pause = new Int32Array(new SharedArrayBuffer(4));
  try {
    if (path !== ':memory:' && fileMode !== undefined) chmodSync(path, fileMode);
    for (;;) {
      const remaining = Math.max(0, Math.ceil(deadline - performance.now()));
      db.exec(`PRAGMA busy_timeout=${remaining}`);
      try { db.exec('PRAGMA journal_mode=WAL'); break; }
      catch (error) {
        // Extended SQLite codes retain the primary SQLITE_BUSY code (5).
        if ((error.errcode & 255) !== 5 || performance.now() >= deadline) throw error;
        Atomics.wait(pause, 0, 0, Math.min(10, deadline - performance.now()));
      }
    }
    db.exec('PRAGMA busy_timeout=5000');
    return db;
  } catch (error) { db.close(); throw error; }
}
