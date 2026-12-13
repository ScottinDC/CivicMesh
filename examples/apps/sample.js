import { readFileSync } from 'node:fs';
import { appOffer, appRequest } from '../../src/app/contract.js';

import { domains } from '../../apps/domains.js';

try {
  const [domain, kind, category, zone = 'Alameda', peer] = process.argv.slice(2);
  if (!domains.has(domain) || !['offer', 'request'].includes(kind) || !category) throw new Error('Usage: APP offer|request CATEGORY [ZONE] [PEER]');
  const profile = JSON.parse(readFileSync(new URL(`../../profiles/${domain}.json`, import.meta.url), 'utf8'));
  const resource = profile.resources.find(item => item.category === category);
  if (!resource) throw new Error('Category is not in the selected profile');
  const now = Date.now();
  const data = kind === 'offer' ? appOffer(profile, { id: `${domain}-demo-${now}`, category, unit: resource.unit,
    quantity: 2, zone, availableFrom: now, availableUntil: now + 3600000, visibility: peer ? 'network' : 'private', ...(peer ? {audience:{peers:[peer],groups:[]}} : {}) })
    : appRequest(profile, { category, unit: resource.unit, quantity: 1, zone, from: now, until: now + 3600000 });
  console.log(JSON.stringify(data, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
