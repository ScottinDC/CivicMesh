# Architecture and distribution boundaries

This document describes the **legacy shared-database mode** (`npm run demo`). Version 0.2 implements the independent-node path separately; see [federation.md](federation.md) for its current architecture, protocol and limitations. The existing local dashboard is preserved and is not a federation control panel.

## Current data path

```mermaid
flowchart TD
  AI[AI host: fixed organization MCP session] --> MCP[stdio MCP tools]
  Human[Human: local synthetic coordinator console] --> HTTP[Loopback HTTP routes]
  MCP --> Domain[Shared policy and workflow service]
  HTTP --> Domain
  Domain --> DB[(Transactional SQLite coordination state)]
  DB --> Outbox[Per-organization delivery queue]
  Outbox --> Slack[Mock Slack messages]
  Outbox --> Airtable[Mock Airtable outcome records]
  Source[Mock Airtable capacity records] --> Domain
```

All components run locally. The mock adapters use separate database buckets to distinguish source records, shared projections, messages and writebacks. These buckets are logical boundaries, not physical isolation from the local operator. The six organizations are not six running peers.

SQLite `BEGIN IMMEDIATE` serializes state changes across processes. Acceptance checks both approvals, proposal expiry, source revisions, current capacity and provider availability before reserving. State and outbox events commit together. Completion converts reserved capacity into fulfilled quantity. An accepted handoff cannot currently be canceled; add explicit cancellation and release rules before operational use.

Approvals are bound to the exact proposal digest and expire with it. The digest is an integrity comparison, not a signature. Source refresh invalidates old proposal revisions. Re-proposing supersedes a stale proposal and requires new approvals. No approval method is exposed over MCP. Only local human-console routes and the explicitly scripted synthetic scenario call it.

## Privacy and authority

- The MCP principal is chosen by the process operator through `CIVICMESH_ORG`, not supplied by an AI tool argument.
- The local console is a synthetic test harness: anyone controlling the local machine can choose any organization, edit the database or call its APIs. It is not an authentication system or a security boundary against an agent with shell access.
- HTTP binds to `127.0.0.1`, validates Host and Origin, requires a per-process session token for API reads/writes, caps request bodies and serves a restrictive content policy. The session token protects against ordinary cross-origin browser requests, not a malicious local process.
- Shared record schemas admit a bounded category, units, zone, quantity and timestamps. They do not admit case notes, person names, free-text instructions or stable recipient IDs.
- Mock Airtable ingestion explicitly selects shared fields. Unknown source fields do not enter model responses. Tests verify that injected provider text is dropped; they do not prove general LLM prompt-injection immunity.
- Organization-private offers are hidden from other organizations, including by direct ID. Participant match/referral history and notifications are scoped separately.
- Revoking a connector blocks new simulated provider reads/writes and offer commitments from that source. Cached previously shared records remain readable with source connection state available in the console; revocation is not a deletion or unsharing policy in this alpha.
- Audit events are append-only through application methods. A database administrator can edit them. No tamper-proof or independent cryptographic audit claim is made.

## Mock integration guarantees

Both mock services persist to the same local database. Slack outcomes appear in per-organization simulated channels. Airtable outcomes appear in a separate writeback collection; source inventory is not silently overwritten. Manual refresh imports current mock source capacity fields and increments revisions. Local reservations and fulfilled quantities remain authoritative for coordination.

Outbox IDs provide exactly-once effects within the mock database. Real services would not share this transaction. A real adapter must handle provider scopes, retries, rate limits, event signatures, source versions, duplicate deliveries and ambiguous timeout reconciliation. Do not transfer the mock's atomicity claim to Slack or Airtable APIs.

There are no scheduler processes. Queue delivery, refresh and timeout reopening are explicit actions. Expiration uses an injected clock in tests. Matching is conservative: one offer must cover the entire remaining quantity and requested time window, with exact category, unit and zone. There is no partial splitting, routing engine, inferred allergy assurance or probabilistic SERF score.

## Federated next step

The smallest meaningful distributed deployment would run two independent nodes, each with its own database and organization identity, while preserving the existing domain contracts:

1. Export only owner-authorized network projections with an origin node, global record ID, schema version, monotonic revision and expiry.
2. Authenticate allowlisted peers and verify signatures on incoming records/events. Signatures establish origin, not truth or service reliability.
3. Treat a remote availability signal as a cache. Request reservation from the authoritative offer owner before making a commitment.
4. Persist idempotent reservation intents, acknowledgments, expiry and release events on both nodes. Handle offline peers and lost replies without claiming simultaneous atomic commits.
5. Reconcile replayed/out-of-order events, deletions and withdrawal. Keep private source fields local.
6. Prove with independent-process tests that either node can restart, reject unauthorized peers and recover after a network partition without over-allocation.

This is closer to a network of independently operated email servers than BitTorrent's content replication. A blockchain is optional future research, not a dependency for signing events, sharing schemas or preserving organization ownership. Global consensus is unnecessary while each resource has a clear authoritative owner; cross-owner commitments still need a carefully specified workflow.

## Release boundaries

The original reconciliation memo proposed additional features such as embedded MCP Apps views, live provider adapters and production authentication. This alpha implements the local synthetic vertical slice. The browser console is a fallback interface, and standard MCP text/structured output is the supported AI surface. Remote transport, live credentials, multi-node federation, scheduling, authenticated human identities and model evaluations are subsequent releases.

Reference: [MCP architecture](https://modelcontextprotocol.io/docs/learn/architecture). MCP standardizes host/server interaction; it does not provide CivicMesh's business rules or distributed consensus.
