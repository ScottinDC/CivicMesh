import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';

const routes=new Set(['GET /donate','GET /donate.js','POST /donate','GET /pickup','GET /pickup.js','GET /dashboard.css','POST /pickup','POST /peer']);
export function remoteOrigin(env){
  const origin=env.CIVICMESH_PUBLIC_ORIGIN;
  if(!origin)return null;
  const url=new URL(origin);
  if(url.protocol!=='https:'||url.origin!==origin)throw Error('Use an HTTPS origin without a path or trailing slash');
  return url;
}

export function remoteAllowed(req,url){
  return url && req.headers.host===url.host && routes.has(req.method+' '+req.url);
}

export function startRemote(url,handler,env){
  const remote=createServer({cert:readFileSync(env.CIVICMESH_TLS_CERT),key:readFileSync(env.CIVICMESH_TLS_KEY),
    minVersion:'TLSv1.2',requestTimeout:10000,headersTimeout:5000},handler);
  remote.listen(Number(url.port||443),env.CIVICMESH_TLS_BIND||'127.0.0.1');
  return remote;
}
