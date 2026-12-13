import {overlap} from './harvest.js';
import {download} from './pilot.js';
import {matches} from './daily.js';

const describe=r=>r.quantity+' '+({produce:'kg produce',prepared_meals:'prepared meals',pantry_boxes:'pantry boxes'})[r.category]+' · '+r.zone;
const minute=60000;
export function rescuePlans(s,now){
  const plans=[];
  for(const need of s.board.needs){
    if(need.deadline<=now||!s.profile?.areas.includes(need.zone))continue;
    const snapshot=s.availability.find(a=>a.owner===need.peer&&a.trusted&&!a.stale&&a.validUntil>now);
    if(!snapshot)continue;
    for(const o of snapshot.offers){
      if(o.category!==need.category||!overlap(o.zone,need.zone)||!o.remaining)continue;
      if(s.intents.some(i=>i.terms.supplier===need.peer&&i.terms.offerId===o.id&&
          ['draft','proposed','held','committed','uncertain'].includes(i.status)))continue;
      const until=Math.min(need.deadline,o.availableUntil);
      for(const shift of s.food.shifts){
        const start=Math.ceil(Math.max(now+minute,o.availableFrom,shift.from)/minute)*minute;
        const quantity=Math.min(need.capacity,need.quantity,o.remaining,shift.capacity);
        if(!matches(s,{...o,quantity,availableUntil:until},start).includes(shift))continue;
        plans.push({peer:need.peer,offerId:o.id,quantity,unit:o.unit,zone:o.zone,volunteer:shift.volunteer,
          window:{from:start,until},deadline:Math.min(snapshot.validUntil,start)});
      }
    }
  }
  return plans.sort((a,b)=>a.window.until-b.window.until||b.quantity-a.quantity||a.window.from-b.window.from).slice(0,3);
}

export function renderBoard(root,s,{el,field,button,send,can,date,now,localTime,resources,gaps}){
  const b=s.board;
  function section(title,open=false){
    const box=el('details');box.open=open;box.append(el('summary',title));root.append(box);return box;
  }
  const metrics=section('Last 30 days · Food pilot');
  const r=s.food.rolling;
  metrics.append(el('p',r.verified+' of '+r.assigned+' scheduled pickups verified · '+
    (r.assigned?(100*r.verified/r.assigned).toFixed(1)+'%':'No pickups')+' · target 90%'),
    el('p',r.verified+' / 50 verified pickups · '+r.volunteers+' / 15 volunteer codes with deliveries'),
    el('p','Distributed · '+(Object.entries(r.received).map(([u,q])=>q+' '+u).join(' · ')||'No verified deliveries')),
    el('p',r.issues+' late windows or count differences · '+r.missed+' earlier missed windows · '+gaps.length+' shortages now'));
  if(can('board-review')){
    const inbox=section('Community donations · '+b.pending.length+' awaiting review',b.pending.length>0);
    inbox.append(button(b.enabled?'Close public form':'Enable public form',()=>send({action:'board-public',enabled:!b.enabled}),'board-public'));
    if(b.enabled){
      const link=el('a','Open donation form');
      link.href=(s.remote||location.origin)+'/donate';
      inbox.append(el('p','Share the link and service area code separately. Confirm receipt and handling before adding private stock.'),link);
    }
    for(const item of b.pending){
      const card=el('article');
      card.append(el('p',describe(item)+' · '+item.storage+' · expires '+date(item.expires)+' · '+item.id),
        button('Confirm received privately',()=>send({action:'board-review',id:item.id,accept:true}),'board-review'),
        button('Delete submission',()=>{if(confirm('Delete this pending offer?'))send({action:'board-delete',id:item.id});},'board-delete'));
      inbox.append(card);
    }
    inbox.append(button('Export pending offers and needs',async()=>{
      const data=await send({action:'board-export'});
      if(data)download('food-board.json',JSON.stringify(data,null,2),'application/json');
    },'board-export'));
  }
  const board=section('Pantry needs and overlapping service areas');
  board.append(el('p','Each check sends your service area codes to the selected partner. Parent areas include their named neighborhoods. Multiple organizations can serve each area.'));
  if(!s.profile||!s.peers.length)board.append(el('p','Save your service areas and connect a partner first.'));
  if(s.profile&&s.peers.length&&can('board-need')){
    const form=el('form'),partner=field(form,'Share with',s.peers.map(p=>[p,p]));
    const area=field(form,'Service area',s.profile.areas.map(a=>[a,a]));
    const category=field(form,'Food and unit',resources);
    const count=label=>field(form,label,'number',10,{min:1,max:100000});
    const quantity=count('Quantity needed'),capacity=count('Maximum per delivery');
    const deadline=field(form,'Receive by','datetime-local',localTime(now()+86400000));
    const submit=el('button','Share need with partner');submit.dataset.permission='board-need';form.append(submit);
    form.onsubmit=e=>{
      e.preventDefault();send({action:'board-need',category:category.value,zone:area.value,peer:partner.value,
        quantity:Number(quantity.value),capacity:Number(capacity.value),deadline:Date.parse(deadline.value)});
    };
    board.append(form);
  }
  for(const n of b.needs){
    board.append(el('p','Requested from '+n.peer+' · '+describe(n)+' by '+date(n.deadline)));
    if(can('board-close'))board.append(button('Withdraw need',()=>send({action:'board-close',id:n.id}),'board-close'));
  }
  for(const peer of s.peers){
    if(can('board-fetch'))board.append(button('Check shared areas and needs · '+peer,()=>send({action:'board-fetch',peer}),'board-fetch'));
    const feed=b.feeds.find(a=>a.id===peer);
    if(!feed)continue;
    board.append(el('p',peer+' · '+(feed.areas.join(', ')||'No shared areas')+' · refresh by '+date(feed.until)));
    for(const n of feed.needs)if(n.deadline>now())board.append(el('p',describe(n)+' · up to '+n.capacity+' per delivery · '+date(n.deadline)));
  }
  board.append(el('h3','Rescue suggestions'),el('p','Refresh partner inventory and add a volunteer shift. Each suggestion is an alternative. Verify timing and assign separately after approval.'));
  for(const p of rescuePlans(s,now())){
    board.append(el('p',p.peer+' · '+p.quantity+' '+p.unit+' · '+p.zone+' · '+p.volunteer+' · '+date(p.window.from)));
    if(can('prepare')){
      const key=crypto.randomUUID();
      const draft=button('Draft rescue request',()=>send({action:'prepare',key,peer:p.peer,offerId:p.offerId,quantity:p.quantity,window:p.window}),'prepare');
      draft.dataset.deadline=String(p.deadline);board.append(draft);
    }
  }
  const receipts=section('Partner delivery receipts',b.incoming.some(i=>i.decision==='pending'));
  receipts.append(el('p','Only the two partners exchange counts and reason codes. Discuss a dispute privately, correct the delivery and send its new revision.'));
  for(const i of b.incoming){
    receipts.append(el('p',i.peer+' · '+i.id+' · collected '+(i.row.collected??'unknown')+' · received '+i.row.received+' · '+i.row.reason+' · '+i.decision));
    if(i.decision==='pending'&&can('board-decide'))for(const decision of ['accepted','disputed'])
      receipts.append(button(decision==='accepted'?'Accept counts':'Dispute counts',()=>send({action:'board-decide',id:i.id,version:i.row.version,decision}),'board-decide'));
  }
  for(const d of s.deliveries.filter(d=>d.status==='fulfilled')){
    const sent=b.outgoing.find(i=>i.id===d.id&&i.row.version===d.version);
    receipts.append(el('p',d.supplier+' · '+d.id+' · '+d.received+' / '+d.quantity+' '+d.unit+' · '+(sent?.decision??'Unsent')));
    if(!can('board-send')||['accepted','disputed'].includes(sent?.decision))continue;
    const reason=sent?null:field(receipts,'Reason',[['count','Count'],['damage','Damage'],['missing','Missing']]);
    receipts.append(button(sent?'Check partner decision':'Send verified count',()=>send({action:'board-send',id:d.id,reason:sent?.row.reason??reason.value}),'board-send'));
  }
}
