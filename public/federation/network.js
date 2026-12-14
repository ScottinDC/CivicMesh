import {shortages,stockStatus} from './food.js';

// Illustrative anchors from scripts/map-geometry.js. Oakland is an unscaled inset.
const anchors={wheels:[-122.323,37.786],harbor:[-122.30,37.784],garden:[-122.277,37.77],
  bridge:[-122.25,37.775],kitchen:[-122.23,37.756],east:null};
export function distance(a,b){
  if(!Object.hasOwn(anchors,a)||!Object.hasOwn(anchors,b)||!anchors[a]||!anchors[b])return null;
  const [x,y]=anchors[a],[u,v]=anchors[b];
  return Math.hypot((x-u)*Math.cos((y+v)*Math.PI/360),y-v)*111.2;
}

export function fresh(state,id,now){
  if(!state.peers.includes(id))return [];
  const snapshot=state.availability.find(s=>s.owner===id&&s.trusted&&!s.stale&&s.validUntil>now);
  return snapshot?.offers.filter(o=>o.availableUntil>now&&o.remaining>0)??[];
}

export function simulate(boxes,need,capacity,received){
  const planned=Math.min(boxes,need,capacity);
  const delivered=Math.min(planned,received);
  return {planned,delivered,shortfall:need-delivered,discrepancy:planned-delivered};
}

export function readiness(state,now){
  const open=state.deliveries.filter(r=>r.status!=='fulfilled'||(r.received!==r.quantity&&!r.version));
  const uncertain=state.intents.filter(i=>i.status==='uncertain');
  return [
    state.profile?'Profile saved':'Complete organization setup',
    state.remote?'HTTPS configured':'Local access only',
    state.peers.length+' pinned partners · '+state.availability.filter(s=>state.peers.includes(s.owner)&&s.trusted&&!s.stale&&s.validUntil>now).length+' current snapshots',
    shortages(state,now).length+' stock shortages · '+uncertain.length+' uncertain requests',
    open.length+' deliveries to review · '+state.food.report.deliveries+' verified deliveries',
    state.ownOffers.filter(o=>o.sourceStatus==='quarantined').length+' quarantined lots'
  ];
}

export function renderNetwork(root,state,{el,button,field,can,api,send,now}){
  const section=title=>{
    const box=el('details');box.append(el('summary',title));root.append(box);return box;
  };
  const status=section('Pilot readiness and simulation');
  const checks=el('div');
  const refresh=()=>checks.replaceChildren(...readiness(state,now()).map(text=>el('p',text)));
  refresh();
  status.ontoggle=refresh;
  status.append(checks,el('h3','Practice a pantry delivery'),el('p','Synthetic boxes only. Changing these numbers leaves inventory untouched.'));
  const form=el('form'),result=el('p');
  const inputs=['Donated','Needed','Vehicle capacity','Received'].map((label,i)=>
    field(form,label,'number',[40,30,25,22][i],{min:0,max:100000}));
  form.onsubmit=e=>e.preventDefault();
  form.oninput=()=>{
    const values=inputs.map(i=>Number(i.value));
    if(values.some(v=>!Number.isInteger(v)||v<0||v>100000)){result.textContent='Enter whole counts.';return;}
    const r=simulate(...values);
    result.textContent=r.planned+' planned · '+r.delivered+' delivered · '+r.shortfall+' still needed · '+r.discrepancy+' to reconcile';
  };
  form.oninput();status.append(form,result);

  const directory=section('Partner directory · '+state.peers.length);
  directory.id='partner-directory';
  const search=field(directory,'Find by name or advertised area','search','',{required:false});
  const list=el('div');directory.append(list);
  function partners(){
    list.replaceChildren();
    for(const id of state.peers){
      const zones=[...new Set(fresh(state,id,now()).map(o=>o.zone))];
      const label=state.peerNames[id]+' · '+id+' · '+(zones.join(', ')||'No current offers');
      if(!label.toLowerCase().includes(search.value.toLowerCase()))continue;
      const row=el('div',undefined,'offer');row.append(el('strong',label));
      if(can('sync'))row.append(button('Refresh partner',()=>send({action:'sync',peer:id}),'sync'));
      if(can('partner-remove')&&state.directoryPeers.includes(id))
        row.append(button('Disconnect',()=>{if(confirm('Disconnect '+id+' and remove its cached offers?'))send({action:'partner-remove',id});},'partner-remove'));
      list.append(row);
    }
    if(!list.children.length)list.append(el('p','No matching trusted partners.'));
  }
  search.oninput=partners;directory.ontoggle=partners;partners();
  if(can('partner-inspect')){
    const card=el('textarea'),review=el('div');
    card.setAttribute('aria-label','Signed partner invitation JSON');
    const credential=el('textarea');
    credential.setAttribute('aria-label','Optional organization credential JSON');
    credential.placeholder='Optional signed organization credential';
    credential.oninput=card.oninput=()=>review.replaceChildren();
    directory.append(el('h3','Inspect a signed invitation'),card,credential,button('Check invitation',async()=>{
      const raw=card.value,attestation=credential.value;
      try{
        const p=await api({action:'partner-inspect',card:raw,credential:attestation||undefined});
        if(raw!==card.value||attestation!==credential.value)return;
        review.replaceChildren(el('p',p.name+' · '+p.id+' · '+p.url),el('code',p.keyFingerprint));
        if(p.attested)review.append(el('p','Steward signature verified. Confirm the endpoint independently.'));
        const key=field(review,'Enter the fingerprint verified separately','text','');
        review.append(button('Accept verified partner',()=>send({action:'partner-accept',card:raw,fingerprint:key.value.trim()}),'partner-accept'));
      }catch{review.textContent='Check the invitation signature, endpoint and expiry.';}
    },'partner-inspect'),review);
  }

  if(!state.community?.point&&!state.community?.peers.some(p=>p.point)){
    const map=section('Alameda · Food and pickups'),canvas=el('div',undefined,'pilot-map'),info=el('div');
    const image=el('img');image.alt='Alameda Island with six illustrative partner locations';image.loading='lazy';image.src='/pilot-map.svg';
    canvas.append(image);
    map.append(el('p','Fictional hub locations · straight-line estimates only. Confirm the pickup address privately. Area links open Google Maps and leave the desk.'),canvas,info);
    const credit=el('a','Map data © OpenStreetMap contributors · ODbL');credit.href='https://www.openstreetmap.org/copyright';map.append(credit);
    const resources=state.catalog.find(p=>p.id==='food').resources;
    const food=o=>resources.some(r=>r.category===o.category&&r.unit===o.unit);
    function show(id){
      const local=id===state.node;
      const lots=(local?state.ownOffers.filter(o=>['Available','Expires within 24 hours'].includes(stockStatus(o,state.connections,now()))):fresh(state,id,now())).filter(food);
      info.replaceChildren(el('h3',local?state.organization.name:state.peerNames[id]??id));
      const km=distance(state.node,id);
      if(km!==null&&!local)info.append(el('p','About '+km.toFixed(1)+' km from your illustrative hub'));
      for(const o of lots)info.append(el('p',o.zone+' · '+o.remaining+' '+o.unit+' · '+o.category+' · until '+new Date(o.availableUntil).toLocaleString()));
      for(const zone of new Set(lots.map(o=>o.zone))){
        const link=el('a','Directions to '+zone+' service area');
        link.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(zone);
        link.referrerPolicy='no-referrer';
        info.append(link,el('br'));
      }
      if(!lots.length)info.append(el('p','No current Food lots shown.'));
      if(local)for(const g of shortages(state,now()))info.append(el('p',g.zone+' · short by '+g.missing+' '+g.unit,'warning'));
      for(const i of state.intents.filter(i=>i.status==='committed'&&i.terms.supplier===id&&food(i.terms))){
        const slot=state.food.pickups.find(s=>s.id===i.id);
        info.append(el('p','Pickup · '+i.terms.quantity+' '+i.terms.unit+' · '+(slot?.at?new Date(slot.at).toLocaleString():'Check assignment')));
      }
      if(!local&&state.peers.includes(id)&&can('sync'))info.append(button('Refresh '+id,()=>send({action:'sync',peer:id}),'sync'));
    }
    for(const id of Object.keys(anchors)){
      const pin=button(id,()=>show(id));pin.className='pin-'+id;canvas.append(pin);
    }
    const others=[state.node,...state.peers].filter(id=>!Object.hasOwn(anchors,id));
    if(others.length){
      map.append(el('p','No mapped location'));
      for(const id of others)map.append(button(id,()=>show(id)));
    }
    map.ontoggle=()=>{if(map.open)show(state.node);};
  }
  if(!can('live-review'))return;
  const source=section('Review Google Sheets or Airtable inventory');
  const provider=field(source,'Source',[['google','Google Sheets · Food'],['airtable','Airtable · mapped table']]);
  const preview=el('div');
  provider.onchange=()=>preview.replaceChildren();
  source.append(el('p','Read a complete snapshot. New lots stay private. Missing rows can withdraw earlier lots.'),button('Check for changes',async()=>{
    const selected=provider.value;
    preview.textContent='Reading…';
    try{
      const data=await api({action:'live-review',provider:selected});
      if(provider.value!==selected)return;
      preview.replaceChildren(el('p',data.changed?'Changes detected':'Same terms · refresh observation time'));
      preview.append(el('pre',data.changes.map(c=>c.action+' · '+c.sourceId).join('\n')+'\n'+data.offers.map(o=>
        [o.sourceId,o.category,o.quantity,o.unit,o.zone,new Date(o.availableFrom).toISOString(),new Date(o.availableUntil).toISOString()].join(' · ')).join('\n')));
      preview.append(button('Apply reviewed private snapshot',()=>send({action:'live-review',provider:selected,review:data.review}),'live-review'));
    }catch{preview.textContent='Check the read-only connection and Food columns. No inventory applied.';}
  },'live-review'),preview);
}
