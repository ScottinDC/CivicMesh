import { appendEvent } from './ledger.js';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, mkdirSync, readFileSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { NodeStore } from './store.js';
import { fingerprint } from './protocol.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function validate(store, config) {
  if (store.db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('Snapshot integrity failed');
  const identity = store.get('meta', 'identity');
  if (identity?.owner !== config.id || identity?.key !== fingerprint(config.publicKey) || identity?.schema !== 1) throw new Error('Snapshot identity/schema mismatch');
  // Reject malformed serialized records before publishing a recovery artifact.
  for (const row of store.db.prepare('SELECT body FROM node_objects').all()) JSON.parse(row.body);
}
function snapshot(source, destination) {
  const uri = pathToFileURL(source); uri.searchParams.set('mode', 'ro');
  const db = new DatabaseSync(uri.href, { readOnly: true });
  try { db.prepare('VACUUM INTO ?').run(destination); } finally { db.close(); }
  chmodSync(destination, 0o600);
}

// SQLite produces a consistent snapshot including committed WAL transactions.
// Stopping every consumer is still required operationally to establish a recovery point.
export function backupNode(config, destination) {
  const dir = resolve(destination); mkdirSync(dir, { mode: 0o700 });
  try {
    const file = join(dir, 'node.sqlite'); snapshot(config.database, file);
    const store = new NodeStore(file);
    try {
      validate(store, config);
      if (store.get('meta', 'recovery')?.status === 'quarantined') throw new Error('Cannot back up an unreconciled restore');
      store.put('meta', { id: 'recovery', status: 'quarantined', backupId: randomUUID(), createdAt: Date.now() });
    } finally { store.close(); }
    const manifest = { format: 1, owner: config.id, key: fingerprint(config.publicKey), sha256: hash(readFileSync(file)), createdAt: Date.now() };
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2)+'\n', { flag: 'wx', mode: 0o600 });
    verifyBackup(config,dir);
    return manifest;
  } catch (error) { rmSync(dir, { recursive: true, force: true }); throw error; }
}

function readBackup(config, backup) {
  const manifest = JSON.parse(readFileSync(join(backup, 'manifest.json'), 'utf8'));
  const bytes = readFileSync(join(backup, 'node.sqlite'));
  if (manifest.format !== 1 || manifest.owner !== config.id || manifest.key !== fingerprint(config.publicKey) || manifest.sha256 !== hash(bytes)) throw new Error('Backup manifest, identity or checksum mismatch');
  if (!Number.isSafeInteger(manifest.createdAt) || manifest.createdAt<=0) throw new Error('Invalid backup date');
  return {manifest, bytes};
}

export function verifyBackup(config, backup, now) {
  const {manifest}=readBackup(config,backup);
  const age=(now??Date.now())-manifest.createdAt;
  if(age<0) throw new Error('Backup timestamp is in the future');
  return {owner:manifest.owner,createdAt:manifest.createdAt,checksum:'verified',stale:age>=86400000};
}

export function restoreNode(config, backup, destination) {
  const {manifest,bytes}=readBackup(config,backup);
  const dir = resolve(destination); mkdirSync(dir, { mode: 0o700 });
  try {
    const file = join(dir, 'node.sqlite'); writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 });
    const store = new NodeStore(file);
    try {
      validate(store, config);
      store.transaction(() => {
        store.put('meta', { id: 'recovery', status: 'quarantined', sourceHash: manifest.sha256, restoredAt: Date.now() });
        // Never resurrect credentials or trust stale role assignments.
        for (const partner of store.all('accepted_partners')) store.delete('accepted_partners',partner.id);
        for (const grant of store.all('apps')) store.delete('apps', grant.id);
        for (const staff of store.all('staff')) store.put('staff', { ...staff, active: false, credentialHash: '', credentialVersion: (staff.credentialVersion || 0)+1 });
      });
    } finally { store.close(); }
    const { privateKey, database, ...publicConfig } = config;
    writeFileSync(join(dir, 'private.pem'), privateKey, { flag: 'wx', mode: 0o600 });
    writeFileSync(join(dir, 'node.json'), JSON.stringify(publicConfig, null, 2)+'\n', { flag: 'wx', mode: 0o600 });
    return { config: join(dir, 'node.json'), status: 'quarantined' };
  } catch (error) { rmSync(dir, { recursive: true, force: true }); throw error; }
}

export function reconcileNode(config, receipt) {
  const checks = ['commitments', 'fulfillments', 'uncertainRequests', 'inventory', 'sequenceHistory', 'staffAccess'];
  if (!receipt || typeof receipt.operator !== 'string' || !receipt.operator.trim() || typeof receipt.evidence !== 'string' || receipt.evidence.trim().length < 20 || !checks.every(k => receipt[k] === true)) throw new Error('Complete reconciliation receipt required');
  const store = new NodeStore(config.database);
  try {
    validate(store, config);
    return store.transaction(() => {
      const recovery = store.get('meta', 'recovery');
      if (recovery?.status !== 'quarantined' || !recovery.sourceHash || receipt.sourceHash !== recovery.sourceHash) throw new Error('Receipt must match this staged restore');
      // Reviewers may inspect/repair state offline; invalidate all access again at release.
      for (const grant of store.all('apps')) store.delete('apps', grant.id);
        for (const staff of store.all('staff')) store.put('staff', { ...staff, active: false, credentialHash: '', credentialVersion: (staff.credentialVersion || 0)+1 });
      const record = { ...recovery, status: 'reconciled', reconciledAt: Date.now(), operator: receipt.operator, evidence: receipt.evidence, checks };
      store.put('meta', record);
      appendEvent(store, config, { id: randomUUID(), action: 'restore_reconciled', at: record.reconciledAt, actor: { type: 'local-operator', name: receipt.operator }, entity: recovery.sourceHash });
      return record;
    });
  } finally { store.close(); }
}

// Only rotate snapshots created in this node's dedicated automatic namespace.
export function rotateBackups(config,root,now=Date.now()){
  const dir=resolve(root,config.id,'automatic');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const names=readdirSync(dir,{withFileTypes:true})
    .filter(e=>e.isDirectory()&&/^day-\d{4}-\d{2}-\d{2}$/.test(e.name)).map(e=>e.name).sort();
  const today='day-'+new Date(now).toISOString().slice(0,10);
  if(!names.includes(today)){
    backupNode(config,join(dir,today));
    names.push(today);
  }
  verifyBackup(config,join(dir,today));
  for(const old of names.filter(name=>name<today).slice(0,-6)){
    const path=join(dir,old);
    verifyBackup(config,path);
    if(readdirSync(path).sort().join(',')==='manifest.json,node.sqlite')
      rmSync(path,{recursive:true});
  }
  return today;
}
