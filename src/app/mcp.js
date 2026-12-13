import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { scopedClient } from './scoped.js';
import { offerInputSchema, nodeId } from '../federation/protocol.js';
import { matchSchema } from '../federation/logistics.js';
import { draftSchema } from './api.js';

const call = scopedClient();
const access = await call('check');
const server = new McpServer({ name: 'civicmesh-app', version: '1.0.0' });
const tools = [
  ['preview', 'Preview one allocated offer for local review. Does not publish.', offerInputSchema],
  ['search', 'Search fresh cached availability within this grant.', matchSchema],
  ['sync', 'Refresh availability from a permitted peer.', nodeId],
  ['draft', 'Prepare a request for staff review. Reuse the same key on retry.', draftSchema]
];
for (const [action, description, input] of tools) {
  if (!access.scopes.includes(action)) continue;
  server.registerTool('civicmesh_' + action, {description, inputSchema:z.object({input}).strict()}, async args => {
    try {
      const result = await call(action,args.input);
      return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:{result}};
    } catch { return {isError:true,content:[{type:'text',text:'Request failed. Check node, scope and input.'}]}; }
  });
}
await server.connect(new StdioServerTransport());
