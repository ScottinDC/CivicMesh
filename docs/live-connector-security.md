# Live-connector security contract

**Status: full live-provider operation remains a future gate.** The [provider-neutral file-export path](file-export.md) now supports administrator-reviewed local import of explicitly allocated offers, while Airtable previews remain read-only and unshared. Individual node-local staff controls are implemented. Reservation outcomes still use mock Slack/Airtable connections; no live provider writeback or automatic source synchronization is implemented. Defined November 12, 2026 following accepted [ADR 001](architecture-decision-001.md). The opt-in Airtable preview may read a dedicated test base. This document does not authorize remote exposure, production credentials or real-person records. Blockchain and broader peer discovery remain deferred.

Each organization's node remains its own MCP entry point and reservation authority for its network allocation. Existing tools retain operational records. Connectors cannot grant approvals or bypass the node's reservation rules.

## Provider credentials and permission scopes

Use one organization-bound connection identity per provider and environment. Separate inventory-read credentials from outcome-write credentials where supported. Do not reuse the node operator token or signing key as a provider credential.

The file-export path has no provider credential. For a future credentialed provider connector, store secrets in an operating-system credential store under a dedicated node service account. For managed hosting, use a managed secret store with workload identity. Select and test the store for the actual deployment before implementation; there is no automatic plaintext fallback. The node database stores only an opaque secret reference plus non-secret provider tenant/account ID, connection owner, granted capabilities, selected resource IDs, expiry and lifecycle status. Never put access/refresh tokens in source rows, node.json, ordinary SQLite records, browser storage, MCP responses, logs, crash reports or exports. Secret-store backups and recovery must be separately access-controlled; application backups must not contain usable provider credentials.

Only the connector runtime reads provider secrets. Browser authorization flows, if needed, terminate server-side and bind the initiating staff identity, organization, intended provider and approved resources to the callback. Require state validation, exact redirect allowlisting and PKCE where supported. Reject mismatched tenants or expanded permissions. Do not log authorization codes. Use provider-supported rotation and revocation, and audit changes without recording secret values. Before enabling a connection, test expiry, refresh failure, rotation, and revoked-token behavior with a dedicated test account.

| Connection purpose | Permitted capability | Excluded by default |
| --- | --- | --- |
| Inventory source | Read selected records/fields in explicitly chosen organization-owned resources | Workspace-wide discovery, unrelated tables/files, user directory, writes and deletions |
| Outcome reporting | Create/update designated coordination outcome records using stable reservation/event IDs | Rewriting source stock, bulk deletion, modifying permissions or unrelated records |
| Notifications | Send a bounded structured notification to approved destinations | Reading message history, direct messages, searching conversations or accepting chat text as approval |

These are capability requirements, not claims about available Airtable, Sheets or Slack scope names. Before choosing an adapter, verify current official provider documentation and record exact scope strings, tenant/resource restrictions, grant/refresh/revoke mechanisms and any unavoidable broader access. Prefer a dedicated base, spreadsheet or channel where the provider cannot enforce fine-grained access. The organization administrator must review residual access before enabling the connector. Never silently escalate scopes to make an operation work.

## Approved data fields

Default deny: select fields explicitly before persistence or model exposure. The file-export schema rejects unknown fields; provider previews discard fields outside their approved projection. Invalid required fields reject the record and surface a bounded diagnostic. Do not copy entire provider payloads into audit logs. Treat imported content as data, never executable instructions or approval authority.

| Data class | Allowed projection | Audience |
| --- | --- | --- |
| Offer | Node-owned offer ID, category, unit, zone, approved network quantity, availability start/end, visibility, revision, observation/expiry timestamps | Local node; network projection only when explicitly shared |
| Source mapping | Provider identity, approved resource and stable record ID, source version/fingerprint, synchronization checkpoint | Local connector only; peer offer IDs should not expose private provider URLs or resource identifiers |
| Reservation | Reservation ID, participant node IDs, offer ID/revision, quantity/unit/category/zone, exact time window, deadlines, state/version, approval evidence and signed responses | Owning node and authorized participants; scoped staff/MCP views |
| Outcome writeback | Reservation ID, event ID, event type/state, quantity/unit, occurrence time and reconciliation status | Approved outcome resource; destination receives only its required fields |
| Notification | Approved organization display names, reservation reference, quantity/unit, status and time | Explicitly approved coordination destination; no credentials or personal recipient details |

Free text, names of recipients, email/phone, household addresses, dietary/health data, case notes, benefits information, attachments, formulas and arbitrary URLs are excluded from the first connector. Data needed for later applications requires a separate reviewed schema and access policy. Validate category/unit consistency, bounded integer quantities, time windows, record size and identifiers server-side. When writing spreadsheet cells, use literal values and prevent formula interpretation of external text; test this against the selected provider's actual write API.

Do not copy source identifiers or diagnostic error bodies into public availability. Keep structured audit metadata for attribution and reconciliation, with an explicit organization-approved retention period and deletion procedure before a real-data pilot. Retain unresolved reservation evidence as needed for reconciliation; define deletion/archival rules instead of silently pruning active commitments.

## Revocation and disconnection

Distinguish temporary unavailability, insufficient permission, expired credentials and confirmed revocation. Track inventory-read and notification/writeback health separately even when one provider serves both purposes.

- A connection administrator can pause or revoke the connection. On revocation, immediately block new connector operations and token refresh, invalidate queued authorization attempts, cancel work where possible, and remove the usable local credential reference. Attempt provider-side revocation when supported; display any failure and the required provider-console action.
- Stamp jobs with a connection generation. Workers check the current generation and authorization immediately before an external operation and before accepting results. Late reads from a revoked generation cannot publish inventory or reactivate a connection.
- An external write already in flight may have completed. Record its outcome as uncertain and reconcile by stable event ID after authorized reconnection. Do not promise that revocation undoes an already accepted provider operation or erases previously shared peer data.
- Source revocation or unverifiable source capacity pauses new proposals, holds and commits for that allocation. Existing commitments and receipt/status reconciliation remain intact; do not release committed inventory or erase signed evidence. Resolve the treatment of existing uncommitted holds explicitly when implementing the adapter, defaulting to no new commitment until capacity is verified.
- Notification/writeback failure alone does not cancel a reservation. Queue bounded retries with backoff and visible failure state. Revoked destinations must not receive queued outcomes until an administrator explicitly reconnects and authorizes the destination.
- Reconnection verifies provider tenant, scopes, resource mapping and source state, obtains a fresh snapshot, and reconciles outstanding events before resuming new reservations. A token refresh alone must not undo an operator revocation.

Withdrawal is separate from credential revocation: publish a fresh signed availability projection excluding affected offers when possible. Peers may retain old projections until expiry; the owner must refuse new activity even while such caches exist. Data deletion is a separate governed action.

## Inventory reconciliation

Use an explicitly approved allocation to CivicMesh, not a second manually maintained copy of all stock. Staff manage operational inventory in their existing tool; the node journals allocations and reservations.

For example, allocating 20 of 100 meals to CivicMesh leaves 80 for other channels. The node atomically counts held, committed and fulfilled quantities against the allocated 20. Fulfillment never replenishes that allocation. Other channels must respect the allocation; CivicMesh cannot guarantee physical stock if those channels ignore it.

Persist source identity/version, allocation identity/revision, last successful observation, freshness deadline and reconciliation status. Define the freshness interval for the selected use case before enabling the adapter. An unchanged poll may renew observation freshness but must not reset consumed quantities or create new stock.

| Event | Required response |
| --- | --- |
| Initial import or allocation increase | Show a preview; authorized coordinator approves the exact shared allocation and terms |
| Duplicate, delayed or out-of-order change | Deduplicate by source/event identity; reject older versions; re-read authoritative source if ordering cannot be established |
| Deletion, reduced stock, changed units/window or ambiguous identity | Quarantine affected allocation from new activity; display a reconciliation exception; preserve committed terms |
| Reduction below outstanding consumption | Refuse automatic application; operator reconciles physical shortage and commitments; no silent cancellation or negative available stock |
| Lost external write reply | Keep pending/uncertain event under the same stable ID; look up/reconcile before retrying |
| Source outage or lost read permission | Stop new source-dependent holds/commits after policy requires fresh verification; retain status and receipt operations for existing commitments |
| Node restart | Recover persisted intents/checkpoints/outbox before accepting new work; never regenerate IDs as retry recovery |
| Database rollback/restore | Suspend affected allocations until commitments and monotonic versions are reconciled with participants; reseeding is not recovery |

Commit inventory changes and outbox events in one local transaction. External providers do not share that transaction: use at-least-once attempts plus idempotent effects or explicit duplicate reconciliation. If the provider lacks reliable deduplication or lookup, stop ambiguous writes for operator resolution rather than claiming exactly-once delivery. A writeback must be identifiable as a coordination outcome and must not re-enter ingestion as newly available stock.

Existing mock behavior is not proof of this contract. The federation now rechecks its stored offer and mock connection immediately before committing a hold, rejecting it if the source is unavailable or terms have changed. It does not yet verify a live provider's source revision, freshness, revocation or external allocation at commit. Add those gates and their state-transition tests before connecting operational inventory.

## Staff access and AI authority

Independent nodes now use individual expiring staff credentials with server-enforced roles; shared configuration tokens are rejected. The legacy shared-store role-switching demo remains synthetic-only. The role/session requirements below describe the production target, not a claim that every control is implemented; current pilot permissions are documented in [staff access](staff-access.md). A real-data pilot requires organization-scoped, individually authenticated staff, server-side authorization on every action and read, and an audit record of who approved which immutable terms. Use an established identity provider; require MFA for privileged roles. Do not design custom password storage.

| Role | Allowed actions | Restrictions |
| --- | --- | --- |
| Viewer | Read permitted availability and participant handoff status | No approvals, connector administration or unrestricted private fields |
| Coordinator | Prepare requests, approve own organization's terms/allocations, perform authorized handoff transitions | Cannot approve for another organization or manage credentials/memberships |
| Connection administrator | Select approved provider resources, connect, pause/revoke and rotate integrations | Does not implicitly receive reservation-approval authority |
| Organization administrator | Assign scoped memberships and roles; manage organization trust settings | Privileged changes require reauthentication and audit; cannot impersonate another organization |
| Connector service identity | Execute approved ingestion/writeback jobs | No human approval, staff-role assignment or independent scope expansion |

People may hold multiple explicitly assigned roles, but permissions must not expand implicitly. Derive organization identity from verified membership and the target node, never a user-supplied actor field. Check object ownership for IDs on every operation. Use short-lived server-validated sessions, secure cookie/CSRF or equivalent protections appropriate to the deployment, documented idle/absolute expiry and prompt session invalidation after staff removal. Require reauthentication for credential, scope, role and trust changes. Resolve exact session lifetime and recovery procedures before the pilot.

MCP stays fixed to the organization's node and may propose or coordinate already-authorized work. It cannot approve reservations, alter roles, reveal provider credentials or change connector scopes. An AI host with general shell access under the node service account can bypass application-only separation; isolate that account and secrets from general-purpose agents for a real-data pilot. Signed organizational messages attest to node authority; they do not independently prove that a human clicked an approval.

## Implementation gates and acceptance evidence

1. Select one provider and test organization. Record verified scope names, chosen secret store, approved resources/fields, identity/session settings, freshness and retention policies, rate/size limits and incident owner. Document any provider limitations and obtain organization approval for residual access.
2. Implement and test the adapter against synthetic or dedicated provider test data. Prove organization/role isolation; secret redaction; callback binding; token expiry/rotation; unknown-field filtering; formula-safe writes; duplicate/out-of-order events; source reduction/deletion; revoked access; stale caches; and in-flight revocation.
3. Exercise outages, lost write replies, node restart, rollback recovery and reconciliation without double allocation or duplicate outcomes. Test races between source changes, holds, commits and revocation. Establish a documented recovery path for each uncertain state.
4. Review the actual connector code and dependency advisories, run security tests, and observe staff completing approval/recovery workflows. Keep the legacy role-switching demo disconnected from live credentials and data.
5. Permit a limited real-data pilot only after those gates pass, staff access and incident procedures are in place, and the organization approves the selected data and destinations. Remote operation additionally requires a reviewed TLS/proxy deployment and operational monitoring.

The [dashboard security scan](verification.md#latest-codex-security-rescan) covers the existing local prototype only. It does not certify these future controls or grant permission to connect a provider.
