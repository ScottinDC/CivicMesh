import {workflows} from './workflow-catalog.js';
import {changeWorkflow,workflowState} from './workflow.js';
import {receiptEvidence} from '../federation/receipt-review.js';
import {memberFacts} from '../federation/projection.js';
import {grantPolicy} from './policy.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fingerprint, nodeId, recordId, reservationWindowSchema } from '../federation/protocol.js';
import { matchOffers } from '../federation/logistics.js';
import { recordReceipt, observation } from '../federation/ledger.js';
import { appOffer, appRequest, profileSchema } from './contract.js';

export const scopes = ['search','sync','draft','coordinate','status','report','preview','slot','activity','workflow'];
export function allows(grant,action){
  return grant.scopes.includes(action)||(action==='status'&&grant.scopes.includes('coordinate'));
}
const grantSchema = z.object({ profile: profileSchema, scopes: z.array(z.enum(scopes)).min(1).max(scopes.length),
  peers: z.array(nodeId).max(100), days: z.number().int().min(1).max(30).default(7) }).strict();

export function enabled(node,profile){
  return node.store.get('plugin_settings',profile)?.enabled!==false;
}
export function usable(node,grant){
  if(!grant||grant.expiresAt<=node.clock()||!enabled(node,grant.profile.id))return false;
  if(!grant.staffId)return true;
  const staff=node.store.get('staff',grant.staffId);
  return Boolean(staff?.active&&staff.expiresAt>node.clock()&&
    (staff.role!=='viewer'||grant.scopes.every(s=>['search','preview','activity'].includes(s))));
}

export function issueApp(node, raw, staffId) {
  const grant = grantSchema.parse(raw);
  const policy=grantPolicy(grant.profile);
  if(grant.scopes.includes('workflow')&&(!grant.scopes.includes('activity')||!policy.version))
    throw Error('Workflows require activity access and a reviewed plugin');
  if(!enabled(node,grant.profile.id))throw Error('Plugin access disabled');
  if (grant.peers.some(peer => !Object.hasOwn(node.peers,peer))) throw new Error('Unpinned peer');
  const id = randomUUID(), token = staffId ? undefined : 'cmapp.' + randomBytes(32).toString('base64url');
  const expiresAt = node.clock() + grant.days * 86400000;
  return node.store.transaction(() => {
    if(staffId&&node.store.all('apps').some(g=>g.staffId===staffId&&g.profile.id===grant.profile.id))
      throw Error('Already assigned. Renew or revoke the existing assignment first.');
    const access=staffId?{staffId}:{digest:fingerprint([node.id,token])};
    node.store.put('apps', { ...grant, policy, id, ...access, expiresAt });
    node.store.put('grant_profiles',{id,profile:grant.profile.id});
    node.audit('app_issued', id);
    return { id, token, expiresAt };
  });
}
export function revokeApp(node, id) {
  return node.store.transaction(() => {
    node.store.delete('apps', z.string().uuid().parse(id));
    node.audit('app_revoked', id);
    return { id };
  });
}
export function authenticateApp(node, header) {
  if (!/^Bearer cmapp\.[A-Za-z0-9_-]{43}$/.test(header)) return;
  const digest = fingerprint([node.id,header.slice(7)]);
  return node.store.all('apps').find(a => !a.staffId && a.digest === digest && usable(node,a));
}
export const draftSchema = z.object({ peer: nodeId, offerId: recordId, quantity: z.number().int().positive(),
  key: z.string().uuid(), window: reservationWindowSchema }).strict();

export async function appAction(node, grant, raw) {
  const { action, input } = z.object({action:z.enum([...scopes,'check']),input:z.unknown()}).strict().parse(raw);
  const current=node.store.get('apps',grant.id);
  if(!usable(node,current)||current.digest!==grant.digest||
      current.staffId&&node.actorContext.getStore()?.staffId!==current.staffId)throw Error('Grant unavailable');
  grant=current;
  const { profile, peers, scopes: allowed } = grant;
  if (action === 'check') return {
    workflows:Object.fromEntries(profile.resources.filter(r=>Object.hasOwn(workflows,r.category))
      .map(r=>[r.category,workflows[r.category]])),
    node: node.id, peers, resources: profile.resources, profile: profile.id, version: profile.version, outcomes:grant.policy?.outcomes, policyVersion:grant.policy?.version??0, scopes: allowed, expiresAt: grant.expiresAt };
  if (!allows(grant,action)) throw new Error('Scope denied');
  if (action === 'workflow') return changeWorkflow(node,grant,input);
  if (action === 'activity') {
    const owned = new Set(node.store.all('app_requests').filter(r => r.app === grant.id).map(r => r.id));
    const reports = new Map();
    for (const {receipt} of node.store.all('receipts')) {
      if (receipt.issuer !== node.id || !owned.has(receipt.reservationId))continue;
      if(!reports.has(receipt.reservationId))reports.set(receipt.reservationId,[]);
      reports.get(receipt.reservationId).push(receipt);
    }
    const now=node.clock();
    return node.store.all('intents').reverse().filter(i=>owned.has(i.id)).map(i=>{
      const {id,terms}=i;
      const receipts=reports.get(id)??[];
      const facts=memberFacts(i,receipts,node.keys,now);
      const last=facts.history.findLast(r=>r.current);
      const review=receipts.length?node.store.get('receipt_reviews',id):null;
      return {
        ...(allowed.includes('workflow')?{workflow:workflowState(node,facts,now)}:{}),
        id,status:facts.status,approved:Boolean(i.approved),peer:terms.supplier,category:terms.category,
        quantity:terms.quantity,unit:terms.unit,zone:terms.zone,from:terms.availableFrom,until:terms.availableUntil,
        deadline:facts.deadline,elapsed:facts.elapsed,ownerStatus:facts.ownerStatus,verifiedAt:facts.verifiedAt,
        holdUntil:i.remote?.holdUntil,requestUntil:terms.requestUntil,pendingAction:i.pendingAction,
        review:review&&review.evidence===receiptEvidence(receipts)?review.decision:undefined,
        history:facts.history,disputed:facts.disputed,claimed:Boolean(node.store.get('pickup_slots',id)),
        report:last&&!facts.disputed?{outcome:last.outcome,quantity:last.quantity,eventId:last.eventId}:null
      };
    });
  }
  if (action === 'preview') {
    // Return a review artifact only. The host never receives a publication permission.
    const offer = appOffer(profile, input).offer;
    if (offer.availableUntil <= node.clock()) throw new Error('Expired allocation');
    if (offer.visibility === 'network' && (!offer.audience || offer.audience.groups.length ||
        offer.audience.peers.some(p => !peers.includes(p)))) throw new Error('Explicit permitted peers required');
    return { offer, fingerprint: fingerprint(offer) };
  }
  if (action === 'sync') {
    if (!peers.includes(nodeId.parse(input))) throw new Error('Peer denied');
    const snapshot = await node.sync(input);
    return { owner: snapshot.owner, validUntil: snapshot.validUntil };
  }
  if (action === 'search') return matchOffers(node, appRequest(profile,input).request).filter(m => peers.includes(m.owner));
  const summary = ({id,status,terms}) => ({id,status,category:terms.category,unit:terms.unit,quantity:terms.quantity});
  if (action === 'draft') {
    const d = draftSchema.parse(input);
    const offer = node.store.get('cache',d.peer)?.snapshot.offers.find(o => o.id === d.offerId);
    if (!peers.includes(d.peer) || !offer || !profile.resources.some(r => r.category === offer.category && r.unit === offer.unit))
      throw new Error('Offer denied');
    const result = node.prepare(d.peer,d.offerId,d.quantity,grant.id + ':' + d.key,d.window);
    return {...summary(result),...(result.existing?{existing:true}:{})};
  }
  if (action === 'slot') {
    const slot = z.object({ reservationId:z.string().uuid(), slotId:z.string().uuid() }).strict().parse(input);
    const intent = node.store.get('intents',slot.reservationId);
    if (profile.id !== 'food' || node.store.get('app_requests',slot.reservationId)?.app !== grant.id ||
        intent?.status !== 'committed' || intent.terms.availableUntil <= node.clock()) throw new Error('Committed pickup required');
    return node.store.transaction(() => {
      const existing = node.store.get('pickup_slots',intent.id);
      if (existing && existing.slotId !== slot.slotId) throw new Error('Already assigned');
      if (!existing) {
        node.store.put('pickup_slots',{id:intent.id,slotId:slot.slotId});
        node.audit('pickup_assigned',intent.id);
      }
      return slot;
    });
  }
  const id = action === 'report' ? observation.parse(input).reservationId : z.string().uuid().parse(input);
  if (node.store.get('app_requests',id)?.app !== grant.id) throw new Error('Request denied');
  const intent=node.store.get('intents',id);
  if(!intent||!peers.includes(intent.terms.supplier))throw Error('Request denied');
  if(action==='report')return recordReceipt(node,input);
  if(intent.status==='draft'&&!intent.pendingAction){
    if(action==='status')throw Error('Local approval and a sent request are required');
    if(intent.terms.requestUntil<=node.clock())throw Error('Request deadline elapsed');
  }
  // Unknown initial reserve is the only uncertain operation that can be
  // retried without a known owner record. Status never triggers a reserve.
  const now=node.clock();
  if(action==='status'||intent.remote&&(intent.pendingAction||intent.status==='uncertain')||
     intent.status==='held'&&intent.remote?.holdUntil<=now||intent.terms.requestUntil<=now)
    return summary(await node.act(id,'status'));
  return summary(await node.act(id));
}
