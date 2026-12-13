const header='reference,category,quantity,zone,expires,storage,weekly';
export function readDonations(text,existing=[]){
  const seen=new Set(existing.map(d=>d.id));
  const [first,...lines]=text.trim().split(/\r?\n/);
  if(first!==header || !lines.length || lines.length>50) throw Error('Use the exact header and 1–50 rows.');
  return lines.map((line,i)=>{
    const parts=line.split(',').map(v=>v.trim());
    const [reference,category,count,zone,iso,storage,weekly]=parts;
    if(parts.length!==7 || !/^\d+$/.test(count) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(iso) ||
       !Number.isFinite(Date.parse(iso)) || !['yes','no'].includes(weekly)) throw Error('Check CSV line '+(i+2));
    if(!/^[A-Za-z0-9_-]{1,48}$/.test(reference)||seen.has(reference))
      throw Error('Invalid or duplicate reference on line '+(i+2));
    seen.add(reference);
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
  }).sort((a,b)=>Number(b.availableUntil<=now+86400000)-Number(a.availableUntil<=now+86400000)||Number(!!b.trip)-Number(!!a.trip)||a.availableUntil-b.availableUntil||b.quantity-a.quantity);
}

export function download(filename,text,type){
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
  const areas=field(form,'Areas separated by commas (e.g. ZIP:94501, Alameda:West)','text',state.profile?.areas.join(', ')??'Alameda');
  const hours=field(form,'Operating hours','text',state.profile?.hours??'',{placeholder:'Mon–Fri 9am–4pm',maxLength:100});
  const save=el('button','Save profile');save.dataset.permission='desk-profile';form.append(save);
  form.onsubmit=e=>{
    e.preventDefault();
    send({action:'desk-profile',areas:areas.value.split(',').map(a=>a.trim().replace(/^(\d{5})(?=:|$)/,'ZIP:$1').replace(/\s+/g,'_')),hours:hours.value});
  };
  box.append(button('Download partner invitation',async()=>{
    const card=await send({action:'desk-invite'});
    if(card) download('partner.json',JSON.stringify(card,null,2),'application/json');
  },'desk-invite'),el('p','Signed invitation · valid for one day. Verify the fingerprint separately before trusting a partner.','muted'));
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
  const allergens=field(form,'Reported allergens (unknown if blank)','text','',{required:false,maxLength:120});
  const restrictions=field(form,'Receiving restrictions','text','',{required:false,maxLength:120});
  const repeat=field(form,'Repeat',[['no','Once'],['yes','Weekly template']]);
  const save=el('button','Receive donation');save.dataset.permission='food-intake';form.append(save);
  form.onsubmit=e=>{
    e.preventDefault();
    send({action:'food-intake',rows:[{reference:ref.value,category:category.value,quantity:Number(amount.value),
      zone:zone.value,expires:Date.parse(expires.value),storage:storage.value,allergens:allergens.value,restrictions:restrictions.value,weekly:repeat.value==='yes'}]});
  };
  const fields={ref,category,amount,zone,expires,storage,repeat,allergens,restrictions};
  const draft=donationDraft(state);
  const info=el('p','','muted');
  box.append(info);
  const saved=draft.read();
  const controls=el('div');
  if(saved){
    info.textContent='A draft from this tab is available for up to 8 hours.';
    controls.append(button('Restore draft',()=>{
      for(const [key,input] of Object.entries(fields))input.value=saved[key]??'';
      info.textContent='Review the expiry and reference before submitting.';
    }),button('Discard draft',()=>{
      draft.clear();controls.replaceChildren();form.reset();info.textContent='Draft discarded.';
    }));
    box.append(controls);
  }
  form.oninput=()=>{
    controls.replaceChildren();
    info.textContent=draft.save(Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value])))?
      'Draft saved in this tab. Refresh to recover.':'Draft storage unavailable. Keep this tab open.';
  };
  for(const {d,lot,key,due} of weeklyTemplates(state,true)){
    const schedule=el('form');
    const when=field(schedule,'Next review','datetime-local',localTime(due));
    const mode=field(schedule,'Weekly reminder',[['active','Active'],['paused','Paused']],d.paused?'paused':'active');
    const apply=el('button','Update schedule');apply.dataset.permission='food-schedule';schedule.append(apply);
    schedule.onsubmit=e=>{e.preventDefault();send({action:'food-schedule',reference:d.id,due,version:d.version??0,nextDue:Date.parse(when.value),paused:mode.value==='paused'});};
    if(d.paused){box.append(el('p',d.id+' · Paused · '+key),schedule);continue;}
    box.append(el('p',(due<=now()?'Due for review · ':'Next review · ')+new Date(due).toLocaleString()),
      button('Repeat '+d.id+' · '+key,()=>{
        ref.value='';category.value=lot.category;amount.value=lot.quantity;zone.value=lot.zone;
        allergens.value='';restrictions.value='';storage.value=d.storage;repeat.value='yes';expires.value='';form.oninput();ref.focus();
      }),button('Skip this review',()=>send({action:'food-skip',reference:d.id,due}),'food-skip'),schedule);
  }
  const csv=el('textarea'),preview=el('pre');
  csv.placeholder=header;csv.setAttribute('aria-label','Donation CSV');
  const commit=button('Receive reviewed rows',()=>send({action:'food-intake',rows}),'food-intake');
  let rows=[];
  csv.oninput=()=>{rows=[];commit.hidden=true;preview.textContent='';};
  commit.hidden=true;
  box.append(el('h3','Paste CSV · up to 50 donations'),el('code',header),
    button('Download CSV template',()=>download('food-intake.csv',header+'\r\n','text/csv')),csv,button('Preview rows',()=>{
    try{
      rows=readDonations(csv.value,state.food.donations);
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

export function donationDraft(state,storage){
  const key=JSON.stringify(['food-draft-v1',state.node,state.staff?.id]);
  function clear(){try{(storage??sessionStorage).removeItem(key);}catch{}}
  return {clear,save(values){
    try{
      (storage??sessionStorage).setItem(key,JSON.stringify({values,until:Date.now()+8*3600000}));
      return true;
    }catch{return false;}
  },read(){
    try{
      const saved=JSON.parse((storage??sessionStorage).getItem(key));
      if(saved?.until>Date.now()&&!state.food.donations.some(d=>d.id===saved.values.ref))return saved.values;
    }catch{}
    clear();
  }};
}

export function weeklyTemplates(state,includePaused=false){
  const lots=new Map(state.ownOffers.map(o=>[o.id,o]));
  const templates=new Map();
  for(const d of state.food?.donations??[]){
    const lot=lots.get(d.offerId);
    if(!d.weekly||!lot)continue;
    const key=[lot.category,lot.zone,d.storage].join('/');
    const due=d.nextDue??(d.receivedAt??lot.availableFrom)+7*86400000;
    if(!templates.has(key)||(templates.get(key).d.receivedAt??templates.get(key).lot.availableFrom)<=(d.receivedAt??lot.availableFrom))templates.set(key,{key,d,lot,due});
  }
  return [...templates.values()].filter(t=>includePaused||!t.d.paused).sort((a,b)=>a.due-b.due);
}

export function previousMonth(key){
  if(!/^\d{4}-\d{2}$/.test(key))return;
  const date=new Date(key+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()-1);
  return date.toISOString().slice(0,7);
}

export function renderReport(root,report,{el,button,field},months={}){
  const box=el('details'), output=el('div',undefined,'impact-print');
  box.append(el('summary','Food impact · '+report.deliveries+' verified volunteer deliveries'));
  const period=field(box,'Delivery month (UTC)',[['all','All time'],...Object.keys(months).sort().reverse().map(k=>[k,k])],'all');
  const rate=field(box,'Optional estimated value per received kg (USD)','number','',{min:0,max:100000,step:0.01,required:false});
  let rows;
  function draw(){
    const key=period.value,current=months[key]??report;
    rows=reportRows(current);
    output.replaceChildren(el('h3','CivicMesh Food · '+(key==='all'?'All time':key+' (UTC)')),
      el('p',current.deliveries+' verified volunteer deliveries. Diversion and shortage relief are self-reported.'));
    const labels={received:'Received',diverted:'Diverted from waste',shortageUnits:'Applied to shortages',volunteer_time:'Volunteer time'};
    for(const [metric,unit,value] of rows.slice(2)) output.append(el('p',labels[metric]+' · '+value+' '+unit));
    const previous=previousMonth(key);
    if(previous){
      const count=months[previous]?.deliveries??0;
      output.append(el('p',previous+' · '+count+' verified deliveries. Change this month · '+(current.deliveries-count)));
      rows.push(['previous_month_deliveries','count',count],['delivery_change','count',current.deliveries-count]);
    }
    if(Number(rate.value)>0&&rate.checkValidity()){
      const usd=((current.received.kg??0)*Number(rate.value)).toFixed(2);
      rows.push(['estimate_rate','USD/kg',Number(rate.value)],['estimated_value','USD',usd]);
      output.append(el('p','Estimated value · $'+usd+' at $'+rate.value+' per received kg. Excludes meals and boxes.'));
    }
  }
  period.onchange=rate.oninput=draw;draw();
  box.append(output,button('Export impact CSV',()=>download('food-impact-'+period.value+'.csv',rows.map(r=>r.join(',')).join('\r\n'),'text/csv')),
    button('Print impact report',()=>window.print()));
  root.append(box);
}
