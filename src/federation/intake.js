import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { zone } from './protocol.js';
import food from '../../profiles/food.json' with {type:'json'};

const donation = z.object({
  reference:z.string().regex(/^[A-Za-z0-9_-]{1,48}$/),
  category:z.enum(food.resources.map(r=>r.category)),
  quantity:z.number().int().positive().max(100000), zone,
  expires:z.number().int().positive().max(8640000000000000),
  allergens:z.string().trim().max(120).optional(),restrictions:z.string().trim().max(120).optional(),
  storage:z.enum(['ambient','chilled','frozen']), weekly:z.boolean()
}).strict();

export const intakeCommands=[
  z.object({action:z.literal('food-schedule'),reference:donation.shape.reference,due:z.number().int().positive(),
    nextDue:z.number().int().positive().max(8640000000000000),paused:z.boolean(),version:z.number().int().nonnegative()}).strict(),
  z.object({action:z.literal('food-skip'),reference:donation.shape.reference,due:z.number().int().positive()}).strict(),
  z.object({action:z.literal('desk-profile'),areas:z.array(zone).min(1).max(20),
    hours:z.string().trim().min(1).max(100)}).strict(),
  z.object({action:z.literal('food-intake'),rows:z.array(donation).min(1).max(50)}).strict()
];

export function intake(node,raw){
  const command=z.discriminatedUnion('action',intakeCommands).parse(raw);
  return node.store.transaction(()=>{
    if(command.action==='desk-profile'){
      const profile={id:'desk-profile',areas:[...new Set(command.areas)],hours:command.hours};
      node.store.put('meta',profile);
      node.audit('desk_profile_saved',node.id);
      return profile;
    }
    const now=node.clock();
    if(['food-schedule','food-skip'].includes(command.action)){
      const d=node.store.get('donations',command.reference);
      const first=d?.receivedAt??node.store.get('offers',d?.offerId??'')?.availableFrom;
      const week=7*86400000;
      if(!d?.weekly||(d.nextDue??first+week)!==command.due)throw Error('Refresh the weekly template');
      if(command.action==='food-schedule'){
        if(command.version!==(d.version??0)||(!command.paused&&command.nextDue<=now))throw Error('Refresh or choose a future review');
        node.store.put('donations',{...d,nextDue:command.nextDue,paused:command.paused,version:command.version+1});
        node.audit('weekly_schedule_changed',d.offerId);
        return {nextDue:command.nextDue};
      }
      if(d.paused)throw Error('Review paused');
      const nextDue=command.due+week*Math.max(1,Math.floor((now-command.due)/week)+1);
      node.store.put('donations',{...d,nextDue});
      node.audit('weekly_review_skipped',d.offerId);
      return {nextDue};
    }
    for(const row of command.rows){
      if(row.expires<=now) throw Error('Donation has expired');
      if(node.store.get('donations',row.reference)) throw Error('Already recorded · '+row.reference);
      const {category,quantity,zone,expires,reference,storage,weekly}=row;
      const unit=food.resources.find(r=>r.category===category).unit;
      const id=randomUUID();
      node.publishOffer({id,category,quantity,unit,zone,availableFrom:now,availableUntil:expires,visibility:'private'},0);
      node.store.put('donations',{id:reference,offerId:id,storage,weekly,receivedAt:now,allergens:row.allergens,restrictions:row.restrictions,originalQuantity:quantity});
      node.audit('donation_received',id);
    }
    return {count:command.rows.length};
  });
}

export function foodReports(node) {
  const empty=()=>({deliveries:0,minutes:0,received:{},diverted:{},shortageUnits:{}});
  const volunteers=new Set(),since=node.clock()-30*86400000;
  const rolling={assigned:0,verified:0,volunteers:0,received:{},issues:0};
  const report=empty(), months={}, outcomes={completed:0,total:0};
  for(const slot of node.store.all('pickup_slots')){
    if(!slot.volunteer&&slot.stage!=='delivered') continue;
    const {status,terms}=node.store.get('intents',slot.id)??{};
    if(!terms||!food.resources.some(r=>r.category===terms.category && r.unit===terms.unit)) continue;
    if(slot.volunteer)outcomes.total++;
    if(slot.volunteer&&slot.at>=since&&slot.at<=node.clock()){
      rolling.assigned++;
      if(status==='fulfilled'&&slot.stage==='delivered'&&slot.received>0)rolling.verified++;
      if((slot.until<=node.clock()&&['assigned','accepted'].includes(slot.stage))||
        (slot.stage==='delivered'&&slot.received!==terms.quantity))rolling.issues++;
    }
    if(slot.stage!=='delivered'||status!=='fulfilled')continue;
    if(slot.volunteer&&slot.received>0)outcomes.completed++;
    if(slot.deliveredAt>=since&&slot.deliveredAt<=node.clock()&&slot.received>0){
      if(slot.volunteer)volunteers.add(slot.volunteer);
      rolling.received[terms.unit]=(rolling.received[terms.unit]??0)+slot.received;
    }
    const period=Number.isFinite(slot.deliveredAt)?new Date(slot.deliveredAt).toISOString().slice(0,7):'undated';
    months[period]??=empty();
    for(const totals of [report,months[period]]){
      if(slot.received>0) totals.deliveries++;
      totals.minutes+=slot.minutes;
      const add=(group,n)=>{group[terms.unit]=(group[terms.unit]??0)+n;};
      add(totals.received,slot.received);
      if(slot.diverted) add(totals.diverted,slot.received);
      if(slot.shortage) add(totals.shortageUnits,Math.min(slot.shortage,slot.received));
    }
  }
  rolling.volunteers=volunteers.size;
  rolling.missed=node.store.all('food_missed').filter(s=>s.until>=since).length;
  return {report,months,outcomes,rolling};
}

export function foodReport(node){return foodReports(node).report;}
