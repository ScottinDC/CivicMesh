import { openDatabase } from '../database.js';
import { mkdirSync, openSync, closeSync } from 'node:fs';
import { dirname } from 'node:path';

export class NodeStore {
  constructor(path, { initialize = false } = {}) {
    try {
      if (initialize) {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        // Explicit creation must never overwrite an existing database.
        closeSync(openSync(path, 'wx', 0o600));
      }
      this.db = openDatabase(path, { fileMode: 0o600, mustExist: true });
      if (initialize) {
        this.db.exec('CREATE TABLE node_objects (bucket TEXT, id TEXT, body TEXT NOT NULL, PRIMARY KEY(bucket,id));');
      } else {
        // An empty/replaced file must not become a fresh coordination store.
        this.db.prepare('SELECT bucket, id, body FROM node_objects LIMIT 0').all();
      }
    } catch (error) {
      this.db?.close();
      throw new Error('Node database unavailable or invalid. Stop this node and follow docs/node-recovery.md; do not reinitialize or reseed it.', { cause: error });
    }
  }

  get(bucket, id) { const r = this.db.prepare('SELECT body FROM node_objects WHERE bucket=? AND id=?').get(bucket, id); return r ? JSON.parse(r.body) : undefined; }
  all(bucket) { return this.db.prepare('SELECT body FROM node_objects WHERE bucket=? ORDER BY rowid').all(bucket).map(r => JSON.parse(r.body)); }
  count(bucket) { return this.db.prepare('SELECT COUNT(*) AS total FROM node_objects WHERE bucket=?').get(bucket).total; }
  delete(bucket, id) { this.db.prepare('DELETE FROM node_objects WHERE bucket=? AND id=?').run(bucket, id); }
  put(bucket, record) { this.db.prepare('INSERT INTO node_objects VALUES(?,?,?) ON CONFLICT(bucket,id) DO UPDATE SET body=excluded.body').run(bucket, record.id, JSON.stringify(record)); return record; }
  transaction(fn) { this.db.exec('BEGIN IMMEDIATE'); try { const result = fn(); this.db.exec('COMMIT'); return result; } catch (error) { this.db.exec('ROLLBACK'); throw error; } }
  close() { this.db.close(); }
}
