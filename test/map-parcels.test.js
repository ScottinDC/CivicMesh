import test from 'node:test';
import assert from 'node:assert/strict';
import {crossesParcel} from '../scripts/map-parcels.js';
test('parcel intersection protects diagonal roads, tangencies, and endpoints',()=>{
 const p={x:0,y:0,size:10};
 assert.equal(crossesParcel([-20,0],[20,0],p),true);
 assert.equal(crossesParcel([-20,-20],[20,20],p),true);
 assert.equal(crossesParcel([5,-20],[5,20],p),true);
 assert.equal(crossesParcel([6,-20],[6,20],p),false);
 assert.equal(crossesParcel([6,-20],[6,20],p,1.5),true);
 assert.equal(crossesParcel([0,0],[0,0],p),true);
 assert.equal(crossesParcel([10,10],[20,20],p),false);
});
