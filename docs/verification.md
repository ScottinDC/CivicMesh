# Verification and release criteria

## Airtable OAuth, vault and Keychain security scan — November 16, 2026

Codex Security completed a focused Standard review at [commit `3a72d52`](https://github.com/ScottinDC/CivicMesh/commit/3a72d52ae45aa65da862764c582f7dc451adc1de). Scan ID: `9741a887-5d7f-4326-b6ac-0b08674cf7a8`.

**Result: no reportable vulnerabilities found within the reviewed OAuth, credential-vault and native-helper scope.** Although the workbench labels the scan mode as repository, this was not a whole-repository audit. It covered the OAuth flow, vault, Keychain wrapper/native source/build script, read-only adapter and supporting HTTP, MCP, staff authorization and dashboard boundaries, plus related tests, examples and documentation. Review ran sequentially with one reviewer; no independent second auditor was used.

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks and all **141 project tests passed**, zero failures, cancellations or skips (39.124 seconds for the test suite) |
| Additional OAuth/vault probes | Eight passed: symlink/permission rejection; authenticated-encryption tampering and fresh IVs; stale-generation writes; superseded consent; oversized token responses; refresh versus reconnect; disconnect during inventory read; hostile metadata IDs |
| Native source | C syntax check passed |
| Native helper control cases | Seven passed using compiled source with stubbed Security APIs: invalid mode/account, terminal-output refusal, interaction-query failure, interaction-disable failure, denied lookup, and successful check with buffer wiping |
| Reviewed controls | State/cookie/PKCE binding, callback staff checks, exact read-only scopes, node isolation, fixed provider endpoints, bounded responses, approved-field projection and stale-result rejection |

The eight supplemental OAuth/vault tests and seven native cases are separate from the repository's 141-test suite. Native calls were stubbed: no installed helper, saved PAT, real Keychain ACL or OS authentication dialog was exercised. OAuth uses the node-local vault and does not require the Keychain helper or a system-password prompt.

The sealed scan retains its report, manifest, findings, coverage and threat model, plus `artifacts/verification.log`, `artifacts/oauth-probes.mjs`, `artifacts/oauth-probes.log`, `artifacts/native-probes.c` and `artifacts/native-probes.log`, in the local Codex Security workbench under the scan ID above. Public documentation summarizes the evidence without embedding local machine paths or credentials.

Remaining verification before operational use:

- Real Airtable registration, exact callback, consent resource selection, optional client-secret authentication, token rotation and provider revocation interoperability remain unverified. Earlier live PAT checks do not establish OAuth behavior. The client-secret header encoding was inspected but not validated against the provider; no vulnerability or provider rejection was established.
- The installed native helper's signing/authorization and actual macOS behavior are not certified by source and stub tests. This is separate from the OAuth connection path.
- The local OS account remains trusted. A backup containing both vault and encryption key exposes the authorization to its reader; local disconnect does not revoke provider grants or erase backups. Production identity, hosting, secrets management and recovery policy remain deployment work.

No real provider account was connected, existing credential accessed, application code changed or online dependency advisory audit performed. Tests used a disposable copy of the reviewed revision and synthetic data. Temporary processes and the disposable repository were cleaned up; no browser tabs or persistent servers were left open. This scoped review is not production clearance and does not authorize a live connection.

## Independent-node onboarding cleanup — November 16, 2026

The README now follows one independent-node setup path: disposable walkthrough, first-time initialization, individual staff bootstrap, dashboard handoff and node-specific stdio MCP configuration. Shared-database demo setup, MCP tools, reset and export instructions moved to [the legacy guide](legacy-demo.md); existing commands and runtime behavior are unchanged. Current security guidance distinguishes implemented staff/restore controls from outstanding production identity, recovery drills and OAuth/native-helper review. Historical scan results retain their original scope.

Verification for this documentation-only update:

- `npm run verify`: syntax checks and all **141 tests passed**, zero failures, cancellations or skips (48.026 seconds for the test suite). This includes actual independent-node MCP discovery/state and startup/CLI integration.
- A separate disposable setup check ran the initializer, created six node directories, bootstrapped Harbor and Garden administrators through the CLI, started each node sequentially, fetched its dashboard and authenticated its own administrator state. Credentials were captured privately and never logged; temporary nodes were removed.
- `npm run federation:demo` passed the isolated signed-peer outage/restart/handoff walkthrough. Approvals in this automated walkthrough are simulated.
- `npm run demo:scenario` passed the isolated legacy walkthrough, preserving the documented optional path.
- Local documentation link targets and `git diff --check` passed.

No dependencies or application files changed. Existing installed dependencies were used; a fresh dependency installation, commercial MCP-host configuration and browser interaction were not retested. This is setup verification, not a new security scan. No live accounts or existing node databases were accessed; no temporary servers or browser tabs remain open.

## Dashboard locking and account-switch security scan — November 16, 2026

Codex Security completed a diff scan of [the dashboard fixes](https://github.com/ScottinDC/CivicMesh/compare/ccf8bb5eaafc879be915b3744e5ae07734298362...d184ce668aeb4dd09a3f71f7d36b0f63f8d222ae). Scan ID: `0a360947-606d-4e0d-a5cd-bb385cfb8a13`.

**Result: no reportable security issues found in the reviewed changes at `d184ce6`.** Review covered the dashboard controller, its new regression tests and changed documentation, with supporting staff/provider renderers and server authentication/authorization inspected. Verification ran sequentially in a disposable archive of the exact commit using synthetic data and existing installed dependencies.

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks and all **141 tests passed**, zero failures, cancellations or skips (24.891 seconds for the test suite) |
| Existing session regressions | Seven passed, including stale 200/403/500 responses across locking/account switching, post-action refresh, delayed supplemental rendering, role-aware matching and focus/history |
| Additional scan-only probes | Five passed: stale network rejection, malformed JSON, delayed JSON, a captured supplemental API callback after switching accounts, and successful completion after locking without another login |
| Session boundary | Old completions could not replace the new session's state, notices or focus, reuse its credential for follow-up requests, or reopen a locked desk |
| Authorization support | Server-side staff role/version checks remain authoritative; reviewed renderer callbacks retain session guards |

The sealed scan retains its report, manifest, findings, coverage, threat model and `artifacts/verification.log`, `artifacts/additional-probes.log`, and `artifacts/security-extra.test.js` in the local Codex Security workbench under the scan ID above. The five supplemental probes are separate from the repository's 141-test suite; no application code changed during this scan.

This was a focused source review and synthetic runtime verification by one reviewer, not a full repository or production audit. The real-browser checks recorded below were performed during implementation and **were not rerun during this scan**. No live provider account was used, and this review does not clear the OAuth vault or native helper for production. Locking clears the browser session; it does not revoke the staff credential or cancel operations already accepted by a node. Temporary test processes and the disposable repository were cleaned up; no browser tab or persistent server was left open.

## Dashboard browser audit fixes — November 16, 2026

Fixed the four issues observed in the real-browser audit: locking during pending requests, viewer matching actions, focus transitions, and completed-handoff terminology/history. No node architecture, authorization roles, database schema or protocol status changed.

- **Immediate lock:** busy state disables permission-controlled operations rather than every button. Lock desk remains usable; lock resets local busy state and invalidates the session generation.
- **Late response isolation:** API responses, post-action refreshes, supplemental renderers, notices and completion handlers are bound to their initiating session. An old 403 cannot lock a new account; old completion cannot reset a newer operation's busy state or issue follow-up requests under a newer credential.
- **Role-aware results:** viewer match results explain read-only access; authorized coordinators retain the preparation action.
- **Focus and history:** login focuses the identity heading, lock focuses the credential field, and reservation actions focus the updated card. Completed handoffs show Received; previous hold deadlines are in native collapsed history disclosures. Active holds retain their visible deadline.

Verification:

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks and all **141 tests passed**, zero failures/skips (43.637 seconds) |
| New dashboard session regressions | Seven passed: stale 200/403/500 replies across lock/account switch, lock during post-action refresh, delayed supplemental rendering/notice, viewer/coordinator matching, received history and focus |
| Pre-fix comparison | All seven new cases failed against the previous dashboard source; no cancellations |
| Real browser: pending requests | One synthetic harness delayed success and authorization-error responses by five seconds. Lock remained enabled, another account could sign in immediately, and late replies did not overwrite or lock its session |
| Real browser: permission/focus checks | Viewer search returned read-only guidance without a draft button; login/lock and updated request focus verified; Escape restored dialog focus |
| Real browser: handoff | Two independent synthetic nodes completed draft → approval → supplier hold → commitment → Received, with history collapsed and keyboard-expandable |
| Real browser: accessibility sample | Keyboard list toggle worked; sampled 320-pixel layout had document width 320; reload returned to a locked desk |
| Browser diagnostics | No warning/error entries in the queried page-log snapshot; one automation focus-command timeout was recovered after inspecting the unchanged page state |
| `git diff --check` | Passed |

Automated tests execute the actual dashboard controller in a minimal DOM adapter with controlled promises; they are not a substitute for the browser checks above. Browser testing used one temporary tab and one process hosting two disposable nodes, with no live providers or real account data. Temporary servers/tab were closed and the viewport override reset. No new dependencies were added.

This section records implementation and browser verification, not full accessibility certification. The subsequent [Codex Security scan](#dashboard-locking-and-account-switch-security-scan--november-16-2026) is documented above. Spoken screen-reader output, other browser engines and live provider workflows remain untested. Locking cannot cancel a request already sent; reconcile its existing reservation after unlocking rather than creating a replacement. See [staff navigation and locking guidance](staff-access.md#locking-during-work-and-keyboard-navigation).

## Backup and restore security scan — November 16, 2026

Codex Security completed a diff scan of [the backup and staged restore workflow](https://github.com/ScottinDC/CivicMesh/compare/cca7e8e4f6ee579756d083accf1c46fe8c5333d8...f996c8ce697f9dfcdcd576b732ba7df87369fb48). Scan ID: `93ee3fbd-b15b-465b-816e-798a4d68cd74`.

**Result: no reportable security issues found in the reviewed changes at `f996c8c`.** Coverage included all four changed source/manifest files, the new regression test and three documentation files, plus supporting SQLite, configuration, staff authorization and HTTP/MCP startup code. Review and verification ran sequentially with one reviewer, using a disposable archive of the commit and synthetic data.

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks and all 134 tests passed; zero failures or skips (31.075 seconds) |
| Quarantine | HTTP and MCP startup refused quarantined state; a failed release audit write rolled back the release and preserved quarantine |
| Staff credentials | Old tokens for every staff role remained invalid after restore/release and after fresh administrator recovery |
| Reconciliation receipt | All 30 omitted/nonboolean check cases were rejected; mismatched snapshot receipts remained blocked |
| Filesystem and identity | Existing symlink destinations could not overwrite source state; missing source databases were not created; wrong database identity was rejected even with a matching checksum |
| Additional scan-only tests | All five test cases passed (0.195 seconds) |

The sealed scan retains `report.md`, `scan-manifest.json`, `findings.json`, `coverage.json`, the threat model, full verification output and the five additional test cases/output in the local Codex Security workbench under the scan ID above. Scan-only tests are retained with that evidence; they are not part of the repository's 134-test suite.

This is a scoped review, not whole-application or production clearance. No real accounts or operational databases were accessed, and no independent second auditor or browser audit was used. Human reconciliation, a trusted local OS administrator and stopping every original consumer remain required. Checksums do not prove freshness or authenticity against replacement of both backup files. Automatic state repair, process-stop enforcement and provider-vault recovery remain outside this workflow. Follow [the recovery instructions](node-recovery.md#managed-backup-and-staged-restore); leave the node quarantined if consistency cannot be established.

## Safe backup and staged restore — November 16, 2026

Added local `npm run recovery -- backup|restore|reconcile` commands. SQLite snapshots include committed WAL data. New destination directories prevent overwrite; manifests bind snapshots to an organization, signing-key fingerprint and checksum. Backups and staged restores carry a persistent quarantine marker enforced before HTTP/MCP startup. Restore and release invalidate every restored staff credential. Release requires an explicit operator receipt bound to the staged snapshot, and records reconciliation in the local audit history.

Verification on disposable synthetic nodes:

- `npm run verify`: syntax checks and **134 tests passed**, zero failures/skips (27.123 seconds).
- New regression coverage exercises real committed and fulfilled reservations and remaining capacity, lost-response uncertain intents and immutable request keys, sequence/history retention, live WAL capture, HTTP/MCP quarantine, incomplete/mismatched receipts, restored credential rejection and fresh administrator recovery, wrong identity, checksum/corrupt database rejection, and destination overwrite refusal.
- Existing missing-database, staff permission, lock/account-switch and federation tests remain passing.
- `git diff --check` passed. The initial sandbox attempt could not bind local HTTP listeners; the complete successful run used local socket access.

This section records implementation verification; the subsequent [Codex Security scan](#backup-and-restore-security-scan--november-16-2026) is documented above. No real accounts or operational databases were accessed. The workflow does not prove freshness, stop other consumers, automatically repair divergent peer state, or recover provider vaults. Follow [the recovery drill and release requirements](node-recovery.md#managed-backup-and-staged-restore); keep a node quarantined when reconciliation cannot be established. No browser or persistent development server was started.

## Staff credential race security rescan — November 15, 2026

Codex Security completed a diff scan of [the credential race fix and regression tests](https://github.com/ScottinDC/CivicMesh/compare/25f8c714b8087939f6d64d81dbc67eaa14c55ab6...b9ffb483b018bcfd363ec0644dedf04d6ff2d511). Scan ID: `e729a902-ccc3-40b4-a60c-331e16555f1f`.

**Result: the previously reported credential race is verified resolved in `b9ffb48`; no additional reportable security issues were found in this change set.** This verifies finding `csf_c3272448e5e6c0adef033866` from the earlier staff-account scan; the earlier sealed report remains historical evidence.

The review covered all five changed files: the staff renderer, its regression tests and three documentation files. Supporting dashboard session-generation handling and HTTP staff authorization were inspected. Verification ran sequentially in a disposable Git archive using synthetic data and existing installed dependencies.

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks and all 131 tests passed; zero failures or skips (36.859 seconds) |
| Vulnerable-version comparison | Lock, viewer-switch and administrator-switch regressions failed against the old renderer and passed against the fix; the three controls passed against the old renderer |
| Additional scan-only checks | Three passed: delayed rejected list responses after staff creation, role update and credential rotation restored neither credentials nor stale error notices |
| Source review | Both asynchronous response boundaries check the session before credential rendering; no further await separates the final check from rendering |

The three supplemental checks are separate from the 131 repository tests. The scan retains `artifacts/baseline.log`, `artifacts/verify.log`, `artifacts/error-probes.mjs`, `artifacts/error-probes.log` and `artifacts/verification-notes.md`, alongside the sealed canonical manifest, findings, coverage, Markdown report and SARIF export. These scan artifacts remain in the local Codex Security workbench; this public summary does not embed machine-specific paths.

Limits: tests invoke the actual renderer through a minimal DOM adapter, not a full browser. There was no independent second reviewer, live provider account, production deployment review or unrelated repository audit. No application files were changed during the scan, and temporary test processes and the disposable repository were cleaned up. Locking remains local browser cleanup, not revocation of an already issued server credential. Production identity/MFA, remote hosting and backup reconciliation remain separate work.

## Staff credential lock race fix — November 15, 2026

The staff/RBAC Codex Security scan of `c6d0229 → 25f8c71` (scan ID `a06c0b42-dac4-4591-a18c-76eb39a6dd35`) identified one low-severity issue: a delayed staff-list response could restore an issued credential into hidden DOM after locking or switching accounts. The 126 existing tests passed during that review; its additional reproduction exposed the missing interleaving. No server-side role bypass or cross-node credential access was found in scope.

The fix checks the session again after awaiting the account-list refresh, before appending a credential or displaying a success notice. Locking still does not undo server-side account creation or rotation; an administrator can replace a credential whose issuance response was discarded.

Regression verification:

- The new lock, viewer-switch and administrator-switch cases failed against the original renderer and pass with the fix.
- Six staff UI tests cover those cases, locking before issuance returns, ordinary issuance for another account and self-rotation.
- Tests assert that stale completion does not modify the current session DOM, expose a credential or post a stale success notice.
- `npm run verify`: syntax checks passed and all 131 tests passed, with zero failures or skips (27.257 seconds). `git diff --check` passed.

Tests use the actual renderer with a minimal DOM adapter and controlled promises; no full browser audit or live provider access was performed. The earlier sealed security report remains unchanged. The subsequent [security rescan](#staff-credential-race-security-rescan--november-15-2026) verified this fix.

## Individual staff accounts — November 15, 2026

Implemented node-local viewer, coordinator, approver and administrator accounts with expiring hashed credentials. Both dashboard and CLI HTTP routes enforce roles. Shared node tokens are rejected. Approval remains an explicit human action and is absent from MCP. See [setup, permissions and recovery](staff-access.md).

Verification on synthetic disposable data:

| Check | Result |
| --- | --- |
| Full `npm run verify` | 126 tests passed; no failures or skips |
| Final syntax checks | Passed, including staff UI/backend and federation walkthrough |
| Strengthened HTTP/dashboard/MCP workflow checks | 3 passed after switching the approval workflow to named approver accounts |
| `npm run federation:demo` | Passed; independent-node crash, restart and same-ID commitment recovery |
| `npm run demo:scenario` | Passed; legacy synthetic workflow |
| `git diff --check` | Passed |

New tests exercise node isolation, hashed credentials, expiry, restart persistence, last-administrator protection, local recovery, rotation, role changes, disabling/re-enabling, audit attribution and rejection of caller-supplied staff actors. HTTP tests check every denied permission for viewer/coordinator/approver on both administration routes. UI regression coverage verifies that self-rotation preserves the new credential without fetching with the old credential. OAuth regression coverage rejects a pending callback after the initiating credential is rotated. Existing MCP tests confirm approval and staff-management tools are absent.

The initial sandbox run could not bind loopback listeners; verification was rerun with local socket access. A duplicate bootstrap line in the walkthrough restart example was corrected before both walkthroughs passed. No real provider accounts were used or changed. Temporary walkthrough processes/data were cleaned up; no browser was opened.

This is implementation verification, **not a new Codex Security scan**. Earlier scan results below apply to earlier revisions. UI tests use a minimal DOM adapter, not a complete browser accessibility audit. Production SSO/MFA, protected remote access and tested backup reconciliation remain outstanding; trusted OS access can bypass staff HTTP controls. Restoring old databases can restore old credential state.

## Missing-database security scan — November 15, 2026

Codex Security completed a **diff scan** of [the missing-database startup and recovery changes](https://github.com/ScottinDC/CivicMesh/compare/a17a593457b776347e885c33ffca0851bd4bfdcd...de44b5b98547f89514cf68c8fe6050dc91027703). Scan ID: `2e57def8-af66-458e-a347-db82f006e2a9`.

**Result: no reportable vulnerabilities found within this change set.** All four changed source files and seven changed documentation/test files were reviewed, with supporting HTTP/MCP/CLI startup paths and legacy database-helper callers. Review was sequential, by one reviewer; there was no independent second auditor. Untracked historical material and map previews were excluded.

Verification used a disposable archive of commit `de44b5b`, synthetic node data, and no provider credentials:

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks succeeded; 121 tests passed, zero failures or skips |
| Additional scan-only security checks | 16 passed |
| Existing-file opening | Six pathname variants, in-memory mode, and deletion before open could not create a missing database |
| Explicit initialization | Existing stores refused overwrite; stored bytes remained unchanged; new store permissions checked |
| Initialization authorization | Dashboard/admin initialization actions and injected configuration fields rejected |
| Missing identity/schema | No identity repair or coordination-schema reseeding occurred |

The test runner completed in 27.287 seconds on the review machine. The 16 scan-only checks supplement the 121 repository tests; source and execution logs remain in the sealed scan, not in the repository test suite. Canonical artifacts are `scan-manifest.json`, `findings.json`, and `coverage.json`, with generated `report.md` and SARIF output. Both walkthroughs passed during implementation verification below; they were not rerun separately during this scan.

**Remaining limits:** no whole-repository or production clearance is implied. Valid stale backups, partial logical data loss, and failures after startup are not automatically detected. Existing databases may undergo normal SQLite WAL recovery; refusing reseeding is not a guarantee that opening a damaged store is forensically read-only. Preserve failed state before recovery attempts and follow [node recovery](node-recovery.md). Individual staff authorization, tested backup/reconciliation procedures, a separate OAuth vault/native-helper review, real provider verification, browser testing, and dependency-advisory checks remain outstanding or outside this scan.

No application files, operational data, or credentials were changed by the review. Temporary node processes and the disposable checkout were cleaned up; no browser tabs or persistent servers remained.

## Missing-database startup protection — November 15, 2026

Normal federation startup now opens SQLite in existing-file mode and requires the coordination schema and stored node identity. Database creation and synthetic seeding are restricted to explicit initialization, which refuses existing files/directories. Missing or uninitialized state stops HTTP and MCP startup before service. Existing initialized nodes require no migration.

`npm run verify` passed **121 tests, 0 failures, 0 skipped**, with syntax checks. Eight added recovery tests cover both entry points, surviving WAL/key preservation, empty/corrupt/schema-only/missing-identity/wrong-owner stores, restore retaining commitments, exclusive initialization, and URI-safe paths. The database-lock regression still passes. Both `npm run federation:demo` and `npm run demo:scenario` passed sequentially with temporary synthetic state and cleanup.

See [recovery instructions](node-recovery.md). Valid but stale backups, partial logical data loss, and failures after startup are not automatically detected or repaired. These implementation checks preceded the separate missing-database Codex Security scan recorded above. No real provider credentials were used.

## Reservation timing and startup security scan — November 15, 2026

Codex Security completed a **diff scan** of [the reservation timing and federation startup changes](https://github.com/ScottinDC/CivicMesh/compare/db69276a2cece4e81c8c760d4cdbadabe4cafee8...7cc4fcac40709a031e8c371ef7f8dd6e49124e9e). Scan ID: `3ff4d1f0-d9c2-49b7-ab3d-cb04f939fadf`.

**Result: no reportable vulnerabilities found within this change set.** All nine changed source/configuration files and eight changed documentation/test files were reviewed, along with directly supporting federation controls. Review was sequential, by one reviewer; there was no independent second auditor. Untracked historical material and map previews were excluded.

Verification ran against a disposable copy of commit `7cc4fca`, using synthetic data and no provider credentials:

| Check | Result |
| --- | --- |
| `npm run verify` | Syntax checks succeeded; 113 tests passed, zero failures or skips |
| Additional scan-only security checks | 24 passed, including 16 malformed-window cases |
| Timing and approval controls | Invalid/out-of-offer intervals rejected; altered approved terms and changed retry timing rejected |
| Supplier controls | Changed reservation terms and out-of-offer intervals rejected; expired hold did not commit |
| Startup controls | Invalid node selector rejected; missing private key failed without regeneration |

The full test runner completed in 23.264 seconds on the review machine. The 24 scan-only checks are additional to the 113 repository tests; their source and execution logs are retained with the sealed Codex Security scan, not installed as repository tests. Canonical scan artifacts are `scan-manifest.json`, `findings.json`, and `coverage.json`, with generated `report.md` and SARIF output. The preceding implementation verification also passed both isolated walkthroughs, as recorded below; the scan did not rerun those walkthrough commands separately.

**Remaining limits:** this is not a whole-repository scan or production clearance. Individual staff permissions, real OAuth lifecycle verification, a separate OAuth vault/native-helper security review, browser/screen-reader testing, and dependency-advisory checks remain outstanding or outside this scan. At that reviewed revision, database loss or rollback required reconciliation: missing configuration/key files failed startup, but an absent database could be recreated with synthetic seed records. The later missing-database fix and its separate scan are recorded above. Do not treat database loss as an ordinary restart or reuse seeded availability as evidence of prior commitments.

No application code, operational data, or credentials were changed by the scan. Temporary node processes and the disposable checkout were cleaned up; no browser tabs or persistent servers were left open.

## Reservation timing and federation startup — November 15, 2026

`npm run verify` passed: **113 tests, 0 failures, 0 skipped**, including syntax checks. Both `npm run federation:demo` and `npm run demo:scenario` completed successfully with isolated synthetic data.

The matched interval now flows through dashboard preparation into immutable reservation terms. CLI and MCP support the same optional `window` input; omitted windows retain the previous behavior. Tests verify invalid/out-of-offer intervals, changed-key terms, exact supplier-side terms, approval/commit, persistence/retry after restart and cache expiry, HTTP matching-to-draft propagation, MCP preparation and CLI preparation. Existing stored intents and untimed idempotency fingerprints remain compatible; no database migration is required.

`npm start` now selects the independent-node server (Harbor by default); `npm start -- garden` selects Garden. The startup regression executes that configured entry point, verifies missing-file guidance without implicit initialization, then checks Garden's HTTP health/dashboard and the CLI against a temporary node. `npm run demo` retains the legacy shared-store demonstration.

Tests used temporary stores and loopback ports and cleaned up their processes. No real provider credentials or operational data were used. These implementation checks preceded the separate Codex Security diff scan recorded above and did not include a browser/screen-reader assessment. Existing committed reservations are not rewritten; review any earlier broad-window drafts before approving them.

## Earlier verification record

This record covers the local synthetic alpha: automated regression tests, a code-level trust-boundary review and a reproducible walkthrough. No independent penetration test, formal proof, production assessment or human usability study has been performed.

Historical dashboard security verification on November 12, 2026: **50 tests passed, 0 failed, 0 skipped** via `npm run verify`, plus **15 scan-only HTTP checks**. See the latest rescan below. Earlier 48-test results remain recorded as historical evidence. The guided `npm run federation:demo` walkthrough also completed successfully and removed its temporary process/data. GitHub-hosted results are recorded in the repository's Actions runs.

```sh
npm run verify
npm run test:federation
npm run federation:demo
```

Tests run sequentially, except deliberate competing requests used to verify transaction safety. The HTTP integration test runs a supplier in one temporary child process and Harbor in the test process with separate databases. It kills the supplier using SIGKILL, restarts it from existing files and checks recovery. It closes that child before starting an MCP subprocess. Cleanup removes test data and task-created processes. No browser tabs or watchers are required.

## Read-only Airtable integration verification

November 12, 2026: `npm run verify` passed **74/74 tests**, with no failures or skips, including **24 new Airtable security/protocol regressions**. Syntax checks and both `npm run demo:scenario` and `npm run federation:demo` passed. Initial sandbox verification passed 70 tests; four existing HTTP tests could not bind loopback (`EPERM`). Re-running with loopback permission passed all 74; no test was skipped or weakened.

Coverage includes fixed GET/resource/field restrictions; strict empty MCP arguments; rejection of write tools and organization overrides; opaque source IDs; private-field filtering; invalid quantities/units/windows and injected content; redacted provider/credential errors; 301/401/403/404/429/500 responses; oversized/malformed responses; repeated cursors/records; pagination ceilings; in-flight disable/generation changes; concurrent-read rejection and recovery. Tests exercise actual MCP protocol messages and a standalone stdio subprocess. No additional runtime dependency was introduced.

Provider responses are synthetic. No real account was connected, no Keychain credential was created/read, and no live Airtable request was made. Keychain ACLs, actual PAT grants and test-account interoperability still require deployment verification. These implementation checks preceded the separate Airtable Codex Security scan recorded below; the earlier dashboard scan does not cover this change. See [setup and limitations](airtable-readonly.md) and [ADR 002](architecture-decision-002.md).

## Airtable Codex Security scan

Completed November 12, 2026 against [commit `14eb0f2`](https://github.com/ScottinDC/CivicMesh/commit/14eb0f287099c6e0dd90380a8943f614959e87f0), using the Standard Codex Security workflow. Scan ID: `6c77124c-115b-4afd-96b6-6bb67636ed3a`.

**Result: no reportable vulnerabilities identified in the scoped read-only Airtable integration.** All five files under `src/connectors` were reviewed, with supporting inspection of the federation MCP entry point, configuration, protocol constraints, tests, example mapping and security/setup documentation. The review checked organization binding, Keychain credential handling, fixed provider destination and GET-only access, approved-field projection, error redaction, resource limits, revocation checks and child-process lifecycle.

| Verification | Observed result |
| --- | --- |
| Connector regression rerun | 24/24 tests passed; no failures or skips |
| Disk revocation during streamed response | Late result rejected after connection disable/generation change |
| Actual API deadline | Stalled simulated fetch aborted after approximately 15 seconds; busy state recovered |
| Disabled connection | Neither credential reader nor provider called |
| Prototype-shaped provider fields | Malformed record rejected; no prototype pollution observed |
| Implementation release evidence | Earlier full suite: 74/74 tests; syntax checks and both demos passed; [GitHub Actions run 43322513722](https://github.com/ScottinDC/CivicMesh/actions/runs/43322513722) succeeded |

The four additional checks are scan-only probes, not new permanent regression cases. They supplement the 24 connector tests; the full 74-test suite was not rerun during this scoped scan. The generated report, canonical threat model/findings/coverage, probe source and validation logs are retained in local Codex Security artifacts under the scan ID above, not committed to this repository. The audit ran sequentially without an independent second auditor. Relevant SDK stdio implementation was inspected, but this was not a complete dependency-source audit or fresh advisory lookup.

No account was connected, no Keychain credential was created/read, and no live Airtable request was made. Source remained unchanged, the disposable checkout was removed, and temporary test processes exited. This result is bound to the reviewed commit and is not whole-repository or production clearance.

### Before a dedicated test-account connection

- Use only synthetic inventory in one dedicated base. Verify the actual PAT grant is restricted to that base and `data.records:read`; the adapter cannot attest to its grant scopes.
- Verify the intended OS service account, Keychain access controls, locked/missing credential behavior, and protected configuration permissions. Process separation is not an OS sandbox.
- During the controlled test-account validation, confirm real-provider reads, local disable/generation changes, token rotation and provider-side revocation. Do not include the token or raw private records in logs, screenshots or issue reports.
- Keep output preview-only. Operational inventory publishing, individual staff authorization, freshness/reconciliation controls, remote deployment and live writeback remain separate gates in the [connector security contract](live-connector-security.md).

These are remaining deployment checks, not confirmed vulnerabilities. Recording this scan does not connect or authorize an account. Follow the [Airtable setup guide](airtable-readonly.md) when the test-account phase is explicitly started.

## Codex Security review and remediation

A Standard Codex Security review of commit `30fb65d69f45ad79a028418efaf9cc2f740e3601` reviewed all 36 tracked files sequentially. It found no reportable vulnerability within the documented local synthetic trust boundaries; it was not an independent audit or production clearance. Its validation exposed two robustness defects: an unauthenticated malformed request target crashed the legacy console, and one legacy concurrency test failed with `database is locked` during startup (44/45 passed). A targeted retry passed; the original failure remains part of the verification history.

The follow-up fixes move URL parsing into the handler's error boundary and share SQLite initialization between both storage modes. Initialization installs the busy timeout before WAL access and retries primary/extended SQLite busy errors within a five-second budget. Non-busy errors propagate; unsuccessful initialization closes its connection. Federation database permissions are set before WAL initialization. Business transactions are not automatically replayed.

New regressions send malformed raw HTTP targets and then verify that the console still serves an authenticated state request. Two separate storage tests hold an exclusive database lock while another client starts, release it, and verify successful WAL initialization and preserved data. The existing competing-reservation test still verifies capacity safety. All 48 tests passed after the fixes; the subsequent full rescan is recorded below. These tests do not prove every possible crash/recovery interleaving.

## Earlier fixes rescan

Completed November 12, 2026 against [commit `cff20d8`](https://github.com/ScottinDC/CivicMesh/commit/cff20d86e5a302b119b4f25feef0bff58c43fa13), using the Standard Codex Security workflow. Scan ID: `259eaef3-39c0-4470-8631-ada8998b9518`.

**Result: both fixes verified; no remaining reportable vulnerabilities identified within the documented local synthetic prototype boundaries.** The review covered all 39 tracked files, including the dashboard, both storage modes, peer protocol, reservation lifecycle, MCP interfaces, tests, CI and documentation. Dependency review covered lockfile metadata, not installed third-party implementations or a fresh online advisory lookup.

| Verification | Observed result |
| --- | --- |
| Full regression suite | `npm run verify`: syntax checks and 48/48 tests passed; zero failures or skips on Node.js 24.14.0 |
| Dashboard crash regression | Malformed raw request targets returned HTTP 400; a subsequent authenticated state request succeeded |
| Repeated contention checks | Ten additional sequential rounds of three selected tests passed: both storage startup tests and the competing-reservation test, for 30/30 passes |
| Persistent-lock deadline | Legacy and federation startup returned `SQLITE_BUSY` after approximately 5.24 and 5.23 seconds respectively, rather than retrying indefinitely |
| Recovery after lock release | Both storage modes reopened successfully with the marker data preserved |
| Federation protections | Signature, requester authorization, stale-response, approval, capacity and crash/restart regressions passed |

The timeout observations reflect SQLite's approximate native timing, not an exact five-second wall-clock guarantee. The 30 repeated checks supplement the 48-test suite; they are not 30 new permanent test cases. The deadline/recovery probe was a scan-only validation script. Its script and output, the full regression output, and the generated report are retained in the local Codex Security scan artifacts under the scan ID above; those artifacts are not committed to this repository.

The fix commit also passed [GitHub Actions run 43310944283](https://github.com/ScottinDC/CivicMesh/actions/runs/43310944283), including the regression suite and both documented walkthroughs. That CI run is separate from the subsequent Codex Security rescan and its additional probes.

The rescan was read-only and sequential, without an independent second auditor. It supports continued prototype development, not production deployment clearance. Real provider integrations, multi-host TLS deployment, production human authentication, key rotation, retention, backup rollback recovery and human usability remain outside this verification. No source changes were made during the rescan, and its temporary test processes exited. Later code changes require their own verification; this result is bound to the commit above.

## Latest Codex Security rescan

Completed November 12, 2026 against [dashboard commit `b84c4e5`](https://github.com/ScottinDC/CivicMesh/commit/b84c4e5890c1d831232521b99816ff172d6fcaef), using the Standard Codex Security workflow. Scan ID: `343629b6-6030-4131-bf25-7f3317939772`.

**Result: zero reportable vulnerabilities identified within the documented local synthetic prototype boundaries.** All 46 tracked files were reviewed, including the independent-node dashboard, authorization, signed peer protocol, reservation state, persistence, both MCP interfaces, legacy demo, tests, CI and documentation. This supports further development; it is not production clearance or approval to connect real records.

| Verification | Observed result |
| --- | --- |
| Regression suite in disposable source copy | Syntax checks and 50/50 tests passed; zero failures or skips |
| Additional scan-only HTTP probes | 15/15 passed: missing token/origin, foreign-port origin, malformed/null/oversized JSON, injected approval identity, browser peer access, hostile CORS preflight, four protected-file/path requests, foreign Host, and authenticated recovery |
| Rendering and token handling | Source review found text-only dynamic rendering, memory-only browser token handling, and no HTML injection, browser-storage or eval sinks in dashboard code; no browser-engine automation was run during this scan |
| Approval and recovery | Existing tests verify two-party approval, cross-requester denial, signed-message checks, stale-response rejection, capacity safety, offline restart and lost-reply recovery |
| Source integrity | Scan made no source changes; temporary test processes exited and disposable source copy was removed |

The 15 probes are additional scan-only checks, not new permanent regression tests. The generated `report.md`, canonical `scan-manifest.json`, `findings.json`, `coverage.json`, and `artifacts/validation/{verify.log,dashboard-probes.log,dashboard-probes.mjs}` are retained in the local Codex Security workbench under the scan ID above. They are not published in Git; this summary avoids machine-specific paths and credentials. Measured scan token usage was unavailable.

The reviewed dashboard commit separately passed [GitHub Actions run 43318248791](https://github.com/ScottinDC/CivicMesh/actions/runs/43318248791), including both walkthroughs. Hosted CI and the subsequent security scan are distinct evidence.

Limitations: sequential review without an independent second auditor; dependency lock metadata only, without installed third-party implementation review or online advisory lookup; loopback synthetic deployment only. Real providers, personal data, staff identity, multi-host transport, backup rollback recovery and production operations were not validated. Later changes require their own verification. The [live-connector security contract](live-connector-security.md) defines the next phase's requirements and release gates; these are not implemented controls.

## Security and failure coverage

| Boundary / failure | Evidence |
| --- | --- |
| Independent ownership | Six database/key files; each node seeds only its own offers/notes |
| Authenticity | Changed payloads and forged signatures rejected |
| Audience and trust | Wrong recipients, unknown keys and revoked peers rejected |
| Response binding | Request UUID, operation and expected issuer checked before caching |
| Replay | Envelope deadlines, duplicate-ID fingerprints, immutable reservation terms, snapshot sequences and reservation versions |
| Privacy | Private/expired offers excluded; provider notes not projected; publish rejects addresses and forged owner fields |
| Approvals | Both organizations approve locally; model-provided approval/actor fields rejected |
| Concurrent allocation | One of two competing owner approvals succeeds; legacy independent-client capacity race retained |
| Lost request | Owner remains held until expiry; requester does not invent confirmation |
| Lost commit reply | Commitment survives restart; same ID reconciles once |
| Lost fulfillment reply | Idempotent completion and provider outcomes |
| Partition | Requester remains available; offline-owner outcome is uncertain |
| Hold expiry | Uncommitted quantity releases; re-approval does not extend lease |
| Commitment durability | Committed and fulfilled quantities never auto-release |
| Withdrawal | Full snapshot replacement removes offers; old sequence cannot resurrect them |
| HTTP input | Invalid admin tokens, browser origins, malformed/oversize JSON and tampering rejected; health remains available |
| Resource controls | Body/time bounds, durable request-rate limit and active-proposal cap |
| MCP | Real stdio handshake/discovery; no approval/admin/key tools |
| Mock connectors | Per-node queues and idempotent outcomes; legacy outage tests retained |

The mock providers share the owner's SQLite transaction boundary. Their exactly-once effects do not establish exactly-once delivery to real Slack or Airtable. Live-provider contract tests remain required.

## Ease of use

Implemented: a one-command guided walkthrough, CLI help, a documented end-to-end workflow, explicit synthetic labels, stable request keys, preserved last-known state during uncertainty, and documentation distinguishing the old dashboard from federation.

The walkthrough uses the same initialization, signatures, storage, peer HTTP and recovery functions as manual setup. HTTP tests exercise operator actions and MCP tests exercise the SDK transport. This establishes developer reproducibility, not ease of use for nontechnical coordinators.

Before a field pilot, ask at least two coordinators to independently access their workspace, discover an offer, identify its source/freshness, approve their own action, distinguish proposed/held/committed/uncertain states, recover without creating a duplicate, and locate the outcome. Record completion rate, time, errors and assistance required. The independent-node dashboard now removes the need to copy reservation IDs for routine approvals and handoffs; an observed coordinator usability study remains outstanding.

## Adaptability

Tests publish a two-seat dining offer and a bulk meal offer, then run the identical signed proposal/approval/commit/fulfillment lifecycle. Invalid category/unit combinations and private fields fail. Allocated terms cannot be overwritten.

Extension seams are the versioned vocabulary, strict schemas, signed operations, independent stores, MCP layer and per-node mock queues. Mock provider logic currently lives in the node service; extract live adapters behind a tested interface before integration. This is not yet a third-party plugin SDK.

Pricing/payments, household trust/address release, buyer thresholds, deal activation, refunds and moderation are application-specific work. Successful quantity-reservation tests do not imply those features exist.

## Review conclusions and limits

The code review traced peer HTTP input through verification, schemas, recipient authorization, owner transactions and signed output, plus local operator approval and MCP access. Regression tests target lost-reply ambiguity, changing IDs during retries, lease renewal, stale snapshot resurrection, cross-requester access and private-field leakage.

Remaining deployment work is explicit in [SECURITY.md](../SECURITY.md): authenticated humans, separate operator hosts, key lifecycle, TLS/proxy operation, secret management, backup rollback recovery, retention/storage quotas, real provider behavior and independent audit. Loopback-only services and local OS control are intentional alpha boundaries. Signed messages do not prove honest stock, physical delivery or tamper-proof history.

GitHub Actions `Verify prototype` runs the reproducible checks on pushes and pull requests. Consult its run for the commit under review; the local verification record above is separate from hosted CI results.

## Independent-node dashboard verification — November 12, 2026

The dashboard release adds two tests, bringing `npm run verify` to **50 passing tests**. New coverage exercises dashboard asset delivery and security headers, exact-Origin enforcement, sibling-node token rejection, command allowlisting, extra identity-field rejection, explicit two-party approval, stable prepare IDs, lost commit replies, same-ID recovery, inventory preservation, receipt confirmation, duplicate mock delivery, and action/freshness presentation rules. Existing tests retain offline-process restart, concurrent allocation and MCP integration coverage.

Manual in-app browser verification used temporary synthetic data: unlock, signed peer refresh, quantity draft, explicit approval dialog, submission to proposed state, narrow-screen rendering at 390 pixels, and lock clearing the displayed organization records. The full two-party lifecycle is covered by HTTP integration tests; this is not a claim of exhaustive browser automation or accessibility certification. Temporary preview data, server and tab were removed.

The earlier fixes scan remains bound to `cff20d8`; the subsequent dashboard scan of `b84c4e5` is recorded in the latest rescan section above. Live providers, blockchain, automatic peer discovery, production staff identity and multi-host deployment remain outside this verification scope.

## Live Airtable and OAuth verification

November 12, 2026 (America/Los_Angeles). A dedicated synthetic base in the user's existing Airtable account contains three inventory rows and a private-note sentinel. This was not a newly created separate provider account. No operational bases were read or modified.

| Live PAT check | Observed result |
| --- | --- |
| Noninteractive Keychain access | Three separate reads succeeded without password prompts; subsequent live checks also completed without prompts |
| Provider read | HTTP 200 |
| Valid no-op PATCH of one synthetic quantity | HTTP 403; no record change |
| Schema endpoint with records-only PAT | HTTP 403 |
| Provider resource access removed, local adapter enabled | HTTP 403 and MCP preview rejected |
| Access restored only to synthetic base | Three-row MCP preview passed, quantities 12/20/30; private-note sentinel excluded |
| Restricted grant recheck | Read 200, write 403, schema 403 |
| Local connection disabled | Preview rejected; then re-enabled with a new generation |

The stored credential matched a second test token whose original grant covered all current/future bases. This mismatch was discovered before revocation testing. With the user's explicit approval, that broad grant was removed, denial was verified, and only the dedicated synthetic base was granted. The original first test token and unrelated tokens were not changed. No token or password was printed or committed. Provider **resource-access revocation**, not permanent token deletion, was tested. The legacy synthetic configuration is left enabled for explicit previews, with no polling or background server.

OAuth implementation verification: `npm run verify` passed **89/89 tests**, no skips/failures, including 11 new OAuth regressions and four noninteractive Keychain wrapper tests. The native helper source passed a clang syntax check; the already-authorized installed binary was deliberately not replaced. OAuth tests use synthetic provider responses and temporary node-local vaults, not live OAuth grants. They cover state/PKCE/cookie binding, replay/expiry/denial, exact scopes, organization separation, encrypted storage, shared-vault refresh exclusion, disconnect races, provider failures, field projection and dashboard authentication/Origin gates. Temporary test listeners are closed by the suite.

This is implementation/live-PAT evidence, **not a fresh Codex Security scan**. Earlier scans are bound to their earlier commits. Real OAuth registration, actual browser consent, provider rotation/revocation interoperability, remote deployment, production secrets management and individual staff identities are not verified by these tests. See [OAuth setup and limits](airtable-oauth.md).

A manual Chrome dashboard check with one synthetic provider fixture passed: unlock, base/table selection, six preselected inventory fields, save, projected preview, and disconnect clearing the preview. A screenshot was retained locally. The fixture server and temporary data were removed; the pre-existing Airtable tab was restored. No real OAuth authorization was represented by this UI fixture.

## Alameda map prototype verification

November 13, 2026: `npm run verify` passed **93/93 tests**, with no failures or skips. Four new map regressions cover the six existing node identities/Oakland inset, honest unknown/untrusted/cached/expired labels, signed snapshots expiring during peer outage without changing local capacity, and self-contained illustration safety. The HTTP asset/security-header test now includes the map modules, stylesheet and SVG.

Manual browser checks passed for keyboard selection and focus, accessible list parity, preparing a draft from a map offer, stale-action disabling, lock/unlock recovery, and mobile layout at 390px (no horizontal overflow; all six targets 44×44px). No console errors were observed. The temporary fixture used separate node databases and signed in-process exchanges; its one HTTP listener, temporary tab and databases were cleaned up. The map is schematic, with fictional locations and an Oakland partner inset; it does not claim geographic accuracy, real-service coverage or live peer connectivity. See [map setup and limitations](alameda-map.md). This change has not received a new Codex Security scan or formal accessibility audit.

## Alameda geographic rebuild verification

November 13, 2026: replaced the schematic island/street artwork with an attributed OpenStreetMap extract: 934 closed coastline vertices from six ways, 1,323 street segments and 42 park/water polygons. Source way IDs, seven original API URLs, SHA-256 hashes and the retrieval date are preserved in the ODbL-licensed downloadable GeoJSON. No automatic map-provider calls or new dependencies were added.

`npm run verify` passes **98/98 tests**, including five geography regressions for closed island boundaries and named streets, a shared affine projection, exact offline asset reproduction, provenance/attribution and separate 44px mobile targets. Existing tests continue to cover signed peer snapshots, outages, approvals and independent databases. HTTP coverage includes the source-data download and generated position stylesheet.

Browser checks passed for the geographic map, both view switches, keyboard focus on the selected card, six list cards, visible source/license/data links and a 320px viewport with no horizontal overflow or overlapping hit targets. No console errors were observed. Synthetic anchors were spaced within the actual island geometry to keep their targets separate; they remain fictional. The Oakland hub remains an inset. Temporary browser tabs, fixture listener and databases were removed. This is not a navigation product, formal accessibility audit or fresh security scan. See [map data provenance and license](map-data-notice.md).

## Reference-inspired map styling — 2026-11-13

Added a deterministic architectural illustration layer with 325 fictional buildings, hatched pitched roofs, cream paper colors, sage washes, and porch details. Inspected the generated SVG using a local Quick Look rendering. Geography, marker positions, list-view code, and node coordination are unchanged. Added regression coverage for building clearance from roads, source shoreline, parks, and water. The initial sandboxed test run could not bind loopback listeners (EPERM); verification was rerun with loopback access. This change does not constitute a new security scan or accessibility audit.

Final result: `npm run verify` passed all **99 tests**, with zero failures or skips.

## Neighborhood zoom and garden details — 2026-11-13

Added 1×–8× native-scroll map zoom and hub centering, keeping six independent-node hubs and accessible list behavior. Added yards, fences, paths, trees, windows and dormers inside the existing decorative clearance envelopes. Inspected the generated SVG locally. Added a DOM-adapter regression for zoom limits, center calculations, all six markers, selected-hub behavior, list switching and overview reset. No real-browser interaction or screen-reader audit was performed in this update.

Final verification: `npm run verify` passed all **100 tests**, with zero failures or skips.

## Matching and dispatch pilot — 2026-11-14

Added fresh-snapshot offer matching, local delivery-run proposals, operator review, signed owner reconciliation before pickup, idempotent handoff confirmation, and cancellation that preserves inventory commitments. Dashboard, operator CLI and proposal-only MCP tools use the same node-local service. No commercial marketplace source was imported.

`npm run verify` passed **105 tests**, zero failures or skips. Five new integration tests use separate SQLite stores and real signed peer exchanges to cover matching exclusions, proposal retries, competing run assignments, owner approval requirements, offline pickup/handoff, missed deadlines, and post-pickup cancellation. Existing federation tests continue to cover stock competition and authentication. Browser interaction, screen-reader behavior and a fresh Codex Security scan remain unverified in this change. See [scope and limitations](matching-and-dispatch.md).

## Community-wide SVG integration — 2026-11-15

Imported 54 updated user assets and embedded the 53 individual symbol definitions in the existing geographic renderer. The sample town composition is retained only as a reference. Building appearance is explicitly separate from service availability; the visual catalog covers housing, care, learning, goods, mobility, resilience, public/community spaces and food. Source geography, hub positions, zoom and list interaction code are preserved except for the explanatory map note.

`npm run verify` passed **108 tests**, zero failures or skips. New coverage verifies asset hashes, unique symbol IDs, source viewBoxes, broad community artwork use and the building/service distinction. Existing geography-clearance, deterministic rebuild, six-marker and zoom/list tests passed. A neighborhood crop of the generated SVG was rendered and visually inspected locally. No new browser, screen-reader or Codex Security audit was performed. See [integration details](2026.11.15-map-symbol-integration.md).

## Adaptive neighborhood density — 2026-11-15

Replaced fixed small-lot sampling with larger-first adaptive packing and smaller infill lots. Added regression coverage for larger lots and pairwise lot clearance; existing tests retain exact geographic paths, shoreline/road exclusion, six markers, and zoom/list behavior. Inspected the locally rendered neighborhood crop. `npm run verify` passed **109 tests**, zero failures or skips. Placement is decorative, not a claim about surveyed building footprints. No new browser or assistive-technology audit was performed.

## Street-frontage proximity — 2026-11-15

Inspected the user-provided video frame and replaced free-space lot packing with source-street frontage rows, consistent setbacks, repeated related home types, interior infill and connected garden strips. Rectangular symbol bounds control neighboring lot spacing while the existing circular road/shoreline exclusion remains conservative. Added a regression verifying every building's setback from its source segment and adjacent row membership. `npm run verify` passed **110 tests**, zero failures or skips. Rendered and inspected the final neighborhood crop. This remains illustrative placement with fixed symbol orientation, not surveyed building footprints or a new browser/accessibility audit.

## Varied parcels and shared tree yards — 2026-11-15

Switched road/protected-area clearance to padded rectangle intersection with diagonal and tangent regression cases. Larger, closely packed parcels mix residential types within frontages and reduce repeated civic buildings. Added paired lot trees and shared-yard tree clusters. Source geometry, six hubs and interaction controls remain unchanged. `npm run verify` passed **111 tests**, zero failures or skips, including source-street setbacks, parcel non-overlap and road/shoreline/park exclusion. The SVG close-up was visually inspected; no new browser or accessibility audit was performed.
