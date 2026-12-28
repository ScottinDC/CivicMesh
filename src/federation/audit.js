import {sign,verify} from 'node:crypto';
import {canonical,fingerprint} from './protocol.js';

export function seal(identity, body) {
  return { ...body, signature: sign(null, Buffer.from(canonical(body)), identity.privateKey).toString('base64') };
}
export function check(key, { signature, ...body }) {
  if (!key || !verify(null, Buffer.from(canonical(body)), key, Buffer.from(signature, 'base64')))
    throw new Error('Invalid signature');
}

export function appendEvent(store, identity, event) {
  const append = () => {
    const head = store.get('meta', 'ledger');
    const record = seal(identity, { ...event, format: 'civicmesh-event/1', issuer: identity.id,
      sequence: (head?.sequence ?? 0) + 1, previous: head?.hash ?? null });
    store.put('audit', record);
    store.put('meta', { id: 'ledger', sequence: record.sequence, hash: fingerprint(record) });
  };
  return store.db.isTransaction ? append() : store.transaction(append);
}

export function verifyHistory(node) {
  return node.store.transaction(() => {
    let sequence = 0, hash = null, legacy = 0;
    for (const event of node.store.all('audit')) {
      if (!sequence && !event.format) { legacy++; continue; }
      check(node.publicKey, event);
      if (event.format !== 'civicmesh-event/1' || event.issuer !== node.id ||
          event.sequence !== ++sequence || event.previous !== hash) throw new Error('Broken event chain');
      hash = fingerprint(event);
    }
    const head = node.store.get('meta', 'ledger');
    if (sequence !== (head?.sequence ?? 0) || hash !== (head?.hash ?? null)) throw new Error('Ledger head mismatch');
    return { sequence, hash, legacy };
  });
}
