# Individual staff access on independent nodes

Each organization manages its own staff accounts in its existing node database. There is no central identity service, shared staff database, or cross-node account authority. This is a local pilot credential system, not production SSO or MFA.

## First administrator

After initializing the nodes, bootstrap each organization's first administrator locally:

```sh
npm run federation -- harbor staff-bootstrap "Your name"
```

This prints a single individual access credential and account ID. Save them in your password manager, then paste the credential into that node's dashboard unlock form. The credential identifies the account; there is no separate password or username prompt. Bootstrap refuses to run again. It never initializes a missing database; follow [node recovery](node-recovery.md) first if state is missing.

Existing nodes must perform this one-time step. New node configurations omit the retired `adminToken`. Older `node.json` files containing it still load, but the token is ignored and cannot authenticate to either HTTP administration route. Existing reservations, approvals, signing keys, and peer configuration are preserved.

Administrators can create accounts, assign roles, disable accounts, and replace credentials in the dashboard's **Staff accounts** section. New credentials appear only in the issuance response. Deliver them privately to the named staff member; never put them in chat, source control, shared documents, or logs. Lock/reload clears browser credentials. Pending staff-management responses are discarded if the desk locks or the account changes, including while the follow-up account list is loading. Locking does not revoke a credential already issued on the server; if you lock before saving it, an administrator must replace it to obtain a new value. Administrators should create a second named administrator before disabling or demoting themselves.

## Permissions

| Role | Authority within its own node |
| --- | --- |
| Viewer | Read local workflow state, match offers, inspect connection status |
| Coordinator | Viewer access plus discovery, reservation drafts, coordination/reconciliation, cancellation, mock outcome delivery, handoff tracking [shared follow-up tasks](coordination.md#phase-4-shared-follow-ups) and [aggregate operational reports](plugins.md#phase-5-operational-reports) |
| Approver | Coordinator access plus requester approval, supplier approval and delivery-run approval |
| Administrator | Approver access plus staff, inventory visibility/publication and connector management |

Both `/dashboard/api` and `/admin` enforce these permissions on the server for every request. The dashboard hides or disables unavailable actions. Approvals require an explicit authorized staff action for the existing exact terms. Neither peer messages nor MCP tools can grant human approval or manage staff. Authorized handoffs can be coordinated after approval without asking the approver to repeat the same decision.

Audit events produced by staff HTTP actions include account ID, name, role and node. System/peer/local-library events are labeled system. Historical audit entries are not retroactively attributed. This records the credential used, not independent proof that a particular person was at the keyboard.

## Credential lifecycle and CLI

Credentials contain a random 256-bit secret, expire after 30 days, and are stored only as node-bound hashes in the database. Rotation or any role update replaces the credential; disabling revokes it immediately for subsequent requests. Re-enabling issues a fresh credential and never revives the old one. The last usable administrator cannot be disabled or demoted. A replacement credential for your own dashboard account takes effect in that browser; save it before refreshing. After changing your own role, refresh to update visible controls.

For CLI commands, set `CIVICMESH_STAFF_TOKEN` privately in the terminal environment, then run the existing commands. Avoid putting credentials literally in shell history. Clear the variable when finished. Each node requires its own credential. CLI staff commands are listed by `npm run federation -- help`.

Revocation stops future requests; it does not erase already viewed data, cancel already approved commitments, or undo an action admitted before revocation. Pending Airtable OAuth callbacks recheck the initiating account before and after token exchange. Revoke provider access separately when required.

If all administrator credentials expire or are lost, a trusted local OS administrator may explicitly replace an existing administrator credential:

```sh
npm run federation -- harbor staff-recover ADMIN_ACCOUNT_ID --confirm
```

Recovery is audited and unavailable through HTTP or MCP. Keep administrator account IDs in your recovery records. Recovery is not a replacement for backups or reconciliation. Use the [managed restore workflow](node-recovery.md#managed-backup-and-staged-restore): it quarantines restored nodes and invalidates restored staff credentials. Manual replacement of database files bypasses that workflow and can restore old credential state; keep such nodes isolated for reconciliation.

## Deployment boundary

The server remains loopback-only. Staff accounts do not isolate people or AI agents with the node's OS account, database files, signing key, or unrestricted shell access. Stdio MCP remains a trusted local integration with its existing coordination capabilities; it does not inherit an HTTP staff session. Do not give models staff credentials or shell access to bypass human approval. Production deployment still needs protected remote access, organizational identity/MFA, credential delivery/recovery policies and deployment-specific drills of the tested backup/restore workflow. No provider credential is returned in staff listings or node state.


## Locking during work and keyboard navigation

**Lock desk** remains available while a request is pending. Locking immediately clears the displayed desk and browser credential, and moves keyboard focus to the credential input. You may unlock another account without waiting for the old request. Late responses from the old session—including authorization failures—cannot lock the new session, replace its notices, move its focus, or reset its pending-work state.

Locking is not cancellation: a request already sent may still complete on the node. After signing back in, review the existing reservation and use its same ID to check or retry uncertain outcomes. Locking does not revoke the staff credential on the server.

After login, focus moves to the organization heading. After a reservation action, it moves to the updated request card; discovery refreshes and search results receive focus in their corresponding regions. Dialog Escape/Go back keeps native focus return. Viewer matching results explain read-only access instead of displaying an unusable draft action. Completed handoffs display **Received**; earlier hold deadlines remain under **Reservation history**, while active holds retain their visible deadline. These are display changes only; stored protocol status remains `fulfilled` and reservation history is preserved.
