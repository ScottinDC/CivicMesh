import {z} from 'zod';
import {fingerprint} from './protocol.js';
import {observations} from './projection.js';
import {authorizeStaff} from './staff.js';

export const reviewCommand=z.object({
  action:z.literal('receipt-review'),id:z.string().uuid(),evidence:z.string().regex(/^[a-f0-9]{64}$/),
  decision:z.enum(['confirmed_difference','correction_verified','needs_partner'])
}).strict();

export function receiptGroups(node){
  const groups=new Map();
  for(const {receipt} of node.store.all('receipts')){
    if(!groups.has(receipt.reservationId))groups.set(receipt.reservationId,[]);
    groups.get(receipt.reservationId).push(receipt);
  }
  return groups;
}

export function receiptEvidence(items){
  return fingerprint(items.map(r=>fingerprint(r)).sort());
}

function reviewRow(node,id,items){
  const record=node.store.get('intents',id)??node.store.get('reservations',id);
  if(!record)return;
  const {terms}=record;
  const evidence=receiptEvidence(items);
  const report=observations(items);
  const short=report.active.some(r=>['collected','received'].includes(r.outcome)&&r.quantity<terms.quantity);
  const review=node.store.get('receipt_reviews',id);
  const current=review?.evidence===evidence?review:null;
  const needsReview=report.disputed||short||report.history.some(r=>r.corrects)||Boolean(review&&!current)||current?.decision==='needs_partner';
  const reviewed=Boolean(current&&current.decision!=='needs_partner');
  return {id,terms,evidence,history:report.history,disputed:report.disputed,short,
    review:current,changed:Boolean(review&&!current),pending:needsReview&&!reviewed};
}

export function reviewQueue(node){
  authorizeStaff(node,node.actorContext.getStore(),'receipt-review');
  const rows=[];
  for(const [id,items] of receiptGroups(node)){
    const row=reviewRow(node,id,items);
    if(row&&(row.pending||row.review))rows.push(row);
  }
  return rows.sort((a,b)=>Number(b.pending)-Number(a.pending));
}

// A local review never rewrites an issuer's observation or adjusts capacity.
export function reviewReceipt(node,raw){
  const c=reviewCommand.parse(raw);
  const actor=authorizeStaff(node,node.actorContext.getStore(),c.action);
  return node.store.transaction(()=>{
    const items=receiptGroups(node).get(c.id);
    const row=items&&reviewRow(node,c.id,items);
    if(!row||row.evidence!==c.evidence)throw Error('Reports changed. Refresh and review the current evidence.');
    if(row.review?.decision===c.decision)return row.review;
    if(!row.pending)throw Error('No pending receipt review');
    if(c.decision==='correction_verified'&&(row.disputed||!row.history.some(r=>r.corrects)))
      throw Error('Check the correction and any remaining differences');
    const review={id:c.id,evidence:c.evidence,decision:c.decision,by:actor.id,at:node.clock()};
    node.store.put('receipt_reviews',review);
    node.store.put('receipt_review_history',{...review,reservationId:c.id,id:fingerprint(review)});
    node.audit('receipt_'+c.decision,fingerprint(review));
    return review;
  });
}
