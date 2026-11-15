import {bootstrapStaff,authenticateStaff,staffAction} from '../src/federation/staff.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,chmodSync,statSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {OAuthStore} from '../src/connectors/oauth-store.js';
import {AirtableOAuth,oauthScopes,callbackPath,loadOAuth} from '../src/connectors/airtable-oauth.js';
import {initialize,loadConfig} from '../src/federation/config.js';
import {createNodeServer} from '../src/federation/http.js';
const baseId='app'+ 'a'.repeat(14),tableId='tbl'+'b'.repeat(14);
const names=['category','unit','zone','quantity','availableFrom','availableUntil'];
const fields=Object.fromEntries(names.map((n,i)=>[n,'fld'+String(i).repeat(14)]));
const mapping={baseId,tableId,fields};
const tokenResponse=()=>({access_token:'opaque-access-secret',refresh_token:'opaque-refresh-secret',expires_in:3600,refresh_expires_in:5184000,scope:oauthScopes,token_type:'Bearer '});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
function fixture(t,options={}){const dir=mkdtempSync(join(tmpdir(),'cm-oauth-'));t.after(()=>rmSync(dir,{force:true,recursive:true}));const store=new OAuthStore(dir,'harbor');const client={clientId:'test-client',redirectUri:`http://127.0.0.1:8800${callbackPath}`};const oauth=new AirtableOAuth({organization:'harbor',client,store,...options});return {dir,store,oauth,client};}
function flow(oauth){const start=oauth.start(new URL(oauth.client.redirectUri).origin),url=new URL(start.url);return {url,cookie:start.cookie.split(';')[0].split('=')[1],params:new URLSearchParams({state:url.searchParams.get('state'),code:'test-code',code_challenge:url.searchParams.get('code_challenge'),code_challenge_method:'S256'})};}
async function connect(oauth){const f=flow(oauth);await oauth.callback(f.params,f.cookie);return f;}

test('PKCE, exact read-only scopes, browser binding, one-use callbacks and encrypted persistence',async t=>{
 const requests=[];const {oauth,store,dir,client}=fixture(t,{fetchImpl:async(url,opts)=>{requests.push({url,opts});return json(tokenResponse());}});
 const f=flow(oauth);assert.equal(f.url.searchParams.get('scope'),oauthScopes);assert.equal(f.url.searchParams.get('code_challenge_method'),'S256');
 await assert.rejects(oauth.callback(f.params,'wrong-browser'));assert.equal(requests.length,0);
 await oauth.callback(f.params,f.cookie);assert.equal(requests.length,1);
 const body=requests[0].opts.body;assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),f.params.get('code_challenge'));
 assert.equal(requests[0].url,'https://airtable.com/oauth2/v1/token');assert.equal(requests[0].opts.redirect,'error');assert.ok(!requests[0].opts.headers.Authorization);assert.equal(body.get('redirect_uri'),client.redirectUri);
 await assert.rejects(oauth.callback(f.params,f.cookie));assert.equal(requests.length,1);
 assert.equal(oauth.state().connected,true);assert.doesNotMatch(JSON.stringify(oauth.state()),/opaque-access|opaque-refresh/);
 assert.doesNotMatch(readFileSync(store.path,'utf8'),/opaque-access|opaque-refresh/);assert.equal(statSync(store.path).mode&0o777,0o600);
 assert.equal(new OAuthStore(dir,'harbor').read().tokens.access,'opaque-access-secret');
 assert.throws(()=>new OAuthStore(dir,'garden').read());
});
test('expired, cancelled, duplicate and mismatched callbacks never exchange a code',async t=>{
 let now=1000,calls=0;const {oauth}=fixture(t,{clock:()=>now,fetchImpl:async()=>{calls++;return json(tokenResponse());}});
 let f=flow(oauth);now+=600001;await assert.rejects(oauth.callback(f.params,f.cookie));
 for(const change of [p=>p.set('error','access_denied'),p=>p.append('state','duplicate'),p=>p.set('code_challenge','bad'),p=>p.delete('code')]){f=flow(oauth);change(f.params);await assert.rejects(oauth.callback(f.params,f.cookie));}
 f=flow(oauth);oauth.disconnect();await assert.rejects(oauth.callback(f.params,f.cookie));assert.equal(calls,0);
 assert.throws(()=>oauth.start('https://attacker.invalid'));
});
test('rejects extra write scopes and malformed token responses',async t=>{
 let reply=tokenResponse();const {oauth}=fixture(t,{fetchImpl:async()=>json(reply)});
 for(const bad of [{scope:oauthScopes+' data.records:write'},{refresh_token:''},{expires_in:-1},{token_type:'MAC'}]){reply={...tokenResponse(),...bad};await assert.rejects(connect(oauth));assert.equal(oauth.state().connected,false);}
});
test('node-local disconnect defeats an in-flight callback and another node cannot complete it',async t=>{
 let release;const {oauth}=fixture(t,{fetchImpl:()=>new Promise(r=>release=()=>r(json(tokenResponse())))});const other=fixture(t).oauth;
 const f=flow(oauth);await assert.rejects(other.callback(f.params,f.cookie));const pending=oauth.callback(f.params,f.cookie);oauth.disconnect();release();await assert.rejects(pending);assert.equal(oauth.state().connected,false);
});
test('refresh rotates once across shared-vault consumers; concurrent refresh fails closed and revoked refresh clears credentials',async t=>{
 let now=1000,release,calls=0;const {oauth,store,client}=fixture(t,{clock:()=>now,fetchImpl:async()=>{calls++;if(calls===1)return json(tokenResponse());return new Promise(r=>release=()=>r(json({...tokenResponse(),access_token:'rotated'})));}});
 await connect(oauth);now+=3600000;
 const other=new AirtableOAuth({organization:'harbor',client,store:new OAuthStore(store.directory,'harbor'),clock:()=>now,fetchImpl:()=>{throw new Error('must not refresh twice');}});
 const pending=oauth.credential();await assert.rejects(other.credential(),/busy/);release();assert.equal(await pending,'rotated');assert.equal(await other.credential(),'rotated');assert.equal(calls,2);
 now+=3600000;oauth.fetch=async()=>json({error:'invalid_grant'},400);await assert.rejects(oauth.credential());assert.equal(oauth.state().status,'reconnect-required');assert.ok(!store.read().tokens);
});
test('disconnect during refresh cannot resurrect credentials',async t=>{
 let now=0,release;const {oauth}=fixture(t,{clock:()=>now,fetchImpl:async()=>json(tokenResponse())});await connect(oauth);now=3600000;oauth.fetch=()=>new Promise(r=>release=()=>r(json(tokenResponse())));const pending=oauth.credential();oauth.disconnect();release();await assert.rejects(pending);assert.equal(oauth.state().connected,false);
});
test('metadata projection, allowlisted mapping and previews exclude private fields; provider revocation fails closed',async t=>{
 const {oauth,store}=fixture(t,{fetchImpl:async()=>json(tokenResponse())});await connect(oauth);
 oauth.fetch=async input=>{const url=String(input);return url.includes('/meta/bases/')?json({tables:[{id:tableId,name:'Inventory',description:'private',fields:names.map(n=>({id:fields[n],name:n,type:'singleLineText',description:'private'}))}]}):url.endsWith('/meta/bases')?json({bases:[{id:baseId,name:'Synthetic',permissionLevel:'create'}]}):json({records:[{id:'rec'+'c'.repeat(14),fields:{...Object.fromEntries(names.map((n,i)=>[fields[n],['prepared_meals','meal','Alameda',20,'2026-11-13T12:00:00Z','2026-11-13T18:00:00Z'][i]])),privateNote:'PRIVATE_SENTINEL'}}]});};
 assert.deepEqual(await oauth.bases(),[{id:baseId,name:'Synthetic'}]);assert.doesNotMatch(JSON.stringify(await oauth.tables(baseId)),/description|private/);
 await assert.rejects(oauth.configure({...mapping,fields:{...fields,category:'fld'+'x'.repeat(14)}}));
 await oauth.configure(mapping);const preview=await oauth.preview();assert.equal(preview.rows.length,1);assert.doesNotMatch(JSON.stringify(preview),/PRIVATE_SENTINEL|privateNote/);
 const before=store.read().generation;oauth.fetch=async()=>json({},403);await assert.rejects(oauth.preview());assert.equal(oauth.state().status,'reconnect-required');assert.ok(store.read().generation>before);
});
test('disconnect while metadata or preview is in flight discards the response',async t=>{
 const {oauth,store}=fixture(t,{fetchImpl:async()=>json(tokenResponse())});await connect(oauth);store.update(null,s=>({...s,mapping}));
 let release;oauth.fetch=()=>new Promise(r=>release=()=>r(json({bases:[]})));const pending=oauth.bases();await new Promise(r=>setImmediate(r));oauth.disconnect();release();await assert.rejects(pending);
});
test('private files, tampered vaults, and stale locks fail closed',t=>{
 const {oauth,store}=fixture(t);store.write({generation:1});chmodSync(store.keyPath,0o644);assert.throws(()=>new OAuthStore(store.directory,'harbor'));chmodSync(store.keyPath,0o600);
 const encrypted=JSON.parse(readFileSync(store.path));encrypted.data='AAAA';writeFileSync(store.path,JSON.stringify(encrypted));assert.throws(()=>oauth.state());
 mkdirSync(join(store.directory,'write.lock'));assert.throws(()=>store.update(null,s=>s));
});
test('dashboard OAuth endpoints require this node operator and same origin; callback never leaks secrets',async t=>{
 const root=mkdtempSync(join(tmpdir(),'cm-oauth-http-'));t.after(()=>rmSync(root,{force:true,recursive:true}));initialize(root,19880);const config=loadConfig(join(root,'harbor','node.json'));
 const {oauth}=fixture(t,{fetchImpl:async()=>json(tokenResponse())});const {server,node}=createNodeServer(config,{oauth});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));node.close();});
 const credential=bootstrapStaff(node,'Test administrator').credential;
 const origin=`http://127.0.0.1:${server.address().port}`;oauth.client.redirectUri=origin+callbackPath;
 const post=(action,headers={})=>fetch(origin+'/dashboard/api',{method:'POST',headers:{Origin:origin,Authorization:`Bearer ${credential}`,...headers},body:JSON.stringify({action})});
 for(const action of ['airtable-connect','airtable-disconnect','airtable-status','airtable-bases','airtable-preview']){assert.equal((await post(action,{Authorization:'Bearer invalid'})).status,403);assert.equal((await post(action,{Origin:'https://evil.invalid'})).status,403);}
 const started=await post('airtable-connect');assert.match(started.headers.get('set-cookie'),/HttpOnly; SameSite=Lax/);const cookie=started.headers.get('set-cookie').split(';')[0];const url=new URL((await started.json()).result.url);
 const query=new URLSearchParams({state:url.searchParams.get('state'),code:'opaque-code',code_challenge:url.searchParams.get('code_challenge'),code_challenge_method:'S256'});
 assert.equal((await fetch(origin+callbackPath+'?'+query)).status,400);
 const result=await fetch(origin+callbackPath+'?'+query,{headers:{Cookie:cookie}});assert.equal(result.status,200);assert.doesNotMatch(await result.text(),/opaque-code|opaque-access|opaque-refresh/);assert.equal(result.headers.get('referrer-policy'),'no-referrer');
 const status=await (await post('airtable-status')).json();assert.equal(status.result.connected,true);await post('airtable-disconnect');assert.equal(oauth.state().connected,false);
 const again=await post('airtable-connect'),pending=new URL((await again.json()).result.url),pendingCookie=again.headers.get('set-cookie').split(';')[0];
 const principal=authenticateStaff(node,`Bearer ${credential}`);node.actorContext.run(principal,()=>staffAction(node,{action:'staff-rotate',id:principal.id}));
 const revokedQuery=new URLSearchParams({state:pending.searchParams.get('state'),code:'revoked-code',code_challenge:pending.searchParams.get('code_challenge'),code_challenge_method:'S256'});
 assert.equal((await fetch(origin+callbackPath+'?'+revokedQuery,{headers:{Cookie:pendingCookie}})).status,400);assert.equal(oauth.state().connected,false);
});
test('configuration stays node-local and rejects mismatched callbacks and unsafe file permissions',t=>{
 const root=mkdtempSync(join(tmpdir(),'cm-oauth-config-'));t.after(()=>rmSync(root,{force:true,recursive:true}));const config={id:'harbor',port:8800,database:join(root,'node.sqlite')};assert.equal(loadOAuth(config),null);
 const path=join(root,'airtable-oauth-client.json');const client={clientId:'client',redirectUri:'http://127.0.0.1:8800'+callbackPath};writeFileSync(path,JSON.stringify(client),{mode:0o600});assert.ok(loadOAuth(config));
 for(const redirectUri of ['https://evil.invalid'+callbackPath,'http://127.0.0.1:8801'+callbackPath,client.redirectUri+'?redirect=evil']){writeFileSync(path,JSON.stringify({...client,redirectUri}));assert.throws(()=>loadOAuth(config));}
});
