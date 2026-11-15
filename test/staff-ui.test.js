import test from 'node:test';
import assert from 'node:assert/strict';
import {renderStaff} from '../public/federation/staff.js';
class Element {constructor(tag,text){this.tag=tag;this.children=[];this.textContent=text;}append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}setAttribute(k,v){this[k]=v;}}
const all=n=>n.children.flatMap(c=>[c,...all(c)]);
test('staff UI hides management for non-admin and preserves a self-rotation credential without a stale-auth fetch',async()=>{const previous=globalThis.document;const root=new Element('root'),section=new Element('section');globalThis.document={getElementById:id=>id==='staff-controls'?root:section,createElement:tag=>new Element(tag)};try{let calls=0,updated;const account={id:'alice',name:'Alice',role:'administrator',active:true,expiresAt:Date.now()};const api=async c=>{calls++;if(c.action==='staff-list')return [account];return {account,credential:'replacement-secret'};};await renderStaff({api,allowed:false});assert.equal(calls,0);assert.equal(section.hidden,true);let done;const completed=new Promise(r=>done=r);await renderStaff({api,allowed:true,notice:()=>done(),isCurrent:()=>true,onCredential:r=>{updated=r.credential;return true;}});all(root).find(n=>n.textContent==='Replace credential').onclick();await completed;assert.equal(calls,2);assert.equal(updated,'replacement-secret');const input=all(root).find(n=>n.value==='replacement-secret');assert.ok(input);assert.equal(input.type,'password');assert.equal(input.readOnly,true);all(root).find(n=>n.textContent==='Show credential').onclick();assert.equal(input.type,'text');}finally{globalThis.document=previous;}});

function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
for(const scenario of ['lock','switch to viewer','switch to administrator','lock before issuance']){
 test(`staff issuance discards late response after ${scenario}`,async()=>{
  const previous=globalThis.document;
  const root=new Element('root'),section=new Element('section');
  globalThis.document={getElementById:id=>id==='staff-controls'?root:section,createElement:tag=>new Element(tag)};
  try{
   let generation=0,lists=0,credentialUpdates=0;
   const notices=[],blocked=deferred(),entered=deferred();
   const account={id:'other',name:'Other administrator',role:'administrator',active:true,expiresAt:Date.now()+10000};
   const result={account,credential:'must-not-survive-lock'};
   const api=async command=>{
    if(command.action==='staff-list'){
     lists++;
     if(lists===2){entered.resolve();return blocked.promise;}
     return [account];
    }
    if(scenario==='lock before issuance'){entered.resolve();return blocked.promise;}
    return result;
   };
   await renderStaff({api,allowed:true,isCurrent:()=>generation===0,notice:message=>notices.push(message),onCredential:()=>{credentialUpdates++;return false;}});
   const action=all(root).find(n=>n.textContent==='Replace credential').onclick();
   await entered.promise;
   // Same invalidation and DOM clearing performed by dashboard lock().
   generation++;root.replaceChildren();section.hidden=true;
   if(scenario==='switch to viewer')await renderStaff({allowed:false});
   if(scenario==='switch to administrator')await renderStaff({allowed:true,api:async()=>[{...account,id:'new-session',name:'Current administrator'}],isCurrent:()=>generation===1});
   const currentChildren=[...root.children];
   blocked.resolve(scenario==='lock before issuance'?result:[account]);
   await action;
   assert.deepEqual(root.children,currentChildren,'stale action must not alter the current session DOM');
   assert.ok(!all(root).some(n=>n.value===result.credential),'no issued secret retained in DOM');
   assert.deepEqual(notices,[],'no stale success notice');
   assert.equal(credentialUpdates,scenario==='lock before issuance'?0:1);
   assert.equal(lists,scenario==='lock before issuance'?1:2);
   assert.equal(section.hidden,scenario!=='switch to administrator');
  }finally{globalThis.document=previous;}
 });
}
test('current session still receives another staff account replacement credential',async()=>{
 const previous=globalThis.document,root=new Element('root'),section=new Element('section');
 globalThis.document={getElementById:id=>id==='staff-controls'?root:section,createElement:tag=>new Element(tag)};
 try{
  let lists=0;const account={id:'other',name:'Other staff',role:'viewer',active:true,expiresAt:Date.now()+10000};
  await renderStaff({allowed:true,isCurrent:()=>true,notice:()=>{},onCredential:()=>false,api:async c=>c.action==='staff-list'?(lists++,[account]):{account,credential:'new-valid-credential'}});
  await all(root).find(n=>n.textContent==='Replace credential').onclick();
  assert.equal(lists,2);assert.equal(all(root).find(n=>n.value==='new-valid-credential').type,'password');
 }finally{globalThis.document=previous;}
});
