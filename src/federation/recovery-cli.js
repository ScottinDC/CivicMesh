import { readFileSync } from 'node:fs';
import { loadConfig } from './config.js';
import { backupNode, verifyBackup, restoreNode, reconcileNode } from './recovery.js';
const [action, configPath, input, destination] = process.argv.slice(2);
try {
  if (!['backup', 'verify', 'restore', 'reconcile'].includes(action) || !configPath || !input || (action === 'restore' && !destination)) throw new Error('Usage: npm run recovery -- backup CONFIG NEW_BACKUP_DIR | verify CONFIG BACKUP_DIR | restore CONFIG BACKUP_DIR NEW_STAGE_DIR | reconcile STAGED_CONFIG RECEIPT_JSON');
  const config = loadConfig(configPath);
  const result = action === 'verify' ? verifyBackup(config,input) : action === 'backup' ? backupNode(config, input) : action === 'restore' ? restoreNode(config, input, destination) : reconcileNode(config, JSON.parse(readFileSync(input, 'utf8')));
  if(action==='verify' && result.stale) process.exitCode=2;
  console.log(JSON.stringify(result, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
