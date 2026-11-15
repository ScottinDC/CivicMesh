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
