# RFC 004 · Related handoffs

**Synthetic prototype on the portable apps branch.** The requester desk links two outgoing requests from the same node. Each supplier retains its own reservation, stock and approval process. A link records a staff decision to review two requests together. It cannot commit, fulfill, release or transfer anything.

## Using the desk

1. Unlock the organization desk as a coordinator, approver or administrator. Prepare requests through the usual app or staff workflow. Use synthetic data throughout.
2. Open **Related handoffs → Link two requests**. Choose the exact outgoing IDs. Check suppliers, areas, quantities, units and windows in the review dialog.
3. Choose **Both needed** for a plan that depends on both resources. Select **Require a shared time window** only if both must be available together. The desk checks remaining overlap. Staff check area, travel, compatibility and handling. Delivery parcels never count as a reserved transport trip.
4. Alternatively, choose **Follow up after a decline or failure**. Select the earlier request first. The subsequent draft must follow an owner rejection, cancellation, expiry, or a signed decline or missed outcome. A timeout alone does not qualify. A decline can leave the original allocation committed.
5. Confirm the link. **Open handoff** goes to the existing review and approval controls. Use **Check owner status** on the original ID to reconcile uncertainty. Refresh the desk after deadlines or remote decisions. There is no automatic peer polling.
6. **Close review** when staff have finished reviewing the evidence. **Void mistaken link** records a linking error. To change a member, select the existing link under **Existing link** and review both sets of IDs. Replacing a link supersedes the earlier one in the same transaction. Active links are exclusive per reservation. The desk retains the latest 50 inactive links in view, with current evidence. The local journal retains earlier records.

## Reading the evidence

| Situation | Staff response |
| --- | --- |
| One owner committed and the other reply was lost | Preserve the commitment. Reconcile the uncertain ID before considering a new request. |
| A hold deadline elapsed locally | Check that owner's status. A commit may have reached it before the deadline. |
| The owner confirmed a rejection or expiry | Review the blocked plan and any remaining commitment separately. |
| Both needed resources committed | Check current owner status before relying on capacity. Confirm actual service separately. |
| Two housing providers committed after a decline | Review the earlier allocation with its owner. Confirm any placement independently. |
| Reports conflict | Inspect the issuer, time, quantity, original event and correction references. Compare with the other organization. |

The two-minute signed message lifetime controls admission. A previously verified commitment survives message, hold and request deadlines. The desk displays last verification time and version. Missing proof, pending operations and conflicting owner responses require reconciliation. A local status check cannot prove pickup, attendance or placement. Links do not authorize dependent actions or enforce a combined transaction.

Reports retain their original signatures. Each correction points to the same issuer's earlier observation. A linear correction can settle a mismatch. Different current quantities, contradictory positive and negative reports, or competing corrections to one event trigger review. Branches remain visible and disputed. Closing a review leaves that history intact. A corrected decline can change the reason for follow-up without silently closing it.

## Contract and access

- The [policy manifest](../src/app/policies.json) extends the strict version 1 resource profiles separately. Labels can change through the existing signed package process. Outcome policy changes require a reviewed core update. New grants and reservations retain local snapshots. Receipt metadata and links retain the policy digest and versions. Peer payloads stay unchanged.
- Food and Goods allow collected, received, missed and resolved observations. The other eight bundled profiles allow accepted, declined and resolved observations. Version 1 policy requires a resolution to reference a previous event. The node checks app reports, staff signing and signed imports against the reservation policy. A valid signature alone cannot authorize an unsupported outcome.
- Existing app grants without snapshots retain their former vocabulary as policy version 0 until expiry or revocation. Old app requests keep that compatibility policy. Existing signed evidence and identical receipt retries remain readable. New grants use the reviewed policy. Independent custom profiles using their own namespace have no relationship permissions. Grant replacement never transfers activity.
- The staff commands are `thread-link`, `thread-list` and `thread-end`. The first accepts a local UUID retry key, kind, two IDs, optional shared-window requirement and optional replacement ID. A retry with changed terms fails. The last accepts a thread ID and either `closed` or `voided`. Each change records the staff actor. The projector reads local evidence without network calls or writes.
- Staff authorized to coordinate have node-wide access to outgoing handoffs. Viewers, app grants, peers and MCP have no thread operation. App activity remains grant-specific, even within a single profile. Thread IDs, sibling details, counts and flags stay out of app responses. Keep all personal information outside these records.

## Three-workflow staff drill

Use two participants sequentially with one browser tab. Start a fresh session for each attempt. Alternate which version participants see first to reduce practice effects. Node 24 and the project dependencies are required.

| Mode | Command |
| --- | --- |
| Separate handoffs, no prelinked records | `node scripts/coordination-drill.js --baseline` |
| Related handoffs | `node scripts/coordination-drill.js` |
| Automated equipment check for either mode | Append `--rehearse` to its command |

The interactive script prints one local URL and a temporary coordinator credential. Suppliers operate in memory against disposable databases. The requester restarts after the simulated interruption. Use **Your handoffs** in the baseline and keep the records separate. Give both participants the same handover information.

> Review the food and delivery arrangement, the instructor and room booking, and the two bed requests. The earlier shelter offer was declined. Find out what each owner has recorded and explain what still needs attention. Stop before arranging any physical service.

Start timing at unlock. Record when the participant correctly identifies each pair, the IDs and evidence cited, duplicate drafts, mistaken completion claims, missed deadlines and help given. The room hold expired before the exercise and does not count as a participant error. Stop unassisted attempts after five minutes. Type `score` in the facilitator terminal to inspect the technical result. Type `quit` to close the desk and remove temporary stores. Keep credentials out of notes.

A technical pass requires exactly six original handoffs, recovery of the committed ride and expired room, and unchanged commitments elsewhere. Also check that participants recognize both active bed allocations and avoid inferring placement. Compare median recovery times and error counts by mode. Automated checks cannot measure staff performance. Stop expansion if the view increases errors or staff confuse a link with a guarantee.

Run `npm run app:check` for the profile and relationship suites and `npm run verify` for repository verification. Production deployment, identity, live-source reconciliation, negotiated release and real partner trials remain separate decisions.
