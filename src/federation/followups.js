// A follow-up belongs to one local link. Neither a deadline nor a change
// of assignee authorizes an operation on either supplier's reservation.
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {authorizeStaff,permissions} from './staff.js';
import {fingerprint} from './protocol.js';

const kinds={
  owner:'Reconcile owner status',
  timing:'Confirm timing and compatibility',
  blocker:'Resolve a resource blocker',
  shortage:'Follow up on a shortfall',
  evidence:'Review conflicting reports',
  alternative:'Check an alternative after a decline',
  outcome:'Confirm the handoff outcome'
};
const uuid=z.string().uuid();
const assignment={owner:uuid,dueAt:z.number().int().positive().max(8640000000000000)};
const edit={id:uuid,revision:z.number().int().positive()};
export const taskCommands=[
  z.object({action:z.literal('task-create'),key:uuid,threadId:uuid,memberId:uuid.optional(),
    kind:z.enum(Object.keys(kinds)),...assignment}).strict(),
  z.object({action:z.literal('task-assign'),...edit,...assignment}).strict(),
  z.object({action:z.literal('task-state'),...edit,state:z.enum(['open','waiting','done','canceled'])}).strict()
];
const parse=z.discriminatedUnion('action',taskCommands);
const pending=t=>t.state==='open'||t.state==='waiting';
const eligible=(s,now)=>s?.active&&s.expiresAt>now&&permissions[s.role]?.includes('task-assign');
const bucket='followup_tasks';

export function taskDirectory(node){
  authorizeStaff(node,node.actorContext.getStore(),'thread-list');
  const now=node.clock();
  const owners=node.store.all('staff').filter(s=>eligible(s,now)).map(({id,name})=>({id,name}));
  return {owners,kinds};
}

export function taskAction(node,raw){
  const c=parse.parse(raw);
  return node.store.transaction(()=>{
    const actor=authorizeStaff(node,node.actorContext.getStore(),c.action);
    const now=node.clock();
    const creating=c.action==='task-create';
    const old=creating?null:node.store.get(bucket,c.id);
    const thread=node.store.get('coordination_threads',creating?c.threadId:old?.threadId??'');
    if(!thread||thread.requester!==node.id||!thread.ids.every(id=>{
      const terms=node.store.get('intents',id)?.terms;
      return terms?.requester===node.id&&terms.id===id;
    }))throw Error('Related handoffs unavailable');
    let task;
    if(creating){
      if(c.memberId&&!thread.ids.includes(c.memberId))throw Error('Choose a member of this link');
      const prior=node.store.get('followup_keys',c.key);
      if(prior){
        if(prior.digest!==fingerprint(c))throw Error('Retry key belongs to another task');
        return node.store.get(bucket,prior.taskId);
      }
      if(thread.state!=='active')throw Error('Choose an active link');
      task={id:randomUUID(),threadId:thread.id,memberId:c.memberId??null,kind:c.kind,state:'open',revision:0};
    }else{
      if(old.revision!==c.revision)throw Error('Task changed. Refresh the desk before editing.');
      task={...old};
      if(c.action==='task-state'){
        if(c.state===old.state||(!pending(old)&&(c.state!=='open'||thread.state!=='active')))
          throw Error('Reopen a finished task on an active link before editing');
        task.state=c.state;
      }else if(!pending(old))throw Error('Only open or waiting tasks can be assigned');
    }
    if(creating||c.action==='task-assign'){
      const owner=node.store.get('staff',c.owner);
      if(!eligible(owner,now))throw Error('Select an active staff coordinator, approver or administrator');
      if(c.dueAt<=now&&c.dueAt!==old?.dueAt)throw Error('Choose a future deadline');
      if(old?.owner===c.owner&&old.dueAt===c.dueAt)throw Error('Assignment is unchanged');
      Object.assign(task,{owner:c.owner,ownerName:owner.name,dueAt:c.dueAt});
    }
    if(pending(task)&&(!old||!pending(old))){
      if(node.store.all(bucket).some(t=>pending(t)&&t.threadId===task.threadId&&
        t.memberId===task.memberId&&t.kind===task.kind))throw Error('This follow-up is already open');
    }
    task.changedAt=now;
    task.changedBy=actor.id;
    task.changedByName=actor.name;
    task.revision++;
    node.store.put(bucket,task);
    if(creating)node.store.put('followup_keys',{id:c.key,digest:fingerprint(c),taskId:task.id});
    const digest=fingerprint(task);
    node.store.put('followup_history',{id:digest,task});
    node.audit(c.action.replace('-','_'),digest);
    return task;
  });
}

// Read once per desk refresh, inside the thread projection transaction.
export function tasksByThread(node,now){
  authorizeStaff(node,node.actorContext.getStore(),'thread-list');
  const grouped=new Map(),history=new Map();
  for(const {task} of node.store.all('followup_history')){
    if(!history.has(task.id))history.set(task.id,[]);
    history.get(task.id).push(task);
  }
  const staff=new Map(node.store.all('staff').map(s=>[s.id,s]));
  for(const task of node.store.all(bucket)){
    if(!grouped.has(task.threadId))grouped.set(task.threadId,[]);
    const owner=staff.get(task.owner);
    grouped.get(task.threadId).push({...task,label:kinds[task.kind],pending:pending(task),
      ownerName:owner?.name??task.ownerName,ownerAvailable:Boolean(eligible(owner,now)),
      overdue:pending(task)&&task.dueAt<=now,history:history.get(task.id)??[]});
  }
  return grouped;
}
