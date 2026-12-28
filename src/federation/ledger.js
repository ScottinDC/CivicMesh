import {outcomeKind, reservationPolicy, policyRef} from '../app/policy.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { fingerprint, nodeId, unit } from './protocol.js';
import {seal,check} from './audit.js';
export {appendEvent,verifyHistory} from './audit.js';

const uuid = z.string().uuid();
export const observation = z.object({
  reservationId: uuid, eventId: uuid, outcome: outcomeKind,
  quantity: z.number().int().min(0).max(100000), unit,
  reason: z.enum(['shortage','damage','measurement','no_show','correction','other']).optional(),
  corrects: uuid.optional()
}).strict();
const receiptSchema = observation.extend({ format: z.literal('civicmesh-receipt/1'), issuer: nodeId,
  audience: nodeId, observedAt: z.number().int().nonnegative(), termsHash: z.string().length(64),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/) }).strict();

// Evidence only. A receipt cannot authorize or change a reservation.
export function recordReceipt(node, raw, incoming = false) {
  const report = incoming ? receiptSchema.parse(raw) : observation.parse(raw);
  return node.store.transaction(() => {
    const id = report.reservationId;
    const reservation = node.store.get('reservations', id) ?? node.store.get('intents', id)?.remote;
    if (!reservation || !['committed','fulfilled'].includes(reservation.status)) throw new Error('Confirmed commitment required');
    const terms = reservation.terms;
    const peer = terms.supplier === node.id ? terms.requester : terms.supplier;
    const termsHash = fingerprint(terms);
    if (incoming) {
      if (report.issuer !== peer || report.audience !== node.id || report.termsHash !== termsHash ||
          report.observedAt > node.clock() + 5000) throw new Error('Receipt participants or terms differ');
      check(node.keys[peer], report);
    }
    const issuer = incoming ? peer : node.id;
    const key = issuer + ':' + report.eventId;
    const old = node.store.get('receipts', key);
    if (old) {
      if (old.digest !== fingerprint(report)) throw new Error('Receipt event conflict');
      return old.receipt;
    }
    if(!incoming&&node.actorContext.getStore()?.type==='app'){
      const previous=node.store.all('receipts').map(r=>r.receipt)
        .filter(r=>r.issuer===issuer&&r.reservationId===id);
      if(report.corrects&&previous.some(r=>r.corrects===report.corrects))
        throw Error('Observation already corrected. Refresh activity.');
      if(!report.corrects&&previous.some(r=>r.outcome===report.outcome&&!previous.some(next=>next.corrects===r.eventId)))
        throw Error('Observation already recorded. Review the original or sign a correction.');
    }
    const policy=reservationPolicy(node,terms);
    if(policy&&!policy.outcomes.includes(report.outcome))throw Error('Outcome outside reservation policy');
    if(policy?.version>0&&report.outcome==='resolved'&&!report.corrects)
      throw Error('Resolution must identify the observation it corrects');
    if (report.unit !== terms.unit || report.quantity > terms.quantity ||
        (['missed','declined'].includes(report.outcome) ? report.quantity !== 0 : report.quantity !== terms.quantity && !report.reason) ||
        (['missed','resolved'].includes(report.outcome) && !report.reason)) throw new Error('Check quantity, unit and discrepancy reason');
    if (report.corrects) {
      const prior = node.store.get('receipts', issuer + ':' + report.corrects);
      if (prior?.receipt.reservationId !== id || !report.reason) throw new Error('Correction needs prior receipt and reason');
    }
    const receipt = incoming ? report : seal(node.identity, { ...report, format: 'civicmesh-receipt/1',
      issuer, audience: peer, termsHash, observedAt: node.clock() });
    node.store.put('receipts', { id: key, digest: fingerprint(report), receipt, policy:policy && policyRef(policy) });
    node.audit('receipt_recorded', fingerprint(receipt));
    return receipt;
  });
}
