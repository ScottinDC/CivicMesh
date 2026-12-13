import { z } from 'zod';
import { fingerprint } from './protocol.js';

export const reconcileCommand=z.object({action:z.literal('food-correct'),id:z.string().uuid(),
  version:z.number().int().nonnegative(),received:z.number().int().nonnegative(),
  shortage:z.number().int().nonnegative(),diverted:z.boolean(),
  reason:z.enum(['shortage','damage','measurement','correction'])}).strict();

export function reconcile(node,raw){
  const {id,version,received,shortage,diverted,reason}=reconcileCommand.parse(raw);
  return node.store.transaction(()=>{
    const slot=node.store.get('pickup_slots',id);
    const intent=node.store.get('intents',id);
    if(slot?.stage!=='delivered'||!['committed','fulfilled'].includes(intent?.status) ||
        (slot.version??0)!==version||received>(slot.collected??intent.terms.quantity)||shortage>received)
      throw Error('Refresh and check the reported quantity and shortage');
    const correction={id:id+':'+(version+1),before:slot.received,received,shortage,diverted,reason};
    node.store.put('food_corrections',correction);
    node.store.put('pickup_slots',{...slot,version:version+1,received,shortage,diverted});
    node.audit('food_delivery_corrected',fingerprint(correction));
    return {id};
  });
}

export function deliveries(node){
  const history=new Map();
  for(const change of node.store.all('food_corrections')){
    const [id,version]=change.id.split(':');
    if(!history.has(id))history.set(id,[]);
    history.get(id).push({version:Number(version),before:change.before,received:change.received,reason:change.reason});
  }
  return node.store.all('pickup_slots').filter(s=>s.stage==='delivered').map(s=>{
    const intent=node.store.get('intents',s.id);
    if(!intent?.terms||!['committed','fulfilled'].includes(intent.status))return null;
    const {unit,quantity,supplier}=intent.terms;
    return {id:s.id,version:s.version??0,received:s.received,shortage:s.shortage??0,diverted:s.diverted,
      collected:s.collected,acceptedAt:s.acceptedAt,assignedAt:s.assignedAt,history:history.get(s.id)??[],status:intent.status,quantity,unit,supplier};
  }).filter(Boolean).reverse();
}
