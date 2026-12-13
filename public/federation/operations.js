export function operations({api,button,el,can,send}){
  let timer,checking=false,enabled=false,stopped=false;
  const root=el('details'),alerts=el('div'),preview=el('div');
  const title=el('summary','Food pilot · spreadsheet and reminders');
  root.append(title);
  alerts.setAttribute('role','status');
  const toggle=button('Start reminders',()=>{
    enabled=!enabled;
    toggle.textContent=enabled?'Stop reminders':'Start reminders';
    title.textContent='Food pilot · spreadsheet and reminders';
    alerts.textContent=enabled?'Checking…':'Reminders off';
    if(enabled) check();
  });
  root.append(el('p','Checks local stock and cached partner offers every minute while unlocked. Starting reminders also submits changed digests to the node mailbox if configured.'),toggle,alerts,preview);
  async function check(){
    if(checking||stopped)return;
    checking=true;
    try{
      if(enabled){
        try{
          const items=await api({action:'food-alerts'});
          if(enabled&&!stopped){
            alerts.textContent=items.join('\n')||'No current alerts';
            title.textContent='Food pilot · spreadsheet and reminders · '+items.length+' alerts';
          }
        }catch{if(enabled)alerts.textContent='Reminder check failed. Check node mail settings.';}
      }
      if(stopped)return;
      const data=await api({action:'sheet-preview'});
      if(stopped)return;
      if(preview.dataset.review===data.review && data.review && preview.childElementCount>1)return;
      preview.dataset.review=data.review??'';
      preview.replaceChildren();
      if(data.missing||data.alreadyApplied){
        preview.textContent=data.missing?'Place food.csv beside node.json to link a sheet.':'Spreadsheet up to date.';
        return;
      }
      const rows=data.changes.map(c=>c.action+' · '+c.sourceId);
      preview.append(el('h3','Review full inventory snapshot'),el('p','Omitted rows may be withdrawn. Check quantities, times and audiences.'),
        el('pre',rows.join('\n')+'\n'+data.offers.map(o=>[o.sourceId,o.quantity,o.unit,o.category,o.zone,
          new Date(o.availableFrom).toISOString(),new Date(o.availableUntil).toISOString(),o.audience.peers[0]??'Private'].join(' · ')).join('\n')));
      preview.append(button('Apply reviewed snapshot',async()=>{
        if(!stopped && await send({action:'sheet-apply',review:data.review}))check();
      },'sheet-apply'));
    }catch{preview.textContent='Cannot preview food.csv. Check columns, timestamp, partner and expiry.';}
    finally{checking=false;}
  }
  if(can('sheet-preview')){
    root.append(button('Check sheet now',check));
    timer=setInterval(check,60000);
    check();
  }
  return {root,stop(){stopped=true;clearInterval(timer);root.remove();}};
}

export function correctionForms(root,state,{el,field,send}){
  if(!state.deliveries?.length)return;
  const box=el('details');
  box.append(el('summary','Reconcile reported deliveries'),el('p','Corrections change local impact totals only. Resolve differences with the supplier before closing the handoff.'));
  for(const row of state.deliveries){
    const form=el('form');
    box.append(el('p',row.supplier+' · '+row.received+' of '+row.quantity+' '+row.unit+' · '+row.status+' · '+row.id),form);
    for(const entry of row.history??[])box.append(el('p','Revision '+entry.version+' · '+entry.before+' → '+entry.received+' '+row.unit+' · '+entry.reason,'muted'));
    const received=field(form,'Received','number',row.received,{min:0,max:row.collected??row.quantity});
    const shortage=field(form,'Applied to shortage','number',row.shortage,{min:0,max:row.collected??row.quantity});
    const diverted=field(form,'Diverted from waste',[['no','No or unknown'],['yes','Yes']],row.diverted?'yes':'no');
    const reason=field(form,'Reason',['shortage','damage','measurement','correction'].map(r=>[r,r]));
    const save=el('button','Record correction');save.dataset.permission='food-correct';form.append(save);
    form.onsubmit=e=>{
      e.preventDefault();
      send({action:'food-correct',id:row.id,version:row.version,received:Number(received.value),
        shortage:Number(shortage.value),diverted:diverted.value==='yes',reason:reason.value});
    };
  }
  root.append(box);
}
