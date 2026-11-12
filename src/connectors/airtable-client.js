import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { loadConnection } from './airtable.js';

export async function previewAirtable(path, organization) {
  loadConnection(path, organization);
  const client = new Client({ name: 'civicmesh-airtable-preview', version: '0.1.0' });
  const transport = new StdioClientTransport({ command: process.execPath,
    args: [fileURLToPath(new URL('./airtable-entry.js', import.meta.url)), resolve(path), organization],
    env: {}, stderr: 'ignore', maxBufferSize: 1024 * 1024 });
  try {
    await client.connect(transport);
    const response = await client.callTool({ name: 'preview_airtable_inventory', arguments: {} }, undefined, { timeout: 25000 });
    if (response.isError || !response.structuredContent?.result) throw new Error();
    return response.structuredContent.result;
  } catch { throw new Error('Airtable preview unavailable'); }
  finally { await client.close(); await transport.close(); }
}
