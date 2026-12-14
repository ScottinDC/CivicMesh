import {fingerprint,verified} from './protocol.js';

// A correction replaces only its own issuer's observation. Preserve every branch.
export function observations(receipts) {
  const children=new Map();
  for(const r of receipts){
    if(!r.corrects)continue;
    const key=r.issuer+':'+r.corrects;
    children.set(key,(children.get(key)??0)+1);
  }
  const history=receipts.map(({issuer,eventId,observedAt,outcome,quantity,unit,corrects,reason})=>({
    issuer,eventId,observedAt,outcome,quantity,unit,corrects,reason,
    current:!children.has(issuer+':'+eventId)
  }));
  const active=history.filter(r=>r.current);
  const outcomes=new Set(active.map(r=>r.outcome));
  const failed=outcomes.has('declined')||outcomes.has('missed');
  const disputed=[...children.values()].some(n=>n>1) ||
    new Set(active.map(r=>r.quantity)).size>1 ||
    (active.some(r=>r.outcome==='resolved'&&!r.corrects) && active.length>1) ||
    (failed && active.some(r=>['received','collected','accepted'].includes(r.outcome)));
  return {history,active,disputed,failed};
}

// This is historical evidence from an already accepted exchange. Never use this
// path to admit a new message or decide whether to take an owner action.
function ownerEvidence(i,keys,now){
  try{
    const proof=verified(i.proof,i.terms.requester,keys,i.proof.issuedAt);
    if(proof.kind==='response' && proof.issuer===i.terms.supplier && proof.payload.ok &&
       proof.issuedAt<=now+5000 && i.remote.id===i.id &&
       fingerprint(i.remote.terms)===fingerprint(i.terms) &&
       fingerprint(proof.payload.result)===fingerprint(i.remote))return i.remote;
  }catch{ /* Missing, inconsistent or no longer trusted. */ }
}

export function memberFacts(i,receipts,keys,now){
  const owner=ownerEvidence(i,keys,now);
  const draft=i.status==='draft'&&!i.remote&&!i.proof;
  const uncertain=Boolean(i.pendingAction)||i.status==='uncertain'||(!draft&&(!owner||i.status!==owner.status))||
    (owner?.status==='held'&&owner.holdUntil===null);
  const status=uncertain?'uncertain':i.status;
  const deadline=status==='held'?owner.holdUntil:
    ['draft','proposed'].includes(status)?i.terms.requestUntil:null;
  const elapsed=deadline!==null&&deadline<=now;
  const blocked=elapsed||['rejected','expired','canceled'].includes(status);
  const reports=observations(receipts);
  const next=uncertain?'Reconcile with owner using this ID before any replacement':
    elapsed&&status!=='draft'?'Check owner status. The local deadline passed':
    blocked?'Requester review required':
    reports.disputed?'Compare signed reports with the other organization':
    reports.failed?'Review the reported exception with the owner':
    status==='draft'?(i.approved?'Requester can send the approved request':'Requester approval required'):
    status==='proposed'?'Await supplier review, then check owner status':
    status==='held'?'Requester reviews the hold before committing':
    status==='fulfilled'?'Review receipt evidence separately':
    'Check owner status before pickup or dependent action';
  return {id:i.id,terms:i.terms,status,ownerStatus:owner?.status,version:owner?.version,
    verifiedAt:owner?(i.verifiedAt??i.proof.issuedAt):null,deadline,elapsed,
    uncertain,blocked,disputed:reports.disputed,failed:reports.failed,history:reports.history,
    freshCheckRequired:uncertain||elapsed&&status!=='draft'||status==='committed',next};
}

export function projectThread(thread,members,now){
  const follow=thread.kind==='follow_up';
  const [prior,later]=members;
  const committed=members.filter(m=>m.status==='committed').length;
  const fulfilled=members.filter(m=>m.status==='fulfilled').length;
  const uncertain=members.some(m=>m.uncertain);
  const disputed=members.some(m=>m.disputed);
  const windowPassed=thread.sharedWindow && Math.min(...members.map(m=>m.terms.availableUntil))<=now && fulfilled<2;
  const blocked=windowPassed||(follow?[later]:members).some(m=>m.blocked||m.failed);
  const partial=!follow && committed+fulfilled===1;
  const priorActive=follow && prior.status==='committed';
  const reasonChanged=follow && !prior.blocked && !prior.failed;
  let summary;
  if(uncertain)summary='Reconcile with owner';
  else if(disputed)summary='Conflicting reports';
  else if(blocked)summary=follow?'Follow-up blocked':'Plan blocked';
  else if(follow)summary=reasonChanged?'Review changed follow-up evidence':
    later.status==='committed'?'Follow-up commitment secured':
    later.status==='fulfilled'?'Review follow-up outcome':'Follow-up pending';
  else if(fulfilled===2)summary='Both marked fulfilled by owners';
  else if(fulfilled)summary='One marked fulfilled by owner';
  else if(partial)summary='Partial commitment';
  else if(committed===2)summary='Both resources committed';
  else summary='In progress';
  return {...thread,members,summary,flags:{uncertain,disputed,blocked,partial,priorActive,reasonChanged,windowPassed},
    ...(follow?{}:{committed,fulfilled,total:2})};
}
