// A disposable-network, persistent-data rehearsal. Never bind these desks to the LAN.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {createPublicKey} from 'node:crypto';
import {request} from 'node:https';
import {register} from '../src/federation/register.js';
import {loadConfig} from '../src/federation/config.js';
import {createNodeServer} from '../src/federation/http.js';
import {startRemote} from '../src/federation/remote.js';
import {createPeerCard} from '../src/federation/peer-card.js';
import {partnerAction} from '../src/federation/partners.js';
import {intake} from '../src/federation/intake.js';

const root=resolve('data/food-pair');
mkdirSync(root,{recursive:true,mode:0o700});
const key=join(root,'local.key'),cert=join(root,'local.crt'),opts=join(root,'local.cnf');
if(!existsSync(cert)&&!existsSync(key)){
  writeFileSync(opts,'[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=IP:127.0.0.1\n',{flag:'wx'});
  execFileSync('openssl',['req','-new','-x509','-newkey','rsa:2048','-nodes','-days','365','-config',opts,'-keyout',key,'-out',cert],{stdio:'ignore'});
}
const ca=readFileSync(cert);
const apps=[],listeners=[];
function stop(){
  for(const s of listeners.splice(0)){s.close();s.closeAllConnections();}
  for(const app of apps.splice(0))app.node.close();
}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
async function listen(server){
  listeners.push(server);await once(server,'listening');
  server.on('error',()=>{stop();process.exitCode=1;});
}
try{
  for(const [id,port,served] of [['garden',18761,['Alameda','Oakland']],['pantry',18762,['Alameda','Berkeley']]]){
    const file=join(root,id,'node.json'),fresh=!existsSync(file);
    if(fresh){
      const account=register(root,id,'Pilot '+id,port,'Pilot lead');
      writeFileSync(join(root,id,'initial-access.txt'),account.credential+'\n',{mode:0o600,flag:'wx'});
    }
    const config=loadConfig(file);
    const remote=new URL('https://127.0.0.1:'+(port+100));
    const app=createNodeServer(config,{remote,oauth:null,localPilot:true});
    if(process.env.CIVICMESH_STEWARD_KEY)app.node.steward=createPublicKey(readFileSync(process.env.CIVICMESH_STEWARD_KEY));
    apps.push({...app,config,remote,fresh});
    if(fresh)intake(app.node,{action:'desk-profile',areas:served,hours:'Synthetic pilot'});
    await listen(app.server.listen(port,'127.0.0.1'));
    await listen(startRemote(remote,app.handler,{CIVICMESH_TLS_CERT:cert,CIVICMESH_TLS_KEY:key}));
    console.log(id+' desk · http://127.0.0.1:'+port+' · initial credential in data/food-pair/'+id+'/initial-access.txt');
  }
  for(const local of apps){
    const other=apps.find(a=>a!==local);
    if(local.fresh&&other.fresh){
      const card=JSON.stringify(createPeerCard(other.config,Date.now(),60000,other.remote.origin+'/peer'));
      const {keyFingerprint}=partnerAction(local.node,{action:'partner-inspect',card});
      partnerAction(local.node,{action:'partner-accept',card,fingerprint:keyFingerprint});
    }
    local.node.transport=(peer,msg)=>new Promise((resolve,reject)=>{
      const endpoint=other.remote.origin+'/peer';
      if(peer!==other.config.id||local.node.peers[peer]?.url!==endpoint)throw Error('Local rehearsal partners only');
      const r=request(endpoint,{ca,method:'POST',timeout:5000},res=>{
        let body='';
        res.on('data',chunk=>{body+=chunk;if(body.length>262144)r.destroy(Error('Reply too large'));});
        res.on('error',reject);res.on('end',()=>{try{resolve(JSON.parse(body));}catch(error){reject(error);}});
      });
      r.on('timeout',()=>r.destroy(Error('Timed out')));r.on('error',reject);r.end(JSON.stringify(msg));
    });
  }
  for(const {node} of apps)for(const peer of Object.keys(node.peers))await node.sync(peer);
  console.log('Local Food pilot ready. Both desks use local storage. Press Ctrl+C to stop.');
  if(process.argv.includes('--check'))stop();
}catch(error){stop();console.error(error.message);process.exitCode=1;}
