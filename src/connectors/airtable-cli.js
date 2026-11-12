import { previewAirtable } from './airtable-client.js';
try {
  if (process.argv.length !== 4) throw new Error();
  console.log(JSON.stringify(await previewAirtable(process.argv[2], process.argv[3]), null, 2));
} catch { process.stderr.write('Preview failed. Usage: npm run airtable:preview -- /absolute/path/airtable.json organization\n'); process.exitCode = 1; }
