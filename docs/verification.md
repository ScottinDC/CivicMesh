# Verification and release criteria

This record covers the local synthetic alpha: automated regression tests, a code-level trust-boundary review and a reproducible walkthrough. No independent penetration test, formal proof, production assessment or human usability study has been performed.

Verified locally on November 12, 2026 with Node.js 24.14.0: **48 tests passed, 0 failed, 0 skipped** via `npm run verify`. The guided `npm run federation:demo` walkthrough also completed successfully and removed its temporary process/data. GitHub-hosted results are recorded in the repository's Actions runs.

```sh
npm run verify
npm run test:federation
npm run federation:demo
```

Tests run sequentially, except deliberate competing requests used to verify transaction safety. The HTTP integration test runs a supplier in one temporary child process and Harbor in the test process with separate databases. It kills the supplier using SIGKILL, restarts it from existing files and checks recovery. It closes that child before starting an MCP subprocess. Cleanup removes test data and task-created processes. No browser tabs or watchers are required.

## Codex Security review and remediation

A Standard Codex Security review of commit `30fb65d69f45ad79a028418efaf9cc2f740e3601` reviewed all 36 tracked files sequentially. It found no reportable vulnerability within the documented local synthetic trust boundaries; it was not an independent audit or production clearance. Its validation exposed two robustness defects: an unauthenticated malformed request target crashed the legacy console, and one legacy concurrency test failed with `database is locked` during startup (44/45 passed). A targeted retry passed; the original failure remains part of the verification history.

The follow-up fixes move URL parsing into the handler's error boundary and share SQLite initialization between both storage modes. Initialization installs the busy timeout before WAL access and retries primary/extended SQLite busy errors within a five-second budget. Non-busy errors propagate; unsuccessful initialization closes its connection. Federation database permissions are set before WAL initialization. Business transactions are not automatically replayed.

New regressions send malformed raw HTTP targets and then verify that the console still serves an authenticated state request. Two separate storage tests hold an exclusive database lock while another client starts, release it, and verify successful WAL initialization and preserved data. The existing competing-reservation test still verifies capacity safety. All 48 tests pass after the fixes. These targeted checks do not constitute a new full Codex Security scan or prove every possible crash/recovery interleaving.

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

Before a field pilot, ask at least two coordinators to independently access their workspace, discover an offer, identify its source/freshness, approve their own action, distinguish proposed/held/committed/uncertain states, recover without creating a duplicate, and locate the outcome. Record completion rate, time, errors and assistance required. The CLI currently requires copying a reservation ID; a federated human approval UI is the next usability deliverable.

## Adaptability

Tests publish a two-seat dining offer and a bulk meal offer, then run the identical signed proposal/approval/commit/fulfillment lifecycle. Invalid category/unit combinations and private fields fail. Allocated terms cannot be overwritten.

Extension seams are the versioned vocabulary, strict schemas, signed operations, independent stores, MCP layer and per-node mock queues. Mock provider logic currently lives in the node service; extract live adapters behind a tested interface before integration. This is not yet a third-party plugin SDK.

Pricing/payments, household trust/address release, buyer thresholds, deal activation, refunds and moderation are application-specific work. Successful quantity-reservation tests do not imply those features exist.

## Review conclusions and limits

The code review traced peer HTTP input through verification, schemas, recipient authorization, owner transactions and signed output, plus local operator approval and MCP access. Regression tests target lost-reply ambiguity, changing IDs during retries, lease renewal, stale snapshot resurrection, cross-requester access and private-field leakage.

Remaining deployment work is explicit in [SECURITY.md](../SECURITY.md): authenticated humans, separate operator hosts, key lifecycle, TLS/proxy operation, secret management, backup rollback recovery, retention/storage quotas, real provider behavior and independent audit. Loopback-only services and local OS control are intentional alpha boundaries. Signed messages do not prove honest stock, physical delivery or tamper-proof history.

GitHub Actions `Verify prototype` runs the reproducible checks on pushes and pull requests. Consult its run for the commit under review; the local verification record above is separate from hosted CI results.
