import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { foodAction } from './food.js';
import { authorizeStaff } from './staff.js';

// One in-memory capability per assignment. Restarting or replacing the link invalidates it.
export function volunteerLinks(node){
  const links=new Map();
  function active(id,slotId){
    const slot=node.store.get('pickup_slots',id);
    const intent=node.store.get('intents',id);
    if(!slot?.volunteer || slot.slotId!==slotId || slot.stage==='delivered' ||
        intent?.status!=='committed'||intent.terms.availableUntil<=node.clock()) throw Error('Inactive pickup');
    return {slot,terms:intent.terms};
  }
  function issue(owner,{id,slotId,revoke}){
    authorizeStaff(node,owner,'pickup-link');
    const {terms}=active(id,slotId);
    const token=randomBytes(32).toString('base64url');
    const expires=Math.min(terms.availableUntil,node.clock()+86400000);
    for(const [key,link] of links) if(link.id===id||link.expires<=node.clock())links.delete(key);
    if(revoke){
      node.audit('pickup_link_revoked',id);
      return {revoked:true};
    }
    links.set(token,{owner,id,slotId,expires});
    node.audit('pickup_link_issued',id);
    return {token,expires};
  }
  function call(token,raw){
    const link=links.get(token);
    if(!link||link.expires<=node.clock()) throw Error('Expired link');
    const {id,slotId,owner}=link;
    authorizeStaff(node,owner,'pickup-link');
    const {slot,terms}=active(id,slotId);
    const cmd=z.object({stage:z.enum(['check','declined','accepted','collected','delivered']),
      collected:z.number().int().positive().optional(),received:z.number().int().positive().optional(),minutes:z.number().int().positive().optional()}).strict().parse(raw);
    if(cmd.stage==='check') return {stage:slot.stage??'assigned',at:slot.at,until:slot.until,
      zone:terms.zone,supplier:terms.supplier,quantity:slot.collected??terms.quantity,unit:terms.unit,category:terms.category};
    node.actorContext.run({type:'volunteer',id:slotId,name:'Pickup volunteer',role:'volunteer'},
      ()=>foodAction(node,cmd.stage==='declined'?{action:'food-release',id,slotId}:{...cmd,action:'food-step',id,slotId}));
    if(['declined','delivered'].includes(cmd.stage)) links.delete(token);
    return {stage:cmd.stage};
  }
  return {issue,call};
}
