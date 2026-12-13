import {scenarios,initial,advance,steps,roles,transfer,unpack} from './model.js';
const $=id=>document.getElementById(id);
const route=$('route'),input=$('amount').querySelector('input');
const key=i=>'civicmesh-food-demo-v1-'+i;
function restore(i){
  try{
    const r=JSON.parse(localStorage.getItem(key(i)));
    let next=initial(i);
    if(r?.i===i&&Number.isInteger(r.step)&&r.step>=0&&r.step<=6){
      while(next.step<r.step)next=advance(next,next.step===1?r.quantity:r.received);
      return {...next,missed:r.missed===true};
    }
  }catch{}
  return initial(i);
}
const shared=unpack(location.hash);
let state=shared??restore(0);
if(location.hash)history.replaceState(null,'',location.pathname);
scenarios.forEach((s,i)=>route.add(new Option(s.food,i)));
function node(tag,text){
  const n=document.createElement(tag);n.textContent=text;return n;
}
function extra(text,fn){
  const b=node('button',text);b.className='quiet';b.onclick=fn;$('extra').append(b);
}
function render(focus=true){
  const {step,i,quantity:q,received:r,missed}=state,s=scenarios[i],u=s.unit;
  route.value=String(i);
  $('privacy').textContent='Synthetic data only. Routes save separately in this browser.';
  if(shared) $('privacy').textContent='Independent practice copy. Changes stay in this tab.';
  else try{localStorage.setItem(key(i),JSON.stringify(state));}catch{$('privacy').textContent='Storage unavailable. This run lasts until you reload.';}
  $('role').textContent=step===6?'RECEIPT / VERIFIED':'YOUR ROLE / '+roles[step].toUpperCase();
  $('notice').textContent='';
  $('progress').replaceChildren(...steps.slice(0,6).map((label,j)=>{
    const item=node('li',label);if(j<step)item.className='done';
    if(step===j)item.setAttribute('aria-current','step');return item;
  }));
  $('food').textContent=s.food.toUpperCase()+' · '+s.storage.toUpperCase();
  $('path').textContent=s.donor+' → '+s.pantry;
  $('action').textContent=['Offer surplus food','Choose a quantity',missed?'Cover a missed pickup':'Take the pickup','Collect the donation','Report the delivery','Check the pantry count','Handoff complete'][step];
  $('copy').textContent=[
    s.donor+' has '+s.stock+' '+u+' to share today. Offer it to '+s.pantry+' for pickup between '+s.window+'.',
    'The suggestion fits available stock, pantry demand and vehicle capacity. Lower it if needed. The demo simulates both approvals.',
    (missed?'You’re the backup volunteer. ':'')+'Pick up '+q+' '+u+' from '+s.donor+' between '+s.window+'.',
    'Check the '+s.storage.toLowerCase()+' lot and confirm you collected '+q+' '+u+'.',
    'Enter what arrived at '+s.pantry+'. Try a smaller number to see how a shortage is handled.',
    'The pantry received '+r+' of '+q+' '+u+'. '+(r<q?'Review the '+(q-r)+' '+u+' difference before confirming.':'The counts match.'),
    r+' '+u+' received. '+(s.need-r)+' '+u+' still needed. Only the confirmed amount counts toward impact.'
  ][step];
  $('amount').hidden=input.disabled=step!==1&&step!==4;
  $('amount').querySelector('span').textContent=(step===1?'Reserve':'Received')+' ('+u+')';
  input.max=String(q);input.value=String(q);
  $('next').textContent=['Offer donation','Approve reservation','Accept pickup','Confirm collection','Record delivery','Verify receipt','Practice another route'][step];
  $('extra').replaceChildren();
  if(step===2){
    extra('Share a practice pickup',()=>{
      const link=node('input','');link.readOnly=true;link.value=location.origin+location.pathname+transfer(state);
      link.setAttribute('aria-label','Shareable practice link');$('extra').replaceChildren(link);link.select();
      $('notice').textContent='Copy this link. It opens an independent volunteer practice run.';
    });
    if(!missed)extra('Simulate a no-show',()=>{state.missed=true;render();});
  }
  if(step===5)extra('Correct delivery count',()=>{state.step=4;render();input.value=String(r);});
  $('stats').replaceChildren();
  for(const [label,n] of [['Available',s.stock],['Pantry need',s.need],['Vehicle limit',s.capacity],['Reserved',step>=2?q:0],['Verified',step===6?r:0]]){
    const row=node('div','');row.append(node('dt',label),node('dd',n+' '+u));$('stats').append(row);
  }
  if(focus)$('action').focus();
}
$('task').onsubmit=e=>{
  e.preventDefault();
  try{state=state.step===6?(shared?initial:restore)((state.i+1)%scenarios.length):advance(state,Number(input.value));render();}
  catch(err){$('notice').textContent=err.message;}
};
route.onchange=()=>{state=shared?initial(+route.value):restore(+route.value);render();};
$('reset').onclick=()=>{if(!state.step||confirm('Restart this practice route?')){state=initial(state.i);render();}};
render(false);
