import { readFileSync } from 'node:fs';
import { scopedClient } from '../../src/app/scoped.js';
import { appOfferSchema, appRequestSchema } from '../../src/app/contract.js';

export async function run(profile, args) {
  const [command, file] = args;
  const call = scopedClient();
  const grant = await call('check');
  if (grant.profile !== profile.id || grant.version !== profile.version) throw new Error('Wrong app profile');
  if (command === 'check') return grant;
  if (!file) throw new Error('Supply a peer, reservation ID or JSON file');
  if (command === 'sync' || command === 'coordinate') return call(command,file);
  const input = JSON.parse(readFileSync(file,'utf8'));
  if (command === 'draft') return call('draft',input);
  if (profile.id === 'food' && command === 'claim') return call('slot',input);
  const outcomes = profile.id === 'food' ? ['collected','received','missed','resolved'] : ['accepted','declined','resolved'];
  if (outcomes.includes(command)) return call('report',{ ...input, outcome:command });
  if (input.contract !== profile.contract || input.profile !== profile.id || input.profileVersion !== profile.version) throw new Error('App profile or contract version mismatch');
  if (command === 'preview') return call('preview',appOfferSchema.parse(input).offer);
  if (command === 'search') return call('search',appRequestSchema.parse(input).request);
  throw new Error('Unknown command for this profile');
}
