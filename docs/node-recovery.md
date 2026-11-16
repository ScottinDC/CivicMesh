# Recovering an independent node

Normal HTTP and MCP startup requires an existing coordination database with its stored node identity. A missing, empty, unreadable, or invalid database must not become newly advertised synthetic stock. Startup fails before the node serves requests; it does not regenerate signing keys, create a database, recreate the coordination schema, or seed offers. SQLite enforces existing-file opening (`mode=rw`) rather than relying on a separate existence check.

Only `npm run federation:init` explicitly creates fresh synthetic node stores. It refuses existing organization directories. This is a first-installation command, **not a recovery command**. Failed initialization may leave a partial directory: preserve it and investigate rather than automatically deleting it or retrying under a replacement identity.

## If startup reports an unavailable database

1. **Keep the affected node stopped.** Stop all its HTTP, MCP, CLI-driven consumers and other database users. Other organizations may continue independently, but cannot obtain new commitments from this owner. Do not create replacement reservations for uncertain outcomes.
2. **Check the selected location.** `CIVICMESH_NODE_CONFIG` takes precedence; otherwise the selected organization lives under `CIVICMESH_FEDERATION_DIR` (default `data/federation` relative to the working directory). The configuration, `private.pem`, and `node.sqlite` must belong to the same node directory. Check for an unavailable volume, a changed working directory, incorrect configuration, or file permissions before treating this as data loss.
3. **Preserve evidence.** Retain the original directory, configuration, key and all surviving database files, including `node.sqlite-wal` and `node.sqlite-shm`. Do not remove sidecars, touch an empty replacement database, copy another organization's database, or run initialization to make startup succeed. Record the last known successful activity and the failure time. Do not post keys, operator tokens, or records in issues/chat.
4. **Obtain a consistent recovery snapshot.** Prefer an organization-managed, verified SQLite backup, or a complete snapshot taken after every database consumer stopped cleanly and SQLite checkpointed/closed. Copying only the main file while writers are running can omit committed WAL transactions. Do not mix a restored main database with unrelated surviving sidecars. Stage recovery separately and preserve the failed files for investigation.
5. **Reconcile before serving traffic.** Verify the snapshot's organization and signing identity and determine its recovery point. Compare all commitments, fulfillments, uncertain requests, quantities, and signed sequence/version history since that point with counterparties and operational records. An old backup may pass identity checks while losing commitments or rolling back counters. A successful startup or SQLite integrity check does not establish business consistency. Do not manually increase quantities or counters simply to suppress peer errors.
6. **Restore only verified state under the original identity.** With all consumers stopped, have the node administrator restore the reconciled snapshot and matching original configuration/key with owner-only access (node directory 0700; private files 0600 on supported systems). Retain the preserved failed state separately. Never rotate or replace the key as a shortcut for restoring missing coordination records.
7. **Restart cautiously.** Start only this node with `npm start -- NODE_ID` or the explicit configuration path. Inspect local commitments, then reconcile uncertain requests against their owners using the **same reservation IDs**. Refresh signed availability only after stock and reservation history are reconciled. If identity, sequence or commitment inconsistencies remain, stop again and resolve them before authorizing new work.

If no complete and trustworthy recovery state exists, keep the original identity offline. Rebuilding coordination state or replacing an identity requires a separately reviewed migration with all affected peers; this prototype does not automate that process.

## What these controls do and do not guarantee

Existing databases retain their schema and records; no migration is required. A database missing its identity row is rejected instead of repaired or reseeded. Node identity/key mismatches remain rejected. Startup refusal does not deliberately remove surviving files. Opening an existing database may still perform normal SQLite WAL recovery or journal changes; preserve a separate copy of failed state before attempting recovery.

This change protects startup after missing or uninitialized state. It does not detect every valid-but-incomplete database, stale backup, manual record deletion, or storage failure after startup. It does not provide automatic backups, rollback detection, cross-peer restoration, or key rotation. The node's OS account remains trusted.

## Regression evidence

`test/node-recovery.test.js` covers missing databases through HTTP and MCP entry points, preservation of keys and surviving WAL evidence, empty/corrupt/schema-only/missing-identity/wrong-owner rejection, explicit initialization refusing overwrite, paths containing URI punctuation, and restore of a complete stopped-node snapshot retaining one commitment and the correct remaining capacity. The existing database-lock regression still verifies startup waits for competing locks without losing state.

Implementation references: [Node 24 SQLite API](https://nodejs.org/download/release/v24.14.0/docs/api/sqlite.html), [Node 24.14 SQLite open flags](https://github.com/nodejs/node/blob/v24.14.0/src/node_sqlite.cc), and [SQLite URI open modes](https://www.sqlite.org/uri.html). A file URL is encoded from the filesystem path before adding `mode=rw`; path punctuation cannot inject additional URI options.

The [missing-database Codex Security review](verification.md#missing-database-security-scan--november-15-2026) found no reportable vulnerabilities in the scoped fix, with 121 regression tests and 16 additional checks passing. This does not validate an individual backup or remove the reconciliation requirements above.

## Staff credentials after recovery

Staff accounts and credential hashes are stored in the node database. A stale restore can revive old staff access; isolate the node, review staff roles and rotate administrator and active staff credentials before reopening access. See [staff recovery](staff-access.md) for the explicit local administrator recovery command. Recovered startup alone does not establish account revocation history.

## Managed backup and staged restore

Use the local OS-administrator commands below. They are deliberately absent from HTTP and MCP. Stop **all** HTTP, MCP and CLI consumers for this organization first, and keep the original node stopped throughout recovery. SQLite creates a transactionally consistent snapshot including committed WAL data, even if a consumer was accidentally left open; it does not guarantee that no later commitments occurred. Record the recovery point and reconcile later activity separately.

```sh
npm run recovery -- backup /absolute/path/harbor/node.json /absolute/path/2026.11.16-harbor-backup
npm run recovery -- restore /absolute/path/harbor/node.json /absolute/path/2026.11.16-harbor-backup /absolute/path/harbor-restored
```

Both destination directories must be new; existing destinations are refused. Backups contain `node.sqlite` and `manifest.json` (SHA-256 checksum, organization, signing-key fingerprint and creation time). Backups contain sensitive coordination data and staff hashes: protect them as private organizational records. Directories are created with mode 0700 and files with 0600. The backup excludes configuration, signing private keys and provider credential vaults. Keep a separately protected recovery copy of the original configuration and identity; restore requires those originals. Never generate a replacement signing identity to bypass reconciliation.

Restore checks checksum, SQLite integrity and identity, writes a separate staging directory, and copies the supplied original configuration/signing key into that protected directory. It does not overwrite the original node. Provider vaults are not copied or reconnected. Restored staff accounts are all disabled and their credential hashes cleared. The snapshot itself and staged database carry a quarantine marker: normal HTTP, MCP and local staff setup refuse startup until reconciliation. There is no network-accessible bypass.

### Reconcile offline before release

Review staged state offline with SQLite inspection tooling. Compare commitments, fulfilled stock, uncertain request IDs, quantities, offer revisions and signed sequence/version history with surviving peer records and organizational ledgers. Do not send new requests with replacement IDs for uncertain commitments. Preserve all evidence. Repair missing state only from verified records; if freshness or consistency cannot be established, **leave the node quarantined**. These commands do not automate business-state repair or determine whether a backup is current.

Create a private receipt file, using the `sha256` from the backup manifest:

```json
{
  "sourceHash": "COPY_THE_BACKUP_MANIFEST_SHA256_HERE",
  "operator": "Name of accountable operator",
  "evidence": "Reference to the completed reconciliation record and peer confirmations",
  "commitments": true,
  "fulfillments": true,
  "uncertainRequests": true,
  "inventory": true,
  "sequenceHistory": true,
  "staffAccess": true
}
```

Only mark these checks true after completing them. Review roles against current organizational records: old role assignments are not authority to re-enable staff. Then release explicitly:

```sh
npm run recovery -- reconcile /absolute/path/harbor-restored/node.json /absolute/path/reconciliation.json
```

The command records the operator, evidence reference and snapshot hash in local recovery/audit records and again disables all staff access. It is an **operator attestation**, not independent proof of freshness. Checksums detect accidental changes, not malicious replacement of both manifest and snapshot. The trusted local OS administrator can modify files; this workflow is not a defense against that administrator.

After release, use the documented local staff recovery command to rotate one independently verified administrator account, selecting the staged root via `CIVICMESH_FEDERATION_DIR` (the directory must be named with the organization ID), or promote the recovered directory to the original location while all consumers remain stopped. If no accounts existed, use staff bootstrap. Review and explicitly re-enable other accounts through that administrator; old tokens remain invalid. Start using `CIVICMESH_NODE_CONFIG=/absolute/path/harbor-restored/node.json npm start` only after ensuring the original instance cannot run. HTTP and MCP must select the same recovered database.

### Rollback and limits

Before reopening traffic, rollback means discarding the staged directory and preserving the original failed state and backup for investigation. Never overwrite the original in place during a drill. Once the recovered node has accepted traffic, reverting to the old database is another stale restore and requires a new reconciliation; it is not a safe undo operation.

No scheduled backup service, automatic freshness detection, distributed reconciliation, key rotation or provider-vault recovery is supplied. Backup/release commands do not stop other processes for you. Test a recovery drill with synthetic data before operational use. Regression tests exercise WAL inclusion, retained commitments/capacity, quarantine at HTTP/MCP startup, receipt validation, staff credential invalidation, retained history, checksum/identity/corruption failures and refusal to overwrite destinations.


The [November 16 backup/restore security scan](verification.md#backup-and-restore-security-scan--november-16-2026) found no reportable issues in this change set. All 134 regression tests and five additional security tests passed, including quarantine on failed release and invalidation of old tokens for every staff role. This scoped result does not replace the operational reconciliation requirements above.
