import { foodReports } from './intake.js';
import { z } from 'zod';
import food from '../../profiles/food.json' with {type:'json'};
import { zone } from './protocol.js';

const uuid = z.string().uuid();
const isFood = item => food.resources.some(r=>r.category===item.category && r.unit===item.unit);
export const foodCommands = [
  z.object({action:z.literal('food-step'),id:uuid,slotId:uuid,stage:z.enum(['accepted','collected','delivered']),
    received:z.number().int().min(1).optional(),minutes:z.number().int().min(1).max(1440).optional(),
    diverted:z.boolean().optional(),shortage:z.number().int().min(0).optional()}).strict(),
  z.object({action:z.literal('food-target'),zone,category:z.enum(food.resources.map(r=>r.category)),
    minimum:z.number().int().min(0).max(100000)}).strict(),
  z.object({action:z.literal('food-assign'),id:uuid,slotId:uuid,replaces:uuid.optional(),
    volunteer:z.string().regex(/^V-[0-9]{3,6}$/),at:z.number().int().positive()}).strict(),
  z.object({action:z.literal('food-release'),id:uuid,slotId:uuid}).strict()
];

export function foodAction(node,raw) {
  const cmd = z.discriminatedUnion('action',foodCommands).parse(raw);
  return node.store.transaction(()=>{
    if (cmd.action==='food-target') {
      const {zone,category,minimum}=cmd;
      const id=category+':'+zone;
      if (minimum) node.store.put('food_targets',{id,zone,category,minimum});
      else node.store.delete('food_targets',id);
      node.audit('food_target_changed',id);
      return {id,minimum};
    }
    const {id,slotId,volunteer,at}=cmd;
    const intent=node.store.get('intents',id);
    const current=node.store.get('pickup_slots',id);
    if(cmd.action==='food-step'){
      if(!current?.volunteer || current.slotId!==slotId || intent?.status!=='committed')
        throw Error('Refresh the active assignment');
      const next={assigned:'accepted',accepted:'collected',collected:'delivered'};
      if(next[current.stage??'assigned']!==cmd.stage) throw Error('Check the current pickup stage');
      if(cmd.stage==='collected' && (node.clock()<current.at || node.clock()>=current.until))
        throw Error('Collection must be inside the pickup slot');
      if(cmd.stage==='delivered'){
        if(!cmd.minutes || !cmd.received || cmd.received>intent.terms.quantity || cmd.shortage>cmd.received)
          throw Error('Enter the actual quantity and minutes');
        Object.assign(current,{deliveredAt:node.clock(),minutes:cmd.minutes,received:cmd.received,diverted:cmd.diverted===true,shortage:cmd.shortage??0});
      }
      current.stage=cmd.stage;
      node.store.put('pickup_slots',current);
      node.audit('pickup_'+cmd.stage,id);
      return current;
    }
    if (cmd.action==='food-release') {
      if(['collected','delivered'].includes(current?.stage)) throw Error('Pickup already collected');
      if (!current?.volunteer || current.slotId!==slotId) throw Error('Refresh the pickup schedule');
      node.store.delete('pickup_slots',id);
      node.audit('pickup_released',id);
      return {id};
    }
    const until=at+15*60000;
    if (intent?.status!=='committed' || !isFood(intent.terms) ||
        at<Math.max(node.clock(),intent.terms.availableFrom) || until>intent.terms.availableUntil)
      throw Error('Choose 15 minutes within the confirmed food window');
    if(cmd.replaces){
      if(!current?.volunteer||cmd.replaces!==current.slotId||cmd.replaces===slotId||
          ['collected','delivered'].includes(current.stage)) throw Error('Refresh the active assignment');
    } else if (current) {
      if (current.slotId===slotId && current.volunteer===volunteer && current.at===at) return current;
      throw Error('Pickup already claimed');
    }
    for (const other of node.store.all('pickup_slots')) {
      if (other.id!==id && other.volunteer===volunteer && at<other.until && until>other.at &&
          node.store.get('intents',other.id)?.status==='committed') throw Error('Volunteer already scheduled');
    }
    const slot={id,slotId,volunteer,at,until,stage:'assigned'};
    node.store.put('pickup_slots',slot);
    node.audit(cmd.replaces?'pickup_reassigned':'pickup_scheduled',id);
    return slot;
  });
}

export function foodState(node,state) {
  const pickups=state.intents.filter(i=>i.status==='committed' && isFood(i.terms))
    .map(i=>node.store.get('pickup_slots',i.id)).filter(Boolean);
  return {pickups,...foodReports(node),donations:node.store.all('donations'),targets:node.store.all('food_targets')};
}
