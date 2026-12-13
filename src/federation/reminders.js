import {weeklyTemplates} from '../../public/federation/pilot.js';
import {execFile} from 'node:child_process';
import {fingerprint} from './protocol.js';
import {stockStatus,shortages} from '../../public/federation/food.js';

export function reminders(state){
  const now=state.now, items=[];
  const food=state.catalog.find(p=>p.id==='food').resources;
  const eligible=o=>food.some(r=>r.category===o.category&&r.unit===o.unit);
  for(const {d,due} of weeklyTemplates(state))if(due<=now)items.push('Review weekly donation · '+d.id);
  for(const gap of shortages(state,now)) items.push('Shortage · '+gap.zone+' · '+gap.missing+' '+gap.unit);
  for(const s of state.availability){
    if(!s.trusted||s.stale||s.validUntil<=now) continue;
    for(const o of s.offers) if(eligible(o)&&o.remaining>0&&o.availableUntil>now)
      items.push('Partner surplus · '+s.owner+' · '+o.remaining+' '+o.unit+' · '+o.zone);
  }
  for(const o of state.ownOffers) if(eligible(o)&&stockStatus(o,state.connections,now)==='Expires within 24 hours')
    items.push('Expires within 24 hours · '+o.remaining+' '+o.unit+' · '+o.zone);
  for(const i of state.intents){
    if(i.status!=='committed'||!eligible(i.terms))continue;
    const slot=state.food.pickups.find(s=>s.id===i.id);
    const label=i.terms.supplier+' · '+i.terms.zone+' · '+i.terms.quantity+' '+i.terms.unit;
    if(slot?.stage==='delivered') items.push('Verify delivery · '+label);
    else if(i.terms.availableUntil<=now)items.push('Delivery overdue · '+label);
    else if(!slot)items.push('Unclaimed pickup · '+label);
    else if(slot.until<=now&&slot.stage!=='collected')items.push('Pickup overdue · '+label);
    else if(slot.at<=now+1800000&&slot.stage!=='collected')items.push('Pickup due · '+label);
  }
  return items.sort();
}

export function sendDigest(address,items){
  if(!/^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+$/.test(address))throw Error('Invalid reminder mailbox');
  return new Promise((resolve,reject)=>{
    const child=execFile('/usr/sbin/sendmail',['-i','-t'],{timeout:8000},error=>error?reject(Error('Mail submission failed')):resolve());
    child.stdin.on('error',()=>reject(Error('Mail submission failed')));
    child.stdin.end('To: '+address+'\nSubject: CivicMesh Food pilot reminders\nContent-Type: text/plain; charset=UTF-8\n\n'+items.join('\n'));
  });
}

export function notifier(address,deliver=sendDigest){
  let last='',pending=false,sentAt=-Infinity;
  return async state=>{
    const prefs=state.food.preferences??{stock:true,pickups:true,interval:0,start:0,end:0};
    const items=reminders(state).filter(item=>/^(Review weekly|Shortage|Partner surplus|Expires)/.test(item)?prefs.stock:prefs.pickups);
    const hour=new Date(state.now).getUTCHours();
    const quiet=prefs.start<=prefs.end?hour>=prefs.start&&hour<prefs.end:hour>=prefs.start||hour<prefs.end;
    const key=fingerprint(items);
    if(!items.length)last='';
    if(address&&!quiet&&state.now-sentAt>=prefs.interval*60000&&items.length&&key!==last&&!pending){
      pending=true;
      try{await deliver(address,items);last=key;sentAt=state.now;}finally{pending=false;}
    }
    return items;
  };
}
