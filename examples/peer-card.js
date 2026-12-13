import { readFileSync } from 'node:fs';
import { createPeerCard, inspectPeerCard, inspectIntroductions } from '../src/federation/peer-card.js';
import { loadConfig } from '../src/federation/config.js';

try {
  const [command, file, endpoint] = process.argv.slice(2);
  if (!file || !['issue', 'inspect', 'bundle'].includes(command)) throw new Error('Usage: issue NODE_CONFIG | inspect PEER_CARD.json');
  const result = command === 'issue' ? createPeerCard(loadConfig(file), Date.now(), 86400000, endpoint) : (command === 'bundle' ? inspectIntroductions : inspectPeerCard)(JSON.parse(readFileSync(file, 'utf8')));
  console.log(JSON.stringify(result, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
