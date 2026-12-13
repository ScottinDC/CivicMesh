import {overlap} from './harvest.js';
import {download} from './pilot.js';

const slot=900000;
const units=['kg','box','meal'];
const choices=items=>items.map(i=>[String(i),String(i)]);
const current=(state,id,now)=>state.availability.some(s=>s.owner===id&&s.trusted&&!s.stale&&s.validUntil>now);
export function health(state,id,now){
  const attempt=state.syncHealth?.find(s=>s.id===id);
  if(attempt&&!attempt.ok)return 'Last refresh failed';
  if(current(state,id,now))return 'Verified';
  return state.availability.some(s=>s.owner===id)?'Stale or untrusted':'Not checked';
}

// Suggestions only. Every stop needs its own uninterrupted 15-minute window.
export function matches(state,terms,start,stops=1,ignore){
  const end=start+stops*slot;
  if(!Number.isFinite(start)||start<Math.max(state.now,terms.availableFrom)||end>terms.availableUntil)return [];
  return (state.food.shifts??[]).filter(s=>overlap(s.zone,terms.zone)&&s.unit===terms.unit&&
    s.capacity>=terms.quantity&&s.from<=start&&s.until>=end&&
    !state.food.pickups.some(p=>p.id!==ignore&&p.volunteer===s.volunteer&&start<p.until&&p.at<end));
}

export function pairedStops(state,open){
  const result=[];
  const groups=new Map();
  for(const {id,terms:t} of open){
    const key=JSON.stringify([t.supplier,t.zone,t.unit]);
    const group=groups.get(key)??[];
    for(const other of group){
      const a=other.terms;
      const time=Math.max(state.now+60000,a.availableFrom,t.availableFrom);
      const combined={...a,availableFrom:time,availableUntil:Math.min(a.availableUntil,t.availableUntil),quantity:a.quantity+t.quantity};
      for(const shift of state.food.shifts??[]){
        const start=Math.ceil(Math.max(time,shift.from)/60000)*60000;
        if(matches(state,combined,start,2).includes(shift)){
          result.push({a:other.id,b:id,start,volunteer:shift.volunteer,...combined});
          break;
        }
      }
      if(result.length>=3)return result;
    }
    group.push({id,terms:t});groups.set(key,group);
  }
  return result;
}

export function evaluation(state,gaps){
  const f=state.food;
  const slots=f.pickups;
  const late=slots.filter(s=>s.volunteer&&s.until<=state.now&&['assigned','accepted'].includes(s.stage)).length;
  const responses=[...slots,...(state.deliveries??[])].filter(s=>s.assignedAt!=null&&s.acceptedAt!=null);
  const minutes=responses.reduce((n,s)=>n+s.acceptedAt-s.assignedAt,0)/60000;
  const completed=f.report.deliveries;
  const total=f.outcomes?.total??0;
  const misses=(f.previousMisses??0)+late;
  const feedback=f.feedback??{count:0};
  const lines=['CivicMesh Food · '+state.node+' · '+new Date(state.now).toISOString(),
    'Verified deliveries · '+completed,
    'Missed pickup windows (open or replaced) · '+misses,
    'Rescue completion including open pickups · '+(total?(100*f.outcomes.completed/total).toFixed(1)+'% of '+total+' retained assignments':'No assignments'),
    'Mean assignment to acceptance · '+(responses.length?(minutes/responses.length).toFixed(1)+' min ('+responses.length+' current and delivered records)':'No timed acceptances'),
    'Current unmet minimums · '+gaps.length,...gaps.map(g=>g.zone+' · '+g.category+' · '+g.missing+' '+g.unit),
    'Feedback · '+(feedback.count?(feedback.total/feedback.count).toFixed(1)+'/5 from '+feedback.count:'No responses')];
  for(const group of [feedback.roles,feedback.topics])for(const [label,value] of Object.entries(group??{}))lines.push(label+' · '+value);
  return lines;
}

export function renderDaily(root,state,{el,field,area,button,can,send,now,date,localTime},gaps){
  const f=state.food;
  const food=state.catalog.find(p=>p.id==='food').resources;
  const relevant=r=>food.some(x=>x.category===r.terms?.category);
  const active=state.intents.filter(i=>i.status==='committed'&&relevant(i));
  const slots=new Map(f.pickups.map(p=>[p.id,p]));
  const open=active.filter(i=>!slots.has(i.id));
  const day=new Date(state.now).toDateString();
  const today=t=>new Date(t).toDateString()===day;
  const arrivals=f.donations.filter(d=>today(d.receivedAt));
  const decisions=[...state.intents,...state.reservations].filter(i=>relevant(i)&&['draft','proposed','held','uncertain'].includes(i.status));
  const section=(label,expanded=false)=>{
    const block=el('details');block.open=expanded;block.append(el('summary',label));root.append(block);return block;
  };
  const desk=section('Today · '+day,true);
  desk.append(el('p',arrivals.length+' donations · '+gaps.length+' shortages · '+open.length+' unassigned · '+decisions.length+' pending decisions'));
  for(const d of arrivals)desk.append(el('p',d.id+' · '+d.storage+' · '+date(d.receivedAt)));
  for(const g of gaps)desk.append(el('p',g.zone+' · Need '+g.missing+' '+g.unit+' · '+g.category,'warning'));
  for(const i of decisions)desk.append(el('p',i.status+' · '+i.terms.category+' · '+i.terms.quantity+' '+i.terms.unit+' · '+i.id));
  for(const i of active){
    const s=slots.get(i.id);
    if(!s||today(s.at)||s.until<=now()||s.stage==='delivered')
      desk.append(el('p',i.terms.supplier+' · '+i.terms.quantity+' '+i.terms.unit+' · '+(s?date(s.at)+' · '+(s.stage??'claimed'):'Assign pickup')));
  }
  const connected=state.peers.some(id=>health(state,id,now())==='Verified');
  const guide=section('Setup and partner health',!connected||!state.profile);
  const steps=[[state.profile,'Save service areas and hours under Organization setup'],
    [state.remote,'Configure HTTPS for remote devices'],[state.peers.length,'Exchange and verify partner invitations'],
    [connected,'Refresh a partner to verify signed availability']];
  for(const [done,label] of steps)guide.append(el('p',(done?'✓ ':'○ ')+label));
  for(const id of state.peers){
    const attempt=state.syncHealth?.find(s=>s.id===id);
    const snapshot=state.availability.find(s=>s.owner===id);
    guide.append(el('p',id+' · '+health(state,id,now())+(attempt?' · '+date(attempt.at):'')+
      (snapshot?' · Snapshot expires '+date(snapshot.validUntil):'')));
    if(can('sync'))guide.append(button('Check '+id,()=>send({action:'sync',peer:id}),'sync'));
  }
  const flags=[];
  const lots=new Map(state.ownOffers.map(o=>[o.id,o]));
  for(const d of f.donations){
    const lot=lots.get(d.offerId);
    if(!lot)flags.push(d.id+' · Original lot unavailable');
    else if(!state.community?.divisions.some(split=>split.id===d.offerId)&&d.originalQuantity!=null&&d.originalQuantity!==lot.quantity)
      flags.push(d.id+' · Donated '+d.originalQuantity+' · current total '+lot.quantity+' · allocated '+(lot.quantity-lot.remaining)+' '+lot.unit);
  }
  for(const r of [...(state.deliveries??[]),...active.filter(i=>slots.get(i.id)?.stage==='collected').map(i=>({...i.terms,...slots.get(i.id)}))]){
    if((r.collected!=null&&r.collected!==r.quantity)||(r.received!=null&&r.received!==(r.collected??r.quantity)))
      flags.push(r.id+' · Reserved '+r.quantity+' · collected '+(r.collected??'unknown')+' · received '+(r.received??'pending')+' '+r.unit);
  }
  if(flags.length){
    const review=section('Count differences · '+flags.length,true);
    for(const flag of flags)review.append(el('p',flag,'warning'));
  }
  function save(form,label,action,values){
    const submit=el('button',label);submit.dataset.permission=action;form.append(submit);
    form.onsubmit=e=>{e.preventDefault();send({action,...values()});};
  }
  if(can('food-shift')){
    const shifts=section('Volunteer shifts and shared trips');
    for(const s of f.shifts??[])shifts.append(el('p',s.volunteer+' · '+s.zone+' · '+date(s.from)+' – '+date(s.until)+' · '+s.capacity+' '+s.unit));
    const form=el('form');
    const volunteer=field(form,'Volunteer code','text','',{pattern:'V-[0-9]{3,6}',placeholder:'V-001'});
    const zone=area(form,state.profile?.areas[0]??'Alameda');
    const from=field(form,'Available from','datetime-local',localTime(now()));
    const until=field(form,'Until','datetime-local',localTime(now()+14400000));
    const capacity=field(form,'Maximum load','number',10,{min:1,max:100000});
    const unit=field(form,'Unit',choices(units));
    save(form,'Save or replace shift','food-shift',()=>({volunteer:volunteer.value,zone:zone.value,from:Date.parse(from.value),until:Date.parse(until.value),capacity:Number(capacity.value),unit:unit.value}));
    shifts.append(form,el('p','Suggestions only. Check addresses, load and handling before assigning consecutive pickup windows.'));
    for(const pair of pairedStops(state,open))shifts.append(el('p',pair.volunteer+' · '+pair.supplier+' · '+pair.zone+' · '+pair.quantity+' '+pair.unit+' · '+date(pair.start)+' and '+date(pair.start+slot)+' · '+pair.a+' + '+pair.b));
  }
  if(can('food-preferences')){
    const prefs=section('Organization reminder preferences'),form=el('form');
    const p=f.preferences??{stock:true,pickups:true,start:0,end:0,interval:0};
    const toggle=[['yes','Include'],['no','Mute']];
    const stock=field(form,'Inventory',toggle,p.stock?'yes':'no');
    const pickups=field(form,'Pickups',toggle,p.pickups?'yes':'no');
    const interval=field(form,'Minimum minutes between changed emails',choices([0,15,60,1440]),p.interval);
    const start=field(form,'Quiet from (UTC hour)','number',p.start,{min:0,max:23});
    const end=field(form,'Until (UTC hour)','number',p.end,{min:0,max:23});
    save(form,'Save preferences','food-preferences',()=>({stock:stock.value==='yes',pickups:pickups.value==='yes',interval:+interval.value,start:+start.value,end:+end.value}));
    prefs.append(form,el('p','Equal hours disable quiet time. Start reminders separately. Email requires a configured mailbox.'));
  }
  const report=section('Pilot performance and feedback');
  const lines=evaluation(state,gaps);
  report.append(el('pre',lines.join('\n')),button('Download evaluation',()=>download('food-evaluation.txt',lines.join('\n'),'text/plain')));
  if(can('food-feedback')){
    const form=el('form');
    const role=field(form,'Participant role',choices(['donor','pantry','volunteer']));
    const rating=field(form,'Ease of use (5 is easiest)',choices([1,2,3,4,5]),3);
    const topic=field(form,'Biggest difficulty',choices(['none','setup','matching','pickup','receipt']));
    save(form,'Record participant feedback','food-feedback',()=>({role:role.value,rating:+rating.value,topic:topic.value}));
    report.append(form);
  }
}
