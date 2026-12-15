import {summarize} from './metrics.js';
import {renderReports} from './reports.js';
// Both the independent companion server and the local organization desk
// mount this view. Only the transport knows how to authenticate the session.
export function mountApp(root,app,request){
const $ = selector => root.querySelector(selector);
const panel = $('#panel'), status = $('#status');
const surface = root.host ?? document.body;
$('#brand').textContent='CivicMesh / '+app.name;
$('svg').innerHTML=app.art;
const seenHarvests=new Set();
let grant, demo, busy = false;
const can = action => grant.scopes.includes(action);
const label = category => grant.resources.find(r=>r.category===category)?.label ?? category;
function el(tag,text,cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
async function call(action,input={}) {
  const data=await request(action,input);
  demo=Boolean(data.demo);
  return data.result;
}
async function task(fn) {
  if (busy) return;
  busy = true;
  status.className = '';
  status.textContent = 'Working…';
  surface.inert = true;
  try { status.textContent = await fn() || ''; }
  catch (e) { status.className = 'error'; status.textContent = e.message; }
  finally { surface.inert = false; busy = false; }
}
function button(text,fn) {
  const b = el('button',text);
  b.type = 'button';
  b.onclick = () => task(fn);
  return b;
}
function field(form,title,type,value,options={}) {
  const l = el('label',title);
  const n = el(Array.isArray(type) ? 'select' : 'input');
  if (Array.isArray(type)) for (const [id,name] of type) n.add(new Option(name,id));
  else n.type = type;
  Object.assign(n,{required:true,...options});
  if (value !== undefined) n.value = value;
  l.append(n);
  form.append(l);
  return n;
}
function submit(form,title,fn) {
  form.append(el('button',title));
  form.onsubmit = e => {e.preventDefault();task(fn);};
}
function view(title,note) {
  panel.replaceChildren();
  $('h1').textContent = title;
  $('#note').textContent = note;
  for (const b of $('nav').children) {
    if (b.dataset.view===title) b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  }
}
function local(ms,precision=16) {
  const d = new Date(ms);
  return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,precision);
}
const date = ms => new Date(ms).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
function row(title,details,when) {
  const article = el('article'), info = el('div');
  info.append(el('strong',title),el('p',details),el('small',when));
  article.append(info);
  return article;
}
function availability(preview=false) {
  view(preview ? app.preview : app.title,preview ? 'Prepare an allocation for staff review. Only share operational details.' : app.note);
  const form = el('form',undefined,preview?'':'filters'), list = el('section');
  panel.append(form,list);
  form.append(el('h2',preview?'Allocation':app.window));
  const category = field(form,'Resource',grant.resources.map(r=>[r.category,r.label+' ('+r.unit+')']));
  const guidance=el('small',undefined,'guidance');
  function updateGuidance(){
    guidance.textContent=grant.workflows?.[category.value]?.check??'';
    guidance.hidden=!guidance.textContent;
  }
  category.onchange=updateGuidance;
  updateGuidance();
  form.append(guidance);
  const amount = field(form,'Quantity','number',1,{min:1,max:100000});
  const zone = field(form,'Service area code','text',demo?'Alameda':'',{maxLength:80,pattern:'[A-Za-z][A-Za-z0-9_:\\-]{0,79}'});
  const start = field(form,'From','datetime-local',local(Date.now()+300000));
  const end = field(form,'Until','datetime-local',local(Date.now()+14400000));
  const peer = preview && field(form,'Share with',[['','Private'],...grant.peers.map(p=>[p,p])],undefined,{required:false});
  const offerId = crypto.randomUUID();
  list.append(el('h2',preview?'Review file':'Partner availability'),el('p',preview?'Your preview will appear here.':'Choose a resource and time window to see matches.'));
  form.oninput = ()=>list.replaceChildren(el('p',preview?'Generate a new preview after editing.':'Search again to update matches.'));
  async function run() {
    const from = Date.parse(start.value), until = Date.parse(end.value);
    if (!(until > Math.max(Date.now(),from))) throw Error('Choose an end time after the start and in the future.');
    const resource = grant.resources.find(r=>r.category===category.value);
    const request = {category:resource.category,unit:resource.unit,quantity:Number(amount.value),zone:zone.value};
    if (preview) {
      const review = await call('preview',{...request,id:offerId,availableFrom:from,availableUntil:until,
        visibility:peer.value?'network':'private',audience:{peers:peer.value?[peer.value]:[],groups:[]}});
      const json = JSON.stringify(review,null,2);
      const link = el('a','Download review file');
      link.href = 'data:application/json;charset=utf-8,'+encodeURIComponent(json);
      link.download = app.id+'-review.json';
      list.replaceChildren(el('h2','Pending staff review'),el('pre',json),link);
      return 'Preview ready. Nothing has been published.';
    }
    list.replaceChildren();
    const unavailable = [];
    if (can('sync')) for (const p of grant.peers) {
      try { await call('sync',p); } catch { unavailable.push(p); }
    }
    const matches = (await call('search',{...request,from,until})).filter(m=>!unavailable.includes(m.owner));
    list.append(el('h2','Partner availability ('+matches.length+')'));
    if (app.id==='food' && resource.category==='produce') {
      const fresh = matches.filter(m=>{
        const key = JSON.stringify([m.owner,m.offerId,m.revision]);
        if (seenHarvests.has(key)) return false;
        seenHarvests.add(key);
        return true;
      });
      if (fresh.length) {
        const notice = el('p','Harvest alert · New produce from '+[...new Set(fresh.map(m=>m.owner))].join(', '));
        notice.setAttribute('role','status');
        list.append(notice);
      }
    }
    if (!matches.length) list.append(el('p','No matches. Try a different quantity or time window.'));
    for (const m of matches) {
      const item = row(m.owner,resource.label+' · '+m.remaining+' available · Requesting '+m.quantity+' '+resource.unit+' · '+m.offerId,date(m.from)+' – '+date(m.until));
      const key = crypto.randomUUID();
      if (can('draft')) item.append(button(app.draft,async()=>{
        if (Date.now()>=m.snapshotExpiresAt) throw Error('Availability expired. Search again.');
        const draft = await call('draft',{peer:m.owner,offerId:m.offerId,key,quantity:m.quantity,window:{from:m.from,until:m.until}});
        item.replaceChildren(el('p',(draft.existing?'Existing request · ':'Draft saved · ')+draft.id));
        if (can('activity')) await activity();
        return draft.existing?'Existing handoff found. Continue with '+draft.id:'Draft saved for review. Capacity is still unconfirmed.';
      }));
      list.append(item);
    }
    return unavailable.length?'Could not refresh '+unavailable.join(', '):'Matching windows shown in local time. Capacity requires approval.';
  }
  submit(form,preview?'Generate preview':can('sync')?'Refresh and search':'Search cached offers',run);
  if (demo && !preview) return run();
}

function reportForm(r,prior){
  const form=el('form');
  const eventId=crypto.randomUUID();
  const choices=grant.outcomes??app.outcomes;
  const outcomes=prior?choices:r.report?['received']:choices.filter(o=>o!=='resolved');
  const outcome=field(form,prior?'Corrected outcome':'Outcome',outcomes.map(o=>[o,o[0].toUpperCase()+o.slice(1)]),prior?.outcome);
  const quantity=prior?.quantity??r.report?.quantity??r.quantity;
  const amount=field(form,'Quantity ('+r.unit+')','number',quantity,{min:0,max:r.quantity});
  const reasons=choices.includes('accepted')?[]:[['shortage','Shortage'],['damage','Damage'],['measurement','Measurement'],['no_show','No show']];
  const reason=field(form,'Reason',[['','None'],...reasons,['correction','Correction'],['other','Other']],undefined,{required:Boolean(prior)});
  outcome.onchange=()=>{
    amount.disabled=['declined','missed'].includes(outcome.value);
    amount.value=amount.disabled?0:quantity;
  };
  outcome.onchange();
  submit(form,prior?'Sign correction':'Save signed report',async()=>{
    const value=Number(amount.value);
    if((prior||(value!==r.quantity&&outcome.value!=='declined'))&&!reason.value)throw Error('Choose a reason for this observation.');
    const receipt=await call('report',{reservationId:r.id,eventId,outcome:outcome.value,quantity:value,unit:r.unit,
      ...(reason.value?{reason:reason.value}:{}),...(prior?{corrects:prior.eventId}:{})});
    await activity();
    const link=el('a','Download signed receipt');
    link.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(receipt,null,2));
    link.download=app.id+'-receipt.json';
    panel.firstChild.prepend(link);
    return 'Recorded locally. Staff handle fulfillment and any change to capacity.';
  });
  return form;
}

function appendReports(item,r){
  if(r.review)item.append(el('p','Staff review · '+r.review.replaceAll('_',' ')));
  if(r.disputed&&!r.review)item.append(el('p','Reports differ. Correct only a recording error. For a real difference, ask staff to review the original quantities.','warning'));
  if(r.report)item.firstChild.append(el('p','Latest report · '+r.report.outcome+' · '+r.report.quantity+' '+r.unit));
  const permitted=can('report')&&['committed','fulfilled'].includes(r.status);
  for(const report of r.history??[]){
    const details=el('details');
    details.append(el('summary',report.outcome+' · '+report.quantity+' '+report.unit+' · '+date(report.observedAt)+
      (report.current?'':' · corrected')),el('small',report.eventId+(report.reason?' · '+report.reason:'')+
      (report.corrects?' · corrects '+report.corrects:'')));
    if(permitted&&report.current){
      details.append(el('p','Correct this observation only. Original evidence stays in history.'),reportForm(r,report));
    }
    item.append(details);
  }
  if(permitted&&!r.disputed&&(!r.report||r.report.outcome==='collected'))item.append(reportForm(r));
}

function resourceChecks(r,open){
  const spec=grant.workflows?.[r.category], w=r.workflow;
  if(!spec||!w)return;
  const reasons={resource:spec.issue,partner:'Partner unavailable',timing:'Time changed',other:'Other'};
  const steps={prepare:'1 of 3 · Prepare',plan:'2 of 3 · Confirm window',count:'3 of 3 · Record count',
    recorded:w.count?.reason?'Shortfall · '+w.count.quantity+' of '+r.quantity+' · '+reasons[w.count.reason]:'Local count recorded',
    resume:'Blocked · '+reasons[w.blocker]};
  const details=el('details',undefined,'checks');
  details.open=open;
  const summary=el('summary','Resource checks · '+steps[w.step],w.blocker||w.count?.reason?'warning':'');
  details.append(summary,el('small','Local only. These checks leave reservations and signed reports unchanged.'));
  if(w.option)details.append(el('p',spec.choice+' · '+spec.options[w.option]));
  if(w.window)details.append(el('p','Checked · '+spec.check+' '+date(w.window.from)+' – '+date(w.window.until)));
  if(w.count)details.append(el('p',spec.count+' · '+w.count.quantity+' of '+r.quantity+
    (w.count.reason?' · '+reasons[w.count.reason]:''),w.count.reason?'warning':''));
  if(w.updatedAt)details.append(el('small','Updated '+date(w.updatedAt)+' · Revision '+w.revision));
  async function save(step,fields={}){
    let workflow;
    try{
      workflow=await call('workflow',{reservationId:r.id,version:w.version,revision:w.revision,step,...fields});
    }catch{
      throw Error('Could not confirm the change. Refresh records to check the latest step before retrying.');
    }
    const updated=resourceChecks({...r,workflow},true);
    details.replaceWith(updated);
    return can('report')?'Local checks updated. Use the signed report form separately.':'Local checks updated.';
  }
  if(w.waiting)details.append(el('p',w.waiting+' Refresh records to check again.','warning'));
  if(w.blocker){
    details.append(button('Clear blocker',()=>save('resume')));
    return details;
  }
  const form=el('form');
  if(!w.waiting&&w.step==='prepare'){
    const option=field(form,spec.choice,[['','Choose an arrangement'],...Object.entries(spec.options)]);
    submit(form,'Save arrangement',()=>save('prepare',{option:option.value}));
  }else if(!w.waiting&&w.step==='plan'){
    const bounds={min:local(r.from,23),max:local(r.until,23),step:'any'};
    const from=field(form,'Agreed start','datetime-local',bounds.min,bounds);
    const until=field(form,'Agreed end','datetime-local',bounds.max,bounds);
    const check=field(form,spec.check,'checkbox');
    check.parentNode.className='confirm';
    submit(form,'Save checked window',()=>{
      const window={from:Date.parse(from.value),until:Date.parse(until.value)};
      if(window.from<r.from||window.until>r.until||window.from>=window.until)
        throw Error('Choose a time inside the reservation window.');
      if(app.id==='skills'&&w.option==='individual'&&window.until-window.from<r.quantity*3600000)
        throw Error('Allow the full number of hours for one person or reopen the arrangement for a team.');
      return save('plan',{window,checked:check.checked});
    });
  }else if(!w.waiting&&w.step==='count'){
    const quantity=field(form,spec.count,'number',undefined,{min:0,max:r.quantity});
    const reason=field(form,'Shortfall reason',[['','None'],...Object.entries(reasons)],undefined,{required:false});
    submit(form,'Record local count',()=>{
      const value=Number(quantity.value);
      if(Boolean(reason.value)!==(value<r.quantity))throw Error('Choose a reason only when recording fewer than '+r.quantity+'.');
      return save('count',{quantity:value,...(reason.value?{reason:reason.value}:{})});
    });
  }
  if(form.children.length)details.append(form);
  if(!w.count&&!r.elapsed&&!['uncertain','expired','rejected','canceled'].includes(r.status)){
    const block=el('form');
    const reason=field(block,'Unable to proceed?',[['','Select a blocker'],...Object.entries(reasons)]);
    submit(block,'Flag blocker',()=>save('block',{reason:reason.value}));
    details.append(block);
  }
  if(w.option)details.append(button('Reopen '+(w.count?'count':w.window?'window':'arrangement'),()=>save('undo')));
  return details;
}

async function activity(){
  view(app.activity,'Only this grant’s requests appear here. Refresh reads local records. Check owner status for a signed answer.');
  const list=el('section',undefined,'wide');
  panel.append(list);
  list.append(button('Refresh records',activity));
  const rows=await call('activity');
  if(!rows.length)list.append(el('p','No requests yet. Start with a search.'));
  for(const r of rows){
    const item=row(label(r.category)+' · '+r.quantity+' '+r.unit+' · '+r.status,
      r.peer+' · '+r.zone+' · '+date(r.from)+' – '+date(r.until),r.id);
    const info=item.firstChild;
    list.append(item);
    if(r.verifiedAt!=null)info.append(el('small','Owner last confirmed '+r.ownerStatus+' · '+date(r.verifiedAt)));
    if(r.deadline!=null)info.append(el('p',(r.status==='held'?'Hold':'Request')+' deadline · '+date(r.deadline)+(r.elapsed?' · elapsed':''),r.elapsed?'warning':''));
    if(r.status==='uncertain'){
      info.append(el('p','Outcome uncertain. Check the original ID before making another request.','warning'));
      if(r.holdUntil)info.append(el('small','Last known hold deadline · '+date(r.holdUntil)));
    }
    if(r.approved&&r.status!=='draft'&&(can('status')||can('coordinate'))){
      item.append(button('Check owner status',async()=>{
        const result=await call('status',r.id);
        await activity();
        return 'Owner check · '+result.status+' · '+r.id;
      }));
    }
    const retry=r.status==='uncertain'&&!r.ownerStatus&&r.requestUntil>Date.now();
    if(can('coordinate')&&!r.elapsed&&(['draft','proposed','held'].includes(r.status)||retry)){
      if(demo||r.approved)item.append(button(demo?'Simulate approvals':retry?'Retry original request':r.status==='held'?'Commit held request':'Continue request',async()=>{
        if(r.deadline&&Date.now()>=r.deadline){await activity();return 'Deadline elapsed. Check the original owner status.';}
        const result=await call('coordinate',r.id);
        await activity();
        return result.status==='proposed'?'Waiting for supplier approval.':'Request status · '+result.status;
      }));
      else info.append(el('p','Awaiting local approval'));
    }
    if(r.status==='committed'&&can('slot')&&!r.history?.length){
      const slotId=crypto.randomUUID();
      item.append(r.claimed?el('p','Pickup claimed'):button('Claim pickup',async()=>{
        await call('slot',{reservationId:r.id,slotId});
        await activity();
        return 'Pickup claimed.';
      }));
    }
    const checks=resourceChecks(r,false);
    if(checks)item.append(checks);
    appendReports(item,r);
  }
}
return task(async()=>{
  grant=await call('check');
  if(grant.profile!==app.id)throw Error('This grant belongs to a different plugin.');
  $('#node').textContent=demo?'Practice mode':grant.node;
  const pages=[];
  if(can('search'))pages.push([app.find??'Find '+app.name.toLowerCase(),app.title,()=>availability()]);
  if(can('activity'))pages.push([app.activity,app.activity,activity]);
  if(can('activity'))pages.push(['Reports','Operational reports',()=>{
    view('Operational reports','Grant activity · '+app.name);
    const profiles=[{id:app.id,resources:grant.resources}];
    return renderReports(panel,{el,profiles,grant:true,load:async filters=>{
      const rows=await call('activity');
      return summarize({profiles,rows,filters,at:Date.now(),local:can('workflow')});
    }});
  }]);
  if(can('preview'))pages.push([app.preview,app.preview,()=>availability(true)]);
  if(!pages.length)throw Error('Ask your administrator for search, preview or activity access.');
  for(const [title,id,fn] of pages){
    const tab=button(title,fn);
    tab.dataset.view=id;
    $('nav').append(tab);
  }
  return pages[0][2]();
});
}
