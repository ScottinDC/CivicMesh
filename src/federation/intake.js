import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { zone } from './protocol.js';
import food from '../../profiles/food.json' with {type:'json'};

const donation = z.object({
  reference:z.string().regex(/^[A-Za-z0-9_-]{1,48}$/),
  category:z.enum(food.resources.map(r=>r.category)),
  quantity:z.number().int().positive().max(100000), zone,
  expires:z.number().int().positive().max(8640000000000000),
  storage:z.enum(['ambient','chilled','frozen']), weekly:z.boolean()
}).strict();

export const intakeCommands=[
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
    if(command.action==='food-skip'){
      const d=node.store.get('donations',command.reference);
      const first=d?.receivedAt??node.store.get('offers',d?.offerId??'')?.availableFrom;
      const week=7*86400000;
      if(!d?.weekly||(d.nextDue??first+week)!==command.due)throw Error('Refresh the weekly template');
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
      node.store.put('donations',{id:reference,offerId:id,storage,weekly,receivedAt:now});
      node.audit('donation_received',id);
    }
    return {count:command.rows.length};
  });
}

export function foodReports(node) {
  const empty=()=>({deliveries:0,minutes:0,received:{},diverted:{},shortageUnits:{}});
  const report=empty(), months={};
  for(const slot of node.store.all('pickup_slots')){
    if(slot.stage!=='delivered') continue;
    const {status,terms}=node.store.get('intents',slot.id)??{};
    if(status!=='fulfilled'||!terms||!food.resources.some(r=>r.category===terms.category && r.unit===terms.unit)) continue;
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
  return {report,months};
}

export function foodReport(node){return foodReports(node).report;}
