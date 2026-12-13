# Provider-neutral file export

**Status:** local, administrator-reviewed pilot connector for synthetic or dedicated test allocations. Each organization retains its existing software as the operational source. CivicMesh imports only a small allocation that staff have explicitly set aside for network coordination. This connector does not read a provider account, poll for changes, write outcomes back, or make other inventory channels respect the allocation.

## Export contract

The organization's software, or a small local converter, produces one JSON file per source system. The file is a **complete snapshot** of that system's current CivicMesh allocations, not its total inventory. It has `format: "civicmesh-offers/1"`, the local node's `owner` ID, a stable `source.system` ID, a strictly increasing integer `source.revision`, an actual source `observedAt` time in UTC epoch milliseconds, and up to 100 offers. Each offer has an opaque, stable `sourceId`, category, matching unit, positive allocated quantity, exact-match zone code, start/end UTC epoch milliseconds, and explicit `network` or `private` visibility. The original food categories keep fixed units; new app categories must be namespaced and should follow a versioned [resource profile](app-developer-kit.md). Unknown fields, including names, notes and addresses, are rejected.

An optional [audience](app-developer-kit.md#3-limit-sharing-across-groups) limits sharing to peers or groups. Retain an explicit audience on later snapshots of a restricted allocation.

For example, a converter can emit this shape with its own actual allocation values and source revision:

```json
{
  "format": "civicmesh-offers/1",
  "owner": "north-aid",
  "source": { "system": "pantry-system", "revision": 1, "observedAt": 1797090000000 },
  "offers": [{
    "sourceId": "batch-001", "category": "pantry_boxes", "unit": "box",
    "quantity": 10, "zone": "Alameda", "availableFrom": 1797090000000,
    "availableUntil": 1797093600000, "visibility": "network"
  }]
}
```

Replace every timestamp with a fresh time from the source before use. A repeated revision with identical content is idempotent; an older or conflicting revision is rejected. An empty `offers` array withdraws that source's previously shared offers. The node derives opaque peer-facing offer IDs; it never broadcasts source record IDs.

## Review and apply

Bootstrap an administrator for the node, start its local HTTP process, and set that individual's `CIVICMESH_STAFF_TOKEN` privately. Then run:

```sh
npm run federation -- north-aid import-preview /absolute/path/to/export.json
npm run federation -- north-aid import-apply /absolute/path/to/export.json PREVIEW_FINGERPRINT
```

Review the preview's create, refresh, update, withdraw and quarantine actions before applying its exact fingerprint. Changing the file between commands invalidates approval. Only an administrator may preview or apply. The full snapshot applies in one local database transaction and records the staff actor in the audit trail. The CLI accepts at most 256 KiB; the export schema accepts at most 100 offers. Do not put staff credentials, personal details, provider URLs or case notes in the file, and keep the file out of Git.

If an exported row changes or disappears after its offer has been held, committed or fulfilled, the node makes that offer private and marks it for reconciliation. Existing commitments remain recorded; an uncommitted hold cannot commit against the withdrawn offer. A completed allocation is never replenished by reusing its `sourceId`; issue a new source ID for new stock. An unchanged newer export can refresh observation time without increasing capacity or changing the offer revision.

This local review step cannot prove that the source software reserved the physical stock, that another channel respected it, or that a file was produced by the claimed system. Operators must reconcile source edits and shortages, and stop sharing when the source cannot be trusted. Live provider integrations and production use still require the [connector security contract](live-connector-security.md), including access controls, deployment review, backup and recovery.
