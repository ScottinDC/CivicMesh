import { workerData, parentPort } from 'node:worker_threads';
import { Mesh } from '../../src/domain.js';
import { NodeStore } from '../../src/federation/store.js';

parentPort.postMessage({ starting: true });
let store;
try {
  store = workerData.mode === 'legacy' ? new Mesh(workerData.path) : new NodeStore(workerData.path);
  parentPort.postMessage({ opened: true, journalMode: store.db.prepare('PRAGMA journal_mode').get().journal_mode, marker: store.db.prepare('SELECT value FROM startup_marker').get().value });
} catch (error) { parentPort.postMessage({ error: error.message, errcode: error.errcode }); }
finally { store?.close(); }
