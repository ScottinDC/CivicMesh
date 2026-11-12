import { openDatabase } from '../database.js';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class NodeStore {
  constructor(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.db = openDatabase(path, { fileMode: 0o600 });
    try {
      this.db.exec('CREATE TABLE IF NOT EXISTS node_objects (bucket TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(bucket,id));');
    } catch (error) { this.db.close(); throw error; }
  }
  get(bucket, id) { const r = this.db.prepare('SELECT body FROM node_objects WHERE bucket=? AND id=?').get(bucket, id); return r ? JSON.parse(r.body) : undefined; }
  all(bucket) { return this.db.prepare('SELECT body FROM node_objects WHERE bucket=? ORDER BY rowid').all(bucket).map(r => JSON.parse(r.body)); }
  delete(bucket, id) { this.db.prepare('DELETE FROM node_objects WHERE bucket=? AND id=?').run(bucket, id); }
  put(bucket, record) { this.db.prepare('INSERT INTO node_objects VALUES(?,?,?) ON CONFLICT(bucket,id) DO UPDATE SET body=excluded.body').run(bucket, record.id, JSON.stringify(record)); return record; }
  transaction(fn) { this.db.exec('BEGIN IMMEDIATE'); try { const result = fn(); this.db.exec('COMMIT'); return result; } catch (error) { this.db.exec('ROLLBACK'); throw error; } }
  close() { this.db.close(); }
}
