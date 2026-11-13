import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { nodeId } from '../federation/protocol.js';
const helper = fileURLToPath(new URL('../../data/bin/civicmesh-keychain', import.meta.url));
// Injection is only for unit tests; no MCP/configuration surface selects a command.
export function createKeychainReader({ run = promisify(execFile), platform = process.platform } = {}) {
  return async organization => {
    nodeId.parse(organization);
    if (platform !== 'darwin') throw new Error('Airtable requires macOS Keychain in this release');
    try {
      const { stdout } = await run(helper, ['read', organization], { timeout: 5000, maxBuffer: 4096, env: {} });
      const token = stdout.trim();
      if (!/^pat[A-Za-z0-9._-]{10,1000}$/.test(token)) throw new Error();
      return token;
    } catch { throw new Error('Airtable credential unavailable; run explicit Keychain setup or unlock. No password prompt was opened.'); }
  };
}
export const keychainCredential = createKeychainReader();
