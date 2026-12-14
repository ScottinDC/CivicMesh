import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { practice } from '../apps/practice.js';
import pkg from '../package.json' with {type:'json'};

const examples = {
  food:'pantry_boxes produce prepared_meals',
  housing:'housing:emergency_bed housing:transitional_unit',
  mobility:'mobility:ride mobility:accessible_ride mobility:delivery',
  health:'health:clinic health:appointment health:referral',
  goods:'goods:furniture goods:clothing goods:equipment goods:supplies',
  skills:'skills:expertise skills:professional skills:time',
  spaces:'spaces:room spaces:kitchen spaces:classroom spaces:temporary',
  resilience:'resilience:supplies resilience:cooling resilience:charging',
  gather:'gather:dinner gather:event gather:meal',
  exchange:'exchange:limited exchange:group_purchase exchange:surplus'
};

for (const [id, categories] of Object.entries(examples)) {
  test(id+' practice offers, approvals and signed report',async t=>{
    assert.equal(pkg.scripts[id],'node apps/server.js '+id);
    const {app} = await import('../apps/web/'+id+'.js');
    assert.equal(app.id,id);
    const {call,close} = practice(id);
    t.after(close);
    const grant = await call('check');
    assert.equal(grant.profile,id);
    assert.equal(grant.scopes.includes('slot'),id==='food');
    assert.deepEqual(grant.resources.map(r=>r.category),categories.split(' '));
    for (const peer of grant.peers) await call('sync',peer);
    const from = Date.now(), until = from+14400000;
    for (const {category,unit} of grant.resources) {
      const query = {category,unit,zone:'Alameda',quantity:1,from,until};
      const matches = await call('search',query);
      assert.equal(matches.length,3);
      const m = matches[0];
      assert.ok(m.remaining > m.quantity);
      if (id==='exchange') assert.ok(m.until < until);
      const preview = await call('preview',{category,unit,quantity:1,zone:'Alameda',id:'sample',
        availableFrom:from,availableUntil:until,visibility:'private'});
      assert.equal(preview.offer.category,category);
      const draft = await call('draft',{peer:m.owner,offerId:m.offerId,key:randomUUID(),
        quantity:1,window:{from:m.from,until:m.until}});
      assert.equal(draft.status,'draft');
      assert.equal((await call('coordinate',draft.id)).status,'committed');
      if (id==='food') await call('slot',{reservationId:draft.id,slotId:randomUUID()});
      const outcome = app.outcomes[0];
      await call('report',{reservationId:draft.id,eventId:randomUUID(),quantity:1,unit,outcome});
      const row = (await call('activity')).find(r=>r.id===draft.id);
      assert.equal(row.report.outcome,outcome);
      assert.equal(row.claimed,id==='food');
    }
    await assert.rejects(call('search',{category:'other:resource',unit:'item',quantity:1,zone:'Alameda',from,until}));
  });
}

test('all companion grants enforce the reviewed outcome list at the node',async()=>{
  for (const domain of Object.keys(examples)) {
    const {call,close}=practice(domain);
    try {
      const {app}=await import('../apps/web/'+domain+'.js');
      const grant=await call('check');
      const {category,unit}=grant.resources[0];
      await call('sync',grant.peers[0]);
      const from=Date.now();
      const [m]=await call('search',{category,unit,zone:'Alameda',quantity:1,from,until:from+60000});
      const {id}=await call('draft',{peer:m.owner,offerId:m.offerId,key:randomUUID(),quantity:1,window:{from:m.from,until:m.until}});
      await call('coordinate',id);
      const outcome=app.outcomes.includes('accepted')?'received':'accepted';
      await assert.rejects(call('report',{reservationId:id,eventId:randomUUID(),unit,quantity:1,outcome}),/outcome/i,domain);
      assert.deepEqual(grant.outcomes,app.outcomes);
    } finally { close(); }
  }
});
