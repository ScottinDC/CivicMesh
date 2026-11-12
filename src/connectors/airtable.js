import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { nodeId, resourceUnits } from '../federation/protocol.js';

const fields = ['category', 'unit', 'zone', 'quantity', 'availableFrom', 'availableUntil'];
const identifier = prefix => z.string().regex(new RegExp(`^${prefix}[A-Za-z0-9]{14}$`));
export const connectionSchema = z.object({
  organization: nodeId, enabled: z.boolean(), generation: z.number().int().positive(),
  baseId: identifier('app'), tableId: identifier('tbl'),
  fields: z.object(Object.fromEntries(fields.map(k => [k, identifier('fld')]))).strict()
}).strict().refine(c => new Set(Object.values(c.fields)).size === fields.length);
export function loadConnection(path, organization) {
  try {
    const raw = readFileSync(path); if (raw.length > 8192) throw new Error();
    const c = connectionSchema.parse(JSON.parse(raw));
    if (c.organization !== organization || !c.enabled) throw new Error();
    return c;
  } catch { throw new Error('Airtable connection disabled or invalid'); }
}
export async function keychainCredential(organization) {
  nodeId.parse(organization);
  if (process.platform !== 'darwin') throw new Error('Airtable requires macOS Keychain in this release');
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/security', ['find-generic-password', '-s', 'org.civicmesh.airtable.read', '-a', organization, '-w'], { timeout: 5000, maxBuffer: 4096, env: {} });
    const token = stdout.trim(); if (!/^pat[A-Za-z0-9._-]{10,1000}$/.test(token)) throw new Error();
    return token;
  } catch { throw new Error('Airtable credential unavailable'); }
}
const previewRow = z.object({
  category: z.enum(Object.keys(resourceUnits)), unit: z.enum([...new Set(Object.values(resourceUnits))]),
  zone: z.enum(['Alameda', 'Oakland']), quantity: z.number().int().min(0).max(100000),
  availableFrom: z.string().datetime(), availableUntil: z.string().datetime()
}).strict().refine(r => resourceUnits[r.category] === r.unit && Date.parse(r.availableUntil) > Date.parse(r.availableFrom));
async function boundedJSON(response) {
  if (!response.body) throw new Error();
  const reader = response.body.getReader(); let bytes = 0; const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.length; if (bytes > 1024 * 1024) throw new Error(); chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel(); reader.releaseLock(); }
}
// Dependency injection is test-only code wiring, never a configuration or MCP argument.
export class AirtablePreview {
  constructor({ connection, credential = keychainCredential, fetchImpl = fetch }) {
    this.connection = connection; this.credential = credential; this.fetch = fetchImpl; this.busy = false;
  }
  async read() {
    if (this.busy) throw new Error('Airtable preview already running');
    this.busy = true;
    try {
      const config = connectionSchema.parse(this.connection());
      if (!config.enabled) throw new Error();
      const original = JSON.stringify(config);
      const check = () => { if (JSON.stringify(this.connection()) !== original) throw new Error(); };
      const token = await this.credential(config.organization); check();
      const signal = AbortSignal.timeout(15000);
      const rows = [], seen = new Set(), offsets = new Set(); let offset;
      for (let page = 0; page < 5; page++) {
        check(); signal.throwIfAborted();
        const url = new URL(`https://api.airtable.com/v0/${config.baseId}/${config.tableId}`);
        url.searchParams.set('pageSize', '100'); url.searchParams.set('returnFieldsByFieldId', 'true');
        for (const field of Object.values(config.fields)) url.searchParams.append('fields[]', field);
        if (offset) url.searchParams.set('offset', offset);
        const response = await this.fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal });
        if (!response.ok) { await response.body?.cancel(); throw new Error(); }
        const data = await boundedJSON(response); check(); signal.throwIfAborted();
        if (!Array.isArray(data.records) || data.records.length > 100) throw new Error();
        for (const record of data.records) {
          const sourceId = identifier('rec').parse(record.id);
          if (seen.has(sourceId)) throw new Error(); seen.add(sourceId);
          const projected = previewRow.parse(Object.fromEntries(fields.map(k => [k, record.fields?.[config.fields[k]]])));
          const id = createHash('sha256').update(`${config.organization}:${config.baseId}:${config.tableId}:${sourceId}`).digest('hex');
          rows.push({ id, ...projected });
        }
        if (data.offset === undefined) {
          check(); return { organization: config.organization, mode: 'preview-only', observedAt: Date.now(), rows };
        }
        offset = z.string().min(1).max(1024).parse(data.offset);
        if (offsets.has(offset)) throw new Error(); offsets.add(offset);
      }
      throw new Error(); // Never return a partial snapshot as a complete preview.
    } catch { throw new Error('Airtable preview unavailable: check connection, credential, access, limits and source data'); }
    finally { this.busy = false; }
  }
}
