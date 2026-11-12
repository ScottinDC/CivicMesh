import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';

export async function freePort() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}

// One temporary supplier process for integration tests / guided walkthroughs.
export async function startPeerProcess(configPath) {
  const child = fork(new URL('./server.js', import.meta.url), [], {
    env: { ...process.env, CIVICMESH_NODE_CONFIG: configPath }, stdio: ['ignore', 'pipe', 'pipe', 'ipc']
  });
  let diagnostics = '';
  child.stdout.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000); });
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000); });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Peer startup timed out: ${diagnostics}`)), 5000);
      child.once('message', message => { clearTimeout(timer); message.ready ? resolve() : reject(new Error('Unexpected startup message')); });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`Peer exited ${code}: ${diagnostics}`)); });
    });
    return child;
  } catch (error) { await stopPeerProcess(child); throw error; }
}
export async function stopPeerProcess(child, signal = 'SIGTERM') {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit'); child.kill(signal);
  const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
  try { await exited; } finally { clearTimeout(timer); }
}
