import {pinPolicy} from '../app/policy.js';
import {communityPeer} from './community.js';
import {sharedPackage} from './updates.js';
import {boardPeer} from './board.js';
import { appendEvent } from './ledger.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID, createPublicKey } from 'node:crypto';
import { z } from 'zod';
import { NodeStore } from './store.js';
import { seedRecords, organizations } from '../fixtures.js';
import { signed, verified, fingerprint, termsSchema, reservationSchema, availabilitySchema, offerInputSchema, recordId, reservationWindowSchema, HOLD_MS, REQUEST_MS, TTL } from './protocol.js';

const idPayload = z.object({ id: z.string().uuid() }).strict();
const empty = z.object({}).strict();
const responseSchema = z.object({ inReplyTo: z.string().uuid(), ok: z.boolean(), result: z.unknown() }).strict();
const DESK_HISTORY_LIMIT = 50;
function deskRecords(records, active) {
  const terminal = records.filter(record => !active.includes(record.status));
  const recent = new Set(terminal.slice(-DESK_HISTORY_LIMIT).map(record => record.id));
  return { records: records.filter(record => active.includes(record.status) || recent.has(record.id)), hidden: terminal.length - recent.size };
}

export class FederationNode {
  constructor({ id, name, privateKey, publicKey, peers, groups = {}, database }, { clock = Date.now, transport, initialize = false, seedSynthetic = false } = {}) {
    this.publicKey = publicKey; this.groups = groups;
    this.actorContext = new AsyncLocalStorage();
    this.id = id; this.name = name || organizations.find(o => o.id === id)?.name || id; this.clock = clock; this.peers = peers; this.identity = { id, privateKey };
    const derived = createPublicKey(privateKey).export({ type: 'spki', format: 'pem' }).toString();
    if (derived !== publicKey) throw new Error('Node key pair mismatch');
    this.keys = Object.fromEntries(Object.entries(peers).map(([peer, p]) => [peer, p.publicKey]));
    for (const key of [publicKey, ...Object.values(this.keys)]) if (createPublicKey(key).asymmetricKeyType !== 'ed25519') throw new Error('Federation requires Ed25519 keys');
    this.transport = transport;
    this.store = new NodeStore(database, { initialize });
    try { this.store.transaction(() => {
      if (this.store.get('meta', 'recovery')?.status === 'quarantined') throw new Error('Restored node is quarantined. Complete offline reconciliation in docs/node-recovery.md before startup.');
      const existing = this.store.get('meta', 'identity');
      if (existing && (existing.owner !== id || existing.key !== fingerprint(publicKey))) throw new Error('Database belongs to another identity');
      if (!existing && !initialize) throw new Error('Node database identity is missing. Stop this node and follow docs/node-recovery.md; do not reinitialize or reseed it.');
      if (!existing) {
        this.store.put('meta', { id: 'identity', owner: id, key: fingerprint(publicKey), schema: 1 });
        for (const record of (seedSynthetic ? seedRecords(clock()) : []).filter(r => r.owner === id)) {
          this.store.put('offers', record);
          this.store.put('mock_airtable', { ...record, privateCaseNote: `Private synthetic ${id} note` });
        }
        this.store.put('private', { id: 'notes', owner: id, note: `Only ${id}'s database contains this local note` });
        for (const provider of ['slack', 'airtable']) this.store.put('connections', { id: provider, state: 'connected', mode: 'mock' });
      }
    }); } catch (error) { this.store.close(); throw error; }
  }
  close() { this.store.close(); }
  audit(action, entity) { appendEvent(this.store, this.identity, { id: randomUUID(), action, entity, at: this.clock(), actor: this.actorContext.getStore() ? {type:this.actorContext.getStore().type || 'staff',id:this.actorContext.getStore().id,name:this.actorContext.getStore().name,role:this.actorContext.getStore().role,node:this.id} : {type:'system',node:this.id} }); }
  expire() {
    for (const r of this.store.all('reservations')) {
      if ((r.status === 'held' && r.holdUntil <= this.clock()) || (r.status === 'proposed' && r.terms.requestUntil <= this.clock())) {
        r.status = 'expired'; r.version++; r.reason = 'Approval or hold deadline elapsed'; this.store.put('reservations', r); this.audit('reservation_expired', r.id);
      }
    }
  }
  used(offerId, excludingReservationId) { return this.store.get('division',offerId)?.original ?? this.store.all('reservations').filter(r => r.id !== excludingReservationId && r.terms.offerId === offerId && ['held', 'committed', 'fulfilled'].includes(r.status)).reduce((n, r) => n + r.terms.quantity, 0); }
  canShare(offer, peer) {
    if (offer.visibility !== 'network') return false;
    const a = offer.audience;
    if(this.peers[peer]?.explicitOnly) return Boolean(a?.peers.includes(peer));
    return !a || a.peers.includes(peer) || a.groups.some(g => Object.hasOwn(this.groups,g) && this.groups[g].includes(peer));
  }
  available(peer) {
    const seq = (this.store.get('meta', 'sequence')?.value || 0) + 1;
    this.store.put('meta', { id: 'sequence', value: seq });
    const issuedAt = this.clock();
    return { owner: this.id, sequence: seq, issuedAt, validUntil: issuedAt + TTL,
      offers: this.store.all('offers').filter(o => this.canShare(o, peer) && o.expiresAt > this.clock() && this.clock() - o.observedAt <= 7 * 86400000 && (o.source.provider !== 'mock-airtable' || this.store.get('connections', 'airtable').state === 'connected')).map(o => ({
        id: o.id, owner: this.id, category: o.category, unit: o.unit, zone: o.zone,
        remaining: Math.max(0, o.quantity - this.used(o.id)), availableFrom: o.availableFrom, availableUntil: o.availableUntil,
        revision: o.revision, observedAt: o.observedAt
      })) };
  }
  eligibility(t, excludingReservationId) {
    const offer = this.store.get('offers', t.offerId);
    if (!offer || !this.canShare(offer, t.requester) || offer.owner !== this.id) return 'Offer unavailable';
    if (offer.source.provider === 'mock-airtable' && this.store.get('connections', 'airtable').state !== 'connected') return 'Source connection unavailable';
    if (offer.revision !== t.offerRevision) return 'Source revision changed';
    if (offer.expiresAt <= this.clock() || this.clock() - offer.observedAt > 7 * 86400000) return 'Expired or stale source';
    if (['category', 'unit', 'zone'].some(k => offer[k] !== t[k])) return 'Resource terms differ';
    if (offer.availableFrom > t.availableFrom || offer.availableUntil < t.availableUntil) return 'Availability window differs';
    if (offer.quantity - this.used(offer.id, excludingReservationId) < t.quantity) return 'Insufficient capacity';
    return null;
  }
  reservation(issuer, id) {
    const r = this.store.get('reservations', id);
    if (!r || r.terms.requester !== issuer) throw new Error('Reservation not found or not permitted');
    return r;
  }
  enqueue(r) {
    for (const provider of ['slack', 'airtable']) this.store.put('outbox', {
      id: `${r.id}:${r.status}:${provider}`, provider, status: 'pending', attempts: 0,
      payload: { reservationId: r.id, status: r.status, quantity: r.terms.quantity, unit: r.terms.unit }
    });
  }
  dispatch(e) {
    if(e.operation==='app-package')return sharedPackage(this,e.payload);
    if(['community','introduction'].includes(e.operation))return communityPeer(this,e);
    if(['food-board','food-receipt'].includes(e.operation))return boardPeer(this,e);
    if (e.operation === 'availability') { empty.parse(e.payload); return this.available(e.issuer); }
    if (e.operation === 'reserve') {
      const t = termsSchema.parse(e.payload);
      if (t.requester !== e.issuer || t.supplier !== this.id) throw new Error('Reservation identity mismatch');
      const old = this.store.get('reservations', t.id);
      if (old) { if (fingerprint(old.terms) !== fingerprint(t)) throw new Error('Reservation ID reused with different terms'); return old; }
      if (this.store.all('reservations').filter(r => r.terms.requester === e.issuer && ['proposed', 'held'].includes(r.status)).length >= 100) throw new Error('Peer active proposal limit reached');
      if (t.requestUntil > this.clock() + REQUEST_MS + 5000) throw new Error('Request deadline exceeds policy');
      const reason = t.requestUntil <= this.clock() ? 'Request expired' : this.eligibility(t);
      const r = { id: t.id, terms: t, status: reason ? 'rejected' : 'proposed', version: 1, holdUntil: null, reason };
      pinPolicy(this,t);
      this.store.put('reservations', r); this.audit('reservation_received', t.id); return r;
    }
    const { id } = idPayload.parse(e.payload); const r = this.reservation(e.issuer, id);
    if (e.operation === 'status') return r;
    if (e.operation === 'commit') {
      if (r.status === 'held') {
        // A hold cannot commit stock whose source became unavailable after approval.
        // Exclude this reservation's own hold from the capacity check.
        const reason = this.eligibility(r.terms, r.id);
        if (reason) { r.status = 'rejected'; r.reason = reason; r.version++; this.audit('reservation_rejected_before_commit', id); }
        else { r.status = 'committed'; r.version++; this.enqueue(r); this.audit('reservation_committed', id); }
      }
      // Returning the authoritative terminal state is essential after a lost reply.
    } else if (e.operation === 'cancel') {
      if (['proposed', 'held'].includes(r.status)) { r.status = 'canceled'; r.version++; this.audit('reservation_canceled', id); }
      else if (['committed', 'fulfilled'].includes(r.status)) throw new Error('Committed stock requires a separate negotiated reversal');
    } else if (e.operation === 'fulfill') {
      if (r.status === 'committed') { r.status = 'fulfilled'; r.version++; this.enqueue(r); this.audit('reservation_fulfilled', id); }
      else if (r.status !== 'fulfilled') throw new Error('Only committed reservations can be fulfilled');
    }
    this.store.put('reservations', r); return r;
  }
  receive(raw) {
    const e = verified(raw, this.id, this.keys, this.clock());
    if (e.kind !== 'request') throw new Error('Expected request');
    return this.store.transaction(() => {
      this.expire();
      const window = Math.floor(this.clock() / 60000), rate = this.store.get('rates', e.issuer);
      if (rate?.window === window && rate.count >= 120) throw new Error('Peer request rate limit reached');
      this.store.put('rates', { id: e.issuer, window, count: rate?.window === window ? rate.count + 1 : 1 });
      for (const old of this.store.all('received')) if ((old.expiresAt || 0) <= this.clock()) this.store.delete('received', old.id);
      const replayId = `${e.issuer}:${e.id}`, seen = this.store.get('received', replayId);
      if (seen && seen.fingerprint !== fingerprint(e)) throw new Error('Envelope ID reused');
      // The operation itself is idempotent by reservation ID. Replays return current
      // authoritative state, never an obsolete cached hold/commit response.
      let result, ok = true;
      try { result = this.dispatch(e); }
      catch (error) { ok = false; result = { error: error.message }; }
      this.store.put('received', { id: replayId, fingerprint: fingerprint(e), expiresAt: e.expiresAt });
      return signed(this.identity, e.issuer, 'response', e.operation, { inReplyTo: e.id, ok, result }, this.clock());
    });
  }
  async exchange(peer, operation, payload) {
    if (!Object.hasOwn(this.peers, peer)) throw new Error('Untrusted peer');
    const request = signed(this.identity, peer, 'request', operation, payload, this.clock());
    this.store.transaction(() => this.store.put('sent', { id: request.id, peer, operation, status: 'pending', at: this.clock() }));
    try {
      const raw = await this.transport(peer, request);
      const reply = verified(raw, this.id, this.keys, this.clock());
      if (reply.issuer !== peer || reply.kind !== 'response' || reply.operation !== operation) throw new Error('Unexpected response identity or operation');
      const body = responseSchema.parse(reply.payload);
      if (body.inReplyTo !== request.id) throw new Error('Response does not match request');
      this.store.transaction(() => this.store.put('sent', { id: request.id, peer, operation, status: body.ok ? 'verified' : 'rejected', at: this.clock() }));
      if (!body.ok) throw new Error(`Peer rejected request: ${String(body.result?.error || 'invalid request').slice(0, 500)}`);
      return { result: body.result, proof: reply };
    } catch (error) {
      this.store.transaction(() => this.store.put('sent', { id: request.id, peer, operation, status: 'unconfirmed', error: error.message.slice(0, 500), at: this.clock() }));
      throw error;
    }
  }
  async sync(peer) {
    if(!Object.hasOwn(this.peers,peer))throw Error('Untrusted peer');
    let ok=false;
    try{
      const result=await this.refreshAvailability(peer);
      ok=true;
      return result;
    }finally{
      this.store.put('sync_health',{id:peer,at:this.clock(),ok});
    }
  }
  async refreshAvailability(peer) {
    const { result, proof } = await this.exchange(peer, 'availability', {});
    const snapshot = availabilitySchema.parse(result);
    if (snapshot.owner !== peer || snapshot.validUntil <= this.clock() || snapshot.issuedAt > this.clock() + 5000 || snapshot.validUntil - snapshot.issuedAt > TTL || snapshot.validUntil <= snapshot.issuedAt) throw new Error('Invalid availability lifetime or owner');
    if (snapshot.offers.some(o => o.owner !== peer || o.availableUntil <= o.availableFrom) || new Set(snapshot.offers.map(o => o.id)).size !== snapshot.offers.length) throw new Error('Invalid availability records');
    return this.store.transaction(() => {
      const previous = this.store.get('cache', peer);
      if (previous && (snapshot.sequence < previous.snapshot.sequence || (snapshot.sequence === previous.snapshot.sequence && fingerprint(snapshot) !== fingerprint(previous.snapshot)))) throw new Error('Out-of-order or conflicting availability');
      this.store.put('cache', { id: peer, snapshot, proof }); return snapshot;
    });
  }
  prepare(peer, offerId, quantity, requestKey, window) {
    if (window !== undefined) window = reservationWindowSchema.parse(window);
    recordId.parse(requestKey); z.number().int().positive().max(100000).parse(quantity);
    if (!Object.hasOwn(this.peers, peer)) throw new Error('Untrusted peer');
    return this.store.transaction(() => {
      // Preserve fingerprints for existing callers/records that omit a window.
      const actor = this.actorContext.getStore();
      const bucket = actor?.type === 'app' ? 'app_keys:' + actor.id : 'prepare_keys';
      const payload = { peer, offerId, quantity, ...(window === undefined ? {} : { window }) }, prev = this.store.get(bucket, requestKey);
      if (prev) { if (prev.fingerprint !== fingerprint(payload)) throw new Error('Request key reused with different terms'); return this.store.get('intents', prev.intentId); }
      if(actor?.type==='app'&&window){
        // A retry after reload may have a new UI key. Only compare this grant's
        // own exact requests. Never disclose other grants' work.
        for(const owned of this.store.all('app_requests')){
          if(owned.app!==actor.id)continue;
          const old=this.store.get('intents',owned.id);
          const t=old?.terms;
          if(!t||t.supplier!==peer||t.offerId!==offerId)continue;
          const overlap=t.availableFrom<window.until&&window.from<t.availableUntil;
          if(old.pendingAction||old.status==='uncertain'){
            if(overlap)throw Error('Check the original request with its owner before drafting a replacement');
          }
          if(t.quantity!==quantity||t.availableFrom!==window.from||t.availableUntil!==window.until)continue;
          if(!['draft','proposed','held','committed'].includes(old.status))continue;
          if(old.status==='draft'&&t.requestUntil<=this.clock())continue;
          this.store.put(bucket,{id:requestKey,fingerprint:fingerprint(payload),intentId:old.id});
          return {...old,existing:true};
        }
      }
      const cache = this.store.get('cache', peer);
      if (!cache || cache.snapshot.validUntil <= this.clock()) throw new Error('Refresh signed availability first');
      const offer = cache.snapshot.offers.find(o => o.id === offerId);
      if (!offer || offer.remaining < quantity || offer.availableUntil <= this.clock()) throw new Error('No suitable advertised capacity');
      if (window && (window.from < offer.availableFrom || window.until > offer.availableUntil || window.until <= this.clock())) throw new Error('Reservation window outside usable advertised availability');
      const terms = termsSchema.parse({ id: randomUUID(), requester: this.id, supplier: peer, offerId, quantity,
        category: offer.category, unit: offer.unit, zone: offer.zone, availableFrom: window?.from ?? Math.max(this.clock(), offer.availableFrom),
        availableUntil: window?.until ?? offer.availableUntil, offerRevision: offer.revision, requestUntil: this.clock() + REQUEST_MS });
      const intent = { id: terms.id, terms, preparedAt: this.clock(), approved: false, status: 'draft', remote: null, proof: null, pendingAction: null, lastError: null };
      pinPolicy(this,terms,actor?.type==='app'?this.store.get('apps',actor.id):null);
      if (actor?.type === 'app') this.store.put('app_requests', {id:intent.id,app:actor.id});
      this.store.put('intents', intent); this.store.put(bucket, { id: requestKey, fingerprint: fingerprint(payload), intentId: terms.id }); this.audit('intent_prepared', terms.id); return intent;
    });
  }
  // Local operator action only, never registered as an MCP tool or peer operation.
  approveIntent(id) {
    return this.store.transaction(() => {
      const i = this.store.get('intents', id); if (!i || i.terms.requestUntil <= this.clock()) throw new Error('Intent missing or expired');
      i.approved = fingerprint(i.terms); this.store.put('intents', i); this.audit('intent_human_approved', id); return i;
    });
  }
  approveReservation(id) {
    return this.store.transaction(() => {
      this.expire(); const r = this.store.get('reservations', id);
      if (!r) throw new Error('Unknown reservation');
      if (r.status === 'held') return r; // Re-approval cannot extend a lease.
      if (r.status !== 'proposed') throw new Error('Reservation is no longer proposed');
      const reason = this.eligibility(r.terms);
      if (reason) { r.status = 'rejected'; r.reason = reason; }
      else { r.status = 'held'; r.holdUntil = Math.min(this.clock() + HOLD_MS, r.terms.availableUntil, r.terms.requestUntil); }
      r.version++; this.store.put('reservations', r); this.audit('owner_human_decision', id); return r;
    });
  }
  observe(intentId, result, proof) {
    const remote = reservationSchema.parse(result);
    return this.store.transaction(() => {
      const i = this.store.get('intents', intentId);
      if (!i || remote.id !== intentId || fingerprint(remote.terms) !== fingerprint(i.terms)) throw new Error('Reservation response terms mismatch');
      if (i.remote && (remote.version < i.remote.version || (remote.version === i.remote.version && fingerprint(remote) !== fingerprint(i.remote)))) throw new Error('Reservation response rolled back or conflicted');
      const before = i.remote?.status;
      i.verifiedAt = this.clock();
      if (before !== remote.status) i.ownerStatusSince = i.verifiedAt;
      i.remote = remote; i.proof = proof; i.status = remote.status; i.pendingAction = null; i.lastError = null;
      this.store.put('intents', i);
      if (before !== remote.status && ['committed', 'fulfilled'].includes(remote.status)) this.enqueue(remote);
      return i;
    });
  }
  async act(intentId, operation = 'coordinate') {
    let i = this.store.get('intents', intentId);
    if (!i || i.approved !== fingerprint(i.terms)) throw new Error('Local human approval required');
    const send = async (op, payload) => {
      this.store.transaction(() => { const current = this.store.get('intents', intentId); current.pendingAction = op; this.store.put('intents', current); });
      const { result, proof } = await this.exchange(i.terms.supplier, op, payload);
      return this.observe(intentId, result, proof);
    };
    try {
      if (operation === 'coordinate') {
        // Repeat the immutable business ID even after restart or a lost reply.
        i = await send('reserve', i.terms);
        if (i.remote.status === 'held') i = await send('commit', { id: intentId });
      } else {
        if (!['status', 'cancel', 'fulfill'].includes(operation)) throw new Error('Invalid requester operation');
        i = await send(operation, { id: intentId });
      }
      return i;
    } catch (error) {
      return this.store.transaction(() => {
        const current = this.store.get('intents', intentId); current.status = 'uncertain'; current.lastError = error.message.slice(0, 500);
        this.store.put('intents', current); return current;
      });
    }
  }
  setConnection(provider, state) {
    z.enum(['slack', 'airtable']).parse(provider); z.enum(['connected', 'offline', 'revoked']).parse(state);
    return this.store.transaction(() => this.store.put('connections', { id: provider, state, mode: 'mock' }));
  }
  setVisibility(offerId, visibility) {
    z.enum(['network', 'private']).parse(visibility);
    return this.store.transaction(() => { const o = this.store.get('offers', offerId); if (!o||o.status==='divided') throw new Error('Unknown local offer'); o.visibility = visibility; o.revision++; this.store.put('offers', o); this.audit('visibility_changed', offerId); return o; });
  }
  publishOffer(raw, expectedRevision) {
    const input = offerInputSchema.parse(raw);
    if (input.availableUntil <= this.clock()) throw new Error('Offer already expired');
    const publish = () => {
      this.expire(); const old = this.store.get('offers', input.id);
      if(old&&this.store.get('division',input.id))throw Error('Divided lot cannot be edited');
      if (expectedRevision !== undefined && ((old?.revision ?? 0) !== expectedRevision ||
          (old && old.source.provider !== 'local-operator'))) throw Error('Refresh local inventory');
      if (old?.source.provider === 'file-export') throw new Error('Use the reviewed import to update this offer');
      if (this.used(input.id) > 0) throw new Error('Cannot change terms of allocated stock; publish a new offer');
      const record = { ...input, owner: this.id, kind: 'offer', status: 'open', revision: (old?.revision || 0) + 1,
        reserved: 0, fulfilled: 0, observedAt: this.clock(), expiresAt: input.availableUntil, source: { provider: 'local-operator', recordId: input.id } };
      this.store.put('offers', record); this.audit('offer_published', input.id); return record;
    };
    return this.store.db.isTransaction ? publish() : this.store.transaction(publish);
  }
  flush() {
    return this.store.transaction(() => {
      for (const row of this.store.all('outbox').filter(r => r.status !== 'delivered')) {
        row.attempts++; const connection = this.store.get('connections', row.provider);
        if (connection.state !== 'connected') { row.status = 'failed'; row.error = connection.state; }
        else { this.store.put(`mock_${row.provider}_outcomes`, { id: row.id, ...row.payload }); row.status = 'delivered'; delete row.error; }
        this.store.put('outbox', row);
      }
      return this.store.all('outbox');
    });
  }
  state({ desk = false } = {}) {
    return this.store.transaction(() => { this.expire();
      const intents = this.store.all('intents'), reservations = this.store.all('reservations'), runs = this.store.all('delivery_runs');
      const outbox = this.store.all('outbox');
      const visibleIntents = desk ? deskRecords(intents, ['draft', 'proposed', 'held', 'committed', 'uncertain']) : { records: intents, hidden: 0 };
      const visibleReservations = desk ? deskRecords(reservations, ['proposed', 'held', 'committed']) : { records: reservations, hidden: 0 };
      const visibleRuns = desk ? deskRecords(runs, ['proposed', 'approved', 'picked_up', 'attention']) : { records: runs, hidden: 0 };
      return {
      node: this.id, mode: 'Independent synthetic federation node',
      ownOffers: this.store.all('offers').map(o => ({ ...o, remaining: o.quantity - this.used(o.id) })),
      peers: Object.keys(this.peers), availability: this.store.all('cache').map(c => ({ owner: c.id, ...c.snapshot, stale: c.snapshot.validUntil <= this.clock(), trusted: Boolean(this.peers[c.id]) })),
      deliveryRuns: visibleRuns.records, intents: visibleIntents.records, reservations: visibleReservations.records, connections: this.store.all('connections'),
      outbox: desk ? outbox.filter(row => row.status !== 'delivered') : outbox,
      messages: desk ? [] : this.store.all('mock_slack_outcomes'), writebacks: desk ? [] : this.store.all('mock_airtable_outcomes'),
      ...(desk ? { historyHidden: { intents: visibleIntents.hidden, reservations: visibleReservations.hidden, deliveryRuns: visibleRuns.hidden },
        outcomeCounts: { delivered: outbox.filter(row => row.status === 'delivered').length, pending: outbox.filter(row => row.status !== 'delivered').length,
          messages: this.store.count('mock_slack_outcomes'), writebacks: this.store.count('mock_airtable_outcomes') } } : { audit: this.store.all('audit') })
    }; });
  }
}
