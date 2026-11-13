import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync, rmdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { OAuthStore, privateRead } from './oauth-store.js';
import { AirtablePreview, connectionSchema } from './airtable.js';

export const oauthScopes = 'data.records:read schema.bases:read';
export const callbackPath = '/airtable/oauth/callback';
const opaque = z.string().min(1).max(16384);
const resource = prefix => z.string().regex(new RegExp(`^${prefix}[A-Za-z0-9]{14}$`));
const equal = (a,b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const random = () => randomBytes(32).toString('base64url');
const digest = s => createHash('sha256').update(s).digest('base64url');
export function loadOAuth(config) {
  const directory = dirname(config.database);
  let client;
  try { client = JSON.parse(privateRead(join(directory, 'airtable-oauth-client.json'),8192)); }
  catch(e) { if(e.code==='ENOENT') return null; throw new Error('Airtable OAuth setup invalid'); }
  const parsed=z.object({clientId:z.string().min(1).max(256),clientSecret:z.string().min(1).max(4096).optional(),redirectUri:z.string().url()}).strict().parse(client);
  const redirect=new URL(parsed.redirectUri);
  if(!['http:'].includes(redirect.protocol)||!['localhost','127.0.0.1'].includes(redirect.hostname)||Number(redirect.port)!==config.port||redirect.pathname!==callbackPath||redirect.search||redirect.hash||redirect.username||redirect.password) throw new Error('OAuth redirect must match this local node');
  return new AirtableOAuth({organization:config.id,client:parsed,store:new OAuthStore(join(directory,'airtable-oauth'),config.id)});
}
export class AirtableOAuth {
  constructor({organization,client,store,fetchImpl=fetch,clock=Date.now}) {
    this.organization=organization;this.client=client;this.store=store;this.fetch=fetchImpl;this.clock=clock;this.pending=new Map();this.previewRunning=false;
    this.cookieName=`cm_airtable_${digest(client.redirectUri+organization).slice(0,16)}`;
  }
  state(){const s=this.store.read();return {configured:true,connected:!!s.tokens,status:s.tokens?'connected':s.reason||'disconnected',mapping:s.mapping||null,scopes:s.tokens?oauthScopes.split(' '):[],mode:'preview-only'};}
  start(origin){
    if(origin!==new URL(this.client.redirectUri).origin)throw new Error('Open the dashboard at its configured OAuth address');
    const state=random(),binding=random(),verifier=random(); const current=this.store.read();
    // One pending consent per node. Repeated starts invalidate older browser flows.
    this.pending.clear();this.pending.set(state,{binding:digest(binding),verifier,generation:current.generation,expires:this.clock()+600000});
    const url=new URL('https://airtable.com/oauth2/v1/authorize');
    for(const [k,v] of Object.entries({client_id:this.client.clientId,redirect_uri:this.client.redirectUri,response_type:'code',scope:oauthScopes,state,code_challenge:digest(verifier),code_challenge_method:'S256'}))url.searchParams.set(k,v);
    return {url:url.href,cookie:`${this.cookieName}=${binding}; HttpOnly; SameSite=Lax; Path=${callbackPath}; Max-Age=600`};
  }
  async callback(params,cookie){
    const state=params.get('state');const pending=this.pending.get(state);
    if(!pending||pending.expires<=this.clock()||!equal(pending.binding,digest(cookie||'')))throw new Error('Authorization expired or invalid');
    this.pending.delete(state);
    if([...params.keys()].some(k=>params.getAll(k).length!==1)||params.has('error')||!params.get('code')||params.get('code').length>4096||params.get('code_challenge')!==digest(pending.verifier)||params.get('code_challenge_method')!=='S256')throw new Error('Authorization declined or invalid');
    if(this.store.read().generation!==pending.generation)throw new Error('Connection changed');
    const tokens=await this.exchange({grant_type:'authorization_code',code:params.get('code'),code_verifier:pending.verifier,redirect_uri:this.client.redirectUri});
    const current=this.store.read();if(current.generation!==pending.generation)throw new Error('Connection changed');
    this.store.update(pending.generation, s=>({generation:s.generation+1,tokens}));
  }
  async exchange(fields){
    const headers={'Content-Type':'application/x-www-form-urlencoded'};
    if(this.client.clientSecret)headers.Authorization=`Basic ${Buffer.from(`${this.client.clientId}:${this.client.clientSecret}`).toString('base64url')}`;
    const response=await this.fetch('https://airtable.com/oauth2/v1/token',{method:'POST',headers,body:new URLSearchParams({...fields,client_id:this.client.clientId}),redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!response.ok){await response.body?.cancel();throw new Error('Authorization unavailable; reconnect');}
    const t=await bounded(response);
    opaque.parse(t.access_token);opaque.parse(t.refresh_token);
    if(typeof t.token_type!=='string'||t.token_type.trim().toLowerCase()!=='bearer'||typeof t.scope!=='string'||t.scope.split(' ').sort().join(' ')!==oauthScopes.split(' ').sort().join(' '))throw new Error('Unexpected OAuth permissions');
    z.number().int().positive().max(86400).parse(t.expires_in);z.number().int().positive().parse(t.refresh_expires_in);
    return {access:t.access_token,refresh:t.refresh_token,expires:this.clock()+t.expires_in*1000,refreshExpires:this.clock()+t.refresh_expires_in*1000};
  }
  disconnect(){this.pending.clear();this.store.update(null,s=>({generation:s.generation+1,reason:'disconnected'}));return {disconnected:true,providerRevocationRequired:true};}
  invalidate(generation){if(this.store.read().generation===generation)this.store.update(generation,s=>({generation:s.generation+1,reason:'reconnect-required'}));}
  async credential(){
    let s=this.store.read();if(!s.tokens)throw new Error('Connect Airtable first');
    if(s.tokens.expires>this.clock()+60000)return s.tokens.access;
    // Exclusive across dashboard and MCP processes. Never retry an uncertain rotation.
    const lock=join(this.store.directory,'refresh.lock');
    try{mkdirSync(lock,{mode:0o700});}catch{throw new Error('Credential refresh busy; retry later');}
    try{
      s=this.store.read();if(!s.tokens)throw new Error('Connect Airtable first');
      if(s.tokens.expires>this.clock()+60000)return s.tokens.access;
      if(s.tokens.refreshExpires<=this.clock())throw new Error('Authorization expired');
      const tokens=await this.exchange({grant_type:'refresh_token',refresh_token:s.tokens.refresh});
      const current=this.store.read();if(current.generation!==s.generation)throw new Error('Connection changed');
      this.store.update(s.generation,current=>({...current,tokens}));return tokens.access;
    }catch{this.invalidate(s.generation);throw new Error('Reconnect Airtable to restore access');}
    finally{rmdirSync(lock);}
  }
  async metadata(path){
    const generation=this.store.read().generation,token=await this.credential();
    if(this.store.read().generation!==generation)throw new Error('Connection changed');
    const response=await this.fetch(`https://api.airtable.com/v0/meta/${path}`,{method:'GET',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!response.ok){await response.body?.cancel();if([401,403].includes(response.status))this.invalidate(generation);throw new Error('Airtable metadata unavailable');}
    const data=await bounded(response);if(this.store.read().generation!==generation)throw new Error('Connection changed');return data;
  }
  async bases(){const d=await this.metadata('bases');if(d.offset)throw new Error('Too many bases; authorize only the dedicated base');return z.array(z.object({id:resource('app'),name:z.string().max(1000)})).max(100).parse(d.bases);}
  async tables(base){resource('app').parse(base);const d=await this.metadata(`bases/${base}/tables`);return z.array(z.object({id:resource('tbl'),name:z.string().max(1000),fields:z.array(z.object({id:resource('fld'),name:z.string().max(1000),type:z.string().max(100)})).max(500)})).max(100).parse(d.tables);}
  async configure(mapping){
    const current=this.store.read();if(!current.tokens)throw new Error('Connect Airtable first');
    const c=connectionSchema.parse({...mapping,organization:this.organization,enabled:true,generation:current.generation+1});
    const tables=await this.tables(c.baseId),table=tables.find(t=>t.id===c.tableId);
    if(!table||Object.values(c.fields).some(id=>!table.fields.some(f=>f.id===id)))throw new Error('Choose fields from the selected table');
    const latest=this.store.read();if(latest.generation!==current.generation)throw new Error('Connection changed');
    this.store.update(current.generation,s=>({...s,generation:c.generation,mapping:{baseId:c.baseId,tableId:c.tableId,fields:c.fields}}));return this.state();
  }
  async preview(){
    if(this.previewRunning)throw new Error('Preview already running');
    this.previewRunning=true;
    try {
    const current=this.store.read();if(!current.tokens||!current.mapping)throw new Error('Connect and select inventory fields first');
    const connection=()=>{const s=this.store.read();if(!s.tokens||!s.mapping)throw new Error();return connectionSchema.parse({...s.mapping,organization:this.organization,enabled:true,generation:s.generation});};
    const preview=new AirtablePreview({connection,credential:()=>this.credential(),fetchImpl:async(...args)=>{const response=await this.fetch(...args);if([401,403].includes(response.status))this.invalidate(current.generation);return response;}});
    return await preview.read();
    } finally {this.previewRunning=false;}
  }
}
async function bounded(response){
 const reader=response.body?.getReader();if(!reader)throw new Error('Empty response');let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024*1024)throw new Error('Response too large');chunks.push(value);}return JSON.parse(Buffer.concat(chunks));}finally{await reader.cancel();reader.releaseLock();}
}
