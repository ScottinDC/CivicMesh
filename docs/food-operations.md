# Run the CivicMesh Food pilot

Use Node 24 and synthetic data on a local computer. These features ship on the `codex/portable-apps` branch. Each organization keeps its own database.

See the [connected Food guide](connected-food.md) for optional HTTPS, partner invitations, the Alameda map, live provider review and readiness simulation.

## First run

From the project root, run `npm run setup:food`. This installs locked dependencies and prints a private setup URL. Open it on this computer within ten minutes. Choose a new organization ID, name, administrator and unused port. For an existing node skip setup and run `npm start -- ORG_ID`.

If a partner provided a [signed invitation](app-developer-kit.md#peer-introductions), paste the JSON and enter the SHA-256 key fingerprint obtained independently from the partner. This adds the partner to the new node. The partner must also verify and pin your key. The setup server closes after registration. Save the displayed credential privately, close the page and run the printed start command. Unlock the desk and fill out **Organization setup**. Keep invitations, credentials and local data out of source control.

## Link a spreadsheet export

As an administrator, save a full UTF-8 snapshot named `food.csv` beside this node's `node.json`. Use plain comma-separated fields without quotes or embedded commas. A blank final field keeps the row private. Otherwise it names one pinned peer. Use stable references, UTC timestamps and future ends. Adjust these examples before testing.

```csv
reference,category,quantity,zone,from,until,peer
box-01,pantry_boxes,20,Alameda,2026-12-13T12:00:00Z,2027-01-15T17:00:00Z,
veg-02,produce,8,Alameda,2026-12-13T12:00:00Z,2027-01-15T17:00:00Z,pantry
```

Use up to 100 rows and 64 KiB. The modification time is the source revision. An unlocked administrator desk checks once a minute. Open **Food pilot · spreadsheet and reminders** or choose **Check sheet now**. Review all quantities, windows, recipients and withdrawals before applying. Saving a changed file requires a new review. Omitted records are withdrawn and allocated conflicts are quarantined. A header-only file withdraws every row from this source. Keep this feed separate from one-time donation intake to avoid double counting. The node never writes back to a spreadsheet.

## Self-service pickup

On the requesting desk assign a volunteer code and time to a confirmed food pickup. Choose **Create private pickup link**. By default the link works only on the node computer. A configured HTTPS listener supports remote pickup devices. Give access only to the assigned volunteer. The link exposes one assignment and lets its holder accept it, confirm collection during the slot and report actual quantity and minutes. It grants no staff access. Reissuing replaces the link. Releasing the assignment, revoking the issuer, restarting the node or reporting delivery ends access. Links expire at the earlier of 24 hours and the reservation window end. Keep the original link for reopening because the page removes it from the address bar.

## Reminders

**Start reminders** opts the current administrator desk into one-minute checks until stopped or locked. The panel lists shortages, expiring lots, available surplus, unclaimed pickups and late or unverified handoffs. Refresh peers for current signed offers. Partner data expires after two minutes.

Email is off by default. Only for an approved test mailbox, configure the node process with `CIVICMESH_FOOD_REMINDER_EMAIL` and a functioning local `/usr/sbin/sendmail` before starting reminders. The node submits changed digests to that single address. Unchanged digests are suppressed in memory until conditions clear or the node restarts. Mail submission does not confirm delivery. No SMS gateway is required.

## Verify and reconcile

Use **Reconcile reported deliveries** to compare expected and reported counts. Enter the confirmed quantities, shortage contribution, diversion status and reason. The node records the prior count and audits the correction. Concurrent edits require a refresh. Only fulfilled handoffs contribute to the impact CSV. A zero correction removes the delivery from the count while retaining reported volunteer time. Corrections leave supplier inventory and signed receipts intact. Reconcile those with the supplier separately. For cancellations, release an uncollected assignment and follow the reservation controls in **Your handoffs**. After a lost reply check the same reservation ID before taking further action.

Run `npm run pilot:food` for disposable checks. Run `npm run verify` for the wider suite, including cancellation and recovery. Before piloting with people, practice the [two-staff interruption drill](coordinator-drill.md) and [staged restore](node-recovery.md) with synthetic records.

## Practice and daily operations

[Try the public Food demo](https://scottindc.github.io/CivicMesh/). Three synthetic routes run entirely in your browser. A shared practice link starts a separate volunteer exercise. It cannot open a private pickup or update another person's route.

On the private desk, single donation forms save in tab session storage under the organization and staff ID. Reopen the same tab and unlock the same account within eight hours to restore or discard a draft. Storage may be unavailable. Closing the tab can erase it. Use synthetic references only. The desk never replays a write after reconnecting. Refresh and check the original reference before retrying.

1. Download the intake CSV header to start a batch of up to 50 donations.
2. Preview checks references against the batch and existing records. The node rechecks every row before committing.
3. Weekly templates group matching category, area and storage. Skip a review to move to the following week. Reminders never create stock. Confirm a new reference and expiry for each arrival.
4. Review lots expiring within 24 hours in expiry order. Shortage suggestions prioritize urgent lots before checking transport overlap.
5. Missed windows rise to the top on refresh. Check with the volunteer before replacing the assignment. A conflict leaves the original assignment intact.
6. Download a calendar event for an upcoming pickup. The file omits links and names. Delete outdated calendar entries manually after rescheduling.
7. Volunteers can decline before collection. The food commitment remains available for reassignment.
8. Revoke a private link to end access while retaining the assignment.
9. Review earlier counts and reasons alongside delivery corrections.
10. Choose a UTC delivery month to compare verified deliveries with the preceding month. Only months with records appear. Older undated reports stay separate. Enter an optional USD per kilogram estimate for that report, then print or export CSV. Meals and boxes stay in their original units.

Every new backup is rechecked against its saved manifest. Run `npm run recovery -- verify CONFIG BACKUP_DIR` to check identity, checksum and age without restoring. Exit codes are 0 for a recent backup, 2 for one at least 24 hours old and 1 for an error. This does not schedule backups or replace a restore drill.
