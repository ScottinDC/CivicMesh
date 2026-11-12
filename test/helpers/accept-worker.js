import { workerData, parentPort } from 'node:worker_threads';
import { Mesh } from '../../src/domain.js';
const mesh = new Mesh(workerData.path, { clock: () => workerData.epoch });
try { mesh.accept('garden', workerData.matchId, workerData.matchId); parentPort.postMessage({ ok: true }); }
catch (error) { parentPort.postMessage({ ok: false, error: error.message }); }
finally { mesh.close(); }
