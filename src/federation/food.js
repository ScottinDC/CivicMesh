import { foodReports } from './intake.js';
import { z } from 'zod';
import food from '../../profiles/food.json' with {type:'json'};
import { zone } from './protocol.js';

const uuid = z.string().uuid();
const isFood = item => food.resources.some(r=>r.category===item.category && r.unit===item.unit);
const code=z.string().regex(/^V-[0-9]{3,6}$/);
const hour=z.number().int().min(0).max(23);
const count=z.number().int().positive().max(100000);
export const foodCommands = [
  z.object({action:z.literal('food-shift'),volunteer:code,zone,from:z.number().int().positive(),
    until:z.number().int().positive(),unit:z.enum(['kg','meal','box']),capacity:count}).strict(),
  z.object({action:z.literal('food-feedback'),rating:z.number().int().min(1).max(5),
    role:z.enum(['donor','pantry','volunteer']),topic:z.enum(['setup','matching','pickup','receipt','none'])}).strict(),
  z.object({action:z.literal('food-preferences'),stock:z.boolean(),pickups:z.boolean(),
    interval:z.union([z.literal(0),z.literal(15),z.literal(60),z.literal(1440)]),start:hour,end:hour}).strict(),
  z.object({action:z.literal('food-step'),id:uuid,slotId:uuid,stage:z.enum(['accepted','collected','delivered']),
    collected:count.optional(),received:z.number().int().min(1).optional(),minutes:z.number().int().min(1).max(1440).optional(),
    diverted:z.boolean().optional(),shortage:z.number().int().min(0).optional()}).strict(),
  z.object({action:z.literal('food-target'),zone,category:z.enum(food.resources.map(r=>r.category)),
    minimum:z.number().int().min(0).max(100000)}).strict(),
  z.object({action:z.literal('food-assign'),id:uuid,slotId:uuid,replaces:uuid.optional(),
    volunteer:code,at:z.number().int().positive()}).strict(),
  z.object({action:z.literal('food-release'),id:uuid,slotId:uuid}).strict()
];

export function foodAction(node,raw) {
  const cmd = z.discriminatedUnion('action',foodCommands).parse(raw);
  return node.store.transaction(()=>{
    const {action,...values}=cmd;
    const now=node.clock();
    if(action==='food-shift'){
      if(cmd.until<=Math.max(now,cmd.from)||cmd.until-cmd.from<900000||cmd.until-cmd.from>86400000)
        throw Error('Choose a shift of 15 minutes to 24 hours');
      node.store.put('food_shifts',{...values,id:cmd.volunteer,purgeAt:cmd.until+86400000});
      node.audit('food_shift_saved',cmd.volunteer);
      return {id:cmd.volunteer};
    }
    if(action==='food-feedback'){
      const id=crypto.randomUUID();
      node.store.put('food_feedback',{...values,id,at:now,purgeAt:now+30*86400000});
      node.audit('food_feedback_recorded',id);
      return {id};
    }
    if(action==='food-preferences'){
      node.store.put('meta',{...values,id:'food-preferences'});
      node.audit('food_preferences_changed',node.id);
      return {saved:true};
    }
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
      if(cmd.stage==='accepted')current.acceptedAt=now;
      if(cmd.stage==='collected'){
        if(cmd.collected>intent.terms.quantity)throw Error('Check collected quantity');
        current.collected=cmd.collected??intent.terms.quantity;
        current.collectedAt=now;
      }
      if(cmd.stage==='delivered'){
        if(!cmd.minutes || !cmd.received || cmd.received>(current.collected??intent.terms.quantity) || cmd.shortage>cmd.received)
          throw Error('Enter the actual quantity and minutes');
        Object.assign(current,{deliveredAt:node.clock(),minutes:cmd.minutes,received:cmd.received,diverted:cmd.diverted===true,shortage:cmd.shortage??0});
      }
      current.stage=cmd.stage;
      node.store.put('pickup_slots',current);
      node.audit('pickup_'+cmd.stage,id);
      return current;
    }
    function recordMiss(){
      if(current?.volunteer&&current.until<=now)
        node.store.put('food_missed',{id:current.slotId,until:current.until});
    }
    if (cmd.action==='food-release') {
      if(['collected','delivered'].includes(current?.stage)) throw Error('Pickup already collected');
      if (!current?.volunteer || current.slotId!==slotId) throw Error('Refresh the pickup schedule');
      recordMiss();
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
    if(cmd.replaces)recordMiss();
    const slot={id,slotId,volunteer,at,until,assignedAt:now,stage:'assigned'};
    node.store.put('pickup_slots',slot);
    node.audit(cmd.replaces?'pickup_reassigned':'pickup_scheduled',id);
    return slot;
  });
}

export function foodState(node,state) {
  const pickups=state.intents.filter(i=>i.status==='committed' && isFood(i.terms))
    .map(i=>node.store.get('pickup_slots',i.id)).filter(Boolean);
  const shifts=node.store.all('food_shifts').filter(s=>s.until>node.clock());
  const feedback={count:0,total:0,topics:{},roles:{}};
  for(const entry of node.store.all('food_feedback')){
    feedback.count++;feedback.total+=entry.rating;
    for(const [group,key] of [['topics',entry.topic],['roles',entry.role]])
      feedback[group][key]=(feedback[group][key]??0)+1;
  }
  return {previousMisses:node.store.count('food_missed'),shifts,feedback,preferences:node.store.get('meta','food-preferences'),pickups,...foodReports(node),donations:node.store.all('donations'),targets:node.store.all('food_targets')};
}
