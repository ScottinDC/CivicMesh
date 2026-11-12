const $ = id => document.getElementById(id);
const token = document.querySelector('meta[name="civicmesh-token"]').content;
let actor = 'harbor', state, activeNeed;
const names = new Map();
const stamp = value => new Date(value).toLocaleString();
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
function message(text, error = false) { $('feedback').textContent = text; $('feedback').className = error ? 'error' : ''; }
async function api(path, body) {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'x-civicmesh-token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json(); if (!response.ok) throw new Error(data.error); return data;
}
async function action(actionName, data = {}) {
  const response = await api('/api/action', { actor, action: actionName, key: crypto.randomUUID(), ...data });
  message('Saved. Shared state and activity history updated.'); await refresh(); return response.result;
}
function button(text, fn, secondary = false) {
  const b = el('button', text, secondary ? 'secondary' : ''); b.type = 'button';
  b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { message(e.message, true); } finally { b.disabled = false; } }; return b;
}
function card(title, badge, lines) {
  const c = el('article', undefined, 'card'); c.append(el('span', badge, 'badge'), el('h3', title));
  for (const line of lines) c.append(el('p', line)); return c;
}
function rows(target, data, formatter) {
  const root = $(target); root.replaceChildren();
  if (!data.length) root.append(el('p', 'Nothing here yet.', 'muted'));
  for (const item of data) root.append(el('div', formatter(item), 'row'));
}
async function candidates(needId) {
  activeNeed = needId;
  const { result } = await api('/api/action', { actor, action: 'find', needId });
  $('candidate-section').hidden = false; $('candidates').replaceChildren();
  for (const m of result) {
    const c = card(names.get(m.organization), m.eligible ? 'Eligible' : 'Excluded', [`${m.remaining} units remaining`, m.reasons.join(' · ') || 'Category, location and availability fit.', `Source: ${m.source.provider} / ${m.source.recordId}`]);
    if (m.eligible) c.append(button('Propose handoff', async () => { await action('propose', { needId, offerId: m.offerId }); $('candidate-section').hidden = true; }));
    $('candidates').append(c);
  }
}
async function refresh() {
  state = await api(`/api/state?org=${encodeURIComponent(actor)}`);
  if (!$('organization').options.length) for (const org of state.organizations) {
    names.set(org.id, org.name); const option = el('option', org.name); option.value = org.id; $('organization').append(option);
  }
  $('referral-target').replaceChildren();
  for (const org of state.organizations.filter(o => o.id !== actor)) { const opt = el('option', org.name); opt.value = org.id; $('referral-target').append(opt); }
  $('items').replaceChildren();
  for (const i of state.items) {
    const c = card(`${i.remaining} ${i.unit}${i.remaining === 1 ? '' : 's'} · ${i.category.replaceAll('_', ' ')}`, `${i.kind} / ${i.freshness}`, [
      `${names.get(i.owner)} · ${i.zone}`, `${i.visibility} · ${i.status}`, `Available: ${stamp(i.availableFrom)} — ${stamp(i.availableUntil)}`, `Source: ${i.source.provider} · revision ${i.revision}`
    ]);
    if (i.kind === 'need' && i.owner === actor && i.status === 'open') c.append(button('Find matches', () => candidates(i.id)));
    $('items').append(c);
  }
  $('matches').replaceChildren();
  if (!state.matches.length) $('matches').append(el('p', 'Propose a match to start a handoff.', 'muted'));
  for (const m of state.matches) {
    const c = card(`${names.get(m.supplier)} → ${names.get(m.requester)}`, m.status, [`${m.quantity} ${m.unit}s`, `Reference: ${m.id}`]);
    const controls = el('div', undefined, 'actions');
    if (m.status === 'proposed') {
      const approved = state.approvals.some(a => a.matchId === m.id);
      controls.append(button(approved ? 'Approve again' : 'Approve as human coordinator', () => action('approve', { matchId: m.id })));
      if (actor === m.supplier) controls.append(button('Accept approved handoff', () => action('accept', { matchId: m.id })));
      controls.append(button('Decline', () => action('decline', { matchId: m.id }), true));
    }
    if (m.status === 'accepted' && actor === m.requester) controls.append(button('Confirm receipt', () => action('complete', { matchId: m.id })));
    c.append(controls); $('matches').append(c);
  }
  $('referrals').replaceChildren();
  for (const r of state.referrals) {
    const c = card(`${names.get(r.owner)} → ${names.get(r.target)}`, r.status, [r.category.replaceAll('_', ' '), `${r.assignments.length} assignment(s)`, ...r.assignments.map(a => `${names.get(a.target)}: ${a.outcome}`)]);
    const controls = el('div', undefined, 'actions');
    const transition = (label, value) => controls.append(button(label, () => action('transition', { referralId: r.id, transition: value })));
    if (actor === r.target && r.status === 'sent') transition('Acknowledge', 'acknowledge');
    if (actor === r.target && ['sent', 'acknowledged'].includes(r.status)) transition('Decline & reopen', 'decline');
    if (actor === r.target && r.status === 'acknowledged') transition('Mark served', 'serve');
    if (actor === r.owner && r.status === 'sent' && r.deadline <= Date.now()) transition('Reopen timed-out referral', 'reopen');
    if (actor === r.owner && r.status === 'reopened') {
      const select = el('select'); select.setAttribute('aria-label', 'Redirect referral to organization');
      for (const org of state.organizations.filter(o => o.id !== actor)) { const opt = el('option', org.name); opt.value = org.id; select.append(opt); }
      controls.append(select, button('Redirect', () => action('transition', { referralId: r.id, transition: 'redirect', target: select.value })));
    }
    c.append(controls); $('referrals').append(c);
  }
  $('connections').replaceChildren();
  for (const connection of state.connections) {
    const c = card(`Mock ${connection.provider}`, connection.state, [`Last success: ${stamp(connection.lastSuccess)}`]);
    const controls = el('div', undefined, 'actions');
    for (const status of ['connected', 'offline', 'revoked'].filter(s => s !== connection.state)) controls.append(button(status === 'connected' ? 'Reconnect' : `Set ${status}`, () => action('connection', { provider: connection.provider, state: status }), true));
    c.append(controls); $('connections').append(c);
  }
  rows('messages', state.messages, m => `${m.channel} · ${m.quantity} ${m.unit}s · ${m.status} · ${stamp(m.deliveredAt)}`);
  rows('writebacks', state.writebacks, m => `${m.matchId.slice(0, 8)} · ${m.status} · ${m.quantity} ${m.unit}s`);
  rows('outbox', state.outbox, m => `${m.provider} · ${m.payload.status} · ${m.status} · attempts: ${m.attempts}${m.error ? ` · ${m.error}` : ''}`);
  rows('events', state.events.toReversed().slice(0, 30), e => `${stamp(e.at)} · ${names.get(e.actor)} · ${e.action.replaceAll('_', ' ')}`);
}
$('organization').onchange = async () => { actor = $('organization').value; activeNeed = undefined; $('candidate-section').hidden = true; try { await refresh(); message(`Acting as ${names.get(actor)}. This role switch is for synthetic testing only.`); } catch (e) { message(e.message, true); } };
$('need-form').onsubmit = async event => {
  event.preventDefault(); const now = Date.now();
  try {
    const need = await action('create', { kind: 'need', item: { category: 'pantry_boxes', unit: 'box', quantity: Number($('quantity').value), zone: $('zone').value, availableFrom: now + 24 * 3_600_000, availableUntil: now + 28 * 3_600_000, visibility: 'network' } });
    await candidates(need.id);
  } catch (e) { message(e.message, true); }
};
$('referral-form').onsubmit = async event => { event.preventDefault(); try { await action('referral', { target: $('referral-target').value, category: 'pantry_boxes' }); } catch (e) { message(e.message, true); } };
for (const [control, fn] of [['refresh', refresh], ['flush', () => action('flush')], ['sync', () => action('sync')]]) $(control).onclick = async () => { try { await fn(); } catch (e) { message(e.message, true); } };
refresh().then(() => message('Local network ready. Start as Harbor Pantry to try the handoff.')).catch(e => message(e.message, true));
