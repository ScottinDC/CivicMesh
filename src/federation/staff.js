import {randomBytes,randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';

export const roles=['viewer','coordinator','approver','administrator'];
const read=['plugin-call','state','match-offers','airtable-status'];
const coordinate=['operations-report','task-create','task-assign','task-state','thread-list','thread-link','thread-end','community-read','community-save','community-discard','community-review','community-event','community-cancel','board-fetch','food-shift','food-feedback','pickup-link','food-step','food-assign','food-release','sync','prepare','propose-run','coordinate','status','cancel','flush','pickup-run','deliver-run','cancel-run','fulfill'];
const approve=['receipt-review','board-send','board-decide','approve-intent','approve-reservation','approve-run'];
const administer=['plugin-export','plugin-toggle','plugin-grant','plugin-renew','plugin-revoke','community-directory','update-fetch','update-stage','update-apply','update-share','update-rollback','community-introduce','community-divide','community-location','board-review','board-delete','board-export','board-public','board-need','board-close','staff-invite','staff-revoke-invite','food-preferences','food-schedule','live-review','partner-inspect','partner-accept','partner-remove','sheet-preview','sheet-apply','food-correct','food-alerts','desk-profile','desk-invite','food-intake','food-skip','food-target','app-issue','app-revoke','ledger-check','receipt-sign','receipt-import','staff-list','staff-create','staff-update','staff-rotate','connection','visibility','publish','import-preview','import-apply','airtable-connect','airtable-disconnect','airtable-bases','airtable-tables','airtable-configure','airtable-preview'];
export const permissions=Object.freeze({viewer:read,coordinator:[...read,...coordinate],approver:[...read,...coordinate,...approve],administrator:[...read,...coordinate,...approve,...administer]});
const name=z.string().trim().min(2).max(80).regex(/^[^\u0000-\u001f\u007f]+$/);
export { name as staffName };
export const staffCommands=[
 z.object({action:z.literal('staff-invite'),name,role:z.enum(['viewer','coordinator','approver'])}).strict(),
 z.object({action:z.literal('staff-revoke-invite'),id:z.string().uuid()}).strict(),
 z.object({action:z.literal('staff-list')}).strict(),
 z.object({action:z.literal('staff-create'),name,role:z.enum(roles)}).strict(),
 z.object({action:z.literal('staff-update'),id:z.string().uuid(),role:z.enum(roles),active:z.boolean()}).strict(),
 z.object({action:z.literal('staff-rotate'),id:z.string().uuid()}).strict()
];
const commandSchema=z.discriminatedUnion('action',staffCommands);
const digest=(node,token)=>createHash('sha256').update(node+'\0'+token).digest('hex');
const publicStaff=({credentialHash,...record})=>record;
function issue(node,record){
 const credential=`cmstaff.${record.id}.${randomBytes(32).toString('base64url')}`;
 record.credentialHash=digest(node.id,credential);record.credentialVersion=(record.credentialVersion||0)+1;
 record.expiresAt=node.clock()+30*86400000;
 node.store.put('staff',record);
 return {account:publicStaff(record),credential};
}
export function bootstrapStaff(node,displayName){
 const parsed=name.parse(displayName);
 return node.store.transaction(()=>{
  if(node.store.get('meta','staff-bootstrap')||node.store.all('staff').length)throw new Error('Staff already bootstrapped; use an administrator account');
  const result=issue(node,{id:randomUUID(),name:parsed,role:'administrator',active:true,createdAt:node.clock()});
  node.store.put('meta',{id:'staff-bootstrap',at:node.clock()});
  node.audit('staff_bootstrapped',result.account.id);
  return result;
 });
}
export function authenticateStaff(node,header){
 if(typeof header!=='string'||header.length>200)return null;
 const match=/^Bearer (cmstaff\.([a-f0-9-]{36})\.[A-Za-z0-9_-]{43})$/.exec(header);if(!match)return null;
 const record=node.store.get('staff',match[2]);
 if(!record?.active||record.expiresAt<=node.clock()||!roles.includes(record.role))return null;
 const a=Buffer.from(digest(node.id,match[1]),'hex'),b=Buffer.from(record.credentialHash||'','hex');
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 return {...publicStaff(record),node:node.id};
}
export function authorizeStaff(node,principal,action){
 const current=principal?.node===node.id&&node.store.get('staff',principal.id);
 if(!current?.active||current.expiresAt<=node.clock()||current.credentialVersion!==principal.credentialVersion||!permissions[current.role]?.includes(action))throw new Error('Staff permission denied');
 return {...publicStaff(current),node:node.id};
}
export function staffAction(node,raw){
 const c=commandSchema.parse(raw);
 // Never accept a caller-supplied actor; the HTTP handler installs the principal.
 authorizeStaff(node,node.actorContext.getStore(),c.action);
 return node.store.transaction(()=>{
  if(c.action==='staff-invite'||c.action==='staff-revoke-invite')throw Error('Use the local desk');
  if(c.action==='staff-list')return node.store.all('staff').map(publicStaff);
  if(c.action==='staff-create'){
   if(node.store.all('staff').length>=200)throw new Error('Staff account limit reached');
   const result=issue(node,{id:randomUUID(),name:c.name,role:c.role,active:true,createdAt:node.clock()});node.audit('staff_created',result.account.id);return result;
  }
  const record=node.store.get('staff',c.id);if(!record)throw new Error('Unknown staff account');
  if(c.action==='staff-rotate'){if(!record.active)throw new Error('Enable account before rotating');const result=issue(node,record);node.audit('staff_credential_rotated',record.id);return result;}
  if(record.active&&record.role==='administrator'&&(!c.active||c.role!=='administrator')&&!node.store.all('staff').some(s=>s.id!==record.id&&s.active&&s.role==='administrator'&&s.expiresAt>node.clock()))throw new Error('Cannot remove the last usable administrator');
  record.active=c.active;record.role=c.role;record.credentialVersion++;
  // Disable/demotion invalidates the old credential permanently; re-enable issues a new credential.
  record.credentialHash='';
  const result=record.active?issue(node,record):publicStaff(record);
  if(!record.active)node.store.put('staff',record);node.audit('staff_updated',record.id);return result;
 });
}

// Explicit local OS-administrator recovery; never exposed over HTTP/MCP.
export function recoverStaff(node,id){
 return node.store.transaction(()=>{
  const record=node.store.get('staff',id);
  if(!record||record.role!=='administrator')throw new Error('Existing administrator required');
  record.active=true;const result=issue(node,record);node.audit('staff_local_recovery',id);return result;
 });
}

// Invitations live only on this desk. Activation rechecks the issuing administrator.
export function staffInvites(node){
 const pending=new Map();
 return {
  list(){
   return [...pending.values()].filter(v=>v.expires>node.clock()).map(({id,name,expires})=>({id,name,expires}));
  },
  manage(owner,c){
   authorizeStaff(node,owner,c.action);
   for(const [key,v] of pending)if(v.expires<=node.clock()||v.id===c.id)pending.delete(key);
   if(c.action==='staff-revoke-invite'){node.audit('invite_revoked',c.id);return {revoked:true};}
   if(pending.size>=50)throw Error('Too many pending invitations');
   const token=randomBytes(32).toString('base64url'),id=randomUUID(),expires=node.clock()+3600000;
   pending.set(digest(node.id,token),{id,expires,owner,name:c.name,role:c.role});
   node.audit('invite_created',id);
   return {token,id,expires};
  },
  activate(header){
   if(!/^Bearer [A-Za-z0-9_-]{43}$/.test(header))throw Error('Invalid invitation');
   const key=digest(node.id,header.slice(7)),v=pending.get(key);
   if(!v||v.expires<=node.clock())throw Error('Expired invitation');
   pending.delete(key);
   return node.actorContext.run(v.owner,()=>staffAction(node,{action:'staff-create',name:v.name,role:v.role}));
  }
 };
}
