import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {appAction,issueApp,revokeApp,scopes,enabled,usable} from './api.js';
import {catalog} from './policy.js';
import {updateState} from '../federation/updates.js';
import {authorizeStaff} from '../federation/staff.js';
import {fingerprint,nodeId} from '../federation/protocol.js';

const id=z.string().uuid();
const profile=z.enum(catalog.map(p=>p.id));
const days=z.number().int().min(1).max(30);
const action=name=>z.literal(name);
const distinct=list=>new Set(list).size===list.length;
export const pluginCommands=[
  z.object({action:action('plugin-export'),profile}).strict(),
  z.object({action:action('plugin-toggle'),profile,enabled:z.boolean()}).strict(),
  z.object({action:action('plugin-grant'),profile,staffId:id.optional(),days,
    peers:z.array(nodeId).max(100).refine(distinct),
    scopes:z.array(z.enum(scopes)).nonempty().max(scopes.length).refine(distinct)}).strict(),
  z.object({action:action('plugin-renew'),id,days,revision:z.number().int().nonnegative()}).strict(),
  z.object({action:action('plugin-revoke'),id}).strict(),
  z.object({action:action('plugin-call'),id,request:z.object({
    action:z.string().max(30),input:z.unknown()
  }).strict()}).strict()
];
const parse=z.discriminatedUnion('action',pluginCommands);
const readOnly=new Set(['search','preview','activity']);

function checkAssignment(node,staffId,selected){
  if(!staffId)return;
  const account=node.store.get('staff',staffId);
  if(!account?.active||account.expiresAt<=node.clock())throw Error('Choose an active staff account');
  if(account.role==='viewer'&&selected.some(s=>!readOnly.has(s)))throw Error('Viewers can only search, preview and read activity');
}

export function pluginState(node){
  const actor=authorizeStaff(node,node.actorContext.getStore(),'plugin-call');
  const admin=actor.role==='administrator';
  const grants=[];
  for(const g of node.store.all('apps')){
    const available=usable(node,g);
    if(!admin&&(g.staffId!==actor.id||!available))continue;
    grants.push({id:g.id,profile:g.profile.id,version:g.profile.version,policyVersion:g.policy?.version??0,
      peers:g.peers,scopes:g.scopes,expiresAt:g.expiresAt,staffId:g.staffId,revision:g.revision??0,
      available,launch:available&&g.staffId===actor.id});
  }
  if(!admin)return {grants};
  const staff=node.store.all('staff').map(({id,name,role,active,expiresAt})=>({id,name,role,active:active&&expiresAt>node.clock()}));
  const enabledProfiles=catalog.filter(p=>enabled(node,p.id)).map(p=>p.id);
  return {grants,staff,enabledProfiles,scopes};
}

export function managePlugin(node,raw){
  const c=parse.parse(raw);
  const actor=authorizeStaff(node,node.actorContext.getStore(),c.action);
  if(c.action==='plugin-call'){
    const grant=node.store.get('apps',c.id);
    if(!grant||grant.staffId!==actor.id||!usable(node,grant))throw Error('Plugin assignment unavailable');
    return node.actorContext.run({type:'app',id:grant.id,name:grant.profile.id,role:'app',staffId:actor.id},
      ()=>appAction(node,grant,c.request));
  }
  if(c.action==='plugin-export'){
    const p=catalog.find(p=>p.id===c.profile);
    const matches=t=>p.resources.some(r=>r.category===t.category&&r.unit===t.unit);
    const records=['intents','reservations'].flatMap(bucket=>node.store.all(bucket)
      .filter(i=>matches(i.terms)).map(({id,status,terms,verifiedAt})=>({id,status,terms,verifiedAt})));
    const ids=new Set(records.map(r=>r.id));
    const receipts=node.store.all('receipts').map(r=>r.receipt).filter(r=>ids.has(r.reservationId));
    const reviews=node.store.all('receipt_review_history').filter(r=>ids.has(r.reservationId));
    const workflows=node.store.all('workflow_history').filter(r=>r.profile===p.id&&ids.has(r.reservationId));
    const entities=new Set([...workflows.map(r=>r.id),...ids,p.id,...receipts.map(fingerprint),...reviews.map(r=>r.id)]);
    for(const g of node.store.all('apps'))if(g.profile.id===p.id)entities.add(g.id);
    for(const g of node.store.all('grant_profiles'))if(g.profile===p.id)entities.add(g.id);
    const audit=node.store.all('audit').filter(e=>entities.has(e.entity)||e.actor?.type==='app'&&entities.has(e.actor.id));
    node.audit('plugin_exported',p.id);
    return {node:node.id,profile:p.id,at:node.clock(),records,receipts,reviews,workflows,audit};
  }
  if(c.action==='plugin-toggle'){
    return node.store.transaction(()=>{
      node.store.put('plugin_settings',{id:c.profile,enabled:c.enabled});
      node.audit(c.enabled?'plugin_enabled':'plugin_disabled',c.profile);
      return {profile:c.profile,enabled:c.enabled};
    });
  }
  if(c.action==='plugin-grant'){
    if(!c.scopes.some(s=>readOnly.has(s)))throw Error('Select search, preview or activity');
    if(c.scopes.includes('slot')&&c.profile!=='food')throw Error('Pickup claims are only available for Food');
    if(!c.peers.length&&c.scopes.some(s=>['sync','search','draft'].includes(s)))throw Error('Select at least one trusted partner');
    checkAssignment(node,c.staffId,c.scopes);
    const selected=updateState(node,catalog).catalog.find(p=>p.id===c.profile);
    return issueApp(node,{profile:selected,scopes:c.scopes,peers:c.peers,days:c.days},c.staffId);
  }
  if(c.action==='plugin-revoke')return revokeApp(node,c.id);
  return node.store.transaction(()=>{
    const grant=node.store.get('apps',c.id);
    if(!grant||(grant.revision??0)!==c.revision)throw Error('Access changed. Refresh the desk.');
    if(!enabled(node,grant.profile.id)||grant.peers.some(p=>!Object.hasOwn(node.peers,p)))
      throw Error('Review plugin and partner access first');
    checkAssignment(node,grant.staffId,grant.scopes);
    const token=grant.staffId?undefined:'cmapp.'+randomBytes(32).toString('base64url');
    grant.expiresAt=node.clock()+c.days*86400000;
    grant.revision=c.revision+1;
    if(token)grant.digest=fingerprint([node.id,token]);
    node.store.put('apps',grant);
    node.audit('app_renewed',grant.id);
    return {id:grant.id,expiresAt:grant.expiresAt,token};
  });
}
