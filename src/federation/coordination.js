import {tasksByThread} from './followups.js';
import {workflows} from '../app/workflow-catalog.js';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {policyRef,relationshipKind,reservationPolicy} from '../app/policy.js';
import {authorizeStaff} from './staff.js';
import {memberFacts,projectThread} from './projection.js';
import {fingerprint,REQUEST_MS} from './protocol.js';

const uuid=z.string().uuid();
export const threadCommands=[
  z.object({action:z.literal('thread-link'),key:uuid,kind:relationshipKind,
    ids:z.tuple([uuid,uuid]),sharedWindow:z.boolean().default(false),replaces:uuid.optional()}).strict(),
  z.object({action:z.literal('thread-end'),id:uuid,state:z.enum(['closed','voided'])}).strict()
];
const command=z.discriminatedUnion('action',threadCommands);
const bucket='coordination_threads';

function context(node){
  const intents=new Map(node.store.all('intents').filter(i=>i.terms.requester===node.id && i.terms.id===i.id).map(i=>[i.id,i]));
  const reports=new Map();
  for(const {receipt:r} of node.store.all('receipts')){
    if(!intents.has(r.reservationId))continue;
    if(!reports.has(r.reservationId))reports.set(r.reservationId,[]);
    reports.get(r.reservationId).push(r);
  }
  const now=node.clock();
  const facts=id=>memberFacts(intents.get(id),reports.get(id)??[],node.keys,now);
  return {intents,facts,now};
}

function finish(node,thread,state,actor,replacedBy){
  const changed={...thread,state,changedAt:node.clock(),changedBy:actor.id,...(replacedBy?{replacedBy}:{})};
  node.store.put(bucket,changed);
  node.audit('thread_'+state,thread.id);
  return changed;
}

export function threadAction(node,raw){
  const c=command.parse(raw);
  return node.store.transaction(()=>{
    const actor=authorizeStaff(node,node.actorContext.getStore(),c.action);
    const {intents,facts,now}=context(node);
    const visible=t=>t?.requester===node.id && t.ids.every(id=>intents.has(id));
    if(c.action==='thread-end'){
      const t=node.store.get(bucket,c.id);
      if(!visible(t))throw Error('Relationship unavailable');
      if(t.state===c.state)return t;
      if(t.state!=='active')throw Error('Relationship already ended');
      return finish(node,t,c.state,actor);
    }
    const {kind,sharedWindow,replaces,key}=c;
    const ids=kind==='co_required'?[...c.ids].sort():c.ids;
    if(ids[0]===ids[1]||!ids.every(id=>intents.has(id)))throw Error('Select two distinct outgoing requests');
    const digest=fingerprint([kind,ids,sharedWindow,replaces??null]);
    const retry=node.store.get('thread_keys',key);
    if(retry){
      if(retry.digest!==digest)throw Error('Retry key belongs to different terms');
      const existing=node.store.get(bucket,retry.thread);
      if(!visible(existing))throw Error('Relationship unavailable');
      return existing;
    }
    const threads=node.store.all(bucket);
    const active=threads.filter(t=>t.state==='active');
    const same=active.find(t=>t.kind===kind && t.sharedWindow===sharedWindow && t.ids.every((id,n)=>id===ids[n]));
    const remember=t=>{
      node.store.put('thread_keys',{id:key,digest,thread:t.id});
      return t;
    };
    if(same && !replaces)return remember(same);
    const previous=active.find(t=>t.id===replaces);
    if(replaces && (!visible(previous)||same||!previous.ids.some(id=>ids.includes(id))))
      throw Error('Select an active link sharing a member and review the change');
    if(active.some(t=>t!==previous && t.ids.some(id=>ids.includes(id))))
      throw Error('Already linked. Review the active relationship first');
    const terms=ids.map(id=>intents.get(id).terms);
    const policies=terms.map(t=>reservationPolicy(node,t));
    if(policies.some(p=>!p?.relationships.includes(kind)))throw Error('Unsupported relationship');
    if(kind==='follow_up'){
      // Insertion order is stable across updates/restarts. Following it rules out cycles.
      const order=[...intents.keys()];
      const prior=facts(ids[0]);
      const later=intents.get(ids[1]);
      const created=later.preparedAt??later.terms.requestUntil-REQUEST_MS;
      const ownerFailure=['expired','rejected','canceled'].includes(prior.status) &&
        (intents.get(ids[0]).ownerStatusSince??prior.verifiedAt)<=created;
      const reportedFailure=prior.history.some(r=>r.current&&['declined','missed'].includes(r.outcome)&&r.observedAt<=created);
      if(sharedWindow || order.indexOf(ids[0])>=order.indexOf(ids[1]) ||
        prior.uncertain||prior.disputed||!(ownerFailure||reportedFailure))
        throw Error('Select a confirmed earlier failure or decline, then a later request');
    }else if(sharedWindow && Math.max(now,...terms.map(t=>t.availableFrom))>=Math.min(...terms.map(t=>t.availableUntil))){
      throw Error('These requests have no remaining shared window');
    }
    const thread={id:randomUUID(),requester:node.id,kind,ids,sharedWindow,profiles:policies.map(policyRef),
      state:'active',createdBy:actor.id,createdAt:now,changedBy:actor.id,changedAt:now,...(replaces?{replaces}:{})};
    if(previous)finish(node,previous,'superseded',actor,thread.id);
    node.store.put(bucket,thread);
    node.audit('thread_linked',thread.id);
    return remember(thread);
  });
}

export function staffThreads(node){
  authorizeStaff(node,node.actorContext.getStore(),'thread-list');
  return node.store.transaction(()=>{
    if(!node.store.count(bucket))return [];
    const {intents,facts,now}=context(node);
    const rows=node.store.all(bucket).reverse().filter(t=>t.requester===node.id&&t.ids.every(id=>intents.has(id)));
    const active=rows.filter(t=>t.state==='active');
    const tasks=tasksByThread(node,now);
    // Never drop outstanding work when a link ends or falls outside recent history.
    const recent=rows.filter(t=>t.state!=='active')
      .filter((t,index)=>index<50||tasks.get(t.id)?.some(task=>task.pending));
    return [...active,...recent].map(t=>{
      const members=t.ids.map(id=>{
        const m=facts(id);
        const w=node.store.get('workflows',id);
        const spec=workflows[m.terms.category];
        if(w&&spec?.version===w.version){
          const reason=key=>key==='resource'?spec.issue:key;
          m.localCheck={blocker:reason(w.blocker),window:w.window,
            count:w.count&&{label:spec.count,quantity:w.count.quantity,reason:reason(w.count.reason)}};
        }
        return m;
      });
      return {...projectThread(t,members,now),tasks:tasks.get(t.id)??[]};
    });
  });
}
