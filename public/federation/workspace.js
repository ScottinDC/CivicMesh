import {renderCommunity,renderUpdates} from './community.js';
import {renderBoard} from './board.js';
import {renderDaily} from './daily.js';
import {renderNetwork} from './network.js';
import {renderProfile,weeklyTemplates} from './pilot.js';
import {stockStatus, shortages, renderFood} from './food.js';
const title = id => id[0].toUpperCase()+id.slice(1);
const localTime = time => new Date(time-new Date(time).getTimezoneOffset()*60000).toISOString().slice(0,16);

export function schedule(state, now) {
  const events = [];
  const add = (at, label) => events.push({at,label});
  for(const thread of state.threads??[]){
    for(const task of thread.tasks??[]){
      if(task.pending)add(task.dueAt,'Follow-up · '+task.label+' · '+thread.profiles.map(p=>p.profile).join(' + ')+
        ' · '+(task.ownerAvailable?task.ownerName:'Reassign owner'));
    }
  }
  for (const item of [...state.intents,...state.reservations]) {
    const {terms:t,status} = item;
    const label = t.category+' · '+t.quantity+' '+t.unit+' · '+(t.supplier===state.node?t.requester:t.supplier);
    if (status==='uncertain') add(0,'Check owner status · '+label);
    if (status==='draft'||status==='proposed') add(t.requestUntil,'Approval deadline · '+label);
    if (status==='held') add(item.holdUntil ?? item.remote?.holdUntil ?? t.requestUntil,'Hold ends · '+label);
    if (status==='committed') {
      if (t.availableFrom>now) add(t.availableFrom,'Handoff opens · '+label);
      add(t.availableUntil,'Handoff closes · '+label);
    }
  }
  for (const o of state.ownOffers) {
    if (o.remaining>0 && o.availableUntil>now) add(o.availableUntil,'Stock expires · '+o.category+' · '+o.remaining+' '+o.unit);
  }
  for(const {d,due} of weeklyTemplates(state))add(due,'Review weekly donation · '+d.id);
  for(const snapshot of state.availability??[]){
    if(snapshot.trusted&&snapshot.validUntil<=now)add(0,'Refresh expired partner stock · '+snapshot.owner);
  }
  for(const gap of shortages(state,now)) add(0,'Short by '+gap.missing+' '+gap.unit+' · '+gap.category+' · '+gap.zone);
  for(const slot of state.food?.pickups??[]) if(slot.volunteer && slot.stage!=='delivered')
    add(slot.at,'Food pickup · '+slot.volunteer+' · '+(slot.until<=now?'Check completion':'15 minutes'));
  return events.sort((a,b)=>a.at-b.at);
}

export function renderAgenda(root,state,now) {
  const text = schedule(state,now).map(({at,label})=>{
    const urgency = at<=now?'Review now':at-now<=1800000?'Due soon':'Scheduled';
    return urgency+' · '+label+(at?' · '+new Date(at).toLocaleString():'');
  }).join('\n') || 'No upcoming deadlines. Refresh the desk to check for changes.';
  if (root.textContent!==text) root.textContent=text;
}

// Each side keeps its own unit and quantity. A match never commits stock.
export function suggestions(availability,primary,secondary,zone,now,start=now,end=Infinity) {
  const candidates = resource => availability.flatMap(s=>{
    if (!s.trusted || s.stale || s.validUntil<=now) return [];
    return s.offers.filter(o=>o.zone===zone && o.category===resource.category &&
      o.unit===resource.unit && o.remaining>=resource.quantity && o.availableUntil>now)
      .map(o=>({peer:s.owner,offerId:o.id,quantity:resource.quantity,from:o.availableFrom,
        until:o.availableUntil,expires:s.validUntil,label:resource.label}));
  }).sort((a,b)=>a.until-b.until);
  const partners = secondary ? candidates(secondary) : [null];
  const results = [];
  for (const a of candidates(primary)) {
    for (const b of partners) {
      const from=Math.max(now,start,a.from,b?.from??0), until=Math.min(end,a.until,b?.until??Infinity);
      if (from>=until) continue;
      results.push({items:b?[a,b]:[a],window:{from,until}});
      if (results.length===12) return results;
    }
  }
  return results;
}

// Group by the advertised service area. Never combine a resource and a trip across zones.
export function areaMatches(availability,primary,secondary,now,start,end) {
  const byZone=new Map();
  for(const s of availability){
    if(!s.trusted || s.stale || s.validUntil<=now) continue;
    for(const o of s.offers){
      if(o.category!==primary.category && o.category!==secondary?.category) continue;
      if(!byZone.has(o.zone)) byZone.set(o.zone,[]);
      byZone.get(o.zone).push({owner:s.owner,trusted:true,validUntil:s.validUntil,offers:[o]});
    }
  }
  const matches=new Map();
  for(const [zone,rows] of byZone){
    const results=suggestions(rows,primary,secondary,zone,now,start,end);
    if(results.length) matches.set(zone,results);
  }
  return matches;
}

export function renderWorkspace(root,state,{el,button,now,can,date,activeApp,select,send,plan,api}) {
  const {catalog,ownOffers,peers}=state;
  const profile=catalog.find(p=>p.id===activeApp);
  const belongs=(p,o)=>p.resources.some(r=>r.category===o.category && r.unit===o.unit);
  const stock=ownOffers.filter(o=>belongs(profile,o));
  const launcher=el('div',undefined,'launcher');
  root.replaceChildren(launcher);
  for(const p of catalog){
    const tab=button(title(p.id),()=>select(p.id));
    tab.setAttribute('aria-pressed',String(p===profile));
    launcher.append(tab);
  }
  root.append(el('h3',title(activeApp)+' inventory · '+stock.length+' lots'),
    el('p','Updated '+date(state.now)+' · '+peers.length+' trusted peers. Refresh the desk after changes.','muted'));
  if (!peers.length) root.append(el('p','Start with a private lot. Verify partner keys and configure peers before sharing.'));
  function field(form,label,type,value,attrs={}) {
    const wrap=el('label',label), input=el(Array.isArray(type)?'select':'input');
    if(Array.isArray(type)) for(const [key,text] of type) {
      const option=el('option',text);option.value=key;input.append(option);
    }
    else input.type=type;
    Object.assign(input,{required:true,...attrs});
    if(value!==undefined) input.value=String(value);
    wrap.append(input);form.append(wrap);return input;
  }
  const quantity=(form,label,value)=>field(form,label,'number',value,{min:1,max:100000});
  const area=(form,value)=>field(form,'Service area','text',value,{pattern:'[A-Za-z][A-Za-z0-9_:\\-]{0,79}'});
  renderProfile(root,state,{el,button,field,can,send});
  const resources=profile.resources.map(r=>[r.category,r.label+' ('+r.unit+')']);
  if(activeApp==='food'){
    if(state.food)renderDaily(root,state,{el,field,area,button,can,send,now,date,localTime},shortages(state,now()));
    if(state.board)renderBoard(root,state,{el,field,button,send,can,date,now,localTime,resources,gaps:shortages(state,now())});
    if(state.community&&state.board)renderCommunity(root,state,{el,button,field,can,send,api,now,date,localTime});
    if(state.directoryPeers) renderNetwork(root,state,{el,button,field,can,api,send,now});
    stock.sort((a,b)=>a.availableUntil-b.availableUntil);
    if(state.food) renderFood(root,state,{field,resources,area,el,button,can,send,date,localTime,now});
    root.append(el('h3','Lots by expiration'));
  }
  if(state.updates&&can('update-stage'))renderUpdates(root,state,profile,{el,button,field,send});
  for(const o of stock){
    const row=el('div',undefined,'offer');
    if(activeApp==='food'){
      row.append(el('span',stockStatus(o,state.connections,now()),'badge'));
      const parent=state.community?.divisions.find(d=>d.remainderId===o.id||d.parts.some(p=>p.id===o.id));
      const donation=state.food?.donations?.find(d=>d.offerId===(parent?.id??o.id));
      if(donation) row.append(el('p',donation.id+' · '+donation.storage+' · Reported allergens · '+(donation.allergens||'unknown')+' · Receiving · '+(donation.restrictions||'unspecified')+' · Confirm storage requirements privately before handoff.'));
    }
    row.append(el('strong',o.remaining+' of '+o.quantity+' '+o.unit+' · '+o.category+' · '+o.zone),
      el('p',date(o.availableFrom)+' – '+date(o.availableUntil)+' · '+(o.availableUntil<=now()?'Expired':o.visibility==='private'?'Private':'Shared with '+(o.audience?.peers.join(', ')||'network'))));
    if(can('publish') && !state.community?.divisions.some(d=>d.id===o.id) && o.source.provider==='local-operator' && /^[0-9a-f-]{36}$/i.test(o.id)
        && o.remaining===o.quantity && o.availableUntil>now()){
      const form=el('form'), amount=quantity(form,'New total',o.quantity);
      const save=el('button','Save count');save.dataset.permission='publish';form.append(save);
      const {id,category,unit,zone,availableFrom,availableUntil,visibility,audience}=o;
      const update=changes=>send({action:'publish',revision:o.revision,
        offer:{id,category,unit,zone,availableFrom,availableUntil,visibility,audience,quantity:o.quantity,...changes}});
      form.onsubmit=e=>{e.preventDefault();update({quantity:Number(amount.value)});};
      if(visibility==='private' && peers.length){
        const peer=field(form,'Share with',[['','Choose partner'],...peers.map(p=>[p,p])],'',{required:false});
        form.append(button('Share current lot',()=>{
          if(peer.value) update({visibility:'network',audience:{peers:[peer.value],groups:[]}});
        },'publish'));
      }
      if(visibility==='network') form.append(button('Make private',()=>update({visibility:'private',audience:undefined}),'publish'));
      row.append(form);
    }
    root.append(row);
  }
  if(can('publish')){
    const details=el('details'), form=el('form');
    details.append(el('summary','Add inventory'),form);root.append(details);
    const category=field(form,'Resource',resources);
    const amount=quantity(form,'Quantity',1),zone=area(form,state.profile?.areas[0]??'Alameda');
    const start=field(form,'Available from','datetime-local',localTime(now()));
    const end=field(form,'Available until','datetime-local',localTime(now()+14400000));
    const peer=field(form,'Visibility',[['','Private'],...peers.map(p=>[p,'Share with '+p])],'',{required:false});
    const save=el('button','Save private lot');save.dataset.permission='publish';form.append(save);
    peer.onchange=()=>{save.textContent=peer.value?'Publish to '+peer.value:'Save private lot';};
    const id=crypto.randomUUID();
    form.onsubmit=e=>{
      e.preventDefault();
      const resource=profile.resources.find(r=>r.category===category.value);
      const availableFrom=Date.parse(start.value),availableUntil=Date.parse(end.value);
      if(availableUntil<=Math.max(now(),availableFrom)){end.setCustomValidity('Choose a later end time.');end.reportValidity();return;}
      send({action:'publish',revision:0,offer:{id,category:resource.category,unit:resource.unit,
        quantity:Number(amount.value),zone:zone.value,availableFrom,availableUntil,
        visibility:peer.value?'network':'private',audience:{peers:peer.value?[peer.value]:[],groups:[]}}});
    };
    form.oninput=()=>end.setCustomValidity('');
  }
  root.append(el('h3','Find partner resources'),el('p','Refresh partners below first. Pair two resources in the same area and time window. Each draft needs separate approval.'));
  const form=el('form'), results=el('div');
  const extras=catalog.filter(p=>p!==profile).flatMap(p=>p.resources.map(r=>[r.category,title(p.id)+' · '+r.label+' ('+r.unit+')']));
  const first=field(form,'Resource',resources,plan.first), count=quantity(form,'Quantity',plan.count??1);
  const second=field(form,'Pair with',[['','No second resource'],...extras],plan.second??(activeApp==='food'?'mobility:delivery':''),{required:false});
  const other=quantity(form,'Second quantity',plan.other??1), zone=area(form,plan.zone??state.profile?.areas[0]??'Alameda');
  const start=field(form,'Needed from','datetime-local',plan.start??localTime(now()));
  const end=field(form,'Needed until','datetime-local',plan.end??localTime(now()+14400000));
  const search=el('button','Find matches');form.append(search);
  const nearby=el('div',undefined,'actions');
  root.append(form,nearby,results);
  results.setAttribute('aria-live','polite');
  function find(){
    const need=(category,qty)=>({...catalog.flatMap(p=>p.resources).find(r=>r.category===category),quantity:Number(qty)});
    Object.assign(plan,{first:first.value,count:count.value,second:second.value,other:other.value,zone:zone.value,start:start.value,end:end.value});
    const matchesByArea=areaMatches(state.availability,need(plan.first,plan.count),plan.second&&need(plan.second,plan.other),now(),Date.parse(plan.start),Date.parse(plan.end));
    const matches=matchesByArea.get(plan.zone)??[];
    nearby.replaceChildren(el('strong','Matching service areas'));
    for(const [area,rows] of matchesByArea){
      const pick=button(area+' · '+(rows.length===12?'12+':rows.length),()=>{zone.value=area;find();});
      pick.setAttribute('aria-pressed',String(area===plan.zone));
      nearby.append(pick);
    }
    if(!matchesByArea.size) nearby.append(el('span','None in current partner snapshots.'));
    results.replaceChildren(el('p',matches.length?'Showing up to 12 matches. Check current availability before approval.':'No matching windows. Refresh partners or change criteria.'));
    for(const {items,window} of matches){
      const row=el('div',undefined,'offer');
      row.append(el('strong',plan.zone+' · '+date(window.from)+' – '+date(window.until)));
      for(const item of items){
        const {peer,offerId,quantity,label}=item;
        row.append(el('p',peer+' · '+quantity+' × '+label+' · '+offerId));
        if(can('prepare')){
          const existing=state.intents.find(i=>i.terms.supplier===peer && i.terms.offerId===offerId &&
            i.terms.quantity===quantity && i.terms.availableUntil===window.until &&
            i.terms.availableFrom<=window.from && ['draft','proposed','held','committed','uncertain'].includes(i.status));
          if(existing){
            row.append(el('p','Already requested · '+existing.status+' · See Your handoffs'));
            continue;
          }
          const key=crypto.randomUUID();
          const draft=button('Draft '+label,()=>send({action:'prepare',peer,offerId,quantity,key,window}),'prepare');
          draft.dataset.deadline=String(Math.min(item.expires,window.until));
          row.append(draft);
        }
      }
      results.append(row);
    }
  }
  other.disabled=!second.value;
  form.oninput=()=>{other.disabled=!second.value;results.replaceChildren();nearby.replaceChildren();delete plan.first;};
  form.onsubmit=e=>{e.preventDefault();find();};
  if(plan.first)find();
}
