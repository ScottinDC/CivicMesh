# CivicMesh · independent-node alpha

**Open-source status:** The original software is [MIT licensed](LICENSE). Read [source and map notices](NOTICE.md) for assets with separate or unverified rights. See [contributing guidelines](CONTRIBUTING.md), the [Code of Conduct](CODE_OF_CONDUCT.md), and [security reporting guidance](SECURITY.md).

CivicMesh helps organizations coordinate community resources through their own nodes. Each organization has a separate SQLite journal, signing key, staff accounts, dashboard and MCP entry point. People approve commitments; trusted peers exchange signed availability and reservation messages. No central runtime server is required.

This is a local synthetic pilot, not a production service. The six example organizations demonstrate resources including meals, goods, transport and storage; the framework is intended for community needs broadly. Building illustrations do not define which services a hub offers.

## Applications

[**Operational reports**](docs/plugins.md#phase-5-operational-reports) cover all ten plugins. Compare handoff status, signed outcomes, local shortfalls and staff follow-ups. Download filtered snapshots as CSV or JSON.

[**Manage all ten plugins**](docs/plugins.md) from the organization desk. Assign staff access, open a plugin, check owner status and review receipt discrepancies. [Resource checks](docs/plugins.md#phase-3-resource-checks) guide staff through arrangements, scheduling and counts for all 31 resource types.

[**Related handoffs**](docs/coordination.md) lets staff review two requests together across the ten apps. [Shared follow-ups](docs/coordination.md#phase-4-shared-follow-ups) give staff a deadline-ordered queue with owners and task history. Try the synthetic Food and Mobility, Skills and Spaces, and Housing follow-up drill.

[Coordinate a harvest and split surplus across pantries](docs/food-community.md) · [Stewardship and signed profile updates](docs/stewardship.md)

[**Start the persistent Food pilot**](docs/food-network.md) with `npm run pilot:local`. Garden and Pantry operate independent nodes with overlapping Alameda service areas. The nonprofit steward publishes open-source updates. Operators choose releases, partners and data sharing. Peers can redistribute signed archives.

[Rehearse a Food rescue](docs/connected-food.md#rehearse-the-complete-rescue) with `npm run pilot:food`. The two-organization exercise uses disposable local HTTPS endpoints and synthetic inventory.

[**Try CivicMesh Food in your browser**](https://scottindc.github.io/CivicMesh/) · Practice a donation as a donor, pantry and volunteer. Choose produce, pantry boxes or prepared meals. The demo saves synthetic progress in this browser. Shared practice links start independent copies.

[**CivicMesh Food**](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/food-pilot.md) is the flagship pilot. Try a handoff between a pantry, a supplier and a delivery partner. [Set up the Food pilot](docs/food-operations.md) with `npm run setup:food` on Node 24. [Connect pilot partners](docs/connected-food.md) and review inventory.

Choose an app for its local demo instructions and source code. All ten use synthetic data and run from the [portable apps branch](https://github.com/ScottinDC/CivicMesh/tree/codex/portable-apps).

| Application | What you can do |
| --- | --- |
| [CivicMesh Food](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#food) | Manage pantry inventory, surplus meals and volunteer pickups |
| [CivicMesh Housing](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#housing) | Find shelter beds and temporary housing for referrals |
| [CivicMesh Mobility](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#mobility) | Coordinate accessible rides and shared deliveries |
| [CivicMesh Health](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#health) | Find clinic openings and request referral reviews |
| [CivicMesh Goods](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#goods) | Arrange transfers of donated clothing, furniture and supplies |
| [CivicMesh Skills](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#skills) | Find volunteer time and professional expertise |
| [CivicMesh Spaces](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#spaces) | Reserve rooms, kitchens and classrooms |
| [CivicMesh Resilience](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#resilience) | Locate emergency supplies, cooling centers and charging stations |
| [CivicMesh Gather](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#gather) | Reserve seats and meals for community events |
| [CivicMesh Exchange](https://github.com/ScottinDC/CivicMesh/blob/codex/portable-apps/docs/companion-apps.md#exchange) | Coordinate surplus offers and group purchases |

## 1. Try the disposable walkthrough

From this repository's root, with **Node.js 24.x** and npm installed:

```sh
npm ci
npm run federation:demo
```

The walkthrough creates six temporary node stores, simulates human approvals, deliberately stops and restarts a supplier, retries the same reservation, and confirms fulfillment. It removes its temporary process and data. No provider account or credential is needed. Node may print an experimental SQLite warning.

## 2. Set up persistent synthetic nodes

Only for a new installation:

```sh
npm run federation:init
npm run federation -- harbor staff-bootstrap "Harbor administrator"
npm run federation -- garden staff-bootstrap "Garden administrator"
```

Initialization creates six independent identities under `data/federation`; it refuses existing node directories. Each bootstrap prints a one-time individual credential. Save it privately in a password manager and use it only for that organization's dashboard. Do not paste it into chat, source control or shared logs. Bootstrap additional nodes when needed.

Start Harbor:

```sh
npm start
```

Open **http://127.0.0.1:8800** and unlock with Harbor's staff credential. For a handoff, start Garden in another terminal:

```sh
npm start -- garden
```

Open **http://127.0.0.1:8801** with Garden's credential. Start only the nodes you need; no launcher starts all six. Stop each with Ctrl+C. Restart with the same command and existing files.

`CIVICMESH_FEDERATION_DIR` selects a different absolute node directory root and must be consistent across initialization, bootstrap and startup. `CIVICMESH_NODE_CONFIG` selects one explicit configuration for the server/MCP and overrides their default selection. Leave it unset when selecting servers by node name. See [ports, CLI and configuration](docs/federation.md).

**Missing state is a recovery problem, not a reset instruction.** Never reinitialize an existing node to fix startup. Follow [backup, quarantine and reconciliation](docs/node-recovery.md). For an expired synthetic fixture, use a separate new test directory rather than overwriting an existing identity.

## 3. Complete a dashboard handoff

1. In Harbor, refresh Garden's signed availability and prepare a quantity draft.
2. Review and approve the exact request, then send it.
3. In Garden, refresh the desk and approve the incoming temporary capacity hold.
4. Return to Harbor, check owner status and commit before the hold expires.
5. Confirm receipt only after delivery; flush outcomes to inspect mock Slack/Airtable delivery.

A draft reserves nothing. The supplier rechecks its offer before committing an approved hold; a withdrawn offer or disconnected mock source causes a signed rejection. After a timeout, reconcile or retry the **same reservation ID**. Lock desk clears the browser session but cannot cancel an already accepted operation. Staff roles, account switching and credential recovery are explained in [staff access](docs/staff-access.md).

Discover offers lists configured peers and their cached offers. The [Alameda illustration](docs/alameda-map.md) is retained as a design reference. [Matching and dispatch](docs/matching-and-dispatch.md) adds staff-reviewed delivery runs; it is not a route optimizer.

For an organization-owned node without the six demo fixtures, use [single-node initialization and pinned peer setup](docs/federation.md#organization-owned-node-setup). For a provider-neutral first integration, an administrator can [review and apply a file export](docs/file-export.md) from existing software. This requires an explicit allocation to CivicMesh; it does not synchronize a provider account automatically.

For the five engineering priorities, see [scoped app access, signed receipts, peer groups, companion tools and MCP setup](docs/app-developer-kit.md#five-engineering-priorities). Run `npm run app:check` for the disposable three-node demonstration.

Independent food and housing applications can begin with the [versioned app contract and developer kit](docs/app-developer-kit.md). The examples use their own profiles and one organization-owned node each; the shared reservation rules remain in the node. Signed peer cards support offline introductions for manual key verification. Public peer discovery and relays remain design work.

## 4. Connect this organization's MCP entry point

The local MCP host launches a **stdio** process for the same node database. This is not an HTTP MCP endpoint. Use your host's configuration format; this is the common `mcpServers` shape:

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

Replace both executable/repository paths with your actual absolute paths. Use the node configuration created in step 2, including any custom directory. Restart the MCP connection after changing configuration. Keep the organization's HTTP node running when it must receive peer messages; the MCP process does not start that listener.

Try: “Read this node's state, refresh Garden's signed availability, and propose a suitable reservation. Wait for staff to approve the exact terms before coordinating it.”

Tools include `node_state`, `sync_peer_availability`, `match_offers`, `prepare_reservation`, `coordinate_reservation`, `reconcile_reservation`, `cancel_reservation`, `fulfill_reservation`, `propose_delivery_run`, and `flush_mock_outcomes`. Read `civicmesh://federation` for workflow guidance. No MCP tool approves reservations or manages staff. MCP is a trusted local integration and does not inherit a dashboard staff session; do not give a general-purpose AI agent staff secrets or unrestricted node filesystem access. See [MCP boundaries](docs/federation.md#mcp-connection).

### Guided first handoff

Select the MCP prompt `first_handoff`, or ask your host to read `civicmesh://first-handoff` and coach you through it. For hosts with Agent Skills support, install the [civicmesh-first-handoff skill folder](skills/civicmesh-first-handoff/) using the host’s skill installer. All three entry points share one walkthrough. The learner practices in two temporary dashboards opened from the URLs printed by `node scripts/coordinator-drill.js`. See the [facilitator guide](docs/coordinator-drill.md) for observation and scoring.

## Emergency communications

The proposed [emergency radio procedure](docs/emergency-radio.md) covers outage bulletins and reconciliation when service returns.

## Verification and security status

```sh
npm run verify
```

Syntax checks and tests run sequentially, including real HTTP and MCP integration with synthetic fixtures. Tests need ephemeral loopback sockets. CI also runs both isolated walkthroughs. No frontend bundler or new service is required; dependencies are pinned. Tests do not certify a commercial AI host or real provider behavior.

Individual staff roles, missing-database refusal, quarantined backup/restore and dashboard session isolation are implemented and tested. The [latest dashboard security scan](docs/verification.md#dashboard-locking-and-account-switch-security-scan--november-16-2026) found no reportable issues in its reviewed changes; historical scans have specific commit scopes. See [verification evidence](docs/verification.md) and [security boundaries](SECURITY.md).

Still outstanding before operational use: production identity/MFA and protected deployment, key lifecycle/retention policy, organization-specific recovery drills, live provider reconciliation, and production app authorization. The provider-neutral file export requires administrator review; its original examples use Alameda/Oakland, while the app contract now accepts exact-match zone codes and namespaced resource categories. Airtable [OAuth preview](docs/airtable-oauth.md) and [PAT preview](docs/airtable-readonly.md) remain optional read-only research paths, not the operational pilot connector. The [OAuth/vault/native-helper security review](docs/verification.md#airtable-oauth-vault-and-keychain-security-scan--november-16-2026) found no reportable vulnerabilities in scope; live OAuth interoperability and installed-helper authorization remain unverified. Automated provider import/writeback, blockchain and broader peer discovery remain deferred.

## Guides and code

- [Independent-node operator guide](docs/federation.md), [staff access](docs/staff-access.md), [node recovery](docs/node-recovery.md).
- [Existing tools and node storage](docs/architecture-decision-001.md), [individual MCP integrations](docs/architecture-decision-002.md), [live-connector requirements](docs/live-connector-security.md).
- `src/federation/`: node protocol, storage, HTTP dashboard, MCP, staff and recovery.
- `public/federation/`: active independent-node dashboard.
- `design/alameda-map/`: offline map design reference, excluded from the active HTTP desk.
- `test/`: synthetic regression and integration tests for both modes.

The earlier shared-database demo is retained as a separate synthetic teaching example in the [legacy demo guide](docs/legacy-demo.md). Its commands and regression tests remain available; it is not the independent-node setup path. New product work belongs in `src/federation/`.

Local node data and credentials must stay out of Git. Independent organizations would operate their own hosts; six directories on one computer do not isolate them from that computer's OS administrator. The project name has not undergone formal trademark clearance, and the imported SVG artwork still needs a provenance review before broad reuse.
