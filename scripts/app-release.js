// An offline signature stays verifiable when a release is copied between peers.
import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {canonical} from '../src/federation/protocol.js';
import {z} from 'zod';

const manifest=z.object({format:z.literal('civicmesh-release/1'),app:z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  version:z.string().regex(/^\d+\.\d+\.\d+$/),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function release(bytes,app,version,key){
  if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519 signing key');
  const body=manifest.parse({format:'civicmesh-release/1',app,version,sha256:digest(bytes)});
  return {body,signature:sign(null,Buffer.from(canonical(body)),key).toString('base64')};
}
export function checkRelease(bytes,app,version,key,record){
  const body=manifest.parse(record.body);
  if(key.asymmetricKeyType!=='ed25519'||body.app!==app||body.version!==version||body.sha256!==digest(bytes)||
     !verify(null,Buffer.from(canonical(body)),key,Buffer.from(record.signature,'base64')))throw Error('Release mismatch');
  return body;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [mode,app,version,file,keyPath,record]=process.argv.slice(2);
    if(!record||!['sign','verify'].includes(mode))throw Error('Expected sign|verify APP VERSION ARCHIVE KEY MANIFEST');
    const bytes=readFileSync(file),key=readFileSync(keyPath);
    if(mode==='sign')writeFileSync(record,JSON.stringify(release(bytes,app,version,createPrivateKey(key)),null,2)+'\n',{flag:'wx'});
    else console.log(checkRelease(bytes,app,version,createPublicKey(key),JSON.parse(readFileSync(record,'utf8'))));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
