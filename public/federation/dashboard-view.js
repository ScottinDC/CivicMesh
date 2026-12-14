export function requestActions(intent, now) {
  if (intent.status === 'uncertain') return [['status', 'Check owner status'], [(['cancel','fulfill'].includes(intent.pendingAction) ? intent.pendingAction : 'coordinate'), 'Retry same request']];
  if (intent.pendingAction || (intent.status === 'held' && intent.remote?.holdUntil <= now)) return [['status','Check owner status']];
  if (intent.status === 'draft') return intent.terms.requestUntil <= now ? [] : intent.approved ? [['coordinate','Send request']] : [['approve-intent','Review & approve request']];
  if (intent.status === 'proposed') return [['status','Check owner status'],['cancel','Cancel request']];
  if (intent.status === 'held') return [['coordinate','Commit handoff'],['cancel','Cancel hold']];
  if (intent.status === 'committed') return [['fulfill','Confirm receipt']];
  return [];
}
export function offerUsable(snapshot, offer, now) {
  return snapshot.trusted && snapshot.validUntil > now && offer.availableUntil > now && offer.remaining > 0;
}
