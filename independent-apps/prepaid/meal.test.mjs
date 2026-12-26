import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {openPilot} from '../store.mjs';
import {apps,createPilot,partnerRequest} from '../server.mjs';
import {render} from '../views.mjs';

function setup(t){
  let time=Date.now();
  const s=openPilot(apps.prepaid,()=>time);
  t.after(()=>s.db.close());
  const deal=s.events()[0];
  const act=(user,action,data={},staff=false)=>s.change(user,staff,{event:deal.id,action,amount:1,...data});
  const order=user=>s.one('SELECT * FROM bookings WHERE guest=?',user);
  const page=(user,path='/mine',staff=false)=>render(apps.prepaid,s,path,user,staff,false);
  return {s,deal,act,order,page,at:clock=>time=clock};
}

test('prepayment uses the fixed price, restores stock once and rejects stale checkouts',t=>{
  const {s,act,order,page}=setup(t);
  assert.match(page('buyer','/'),/Contains soy, wheat and sesame/);
  for(const amount of [0,-1,1.5,4,'NaN'])assert.throws(()=>act('buyer','book',{amount}));
  act('buyer','book',{amount:2,price:1,code:'free',delivery:'yes'});
  const {id}=order('buyer');
  assert.equal(s.balance('buyer'),500);
  assert.equal(s.events()[0].left,10);
  assert.throws(()=>act('buyer','book'));
  assert.throws(()=>act('other','cancel',{id}));
  act('buyer','cancel',{id});
  assert.throws(()=>act('buyer','cancel',{id}));
  assert.throws(()=>act('buyer','book'));
  assert.equal(s.balance('buyer'),1500);
  assert.equal(s.events()[0].left,12);
  act('buyer','book',{previous:id,amount:3});
  assert.notEqual(order('buyer').id,id);
  assert.equal(s.balance('buyer'),0);
  for(let i=0;i<3;i++)act('group'+i,'book',{amount:3});
  assert.throws(()=>act('late','book'));
  assert.equal(s.balance('late'),1500);
  assert.equal(s.events()[0].left,0);
});

test('missed minimum refunds everyone at cutoff and only staff can post the next fixed meal',t=>{
  const {s,act,deal,at,page}=setup(t);
  act('a','book');
  act('b','book');
  at(deal.cutoff);
  assert.throws(()=>act('c','book'));
  for(const user of ['a','b']){
    assert.match(page(user),/Refunded/);
    assert.equal(s.balance(user),1500);
  }
  const menu={menu:1,price:600,capacity:6};
  assert.throws(()=>act('a','post',menu));
  assert.throws(()=>act('k','post',{...menu,price:0},true));
  act('k','post',menu,true);
  assert.throws(()=>act('k','post',menu,true));
  const next=s.events()[0];
  assert.match(page('a','/'),/Pesto penne/);
  assert.throws(()=>act('a','book',{amount:3,event:next.id}));
  act('a','book',{amount:2,event:next.id});
  assert.equal(s.balance('a'),300);
});

test('codes are private, time limited, team verified and single use',t=>{
  const {s,act,deal,at,page,order}=setup(t);
  act('a','book',{amount:2});
  act('b','book');
  const {id,code}=order('a');
  const collect=()=>act('k','use',{id,code},true);
  assert.doesNotMatch(page('a'),/class="ticket"/);
  at(deal.cutoff);
  assert.throws(()=>act('a','cancel',{id}));
  assert.throws(()=>act('c','book'));
  assert.ok(page('a').includes('class="ticket">'+code));
  assert.ok(!page('b').includes(id));
  assert.doesNotMatch(page('k','/team',true),/class="ticket"/);
  assert.throws(collect);
  at(deal.starts);
  assert.throws(()=>act('a','use',{id,code}));
  assert.throws(()=>act('k','use',{id,code:'wrong'},true));
  collect();
  assert.throws(collect);
  act('k','close',{},true);
  assert.equal(s.balance('a'),500);
  assert.equal(s.balance('b'),1500);
  assert.match(page('a'),/Collected/);
  assert.match(page('b'),/Refunded/);
});

test('missed pickup expires without refund and no late partner request can start',async t=>{
  const {s,act,deal,at,page,order}=setup(t);
  act('a','book',{amount:3});
  at(deal.end);
  const {id,code}=order('a');
  assert.throws(()=>act('k','use',{id,code},true));
  assert.match(page('a'),/Pickup missed/);
  assert.equal(s.balance('a'),0);
  let calls=0;
  await assert.rejects(partnerRequest(s,apps.prepaid,async()=>{calls++},{event:deal.id,amount:1}));
  assert.equal(calls,0);
});

test('only a separate kitchen form calls CivicMesh and connected kitchens cannot advance time',async t=>{
  const calls=[];
  const call=async(action,input)=>{
    calls.push({action,input});
    return action==='check'?{version:1,profile:'food',scopes:['request']}:{id:'saved'};
  };
  const {server,key}=createPilot(apps.prepaid,{call});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const home=await fetch(origin);
  const cookie=home.headers.get('set-cookie').split(';')[0];
  const event=(await home.text()).match(/name="event" value="([^"]+)"/)[1];
  const post=async(action,fields={})=>(await fetch(origin+'/team',{method:'POST',headers:{cookie,origin},
    body:new URLSearchParams({action,event,amount:2,...fields}),redirect:'manual'})).status;
  assert.equal(await post('book'),303);
  assert.equal(await post('partners'),400);
  assert.equal(await post('login',{key}),303);
  assert.equal(await post('advance'),400);
  assert.equal(calls.length,0);
  assert.equal(await post('partners',{amount:7}),303);
  assert.deepEqual(calls.map(c=>c.action),['check','request']);
  const {request}=calls[1].input;
  assert.deepEqual(request,{category:'prepared_meals',unit:'meal',quantity:7,zone:'Alameda',
    from:request.from,until:request.from+3600000});
  assert.doesNotMatch(JSON.stringify(calls),/Sesame|Bay Kitchen|price|code|guest|credit/);
});

test('one browser can rehearse the cutoff, pickup and next drop without waiting',t=>{
  const {s,deal,page,act,order}=setup(t);
  const advance=staff=>s.change('buyer',staff,{action:'advance',event:deal.id},true);
  act('buyer','book',{amount:3});
  assert.throws(()=>advance(false));
  const team=()=>page('buyer','/team',true);
  assert.match(team(),/Skip to cutoff/);
  advance(true);
  assert.match(page('buyer'),/class="ticket"/);
  assert.match(team(),/Start pickup/);
  advance(true);
  assert.match(team(),/Confirm pickup/);
  const {id,code}=order('buyer');
  act('buyer','use',{id,code},true);
  assert.match(page('buyer'),/Collected/);
  advance(true);
  assert.match(team(),/Post the next deal/);
});
