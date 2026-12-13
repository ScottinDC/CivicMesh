import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {canonical} from '../src/federation/protocol.js';
import {inspectPeerCard} from '../src/federation/peer-card.js';

function claim(card,now){
  const {id,name,keyFingerprint,expiresAt}=inspectPeerCard(card,now);
  return {format:'civicmesh-organization/1',id,name,keyFingerprint,expiresAt};
}
export function attest(card,key,now=Date.now()){
  if(key.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519');
  const body=claim(card,now);
  return {body,signature:sign(null,Buffer.from(canonical(body)),key).toString('base64')};
}
export function checkAttestation(card,record,key,now=Date.now()){
  const body=claim(card,now);
  if(key?.asymmetricKeyType!=='ed25519'||canonical(body)!==canonical(record.body)||
     !verify(null,Buffer.from(canonical(body)),key,Buffer.from(record.signature,'base64')))
    throw Error('Invalid organization credential');
  return body;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,invitation,keyPath,credential]=process.argv.slice(2);
  if(!credential||!['issue','verify'].includes(mode))throw Error('Expected issue|verify INVITATION KEY CREDENTIAL');
  const card=JSON.parse(readFileSync(invitation,'utf8')),key=readFileSync(keyPath);
  if(mode==='issue')writeFileSync(credential,JSON.stringify(attest(card,createPrivateKey(key)),null,2),{flag:'wx'});
  else console.log(checkAttestation(card,JSON.parse(readFileSync(credential,'utf8')),createPublicKey(key)));
}
