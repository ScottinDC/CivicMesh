import {mealView} from './prepaid/views.mjs';
import {illustration} from './art.mjs';

const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const hidden=(key,value)=>`<input type="hidden" name="${key}" value="${escape(value)}">`;
const select=(title,name,items)=>`<label>${title}<select name="${name}">${items.map(([v,label])=>`<option value="${escape(v)}">${escape(label)}</option>`).join('')}</select></label>`;
const numbers=(max,min=1)=>Array.from({length:max-min+1},(_,i)=>[min+i,min+i]);
const form=(action,label,fields='',kind='')=>`<form method="post">${hidden('action',action)}${fields}<button class="${kind}">${label}</button></form>`;
const empty=text=>`<p class="empty">${text}</p>`;
const when=e=>`<time>${fmt.format(e.starts)} – ${new Date(e.starts+3600000).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</time>`;

export function render(app,store,path,user,staff,connected,message=''){
  const hosted=app.id==='hosted',pickup=app.id==='pickup';
  const events=store.events();
  const own=store.all('SELECT * FROM bookings WHERE guest=?',user);
  const nav=[['/',app.browse],['/mine',app.mine],...(hosted?[['/host','Host a dinner']]:[]),['/team',app.team]];
  const report=e=>form('report','Report and block dinner',hidden('event',e.id),'quiet');
  const host=e=>e.owner===user || (staff && e.owner.startsWith('pilot-'));
  function listing(e,i){
    const booked=own.find(b=>b.event===e.id && b.state!=='canceled');
    const choice=pickup?select('Bags','amount',numbers(Math.min(3,e.left))):hidden('amount',1);
    const action=booked?`<a href="/mine">View reservation</a>`:
      host(e)?(e.owner===user?'<a href="/host">Manage</a>':'<a href="/team">Manage</a>'):e.left?form('book',app.book,hidden('event',e.id)+choice):'<strong>Full</strong>';
    return `<article class="listing">${illustration(pickup?e.title:app.id,i)}
      <div class="detail">${when(e)}<h2>${e.title}</h2><strong>${e.place}</strong><p>${e.note}</p>
      <footer><b>${pickup?'$'+e.price+' per bag · '+e.left+' left':e.left+' of '+e.capacity+' seats open'}</b>${action}</footer>
      ${hosted&&!host(e)?report(e):''}</div></article>`;
  }
  function booking(b){
    const e=events.find(item=>item.id===b.event);
    const id=hidden('id',b.id);
    const live=e.starts+3600000>Date.now()&&e.state==='open';
    const state=b.state==='used'?(pickup?'Collected':'Checked in'):b.state==='canceled'?'Canceled':!live?'Ended':b.state;
    const confirmed=live&&b.state==='confirmed';
    return `<article><h2>${e.title}</h2>${when(e)}<p>${e.place} · Reference ${b.id.slice(0,6)} · <strong class="state">${state}</strong></p>
      ${pickup?`<p>${b.amount} bag(s) · $${e.price*b.amount} at pickup</p>`:''}
      ${confirmed?hosted?'<p>Demo meeting point · Fictional house, Blue Door. No real address.</p>':
        `<p>${pickup?'Pickup':'Check-in'} code <strong>${b.code}</strong></p>`:''}
      ${live&&b.state==='invited'?form('accept','Accept invitation',id):''}
      ${live&&['requested','invited','confirmed'].includes(b.state)?form('cancel',b.state==='invited'?'Decline':'Cancel reservation',id,'quiet'):''}
      ${hosted&&live?report(e):''}</article>`;
  }
  function partnerForm(e){
    if(!connected || !staff || e.selling===false)return '';
    const event=hidden('event',e.id);
    const pending=store.one('SELECT * FROM needs WHERE id=?',e.id);
    return e.state==='open'&&e.starts>Date.now()?
      `<details><summary>Request separate partner capacity</summary>
      <p>One organization request for this time in Alameda. Only the amount, area, resource and time go to CivicMesh. Track it on the staff desk.</p>
      ${pending?.reference?`<p>Request ${escape(pending.reference.slice(0,8))} saved</p>`:
      form('partners',pending?'Retry request':'Submit for review',event+(pending?hidden('amount',JSON.parse(pending.input).request.quantity):select(app.unit+'s','amount',numbers(20))))}</details>`:'';
  }
  function manage(e){
    const event=hidden('event',e.id);
    const reservations=store.all("SELECT * FROM bookings WHERE event=? AND state NOT IN ('used','canceled')",e.id);
    const partner=partnerForm(e);
    return `<article><h2>${e.title}</h2>${when(e)}<p>${e.place} · ${e.state} · ${e.left} of ${e.capacity} available</p>
      ${e.state==='paused'?'<p>Reported. Reservations canceled and location hidden.</p>':''}
      ${e.state==='review'&&staff&&!host(e)?form('approve','Approve demo dinner',event):''}
      ${reservations.map(b=>{
        const id=hidden('id',b.id);
        return `<div class="reservation"><strong>${pickup?b.amount+' bag(s)':'Guest'} · ${b.id.slice(0,6)} · ${b.state}</strong>
          ${hosted&&host(e)&&b.state==='requested'&&e.left?form('invite','Invite guest',id):''}
          ${!hosted&&staff&&b.state==='confirmed'?form('use',pickup?'Confirm pickup':'Check in',id+'<label>Guest code<input name="code" required inputmode="numeric" pattern="[0-9]{6}"></label>'):''}
          ${form('cancel','Cancel reservation',id,'quiet')}</div>`;
      }).join('')}
      ${partner}${e.state!=='closed'?form('close',hosted?'Close dinner':'Close listing',event,'quiet'):''}</article>`;
  }
  let main='';
  if(app.id==='prepaid' && (path!=='/team'||staff)){
    main=mealView({store,events,own,path,user,connected,partnerForm},{form,hidden,select,when,fmt,empty,illustration});
  }else if(path==='/'){
    const open=events.filter(e=>e.state==='open' && e.starts+(pickup?3600000:0)>Date.now());
    main=`<h1>${app.title}</h1><p class="intro">${app.intro}</p><div class="list">${open.map(listing).join('')||empty('No upcoming openings. Check again later.')}</div>`;
  }else if(path==='/mine'){
    main=`<h1>${app.mine}</h1><div class="stack">${own.map(booking).join('')||empty('No reservations yet. Choose an opening to get started.')}</div>`;
  }else if(path==='/host'){
    main=`<h1>Host a dinner</h1><p class="intro">Use a practice menu and neighborhood. A separate reviewer must approve your table. Never share an address here.</p>
      <article>${form('host','Submit for review',select('Menu','menu',app.listings.map((item,i)=>[i,item[1]]))+
      select('Neighborhood','area',[['West End','West End'],['East End','East End']])+select('Seats','amount',numbers(6,2))+
      select('Dinner at 6 pm','days',numbers(7).map(([v])=>[v,v===1?'Tomorrow':'In '+v+' days'])))}</article>
      <h2>Your dinners</h2><div class="stack">${events.filter(e=>e.owner===user).map(manage).join('')||empty('Your submissions will appear here.')}</div>`;
  }else{
    main=`<h1>${app.team}</h1>${staff?form('logout','Lock team access','','quiet')+
      '<div class="stack">'+events.map(manage).join('')+'</div>':
      '<p class="intro">Use the private demo code printed at startup.</p>'+form('login','Unlock','<label>Team code<input required type="password" autocomplete="off" name="key"></label>')}`;
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${app.name} · ${nav.find(([href])=>href===path)[1]}</title><link rel="stylesheet" href="/style.css">
    <body class="${app.id}"><header><div><a class="brand" href="/">${app.name}</a><nav>${nav.map(([href,title])=>`<a href="${href}" ${href===path?'aria-current="page"':''}>${title}</a>`).join('')}</nav>
    <small>Local practice only</small></div></header><main>${message?`<p role="status">${escape(message)}</p>`:''}${main}</main></body></html>`;
}
