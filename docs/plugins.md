# Managing the ten CivicMesh plugins

This guide covers the synthetic organization desk. Food, Housing, Mobility, Health, Goods, Skills, Spaces, Resilience, Gather and Exchange use the same companion interface and access controls.

## First assignment

1. Unlock a running organization desk as an administrator. Under **Staff accounts**, create or choose an active account. An assignment belongs to one staff account on this node.
2. Open **Plugins** and expand **Manage** for the desired plugin. **Trusted partners** opens the desk's partner directory. Confirm identity and fingerprints independently before accepting a partner.
3. Under **Assign access**, select the account and a starting set of permissions. A node with no partners starts with **Offer preview**. This lets you try private allocations immediately.
4. Check the individual permissions, permitted partners and duration of 1–30 days. Choose **Review access** and confirm the exact selection. To use the plugin yourself, assign it to your own account.
5. The assignee unlocks or refreshes the desk, chooses **Plugins** and selects **Open** for that plugin. **Return to desk** refreshes the organization view. No additional server, environment variable or JSON grant file is needed for staff assignments.

| Starting choice | Included actions |
| --- | --- |
| Read only | Search cached offers and view activity belonging to the grant |
| Coordinate requests | Refresh and search permitted partners, draft, check owner status, coordinate approved requests, read activity, manage resource checks and report outcomes |
| Offer preview | Prepare a file for staff review. Publication requires separate staff action |

You can customize a preset. Include **Read own activity** for an interactive recovery workflow. Food offers a separate pickup claim permission. Viewers can only receive search, activity and preview permissions. The plugin cannot approve its own terms. The organization desk still applies its node-wide staff roles. A plugin assignment does not narrow the user's existing desk access.

## Phase 3 resource checks

The search and offer forms show a prompt for the selected resource. For a full practice run, open any [practice app](companion-apps.md#practice-locally). On a connected desk, use **Coordinate requests** or include both **Read own activity** and **Manage local resource checks** in the assignment. Existing grants retain their permissions. Review pending work before replacing an older grant. A replacement cannot edit the previous grant’s records.

1. Draft a request and open **Resource checks** under the request in the activity tab. Choose an arrangement and save it. In Mobility, for example, an accessible ride offers ramp, lift and level boarding options. Resolve any uncertainty using **Check owner status**.
2. Complete the usual approvals. In practice mode use **Simulate approvals**. After the owner commits, confirm the resource-specific check with the partner separately. Save the agreed time within the reservation window. A Skills session for one person must allow the full hours requested. A team can work concurrently.
3. Once the window starts, refresh records and enter the aggregate count in whole units. Use zero if appropriate. For fewer units than requested, choose the reason. A local count never signs a report, releases inventory or proves fulfillment. Record any applicable signed observation separately.

| Plugin | Arrangements and checks | Local follow-up |
| --- | --- | --- |
| Food | Box packing, produce weighing or prepared meal handoff | Boxes, whole kilograms or portions handed over or weighed |
| Housing | Emergency intake or transitional unit referral | Beds or units reviewed. Verify placement privately. |
| Mobility | Ride plan, boarding access or parcel routing | Seats used or parcels delivered |
| Health | Walk-in intake, scheduling or referral review | Slots reviewed or reviews returned. Keep clinical information outside CivicMesh. |
| Goods | Furniture loading, clothing sorting, equipment inspection or kit preparation | Items, bundles or kits transferred |
| Skills | Individual or team coverage for mentoring, professional services or shifts | Hours delivered or worked |
| Spaces | Room setup, kitchen use, classroom setup or temporary facility access | Facility slots used |
| Resilience | Kit distribution, cooling center entry or charging compatibility | Kits distributed, seats or ports used |
| Gather | Dinner seating, event entry or shared meal service | Seats used or portions served |
| Exchange | Limited offer cutoff, group purchase threshold or surplus condition | Lots exchanged or shares distributed. Payments stay outside CivicMesh. |

**Flag blocker** pauses the local checklist. The reservation deadline continues to run. **Clear blocker** resumes the same step. **Reopen** backs up one step at a time for corrections. Changes stay in the administrator’s activity export. If another session changes the record, refresh before continuing. All arrangements, issues and reasons use predefined choices. Keep personal details and private logistics outside the plugin.

## Phase 4 shared follow-ups

On the organization desk, open **Related handoffs & follow-ups** as a coordinator, approver or administrator. Link two outgoing requests and select **Add follow-up**. Assign a staff owner and deadline to the pair or a single member. Blockers and shortfalls from Phase 3 appear beside the corresponding handoff. Use **Only my follow-ups** to see your outstanding work across all ten plugins. See the [staff guide](coordination.md#phase-4-shared-follow-ups) for reassignment, review and closure.

## Phase 5 operational reports

On the organization desk, coordinators, approvers and administrators can open **Reports**, choose one plugin or all ten, select incoming, outgoing or both directions, then choose **Run report**. This reads the full local journal, including records beyond the desk’s recent history. It makes no partner calls and changes no reservations.

Inside a plugin, **Reports** is available with **Read own activity**. It covers only that assignment’s outgoing requests and locally signed observations. **Manage local resource checks** adds local counts and blockers. Staff follow-ups and other assignments stay outside this report. The independent practice apps use the same controls.

**From** and **Through** include both calendar dates in the browser’s local time. Leave them blank for all dates. Handoffs are selected by service window start. Tasks are selected separately by current due date, so a period may have tasks without requests. Reports show current status for those records. Corrections, rescheduling and new owner replies can change the result when you run it again.

| Measure | How to read it |
| --- | --- |
| Handoffs | Each request has one current status. Committed and fulfilled are separate. Uncertain includes missing owner evidence or an interrupted operation. Past deadline can overlap an outgoing draft, proposal or hold. |
| Signed outcomes | Current observations count once per request per outcome. Collection and receipt can both apply. Corrections supersede the earlier observation. A disputed request stays in the disputed column even after staff confirm a genuine difference. It contributes no agreed outcome or signed quantity until the conflict clears. |
| Signed shortfalls | Count requests where the undisputed collected, received or accepted quantity is below the requested amount. Missed and declined outcomes have their own columns. Acceptance alone cannot establish placement, attendance or service delivery. |
| Local shortfalls | Compare a recorded resource count with its request. A recorded zero counts. A missing count is excluded. A blocker identifies a paused checklist. |
| Quantities | Each row keeps the resource, direction and unit together. Signed and local gaps are calculated for requests with the corresponding count. A dash means no applicable measurement. Never add signed and local gaps together. |
| Staff follow-ups | Outgoing work includes tasks on ended links. Overdue covers open or waiting tasks at their deadline. Done on time counts currently completed tasks finished by their deadline. A task for one member belongs to that member’s plugin. A shared task counts once for each involved plugin and once overall. |

**Download CSV** and **Download JSON** save the displayed snapshot. CSV separates total, plugin and resource rows. Filter by row type before summing, and keep different units separate. Timestamps in CSV use UTC. JSON uses epoch milliseconds. Both use an inclusive start and exclusive end for the selected dates. Missing quantities are blank in CSV and omitted in JSON. Exports omit staff names, partner identifiers, request IDs and credentials. Keep aggregate reports private, especially for small groups. The administrator's detailed activity and audit download remains separate.

## Daily administration

- **Pending requests** counts outgoing and incoming drafts still in time, proposals, holds and uncertain or interrupted operations. Inspect their IDs under **Manage**. Use **Your handoffs** and **Incoming approvals** for staff decisions.
- **Partners current** counts permitted partners with fresh trusted snapshots and no recorded failure on the latest refresh. It does not guarantee availability. Refresh an individual partner to check again.
- **Pause access** suspends this profile's staff assignments and standalone clients. Re-enabling restores unexpired, permitted access. Neither setting changes supplier reservations or prevents node staff from completing recovery.
- **Renew assignment** resets expiry from today and preserves its activity, permissions, partners and policy. To change the recipient, permissions or partner list, review open handoffs first, revoke access and issue a new grant. A fresh grant starts with empty activity. The staff desk retains outstanding requests and signed records.
- **Standalone client** issues a one-time credential for a separate [companion process](companion-apps.md#connect-to-a-local-test-node). Store it privately before refreshing or locking the desk. **Renew and rotate secret** invalidates the previous credential immediately. Restart the client with the replacement. If the one-time display was lost, rotate again. Staff assignments require no separate app token.
- **Profile updates** uses the existing [signed release and rollback procedure](stewardship.md). Installing a label update preserves the resource contract and existing grant snapshots.
- **Download activity and audit** saves the selected profile's reservations, signed receipts, review decisions, resource check history and matching audit entries as JSON. Keep the file private. It is a filtered extract. Use the node backup and ledger checks for recovery and chain verification.

## Lost replies and deadlines

**Refresh records** reads the local journal. **Check owner status** asks for a signed answer using the same reservation ID. It cannot reserve, commit or cancel capacity. A successful check may reveal that an uncertain operation already committed. Check the owner before making a replacement. If the initial request never reached its owner, retry that original request while its deadline is live. Escalate outstanding uncertainty to staff.

An elapsed draft cannot be sent. An elapsed hold needs an owner check because a prior commit may have succeeded. A commitment survives expiry of the original request and message. The app shows the last verified state, when available, beside the current local state.

For each grant the node reuses identical active requests with the same partner, offer, quantity and exact window. It blocks overlapping requests for the same offer during uncertainty. Other grants remain isolated, so staff should still check organization-wide activity before issuing a replacement through another grant.

## Corrections and real discrepancies

If staff collected two items and received one, preserve both signed observations. Include the shortage reason. The activity entry shows each report and any corrections even when the amounts disagree.

- **Entry error** — Expand the current observation and select the corrected outcome, quantity and reason. **Sign correction** appends a new event referencing the original. Refresh before correcting a stale report. A correction cannot rewrite someone else's signed observation.
- **Real difference** — An approver or administrator opens **Receipt review**, compares issuer, time, event IDs and quantities, and chooses **Await partner review** or **Confirm reported difference**. Use **Verify correction** after a correction removes the conflict.
- **New evidence** — A changed receipt set reopens the review. The desk rejects decisions submitted against an older set. A local review never adjusts inventory or creates a new commitment. Historical discrepancies remain visible even after staff acknowledge them.

Use synthetic data only. Automated coverage is available through `npm run app:check` and `npm run verify`. The [staff drill](coordination.md#three-workflow-staff-drill) still requires human participants.
