import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {nodeId,zone,recordId,canonical,TTL} from './protocol.js';
import {inspectPeerCard,inspectIntroductions} from './peer-card.js';
import {allocation,overlap} from '../../public/federation/harvest.js';
import food from '../../profiles/food.json' with {type:'json'};

const uuid=z.string().uuid(),time=z.number().int().positive().max(8640000000000000);
const count=z.number().int().positive().max(100000);
const location=z.object({lat:z.number().min(-90).max(90),lon:z.number().min(-180).max(180),zone}).strict();
const event={zone,start:time,end:time,people:count,parcels:count,kind:z.enum(['orchard','farm','garden'])};
const harvest=z.object({...event,id:uuid}).strict();
const row=z.object({peer:nodeId,need:uuid,quantity:count,until:time}).strict();
const cmd=(action,fields)=>z.object({action:z.literal(action),...fields}).strict();
export const communityCommands=[
  cmd('community-directory',{cards:z.string().max(100000)}),
  cmd('community-location',{point:location.nullable()}),
  cmd('community-introduce',{peer:nodeId,card:z.string().max(8192)}),
  cmd('community-read',{peer:nodeId}),
  cmd('community-event',event),cmd('community-cancel',{id:uuid}),
  cmd('community-divide',{id:uuid,revision:count,rows:z.array(row).min(2).max(100)}),
  cmd('community-save',{peer:nodeId,offerId:recordId,revision:count,quantity:count}),
  cmd('community-discard',{id:uuid}),cmd('community-review',{id:uuid})
];
const areas=n=>n.store.get('meta','desk-profile')?.areas??[];
const local=(n,zone)=>areas(n).some(a=>overlap(a,zone));
function validCard(raw,now){
  const card=JSON.parse(raw);
  const info=inspectPeerCard(card,now);
  if(!info.url.startsWith('https://'))throw Error('HTTPS invitations only');
  return card;
}
export function communityPeer(n,e){
  if(e.operation==='introduction'){
    const {raw}=z.object({raw:z.string().max(8192)}).strict().parse(e.payload);
    const card=validCard(raw,n.clock());
    if(card.id!==e.issuer||card.publicKey!==n.keys[e.issuer])throw Error('Only self referrals are accepted');
    n.store.put('referrals',card);
    return {accepted:true};
  }
  z.object({}).strict().parse(e.payload);
  const point=n.store.get('meta','community-location')?.point;
  return {point:point&&local(n,point.zone)?point:null,
    cards:n.store.all('referrals').filter(c=>c.expiresAt>n.clock()&&c.id!==e.issuer&&Object.hasOwn(n.peers,c.id)).slice(-12),
    events:n.store.all('harvest').filter(r=>r.end>n.clock()&&local(n,r.zone)).slice(-30)};
}
export function usableFeeds(n){
  return n.store.all('food_feeds').filter(f=>Object.hasOwn(n.peers,f.id)&&f.until>n.clock())
    .map(f=>({...f,needs:f.needs.filter(r=>local(n,r.zone)&&!n.store.get('allocated_need',f.id+':'+r.id))}));
}
function divide(n,c){
  const lot=n.store.get('offers',c.id);
  if(!lot||lot.revision!==c.revision||lot.source.provider!=='local-operator'||lot.visibility!=='private'||
    !food.resources.some(r=>r.category===lot.category&&r.unit===lot.unit)||n.used(c.id)||
    n.store.get('division',c.id)||n.clock()-lot.observedAt>7*86400000)throw Error('Refresh private food lot');
  const feeds=usableFeeds(n);
  const rows=allocation({...lot,remaining:lot.quantity},feeds,n.clock());
  if(canonical(c.rows)!==canonical(rows))throw Error('Refresh pantry requests before dividing');
  const remaining=lot.quantity-rows.reduce((sum,r)=>sum+r.quantity,0);
  const {category,unit,zone,availableFrom,availableUntil}=lot;
  const base={category,unit,zone,availableFrom,availableUntil};
  const parts=[];
  for(const r of rows){
    if(n.store.get('allocated_need',r.peer+':'+r.need))throw Error('Need already assigned');
    const id=randomUUID();
    n.publishOffer({...base,id,quantity:r.quantity,availableUntil:r.until,visibility:'network',audience:{peers:[r.peer],groups:[]}},0);
    n.store.put('allocated_need',{id:r.peer+':'+r.need,offerId:id});
    parts.push({...r,id});
  }
  const remainderId=remaining?randomUUID():null;
  if(remaining)n.publishOffer({...base,id:remainderId,quantity:remaining,visibility:'private'},0);
  n.store.put('offers',{...lot,status:'divided',revision:c.revision+1});
  n.store.put('division',{id:c.id,original:lot.quantity,remainderId,parts});
  n.audit('food_lot_divided',c.id);
  return {parts,remaining};
}
export async function communityAction(n,c){
  const now=n.clock();
  if(c.action==='community-directory'){
    const cards=JSON.parse(c.cards);
    inspectIntroductions(cards,now);
    return {cards:cards.filter(card=>card.id!==n.id&&!Object.hasOwn(n.peers,card.id))};
  }
  if(c.action==='community-introduce'){
    const card=validCard(c.card,now);
    if(card.id!==n.id||card.publicKey!==n.publicKey)throw Error('Use your own signed invitation');
    await n.exchange(c.peer,'introduction',{raw:c.card});
    n.audit('referral_shared',c.peer);return {sent:true};
  }
  if(c.action==='community-read'){
    const key=n.keys[c.peer];
    const {result,proof}=await n.exchange(c.peer,'community',{});
    const data=z.object({point:location.nullable(),cards:z.array(z.unknown()).max(12),events:z.array(harvest).max(30)}).strict().parse(result);
    if(!key||key!==n.keys[c.peer])throw Error('Partner changed');
    if(data.cards.length)inspectIntroductions(data.cards,n.clock());
    n.store.put('community',{id:c.peer,...data,until:Math.min(now+TTL,proof.expiresAt)});
    return {saved:true};
  }
  if(c.action==='community-review'){
    const item=n.store.get('offline',c.id);
    if(!item)throw Error('Draft missing');
    const snapshot=await n.sync(item.peer);
    if(!n.store.get('offline',c.id))throw Error('Draft discarded');
    const offer=snapshot.offers.find(o=>o.id===item.offerId);
    if(!offer||offer.revision!==item.revision||offer.remaining<item.quantity||
       offer.category!==item.category||offer.unit!==item.unit||offer.zone!==item.zone){
      n.store.put('offline',{...item,conflict:true});return {conflict:true};
    }
    const draft=n.prepare(item.peer,item.offerId,item.quantity,item.id);
    n.store.delete('offline',item.id);return draft;
  }
  return n.store.transaction(()=>{
    if(c.action==='community-divide')return divide(n,c);
    if(c.action==='community-location'){
      if(c.point&&!local(n,c.point.zone))throw Error('Choose a served area');
      n.store.put('meta',{id:'community-location',point:c.point});
    }else if(c.action==='community-event'){
      if(!local(n,c.zone)||c.start<=now||c.end<=c.start||c.end-c.start>86400000||n.store.all('harvest').filter(e=>e.end>now).length>=30)
        throw Error('Choose a served area and a future harvest within one day');
      const {action,...data}=c;
      n.store.put('harvest',{...data,id:randomUUID()});
    }else if(c.action==='community-cancel')n.store.delete('harvest',c.id);
    else if(c.action==='community-discard')n.store.delete('offline',c.id);
    else if(c.action==='community-save'){
      const offer=n.store.get('cache',c.peer)?.snapshot.offers.find(o=>o.id===c.offerId);
      if(!Object.hasOwn(n.peers,c.peer)||!offer||offer.revision!==c.revision||offer.remaining<c.quantity||
         offer.availableUntil<=now||!food.resources.some(r=>r.category===offer.category&&r.unit===offer.unit))throw Error('Check cached lot');
      const {category,zone,unit}=offer;
      const {action,...data}=c;
      if(n.store.all('offline').some(r=>r.peer===c.peer&&r.offerId===c.offerId))throw Error('Already saved');
      n.store.put('offline',{...data,category,zone,unit,id:randomUUID()});
    }else throw Error('Invalid action');
    n.audit(c.action,n.id);return {saved:true};
  });
}
export function communityState(n){
  return {point:n.store.get('meta','community-location')?.point,offline:n.store.all('offline'),
    divisions:n.store.all('division'),events:n.store.all('harvest').filter(e=>e.end>n.clock()),
    peers:n.store.all('community').filter(p=>p.until>n.clock()&&Object.hasOwn(n.peers,p.id))
      .map(p=>({...p,events:p.events.filter(e=>local(n,e.zone)&&e.end>n.clock()),
        cards:p.cards.filter(c=>c.expiresAt>n.clock()&&c.id!==n.id&&!Object.hasOwn(n.peers,c.id))}))};
}
