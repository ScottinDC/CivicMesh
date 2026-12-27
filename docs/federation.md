# Independent organization nodes · protocol 0.1

Each node has its own process, SQLite database, private signing key, trusted-peer configuration, local offers, reservations, outgoing intents, mock connectors and audit history. Communication uses signed HTTP messages. There is no shared runtime database or central scheduler.

## Quick walkthrough

```sh
npm ci
npm run federation:demo
```

The walkthrough uses a temporary directory and one temporary supplier child process. Harbor runs in the walkthrough process with its own database. It kills Garden, verifies that Harbor reports uncertainty, restarts Garden, retries the same ID, completes fulfillment and cleans up. Both human approvals are explicitly simulated. It does not touch the earlier dashboard database.

CLI commands now require `CIVICMESH_STAFF_TOKEN` for an individual account on the selected node. See [staff setup](staff-access.md) before the manual workflow below.

## Persistent setup

```sh
npm run federation:init
```

This creates `data/federation/{organization}/node.sqlite`, `private.pem` and `node.json` for six fictional organizations. It prints paths and ports, never secrets. Generated identities are ignored by Git. Reinitialization refuses existing directories. Restart a failed node with its existing files; never replace its key or erase its database as an outage workaround.

## Organization-owned node setup

For a separate local node without the six demo records, initialize one identity at a time:

```sh
npm run federation -- init-one north-aid "North Aid" 8810
npm run federation -- north-aid staff-bootstrap "North administrator"
npm start -- north-aid
```

The first command prints the public key and configuration path; the private key remains in `private.pem` and must never be shared. It refuses an existing node directory. Each organization runs this setup for itself. The node starts with no offers and no trusted peers. To trust another organization, exchange public keys and endpoint addresses through an independently verified channel, then add a peer entry to each organization's own `node.json` and restart the node. A peer entry has the form `"peer-id": { "name": "Peer name", "publicKey": "PEM PUBLIC KEY", "url": "http://127.0.0.1:8811/peer" }`. The two nodes must pin each other's actual keys. Local HTTP endpoints are for loopback testing; remote use requires a separately reviewed HTTPS deployment. This setup does not create a public DHT or central registry.

The core accepts exact-match zone codes and namespaced resource categories for applications beyond the original Alameda/Oakland food fixtures. The [app developer kit](app-developer-kit.md) supplies versioned food and housing profiles. A zone code is not a geographic boundary or proof of service eligibility; participating organizations must agree on its meaning. Remote hosting remains separate deployment work. See the [provider-neutral file-export connector](file-export.md) for a reviewed way to publish capacity from existing software.

| Node | Default loopback port |
| --- | --- |
| harbor | 8800 |
| garden | 8801 |
| kitchen | 8802 |
| wheels | 8803 |
| bridge | 8804 |
| east | 8805 |

`CIVICMESH_FEDERATION_DIR` selects another root; use an absolute path when sharing it between tools. `CIVICMESH_BASE_PORT` changes the starting port during initialization. Start only the nodes needed for a workflow. No launcher silently starts all six services.

`npm start` defaults to Harbor. `npm start -- NODE_ID` selects another organization; `npm run node -- NODE_ID` remains an alias. Missing configuration or private-key files produce setup guidance without creating or overwriting keys. A missing or uninitialized database also fails startup without reseeding. Follow [node recovery](node-recovery.md) and reconcile lost or rolled-back state before resuming commitments. `CIVICMESH_NODE_CONFIG` overrides the selection with an explicit configuration path. The shared-store demo is available only through the explicit `npm run demo` command.

In one terminal:

```sh
npm start
```

In a second terminal:

```sh
npm start -- garden
```

The dashboard handoff in the [onboarding guide](../README.md#3-complete-a-dashboard-handoff) avoids CLI credential switching. For the optional CLI workflow, set the selected node's individual `CIVICMESH_STAFF_TOKEN` privately before each command; change it to Garden's credential for Garden commands and back to Harbor's for Harbor commands. Never reuse a Harbor credential for Garden. Clear the variable afterward.

In a third terminal:

```sh
npm run federation -- harbor sync garden
npm run federation -- harbor prepare garden offer-garden 40 first-handoff
```

To preserve a specific matched interval, append `FROM_MS UNTIL_MS` after the request key:

```sh
npm run federation -- harbor prepare garden offer-garden 40 timed-handoff FROM_MS UNTIL_MS
```

Replace those placeholders with UTC epoch milliseconds within the advertised offer. Dashboard matching passes its displayed overlap automatically. MCP `prepare_reservation` accepts optional `window: {from, until}` using the `match_offers` result. Explicit intervals are preserved exactly and must have an unexpired end and fit inside the advertised offer. Without a window, preparation uses the remaining offer interval as before. The retry key binds the supplied interval; changing it, or switching between explicit and omitted timing, requires a new key and new approval. Identical retries return the existing intent, including after restart or cache expiry. Existing stored intents are unchanged; no migration is needed.

Copy the returned `id` as `RESERVATION_ID` below. `first-handoff` is an idempotency key: repeating the prepare command returns the same intent; changing its terms with the same key fails.

```sh
npm run federation -- harbor approve-intent RESERVATION_ID
npm run federation -- harbor coordinate RESERVATION_ID
npm run federation -- garden state
npm run federation -- garden approve-reservation RESERVATION_ID
npm run federation -- harbor coordinate RESERVATION_ID
npm run federation -- harbor fulfill RESERVATION_ID
npm run federation -- harbor flush
npm run federation -- garden flush
```

The first coordinate call creates a supplier proposal. Owner approval creates a hold. The second coordinate call obtains signed owner state and commits held resources. Immediately before commitment, the owner rechecks the offer's visibility, source connection, revision, freshness, terms and remaining capacity. If any check fails, it rejects the hold and releases its capacity; the requester receives that signed state and must not retry with a new reservation ID as if the old one had committed. Fulfillment is a separate requester attestation. Each node maintains its own mock notification/writeback queue.

Stop a node with Ctrl+C and restart using the same command. Inspect and recover an existing reservation with:

```sh
npm run federation -- harbor state
npm run federation -- harbor status RESERVATION_ID
npm run federation -- harbor coordinate RESERVATION_ID
```

**Never substitute a new reservation ID after a timeout.** `uncertain` means the request or reply may have been lost. The last verified state is retained separately as `remote`. Retry status or coordinate using the same ID. Holds expire after at most five minutes; committed reservations survive outages.

`npm run federation -- help` lists commands. `cancel` releases only proposals/holds; committed cancellation needs a separately designed negotiated reversal and is unsupported. No retry/polling workers are started. Expiry is evaluated when the owner serves a request or local state/approval action. A process restart uses the same signing key and database.

## MCP connection

Use `src/federation/mcp.js` instead of legacy `src/mcp.js`. The MCP process reads only its selected node configuration and database. It contacts peers using pinned keys and URLs. Its own HTTP server must be running to receive inbound peer requests; outgoing-only actions can run from MCP directly.

```json
{
  "mcpServers": {
    "civicmesh-harbor": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/CivicMesh/src/federation/mcp.js"],
      "env": {
        "CIVICMESH_NODE_CONFIG": "/absolute/path/to/CivicMesh/data/federation/harbor/node.json"
      }
    }
  }
}
```

Tools: `match_offers`, `propose_delivery_run`, `node_state`, `sync_peer_availability`, `prepare_reservation`, `coordinate_reservation`, `reconcile_reservation`, `cancel_reservation`, `fulfill_reservation`, `flush_mock_outcomes`. The resource `civicmesh://federation` explains the workflow. No tool grants human approval or returns the admin token. Obtain approvals through the node dashboard or operator CLI.

Each organization’s node is its own MCP entry point. Its MCP process queries configured trusted peers directly; no central MCP gateway is required. Broader peer discovery is deferred. The dashboard and MCP use the same node operations, but MCP exposes no approval tool. The old role-switching dashboard remains a separate legacy demo.

## Wire protocol and trust

Envelopes contain `protocol`, UUID `id`, `issuer`, `audience`, `issuedAt`, `expiresAt`, `kind`, `operation`, `payload` and Ed25519 `signature`. Signatures cover canonical JSON with sorted object keys, excluding the signature itself. This is a versioned local canonicalization profile, not a claim of JSON-LD or general RFC 8785 compatibility.

The receiver verifies the pinned key, recipient, signature and maximum two-minute lifetime. Five seconds of future clock skew is tolerated; deploy with synchronized clocks. Responses must match request ID, operation and issuer. Key revocation is performed by removing a peer from configuration and restarting affected processes; automatic rotation is absent.

| Operation | Owner behavior |
| --- | --- |
| `availability` | Complete shared projection with persistent sequence number and two-minute expiry |
| `reserve` | Immutable terms under stable UUID; same ID/terms returns current state; changed terms fail |
| `status` | Signed reservation state, accessible only to its requester |
| `commit` | Rechecks source and capacity, then atomically commits an approved, unexpired owner hold; retries return current state |
| `cancel` | Releases only a proposal/hold |
| `fulfill` | Moves a commitment to fulfilled exactly once |

A snapshot replaces that peer's entire cached projection, so withdrawn records disappear. Older/conflicting sequences are rejected. Caches expire during outages. The owner shares only fresh, unexpired, network-visible local offers. Private notes/offers, keys, tokens and other peers' inventories are not rebroadcast. Signatures prove origin, not truthful inventory. There is no public DHT, anonymous discovery or blockchain.

## Reservation lifecycle

```mermaid
stateDiagram-v2
    [*] --> proposed: signed requester intent
    proposed --> held: supplier approval
    proposed --> rejected: invalid terms or insufficient capacity
    proposed --> expired: deadline
    proposed --> canceled: requester cancellation
    held --> committed: signed commit before lease expiry
    held --> rejected: source or terms invalid at commit
    held --> expired: lease expires
    held --> canceled: requester cancellation
    committed --> fulfilled: receipt confirmation
```

Outgoing intents begin as local drafts. A local approval digest binds immutable terms. Requests expire after fifteen minutes; holds last at most five minutes and cannot outlive the request or availability deadline. Re-approval never renews a hold. Owner transactions count held, committed and fulfilled quantities against stock. Rejected, expired and canceled reservations consume none.

The dashboard retains a draft's retry key if preparation fails or the response is lost. After a confirmed draft, another explicit preparation of the same peer, offer and quantity starts a new intent. Review existing intents before making a new request so an uncertain outcome is reconciled using its original reservation ID.

Owner states have persistent versions. Requesters retain signed responses and reject older/conflicting versions. Pending operations are persisted before network I/O. A lost commit reply can leave the owner committed and the requester uncertain. Repeating the same ID returns the existing commitment. Committed stock never automatically re-enters availability.

This prioritizes preventing over-allocation over accepting commitments during a partition. It is not a cross-node atomic database transaction or protection against dishonest owners. See [security boundaries](../SECURITY.md) for database-loss, clock, operator and key-compromise assumptions.

## Application extension points

The [file-export connector](file-export.md) is the preferred first pilot path for software that can produce a small JSON export of an explicitly approved CivicMesh allocation. It supports preview, exact administrator approval, monotonic source revisions, withdrawal and quarantine of changed committed stock. It has no provider credentials or automatic provider writeback.

The original vocabulary supports pantry boxes, prepared meals, produce, transport, storage, dining seats and meal batches; `resourceUnits` keeps their fixed category/unit pairs. New apps use versioned profiles with namespaced categories and exact units. An operator can publish a strict JSON offer:

```sh
npm run federation -- garden publish /absolute/path/to/offer.json
```

Example shape; replace timestamps with a future UTC window in epoch milliseconds:

```json
{
  "id": "community-table-friday",
  "category": "dining_seats",
  "unit": "seat",
  "quantity": 2,
  "zone": "Alameda",
  "availableFrom": 1794600000000,
  "availableUntil": 1794607200000,
  "visibility": "network"
}
```

**Migration for existing publishers.** Federated offers now default to `private`. Earlier versions shared offers when publishers omitted `visibility`. To keep sharing, send `"visibility": "network"` on every publish and update. Include an `audience` to limit which trusted peers can see the offer. An audience alone never enables sharing.

Existing stored offers keep their visibility until edited. Republishing a shared offer without `visibility` makes it private. Peers may retain the previous snapshot until the next successful sync or its expiry. File imports still require an explicit visibility value.

The operator's node owns the offer; input cannot impersonate another owner. Allocated offer terms cannot be overwritten; create a new offer instead. Withdrawal stops new discovery/proposals but does not cancel existing approved holds or commitments.

| Application | Reusable foundation | Additional work |
| --- | --- | --- |
| Surplus meals | Quantity, expiry, signed provenance, reservation, fulfillment | Merchant UI, prices, payments, food details and pickup instructions |
| Community dining | Seat quantity, host approval, limited sharing, idempotent booking | Identity, guest consent, moderation, dietary details, private address release and incident handling |
| Bulk meal deals | Meal quantities, supplier approval, reservation states | Minimum-buy thresholds, deadlines, aggregation, conditional commitment, payments/refunds and cancellation |

Tests exercise seats, meal batches and the food and housing starter profiles through this same lifecycle. They do not implement household safety, housing placement decisions or all-or-nothing group purchasing. Nodes may use independent organization IDs; zone codes are syntactic exact-match labels, with no geographic geometry or cross-organization taxonomy governance yet. Commercial metadata should be a reviewed app extension rather than arbitrary peer-facing free text.

## Independent-node dashboard

After initialization, bootstrap a named administrator for each node with `npm run federation -- harbor staff-bootstrap "Your name"`. Save its one-time credential securely. Start the needed nodes and open `http://127.0.0.1:8800` for Harbor or `http://127.0.0.1:8801` for Garden, then unlock with that node's individual staff credential. Shared `node.json` tokens no longer work. See [staff accounts, roles, rotation and recovery](staff-access.md).

1. In Harbor, refresh Garden’s signed availability and prepare a quantity draft.
2. Review and approve the exact request, then send it. Preparing alone reserves nothing.
3. In Garden’s dashboard, refresh the desk, review the incoming request, and approve a temporary capacity hold.
4. Return to Harbor, check owner status, and commit the handoff before the hold expires.
5. Confirm receipt only after delivery. Deliver queued outcomes to inspect mock message/writeback counts.

Use separate organization URLs; each dashboard is fixed to its own node. When a request is uncertain, check owner status or retry that same request. Do not create a replacement after a timeout. Refresh expired peer availability before drafting. Peer refresh and queue delivery are explicit; there is no background network polling.

The dashboard API requires the exact same Origin plus an individual staff credential with the required role; peer and CLI administration endpoints continue to reject browser Origin requests. The static page contains no credentials. Tokens are not kept in cookies or browser storage. This remains a loopback synthetic pilot: local machine access is trusted, production SSO/MFA and protected remote deployment remain future work.

Existing tools remain the intended operational systems of record, with a node coordination journal as described in [accepted ADR 001](architecture-decision-001.md). Current Slack and Airtable outcomes are mocks. Optional Airtable previews are available for synthetic test bases. Operational inventory imports/writeback, blockchain, and broader peer discovery remain deferred.
