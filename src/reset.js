import { existsSync, renameSync } from 'node:fs';
import { Mesh, defaultPath } from './domain.js';
if (!process.argv.includes('--confirm')) {
  console.error('Stop the console and all CivicMesh MCP processes first. Then run npm run demo:reset -- --confirm. Existing database files are moved to a timestamped backup.');
  process.exitCode = 1;
} else {
  const path = defaultPath(); const suffix = `.backup-${Date.now()}`;
  for (const ext of ['', '-wal', '-shm']) if (existsSync(path + ext)) renameSync(path + ext, path + suffix + ext);
  const mesh = new Mesh(path); mesh.close(); console.log(`Reset six synthetic organizations at ${path}. Previous data backed up when present.`);
}
