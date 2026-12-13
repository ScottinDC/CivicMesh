const header='reference,category,quantity,zone,expires,storage,weekly';
export function readDonations(text){
  const [first,...lines]=text.trim().split(/\r?\n/);
  if(first!==header || !lines.length || lines.length>50) throw Error('Use the exact header and 1–50 rows.');
  return lines.map((line,i)=>{
    const parts=line.split(',').map(v=>v.trim());
    const [reference,category,count,zone,iso,storage,weekly]=parts;
    if(parts.length!==7 || !/^\d+$/.test(count) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(iso) ||
       !Number.isFinite(Date.parse(iso)) || !['yes','no'].includes(weekly)) throw Error('Check CSV line '+(i+2));
    return {reference,category,quantity:Number(count),zone,expires:Date.parse(iso),storage,weekly:weekly==='yes'};
  });
}

export function recommendations(state,gap,now){
  const offers=state.availability.filter(s=>s.trusted&&!s.stale&&s.validUntil>now)
    .flatMap(s=>s.offers.filter(o=>o.zone===gap.zone&&o.remaining>0&&o.availableUntil>Math.max(o.availableFrom,now))
      .map(o=>({...o,peer:s.owner,deadline:s.validUntil})));
  const trips=offers.filter(o=>o.category==='mobility:delivery'&&o.unit==='parcel');
  return offers.filter(o=>o.category===gap.category&&o.unit===gap.unit).map(o=>{
    const trip=trips.find(t=>Math.max(now,o.availableFrom,t.availableFrom)<Math.min(o.availableUntil,t.availableUntil));
    return {...o,trip,quantity:Math.min(gap.missing,o.remaining)};
  }).sort((a,b)=>Number(!!b.trip)-Number(!!a.trip)||a.availableUntil-b.availableUntil||b.quantity-a.quantity);
}

function download(filename,text,type){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([text],{type}));
  link.download=filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

export function renderProfile(root,state,{el,button,field,can,send}){
  if(state.profile) root.append(el('p',state.profile.areas.join(' · ')+' — '+state.profile.hours));
  if(!can('desk-profile')) return;
  const box=el('details'),form=el('form');
  box.open=!state.profile;
  box.append(el('summary','Organization setup · '+state.organization.name),form);
  const areas=field(form,'Service areas, comma separated','text',state.profile?.areas.join(', ')??'Alameda');
  const hours=field(form,'Operating hours','text',state.profile?.hours??'',{placeholder:'Mon–Fri 9am–4pm',maxLength:100});
  const save=el('button','Save profile');save.dataset.permission='desk-profile';form.append(save);
  form.onsubmit=e=>{
    e.preventDefault();
    send({action:'desk-profile',areas:areas.value.split(',').map(a=>a.trim()),hours:hours.value});
  };
  box.append(button('Download partner invitation',async()=>{
    const card=await send({action:'desk-invite'});
    if(card) download('partner.json',JSON.stringify(card,null,2),'application/json');
  },'desk-invite'),el('p','Signed local invitation · valid for one day. Verify the fingerprint separately before trusting a partner.','muted'));
  root.append(box);
}

export function renderIntake(root,state,{el,button,field,area,resources,now,localTime,send}){
  const box=el('details'), form=el('form');
  box.append(el('summary','Record a donation'),el('p','New lots start private. Use a different reference for each arrival.'),form);
  const ref=field(form,'Reference','text','',{pattern:'[A-Za-z0-9_\\-]{1,48}'});
  const category=field(form,'Food type',resources);
  const amount=field(form,'Quantity','number',1,{min:1,max:100000});
  const zone=area(form,state.profile?.areas[0]??'Alameda');
  const expires=field(form,'Expires','datetime-local',localTime(now()+86400000));
  const storage=field(form,'Storage',[['ambient','Ambient'],['chilled','Chilled'],['frozen','Frozen']]);
  const repeat=field(form,'Repeat',[['no','Once'],['yes','Weekly template']]);
  const save=el('button','Receive donation');save.dataset.permission='food-intake';form.append(save);
  form.onsubmit=e=>{
    e.preventDefault();
    send({action:'food-intake',rows:[{reference:ref.value,category:category.value,quantity:Number(amount.value),
      zone:zone.value,expires:Date.parse(expires.value),storage:storage.value,weekly:repeat.value==='yes'}]});
  };
  const seen=new Set();
  for(const d of [...state.food.donations].reverse()){
    if(!d.weekly) continue;
    const lot=state.ownOffers.find(o=>o.id===d.offerId);
    if(!lot) continue;
    const key=[lot.category,lot.zone,d.storage].join('/');
    if(seen.has(key)) continue;
    seen.add(key);
    box.append(button('Repeat '+d.id+' · '+key,()=>{
      ref.value='';category.value=lot.category;amount.value=lot.quantity;zone.value=lot.zone;
      storage.value=d.storage;repeat.value='yes';expires.value='';ref.focus();
    }));
  }
  const csv=el('textarea'),preview=el('pre');
  csv.placeholder=header;csv.setAttribute('aria-label','Donation CSV');
  const commit=button('Receive reviewed rows',()=>send({action:'food-intake',rows}),'food-intake');
  let rows=[];
  csv.oninput=()=>{rows=[];commit.hidden=true;preview.textContent='';};
  commit.hidden=true;
  box.append(el('h3','Paste CSV · up to 50 donations'),el('code',header),csv,button('Preview rows',()=>{
    try{
      rows=readDonations(csv.value);
      preview.textContent=rows.map(r=>[r.reference,r.quantity,r.category,r.zone,new Date(r.expires).toISOString(),r.storage,r.weekly?'weekly':'once'].join(' · ')).join('\n');
      commit.hidden=false;
    }catch(error){commit.hidden=true;preview.textContent=error.message;}
  }),preview,commit);
  root.append(box);
}

export function reportRows(report){
  const rows=[['metric','unit','value'],['verified_deliveries','count',report.deliveries],
    ['volunteer_time','hours',(report.minutes/60).toFixed(2)]];
  for(const key of ['received','diverted','shortageUnits']){
    for(const [unit,value] of Object.entries(report[key])) rows.push([key,unit,value]);
  }
  return rows;
}

export function renderReport(root,report,{el,button}){
  const box=el('details'),rows=reportRows(report);
  box.append(el('summary','Food impact · '+report.deliveries+' verified volunteer deliveries'),
    el('p','All time · reported quantities on fulfilled volunteer handoffs. Diversion and shortage relief are self-reported.'));
  const labels={received:'Received',diverted:'Diverted from waste',shortageUnits:'Applied to shortages',volunteer_time:'Volunteer time'};
  for(const [metric,unit,value] of rows.slice(2)) box.append(el('p',labels[metric]+' · '+value+' '+unit));
  box.append(button('Export impact CSV',()=>download('food-impact.csv',rows.map(r=>r.join(',')).join('\r\n'),'text/csv')));
  root.append(box);
}
