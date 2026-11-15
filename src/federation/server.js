import { loadConfig, configPath } from './config.js';
import { createNodeServer } from './http.js';

let config;
try {
  config = loadConfig(process.env.CIVICMESH_NODE_CONFIG || configPath(process.argv[2] || 'harbor'));
} catch (error) {
  console.error(error.code === 'ENOENT'
    ? 'Node files are missing. For a new installation, run npm run federation:init first. For an existing node, check CIVICMESH_NODE_CONFIG or CIVICMESH_FEDERATION_DIR and restore its original files; do not replace its identity.'
    : 'Cannot load node configuration. Check the selected node and its configuration.');
  process.exit(1);
}
const { server, node } = createNodeServer(config);
server.listen(config.port, '127.0.0.1', () => {
  console.log(`${config.id} federation node listening on 127.0.0.1:${config.port}. Own database and key; mock providers only.`);
  if (process.send) process.send({ ready: true, port: config.port, node: config.id });
});
server.on('error', error => { console.error(error.message); node.close(); process.exitCode = 1; });
let stopping = false;
function stop() {
  if (stopping) return; stopping = true;
  server.close(() => { node.close(); process.exit(0); });
  server.closeAllConnections();
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
