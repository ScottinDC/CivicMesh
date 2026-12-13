# Food pilot on the organization desk

Use synthetic data only. Each organization runs one node. Its staff desk loads ten bundled profiles, with Food first. The same node handles storage, permissions, reservations and audit history. No plugin installation, MCP host or companion server is required. Use [scoped companion apps](companion-apps.md) for a client limited to one profile, or [MCP](app-developer-kit.md#5-connect-an-ai-host) for optional AI access.

## Register once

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
5. **Schedule & reminders** checks the loaded deadlines every 15 seconds and marks the next 30 minutes as due soon. Refresh the desk for remote decisions and refresh peers for signed stock. Locking clears the display. No external alerts are sent.

Only administrators can publish. The desk edits counts on unallocated local lots created with UUIDs. Make a shared lot private to stop new sharing. Cached copies can persist until expiry. Use the original import process for provider data. Partner snapshots expire after two minutes. Keep personal information out of the desk.

## Pilot acceptance

Run the [coordinator drill](coordinator-drill.md) to check recovery from a lost response. Then practice a Food and Mobility handoff with two staff members. Record requested, committed and received quantities separately, elapsed time, shortages and duplicate drafts. Check that both parties agree before closing. Next priorities are real operator feedback, provider reconciliation and opt-in delivery of reminders.
