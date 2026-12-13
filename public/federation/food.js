import {matches} from './daily.js';
import {correctionForms} from './operations.js';
import {download,renderIntake,renderReport,recommendations} from './pilot.js';
const day=86400000;
export function stockStatus(o,connections,now) {
  const end=Math.min(o.availableUntil,o.expiresAt??Infinity);
  if(end<=now) return 'Expired';
  if(o.sourceStatus && o.sourceStatus!=='current') return 'Unavailable';
  if(o.source?.provider==='mock-airtable' && !connections.some(c=>c.id==='airtable'&&c.state==='connected')) return 'Disconnected';
  if(now-o.observedAt>7*day) return 'Stale';
  if(o.availableFrom>now) return 'Upcoming';
  if(!o.remaining) return 'Allocated';
  return end-now<=day?'Expires within 24 hours':'Available';
}

export function shortages(state,now) {
  const results=[];
  for(const target of state.food?.targets??[]){
    const resource=state.catalog.find(p=>p.id==='food').resources.find(r=>r.category===target.category);
    const lots=state.ownOffers.filter(o=>o.zone===target.zone && o.category===resource.category && o.unit===resource.unit &&
      ['Available','Expires within 24 hours'].includes(stockStatus(o,state.connections,now)));
    const total=lots.reduce((n,o)=>n+o.remaining,0);
    if(total<target.minimum) results.push({...target,total,unit:resource.unit,missing:target.minimum-total});
  }
  return results;
}

export function draftLinks(message) {
  const body=encodeURIComponent(message.replace(/[\r\n]/g,' '));
  return [['Draft email','mailto:?subject=CivicMesh%20Food&body='+body],['Draft SMS','sms:?body='+body]];
}

export function pickupCalendar(slot,now){
  const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CivicMesh//Food//EN','BEGIN:VEVENT',
    'UID:'+slot.slotId+'@civicmesh','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(slot.at),'DTEND:'+stamp(slot.until),
    'SUMMARY:CivicMesh Food pickup','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}

export function missed(slot,now){
  return !!slot?.volunteer&&slot.until<=now&&!['collected','delivered'].includes(slot.stage);
}

export function renderFood(root,state,{field,resources,area,el,button,can,send,date,localTime,now}) {
  const drafts=(row,message)=>{
    const actions=el('div',undefined,'actions');
    for(const [label,href] of draftLinks(message)){
      const link=el('a',label);link.href=href;actions.append(link);
    }
    row.append(actions);
  };
  if(can('food-intake')) renderIntake(root,state,{el,button,field,area,resources,now,localTime,send});
  if(state.food.report) renderReport(root,state.food.report,{el,button,field},state.food.months);
  if(can('food-correct')) correctionForms(root,state,{el,field,send});
  const ending=o=>Math.min(o.availableUntil,o.expiresAt??Infinity);
  const expiring=state.ownOffers.filter(o=>resources.some(([id])=>id===o.category)&&
    stockStatus(o,state.connections,now())==='Expires within 24 hours').sort((a,b)=>ending(a)-ending(b));
  if(expiring.length){
    const list=el('details');
    list.append(el('summary','Use within 24 hours · '+expiring.length+' lots'));
    for(const o of expiring)list.append(el('p',date(ending(o))+' · '+o.zone+' · '+o.remaining+' '+o.unit+' · '+o.category+' · '+o.id));
    root.append(list);
  }
  const targets=state.food.targets;
  const summary=el('details');
  summary.open=targets.length>0;
  summary.append(el('summary','Stock minimums and shortages'));
  if(can('food-target')){
    const form=el('form'), category=field(form,'Food type',resources), zone=area(form,state.profile?.areas[0]??'Alameda');
    const minimum=field(form,'Minimum on hand','number',10,{min:0,max:100000});
    const save=el('button','Set minimum');save.dataset.permission='food-target';form.append(save);
    form.onsubmit=e=>{
      e.preventDefault();
      send({action:'food-target',zone:zone.value,category:category.value,minimum:Number(minimum.value)});
    };
    summary.append(form,el('p','Set zero to remove a minimum. Counts include private stock.','muted'));
  }
  const gaps=shortages(state,now());
  for(const t of targets){
    const gap=gaps.find(g=>g.id===t.id);
    const r=resources.find(([id])=>id===t.category);
    summary.append(el('p',t.zone+' · '+r[1]+' · Minimum '+t.minimum+' · '+(gap?'Short by '+gap.missing:'Met'),gap?'warning':'muted'));
    if(gap){
      const options=recommendations(state,gap,now()).slice(0,3);
      if(!options.length) summary.append(el('p','Refresh partners to look for nearby stock.','muted'));
      for(const o of options){
        const row=el('div',undefined,'offer');
        row.append(el('strong',o.peer+' · '+o.quantity+' '+gap.unit+' · '+gap.zone),
          el('p','Available until '+date(o.availableUntil)+' · '+(o.trip?'Delivery window overlaps '+o.trip.peer+' ('+o.trip.remaining+' parcels)':'Arrange pickup')));
        if(can('prepare')){
          const key=crypto.randomUUID();
          const existing=state.intents.some(i=>i.terms.supplier===o.peer && i.terms.offerId===o.id &&
            ['draft','proposed','held','committed','uncertain'].includes(i.status));
          if(existing) row.append(el('p','Request in progress · See Your handoffs'));
          else {
            const draft=button('Draft food request',()=>send({action:'prepare',peer:o.peer,offerId:o.id,quantity:o.quantity,key}),'prepare');
            draft.dataset.deadline=String(Math.min(o.deadline,o.availableUntil));
            row.append(draft);
          }
        }
        summary.append(row);
      }
    }
    if(gap) drafts(summary,'CivicMesh Food pilot. '+t.zone+' needs '+gap.missing+' '+gap.unit+' of '+t.category.replaceAll('_',' ')+'. Please confirm availability.');
  }
  root.append(summary);
  const confirmed=state.intents.filter(i=>i.status==='committed' && resources.some(([id])=>id===i.terms.category));
  root.append(el('h3','Volunteer pickups · '+confirmed.length),
    el('p','Draft links open your messaging app. Verify details and choose a recipient before sending. Use synthetic data only.','muted'));
  const slots=new Map(state.food.pickups.map(s=>[s.id,s]));
  const overdue=i=>Number(missed(slots.get(i.id),state.now));
  confirmed.sort((a,b)=>overdue(b)-overdue(a)||a.terms.availableUntil-b.terms.availableUntil);
  for(const {id,terms:t} of confirmed){
    const row=el('div',undefined,'offer pickup');
    const slot=slots.get(id);
    row.append(el('strong',t.supplier+' · '+t.quantity+' '+t.unit+' · '+t.zone),
      el('p',date(t.availableFrom)+' – '+date(t.availableUntil)),el('small',id));
    const directions=el('a','Open service area in Maps');
    directions.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(t.zone);
    directions.referrerPolicy='no-referrer';
    row.append(el('p','Confirm the pickup address privately. Opening Maps leaves the desk.'),directions);
    if(slot?.volunteer){
      row.append(el('p',slot.volunteer+' · '+date(slot.at)+' – '+date(slot.until)));
      if(slot.until>now()) drafts(row,'CivicMesh Food pilot. Please confirm pickup in '+t.zone+' at '+date(slot.at)+' (local time), '+t.quantity+' '+t.unit+'.');
      const stage=slot.stage??'assigned';
      if(missed(slot,now()))row.append(el('p','Missed pickup window · confirm with the volunteer before reassigning.','warning'));
      if(slot.until>now()&&['assigned','accepted'].includes(stage))
        row.append(button('Download calendar event',()=>download('pickup.ics',pickupCalendar(slot,now()),'text/calendar')));
      if(can('pickup-link')&&stage!=='delivered'){
        row.append(button('Revoke private link',()=>send({action:'pickup-link',id,slotId:slot.slotId,revoke:true}),'pickup-link'));
        row.append(button('Create private pickup link',async()=>{
          const result=await send({action:'pickup-link',id,slotId:slot.slotId});
          if(result){
            const link=el('input');
            link.readOnly=true;link.value=(result.origin||location.origin)+'/pickup#'+result.token;
            link.setAttribute('aria-label','Private pickup link');
            root.prepend(link);
            root.prepend(el('p','Copy privately · '+(result.origin?'HTTPS':'local only')+' · expires '+date(result.expires)+'. Replaces the previous link.'));
            link.focus();link.select();
          }
        },'pickup-link'));
      }
      row.append(el('p','Status · '+stage));
      const step=(stage,data={})=>send({action:'food-step',id,slotId:slot.slotId,stage,...data});
      if(can('food-step')&&!missed(slot,now())){
        if(stage==='assigned') row.append(button('Accept pickup',()=>step('accepted'),'food-step'));
        if(stage==='accepted'){
          const form=el('form');
          const collected=field(form,'Collected ('+t.unit+')','number',t.quantity,{min:1,max:t.quantity});
          const confirm=el('button','Confirm collection');confirm.dataset.permission='food-step';form.append(confirm);
          form.onsubmit=e=>{e.preventDefault();step('collected',{collected:Number(collected.value)});};
          row.append(form);
        }
        if(stage==='collected'){
          const form=el('form');
          const received=field(form,'Received ('+t.unit+')','number',undefined,{min:1,max:slot.collected??t.quantity});
          const minutes=field(form,'Volunteer minutes','number',undefined,{min:1,max:1440});
          const shortage=field(form,'Units applied to a shortage','number',0,{min:0,max:t.quantity});
          const diverted=field(form,'Would all of this have been discarded?',[['no','No or unknown'],['yes','Yes']]);
          const done=el('button','Record delivery');done.dataset.permission='food-step';form.append(done);
          form.onsubmit=e=>{
            e.preventDefault();
            step('delivered',{received:Number(received.value),minutes:Number(minutes.value),shortage:Number(shortage.value),diverted:diverted.value==='yes'});
          };
          row.append(form);
        }
      }
      if(stage==='delivered') row.append(el('p','Reported '+slot.received+' '+t.unit+'. Verify receipt under Your handoffs before fulfillment.'));
      if(can('food-release') && !['collected','delivered'].includes(stage)) row.append(button('Release assignment',()=>send({action:'food-release',id,slotId:slot.slotId}),'food-release'));
    } else if(slot) row.append(el('p','Claimed in the Food app.'));
    const replace=slot?.volunteer&&!['collected','delivered'].includes(slot.stage);
    if(can('food-assign')&&(!slot||replace)){
      const earliest=Math.ceil(Math.max(now()+60000,t.availableFrom)/60000)*60000;
      if(earliest+900000>t.availableUntil) row.append(el('p','No full 15-minute slot left. Check the handoff.'));
      else {
        const form=el('form'), slotId=crypto.randomUUID();
        const volunteer=field(form,'Volunteer code','text','',{pattern:'V-[0-9]{3,6}',placeholder:'V-001'});
        const at=field(form,'Pickup start (15 min)','datetime-local',localTime(earliest),
          {min:localTime(earliest),max:localTime(t.availableUntil-900000)});
        const options=el('div');
        const suggest=()=>{
          options.replaceChildren();
          const candidates=matches(state,t,Date.parse(at.value),1,id);
          for(const shift of candidates)options.append(button('Use '+shift.volunteer+' · '+shift.capacity+' '+shift.unit,()=>{volunteer.value=shift.volunteer;}));
          if(!candidates.length)options.append(el('small','No matching shift at this time. Verify availability before assigning manually.'));
        };
        at.onchange=suggest;suggest();form.append(options);
        const assign=el('button',replace?'Replace assignment':'Assign pickup');assign.dataset.permission='food-assign';form.append(assign);
        form.onsubmit=e=>{
          e.preventDefault();
          send({action:'food-assign',id,slotId,...(replace?{replaces:slot.slotId}:{}),volunteer:volunteer.value,at:Date.parse(at.value)});
        };
        if(replace){
          const change=el('details');
          change.open=slot.until<=now();
          change.append(el('summary','Reassign or reschedule · invalidates previous link'),form);
          row.append(change);
        }else row.append(form);
      }
    } else if(!slot) row.append(el('p','Unassigned'));
    root.append(row);
  }
}
