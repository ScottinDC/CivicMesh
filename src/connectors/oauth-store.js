import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync, lstatSync, rmdirSync, openSync, closeSync, fsyncSync } from 'node:fs';
import { join } from 'node:path';

// This local-development vault protects secrets at rest, not against the node's OS user.
// Production operators must isolate the node account and protect its encryption key/backup.
export function privateRead(path, max = 65536) {
  const s = lstatSync(path);
  if (!s.isFile() || s.isSymbolicLink() || (s.mode & 0o077) || s.size > max || s.uid !== process.getuid?.()) throw new Error('Private file permissions required');
  return readFileSync(path);
}
export class OAuthStore {
  constructor(directory, organization, maxBytes = 65536) {
    this.maxBytes = maxBytes;
    this.directory = directory; this.organization = organization;
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const s = lstatSync(directory);
    if (!s.isDirectory() || s.isSymbolicLink() || (s.mode & 0o077) || s.uid !== process.getuid?.()) throw new Error('Private node directory required');
    this.keyPath = join(directory, 'oauth.key'); this.path = join(directory, 'oauth-vault.json');
    // Only create the key if absent. Never replace an existing or unreadable key.
    try { writeFileSync(this.keyPath, randomBytes(32), { flag: 'wx', mode: 0o600 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    this.key = privateRead(this.keyPath, 32); if (this.key.length !== 32) throw new Error('Invalid vault key');
  }
  read() {
    let raw; try { raw = privateRead(this.path,this.maxBytes); } catch (e) { if (e.code === 'ENOENT') return { generation: 0 }; throw e; }
    const envelope = JSON.parse(raw); const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(envelope.iv, 'base64'));
    decipher.setAAD(Buffer.from(`civicmesh:airtable:${this.organization}`)); decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString());
  }
  update(expected, change) {
    const lock = join(this.directory, 'write.lock');
    mkdirSync(lock, { mode: 0o700 });
    try {
      const current = this.read();
      if (expected !== null && current.generation !== expected) throw new Error('Connection changed');
      const next = change(current); this.write(next); return next;
    } finally { rmdirSync(lock); }
  }
  write(value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(`civicmesh:airtable:${this.organization}`));
    const data = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    const temporary = `${this.path}.${randomBytes(12).toString('hex')}.tmp`;
    try {
      const encoded = JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') });
      if (Buffer.byteLength(encoded) > this.maxBytes) throw new Error('Connection storage limit');
      writeFileSync(temporary, encoded, { flag: 'wx', mode: 0o600 });
      const file = openSync(temporary, 'r');
      try { fsyncSync(file); } finally { closeSync(file); }
      renameSync(temporary, this.path);
      const directory = openSync(this.directory, 'r');
      try { fsyncSync(directory); } finally { closeSync(directory); }
    } finally { try { unlinkSync(temporary); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
  }
}
