import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {fingerprint,resourceUnits,category,unit,zone,validResource} from './protocol.js';
const time=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const matchSchema=z.object({category,unit:unit.optional(),quantity:z.number().int().positive().max(100000),zone,from:time,until:time}).strict()
 .refine(v=>v.until>v.from&&validResource(v.category,v.unit??resourceUnits[v.category])&&(!v.category.includes(':')||Boolean(v.unit)),'Invalid window or resource unit');
export const runSchema=z.object({key:z.string().min(1).max(120),reservations:z.array(z.string().uuid()).min(2).max(20),pickupAt:time,deliverBy:time}).strict().refine(v=>v.deliverBy>v.pickupAt&&new Set(v.reservations).size===v.reservations.length,'Invalid run window or duplicate reservation');
export function matchOffers(node,raw){
 const q=matchSchema.parse(raw);if(q.until<=node.clock())throw new Error('Request window expired');
 const measure=q.unit??resourceUnits[q.category];
 return node.state().availability.filter(s=>s.trusted&&!s.stale).flatMap(s=>s.offers.filter(o=>o.category===q.category&&o.unit===measure&&o.zone===q.zone&&o.remaining>=q.quantity&&Math.max(o.availableFrom,q.from,node.clock())<Math.min(o.availableUntil,q.until)).map(o=>({owner:s.owner,offerId:o.id,revision:o.revision,remaining:o.remaining,quantity:q.quantity,from:Math.max(o.availableFrom,q.from,node.clock()),until:Math.min(o.availableUntil,q.until),snapshotExpiresAt:s.validUntil,reason:'Category, unit, quantity, zone and time window match; earliest deadline first. Owner approval still required.'}))).sort((a,b)=>a.until-b.until||a.owner.localeCompare(b.owner)||a.offerId.localeCompare(b.offerId));
}
function readRun(node,id){const r=node.store.get('delivery_runs',id);if(!r)throw new Error('Unknown delivery run');return r;}
function intents(node,terms){return terms.reservations.map(id=>{const i=node.store.get('intents',id);if(!i)throw new Error('Run requires locally requested reservations');return i;});}
export function proposeRun(node,raw){
 const input=runSchema.parse(raw),terms={...input,reservations:[...input.reservations].sort()};
 return node.store.transaction(()=>{
  const old=node.store.all('delivery_runs').find(r=>r.terms.key===terms.key);
  if(old){if(fingerprint(old.terms)!==fingerprint(terms))throw new Error('Run key reused with different terms');return old;}
  if(terms.pickupAt<=node.clock())throw new Error('Pickup must be in the future');
  const items=intents(node,terms),transport=items.filter(i=>i.terms.category==='transport');
  if(transport.length!==1||transport[0].terms.quantity!==1)throw new Error('Exactly one reserved transport trip required');
  if(items.some(i=>!['pantry_boxes','prepared_meals','produce','meal_batch'].includes(i.terms.category)&&i!==transport[0]))throw new Error('Only food and one transport trip can be grouped');
  if(new Set(items.map(i=>i.terms.zone)).size!==1)throw new Error('Run must stay within one service zone');
  if(items.some(i=>i.terms.availableFrom>terms.pickupAt||i.terms.availableUntil<terms.deliverBy))throw new Error('Run outside reservation windows');
  const r={id:randomUUID(),terms,status:'proposed',approved:false,createdAt:node.clock()};node.store.put('delivery_runs',r);node.audit('delivery_proposed',r.id);return r;
 });
}
// Operator action: approval attests to vehicle capacity and handling suitability,
// which the current offer schema cannot prove. Never expose approval via MCP.
export function approveRun(node,id){return node.store.transaction(()=>{
 const r=readRun(node,id);if(r.status!=='proposed')throw new Error('Run is not proposed');
 if(r.terms.pickupAt<=node.clock())throw new Error('Pickup window missed');
 if(intents(node,r.terms).some(i=>i.status!=='committed'||i.remote?.status!=='committed'))throw new Error('Every owner must commit its reservation first');
 const allocated=node.store.all('delivery_runs').filter(x=>x.id!==id&&['approved','picked_up','delivered','attention'].includes(x.status));
 if(allocated.some(x=>x.terms.reservations.some(key=>r.terms.reservations.includes(key))))throw new Error('Reservation already assigned to a delivery run');
 r.approved=true;r.status='approved';node.store.put('delivery_runs',r);node.audit('delivery_human_approved',id);return r;
});}
export async function pickupRun(node,id){
 let r=readRun(node,id);if(r.status==='picked_up'||r.status==='delivered')return r;
 if(r.status!=='approved')throw new Error('Approved delivery run required');
 if(node.clock()<r.terms.pickupAt)throw new Error('Pickup window not started');
 if(node.clock()>=r.terms.deliverBy)throw new Error('Delivery window missed');
 // Fresh signed status for EVERY participant. An offline owner prevents pickup.
 for(const key of r.terms.reservations){const result=await node.act(key,'status');if(result.status!=='committed')throw new Error('Owner commitment unavailable; keep run pending and reconcile');}
 return node.store.transaction(()=>{r=readRun(node,id);if(r.status==='picked_up')return r;if(r.status!=='approved'||node.clock()>=r.terms.deliverBy)throw new Error('Run changed or window missed');r.status='picked_up';r.pickedUpAt=node.clock();node.store.put('delivery_runs',r);node.audit('delivery_pickup_confirmed',id);return r;});
}
export async function deliverRun(node,id){
 let r=readRun(node,id);if(r.status==='delivered')return r;if(r.status!=='picked_up')throw new Error('Pickup confirmation required');
 for(const key of r.terms.reservations){const result=await node.act(key,'fulfill');if(result.status!=='fulfilled')throw new Error('Handoff confirmation incomplete; retry same run');}
 return node.store.transaction(()=>{r=readRun(node,id);if(r.status!=='picked_up'&&r.status!=='delivered')throw new Error('Run requires staff reconciliation');r.status='delivered';r.deliveredAt=node.clock();r.late=r.deliveredAt>r.terms.deliverBy;node.store.put('delivery_runs',r);node.audit('delivery_handoff_confirmed',id);return r;});
}
export function cancelRun(node,id){return node.store.transaction(()=>{const r=readRun(node,id);if(r.status==='delivered')throw new Error('Delivered run cannot be canceled');if(r.status==='canceled'||r.status==='attention')return r;r.status=r.status==='picked_up'?'attention':'canceled';node.store.put('delivery_runs',r);node.audit('delivery_canceled_inventory_unchanged',id);return r;});}
