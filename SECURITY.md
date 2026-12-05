# Prototype security boundaries

## Federation 0.2

Each organization has a separate database, Ed25519 key and pinned peer public keys. Its owner is authoritative for availability and reservations. Signed canonical-JSON envelopes bind sender, recipient, operation, request ID and expiry. Snapshots carry persistent sequence numbers; reservation states carry monotonic versions. Exact reservation terms bind approvals and idempotent retries.

Requester and supplier approvals are local operator actions, unavailable as MCP tools or peer operations. Remote peers rely on the requesting organization's signature as its assertion of authorization; they cannot independently prove a human clicked approval. Supplier approval remains independently enforced at the resource owner.

The dashboard and operator CLI use individual expiring staff credentials with server-enforced roles. Only node-bound hashes are stored; shared configuration tokens are rejected. See [staff access](docs/staff-access.md). HTTP binds to loopback, validates Host, rejects browser Origin headers on peer/CLI administration routes, caps bodies at 256 KiB and applies timeouts. Peer URLs require HTTPS outside loopback; redirects are rejected. Trusted peers are capped at 120 requests per minute and 100 active proposals/holds each. These controls are not a complete internet-facing denial-of-service defense.

Private keys/configuration are created with mode 0600 and node directories with mode 0700 on supporting systems. The initializer refuses existing directories instead of replacing keys. An existing database is checked against its node identity/key. Model-visible tools never return keys, admin tokens or private provider notes.

Anyone controlling a node's operating-system account can read its keys, edit its database or approve actions. The demo creates all six nodes on one machine; this does not isolate them from that machine's operator. Real organizations need independently administered hosts and authenticated human identities. An AI agent with general shell access can cross the local operator boundary even though approval is absent from MCP.

Both storage modes configure a busy timeout before WAL initialization and retry transient SQLite busy errors within a five-second startup budget. Startup failures close their database connection; business transactions are not automatically replayed. The legacy HTTP console catches malformed request URLs and returns an error without terminating.

Owner SQLite transactions serialize reservations. Cached discovery never reserves stock. Holds expire; committed/fulfilled quantities never auto-release. Lost replies retain uncertainty and are reconciled with the same reservation ID. New commitments stop when their owner is unavailable, while other nodes retain their local state.

Safety assumes the owner's durable database and identity survive restart. Database loss or rollback is not an ordinary outage: restoring an old backup can lose commitments or regress counters and requires reconciliation before serving traffic. Signatures cannot prevent dishonest stock claims, physical food shortages, an operator editing data or a stolen key impersonating a node.

There is no automatic key rotation, certificate authority, quorum, hardware key storage, cross-node atomic transaction, signed append-only audit chain or global consensus. Signed responses are retained as evidence; local audit rows are not tamper-proof. Terminal reservations and attempt/audit logs need retention and storage quotas before long-running deployment.

Home dining additionally needs moderation, consent, private address handling and incident processes. Group purchasing needs thresholds, campaign deadlines, payment/refund rules and a multi-buyer commitment model. Signed availability alone does not provide those safeguards.

## Legacy shared-database mode

Use only synthetic data. This alpha has a local role-switching console and fixed environment-selected MCP identity; neither is production authentication. Do not expose the console to a network or connect real organizational records.

Before a live pilot: implement authenticated memberships, server-side human authorization, per-organization credential storage, retention and withdrawal policies, real provider reconciliation and deployment hardening. Review all data that can enter model context.

Tests cover organization scoping, approval binding, source-field allowlists, HTTP origin checks and capacity races. They do not establish regulatory compliance or resistance to a malicious local operator.

To report a suspected vulnerability privately, use the contact route on [the maintainer's GitHub profile](https://github.com/ScottinDC). If no private route is available, open a GitHub issue requesting a private channel without vulnerability details. Do not include actual case records or credentials in issue reports. A dedicated private vulnerability-reporting channel should be configured before operational use.

## Independent-node browser access

The node dashboard requires an individual staff credential and an authorized role and an exact same-origin request for its strict command API. Tokens remain in browser memory and are cleared on lock/reload. No cookies or local storage hold credentials. Static dashboard assets contain no secrets. CLI `/admin` and signed `/peer` endpoints still reject browser Origin requests. Staff administration and connector management require the administrator role; inventory publication remains available through the administrator CLI.

Individual credentials now identify node-local staff accounts; legacy configuration tokens grant no HTTP staff access. A trusted local machine user can still read or modify node files. Production identity integration and remote deployment require a separate review. The historical dashboard scan covers commit `b84c4e5`; see [verification evidence](docs/verification.md#latest-codex-security-rescan) for its scope and limitations. Future live integrations must satisfy the [live-connector security contract](docs/live-connector-security.md); those controls are requirements, not implemented features.

## Airtable preview boundary

The opt-in [Airtable MCP preview](docs/airtable-readonly.md) uses a fixed read-only GET endpoint, approved resource/field IDs, bounded responses and macOS Keychain. It has no provider write tools, HTTP listener, allocation publishing or database writes. Configuration is bound to one organization and rechecked before accepting results. Provider errors and credentials are not returned. Local OS access remains trusted; child processes are not sandboxes, and Keychain authorization must be reviewed under the deployment identity. The [Airtable Standard Codex Security scan](docs/verification.md#airtable-codex-security-scan) reviewed commit `14eb0f2` and found no reportable vulnerabilities in the five connector files. Its 24 regression tests and four additional probes passed. The review was sequential, without an independent second auditor or live-account verification; it is not real-data or production clearance.

## Noninteractive Keychain reads

Runtime Airtable credential retrieval now uses the fixed, locally compiled `data/bin/civicmesh-keychain` helper. It disables Keychain UI before secret access and fails closed instead of retrying interactively. The helper source now exposes only noninteractive read/check modes; the unsuccessful permission-changing setup mode was removed. No login password is retained or automatic unlock attempted. The previous Airtable scan predates this change; see the setup guide for helper build, authorization, signing and platform limitations.

## Node-local Airtable OAuth

The [dashboard OAuth flow](docs/airtable-oauth.md) uses per-node registrations/callbacks, one-use state plus browser-cookie binding, PKCE S256, exact read-only record/schema scopes, fixed provider endpoints, and protected operator/Origin gates. The node stores credentials in an authenticated encrypted vault with an owner-only local key file. This avoids password prompts but trusts the node OS identity and does not protect a combined key/vault backup. Individual node-local staff identities are implemented; production secrets management and identity/MFA integration remain required. The local server remains loopback-only.

Filesystem locks and generation-checked writes protect concurrent rotation and disconnect. Failed/uncertain refresh requires reconnecting; locks left by crashes are not automatically stolen. Disconnect erases active local credentials, but provider revocation must be performed in Airtable. OAuth previews share the allowlisted adapter in the node process; they do not claim child-process isolation. No OAuth connection-management tools are exposed to AI clients. Earlier scans did not cover these components. The [November 16 focused OAuth/vault/native-helper scan](docs/verification.md#airtable-oauth-vault-and-keychain-security-scan--november-16-2026) now covers their current source at `3a72d52` and found no reportable vulnerabilities in scope. All 141 project tests, eight supplemental OAuth/vault tests and seven stubbed native-helper cases passed, along with the native syntax check. Live provider interoperability, installed-helper authorization and production deployment remain unverified.

## Reservation timing and default startup review

The November 15, 2026 Codex Security diff scan reviewed `db69276 → 7cc4fca`, including explicit reservation windows and federation default startup. No reportable vulnerabilities were found in scope; 113 regression tests and 24 additional security checks passed. See [scope, evidence and remaining limits](docs/verification.md#reservation-timing-and-startup-security-scan--november-15-2026). This review does not extend the earlier scan coverage to the OAuth vault or native helper.

Missing configuration or private-key files fail startup without generating replacement keys. That scan predated the subsequent missing-database fix: normal startup now opens only an existing database and rejects missing schema or node identity; only explicit first-time initialization creates and seeds stores. See [node recovery](docs/node-recovery.md). Stop and reconcile lost or restored state before resuming commitments; startup success is not proof of recovery. Per-person staff authorization and quarantined backup/restore are now implemented and reviewed below; deployment-specific identity and recovery drills remain required.

## Missing-database startup review

The November 15, 2026 Codex Security diff scan reviewed `a17a593 → de44b5b`: no reportable vulnerabilities in scope, 121 passing regression tests and 16 passing additional security checks. It reviewed existing-only opening, URI-safe paths, exclusive initialization, node identity enforcement and the affected startup callers. See [verification scope and evidence](docs/verification.md#missing-database-security-scan--november-15-2026).

This does not establish stale-backup detection or protection against failures after startup. SQLite can perform normal recovery writes on existing files; preserve evidence before attempting recovery. Individual staff controls and tested backup/reconciliation procedures are now implemented and reviewed below. Organization-specific recovery drills and live OAuth verification remain required before operational use; the later focused OAuth/native-helper source review is linked above.

## Individual staff accounts (2026.11.15)

Node-local viewer, coordinator, approver and administrator roles now gate both HTTP administration routes. Credential rotation, role changes, expiry and disabling invalidate old credentials; OAuth callbacks recheck the initiating administrator. Staff audit events carry identity and role. Human approval remains absent from MCP. Earlier scan summaries describe their historical scope and do not cover this change. Production SSO/MFA and trusted OS isolation remain outstanding; managed backup/restore is implemented, with deployment-specific recovery drills still required. See [staff access](docs/staff-access.md) for limitations and recovery.

## Staff credential response race

Codex Security scan `a06c0b42-dac4-4591-a18c-76eb39a6dd35` reviewed staff/RBAC commit `25f8c71` and reported one low-severity credential-retention race. Locking during the account-list refresh after credential issuance could allow a stale response to append the issued credential to hidden page content. Exploitation required access to that same browser tab; no server-side role bypass was identified in scope.

The renderer now rechecks the session after the list refresh and discards stale responses before appending credentials or success notices. Regression tests cover locking and switching to viewer/administrator accounts, plus normal issuance and self-rotation. The subsequent Codex Security diff scan `e729a902-ccc3-40b4-a60c-331e16555f1f` verified the issue resolved in `b9ffb48` and found no additional reportable issues within that change set. All 131 tests and three supplemental stale-error-response checks passed; the lock/account-switch regressions also failed against the vulnerable renderer. See [rescan scope, evidence and limits](docs/verification.md#staff-credential-race-security-rescan--november-15-2026). This was sequential review with a minimal DOM adapter, not a full browser or production deployment audit.


## Backup and staged restore security review

The November 16, 2026 Codex Security diff scan reviewed `cca7e8e → f996c8c` and found no reportable security issues within the backup/restore changes. Syntax checks, 134 regression tests and five additional scan-only security tests passed. The review verified startup quarantine, transactional release failure handling, restored staff credential invalidation, receipt validation and filesystem/identity rejection cases. See [scan scope and verification evidence](docs/verification.md#backup-and-restore-security-scan--november-16-2026).

Recovery is a local OS-administrator workflow. Restored nodes remain isolated until an explicit reconciliation receipt is accepted; all restored staff credentials are invalidated, and current staff authority must be reviewed before re-enabling access. This scoped review does not establish backup freshness, automatically stop original consumers, protect against a malicious OS administrator, recover provider vaults or certify production deployment. Follow [the recovery drill](docs/node-recovery.md#managed-backup-and-staged-restore).

## Dashboard pending-request locking and account switching

The November 16, 2026 Codex Security diff scan `0a360947-606d-4e0d-a5cd-bb385cfb8a13` reviewed `ccf8bb5 → d184ce6` and found no reportable security issues in scope. Syntax checks, all 141 project tests and five additional session-race probes passed. Generation-bound callbacks prevent late responses from altering a new session or sending follow-up requests with its credential. Server-side role checks remain authoritative. See [scan scope, evidence and limits](docs/verification.md#dashboard-locking-and-account-switch-security-scan--november-16-2026).

Locking remains browser cleanup, not server credential revocation or cancellation of accepted operations. This was a single-reviewer source and synthetic-runtime review; prior implementation browser checks were not rerun. It does not provide whole-application, live-provider or production clearance.
