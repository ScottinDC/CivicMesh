# CivicMesh MCP prototype · federated alpha

**New in 0.2:** independent organization nodes with separate databases and Ed25519 keys, signed availability exchange, owner-controlled reservations, and crash/reconnect tests. Each independent node now serves its own operator dashboard. The earlier shared-database dashboard remains a separate legacy demonstration.

Try the independent-node workflow with Node.js 24:

```sh
npm ci
npm run federation:demo
```

The guided walkthrough creates six isolated node stores, runs a supplier in a separate process, verifies signed availability, deliberately crashes the supplier, retries the same reservation after restart, and confirms fulfillment. Human approvals are simulated in this automated walkthrough. It removes its temporary process and data when finished.

For the default persistent dashboard:

```sh
npm ci
npm run federation:init # once, for a new installation only
npm start              # Harbor at http://127.0.0.1:8800
# In another terminal when needed: npm start -- garden
```

`npm start` runs one independent organization node, not the legacy shared database. Bootstrap a named administrator and use an individual staff credential to unlock its dashboard; see [staff accounts and roles](docs/staff-access.md). Normal startup requires the existing node database and stored identity; it never reseeds missing state. See [node recovery](docs/node-recovery.md) before restoring a lost or damaged database. Reuse existing node files after a restart; `CIVICMESH_NODE_CONFIG` selects an explicit configuration, or `CIVICMESH_FEDERATION_DIR` selects the node directory root. The legacy demo remains available explicitly with `npm run demo`.

For persistent nodes and manual approvals, follow the [federation setup and operator guide](docs/federation.md). For security and adaptability evidence, see [verification coverage and remaining limits](docs/verification.md). `npm run verify` checks both versions, including actual MCP and HTTP integration.

The independent-node dashboard now includes an [illustrated Alameda neighborhood map](docs/alameda-map.md): OpenStreetMap-based shoreline and streets, six synthetic hubs, selectable offer cards, and an accessible list view. Cached availability still comes from each node’s verified peer exchanges.

Accepted: [architecture decision — existing tools, node storage, and blockchain](docs/architecture-decision-001.md). Each node is its organization’s MCP entry point. Individual MCP integrations are accepted in [ADR 002](docs/architecture-decision-002.md), with Activepieces optional. A [dashboard OAuth connection](docs/airtable-oauth.md) and optional [legacy PAT preview](docs/airtable-readonly.md) are available for dedicated synthetic test bases; operational inventory imports, live writeback, blockchain, and broader peer discovery remain deferred.

The [latest missing-database security scan](docs/verification.md#missing-database-security-scan--november-15-2026) reviewed `a17a593 → de44b5b`: no reportable vulnerabilities in scope, 121 passing regression tests, and 16 passing additional security checks. Normal startup refuses missing state; valid stale backups still require reconciliation. This is not production clearance.

The [November 15 reservation timing/startup security scan](docs/verification.md#reservation-timing-and-startup-security-scan--november-15-2026) reviewed `db69276 → 7cc4fca`: no reportable vulnerabilities in the change set, 113 passing regression tests, and 24 passing additional security checks. Staff permissions, database-loss recovery and a separate OAuth security review remain requirements before operational use.

The [November 12, 2026 dashboard security rescan](docs/verification.md#latest-codex-security-rescan) reviewed commit `b84c4e5`: 46 tracked files, 50 passing regression tests, and 15 passing scan-only HTTP checks. No reportable vulnerabilities were identified within the local synthetic boundaries. This is not production clearance. The [live-connector security contract](docs/live-connector-security.md) defines credential, permission, data, revocation, inventory and staff-access requirements before real records are connected.

The [Airtable security scan](docs/verification.md#airtable-codex-security-scan) reviewed commit `14eb0f2`: no reportable vulnerabilities in the five connector files, with 24 connector tests and four additional security probes passing. A synthetic-base PAT has since passed live read/write-denial, provider access revocation, restoration and noninteractive Keychain checks. The new [dashboard Connect Airtable OAuth flow](docs/airtable-oauth.md) is implemented with node-local credentials; real OAuth registration/consent and a fresh security scan remain pending. See [current verification evidence](docs/verification.md#live-airtable-and-oauth-verification).

## Earlier shared-database demonstration

A local coordination desk for six fictional community organizations. An AI client can discover capacity, propose a handoff and track outcomes through MCP. People approve commitments in a separate local console. Slack and Airtable are persistent local simulations; no account, API key, model subscription or external message is required to run the demo or tests.

**Status of this earlier mode:** runnable synthetic alpha on one coordination store. For the independent-node mode, use the federation commands above. Neither mode is a production service or a deployed GitHub application.

## Run the legacy shared-database demo locally

Requires **Node.js 24.x** and npm. The app uses Node's built-in SQLite module; Node 24 may print an experimental SQLite warning on stderr. No database server or build step is needed.

```sh
npm ci
npm run demo
```

Open **http://127.0.0.1:8787**. Stop with Ctrl+C. It binds only to loopback. `PORT=8888 npm run demo` selects another port. No watchers or background jobs are started.

Data persists in `data/civicmesh.sqlite`. The console and MCP server can share that file. Set `CIVICMESH_DB` to an absolute path to choose another database. Do not run with real records: the console deliberately allows role-switching among all six synthetic organizations.

For a fast, isolated walkthrough with no server:

```sh
npm run demo:scenario
```

This runs in memory, prints the entire request-to-fulfillment flow, simulates a Slack outage/retry and exits. It does not change your console data.

## Try the coordinator workflow

1. Keep **Harbor Pantry** selected. Create the default need for 40 pantry boxes in Alameda tomorrow.
2. Review candidates. Only **Island Garden Collective** can fulfill the entire request. Other offers demonstrate private, expired, stale, insufficient, wrong-category or wrong-zone records.
3. Propose the Garden handoff. Click **Approve as human coordinator** as Harbor.
4. Switch to **Island Garden Collective**, approve, then click **Accept approved handoff**. Acceptance checks current revisions and reserves 40 boxes in a database transaction.
5. Click **Deliver / retry queued outcomes** to inspect Garden's mock Slack message and Airtable outcome. Each organization owns its own delivery queue.
6. Switch back to Harbor. Set its mock Slack connection offline and deliver queued outcomes. The failure is visible; the accepted handoff remains intact.
7. Reconnect Slack and retry. One message appears, even if you retry again.
8. Click **Confirm receipt**, then deliver outcomes. Both the handoff and need show fulfillment. Garden has 20 boxes remaining.

Also try a referral: Harbor sends to Bridge, Bridge declines, Harbor redirects to Garden, Garden acknowledges and marks served. Assignment history remains attached to the original referral. Timeouts can be reopened after four hours; automated tests use a controlled clock to exercise this immediately.

The six fictional participants are Harbor Pantry, Island Garden Collective, Community Table Kitchen, Neighbor Wheels, Bridge Food Hub and East Bay Mutual Aid. They represent boxes, meals, transport and storage-related services. Fixtures contain no actual client records.

## Connect an MCP client

The prototype serves **stdio MCP** using the pinned official SDK. It is not a remote HTTP MCP endpoint. The browser console is an independent human interface, not an MCP Apps embedded view in this alpha.

Configure a local MCP-capable host using its supported server configuration format. This is the common `mcpServers` shape; some hosts use a different wrapper:

```json
{
  "mcpServers": {
    "civicmesh-harbor": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/CivicMesh/src/mcp.js"],
      "env": {
        "CIVICMESH_ORG": "harbor",
        "CIVICMESH_DB": "/absolute/path/to/CivicMesh/data/civicmesh.sqlite"
      }
    }
  }
}
```

Use `which node` to find the executable. Absolute paths ensure the MCP host and console share a database regardless of working directory. `CIVICMESH_ORG` defaults to `harbor`; valid values are `harbor`, `garden`, `kitchen`, `wheels`, `bridge` and `east`. Restart the MCP connection after changing its organization. The model cannot switch identity through a tool argument.

Suggested prompt:

> Show the current food capacity in Alameda. Create a need for 40 pantry boxes tomorrow for a four-hour window, then find suitable partners and propose a handoff. Do not treat a proposal as confirmed until both coordinators approve it.

Tools return structured results as well as text. Dates are UTC epoch milliseconds; ambiguous times should be clarified by the host. Raw private notes and arbitrary imported text are excluded from the shared schema. The server also exposes `civicmesh://guide` as a read-only resource.

| MCP tools | Purpose |
| --- | --- |
| `list_services`, `get_capacity`, `get_network_summary` | Scoped records, provenance, freshness, history and connector state |
| `create_item`, `find_matches`, `propose_match` | Own needs/offers and nonbinding match proposals |
| `accept_match`, `decline_match`, `complete_match` | Authorized transitions; acceptance requires two prior human approvals |
| `create_referral`, `transition_referral` | Category-only referral and preserved assignment history |
| `sync_airtable`, `flush_deliveries` | Refresh mock shared fields and deliver queued mock outcomes |

There is deliberately **no approval tool**. Open the console to approve as each synthetic organization. Supplier-side acceptance requires a Garden MCP session or the Garden console role. Requester-side completion requires Harbor. Host-level confirmation of tool use is separate from CivicMesh's two-party approval policy.

## Tests and GitHub

```sh
npm run verify
```

This runs syntax checks and tests sequentially, including an actual SDK client/server stdio handshake, tool discovery, cross-organization workflow, HTTP console actions, isolation, approval checks, expiry, source conflicts, restart persistence, referrals and connector recovery. One deliberate two-worker race test verifies that competing transactions cannot over-allocate capacity. The HTTP test briefly binds an ephemeral loopback port; environments that forbid sockets must allow this test rather than silently skipping it.

`.github/workflows/ci.yml` runs the same checks on pushes and pull requests, without credentials. Dependencies are pinned in `package-lock.json`. No frontend bundler is required; static assets are served directly. The test suite does not claim to test a particular commercial AI host, model behavior or real Slack/Airtable services.

The repository is maintained privately on GitHub. Choose a license before any public release; no open-source license is granted by this prototype yet. Local runtime data, environment files and the earlier private-source reconciliation memo are ignored by Git. Keep actual provider credentials and source documents out of Git history.

## Reset and export

Stop the console and all CivicMesh MCP processes before resetting:

```sh
npm run demo:reset -- --confirm
```

Reset moves the old database and any sidecars to timestamped backups and reseeds relative availability windows. Do not reset while another process is using the database. If a demo has been idle for several days, reset to refresh expired fixture windows.

Export a portable, versioned organization snapshot:

```sh
node src/export.js harbor > harbor-export.json
```

Exports contain that organization's owned coordination records and participant workflows, including its private-visibility coordination items. They exclude private provider notes, credentials and other organizations' inventory. Treat an export as organization data, not as a public network broadcast. Import/merge is not implemented; signed federation runs separately using the independent-node commands above.

## How distributed is this?

**Federation mode has independent execution and storage.** Each organization has its own database, signing key, peer allowlist and process. It exchanges only signed shared availability and participant reservation messages. No runtime coordinator or global database is required. The six directories created by the demo still live on one computer, so its operating-system user controls all of them; real organizations would operate their own hosts. The earlier `npm run demo` dashboard continues to use one shared database.

BitTorrent distributes content transfer among peers. Blockchains distribute agreement on a ledger. CivicMesh uses direct, explicitly trusted peers and authoritative resource owners. It has no blockchain, global consensus or open peer discovery. Replicating all private food-access records across every peer would conflict with minimum sharing.

That owner-authoritative reservation protocol is now implemented and tested. Uncommitted holds expire; commitments survive outages. A lost reply produces an uncertain state, and retrying the same reservation ID reconciles with its owner. The next deployment work is organization-operated hosting, transport security, real authenticated human identities, key lifecycle/backup procedures and real provider adapters.

See [federation protocol and limits](docs/federation.md), [security boundaries](SECURITY.md) and [legacy architecture](docs/architecture.md).

## Code map

- `src/domain.js`: schemas, organization policies, transactions, matches, referrals, outbox and mock connector behavior.
- `src/fixtures.js`: six fictional organizations and deliberate edge cases.
- `src/mcp.js`: fixed-identity MCP tools and resource.
- `src/server.js`, `public/`: loopback human console and synthetic role switch.
- `src/scenario.js`, `src/reset.js`, `src/export.js`: demo and data utilities.
- `test/`: domain, concurrent reservation, HTTP and MCP integration tests.

This first release intentionally excludes payments, benefits processing, recipient identification, real-provider OAuth, remote hosting, automatic scheduling, P2P discovery, learned reliability scores and embedded MCP Apps UI.

The independent-node dashboard also includes a staff-reviewed matching and delivery-run pilot. See [matching and dispatch](docs/matching-and-dispatch.md) for reservation prerequisites, offline behavior, CLI/MCP interfaces, and current routing limitations.

Node recovery: use the [managed backup and staged restore workflow](docs/node-recovery.md#managed-backup-and-staged-restore). Restored nodes remain quarantined until an explicit offline reconciliation receipt is accepted; restored staff credentials are invalidated. Run `npm run recovery --` for command usage. This does not automatically establish snapshot freshness.
