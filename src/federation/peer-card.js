import { createPublicKey, sign, verify } from 'node:crypto';
import { z } from 'zod';
import { canonical, fingerprint, nodeId } from './protocol.js';

const time = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const peerUrl = z.string().url().refine(value => {
  const url = new URL(value);
  return !url.username && !url.password && (url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)));
}, 'Peer URL requires HTTPS outside loopback');
const bodySchema = z.object({ format: z.literal('civicmesh-peer-card/1'), id: nodeId,
  name: z.string().trim().min(2).max(80), publicKey: z.string().max(2048), url: peerUrl,
  issuedAt: time, expiresAt: time }).strict();
const cardSchema = bodySchema.extend({ signature: z.string().min(80).max(120) }).strict();
const MAX_AGE = 7 * 86400000;

export function createPeerCard(config, now = Date.now(), lifetime = 86400000, endpoint = `http://127.0.0.1:${config.port}/peer`) {
  if (!Number.isInteger(lifetime) || lifetime <= 0 || lifetime > MAX_AGE) throw new Error('Invalid peer card lifetime');
  const body = bodySchema.parse({ format: 'civicmesh-peer-card/1', id: config.id,
    name: config.name || config.id, publicKey: config.publicKey,
    url: endpoint, issuedAt: now, expiresAt: now + lifetime });
  if (createPublicKey(config.privateKey).export({ type: 'spki', format: 'pem' }).toString() !== body.publicKey) throw new Error('Node key pair mismatch');
  return { ...body, signature: sign(null, Buffer.from(canonical(body)), config.privateKey).toString('base64') };
}

export function inspectPeerCard(raw, now = Date.now()) {
  const card = cardSchema.parse(raw);
  const { signature, ...body } = card;
  if (card.issuedAt > now + 5000 || card.expiresAt <= now || card.expiresAt <= card.issuedAt || card.expiresAt - card.issuedAt > MAX_AGE) throw new Error('Expired or invalid peer card lifetime');
  const key = createPublicKey(card.publicKey);
  if (key.asymmetricKeyType !== 'ed25519' || !verify(null, Buffer.from(canonical(body)), key, Buffer.from(signature, 'base64'))) throw new Error('Invalid peer card signature');
  return { id: card.id, name: card.name, publicKey: card.publicKey, url: card.url,
    keyFingerprint: fingerprint(card.publicKey), expiresAt: card.expiresAt, trusted: false };
}

// Forward intact cards by file. Relays have no authority to change local pins.
export function inspectIntroductions(raw, now = Date.now()) {
  const cards = z.array(cardSchema).min(1).max(50).parse(raw);
  const seen = new Map();
  for (const card of cards) {
    const candidate = inspectPeerCard(card,now);
    const old = seen.get(card.id);
    if (old && (old.publicKey !== candidate.publicKey || old.url !== candidate.url))
      throw new Error('Conflicting peer introduction');
    seen.set(card.id,candidate);
  }
  return [...seen.values()];
}
