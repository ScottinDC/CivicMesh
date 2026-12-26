import {menus,minimum,money} from './app.mjs';

export function mealView({store,events,own,path,user,connected,partnerForm},{form,hidden,select,when,fmt,empty,illustration}){
  const [e]=events;
  const event=hidden('event',e.id);
  const funds=store.balance(user);
  const wallet=`<p class="wallet">Demo credit <b>${money(funds)}</b> · No real charges</p>`;
  const counts=`<div class="progress"><b>${e.sold} of ${e.capacity} prepaid</b><span>${e.left} left</span></div>
    <progress aria-label="Meals prepaid" value="${e.sold}" max="${e.capacity}"></progress>`;
  const deadline=fmt.format(e.cutoff);
  const group=e.sold>=minimum?'Minimum reached. Final count at cutoff.':
    'At least '+minimum+' meals must be prepaid by the cutoff.';
  const status=e.state==='failed'?'Minimum missed · Refunded':e.state==='closed'?'Deal canceled':
    e.selling?(e.left?'Orders open':'Sold out'):e.collecting?'Pickup open':e.ready?'Orders closed':'Pickup ended';

  if(path==='/'){
    const order=own.find(b=>b.event===e.id);
    const max=Math.min(3,e.left,Math.floor(funds/e.price));
    const options=Array.from({length:max},(_,i)=>[i+1,(i+1)+(i?' meals':' meal')+' · '+money((i+1)*e.price)+' total']);
    const buy=order && order.state!=='canceled'?'<a href="/mine">View my order →</a>':
      !e.selling||!e.left?'<strong>'+status+'</strong>':!max?'Insufficient demo credit.':
      form('book','Prepay with demo credit',event+(order?hidden('previous',order.id):'')+select('Quantity and total','amount',options));
    return `<article class="deal">
      <div class="meal-art">${illustration(e.title,0)}
        <section><strong>Pickup only · ${e.place}</strong>${when(e)}
        <p>${e.note}</p><b>Fixed menu · No substitutions</b></section></div>
      <section class="checkout"><strong class="eyebrow">${status} · One meal deal</strong>
        <h1>${e.title}</h1><p class="price"><b>${money(e.price)}</b> <s>$10.00</s> per meal</p>
        ${e.selling?`${counts}<p>If fewer than ${minimum} meals are prepaid by the cutoff, everyone gets a full refund.</p>
        <p><b>Order or cancel by ${deadline}</b><br>Missed pickups are nonrefundable.</p>`:
        '<p>Check My orders for receipts and refunds.</p>'}
        ${buy}${wallet}</section></article>`;
  }
  if(path==='/mine'){
    return `<h1>My orders</h1>${wallet}<div class="stack">${own.toReversed().map(b=>{
      const item=events.find(row=>row.id===b.event);
      const paid=b.state==='confirmed';
      const label=b.state==='canceled'?'Refunded':b.state==='used'?'Collected':
        item.selling?'Prepaid · Waiting for cutoff':item.ready?'Confirmed':'Pickup missed';
      return `<article><strong class="eyebrow">${label}</strong><h2>${item.title}</h2>
        <b>${b.amount} × ${money(item.price)} · ${money(b.amount*item.price)} total</b>
        <p>${item.place} · Pickup only<br>${when(item)}</p>
        ${paid&&item.selling?`<p>${group} Check back after ${fmt.format(item.cutoff)} for your pickup code or a full refund. Use this same browser.</p>
          ${form('cancel','Cancel for a full refund',hidden('id',b.id),'quiet')}`:''}
        ${paid&&item.ready?`<p>Show the kitchen this reference and code during pickup.</p>
          <strong>Order ${b.id.slice(0,6)} · Pickup code <span class="ticket">${b.code}</span></strong>`:''}
        ${item.state==='failed'?'<p>The deal missed its minimum.</p>':''}</article>`;
    }).join('')||empty('No orders yet.')}<a href="/">Back to the meal deal</a></div>`;
  }

  const open=e.selling||e.ready;
  const orders=store.all("SELECT * FROM bookings WHERE event=? AND state='confirmed'",e.id);
  return `<h1>Kitchen</h1>${form('logout','Lock team access','','quiet')}
    <div class="stack"><article><strong class="eyebrow">${status}</strong><h2>${e.title}</h2>
    ${when(e)}<p>Cutoff ${deadline} · ${money(e.price)} per meal</p>${counts}
    ${open?orders.map(b=>`<div class="reservation"><b>Order ${b.id.slice(0,6)} · ${b.amount} × ${money(e.price)}</b>
      ${e.collecting?form('use','Confirm pickup',hidden('id',b.id)+'<label>Pickup code<input name="code" required inputmode="numeric" pattern="[0-9]{6}" autocomplete="off"></label>'):''}</div>`).join(''):''}
    ${partnerForm(e)}
    ${open?`<details><summary>Cancel this deal</summary><p>Collected orders stay paid.</p>
      ${form('close','Cancel and refund uncollected orders',event,'quiet')}</details>`:''}
    ${open&&!connected?`<details><summary>Practice the next step</summary>
      <p>Move time forward for everyone until restart. Orders close at the cutoff.</p>
      ${form('advance',e.selling?'Skip to cutoff':e.collecting?'End pickup':'Start pickup',event)}</details>`:''}
    </article>
    ${open?'':`<article><h2>Post the next deal</h2><p>Tomorrow · Orders close at 3:30 PM · Pickup 5:30–6:30 PM · Minimum ${minimum} meals</p>
      ${form('post','Post deal',event+select('Meal','menu',menus.map(([title],i)=>[i,title]))+
        select('Price','price',[400,500,600].map(v=>[v,money(v)]))+
        select('Meals','capacity',[6,12,24].map(n=>[n,n])))}</article>`}
    </div>`;
}
