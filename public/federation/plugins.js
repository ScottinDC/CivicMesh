import {renderUpdates} from './community.js';

const title=id=>id[0].toUpperCase()+id.slice(1);
const scopeNames={search:'Find offers',sync:'Refresh partners',activity:'Read own activity',draft:'Draft requests',
  status:'Check owner status',coordinate:'Send and commit approved requests',report:'Sign reports and corrections',
  workflow:'Manage local resource checks',preview:'Preview offers',slot:'Claim Food pickups'};
const presets={
  observer:['search','activity'],
  requester:['search','sync','activity','draft','status','coordinate','report','workflow'],
  supplier:['preview']
};

export function renderPlugins(root,state,{el,button,can,date,api,run,current,notice,focus,openPartners}){
  const {staff,enabledProfiles,scopes,grants}=state.plugins;
  const admin=can('plugin-grant');
  const launch=el('div');
  const grid=el('div',undefined,'plugin-grid');
  root.append(el('h2',admin?'Plugin management':'My plugins'),launch,grid);
  if(admin)root.insertBefore(el('p','Choose a plugin, assign access and open it here. Pausing a plugin suspends companion access. Staff can still reconcile handoffs on this desk.','muted'),launch);
  function field(form,text,type,value,attributes={}){
    const label=el('label',text), input=el(Array.isArray(type)?'select':'input');
    if(Array.isArray(type))for(const [key,name] of type){
      const option=el('option',name);option.value=key;input.append(option);
    }
    else input.type=type;
    Object.assign(input,attributes);
    if(value!==undefined)input.value=value;
    label.append(input);form.append(label);
    return input;
  }
  async function open(g){
    const host=el('div');
    const close=button('Return to desk',()=>run({action:'state'}));
    launch.replaceChildren(close,host);
    grid.hidden=true;
    try{
      const {mountApp}=await import('./plugin-ui.js');
      const {app}=await import('./plugins/'+g.profile+'.js');
      if(!current()||!host.isConnected)return;
      const shadow=host.attachShadow({mode:'open'});
      shadow.innerHTML='<link rel="stylesheet" href="/plugin.css"><div><header><div><strong id="brand"></strong><nav aria-label="Plugin"></nav><span id="node"></span></div></header><main><section id="intro"><div><h1></h1><p id="note"></p></div><svg viewBox="0 0 270 130" aria-hidden="true"></svg></section><p id="status" role="status"></p><div id="panel"></div></main></div>';
      shadow.lastElementChild.className=app.id;
      focus(close);
      await mountApp(shadow,app,async(action,input)=>{
        if(!current()||!host.isConnected)throw Error('Reopen the plugin');
        return {result:await api({action:'plugin-call',id:g.id,request:{action,input}})};
      });
    }catch{if(current())notice('Could not open the plugin. Refresh the desk and check the assignment.',true);}
  }
  function accessForm(card,p){
    const form=el('form',undefined,'plugin-form');
    const account=field(form,'Access for',[...staff.filter(s=>s.active).map(s=>[s.id,s.name+' · '+s.role]),
      ['external','Standalone client · issue a secret']],state.staff.id);
    const preset=field(form,'Start with',[['observer','Read only'],['requester','Coordinate requests'],['supplier','Offer preview']]);
    if(!state.peers.length)preset.value='supplier';
    const permissions=el('fieldset');permissions.append(el('legend','Permissions'));form.append(permissions);
    const choices=scopes.filter(s=>s!=='slot'||p.id==='food').map(s=>[s,field(permissions,scopeNames[s],'checkbox')]);
    function reset(){
      const viewer=staff.find(s=>s.id===account.value)?.role==='viewer';
      if(viewer)preset.value=state.peers.length?'observer':'supplier';
      preset.disabled=viewer;
      for(const [scope,input] of choices){
        input.disabled=viewer&&!['search','activity','preview'].includes(scope);
        input.checked=presets[preset.value].includes(scope);
      }
    }
    account.onchange=preset.onchange=reset;
    reset();
    const peers=el('fieldset');peers.append(el('legend','Permitted partners'));form.append(peers);
    const partners=state.peers.map(id=>[id,field(peers,(state.peerNames[id]??id)+' · '+id,'checkbox')]);
    if(!partners.length)peers.append(el('p','Add a trusted partner first, or use private preview.'));
    const days=field(form,'Days of access (1–30)','number',7,{min:1,max:30,required:true});
    const submit=el('button','Review access');submit.dataset.permission='plugin-grant';
    form.append(submit);
    form.onsubmit=e=>{
      e.preventDefault();
      const selected=list=>list.filter(([,n])=>n.checked&&!n.disabled).map(([s])=>s);
      const c={action:'plugin-grant',profile:p.id,scopes:selected(choices),peers:selected(partners),days:Number(days.value)};
      if(c.scopes.includes('workflow')&&!c.scopes.includes('activity'))
        return notice('Select Read own activity to manage resource checks.',true);
      if(account.value!=='external')c.staffId=account.value;
      if(!confirm('Grant '+title(p.id)+' to '+account.selectedOptions[0].textContent+' for '+c.days+' days?\n'+
        c.scopes.map(s=>scopeNames[s]).join(', ')+'\nPartners: '+(c.peers.join(', ')||'None')))return;
      run(c);
    };
    const setup=el('details');
    setup.append(el('summary','Assign access'),form);
    card.append(setup);
  }

  for(const p of state.catalog){
    const assigned=grants.filter(g=>g.profile===p.id);
    if(!admin&&!assigned.some(g=>g.launch))continue;
    const card=el('article',undefined,'plugin-row');
    const head=el('div',undefined,'actions');
    head.append(el('h3',title(p.id)));
    card.append(head);grid.append(card);
    for(const g of assigned.filter(g=>g.launch))head.append(button('Open '+title(p.id),()=>open(g)));
    if(!admin)continue;
    const on=enabledProfiles.includes(p.id);
    const version=state.updates.rows.find(r=>r.id===p.id);
    const records=[...state.intents,...state.reservations].filter(i=>p.resources.some(r=>r.category===i.terms.category&&r.unit===i.terms.unit));
    const pending=records.filter(i=>['held','proposed','uncertain'].includes(i.status)||i.pendingAction||
      i.status==='draft'&&i.terms.requestUntil>state.now);
    const allowed=[...new Set(assigned.filter(g=>g.available).flatMap(g=>g.peers))];
    const fresh=allowed.filter(id=>state.availability.some(a=>a.owner===id&&a.trusted&&!a.stale&&a.validUntil>state.now)
      &&!state.syncHealth.some(h=>h.id===id&&!h.ok));
    head.append(el('span',on?'Enabled':'Paused','badge'));
    card.append(el('p',assigned.filter(g=>g.available).length+' active grants · '+pending.length+' pending requests · '+
      (allowed.length?fresh.length+' of '+allowed.length+' partners current':'No active partners')),
      el('small','Profile v'+p.version+' · '+(version?.version??'Bundled')+(version?.staged?' · Update staged':'')));
    const details=el('details');details.append(el('summary','Manage '+title(p.id)));
    card.append(details);
    const status=button(on?'Pause access':'Enable access',()=>{
      if(confirm((on?'Pause companion access to ':'Restore unexpired access to ')+title(p.id)+'? Existing reservations stay in place.'))
        run({action:'plugin-toggle',profile:p.id,enabled:!on});
    },'plugin-toggle');
    status.className='secondary';
    details.append(status,button('Trusted partners',openPartners));
    for(const id of allowed){
      const h=state.syncHealth.find(h=>h.id===id);
      details.append(el('p',id+' · '+(fresh.includes(id)?'Current':h&&!h.ok?'Last refresh failed':'Refresh needed')+(h?' · '+date(h.at):'')));
      if(state.peers.includes(id))details.append(button('Refresh '+id,()=>run({action:'sync',peer:id}),'sync'));
    }
    for(const g of assigned){
      const label=g.staffId?(staff.find(s=>s.id===g.staffId)?.name??'Inactive staff'):'Standalone client';
      const box=el('div',undefined,'plugin-access');
      box.append(el('strong',label+' · '+(g.available?'Active':g.expiresAt<=state.now?'Expired':'Suspended')),
        el('small',g.id+' · Policy v'+g.policyVersion+' · Expires '+date(g.expiresAt)),
        el('p',g.scopes.map(s=>scopeNames[s]).join(', ')),el('p','Partners · '+(g.peers.join(', ')||'None')));
      if(on){
        const days=field(box,'Renew from today (1–30 days)','number',7,{min:1,max:30,required:true});
        box.append(button(g.staffId?'Renew assignment':'Renew and rotate secret',()=>{
          if(days.reportValidity()&&confirm('Renew '+label+' for '+days.value+' days? '+(g.staffId?'Permissions stay the same.':'The previous token will stop working immediately.')))
            run({action:'plugin-renew',id:g.id,days:Number(days.value),revision:g.revision});
        },'plugin-renew'));
      }
      const revoke=button('Revoke access',()=>{
        if(confirm('Revoke '+label+' for '+title(p.id)+'? A new grant starts with an empty activity list.'))
          run({action:'plugin-revoke',id:g.id});
      },'plugin-revoke');
      revoke.className='secondary';
      box.append(revoke);details.append(box);
    }
    if(on)accessForm(details,p);
    if(on&&assigned.length)details.append(el('small','Renewal keeps the current permissions and history. Revoke and reassign to change the permissions or partner list.'));
    for(const i of pending)details.append(el('p',i.status+' · '+i.terms.category+' · '+i.id,'reference'));
    details.append(button('Download activity and audit',async()=>{
      try{
        const result=await api({action:'plugin-export',profile:p.id});
        if(!current())return;
        const link=el('a');
        const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
        link.href=url;link.download=p.id+'-activity.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }catch{if(current())notice('Export failed. Refresh your session.',true);}
    },'plugin-export'));
    renderUpdates(details,state,p,{el,button,field,send:run});
  }
}

export function showPluginToken(root,token,{el,button,focus}){
  const box=el('div',undefined,'plugin-access');
  const secret=el('input');
  secret.type='password';secret.readOnly=true;secret.autocomplete='off';secret.value=token;
  secret.setAttribute('aria-label','One-time plugin credential');
  const reveal=button('Show credential',()=>{
    secret.type=secret.type==='password'?'text':'password';
    reveal.textContent=secret.type==='password'?'Show credential':'Hide credential';
  });
  box.append(el('p','Save this standalone credential privately now. It disappears on refresh or lock.'),secret,reveal,
    button('Dismiss',()=>{secret.value='';box.remove();}));
  root.prepend(box);
  focus(secret);
}

export function renderReviews(root,rows,{el,button,run,date}){
  root.append(el('h2','Receipt review'),el('p','Review reported differences with the issuer. A local decision preserves signed reports and stock.'));
  if(!rows.length)root.append(el('p','No discrepancies to review.','muted'));
  for(const row of rows){
    const card=el('details');
    const t=row.terms;
    card.append(el('summary',t.category+' · '+t.supplier+' → '+t.requester+' · '+(row.pending?'Review needed':'Reviewed')),
      el('p',row.id+' · Reserved '+t.quantity+' '+t.unit,'reference'));
    if(row.changed)card.append(el('p','Evidence changed since the last decision.','warning'));
    for(const h of row.history)card.append(el('p',h.issuer+' · '+h.outcome+' · '+h.quantity+' '+h.unit+' · '+date(h.observedAt)+
      (h.reason?' · '+h.reason:'')+(h.current?'':' · corrected')),el('small',h.eventId+(h.corrects?' corrects '+h.corrects:''),'reference'));
    if(row.review)card.append(el('p',row.review.decision.replaceAll('_',' ')+' · '+date(row.review.at)));
    if(row.pending){
      for(const [decision,label] of [['needs_partner','Await partner review'],['confirmed_difference','Confirm reported difference'],['correction_verified','Verify correction']]){
        if(decision==='correction_verified'&&(row.disputed||!row.history.some(h=>h.corrects)))continue;
        card.append(button(label,()=>{
          if(confirm(label+' for '+row.id+'? This records a local review only.'))
            run({action:'receipt-review',id:row.id,evidence:row.evidence,decision});
        },'receipt-review'));
      }
    }
    root.append(card);
  }
}
