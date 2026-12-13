import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { z } from 'zod';
import { organizations } from '../fixtures.js';
import { nodeId } from './protocol.js';
import { FederationNode } from './node.js';

export const federationRoot = () => resolve(process.env.CIVICMESH_FEDERATION_DIR || 'data/federation');
export function initializeOne(root = federationRoot(), id, name, port, partner) {
  nodeId.parse(id);
  const displayName = z.string().trim().min(2).max(80).parse(name);
  const listenPort = z.number().int().min(1024).max(65535).parse(port);
  if (existsSync(join(root, id))) throw new Error('Node directory already exists. Reuse its identity; never reinitialize it.');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const dir = join(root, id);
  mkdirSync(dir, { mode: 0o700 });
  const keys = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' }
  });
  writeFileSync(join(dir, 'private.pem'), keys.privateKey, { mode: 0o600, flag: 'wx' });
  const peers=partner?{[partner.id]:{name:partner.name,url:partner.url,publicKey:partner.publicKey}}:{};
  const config = { id, name: displayName, port: listenPort, publicKey: keys.publicKey, peers };
  writeFileSync(join(dir, 'node.json'), `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  const node = new FederationNode(loadConfig(join(dir, 'node.json')), { initialize: true });
  node.close();
  return { id, name: displayName, port: listenPort, config: join(dir, 'node.json'), publicKey: keys.publicKey };
}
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
    const node = new FederationNode(loadConfig(join(dir, 'node.json')), { initialize: true, seedSynthetic: true }); node.close();
  }
  return identities.map(({ id, port }) => ({ id, port, config: join(root, id, 'node.json') }));
}
export function configPath(id) { nodeId.parse(id); return join(federationRoot(), id, 'node.json'); }
export function loadConfig(path) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  // Older node.json files may still contain the retired shared token. Ignore it
  // when loading so restore/export cannot carry it into a new configuration.
  const { adminToken: _retiredToken, ...config } = z.object({ id: nodeId, name: z.string().trim().min(2).max(80).optional(), port: z.number().int().min(1).max(65535), publicKey: z.string().max(2048),
    groups: z.record(nodeId,z.array(nodeId).max(100)).optional(), adminToken: z.string().regex(/^[a-f0-9]{64}$/).optional(), peers: z.record(nodeId, z.object({ name: z.string().trim().min(2).max(80).optional(), publicKey: z.string().max(2048), url: z.string().url() }).strict()) }).strict().parse(raw);
  return { ...config, privateKey: readFileSync(join(dirname(path), 'private.pem'), 'utf8'), database: join(dirname(path), 'node.sqlite') };
}
