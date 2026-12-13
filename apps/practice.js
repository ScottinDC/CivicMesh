// Only loaded by --demo. All approvals here are simulated on disposable nodes.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeOne, loadConfig } from '../src/federation/config.js';
import { FederationNode } from '../src/federation/node.js';
import { issueApp, authenticateApp, appAction } from '../src/app/api.js';

export function practice(domain) {
  const root = mkdtempSync(join(tmpdir(),'mesh-practice-'));
  const profile = JSON.parse(readFileSync(new URL('../profiles/'+domain+'.json',import.meta.url)));
  const peers = domain === 'food' ? ['bay-pantry','garden-coop','oak-kitchen'] : ['harbor-house','bridge-housing','east-bay-shelter'];
  const nodes = new Map();
  const close = () => {
    for (const node of nodes.values()) node.close();
    rmSync(root,{recursive:true,force:true});
  };
  try {
    const configs = ['practice',...peers].map((id,i)=>loadConfig(initializeOne(root,id,id,19000+i).config));
    for (const c of configs) {
      for (const other of configs) if (other !== c) c.peers[other.id] = {publicKey:other.publicKey};
      nodes.set(c.id,new FederationNode(c,{transport:async (id,msg)=>nodes.get(id).receive(msg)}));
    }
    const now = Date.now();
    peers.forEach((id,i)=>profile.resources.forEach(({category,unit},j)=>{
      nodes.get(id).publishOffer({id:'sample-'+i+'-'+j,category,unit,quantity:domain==='food'?40+i*10:2+i,
        availableFrom:now,availableUntil:now+(i+1)*86400000,zone:'Alameda',visibility:'network'});
    }));
    const node = nodes.get('practice');
    const {token} = issueApp(node,{profile,peers,scopes:['activity','sync','search','draft','coordinate','report','preview',...(domain==='food'?['slot']:[])]});
    const grant = authenticateApp(node,'Bearer '+token);
    return {close, async call(action,input={}) {
      const invoke = () => node.actorContext.run({type:'app',id:grant.id,name:domain,role:'app'},()=>appAction(node,grant,{action,input}));
      if (action !== 'coordinate' || node.store.get('app_requests',input)?.app !== grant.id) return invoke();
      const intent = node.store.get('intents',input);
      if (!intent.approved) node.approveIntent(input);
      const sent = await invoke();
      if (sent.status !== 'proposed') return sent;
      nodes.get(intent.terms.supplier).approveReservation(input);
      return invoke();
    }};
  } catch (error) { close(); throw error; }
}
