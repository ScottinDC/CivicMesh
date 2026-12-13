# Connected CivicMesh Food pilot

Use the [Food operations guide](food-operations.md) to create a node on Node 24. Start with synthetic organizations and disposable inventory. The connected features use the existing node process, staff roles and SQLite journal.

## Run a hosted pilot node

Keep the organization desk on loopback. The optional second listener handles signed peer traffic and volunteer pickup links over HTTPS. On a host you control, provision a certificate that matches the public name, persistent private storage for the organization and a restricted network interface. Configure these variables in the node's service environment.

| Variable | Example |
| --- | --- |
| CIVICMESH_PUBLIC_ORIGIN | `https://food.example.org:8443` |
| CIVICMESH_TLS_CERT | `/etc/civicmesh/fullchain.pem` |
| CIVICMESH_TLS_KEY | `/etc/civicmesh/privkey.pem` |
| CIVICMESH_TLS_BIND | Address of the host interface accepting pilot connections. Defaults to `127.0.0.1`. |

Run `npm start -- pantry` with your own node ID. The origin must have no trailing slash or path and must use a different port from the desk. Omit the public origin for local-only operation. The SSH or desktop session used to administer the host must keep the desk private. Do not forward the staff port publicly.

Test the configured origin with a second device before distributing invitations. The remote listener allows GET and POST on `/pickup`, GET on `/pickup.js`, `/donate.js` and `/dashboard.css`, and POST on `/peer`. GET and POST on `/donate` require opt-in [community intake](food-network.md). The pickup token is in a private URL fragment. It expires on completion, reassignment, server restart or at the earlier of 24 hours and the window end. The map and staff tools remain on the desk. Certificate renewal, hosting and device testing are operator responsibilities.

## Connect two organizations

1. Each administrator downloads a fresh invitation under **Organization setup**. When HTTPS is enabled it includes the public peer endpoint.
2. Open **Partner directory** and paste the partner's signed JSON. Inspect the identity, endpoint and expiration. Independently confirm the endpoint and key fingerprint with that organization.
3. Enter the separately verified fingerprint and choose **Accept verified partner**. Repeat on the other node. This local directory has no public registration or automatic trust.
4. Explicitly share a synthetic Food lot with the partner. Refresh that partner and search its name or advertised service area. New directory partners receive only offers addressed to their IDs. Pinned keys persist across restarts. Disconnect after resolving open handoffs. Restoring a backup requires reaccepting directory invitations.

## Map and readiness

With no approved partner locations, **Alameda · Food and pickups** uses the [attributed Alameda illustration](map-data-notice.md) with six fictional hubs. Select a pin to inspect available Food lots and committed pickups. Select your node for its shortages. Partners without an illustrative anchor appear separately. Distances are straight-line estimates between the five island anchors. Oakland is an inset. A service-area directions link opens Google Maps with the area code only. Verify the actual handoff location privately.

**Pilot readiness and simulation** summarizes setup, signed snapshots, quarantined inventory, uncertain requests, discrepancies and verified deliveries. Refresh the desk and partners for current results. The calculator models a pantry donation constrained by demand and transport capacity. Change the received count to simulate a shortage. It never creates a reservation. Run `npm run pilot:food` for the three-node handoff drill and connected feature tests.

## Read a spreadsheet on demand

Use a dedicated test source with 1–100 complete Food rows. Choose **Review Google Sheets or Airtable inventory** on the administrator desk. Each check reads the provider. The node compares offers with the last applied snapshot and lists withdrawals. Applying fetches the source again and requires the same reviewed content and local change plan. Each provider has its own inventory. Keep data sets distinct to avoid double counting. No rows are written back. All imported lots remain private. Empty, malformed or expired snapshots are rejected.

**Google Sheets** uses the [Sheets v4 values read endpoint](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get). Use a dedicated tab named `Food`. Put the following columns in A through G, with timestamps formatted as UTC text and quantities as unformatted positive integers.

```csv
id,category,unit,quantity,zone,availableFrom,availableUntil
batch-1,produce,kg,12,Alameda,2026-12-13T12:00:00Z,2027-01-15T17:00:00Z
```

Use current dates and stable, unique row IDs. Set `CIVICMESH_SHEET_ID` and a short-lived read-only OAuth access token in `CIVICMESH_SHEET_TOKEN` in the node's private environment. Replace expired tokens and restart the node. Keep tokens out of browser forms and version control.

**Airtable** uses the existing [OAuth setup](airtable-oauth.md) and six mapped fields. Select a dedicated Food table with compatible zones and positive quantities. The connector derives stable IDs from the table and record identifiers. Provider credentials never pass through the review form.

The tests use temporary certificates, synthetic invitations and mocked provider responses. They do not establish production readiness, live OAuth interoperability or internet reachability.

## Rehearse the complete rescue

Run `npm run pilot:food` on Node 24 with OpenSSL available. The field test starts two independent HTTPS listeners on loopback in a single test process. Each organization has an isolated temporary database and signing identity. The clients trust a disposable certificate for the rehearsal. The test exchanges signed invitations, shares a 20 kg synthetic donation, drops the confirmation of a 12 kg commitment and recovers the existing reservation by ID. The simulated volunteer reports 11 kg collected and 10 kg delivered. Staff verify receipt. The test checks that 8 kg remain at the donor and only 10 kg count toward impact. It closes all listeners and removes the temporary records.

For a separate-host trial, follow the hosting steps above on both hosts. Open **Setup and partner health**, complete the profile, exchange independently verified invitations and check each partner. A verified check confirms a signed snapshot at refresh time. Expired snapshots appear in the agenda. A failed check can mean connectivity or verification problems. Review the last attempt and retry after resolving the cause. No background network polling is needed.

Use a physical phone for the next test. Open one issued pickup link, open the service area only if appropriate, accept, enter the count collected during the assigned window and report the quantity delivered. If a request fails, check status before retrying. Completed links expire, so verify an ambiguous final submission with staff. The automated rehearsal does not validate the physical device or public network.

## Run a shift

- **Today** shows local-day donations and pickups alongside unresolved decisions, shortages and unassigned commitments. Refresh the desk after changes. Refresh individual partners for new inventory.
- **Record a donation** accepts storage, reported allergens and receiving restrictions. These notes stay on the donor desk. Confirm requirements independently before dispatch. Blank fields mean unknown. Repeating a template clears these notes for fresh review. Edit the next weekly review, pause it or choose a future time and resume. No review adds stock automatically.
- **Volunteer shifts and shared trips** stores one current shift per volunteer code. Saving that code again replaces its availability. Select a pickup time for suggested volunteers. Matches require a free 15-minute window, matching area and unit, and sufficient capacity. Manual assignments require staff verification. The desk suggests up to three pairs from the same supplier and zone with matching units and space for two consecutive windows. Check travel and handling before assigning each stop.
- **Count differences** highlights local lot edits and differences between reserved, collected and delivered quantities. Counts are local to the organization recording them. Resolve differences with the other organization. No automatic supplier adjustment or transfer of handling notes occurs.
- **Organization reminder preferences** filters the existing administrator reminders. Email intervals limit changed digests. UTC quiet hours may span midnight. Equal hours disable the quiet period. Email requires explicit node configuration and a running reminder session.
- **Pilot performance and feedback** uses the retained volunteer assignments as the denominator, including open assignments. A verified positive receipt counts as completed. Misses include open expired windows and overdue assignments released or replaced since tracking began. Acceptance time covers current and delivered records with timestamps. Unmet minimums reflect the current desk snapshot. Staff may record participant ratings by role and difficulty without names or free text. Download the aggregate evaluation as plain text.

## Optional automatic backups

Set `CIVICMESH_BACKUP_DIR` to a dedicated private directory outside the repository on the node host. While the server runs it checks on startup and hourly, creates one verified snapshot per UTC day and keeps the latest seven managed days under `NODE_ID/automatic`. It checks the current snapshot before removing older verified daily snapshots. Keep manual backups elsewhere. Review server errors and use [the recovery procedure](node-recovery.md) for restoration. Protect node keys separately. Automatic snapshots use SQLite's committed state and do not replace a coordinated offline recovery point.
