import { readFileSync } from 'node:fs';
import { run } from './run.js';

try {
  const profile = JSON.parse(readFileSync(new URL('../../profiles/housing.json', import.meta.url), 'utf8'));
  console.log(JSON.stringify(await run(profile, process.argv.slice(2)), null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
