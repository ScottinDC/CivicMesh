import { app } from './domain.js';

const $ = selector => document.querySelector(selector);
const panel = $('#panel'), status = $('#status');
document.body.className = app.id;
document.title = $('#brand').textContent = 'CivicMesh / ' + app.name;
$('svg').innerHTML = app.art; // Static illustration from the bundled domain module.
const seenHarvests = new Set();
const session = location.hash.slice(1) || sessionStorage.getItem('session') || '';
if (location.hash) {
  history.replaceState(null,'','/');
  sessionStorage.setItem('session',session);
}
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
  const res = await fetch('/call',{method:'POST',headers:{'Content-Type':'application/json','X-Session':session},
    body:JSON.stringify({action,input})});
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Unable to contact node.');
  demo = data.demo;
  return data.result;
}
async function task(fn) {
  if (busy) return;
  busy = true;
  status.className = '';
  status.textContent = 'Working…';
  document.body.inert = true;
  try { status.textContent = await fn() || ''; }
  catch (e) { status.className = 'error'; status.textContent = e.message; }
  finally { document.body.inert = false; busy = false; }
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
function local(ms) {
  const d = new Date(ms);
  return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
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
        item.replaceChildren(el('p','Draft saved · '+draft.id));
        if (can('activity')) await activity();
        return 'Draft saved for review. Capacity is still unconfirmed.';
      }));
      list.append(item);
    }
    return unavailable.length?'Could not refresh '+unavailable.join(', '):'Matching windows shown in local time. Capacity requires approval.';
  }
  submit(form,preview?'Generate preview':can('sync')?'Refresh and search':'Search cached offers',run);
  if (demo && !preview) return run();
}

function reportForm(r) {
  const form = el('form');
  const eventId = crypto.randomUUID();
  const choices = grant.outcomes ?? app.outcomes;
  const outcomes = r.report ? choices.filter(o=>o==='resolved' || (r.report.outcome==='collected' && o==='received'))
    : choices.filter(o=>o!=='resolved');
  const outcome = field(form,'Outcome',outcomes.map(o=>[o,o[0].toUpperCase()+o.slice(1)]));
  const amount = field(form,'Quantity ('+r.unit+')','number',r.report?.quantity ?? r.quantity,{min:0,max:r.quantity});
  const reasons = choices.includes('accepted') ? [] : [['shortage','Shortage'],['damage','Damage'],['measurement','Measurement'],
    ['no_show','No show']];
  const reason = field(form,'Reason',[['','None'],...reasons,['correction','Correction'],['other','Other']],undefined,{required:false});
  outcome.onchange = ()=>{
    amount.disabled = ['declined','missed'].includes(outcome.value);
    amount.value = amount.disabled ? 0 : (r.report?.quantity ?? r.quantity);
  };
  outcome.onchange();
  submit(form,'Save signed report',async()=>{
    const quantity = Number(amount.value);
    if (((quantity!==r.quantity && outcome.value!=='declined') || outcome.value==='resolved') && !reason.value) throw Error('Choose a reason for this outcome.');
    const receipt = await call('report',{reservationId:r.id,eventId,outcome:outcome.value,quantity,unit:r.unit,
      ...(reason.value?{reason:reason.value}:{}),...(outcome.value==='resolved'?{corrects:r.report.eventId}:{})});
    await activity();
    const link = el('a','Download signed receipt');
    link.href = 'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(receipt,null,2));
    link.download = receipt.eventId+'.json';
    panel.firstChild.prepend(link);
    return 'Recorded locally. Staff handle fulfillment and any change to capacity.';
  });
  return form;
}
async function activity() {
  view(app.activity,'Only requests made with this app credential appear here. '+(demo?'Practice approvals are simulated.':'Staff approve requests on their own nodes.'));
  const list = el('section',undefined,'wide');
  panel.append(list);
  list.append(button('Refresh status',activity));
  const rows = await call('activity');
  if (!rows.length) list.append(el('p','No requests yet. Start with a search.'));
  for (const r of rows) {
    const item = row(label(r.category)+' · '+r.quantity+' '+r.unit+' · '+r.status,
      r.peer+' · '+r.zone+' · '+date(r.from)+' – '+date(r.until),r.id);
    list.append(item);
    if (r.disputed) {
      item.firstChild.append(el('p','Conflicting reports. Ask staff to review the signed history.'));
      continue;
    }
    if (r.report) item.firstChild.append(el('p','Last report · '+r.report.outcome+' · '+r.report.quantity+' '+r.unit));
    if (can('coordinate') && ['draft','proposed','held','uncertain'].includes(r.status)) {
      if (demo || r.approved) item.append(button(demo?'Simulate approvals':'Continue request',async()=>{
        const result = await call('coordinate',r.id);
        await activity();
        return result.status==='proposed'?'Waiting for supplier approval.':'Request status · '+result.status;
      }));
      else item.append(el('p','Awaiting local approval'));
    }
    if (r.status !== 'committed') continue;
    if (app.id==='food' && can('slot') && !r.report) {
      const slotId = crypto.randomUUID();
      item.append(r.claimed ? el('p','Pickup claimed') : button('Claim pickup',async()=>{
        await call('slot',{reservationId:r.id,slotId});
        await activity();
        return 'Pickup claimed.';
      }));
    }
    if (can('report') && r.report?.outcome!=='resolved') item.append(reportForm(r));
  }
}
task(async()=>{
  grant = await call('check');
  $('#node').textContent = demo?'Practice mode':grant.node;
  const pages = [];
  if (can('search')) pages.push([app.find ?? 'Find '+app.name.toLowerCase(),app.title,()=>availability()]);
  if (can('activity')) pages.push([app.activity,app.activity,activity]);
  if (can('preview')) pages.push([app.preview,app.preview,()=>availability(true)]);
  if (!pages.length) throw Error('Ask your administrator for search, preview or activity access.');
  for (const [title,id,fn] of pages) {
    const tab = button(title,fn);
    tab.dataset.view = id;
    $('nav').append(tab);
  }
  return pages[0][2]();
});
