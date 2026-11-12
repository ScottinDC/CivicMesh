import { openDatabase } from './database.js';
import { randomUUID, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';
import { organizations, seedRecords } from './fixtures.js';

export const defaultPath = () => resolve(process.env.CIVICMESH_DB || 'data/civicmesh.sqlite');
const id = () => randomUUID();
const freshFor = 7 * 24 * 3_600_000;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const keySchema = z.string().min(1).max(120);
export const itemSchema = z.object({
  category: z.enum(['pantry_boxes', 'prepared_meals', 'produce', 'transport', 'storage']),
  unit: z.enum(['box', 'meal', 'kg', 'trip', 'slot']),
  quantity: z.number().int().positive().max(100000),
  zone: z.enum(['Alameda', 'Oakland']),
  availableFrom: z.number().int().positive(),
  availableUntil: z.number().int().positive(),
  visibility: z.enum(['network', 'private']).default('network')
}).strict().superRefine((v, ctx) => {
  if (v.availableUntil <= v.availableFrom) ctx.addIssue({ code: 'custom', message: 'End must be after start' });
  const units = { pantry_boxes: 'box', prepared_meals: 'meal', produce: 'kg', transport: 'trip', storage: 'slot' };
  if (units[v.category] !== v.unit) ctx.addIssue({ code: 'custom', message: 'Incompatible category and unit' });
});

export class Mesh {
  constructor(path = defaultPath(), { clock = Date.now } = {}) {
    this.clock = clock;
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = openDatabase(path);
    try {
      this.db.exec('CREATE TABLE IF NOT EXISTS objects (bucket TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(bucket,id));');
      this.tx(() => {
        if (!this.get('meta', 'seeded')) {
          for (const org of organizations) {
            this.put('orgs', org);
            this.put('private', { id: org.id, owner: org.id, internalNote: 'Synthetic local-only case note — never exported' });
            for (const provider of ['airtable', 'slack']) this.put('connections', {
              id: `${org.id}:${provider}`, owner: org.id, provider, mode: 'mock', state: 'connected', lastSuccess: this.clock()
            });
        }
        for (const record of seedRecords(this.clock())) {
          this.put('items', record);
          this.put('airtable', { ...record, privateCaseNote: 'Synthetic sensitive field; excluded from shared projection' });
        }
        this.put('meta', { id: 'seeded', version: 1 });
      }
      });
    } catch (error) { this.db.close(); throw error; }
  }
  close() { this.db.close(); }
  get(bucket, key) {
    const row = this.db.prepare('SELECT body FROM objects WHERE bucket=? AND id=?').get(bucket, key);
    return row ? JSON.parse(row.body) : undefined;
  }
  all(bucket) { return this.db.prepare('SELECT body FROM objects WHERE bucket=? ORDER BY rowid').all(bucket).map(r => JSON.parse(r.body)); }
  put(bucket, value) { this.db.prepare('INSERT INTO objects(bucket,id,body) VALUES(?,?,?) ON CONFLICT(bucket,id) DO UPDATE SET body=excluded.body').run(bucket, value.id, JSON.stringify(value)); return value; }
  tx(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  actor(actor) { if (!this.get('orgs', actor)) throw new Error('Unknown organization'); return actor; }
  event(actor, action, entityId, participants = [actor]) {
    this.put('events', { id: id(), actor, action, entityId, participants, at: this.clock() });
  }
  once(actor, operation, key, payload, fn) {
    keySchema.parse(key);
    const cacheId = `${actor}:${operation}:${key}`;
    const old = this.get('requests', cacheId);
    const hash = digest(payload);
    if (old) {
      if (old.hash !== hash) throw new Error('Idempotency key reused with different payload');
      return old.result;
    }
    const result = fn();
    this.put('requests', { id: cacheId, hash, result });
    return result;
  }
  visible(actor, item) { return item && (item.owner === actor || item.visibility === 'network'); }
  item(actor, itemId) {
    this.actor(actor);
    const item = this.get('items', itemId);
    if (!this.visible(actor, item)) throw new Error('Record not found or not permitted');
    return item;
  }
  listItems(actor) {
    this.actor(actor);
    return this.all('items').filter(i => this.visible(actor, i)).map(i => ({ ...i,
      freshness: this.clock() > i.expiresAt ? 'expired' : this.clock() - i.observedAt > freshFor ? 'stale' : 'current',
      remaining: i.quantity - i.reserved - i.fulfilled
    }));
  }
  createItem(actor, kind, raw, key) {
    this.actor(actor);
    if (!['need', 'offer'].includes(kind)) throw new Error('Invalid item kind');
    const input = itemSchema.parse(raw);
    if (input.availableUntil <= this.clock()) throw new Error('Availability has expired');
    return this.tx(() => this.once(actor, 'create-item', key, { kind, input }, () => {
      const item = { ...input, id: id(), owner: actor, kind, status: 'open', reserved: 0, fulfilled: 0,
        observedAt: this.clock(), expiresAt: input.availableUntil, revision: 1,
        source: { provider: 'civicmesh', recordId: null } };
      this.put('items', item); this.event(actor, `created_${kind}`, item.id); return item;
    }));
  }
  reasons(need, offer) {
    const errors = [];
    if (offer.kind !== 'offer' || need.kind !== 'need') errors.push('Wrong record type');
    if (need.owner === offer.owner) errors.push('Same organization');
    if (offer.category !== need.category || offer.unit !== need.unit) errors.push('Category or unit differs');
    if (offer.zone !== need.zone) errors.push('Service zone differs');
    if (offer.visibility !== 'network') errors.push('Offer not shared');
    if (offer.status !== 'open' || need.status !== 'open') errors.push('Record closed');
    if (offer.availableFrom > need.availableFrom || offer.availableUntil < need.availableUntil) errors.push('Availability does not cover requested window');
    if ([need, offer].some(i => i.expiresAt <= this.clock())) errors.push('Expired');
    if ([need, offer].some(i => this.clock() - i.observedAt > freshFor)) errors.push('Capacity requires confirmation');
    if (offer.source.provider === 'mock-airtable' && this.get('connections', `${offer.owner}:airtable`).state !== 'connected') errors.push('Source connection unavailable');
    if (offer.quantity - offer.reserved - offer.fulfilled < need.quantity - need.reserved - need.fulfilled) errors.push('Insufficient capacity');
    return errors;
  }
  findMatches(actor, needId) {
    const need = this.item(actor, needId);
    if (need.kind !== 'need' || need.owner !== actor) throw new Error('Only the need owner can find matches');
    return this.listItems(actor).filter(i => i.kind === 'offer' && i.owner !== actor).map(offer => ({
      offerId: offer.id, organization: offer.owner, source: offer.source, observedAt: offer.observedAt,
      remaining: offer.remaining, eligible: this.reasons(need, offer).length === 0,
      reasons: this.reasons(need, offer), explanation: 'Exact category, units, zone and full time-window coverage; no probability estimate.'
    })).sort((a, b) => Number(b.eligible) - Number(a.eligible) || a.remaining - b.remaining);
  }
  propose(actor, needId, offerId, key) {
    this.actor(actor);
    return this.tx(() => this.once(actor, 'propose', key, { needId, offerId }, () => {
      const need = this.item(actor, needId), offer = this.item(actor, offerId);
      if (need.owner !== actor) throw new Error('Only need owner may propose');
      const reasons = this.reasons(need, offer);
      if (reasons.length) throw new Error(reasons.join('; '));
      if (need.quantity - need.reserved - need.fulfilled <= 0) throw new Error('Need already allocated');
      const duplicate = this.all('matches').find(m => m.needId === needId && m.offerId === offerId && ['proposed', 'accepted'].includes(m.status));
      if (duplicate && duplicate.status === 'accepted') return duplicate;
      if (duplicate && duplicate.needRevision === need.revision && duplicate.offerRevision === offer.revision && duplicate.expiresAt > this.clock()) return duplicate;
      if (duplicate) { duplicate.status = 'superseded'; this.put('matches', duplicate); }
      const match = { id: id(), needId, offerId, requester: actor, supplier: offer.owner,
        quantity: need.quantity - need.reserved - need.fulfilled, unit: need.unit, status: 'proposed',
        needRevision: need.revision, offerRevision: offer.revision, createdAt: this.clock(), expiresAt: Math.min(this.clock() + 4 * 3_600_000, need.expiresAt, offer.expiresAt) };
      this.put('matches', match); this.event(actor, 'match_proposed', match.id, [actor, offer.owner]); return match;
    }));
  }
  match(actor, matchId) {
    this.actor(actor);
    const m = this.get('matches', matchId);
    if (!m || ![m.requester, m.supplier].includes(actor)) throw new Error('Match not found or not permitted');
    return m;
  }
  // Deliberately unavailable as an MCP tool. The local human console calls this.
  approve(actor, matchId) {
    return this.tx(() => {
      const m = this.match(actor, matchId);
      if (m.status !== 'proposed' || m.expiresAt <= this.clock()) throw new Error('Proposal is no longer approvable');
      this.put('approvals', { id: `${matchId}:${actor}`, actor, matchId, fingerprint: digest(m), expiresAt: m.expiresAt });
      this.event(actor, 'match_approved', matchId, [m.requester, m.supplier]); return { approved: true, matchId, actor };
    });
  }
  accept(actor, matchId, key) {
    return this.tx(() => this.once(actor, 'accept', key, { matchId }, () => {
      const m = this.match(actor, matchId);
      if (actor !== m.supplier) throw new Error('Only supplier can accept');
      if (m.status !== 'proposed' || m.expiresAt <= this.clock()) throw new Error('Proposal expired or no longer open');
      for (const participant of [m.requester, m.supplier]) {
        const a = this.get('approvals', `${matchId}:${participant}`);
        if (!a || a.expiresAt <= this.clock() || a.fingerprint !== digest(m)) throw new Error('Both organizations must approve this exact proposal in the human console');
      }
      const need = this.get('items', m.needId), offer = this.get('items', m.offerId);
      if (need.revision !== m.needRevision || offer.revision !== m.offerRevision) throw new Error('Source revision changed; propose again');
      const reasons = this.reasons(need, offer);
      if (reasons.length) throw new Error(reasons.join('; '));
      for (const item of [need, offer]) { item.reserved += m.quantity; item.revision++; this.put('items', item); }
      m.status = 'accepted'; m.acceptedAt = this.clock(); this.put('matches', m);
      this.enqueue(m); this.event(actor, 'match_accepted', matchId, [m.requester, m.supplier]); return m;
    }));
  }
  complete(actor, matchId, key) {
    return this.tx(() => this.once(actor, 'complete', key, { matchId }, () => {
      const m = this.match(actor, matchId);
      if (actor !== m.requester || m.status !== 'accepted') throw new Error('Only requester can confirm receipt of an accepted handoff');
      for (const itemId of [m.needId, m.offerId]) {
        const item = this.get('items', itemId); item.reserved -= m.quantity; item.fulfilled += m.quantity; item.revision++;
        if (item.fulfilled === item.quantity) item.status = 'fulfilled'; this.put('items', item);
      }
      m.status = 'fulfilled'; m.completedAt = this.clock(); this.put('matches', m);
      this.enqueue(m); this.event(actor, 'match_fulfilled', matchId, [m.requester, m.supplier]); return m;
    }));
  }
  decline(actor, matchId) {
    return this.tx(() => {
      const m = this.match(actor, matchId);
      if (m.status !== 'proposed') throw new Error('Only proposals can be declined');
      m.status = 'declined'; this.put('matches', m); this.event(actor, 'match_declined', m.id, [m.requester, m.supplier]); return m;
    });
  }
  enqueue(m) {
    for (const owner of [m.requester, m.supplier]) for (const provider of ['slack', 'airtable']) {
      const entry = { id: `${m.id}:${m.status}:${owner}:${provider}`, owner, provider, status: 'pending', attempts: 0,
        payload: { matchId: m.id, status: m.status, quantity: m.quantity, unit: m.unit }, createdAt: this.clock() };
      this.put('outbox', entry);
    }
  }
  setConnection(actor, provider, state) {
    this.actor(actor); z.enum(['slack', 'airtable']).parse(provider); z.enum(['connected', 'offline', 'revoked']).parse(state);
    return this.tx(() => {
      const c = this.get('connections', `${actor}:${provider}`); c.state = state; this.put('connections', c);
      this.event(actor, `mock_${provider}_${state}`, c.id); return c;
    });
  }
  flush(actor) {
    this.actor(actor);
    return this.tx(() => {
      const deliveries = [];
      for (const row of this.all('outbox').filter(r => r.owner === actor && r.status !== 'delivered')) {
        const c = this.get('connections', `${row.owner}:${row.provider}`); row.attempts++;
        if (c.state !== 'connected') { row.status = 'failed'; row.error = `Connection ${c.state}`; }
        else {
          // Mock provider writes are idempotent by outbox ID. Real providers need separate reconciliation.
          this.put(row.provider === 'slack' ? 'messages' : 'writebacks', {
            id: row.id, owner: row.owner, channel: row.provider === 'slack' ? `#${row.owner}-coordination` : undefined,
            ...row.payload, deliveredAt: this.clock()
          });
          row.status = 'delivered'; delete row.error; c.lastSuccess = this.clock(); this.put('connections', c);
        }
        this.put('outbox', row); deliveries.push(row);
      }
      return deliveries;
    });
  }
  syncAirtable(actor) {
    this.actor(actor);
    return this.tx(() => {
      const c = this.get('connections', `${actor}:airtable`);
      if (c.state !== 'connected') throw new Error(`Connection ${c.state}`);
      let count = 0;
      for (const row of this.all('airtable').filter(r => r.owner === actor)) {
        const old = this.get('items', row.id);
        const fields = itemSchema.parse({ category: row.category, unit: row.unit, quantity: row.quantity, zone: row.zone,
          availableFrom: row.availableFrom, availableUntil: row.availableUntil, visibility: row.visibility });
        if (fields.quantity < old.reserved + old.fulfilled) throw new Error('Source capacity below committed quantity');
        // Explicit allowlist; never copy free text/private provider fields.
        this.put('items', { ...old, ...fields, observedAt: this.clock(), expiresAt: fields.availableUntil, revision: old.revision + 1 }); count++;
      }
      c.lastSuccess = this.clock(); this.put('connections', c); this.event(actor, 'mock_airtable_synced', actor); return { count };
    });
  }
  createReferral(actor, target, category, key) {
    this.actor(actor); this.actor(target); z.enum(['pantry_boxes', 'prepared_meals', 'produce', 'transport', 'storage']).parse(category);
    if (actor === target) throw new Error('Referral requires another organization');
    return this.tx(() => this.once(actor, 'referral', key, { target, category }, () => {
      const r = { id: id(), owner: actor, target, category, status: 'sent', deadline: this.clock() + 4 * 3_600_000,
        assignments: [{ target, at: this.clock(), outcome: 'sent' }] };
      this.put('referrals', r); this.event(actor, 'referral_sent', r.id, [actor, target]); return r;
    }));
  }
  transitionReferral(actor, referralId, action, target) {
    return this.tx(() => {
      this.actor(actor); const r = this.get('referrals', referralId);
      if (!r || ![r.owner, r.target].includes(actor)) throw new Error('Referral not found or not permitted');
      if (action === 'redirect' && actor === r.owner && r.status === 'reopened') {
        this.actor(target); if (target === actor) throw new Error('Choose another organization');
        r.target = target; r.status = 'sent'; r.deadline = this.clock() + 4 * 3_600_000;
        r.assignments.push({ target, at: this.clock(), outcome: 'sent' });
      } else if (action === 'reopen' && actor === r.owner && r.status === 'sent' && r.deadline <= this.clock()) {
        r.status = 'reopened'; r.assignments.at(-1).outcome = 'timed_out';
      } else if (actor === r.target && action === 'decline' && ['sent', 'acknowledged'].includes(r.status)) {
        r.status = 'reopened'; r.assignments.at(-1).outcome = 'declined';
      } else if (actor === r.target && action === 'acknowledge' && r.status === 'sent' && r.deadline > this.clock()) {
        r.status = 'acknowledged'; r.assignments.at(-1).outcome = 'acknowledged';
      } else if (actor === r.target && action === 'serve' && r.status === 'acknowledged') {
        r.status = 'served'; r.assignments.at(-1).outcome = 'served';
      } else throw new Error('Invalid referral transition or role');
      this.put('referrals', r); this.event(actor, `referral_${action}`, r.id, [r.owner, r.target]); return r;
    });
  }
  snapshot(actor) {
    this.actor(actor);
    const scoped = bucket => this.all(bucket).filter(r => r.owner === actor);
    return { mode: 'SYNTHETIC DEMO — no real provider connections', actor, organizations: this.all('orgs'),
      items: this.listItems(actor), matches: this.all('matches').filter(m => [m.requester, m.supplier].includes(actor)),
      referrals: this.all('referrals').filter(r => [r.owner, r.target].includes(actor)),
      approvals: this.all('approvals').filter(a => a.actor === actor),
      connections: scoped('connections'), outbox: scoped('outbox'), messages: scoped('messages'), writebacks: scoped('writebacks'),
      events: this.all('events').filter(e => e.participants.includes(actor)) };
  }
}
