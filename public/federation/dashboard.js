import { renderReports } from './reports.js';
import { renderPlugins, renderReviews, showPluginToken } from './plugins.js';
import { renderThreads } from './coordination.js';
import {operations} from './operations.js';
import { renderWorkspace, renderAgenda } from './workspace.js';
import {renderStaff} from './staff.js';
import { renderAirtable } from './airtable.js';
import { requestActions, offerUsable } from './dashboard-view.js';
const $ = id => document.getElementById(id);
let token = '', state, busy = false, generation = 0, clockOffset = 0;
const can=action=>state?.permissions?.includes(action);
function enforcePermissions(){document.querySelectorAll('[data-permission]').forEach(b=>b.disabled=busy||!can(b.dataset.permission)||(b.dataset.deadline!==undefined&&Number(b.dataset.deadline)<=now()));}
const draftKeys = new Map();
const now = () => Date.now() + clockOffset;
function el(tag, text, cls) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n; }
function notice(message, error=false){$('notice').textContent=message;$('notice').className=error?'error':'';}
function focus(target){if(!target)return;if(!['INPUT','BUTTON','SELECT','A'].includes(target.tagName))target.tabIndex=-1;target.focus();}
let activeApp = 'food', plan = {};
let tools;
function syncStatus(){
 if(!state)return;
 const offline=globalThis.navigator?.onLine===false;
 $('identity').textContent=(state.organization?.name||state.node)+' · '+state.staff.name+' ('+state.staff.role+') · Last desk refresh '+date(state.now)+(offline?' · Offline. Changes will not replay.':'');
}
globalThis.addEventListener?.('offline',syncStatus);
globalThis.addEventListener?.('online',()=>{syncStatus();if(state)notice('Back online. Refresh to verify any outstanding changes.');});
function clearPlugins(){
 $('reports').replaceChildren();$('reports').hidden=$('reports-link').hidden=true;
 $('plugins').replaceChildren();$('plugins').hidden=$('plugin-link').hidden=true;
 $('receipt-reviews').replaceChildren();$('receipt-reviews').hidden=$('review-link').hidden=true;
}
function lock(){clearPlugins();$('coordination').replaceChildren();$('coordination').hidden=$('threads-link').hidden=true;tools?.stop();tools=undefined;plan={};activeApp='food';$('workspace').replaceChildren();$('agenda').replaceChildren();$('peers').replaceChildren();generation++;busy=false;token='';state=null;draftKeys.clear();$('token').value='';$('desk').hidden=true;$('login').hidden=false;$('lock').hidden=true;for(const id of ['delivery-runs','reservations','intents','connections','review-body','airtable-controls','airtable-mapping','airtable-preview','staff-controls'])$(id).replaceChildren();$('review').close();$('confirm').onclick=null;$('identity').textContent='Your community coordination desk';notice('Desk locked.');focus($('token'));}
async function api(command,g=generation){
 if(g!==generation)throw new Error('Session changed');
 const credential=token;
 const response=await fetch('/dashboard/api',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${credential}`},body:JSON.stringify(command)});
 const body=await response.json();
 // An old 403 must never lock a newer session, nor may old success update it.
 if(g!==generation)throw new Error('Session changed');
 if(!response.ok){if(response.status===403){lock();notice(body.error||'Valid staff credential required',true);}throw new Error(body.error||'Request failed');}
 return body.result;
}
async function refresh(g=generation){
 const result=await api({action:'state'},g);if(g!==generation)return;
 state=result;clockOffset=result.now-Date.now();render();
 const sessionApi=command=>api(command,g);
 const sessionNotice=(...args)=>{if(g===generation)notice(...args);};
 if(can('airtable-connect'))await renderAirtable({api:sessionApi,notice:sessionNotice,isCurrent:()=>g===generation});
 else for(const id of ['airtable-controls','airtable-mapping','airtable-preview'])$(id).replaceChildren();
 if(g!==generation)return;
 await renderStaff({invites:state.invites,api:sessionApi,notice:sessionNotice,isCurrent:()=>g===generation,allowed:can('staff-list'),onCredential:result=>{if(g!==generation||result.account?.id!==state.staff.id)return false;if(result.credential)token=result.credential;return true;}});
 if(g===generation)enforcePermissions();
}
async function run(command){
 if(busy||!can(command.action))return;
 busy=true;const g=generation;enforcePermissions();
 try{
  const result=await api(command,g);if(g!==generation)return;
  await refresh(g);if(g!==generation)return;
  notice(result?.status==='uncertain'?'Outcome uncertain. Check owner status or retry this same request. Do not create a replacement.':'Desk updated. Review the current status below.',result?.status==='uncertain');
  if(result?.token&&['plugin-grant','plugin-renew'].includes(command.action)){
    showPluginToken($('plugins'),result.token,{el,button,focus});
    return;
  }
  if(command.action.startsWith('plugin-')){focus($('plugins'));return;}
  if(command.action==='receipt-review'){focus($('receipt-reviews'));return;}
  const id=result?.id||command.id;
  const card=id&&Array.from(document.querySelectorAll('[data-record-id]')).find(n=>n.dataset.recordId===id);
  focus(card||$(command.action==='sync'?'peers':command.action==='flush'?'outcomes':'notice'));
  return result;
 }catch(e){
  if(g===generation&&command.action==='sync'&&state){
    try{await refresh(g);}catch{}
  }
  if(g===generation){notice(e.message,true);focus($('notice'));}
 }
 finally{if(g===generation){busy=false;expireButtons();enforcePermissions();}}
}
function button(label, fn,permission){const b=el('button',label);b.type='button';if(permission)b.dataset.permission=permission;b.addEventListener('click',fn);return b;}
function date(value){return new Date(value).toLocaleString();}
function terms(t){const box=el('div');box.append(el('p',`${t.quantity} ${t.unit} · ${t.category.replaceAll('_',' ')} · ${t.zone}`),el('p',`${name(t.supplier)} → ${name(t.requester)}`),el('p',`${date(t.availableFrom)} – ${date(t.availableUntil)}`),el('p',`Offer: ${t.offerId} · revision ${t.offerRevision}`,'reference'),el('p',`Request deadline: ${date(t.requestUntil)}`,'muted'),el('p',t.id,'reference'));return box;}
function name(id){return id===state.node?state.organization?.name||id:state.peerNames[id]||id;}
function review(action,record,label){$('review-title').textContent=label;$('review-body').replaceChildren(terms(record.terms));$('review-body').append(el('p',action==='fulfill'?'Confirm only after your organization has received this handoff.':action==='approve-reservation'?'Approval holds capacity temporarily. The requester must commit before the hold expires.':'This action applies only to the exact terms above.'));$('confirm').textContent=label;$('confirm').onclick=()=>{$('review').close();run({action,id:record.id});};$('review').showModal();}
function expireButtons(){document.querySelectorAll('[data-deadline]').forEach(b=>b.disabled=busy||!can('prepare')||Number(b.dataset.deadline)<=now());}
function peerCard(peer){const card=el('article',undefined,'card');const snapshot=state.availability.find(a=>a.owner===peer);card.append(el('h3',name(peer)),el('p',snapshot?`Last signed refresh: ${date(snapshot.issuedAt)} · valid until ${date(snapshot.validUntil)}`:'No shared availability loaded.','muted'),button('Refresh '+name(peer),()=>run({action:'sync',peer}),'sync'));if(snapshot){for(const offer of snapshot.offers){const item=el('div',undefined,'offer');item.append(el('h3',`${offer.remaining} ${offer.unit} · ${offer.category.replaceAll('_',' ')}`),el('p',`${offer.zone} · ${date(offer.availableFrom)} – ${date(offer.availableUntil)}`));const form=el('form');const label=el('label','Quantity');const input=el('input');input.type='number';input.min='1';input.max=String(offer.remaining);input.value='1';input.required=true;label.append(input);const submit=el('button','Prepare draft');submit.dataset.permission='prepare';submit.dataset.deadline=String(offerUsable(snapshot,offer,now())?Math.min(snapshot.validUntil,offer.availableUntil):0);form.append(label,submit);form.onsubmit=async e=>{e.preventDefault();const g=generation,quantity=Number(input.value),keyId=JSON.stringify([peer,offer.id,quantity]);if(!draftKeys.has(keyId))draftKeys.set(keyId,crypto.randomUUID());const result=await run({action:'prepare',peer,offerId:offer.id,quantity,key:draftKeys.get(keyId)});if(g===generation&&result?.id)draftKeys.delete(keyId);};item.append(form,el('small','A draft does not reserve capacity. Refresh expired availability before preparing.'));card.append(item);}if(!snapshot.offers.length)card.append(el('p','No shared offers from this peer.'));}return card;}
function render(){if(!state)return;$('login').hidden=true;$('desk').hidden=false;$('lock').hidden=false;syncStatus();$('flush').dataset.permission='flush';$('refresh').dataset.permission='state';
 if(state.catalog){
   const g=generation;
   renderWorkspace($('workspace'),state,{el,button,now,can,date,activeApp,plan,api:c=>api(c,g),
     select:id=>{if(g===generation&&!busy){activeApp=id;plan={};render();enforcePermissions();}},
     send:command=>{if(g===generation)return run(command);}});
   if(can('sheet-preview')){
     tools??=operations({api:c=>api(c,g),button,el,can,send:c=>{if(g===generation)return run(c);}});
     $('workspace').append(tools.root);
   }else{tools?.stop();tools=undefined;}
   renderAgenda($('agenda'),state,now());
 }
 clearPlugins();
 const session=generation;
 const current=()=>session===generation;
 const send=c=>{if(current())return run(c);};
 if(state.plugins&&(can('plugin-grant')||state.plugins.grants.some(g=>g.launch))){
   $('plugins').hidden=$('plugin-link').hidden=false;
   renderPlugins($('plugins'),state,{el,button,can,date,focus,current,notice,api:c=>api(c,session),run:send,
     openPartners:()=>{
       if(!current()||busy)return;
       if(activeApp!=='food'){activeApp='food';plan={};render();enforcePermissions();}
       const dir=$('partner-directory');
       if(dir){dir.open=true;focus(dir);}
     }});
 }
 if(can('operations-report')){
   $('reports').hidden=$('reports-link').hidden=false;
   renderReports($('reports'),{el,profiles:state.catalog,load:filters=>api({action:'operations-report',...filters},session)});
 }
 if(state.receiptReviews&&can('receipt-review')){
   $('receipt-reviews').hidden=$('review-link').hidden=false;
   renderReviews($('receipt-reviews'),state.receiptReviews,{el,button,run:send,date});
 }
 $('peers').replaceChildren(...state.peers.map(peerCard));renderRuns();
 const threads=$('coordination');
 threads.replaceChildren();
 threads.hidden=$('threads-link').hidden=!can('thread-list');
 if(!threads.hidden){
   const g=generation;
   renderThreads(threads,state,{el,button,date,terms,can,now,
     send:c=>{if(g===generation)return run(c);},
     open:id=>focus([...$('intents').children].find(n=>n.dataset.recordId===id)),
     review:(title,body,command)=>{
       if(g!==generation)return;
       $('review-title').textContent=title;
       $('review-body').replaceChildren(...body);
       $('confirm').textContent=title;
       $('confirm').onclick=()=>{if(g===generation){$('review').close();run(command);}};
       $('review').showModal();
     }});
 }
 for(const [target,records,incoming] of [['intents',state.intents,false],['reservations',state.reservations,true]]){const root=$(target);root.replaceChildren();if(incoming)root.append(el('p', 'Your remaining capacity: '+(state.ownOffers.map(o=>`${o.remaining} ${o.unit} (${o.id}, ${o.visibility}${o.sourceStatus&&o.sourceStatus!=="current"?", "+o.sourceStatus:""})`).join(' · ')||'No local offers.'),'muted'));if(!records.length)root.append(el('p',incoming?'No incoming requests yet.':'No outgoing handoffs yet. Prepare a draft from a peer offer.','muted'));for(const record of [...records].reverse()){const card=el('article',undefined,'card');card.dataset.recordId=record.id;card.append(el('span',record.status==='fulfilled'?'Received':record.status==='draft'&&record.approved?'approved draft':record.status,'badge'),terms(record.terms));const hold=record.holdUntil||record.remote?.holdUntil;if(hold){if(record.status==='held')card.append(el('p',`Hold deadline: ${date(hold)}`));else{const history=el('details');history.append(el('summary','Reservation history'),el('p',`Previous hold deadline: ${date(hold)}`));card.append(history);}}if(record.reason)card.append(el('p',record.reason,'warning'));if(record.status==='uncertain')card.append(el('p',`Last verified owner state: ${record.remote?.status||'none'}. ${record.lastError||''} Retry using this same ID.`,'warning'));const actions=el('div',undefined,'actions');const options=incoming?(record.status==='proposed'?[['approve-reservation','Review & hold capacity']]:[]):requestActions(record,now());for(const [action,label] of options.filter(([action])=>can(action)))actions.append(button(label,()=>action==='status'?run({action,id:record.id}):review(action,record,label)));card.append(actions);root.append(card);}const hidden=state.historyHidden?.[incoming?'reservations':'intents']||0;if(hidden)root.append(el('p',`${hidden} older completed record${hidden===1?'':'s'} omitted from this desk view. Use the operator CLI for full history.`,'muted'));}
 const counts=state.outcomeCounts||{delivered:state.outbox.filter(r=>r.status==='delivered').length,pending:state.outbox.filter(r=>r.status!=='delivered').length,messages:state.messages.length,writebacks:state.writebacks.length};$('connections').replaceChildren(el('p',state.connections.map(c=>`${c.id}: ${c.state} (mock)`).join(' · ')),el('p',`${counts.delivered} delivered · ${counts.pending} pending or failed · ${counts.messages} mock messages · ${counts.writebacks} mock writebacks`),el('p','Delivery is simulated locally. Existing tools remain the intended operational systems of record.','muted'));expireButtons();}
$('unlock').onsubmit=async e=>{
 e.preventDefault();if(busy)return;const g=++generation;token=$('token').value.trim();$('token').value='';busy=true;
 try{await refresh(g);if(g!==generation)return;notice('Unlocked this organization.');focus($('identity'));}
 catch(e){if(g===generation){lock();notice(e.message,true);}}
 finally{if(g===generation){busy=false;enforcePermissions();}}
};
$('lock').onclick=lock;$('refresh').onclick=()=>run({action:'state'});$('flush').onclick=()=>run({action:'flush'});$('dismiss').onclick=()=>$('review').close();setInterval(expireButtons,1000);
setInterval(()=>{
 if(state?.catalog)renderAgenda($('agenda'),state,now());
 if(state?.threads)for(const warning of document.querySelectorAll('[data-thread-deadline]')){
   warning.hidden=Number(warning.dataset.threadDeadline)>now();
 }
},15000);

function renderRuns(){
 const root=$('delivery-runs');root.replaceChildren();
 const match=el('form'),category=el('select'),zone=el('select'),qty=el('input'),from=el('input'),until=el('input'),results=el('div');
 for(const value of ['prepared_meals','pantry_boxes','produce','meal_batch','transport']){const o=el('option',value.replaceAll('_',' '));o.value=value;category.append(o);}
 for(const value of ['Alameda','Oakland'])zone.append(el('option',value));
 qty.type='number';qty.min='1';qty.max='100000';qty.value='1';from.type=until.type='datetime-local';
 for(const [input,title] of [[category,'Resource'],[zone,'Service area'],[qty,'Quantity'],[from,'Needed from'],[until,'Needed until']]){input.required=true;const label=el('label',title);label.append(input);match.append(label);}
 const search=el('button','Find suitable offers');search.dataset.permission='match-offers';match.append(search);results.setAttribute('aria-live','polite');
 match.onsubmit=async e=>{e.preventDefault();const g=generation;try{const found=await api({action:'match-offers',query:{category:category.value,zone:zone.value,quantity:Number(qty.value),from:new Date(from.value).getTime(),until:new Date(until.value).getTime()}},g);if(g!==generation)return;results.replaceChildren(el('p',`${found.length} eligible cached offers. Refresh peers if needed.`));for(const offer of found){const row=el('article',undefined,'card');row.append(el('p',`${name(offer.owner)} · ${offer.offerId} · ${date(offer.from)} – ${date(offer.until)}`),el('p',offer.reason));const key=crypto.randomUUID();if(can('prepare'))row.append(button('Prepare reservation draft',()=>run({action:'prepare',peer:offer.owner,offerId:offer.offerId,quantity:offer.quantity,key,window:{from:offer.from,until:offer.until}}),'prepare'));else row.append(el('p','Read-only access. Ask a coordinator to prepare this reservation.'));results.append(row);}enforcePermissions();focus(results);}catch(error){if(g===generation)notice(error.message,true);}};
 root.append(el('h3','Find suitable offers'),match,results,el('h3','Group committed reservations'));
 const form=el('form'),checks=[];
 for(const i of state.intents.filter(i=>i.status==='committed')){const label=el('label',`${i.terms.quantity} ${i.terms.unit} from ${name(i.terms.supplier)} · ${i.id}`),input=el('input');input.type='checkbox';input.value=i.id;checks.push(input);label.prepend(input);form.append(label);}
 const pickup=el('input'),delivery=el('input');
 for(const [input,text] of [[pickup,'Pickup time'],[delivery,'Delivery deadline']]){input.type='datetime-local';input.required=true;const label=el('label',text);label.append(input);form.append(label);}
 const submit=el('button','Draft delivery run');submit.dataset.permission='propose-run';form.append(submit);const key=crypto.randomUUID();
 form.onsubmit=e=>{e.preventDefault();run({action:'propose-run',run:{key,reservations:checks.filter(i=>i.checked).map(i=>i.value),pickupAt:new Date(pickup.value).getTime(),deliverBy:new Date(delivery.value).getTime()}});};root.append(form);
 for(const r of state.deliveryRuns||[]){const card=el('article',undefined,'card');card.dataset.recordId=r.id;card.append(el('h3',`Delivery run · ${r.status}`),el('p',r.id,'reference'),el('p',`${date(r.terms.pickupAt)} – ${date(r.terms.deliverBy)}`));
 for(const id of r.terms.reservations){const i=state.intents.find(i=>i.id===id);if(i)card.append(terms(i.terms));}
 const actions=r.status==='proposed'?[['approve-run','Review & approve run']]:r.status==='approved'?[['pickup-run','Confirm pickup']]:r.status==='picked_up'?[['deliver-run','Confirm received handoffs']]:[];
 if(!['canceled','delivered','attention'].includes(r.status))actions.push(['cancel-run','Cancel transport assignment']);
 for(const [action,label] of actions.filter(([action])=>can(action)))card.append(button(label,()=>{ $('review-title').textContent=label;$('review-body').replaceChildren(el('p',`Run ${r.id}: ${date(r.terms.pickupAt)} – ${date(r.terms.deliverBy)}`));for(const id of r.terms.reservations){const i=state.intents.find(i=>i.id===id);if(i)$('review-body').append(terms(i.terms));}$('review-body').append(el('p',action==='approve-run'?'I have checked vehicle capacity, food handling, timing and participant agreement.':action==='cancel-run'?'Inventory commitments remain unchanged. After pickup, staff reconciliation is required.':'Confirm only after this physical event occurred. Offline confirmations must be retried with this same run.'));$('confirm').textContent=label;$('confirm').onclick=()=>{$('review').close();run({action,id:r.id});};$('review').showModal();}));
 root.append(card);}const hidden=state.historyHidden?.deliveryRuns||0;if(hidden)root.append(el('p',`${hidden} older completed delivery run${hidden===1?'':'s'} omitted from this desk view. Use the operator CLI for full history.`,'muted'));
}
