import {z} from 'zod';
import {catalog} from '../app/policy.js';
import {inPeriod,summarize} from '../../apps/web/metrics.js';
import {authorizeStaff} from './staff.js';
import {memberFacts,observations} from './projection.js';
import {receiptGroups} from './receipt-review.js';
import {updateState} from './updates.js';

const time=z.number().int().nonnegative().max(8640000000000000);
export const reportCommand=z.object({
  action:z.literal('operations-report'),profile:z.enum(catalog.map(p=>p.id)).optional(),
  from:time.optional(),until:time.optional(),direction:z.enum(['outgoing','incoming','both']).default('both')
}).strict();

export function operationsReport(node,raw){
  const {action,...filters}=reportCommand.parse(raw);
  authorizeStaff(node,node.actorContext.getStore(),action);
  if(filters.until!==undefined&&filters.until<=(filters.from??0))throw Error('Choose a valid reporting period');
  return node.store.transaction(()=>{
    const at=node.clock();
    const profiles=updateState(node,catalog).catalog;
    const groups=receiptGroups(node);
    const rows=[];
    // Do not use dashboardState: it truncates older terminal records and
    // expires holds. This is a read-only projection of one local snapshot.
    if(filters.direction!=='incoming'){
      const checks=new Map(node.store.all('workflows').map(w=>[w.id,w]));
      for(const i of node.store.all('intents')){
        const t=i.terms;
        if(t.requester!==node.id||!inPeriod(t.availableFrom,filters))continue;
        const {status,history,disputed,elapsed}=memberFacts(i,groups.get(i.id)??[],node.keys,at);
        rows.push({...t,from:t.availableFrom,status,history,disputed,elapsed,workflow:checks.get(i.id)});
      }
    }
    if(filters.direction!=='outgoing'){
      for(const r of node.store.all('reservations')){
        const t=r.terms;
        if(t.supplier!==node.id||!inPeriod(t.availableFrom,filters))continue;
        const {history,disputed}=observations(groups.get(r.id)??[]);
        const expired=r.status==='held'&&r.holdUntil<=at||r.status==='proposed'&&t.requestUntil<=at;
        rows.push({...t,from:t.availableFrom,direction:'incoming',status:expired?'expired':r.status,history,disputed});
      }
    }
    const followups=[];
    if(filters.direction!=='incoming'){
      const links=new Map(node.store.all('coordination_threads').filter(t=>t.requester===node.id).map(t=>[t.id,t]));
      for(const task of node.store.all('followup_tasks')){
        const link=links.get(task.threadId);
        if(!link)continue;
        const ids=link.profiles.filter((p,n)=>!task.memberId||link.ids[n]===task.memberId).map(p=>p.profile);
        followups.push({...task,profiles:ids});
      }
    }
    return summarize({profiles,rows,filters,at,followups});
  });
}
