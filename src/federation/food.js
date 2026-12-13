import { z } from 'zod';
import food from '../../profiles/food.json' with {type:'json'};
import { zone } from './protocol.js';

const uuid = z.string().uuid();
const isFood = item => food.resources.some(r=>r.category===item.category && r.unit===item.unit);
export const foodCommands = [
  z.object({action:z.literal('food-target'),zone,category:z.enum(food.resources.map(r=>r.category)),
    minimum:z.number().int().min(0).max(100000)}).strict(),
  z.object({action:z.literal('food-assign'),id:uuid,slotId:uuid,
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
    if (cmd.action==='food-release') {
      if (!current?.volunteer || current.slotId!==slotId) throw Error('Refresh the pickup schedule');
      node.store.delete('pickup_slots',id);
      node.audit('pickup_released',id);
      return {id};
    }
    const until=at+15*60000;
    if (intent?.status!=='committed' || !isFood(intent.terms) ||
        at<Math.max(node.clock(),intent.terms.availableFrom) || until>intent.terms.availableUntil)
      throw Error('Choose 15 minutes within the confirmed food window');
    if (current) {
      if (current.slotId===slotId && current.volunteer===volunteer && current.at===at) return current;
      throw Error('Pickup already claimed');
    }
    for (const other of node.store.all('pickup_slots')) {
      if (other.volunteer===volunteer && at<other.until && until>other.at &&
          node.store.get('intents',other.id)?.status==='committed') throw Error('Volunteer already scheduled');
    }
    const slot={id,slotId,volunteer,at,until};
    node.store.put('pickup_slots',slot);
    node.audit('pickup_scheduled',id);
    return slot;
  });
}

export function foodState(node,state) {
  const pickups=state.intents.filter(i=>i.status==='committed' && isFood(i.terms))
    .map(i=>node.store.get('pickup_slots',i.id)).filter(Boolean);
  return {pickups,targets:node.store.all('food_targets')};
}
