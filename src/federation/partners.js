import {checkAttestation} from '../../scripts/organization-credential.js';
import {inspectPeerCard} from './peer-card.js';
import {fingerprint} from './protocol.js';

function attach(node,partner){
  const {id,name,publicKey,url}=partner;
  if(id===node.id||id in node.peers||Object.values(node.keys).includes(publicKey)||publicKey===node.publicKey)
    throw Error('Partner identity already configured');
  node.peers[id]={name,publicKey,url,explicitOnly:true};
  node.keys[id]=publicKey;
}

export function restorePartners(node){
  for(const card of node.store.all('accepted_partners')){
    // A card must be valid at acceptance. The resulting pin survives invitation expiry.
    const partner=inspectPeerCard(card,card.issuedAt);
    if(!Object.hasOwn(node.peers,partner.id)) attach(node,partner);
  }
}

export function partnerAction(node,command){
  if(command.action==='partner-remove'){
    const {id}=command;
    if(!node.peers[id]?.explicitOnly)throw Error('Only directory connections can be removed here');
    const active=['draft','proposed','held','uncertain','committed'];
    if(['intents','reservations'].some(bucket=>node.store.all(bucket).some(r=>active.includes(r.status)&&
      [r.terms?.supplier,r.terms?.requester].includes(id)))) throw Error('Resolve open handoffs before removing this partner');
    node.store.transaction(()=>{
      node.store.delete('accepted_partners',id);
      node.store.delete('cache',id);
      node.store.delete('sync_health',id);
      node.store.delete('food_feeds',id);
      node.store.delete('community',id);
      node.store.delete('referrals',id);
      for(const item of node.store.all('offline'))if(item.peer===id)node.store.delete('offline',item.id);
      for(const need of node.store.all('food_needs'))if(need.peer===id)node.store.delete('food_needs',need.id);
      node.audit('partner_removed',id);
    });
    delete node.peers[id];delete node.keys[id];
    return {id};
  }
  const card=JSON.parse(command.card);
  const peer=inspectPeerCard(card,node.clock());
  const url=new URL(peer.url);
  if(url.pathname!=='/peer'||url.search||url.hash)throw Error('Expected a peer endpoint');
  if(command.action==='partner-inspect'){
    if(command.credential){
      checkAttestation(card,JSON.parse(command.credential),node.steward,node.clock());
      return {...peer,attested:true};
    }
    return peer;
  }
  if(peer.keyFingerprint!==command.fingerprint)throw Error('Verify the partner fingerprint separately');
  const old=node.store.get('partner_pins',peer.id);
  if(old&&old.digest!==peer.keyFingerprint)throw Error('Key change requires independent reconciliation');
  attach(node,peer);
  try{
    node.store.transaction(()=>{
      node.store.put('accepted_partners',card);
      node.store.put('partner_pins',{id:peer.id,digest:peer.keyFingerprint});
      node.audit('partner_accepted',fingerprint(card));
    });
  }catch(error){delete node.peers[peer.id];delete node.keys[peer.id];throw error;}
  return {id:peer.id};
}
