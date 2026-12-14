# CivicMesh browser apps

Use synthetic data only in this local alpha. The ten apps share a small browser interface and the [scoped node client](../src/app/scoped.js). Each runs on its own, with its own resource profile and permissions. None requires an MCP host, a central account, or a frontend build.

## Practice locally

Use the [portable apps branch](https://github.com/ScottinDC/CivicMesh/tree/codex/portable-apps). With Node 24, run `npm ci` once from the repository root. Choose one command and open the address printed in your terminal.

| App | Command | Default port | Practice resources |
| --- | --- | --- | --- |
| [Food](#food) | `npm run food -- --demo` | 8910 | Pantry boxes, produce, surplus prepared meals |
| [Housing](#housing) | `npm run housing -- --demo` | 8911 | Emergency shelter beds, transitional units |
| [Mobility](#mobility) | `npm run mobility -- --demo` | 8912 | Volunteer ride, Wheelchair-accessible ride, Shared delivery |
| [Health](#health) | `npm run health -- --demo` | 8913 | Walk-in clinic capacity, Appointment opening, Referral review |
| [Goods](#goods) | `npm run goods -- --demo` | 8914 | Furniture, Clothing, Donated equipment, Household supplies |
| [Skills](#skills) | `npm run skills -- --demo` | 8915 | Volunteer expertise, Professional service, Available volunteer time |
| [Spaces](#spaces) | `npm run spaces -- --demo` | 8916 | Community room, Kitchen, Classroom, Temporary facility |
| [Resilience](#resilience) | `npm run resilience -- --demo` | 8917 | Emergency supplies, Cooling center, Charging station |
| [Gather](#gather) | `npm run gather -- --demo` | 8918 | Community dinner, Social event, Shared meal |
| [Exchange](#exchange) | `npm run exchange -- --demo` | 8919 | Time-limited offer, Group purchase, Surplus marketplace |

Each practice session creates one requester and three synthetic partners. Use Alameda as the service area. Search results show the requested amount and matching interval in local time. A draft leaves capacity available to other organizations. Open [Resource checks](plugins.md#phase-3-resource-checks) in the activity tab to practice arrangements, timing checks and local counts for all 31 resource types.

### Food

Choose a pantry box, prepared meal or produce. Draft a pickup, simulate approvals, then claim the pickup. Record collection and receipt in whole units. For example, request 10 kg and record 8 kg received with a shortage reason.

Run `npm run food -- --demo` after [setup](#practice-locally). [App source](../apps/web/food.js) · [Resource profile](../profiles/food.json)
### Housing

Search for capacity, draft a referral and simulate approvals. Record acceptance or decline for a confirmed request. Keep identities, private addresses and case notes out of CivicMesh. The app tracks capacity and does not determine eligibility or make placements.

Run `npm run housing -- --demo` after [setup](#practice-locally). [App source](../apps/web/housing.js) · [Resource profile](../profiles/housing.json)

### Mobility

Request a wheelchair-accessible seat or parcel capacity and simulate approvals. Arrange routes privately.

Run `npm run mobility -- --demo` after [setup](#practice-locally). [App source](../apps/web/mobility.js) · [Resource profile](../profiles/mobility.json)
### Health

Choose an appointment opening or referral review, draft a referral and record the provider response. Keep patient data outside the app.

Run `npm run health -- --demo` after [setup](#practice-locally). [App source](../apps/web/health.js) · [Resource profile](../profiles/health.json)
### Goods

Draft a transfer of two clothing bundles. Simulate approvals and record collection and receipt.

Run `npm run goods -- --demo` after [setup](#practice-locally). [App source](../apps/web/goods.js) · [Resource profile](../profiles/goods.json)
### Skills

Request two hours of expertise. Confirm the actual schedule and qualifications separately.

Run `npm run skills -- --demo` after [setup](#practice-locally). [App source](../apps/web/skills.js) · [Resource profile](../profiles/skills.json)
### Spaces

Draft a kitchen booking for one slot. Check the matched interval with the host.

Run `npm run spaces -- --demo` after [setup](#practice-locally). [App source](../apps/web/spaces.js) · [Resource profile](../profiles/spaces.json)
### Resilience

Request a cooling seat or charging port. Verify site conditions independently.

Run `npm run resilience -- --demo` after [setup](#practice-locally). [App source](../apps/web/resilience.js) · [Resource profile](../profiles/resilience.json)
### Gather

Reserve two dinner seats or shared meal portions. Track acceptance after approval.

Run `npm run gather -- --demo` after [setup](#practice-locally). [App source](../apps/web/gather.js) · [Resource profile](../profiles/gather.json)
### Exchange

Request a group purchase share before the deadline. Practice offers expire after one to three hours. Pooling funds, payments and order execution stay outside the app.

Run `npm run exchange -- --demo` after [setup](#practice-locally). [App source](../apps/web/exchange.js) · [Resource profile](../profiles/exchange.json)

## Shared workflow

For access from an existing organization desk, follow [Plugin management](plugins.md). Staff assignments open directly in the desk. The independent process instructions below remain available for standalone clients.

For each app, select a resource, refresh the search, draft a match and choose **Simulate approvals** in the activity tab. The available count comes from the partner snapshot. Only the requested amount enters the draft. In Food, each new matching produce offer or revision triggers an in-page harvest alert on search, once per page load. There is no background polling or external messaging.

Download a signed receipt immediately after saving a report. Staff handle receipt exchange, fulfillment and release of capacity. A decline or missed pickup alone leaves the commitment in place. Expand a current observation to sign a correction with a reason. For a genuine discrepancy, preserve both reports and use **Receipt review** on the desk.

To prepare an offer, select **Offer food** or **Offer capacity**. Choose private visibility or one permitted peer, generate a preview and download the review file. Publication requires [staff review](app-developer-kit.md) on the offering node.

Stop the app with Ctrl-C to discard practice nodes. Downloaded files remain on your device.

## Connect to a local test node

1. Follow [limited app access](app-developer-kit.md#1-issue-limited-app-access) to pin test peers and issue a separate grant for each app. Use the matching version 1 JSON file in `profiles/`. For a requester include `search`, `sync`, `draft`, `activity`, `coordinate` and `report`. Add `slot` for pickup claims in Food. For an offer-only app grant just `preview`.
2. In a separate process with no staff credentials, set `CIVICMESH_NODE_URL` to the local node URL and `CIVICMESH_APP_TOKEN` to its scoped token. Run the selected command above without `-- --demo`. Set `CIVICMESH_APP_PORT` to change the browser port.
3. Open the full printed link privately. It contains a session secret valid until the app server stops. The browser keeps that secret in tab session storage. The app token stays on the server. Keep both servers on loopback.
4. After drafting, have local staff review the request on the node. Refresh the activity tab and choose **Continue request**. Once supplier staff approve, continue the same request to confirm capacity. If a response is lost, choose **Check owner status** on the original ID before retrying.

Activity follows the grant ID. A replacement grant starts with an empty list. Node staff retain the original history and must reconcile outstanding requests when access expires or is revoked.
