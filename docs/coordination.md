# RFC 004 · Related handoffs

**Synthetic prototype on the portable apps branch.** The requester desk links two outgoing requests from the same node. Each supplier retains its own reservation, stock and approval process. A link records a staff decision to review two requests together. It cannot commit, fulfill, release or transfer anything.

## Using the desk

1. Unlock the organization desk as a coordinator, approver or administrator. Prepare requests through the usual app or staff workflow. Use synthetic data throughout.
2. Open **Related handoffs → Link two requests**. Choose the exact outgoing IDs. Check suppliers, areas, quantities, units and windows in the review dialog.
3. Choose **Both needed** for a plan that depends on both resources. Select **Require a shared time window** only if both must be available together. The desk checks remaining overlap. Staff check area, travel, compatibility and handling. Delivery parcels never count as a reserved transport trip.
4. Alternatively, choose **Follow up after a decline or failure**. Select the earlier request first. The subsequent draft must follow an owner rejection, cancellation, expiry, or a signed decline or missed outcome. A timeout alone does not qualify. A decline can leave the original allocation committed.
5. Confirm the link. **Open handoff** goes to the existing review and approval controls. Use **Check owner status** on the original ID to reconcile uncertainty. Refresh the desk after deadlines or remote decisions. There is no automatic peer polling.
6. **Close review** when staff have finished reviewing the evidence. **Void mistaken link** records a linking error. To change a member, select the existing link under **Existing link** and review both sets of IDs. Replacing a link supersedes the earlier one in the same transaction. Active links are exclusive per reservation. The desk shows the latest 50 inactive links plus older links with unfinished tasks. The local journal retains earlier records.

## Phase 4 shared follow-ups

Coordinators, approvers and administrators share one task queue on the requester desk. It covers all ten plugins. A task belongs to a linked pair and can focus on one member. The assigned owner is the staff member responsible for follow-up. Each supplier still controls its own capacity.

1. Open **Related handoffs & follow-ups**. Link two outgoing requests or choose an active link. Compare the owner evidence, deadlines and any local resource blockers, plans and counts. Local counts remain separate from signed observations.
2. Expand **Add follow-up**. Select a task, choose both requests or one exact ID, select an active staff owner and set a future deadline in local time. Use the predefined tasks to keep personal details outside the desk.
3. Select **Review task**. Check the staff name, ID, partners and deadline. The dialog warns when a known request or hold deadline falls at or before the proposed task deadline. Confirm with **Create follow-up**. A task never extends a reservation or contacts a partner.
4. **Shared follow-ups** lists open and waiting tasks in deadline order. Use **Only my follow-ups** to filter and **Open task** to inspect the original link. **Schedule & reminders** also shows deadlines. The open desk updates time warnings locally. Refresh to see other staff changes, including an owner who has lost access. There are no email, SMS or background reminders.
5. **Change owner or deadline** reassigns or reschedules work. An overdue task may keep its deadline during reassignment. **Mark waiting** keeps the deadline running. **Resume**, **Mark done** and **Cancel task** affect only the task. Use **Reopen task** on an active link to reverse completion or cancellation. Any staff member with coordination access can manage these tasks. Task history records each change.
6. Closing, voiding or replacing a link leaves open work under **Ended links with outstanding tasks**. Finish or cancel it on that original link. If needed, create a new task on the replacement with the intended members. The desk never silently transfers work between pairs.

For example, when a Food pickup is committed and a Mobility reply is missing, assign **Reconcile owner status** to the Mobility request. The assignee checks that exact ID and reviews the signed result before marking the task done. If the windows still need review, assign **Confirm timing and compatibility** to both. Neither task constitutes a delivery confirmation.

The staff commands are `task-create`, `task-assign` and `task-state`. A create carries a UUID retry key, link ID, optional member ID, kind, owner ID and deadline in epoch milliseconds. Reusing the key with identical terms returns the same task. Each kind can have one outstanding task per target on the link. Edits require the current revision. Refresh after an interrupted or conflicting edit. The local journal stores task history and the signed audit chain records a digest of each revision. The staff-only `thread-list` returns tasks alongside their links. Plugin grants, individual plugin exports, viewers, peer messages and MCP receive no cross-plugin task records.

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
- The link commands are `thread-link`, `thread-list` and `thread-end`. The first accepts a local UUID retry key, kind, two IDs, optional shared-window requirement and optional replacement ID. A retry with changed terms fails. The last accepts a thread ID and either `closed` or `voided`. Each change records the staff actor. The projector reads local evidence without network calls or writes.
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
