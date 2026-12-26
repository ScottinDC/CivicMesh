import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {apps,partnerRequest,createPilot} from './server.mjs';
import {openPilot} from './store.mjs';
import {render} from './views.mjs';

function fixture(t,app){
  const s=openPilot(app);
  t.after(()=>s.db.close());
  const event=s.events()[0].id;
  const act=(user,action,details={},staff=false)=>s.change(user,staff,{event,action,amount:1,...details});
  const page=(user,path='/mine',staff=false)=>render(app,s,path,user,staff,false);
  return {s,event,act,page};
}

for(const app of [apps.pickup,apps.restaurant]){
  test(app.name+' keeps reservations private, restores capacity on cancel and verifies pickup once',t=>{
    const {s,act,page}=fixture(t,app);
    const start=s.events()[0].left;
    act('customer','book');
    const {id,code}=s.one('SELECT * FROM bookings');
    assert.equal(s.events()[0].left,start-1);
    assert.ok(page('customer').includes(code));
    assert.ok(!page('other').includes(id));
    assert.throws(()=>act('other','cancel',{id}));
    assert.throws(()=>act('other','use',{id,code}));
    assert.throws(()=>act('team','use',{id,code:'no'},true));
    act('customer','cancel',{id});
    assert.equal(s.events()[0].left,start);
    for(let i=0;i<start;i++)act('visitor'+i,'book');
    assert.throws(()=>act('extra','book'));
    const guest=s.one("SELECT * FROM bookings WHERE guest='visitor0'");
    const verify=()=>act('team','use',{id:guest.id,code:guest.code},true);
    verify();
    assert.throws(verify);
    assert.equal(s.events()[0].left,0);
  });
}

test('hosted dinners require separate review, invitation and acceptance, and a report hides the meeting point',t=>{
  const {act,page,s}=fixture(t,apps.hosted);
  act('host','host',{menu:0,amount:2,days:3,area:'West End'});
  const event=s.one("SELECT id FROM events WHERE owner='host'").id;
  assert.ok(!page('guest','/').includes(event));
  assert.throws(()=>act('host','approve',{event},true));
  assert.throws(()=>act('guest','book',{event}));
  act('reviewer','approve',{event},true);
  act('guest','book',{event});
  const {id}=s.one('SELECT id FROM bookings');
  assert.throws(()=>act('guest','accept',{id}));
  assert.throws(()=>act('guest','invite',{id}));
  act('host','invite',{id});
  assert.doesNotMatch(page('guest'),/Blue Door/);
  act('guest','accept',{id});
  assert.match(page('guest'),/Blue Door/);
  assert.doesNotMatch(page('other'),/Blue Door/);
  act('guest','report',{event});
  assert.doesNotMatch(page('guest'),/Blue Door/);
  assert.match(page('reviewer','/team',true),/Reported/);
  assert.throws(()=>act('other','book',{event}));
});

for(const app of Object.values(apps)){
  test(app.name+' handoff sends one bounded need, keeps its key and requires an exclusive grant',async t=>{
    const {s,event}=fixture(t,app);
    const calls=[];
    let scopes=['request','search'];
    const call=async(action,input)=>{
      if(action==='check')return {scopes,profile:app.profile,version:1};
      assert.equal(action,'request');
      calls.push(input);
      if(calls.length===1)throw Error('lost reply');
      return {id:'saved'};
    };
    const send=()=>partnerRequest(s,app,call,{event,amount:2});
    await assert.rejects(send());
    assert.equal(calls.length,0);
    scopes=['request'];
    await assert.rejects(send());
    await send();
    await send();
    assert.equal(calls.length,2);
    assert.deepEqual(calls[0],calls[1]);
    assert.deepEqual(Object.keys(calls[0]).sort(),['key','request']);
    assert.deepEqual(Object.keys(calls[0].request).sort(),['category','from','quantity','unit','until','zone']);
    assert.equal(calls[0].request.category,app.profile==='food'?'prepared_meals':'gather:dinner');
  });
}

test('local HTTP requires same-origin forms and keeps team features behind a private code',async t=>{
  const {server,key}=createPilot(apps.pickup);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await fetch(origin+'/team');
  const cookie=page.headers.get('set-cookie').split(';')[0];
  assert.match(page.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
  assert.equal(page.headers.get('cache-control'),'no-store');
  assert.ok(!(await page.text()).includes(key));
  const login=(source,code)=>fetch(origin+'/team',{method:'POST',headers:{origin:source,cookie},
    body:new URLSearchParams({action:'login',key:code}),redirect:'manual'});
  assert.equal((await login('https://example.invalid',key)).status,403);
  assert.equal((await login(origin,'incorrect')).status,400);
  assert.equal((await login(origin,key)).status,303);
  assert.match(await (await fetch(origin+'/team',{headers:{cookie}})).text(),/Lock team access/);
  assert.doesNotMatch(await (await fetch(origin+'/team')).text(),/Lock team access/);
});

test('all four browser forms keep the visitor through post, redirect and cancellation',async()=>{
  for(const app of Object.values(apps)){
    const {server}=createPilot(app);
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    try{
      const origin='http://127.0.0.1:'+server.address().port;
      const page=await fetch(origin);
      assert.equal(page.headers.get('referrer-policy'),'same-origin');
      const cookie=page.headers.get('set-cookie').split(';')[0];
      const post=(path,data)=>fetch(origin+path,{method:'POST',headers:{origin,cookie},
        body:new URLSearchParams(data),redirect:'manual'});
      const event=(await page.text()).match(/name="event" value="([^"]+)"/)[1];
      const booked=await post('/',{action:'book',event,amount:app===apps.pickup?2:1});
      assert.equal(booked.status,303);
      assert.equal(booked.headers.get('location'),'/mine');
      const mine=async()=> (await fetch(origin+'/mine',{headers:{cookie}})).text();
      const receipt=await mine();
      assert.match(receipt,/Reservation confirmed|Seat requested|Prepaid with/);
      if(app===apps.pickup)assert.match(receipt,/2 bag/);
      const id=receipt.match(/name="id" value="([^"]+)"/)[1];
      assert.equal((await post('/mine',{action:'cancel',id})).status,303);
      assert.match(await mine(),/Canceled/);
    } finally {await new Promise(resolve=>server.close(resolve))}
  }
});
