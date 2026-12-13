import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,advance,transfer,unpack,scenarios} from '../food-demo/model.js';
for(const [index,route] of scenarios.entries())test('practice route · '+route.donor,()=>{
  const offered=advance(initial(index));
  assert.throws(()=>advance(offered,offered.quantity+1));
  const reserved=advance(offered,10);
  const volunteer=unpack(transfer(reserved));
  assert.deepEqual(volunteer,reserved);
  const collected=advance(advance(volunteer));
  assert.throws(()=>advance(collected,11));
  const done=advance(advance(collected,8));
  assert.equal(done.received,8);
  assert.equal(done.step,6);
  assert.equal(reserved.step,2);
  assert.throws(()=>advance(done));
});
test('reject invalid pickup links',()=>{
  for(const hash of ['#pickup/5/10','#pickup/1/100','#pickup/1/0','#pickup/0/2?extra'])assert.equal(unpack(hash),null);
});
