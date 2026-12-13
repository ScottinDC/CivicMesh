import { readFileSync } from 'node:fs';
import { createAppClient } from '../../src/app/client.js';
import { appOfferSchema, appRequestSchema } from '../../src/app/contract.js';

export async function run(profile, args) {
  const [command, file] = args;
  if (!['publish', 'search', 'sync'].includes(command) || !file) throw new Error('Usage: publish OFFER.json | search REQUEST.json | sync PEER_ID');
  const client = createAppClient({ baseUrl: process.env.CIVICMESH_NODE_URL, staffToken: process.env.CIVICMESH_STAFF_TOKEN });
  if (command === 'sync') return client.sync(file);
  const input = JSON.parse(readFileSync(file, 'utf8'));
  if (input.contract !== profile.contract || input.profile !== profile.id || input.profileVersion !== profile.version) throw new Error('App profile or contract version mismatch');
  if (command === 'publish') {
    const data = appOfferSchema.parse(input);
    return client.publish(profile, data.offer);
  }
  const data = appRequestSchema.parse(input);
  return client.search(profile, data.request);
}
