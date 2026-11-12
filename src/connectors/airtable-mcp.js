import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { AirtablePreview, loadConnection } from './airtable.js';

export function createAirtableServer(preview) {
  const server = new McpServer({ name: 'civicmesh-airtable-readonly', version: '0.1.0' });
  server.registerTool('preview_airtable_inventory', {
    description: 'Read approved inventory fields from this organization’s fixed Airtable table. Preview only; does not create offers, approvals or reservations.',
    inputSchema: z.object({}).strict(), annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
  }, async () => {
    try { const result = await preview.read(); return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: { result } }; }
    catch { return { isError: true, content: [{ type: 'text', text: 'Airtable preview unavailable' }] }; }
  });
  return server;
}
export async function runAirtableServer(path, organization) {
  // Validate before opening transport; no provider calls until a tool is invoked.
  loadConnection(path, organization);
  const server = createAirtableServer(new AirtablePreview({ connection: () => loadConnection(path, organization) }));
  await server.connect(new StdioServerTransport());
  return server;
}
