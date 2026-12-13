import {createPublicKey} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {rotateBackups} from './recovery.js';
import {remoteOrigin,startRemote} from './remote.js';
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
const remote=remoteOrigin(process.env);
const {server,node,handler}=createNodeServer(config,{remote});
if(process.env.CIVICMESH_STEWARD_KEY)node.steward=createPublicKey(readFileSync(process.env.CIVICMESH_STEWARD_KEY));
const secure=remote?startRemote(remote,handler,process.env):null;
secure?.on('error',error=>{console.error(error.message);process.exitCode=1;stop();});
server.listen(config.port, '127.0.0.1', () => {
  console.log(`${config.id} federation node listening on 127.0.0.1:${config.port}. Own database and key; mock providers only.`);
  if (process.send) process.send({ ready: true, port: config.port, node: config.id });
});
server.on('error', error => { console.error(error.message);process.exitCode=1;stop(); });
let rotation;
if(process.env.CIVICMESH_BACKUP_DIR){
  const check=()=>{
    try{rotateBackups(config,process.env.CIVICMESH_BACKUP_DIR);}
    catch{console.error('Automatic backup check failed. Inspect backup storage and run recovery verify.');}
  };
  check();
  rotation=setInterval(check,3600000);
  rotation.unref();
}
let stopping = false;
function stop() {
  if (stopping) return; stopping = true;
  clearInterval(rotation);
  const listeners=secure?[server,secure]:[server];
  let remaining=listeners.length;
  for(const listener of listeners){
    listener.close(()=>{if(--remaining===0)node.close();});
    listener.closeAllConnections();
  }
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
