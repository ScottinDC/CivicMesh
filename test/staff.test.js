import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {initialize,loadConfig} from '../src/federation/config.js';
import {FederationNode} from '../src/federation/node.js';
import {createNodeServer} from '../src/federation/http.js';
import {bootstrapStaff,authenticateStaff,authorizeStaff,staffAction,recoverStaff,permissions} from '../src/federation/staff.js';
function fixture(t){const root=mkdtempSync(join(tmpdir(),'cm-staff-'));initialize(root,19880);const config=loadConfig(join(root,'harbor','node.json'));let now=Date.now();const node=new FederationNode(config,{clock:()=>now});t.after(()=>{node.close();rmSync(root,{recursive:true,force:true});});const admin=bootstrapStaff(node,'Alice Administrator');const auth=credential=>authenticateStaff(node,`Bearer ${credential}`);const action=command=>node.actorContext.run(auth(admin.credential),()=>staffAction(node,command));return {node,config,admin,auth,action,advance:ms=>now+=ms,root};}
test('individual credentials persist, are hashed, node-bound and expire',t=>{const {node,config,admin,auth,advance,root}=fixture(t);assert.equal(auth(admin.credential).name,'Alice Administrator');assert.equal(auth('a'.repeat(64)),null);assert.equal(auth(admin.credential+'x'),null);assert.throws(()=>bootstrapStaff(node,'Another admin'));
 const other=new FederationNode(loadConfig(join(root,'garden','node.json')));try{assert.equal(authenticateStaff(other,`Bearer ${admin.credential}`),null);assert.throws(()=>authorizeStaff(other,auth(admin.credential),'state'));}finally{other.close();}
 const reopened=new FederationNode(config);try{assert.equal(authenticateStaff(reopened,`Bearer ${admin.credential}`).id,admin.account.id);}finally{reopened.close();}
 assert.ok(!JSON.stringify(node.state()).includes(admin.credential));assert.ok(!JSON.stringify(node.store.all('staff')).includes(admin.credential));assert.ok(!JSON.stringify(node.state()).includes('credentialHash'));advance(30*86400000);assert.equal(auth(admin.credential),null);
});
test('role changes, disabling and rotation revoke existing principals permanently',t=>{const {node,auth,action}=fixture(t);const user=action({action:'staff-create',name:'Casey Coordinator',role:'coordinator'});const old=auth(user.credential);assert.equal(authorizeStaff(node,old,'prepare').role,'coordinator');assert.throws(()=>authorizeStaff(node,old,'approve-intent'));
 const changed=action({action:'staff-update',id:user.account.id,role:'viewer',active:true});assert.equal(auth(user.credential),null);assert.throws(()=>authorizeStaff(node,old,'state'));assert.ok(auth(changed.credential));assert.throws(()=>authorizeStaff(node,auth(changed.credential),'prepare'));
 action({action:'staff-update',id:user.account.id,role:'viewer',active:false});assert.equal(auth(changed.credential),null);const enabled=action({action:'staff-update',id:user.account.id,role:'viewer',active:true});assert.equal(auth(changed.credential),null);const rotated=action({action:'staff-rotate',id:user.account.id});assert.equal(auth(enabled.credential),null);assert.ok(auth(rotated.credential));
 assert.throws(()=>node.actorContext.run(auth(rotated.credential),()=>staffAction(node,{action:'staff-create',name:'Mallory',role:'administrator'})));assert.throws(()=>staffAction(node,{action:'staff-list'}));
});
test('last administrator protection, explicit recovery and audit attribution',t=>{const {node,admin,auth,action,advance}=fixture(t);assert.throws(()=>action({action:'staff-update',id:admin.account.id,role:'viewer',active:true}),/last usable/);const created=action({action:'staff-create',name:'Robin Reviewer',role:'approver'});const audit=node.store.all('audit').find(e=>e.action==='staff_created');assert.equal(audit.actor.id,admin.account.id);assert.equal(audit.actor.role,'administrator');assert.throws(()=>recoverStaff(node,created.account.id));advance(31*86400000);assert.equal(auth(admin.credential),null);const recovered=recoverStaff(node,admin.account.id);assert.ok(auth(recovered.credential));assert.equal(auth(admin.credential),null);});
test('HTTP enforces every role boundary on dashboard and CLI routes, ignoring supplied actor',async t=>{const {node,config,admin,action}=fixture(t);const {server}=createNodeServer(config,{node});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));});const origin=`http://127.0.0.1:${server.address().port}`;
 const post=async(credential,command,path='/dashboard/api')=>{const r=await fetch(origin+path,{method:'POST',headers:{Authorization:`Bearer ${credential}`,...(path==='/dashboard/api'?{Origin:origin}:{})},body:JSON.stringify(command)});return {status:r.status,body:await r.json()};};
 assert.equal((await post('a'.repeat(64),{action:'state'})).status,403);
 for(const role of ['viewer','coordinator','approver']){const staff=action({action:'staff-create',name:`Test ${role}`,role});for(const path of ['/dashboard/api','/admin']){assert.equal((await post(staff.credential,{action:'state'},path)).status,200);for(const denied of permissions.administrator.filter(a=>!permissions[role].includes(a))){assert.equal((await post(staff.credential,{action:denied,id:admin.account.id,actor:admin.account},path)).status,403,`${role} ${denied} ${path}`);}}}
 const list=(await post(admin.credential,{action:'staff-list'})).body;assert.doesNotMatch(JSON.stringify(list),/credentialHash|cmstaff\./);assert.equal((await post(admin.credential,{action:'staff-list',actor:'forged'})).status,400);
 const now=Date.now(),exportData={format:'civicmesh-offers/1',owner:'harbor',source:{system:'local-export',revision:1,observedAt:now},offers:[{sourceId:'batch-1',category:'pantry_boxes',unit:'box',quantity:3,zone:'Alameda',availableFrom:now,availableUntil:now+3600000,visibility:'network'}]};
 const preview=await post(admin.credential,{action:'import-preview',export:exportData},'/admin');assert.equal(preview.status,200);assert.equal(node.store.all('offers').length,0);
 assert.equal((await post(admin.credential,{action:'import-apply',export:exportData,fingerprint:'0'.repeat(64)},'/admin')).status,400);
 assert.equal((await post(admin.credential,{action:'import-apply',export:exportData,fingerprint:preview.body.result.fingerprint},'/admin')).status,200);
 assert.equal(node.store.all('offers').length,1);
 const readOnly=action({action:'staff-create',name:'Read Only',role:'viewer'});
 assert.equal(Object.hasOwn((await post(readOnly.credential,{action:'state'},'/admin')).body.result,'audit'),false);
 assert.equal(Object.hasOwn((await post(admin.credential,{action:'state'},'/admin')).body.result,'audit'),true);
 const viewer=action({action:'staff-create',name:'Disabled viewer',role:'viewer'});action({action:'staff-update',id:viewer.account.id,role:'viewer',active:false});assert.equal((await post(viewer.credential,{action:'state'})).status,403);
});
