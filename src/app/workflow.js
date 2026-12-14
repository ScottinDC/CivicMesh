import {z} from 'zod';
import {fingerprint,reservationWindowSchema} from '../federation/protocol.js';
import {memberFacts} from '../federation/projection.js';
import {workflows} from './workflow-catalog.js';

const reason=z.enum(['resource','partner','timing','other']);
const base=z.object({
  reservationId:z.string().uuid(),version:z.literal(1),revision:z.number().int().nonnegative()
}).strict();
const command=z.discriminatedUnion('step',[
  base.extend({step:z.literal('prepare'),option:z.string().max(24)}),
  base.extend({step:z.literal('plan'),window:reservationWindowSchema,checked:z.literal(true)}),
  base.extend({step:z.literal('count'),quantity:z.number().int().nonnegative(),reason:reason.optional()}),
  base.extend({step:z.literal('block'),reason}),
  base.extend({step:z.literal('resume')}),
  base.extend({step:z.literal('undo')})
]);

// Scope-specific records belong to the original requester. No partner data,
// signed terms, receipts or inventory are changed by these transitions.
export function workflowState(node,facts,now){
  const {id,terms,status}=facts;
  const spec=workflows[terms.category];
  if(!spec)return;
  const state=node.store.get('workflows',id)??{id,version:spec.version,revision:0};
  const step=state.blocker?'resume':state.count?'recorded':state.window?'count':state.option?'plan':'prepare';
  let waiting;
  if(state.version!==spec.version)waiting='Ask staff to review this workflow version.';
  else if(facts.uncertain)waiting='Check owner status before continuing.';
  else if(facts.blocked)waiting='Review the expired or unavailable request with staff.';
  else if(step==='plan'&&!['committed','fulfilled'].includes(status))waiting='Waiting for owner commitment.';
  else if(step==='count'&&now<state.window.from)waiting='Record the count once the planned window starts.';
  return {...state,step,waiting};
}

export function changeWorkflow(node,grant,input){
  const c=command.parse(input);
  const id=c.reservationId;
  return node.store.transaction(()=>{
    const intent=node.store.get('intents',id);
    if(!intent||node.store.get('app_requests',id)?.app!==grant.id||!grant.peers.includes(intent.terms.supplier))
      throw Error('Request denied');
    const now=node.clock();
    const facts=memberFacts(intent,[],node.keys,now);
    const {terms}=intent;
    const spec=workflows[terms.category];
    const current=workflowState(node,facts,now);
    if(!spec||current.version!==c.version||current.revision!==c.revision)
      throw Error('Workflow changed. Refresh records.');
    const {step,waiting,...state}=current;
    if(c.step==='undo'){
      if(state.blocker||!state.option)throw Error('No step to reopen');
      if(state.count)delete state.count;
      else if(state.window)delete state.window;
      else delete state.option;
    }else if(c.step==='block'){
      if(state.blocker||state.count||facts.blocked||facts.uncertain)throw Error('Cannot flag this step');
      state.blocker=c.reason;
    }else{
      if(step!==c.step)throw Error('Complete the current workflow step first');
      if(waiting&&step!=='resume')throw Error(waiting);
      if(step==='resume')delete state.blocker;
      if(step==='prepare'){
        if(!Object.hasOwn(spec.options,c.option))throw Error('Choose an option for this resource');
        state.option=c.option;
      }
      if(step==='plan'){
        if(c.window.from<terms.availableFrom||c.window.until>terms.availableUntil)
          throw Error('Choose a time inside the agreed window');
        if(grant.profile.id==='skills'&&state.option==='individual'&&
            c.window.until-c.window.from<terms.quantity*3600000)
          throw Error('Allow the full number of hours for one person');
        state.window=c.window;
      }
      if(step==='count'){
        if(!['committed','fulfilled'].includes(facts.status))throw Error('Confirmed commitment required');
        if(c.quantity>terms.quantity||Boolean(c.reason)!==(c.quantity<terms.quantity))
          throw Error('Check the quantity and give a reason only for a shortfall');
        state.count={quantity:c.quantity,...(c.reason?{reason:c.reason}:{})};
      }
    }
    state.revision++;
    state.updatedAt=now;
    node.store.put('workflows',state);
    const entry={reservationId:id,profile:grant.profile.id,category:terms.category,
      grant:grant.id,change:c.step,state};
    const key=fingerprint(entry);
    node.store.put('workflow_history',{id:key,...entry});
    node.audit('workflow_'+c.step,key);
    return workflowState(node,facts,now);
  });
}
