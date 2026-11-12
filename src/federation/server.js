import { loadConfig, configPath } from './config.js';
import { createNodeServer } from './http.js';

const config = loadConfig(process.env.CIVICMESH_NODE_CONFIG || configPath(process.argv[2] || 'harbor'));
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
