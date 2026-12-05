import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { z } from 'zod';
import { organizations } from '../fixtures.js';
import { nodeId } from './protocol.js';
import { FederationNode } from './node.js';

export const federationRoot = () => resolve(process.env.CIVICMESH_FEDERATION_DIR || 'data/federation');
export function initialize(root = federationRoot(), basePort = 8800) {
  z.number().int().min(1024).max(65529).parse(basePort);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  // Refuse partial/existing initialization rather than rotating identities silently.
  if (organizations.some(o => existsSync(join(root, o.id)))) throw new Error('Node directories already exist. Reuse them, or choose a new CIVICMESH_FEDERATION_DIR. Never reset keys to recover an outage.');
  const identities = organizations.map((org, index) => {
    const keys = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' }
    });
    return { id: org.id, ...keys, port: basePort + index, url: `http://127.0.0.1:${basePort + index}/peer` };
  });
  for (const identity of identities) {
    const dir = join(root, identity.id); mkdirSync(dir, { mode: 0o700 });
    writeFileSync(join(dir, 'private.pem'), identity.privateKey, { mode: 0o600, flag: 'wx' });
    const config = { id: identity.id, port: identity.port, publicKey: identity.publicKey,
      peers: Object.fromEntries(identities.filter(i => i.id !== identity.id).map(i => [i.id, { publicKey: i.publicKey, url: i.url }])) };
    writeFileSync(join(dir, 'node.json'), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    const node = new FederationNode(loadConfig(join(dir, 'node.json')), { initialize: true }); node.close();
  }
  return identities.map(({ id, port }) => ({ id, port, config: join(root, id, 'node.json') }));
}
export function configPath(id) { nodeId.parse(id); return join(federationRoot(), id, 'node.json'); }
export function loadConfig(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  // Older node.json files may still contain the retired shared token. Ignore it
  // when loading so restore/export cannot carry it into a new configuration.
  const { adminToken: _retiredToken, ...config } = z.object({ id: nodeId, port: z.number().int().min(1).max(65535), publicKey: z.string().max(2048),
    adminToken: z.string().regex(/^[a-f0-9]{64}$/).optional(), peers: z.record(nodeId, z.object({ publicKey: z.string().max(2048), url: z.string().url() }).strict()) }).strict().parse(raw);
  return { ...config, privateKey: readFileSync(join(dirname(path), 'private.pem'), 'utf8'), database: join(dirname(path), 'node.sqlite') };
}
