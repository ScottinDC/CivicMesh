# Food pilot on the organization desk

Use synthetic data only. Each organization runs one node. Its staff desk loads ten bundled profiles, with Food first. The same node handles storage, permissions, reservations and audit history. No plugin installation, MCP host or companion server is required. Use [scoped companion apps](companion-apps.md) for a client limited to one profile, or [MCP](app-developer-kit.md#5-connect-an-ai-host) for optional AI access.

For the [first-run wizard, linked spreadsheet, pickup portal, reminders and reconciliation](food-operations.md), start with `npm run setup:food` on a new installation.

## Register once from the command line

With Node 24 and dependencies installed, run this on a fresh local installation.

```sh
npm run federation -- register pantry "Practice Pantry" 8870 "Pantry Lead"
npm start -- pantry
```

Save the printed staff credential privately. Open the printed desk URL and unlock it. Registration creates a new local identity, database and first administrator. It refuses existing directories. For an existing node use its normal start command. If initialization created a node but administrator creation failed, check the files and use the existing staff bootstrap command. Never reinitialize it.

## Try a handoff

1. In **Applications**, choose **Food** and **Add inventory**. Enter 20 pantry boxes in Alameda with a four-hour window. Save privately. Change the total to 18 and refresh the desk. The desk reads the local journal. A stale edit fails if the revision has changed.
2. For a two-party trial, set up a second organization using a different ID and port. [Verify and pin each other's keys](federation.md#organization-owned-node-setup) and restart both nodes. On the supplier desk create a fresh Food lot explicitly shared with the requester. In Mobility add shared delivery capacity for the same area and overlapping hours, also shared with the requester. One supplier can offer both resources.
3. On the requester desk refresh the supplier under **Discover offers**. Return to Food and request boxes plus delivery parcels. Enter separate quantities. Confirm parcel suitability with the provider. **Find matches** shows up to twelve overlapping windows from trusted, unexpired snapshots. Choose **No second resource** for a single search.
4. Draft each item separately. Review **Your handoffs**, approve and coordinate each request, then review and hold each at the supplier. Confirm both before dispatch. If only one succeeds, reconcile or cancel it separately. A pair has no joint guarantee. Use the same request ID after an uncertain reply.
5. **Schedule & reminders** checks the loaded deadlines every 15 seconds and marks the next 30 minutes as due soon. Refresh the desk for remote decisions and refresh peers for signed stock. Locking clears the display. Optional administrator digests are described in the [operations guide](food-operations.md).

Only administrators can publish. The desk edits counts on unallocated local lots created with UUIDs. Make a shared lot private to stop new sharing. Cached copies can persist until expiry. Use the original import process for provider data. Partner snapshots expire after two minutes. Keep personal information out of the desk.

## Food operations

* **Stock** — Administrators can set a minimum per food type and service area. Set zero to remove it. The desk counts remaining local quantities, including private lots. It excludes upcoming, expired, withdrawn, quarantined, disconnected and stale records. Refresh after a change. The expiration badge uses the allocation window and record expiry. It does not establish food safety or shelf life.
* **Areas** — Select **Find matches** and choose a matching service area to switch results. The buttons count matching combinations, capped at 12 per area. Both resources must share an advertised area and an overlapping time window. These are service area codes. Travel times and street distances are unknown.
* **Pickups** — On the requesting desk, a coordinator or higher can assign a volunteer code such as `V-001` for 15 minutes inside a confirmed food window. Use a unique code per volunteer. The same desk rejects overlapping assignments for that code and respects claims in the standalone Food app. Release a desk assignment to change it. The reservation remains committed. Track names and contact information separately.
* **Messages** — A shortage or upcoming assigned pickup offers **Draft email** and **Draft SMS**. These open a compatible local client with a blank recipient. Check details and select the recipient in that client. Client support varies. The desk cannot verify message delivery. Do not send practice messages to real partners.

## Repeatable three-organization trial

Run `npm run pilot:food` with Node 24. The trial creates disposable pantry, farm and delivery nodes, exchanges signed snapshots, and checks separate approvals and fulfillment. It starts with 20 boxes against a minimum of 16. The first six-box commitment creates a shortage of two. The trial also checks a second zone, a volunteer conflict, assignment release, expiration and draft link encoding. It uses in-process transport and deletes the temporary stores on exit.

## Pilot acceptance

Run the [coordinator drill](coordinator-drill.md) to check recovery from a lost response. Then practice a Food and Mobility handoff with two staff members. Record requested, committed and received quantities separately, elapsed time, shortages and duplicate drafts. Check that both parties agree before closing. Next priorities are real operator feedback, provider reconciliation and opt-in delivery of reminders.

## From donation to impact report

### Set up the desk

After registration, unlock the organization desk as an administrator. Open **Organization setup**, enter service areas separated by commas and add operating hours. The first area fills in new forms. Hours are informational. Download the signed invitation for a local partner. It contains a public key and a loopback endpoint and expires after one day. Exchange it privately, [inspect the card](app-developer-kit.md#peer-introductions) and verify the fingerprint independently before pinning a peer. Downloading the card sends nothing and grants no access.

### Receive privately

Select **Food → Record a donation**. Give each arrival a unique reference. Record the quantity in boxes, kilograms or meals according to category. Record the storage requirement and the end of availability. A weekly template preselects the latest entry for the same category, area and storage type. Enter a fresh reference and expiry when the next delivery actually arrives.

For bulk entry, paste plain CSV with this exact header and up to 50 rows. Use UTC timestamps, whole quantities and unquoted fields without commas. Replace the example dates as needed.

```csv
reference,category,quantity,zone,expires,storage,weekly
F001,produce,12,Alameda,2027-01-15T17:00Z,chilled,yes
F002,pantry_boxes,20,Oakland,2027-01-18T20:00Z,ambient,no
```

The third category is `prepared_meals`. Frozen donations use `frozen`. Preview and check every row before receiving. One duplicate or invalid entry rejects the batch. Check the resulting private lots, confirm storage arrangements directly with the partner and share each selected lot with one trusted peer. References and storage notes stay local.

### Review shortage matches

Set a stock minimum, refresh the relevant partners and open **Stock minimums and shortages**. The desk recommends up to three matching offers per shortage in the exact service area. Offers with overlapping delivery capacity come first, followed by earlier closing times and larger contributions. The suggestion caps quantity at the gap. Check actual parcel requirements separately. Drafting food leaves transport unreserved. Use **Find partner resources** for a paired search and approve each request independently.

### Coordinate pickups and export results

The responsive pickup view is for authorized coordinators on the local desk. Do not give volunteers staff credentials. A coordinator records acceptance and confirms collection inside the scheduled 15 minutes. The Maps link opens the service area only and leaves the desk. Verify the street address privately. Record actual quantity, volunteer minutes and units applied to a shortage. Mark diversion only if the full reported amount would otherwise have been discarded.

Check reported amounts with the recipient before fulfilling the handoff. Reconcile discrepancies through the existing receipt process. **Food impact** includes only delivered volunteer assignments on fulfilled outgoing requests from this node. CSV totals use the reported quantities, with units kept separate. They exclude unassigned handoffs and do not automatically incorporate later receipt corrections. Shortage relief and avoided waste are staff estimates.
