import {usableFeeds} from './community.js';
import {overlap} from '../../public/federation/harvest.js';
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {nodeId,zone,TTL,fingerprint} from './protocol.js';
import {intake} from './intake.js';
import food from '../../profiles/food.json' with {type:'json'};

const id=z.string().uuid(),qty=z.number().int().min(1).max(100000);
const time=z.number().int().positive().max(8640000000000000);
const category=z.enum(food.resources.map(r=>r.category));
const lot={category,zone,quantity:qty};
const submission=z.object({...lot,id,expires:time,storage:z.enum(['ambient','chilled','frozen'])}).strict();
const need=z.object({...lot,id,capacity:qty,deadline:time}).strict();
const areas=z.array(zone).max(20);
const feed=z.object({areas,needs:z.array(need).max(100)}).strict();
const receipt=z.object({id,received:z.number().int().min(0).max(100000),collected:qty.nullable(),
  version:z.number().int().nonnegative(),reason:z.enum(['count','damage','missing'])}).strict();
const decision=z.enum(['pending','accepted','disputed']);
const command=(action,shape={})=>z.object({action:z.literal(action),...shape}).strict();
export const boardCommands=[
  command('board-public',{enabled:z.boolean()}),command('board-review',{id,accept:z.boolean()}),
  command('board-need',{...lot,capacity:qty,deadline:time,peer:nodeId}),command('board-close',{id}),
  command('board-fetch',{peer:nodeId}),command('board-send',{id,reason:receipt.shape.reason}),
  command('board-decide',{id,version:receipt.shape.version,decision:z.enum(['accepted','disputed'])}),
  command('board-export'),command('board-delete',{id})
];
const profile=n=>n.store.get('meta','desk-profile')?.areas??[];
export const accepting=n=>n.store.get('meta','guest-food')?.enabled===true;
const day=86400000;
export function cleanBoard(n){
  const now=n.clock();
  for(const [bucket,expired] of [
    ['community',r=>r.until<=now],['referrals',r=>r.expiresAt<=now],['harvest',r=>r.end+7*day<=now],
    ['guest_food',r=>r.expires<=now||r.at+7*day<=now],
    ['food_needs',r=>r.deadline<=now],['food_feeds',r=>r.until<=now],
    ['food_shifts',r=>r.purgeAt<=now],['food_feedback',r=>r.purgeAt<=now]
  ])for(const r of n.store.all(bucket))if(expired(r))n.store.delete(bucket,r.id);
}
export function submitGuest(n,raw){
  const row=submission.parse(raw),now=n.clock();
  if(!accepting(n)||!profile(n).includes(row.zone)||row.expires<=now||row.expires>now+30*day)throw Error('Unavailable');
  return n.store.transaction(()=>{
    const rate=n.store.get('meta','guest-rate');
    const count=rate?.window===Math.floor(now/60000)?rate.count:0;
    if(count>=20)throw Error('Busy');
    n.store.put('meta',{id:'guest-rate',window:Math.floor(now/60000),count:count+1});
    if(n.store.get('guest_food',row.id)||n.store.get('donations','guest-'+row.id))return;
    if(n.store.count('guest_food')>=100)throw Error('Busy');
    n.store.put('guest_food',{...row,at:now});
  });
}

// Called only after envelope signature and audience verification.
export function boardPeer(n,e){
  if(e.operation==='food-board'){
    const request=z.object({areas}).strict().parse(e.payload);
    const common=profile(n).filter(a=>request.areas.some(b=>overlap(a,b)));
    return {areas:common,needs:n.store.all('food_needs').filter(r=>r.peer===e.issuer&&common.includes(r.zone)&&r.deadline>n.clock())
      .map(({peer,...row})=>row)};
  }
  const row=receipt.parse(e.payload);
  const r=n.reservation(e.issuer,row.id);
  if(r.status!=='fulfilled'||!food.resources.some(x=>x.category===r.terms.category&&x.unit===r.terms.unit)||
      (row.collected??0)>r.terms.quantity||row.received>(row.collected??r.terms.quantity))throw Error('Check receipt');
  const old=n.store.get('food_incoming',row.id);
  if(old&&old.row.version>=row.version){
    if(fingerprint(old.row)!==fingerprint(row))throw Error('Receipt conflict');
    return {row,decision:old.decision};
  }
  n.store.put('food_incoming',{id:row.id,peer:e.issuer,row,decision:'pending',proof:e});
  n.audit('food_receipt_received',row.id);
  return {row,decision:'pending'};
}
export async function boardAction(n,c){
  const now=n.clock();
  if(c.action==='board-fetch'){
    const requested=profile(n);
    const {result,proof}=await n.exchange(c.peer,'food-board',{areas:requested});
    const data=feed.parse(result);
    if(!Object.hasOwn(n.peers,c.peer)||data.areas.some(a=>!requested.some(b=>overlap(a,b)))||
       data.needs.some(r=>!data.areas.includes(r.zone)))throw Error('Area mismatch');
    n.store.put('food_feeds',{...data,id:c.peer,until:Math.min(now+TTL,proof.expiresAt)});
    return {count:data.needs.length};
  }
  if(c.action==='board-send'){
    const s=n.store.get('pickup_slots',c.id),i=n.store.get('intents',c.id);
    if(s?.stage!=='delivered'||i?.status!=='fulfilled')throw Error('Verify delivery first');
    const row={id:c.id,version:s.version??0,received:s.received,collected:s.collected??null,reason:c.reason};
    const peer=i.terms.supplier;
    const {result,proof}=await n.exchange(peer,'food-receipt',row);
    if(fingerprint(result.row)!==fingerprint(row))throw Error('Receipt mismatch');
    const old=n.store.get('food_outgoing',c.id);
    if(old&&(old.row.version>row.version||(old.row.version===row.version&&old.decision!=='pending'&&old.decision!==result.decision)))
      throw Error('Refresh receipt');
    n.store.put('food_outgoing',{id:c.id,row,peer,proof,decision:decision.parse(result.decision)});
    n.audit('food_receipt_sent',c.id);
    return {id:c.id};
  }
  if(c.action==='board-review'){
    const r=n.store.get('guest_food',c.id);
    if(!r||r.expires<=now||r.at+7*day<=now)throw Error('Refresh submissions');
    if(c.accept){
      const {id,at,...data}=r;
      intake(n,{action:'food-intake',rows:[{...data,reference:'guest-'+id,weekly:false}]});
    }
    n.store.delete('guest_food',c.id);
    n.audit(c.accept?'guest_received':'guest_rejected',c.id);
    return {id:c.id};
  }
  return n.store.transaction(()=>{
    if(c.action==='board-need'){
      const {action,...data}=c;
      if(!Object.hasOwn(n.peers,c.peer)||!profile(n).includes(c.zone)||c.deadline<=now||n.store.count('food_needs')>=100)
        throw Error('Choose a partner, a served area and a future deadline');
      const id=randomUUID();
      n.store.put('food_needs',{...data,id});n.audit('food_need_shared',id);return {id};
    }
    if(c.action==='board-public'){
      if(c.enabled&&!profile(n).length)throw Error('Set service areas first');
      n.store.put('meta',{id:'guest-food',enabled:c.enabled});
    }else if(c.action==='board-close')n.store.delete('food_needs',c.id);
    else if(c.action==='board-delete')n.store.delete('guest_food',c.id);
    else if(c.action==='board-export')return {pending:n.store.all('guest_food'),needs:n.store.all('food_needs')};
    else if(c.action==='board-decide'){
      const r=n.store.get('food_incoming',c.id);
      if(r?.row.version!==c.version||r.decision!=='pending')throw Error('Refresh receipt');
      n.store.put('food_incoming',{...r,decision:c.decision});
    }else throw Error('Invalid command');
    n.audit(c.action,c.id??n.id);return {saved:true};
  });
}
export function boardState(n,admin){
  const visible=b=>n.store.all(b).map(({proof,...row})=>row);
  return {enabled:accepting(n),pending:admin?n.store.all('guest_food'):[],
    needs:n.store.all('food_needs').filter(r=>r.deadline>n.clock()&&Object.hasOwn(n.peers,r.peer)),
    feeds:usableFeeds(n),
    incoming:visible('food_incoming'),outgoing:visible('food_outgoing')};
}
