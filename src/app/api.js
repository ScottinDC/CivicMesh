import {observations} from '../federation/projection.js';
import {grantPolicy} from './policy.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fingerprint, nodeId, recordId, reservationWindowSchema } from '../federation/protocol.js';
import { matchOffers } from '../federation/logistics.js';
import { recordReceipt, observation } from '../federation/ledger.js';
import { appOffer, appRequest, profileSchema } from './contract.js';

const scopes = ['search','sync','draft','coordinate','report','preview','slot','activity'];
const grantSchema = z.object({ profile: profileSchema, scopes: z.array(z.enum(scopes)).min(1).max(scopes.length),
  peers: z.array(nodeId).max(100), days: z.number().int().min(1).max(30).default(7) }).strict();

export function issueApp(node, raw) {
  const grant = grantSchema.parse(raw);
  const policy=grantPolicy(grant.profile);
  if (grant.peers.some(peer => !Object.hasOwn(node.peers,peer))) throw new Error('Unpinned peer');
  const id = randomUUID(), token = 'cmapp.' + randomBytes(32).toString('base64url');
  const expiresAt = node.clock() + grant.days * 86400000;
  return node.store.transaction(() => {
    node.store.put('apps', { ...grant, policy, id, digest: fingerprint([node.id,token]), expiresAt });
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
  return node.store.all('apps').find(a => a.digest === digest && a.expiresAt > node.clock());
}
export const draftSchema = z.object({ peer: nodeId, offerId: recordId, quantity: z.number().int().positive(),
  key: z.string().uuid(), window: reservationWindowSchema }).strict();

export async function appAction(node, grant, raw) {
  const { action, input } = z.object({action:z.enum([...scopes,'check']),input:z.unknown()}).strict().parse(raw);
  const current=node.store.get('apps',grant.id);
  if(!current||current.expiresAt<=node.clock()||current.digest!==grant.digest)throw Error('Grant unavailable');
  grant=current;
  const { profile, peers, scopes: allowed } = grant;
  if (action === 'check') return { node: node.id, peers, resources: profile.resources, profile: profile.id, version: profile.version, outcomes:grant.policy?.outcomes, policyVersion:grant.policy?.version??0, scopes: allowed, expiresAt: grant.expiresAt };
  if (!allowed.includes(action)) throw new Error('Scope denied');
  if (action === 'activity') {
    const owned = new Set(node.store.all('app_requests').filter(r => r.app === grant.id).map(r => r.id));
    const reports = new Map();
    for (const {receipt} of node.store.all('receipts')) {
      if (receipt.issuer !== node.id || !owned.has(receipt.reservationId))continue;
      if(!reports.has(receipt.reservationId))reports.set(receipt.reservationId,[]);
      reports.get(receipt.reservationId).push(receipt);
    }
    const summary=id=>{
      const {active,disputed}=observations(reports.get(id)??[]);
      if(disputed)return {report:null,disputed:true};
      const last=active.find(r=>r.outcome==='received')??active.at(-1);
      return {report:last?{outcome:last.outcome,quantity:last.quantity,eventId:last.eventId}:null};
    }
    return node.store.all('intents').reverse().filter(i => owned.has(i.id)).map(({id,status,terms,approved}) => ({
      id,status,approved:Boolean(approved),peer:terms.supplier,category:terms.category,quantity:terms.quantity,
      unit:terms.unit,zone:terms.zone,from:terms.availableFrom,until:terms.availableUntil,
      claimed:Boolean(node.store.get('pickup_slots',id)),...summary(id)
    }));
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
    return summary(result);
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
  if (action === 'report') {
    return recordReceipt(node,input);
  }
  return summary(await node.act(id));
}
