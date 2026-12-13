# Food and Housing browser apps

Use synthetic data only in this local alpha. The two apps share a small browser interface and the [scoped node client](../src/app/scoped.js). Each runs on its own, with its own resource profile and permissions. Neither requires an MCP host, a central account, or a frontend build.

## Practice locally

With Node 24, run `npm ci` once from the repository root. Choose one command and open the address printed in your terminal.

| App | Command | Default port |
| --- | --- | --- |
| Food | `npm run food -- --demo` | 8910 |
| Housing | `npm run housing -- --demo` | 8911 |

Each practice session creates one requester and three synthetic partners. Use Alameda as the service area. Search results show the requested amount and matching interval in local time. A draft leaves capacity available to other organizations.

* **Food** — Choose a pantry box, prepared meal or produce. Draft a pickup, simulate approvals, then claim the pickup. Record collection and receipt in whole units. For example, request 10 kg and record 8 kg received with a shortage reason.
* **Housing** — Search for capacity, draft a referral and simulate approvals. Record acceptance or decline for a confirmed request. Keep identities, private addresses and case notes out of CivicMesh. The app tracks capacity and does not determine eligibility or make placements.

Download a signed receipt immediately after saving a report. Staff handle receipt exchange, fulfillment and release of capacity. A decline or missed pickup alone leaves the commitment in place. Use **Resolved** to record a correction with a reason.

To prepare an offer, select **Offer food** or **Offer capacity**. Choose private visibility or one permitted peer, generate a preview and download the review file. Publication requires [staff review](app-developer-kit.md) on the offering node.

Stop the app with Ctrl-C to discard practice nodes. Downloaded files remain on your device.

## Connect to a local test node

1. Follow [limited app access](app-developer-kit.md#1-issue-limited-app-access) to pin test peers and issue a separate grant for each app. Use the corresponding version 1 food or housing profile. For a requester include `search`, `sync`, `draft`, `activity`, `coordinate` and `report`. Add `slot` for pickup claims in Food. For an offer-only app grant just `preview`.
2. In a separate process with no staff credentials, set `CIVICMESH_NODE_URL` to the local node URL and `CIVICMESH_APP_TOKEN` to its scoped token. Run `npm run food` or `npm run housing` without the demo flag. Set `CIVICMESH_APP_PORT` to change the browser port.
3. Open the full printed link privately. It contains a session secret valid until the app server stops. The browser keeps that secret in tab session storage. The app token stays on the server. Keep both servers on loopback.
4. After drafting, have local staff review the request on the node. Refresh Pickups or Referrals and choose **Continue request**. Once supplier staff approve, continue the same request to confirm capacity. If a response is lost, refresh and retry the same request.

Activity follows the grant ID. A replacement grant starts with an empty list. Node staff retain the original history and must reconcile outstanding requests when access expires or is revoked.
