const title=value=>value[0].toUpperCase()+value.slice(1);
const iso=ms=>ms===undefined?'':new Date(ms).toISOString();
const labels={
  profile:'Plugin',label:'Resource',unit:'Unit',direction:'Direction',elapsed:'Past deadline',
  noReport:'No signed report',signedShortfalls:'Signed shortfalls',localCounts:'Local counts',
  localShortfalls:'Local shortfalls',requestedUnits:'Requested',committedUnits:'Committed',
  fulfilledUnits:'Fulfilled',countedUnits:'Local count',signedUnits:'Signed count',signedMissingUnits:'Signed gap',
  localMissingUnits:'Local gap',onTime:'Done on time'
};
function cell(value){
  if(typeof value==='number')return String(value);
  const text=String(value??'');
  // Labels can come from locally installed profile packages.
  return '"'+(/^\s*[=+@-]|^[\t\r\n]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}
export function reportCSV(report){
  const {filters,totals,plugins,resources}=report;
  const fields=['row','scope','snapshotUTC','fromInclusiveUTC','untilExclusiveUTC','profile','direction','category','label','unit',
    ...Object.keys(totals).filter(k=>k!=='tasks'),
    'requestedUnits','committedUnits','fulfilledUnits','signedUnits','signedMissingUnits','countedUnits','localMissingUnits'];
  const taskKeys=Object.keys(totals.tasks??{});
  const rows=[[...fields,...taskKeys.map(k=>'tasks_'+k)]];
  function add(row,data){
    const merged={row,scope:report.scope,snapshotUTC:iso(report.at),fromInclusiveUTC:iso(filters.from),
      untilExclusiveUTC:iso(filters.until),profile:filters.profile??'all',direction:filters.direction,...data};
    rows.push([...fields.map(k=>merged[k]),...taskKeys.map(k=>data.tasks?.[k])]);
  }
  add('total',totals);
  for(const p of plugins)add('plugin',p);
  for(const r of resources)add('resource',r);
  return rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}

function download(report,type){
  const json=type==='json';
  const blob=new Blob([json?JSON.stringify(report,null,2):reportCSV(report)],{type:json?'application/json':'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=['civicmesh',report.scope,report.filters.profile??'all',report.filters.direction,report.at].join('-')+'.'+type;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function display(box,report,el){
  const {totals,plugins,resources}=report;
  const downloads=el('div',undefined,'report-actions');
  for(const type of ['csv','json']){
    const button=el('button','Download '+type.toUpperCase());
    button.type='button';
    button.onclick=()=>download(report,type);
    downloads.append(button);
  }
  box.append(downloads);
  if(!totals.requests&&!totals.tasks?.total)box.append(el('p','No matching activity. Try a wider date range.'));
  const stats=el('div',undefined,'report-stats');
  for(const key of ['requests','fulfilled','uncertain','disputed','signedShortfalls','localShortfalls']){
    if(totals[key]===undefined)continue;
    const item=el('div');
    item.append(el('strong',totals[key]),el('span',labels[key]??title(key)));
    stats.append(item);
  }
  box.append(stats);
  function table(heading,keys,rows){
    const wrap=el('div',undefined,'report-scroll'),table=el('table'),head=el('thead'),body=el('tbody');
    wrap.tabIndex=0;
    wrap.setAttribute('role','region');
    wrap.setAttribute('aria-label',heading);
    const header=el('tr');
    for(const key of keys){
      const th=el('th',labels[key]??title(key));
      th.scope='col';
      header.append(th);
    }
    head.append(header);
    for(const row of rows){
      const tr=el('tr');
      for(const key of keys){
        const value=row[key];
        const td=el(key===keys[0]?'th':'td',key==='profile'?title(value):value??'—');
        if(key===keys[0])td.scope='row';
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(el('caption',heading),head,body);
    wrap.append(table);
    box.append(wrap);
  }
  const breakdown=plugins.length>1?[...plugins,{profile:'Overall',...totals}]:plugins;
  table('Current handoff status',['profile','requests','draft','proposed','held','committed','fulfilled',
    'uncertain','expired','rejected','canceled','elapsed'],breakdown);
  box.append(el('p','Past deadline overlaps draft, proposal or hold status. Check the owner before replacing a request.'));
  table('Signed outcomes',['profile','collected','received','missed','accepted','declined','resolved',
    'noReport','disputed','signedShortfalls'],breakdown);
  box.append(el('p','Each outcome counts once per request. Collection and receipt can both apply. Disputed evidence is shown separately. Acceptance does not prove service.'));
  if(totals.localCounts!==undefined)table('Local resource checks',['profile','blocked','localCounts','localShortfalls'],breakdown);
  if(resources.length){
    const keys=['label','profile','direction','unit','requestedUnits','committedUnits','fulfilledUnits','signedUnits','signedMissingUnits'];
    if(totals.localCounts!==undefined)keys.push('countedUnits','localMissingUnits');
    table('Quantities by resource',keys,resources);
    box.append(el('p','Gaps compare recorded counts with the corresponding requests. Signed counts use undisputed collection, receipt or acceptance reports. A dash means no applicable count. Keep signed and local counts separate.'));
  }
  if(totals.tasks){
    table('Staff follow-ups',['profile','total','open','waiting','overdue','done','onTime','canceled'],
      breakdown.map(p=>({profile:p.profile,...p.tasks})));
    box.append(el('p','Overdue includes open and waiting tasks. A shared task counts for each relevant plugin and once overall.'));
  }
}

export function renderReports(root,{el,profiles,load,grant=false}){
  const shell=el('div',undefined,'reports wide'),form=el('form'),box=el('div'),status=el('p');
  root.append(shell);
  if(!grant)shell.append(el('h2','Operational reports'));
  shell.append(el('p',grant?'Only this grant’s outgoing activity and local signed reports are included.':
    'All ten plugins on this node. Follow-ups apply to outgoing work and use their current due date.'),
    el('p','Filter by the start of the service window. Both dates are inclusive in local time. Leave blank for all dates.'),form,status,box);
  status.setAttribute('role','status');
  function field(label,choices){
    const wrap=el('label',label),input=el(choices?'select':'input');
    if(choices)for(const [id,name] of choices){
      const option=el('option',name);
      option.value=id;
      input.append(option);
    }else input.type='date';
    wrap.append(input);
    form.append(wrap);
    return input;
  }
  const profile=!grant&&field('Plugin',[['','All plugins'],...profiles.map(p=>[p.id,title(p.id)])]);
  const direction=!grant&&field('Handoffs',[['both','Both directions'],['outgoing','Outgoing'],['incoming','Incoming']]);
  const first=field('From'),last=field('Through');
  const run=el('button','Run report');
  form.append(run);
  let serial=0;
  form.oninput=()=>{
    serial++;
    run.disabled=false;
    box.replaceChildren();
    status.textContent='Run the report to apply these filters.';
  };
  async function generate(){
    const request=++serial;
    box.replaceChildren();
    const filters={direction:grant?'outgoing':direction.value};
    if(grant)filters.profile=profiles[0].id;
    else if(profile.value)filters.profile=profile.value;
    if(first.value)filters.from=Date.parse(first.value+'T00:00');
    if(last.value){
      const end=new Date(last.value+'T00:00');
      end.setDate(end.getDate()+1);
      filters.until=end.getTime();
    }
    if(first.value&&last.value&&filters.until<=filters.from){
      status.textContent='Choose an end date on or after the start date.';
      return;
    }
    status.textContent='Reading local records…';
    run.disabled=true;
    try{
      const report=await load(filters);
      if(request!==serial)return;
      display(box,report,el);
      status.textContent='Snapshot · '+new Date(report.at).toLocaleString()+' · Run again for changes.';
    }catch(error){
      if(request===serial)status.textContent=error.message;
    }finally{
      if(request===serial)run.disabled=false;
    }
  }
  form.onsubmit=e=>{e.preventDefault();return generate();};
  if(grant)return generate();
}
