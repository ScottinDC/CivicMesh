import { runAirtableServer } from './airtable-mcp.js';
try { await runAirtableServer(process.argv[2], process.argv[3]); }
catch { process.stderr.write('Airtable connection unavailable\n'); process.exitCode = 1; }
