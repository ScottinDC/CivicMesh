# CivicMesh alignment review checklist

Working checklist, November 29, 2026. Completing a checklist item requires a recorded decision or evidence; this document does not make an uncompleted pilot capability operational.

## A. Establish one current baseline

- [ ] **1. Reconcile implementation status.** Compare the latest committed repository code, tests, and working tree with guide 03's “State of the project.” Mark each capability as implemented and tested, prototype only, drafted, or deferred. Record the commit, evidence date, and test scope. List uncommitted work separately; do not treat it as released.

- [ ] **2. Resolve the pilot architecture statement.** ADR 001 accepts independent organization nodes and existing tools as systems of record. Decide how first live partners would operate and host those nodes, who is responsible for them, and whether the current local node prototype is the path to that pilot or remains an engineering experiment. If the pilot instead needs a shared coordination service, record an explicit amendment to ADR 001. Use the resulting statement consistently in guides 01–03.

- [ ] **3. Align the core contract with CFAN.** Identify domain-neutral Organization, Need, Offer, Match, Handoff, and event fields; list food-specific mappings separately. Map guide 02's referral lifecycle to the repository's reservation lifecycle only where the states genuinely correspond. Specify the additional acknowledgment, decline, redirect, reopen, and unresolved workflows, with roles and ownership. Do not call the full closed-loop referral workflow implemented until those paths exist and are tested.

## B. Define the bounded pilot

- [ ] **4. Recruit and confirm people and workflows.** Recruit actual participating organizations, then confirm their geography, staff roles, and steward. Keep the six-node roster labeled illustrative until commitments are documented. Agree on the minimum service/capacity, need-to-offer, closed-loop handoff, and exception workflows, including email/SMS fallback.

- [ ] **5. Approve data and authority boundaries.** Specify which fields each partner may share, who verifies freshness, how withdrawal works, and what stays in the partner's system. Decide the minimum resident-related data, consent, retention, and access rules before any live exchange. A discovered catalog or cached offer must never authorize a reservation.

- [ ] **6. Decide the first real connector.** Select a willing pilot organization and its actual inventory tool. Review explicit capacity allocation to CivicMesh, source revisions, reduced or deleted stock, access loss, writeback, and ambiguous retries. Keep Airtable and Sheets as options until the partner workflow and permissions are verified. Connector selection and design do not authorize live inventory exchange.

- [ ] **7. Set operational gates before live use.** Confirm hosting, individual staff identity/MFA, key lifecycle, backup and restore, outage procedures, source reconciliation, and incident ownership. Test the selected connector, privacy boundaries, and observed staff workflows before exchanging real inventory or resident-related information. Separate passing synthetic tests from evidence that partner staff can safely operate the workflow.

- [ ] **8. Rework success measures.** Define baselines, denominators, and time windows for record freshness, acknowledgment, closed outcomes, staff effort, and dead-end referrals. Count an accepted handoff separately from confirmed service. Treat guide 02's percentages as proposed targets, not measured results. Agree on go, repeat, or pause criteria before the pilot.

## C. Update the documentation after decisions

- [ ] **9. Make the three guides consistent.** Put the agreed universal contract in guide 01, the bounded operating plan in guide 02, and status, decisions, and validation evidence in guide 03. Trim repeated architecture and expansion prose. Keep full source papers and historical editions in Reference and Archive; update Start Here when a document's role changes.

- [ ] **10. Keep extensions explicitly optional.** Record Solid pods and Type Indexes as a catalog discovery experiment. Retain eight exchanges, SERF, wallet, delivery economics, blockchain, and broader peer discovery as separate hypotheses. None should be a prerequisite for the first pilot without partner demand and validation.

## Review sources

- Drive: [Start Here](https://docs.google.com/document/d/1zYhtOGT1mDRVn-5V4tMkcaSelJEQMVJUjmNnEVxshSA), [guide 01](https://docs.google.com/document/d/1g2J4GPoMNGqIlLx4Bc4gIJ8uhyeNy2hEziSUN4ERSg8), [guide 02](https://docs.google.com/document/d/1SeX92SFFFsK_QVXN5T9BJ5lTD-GCY5G2eW1ZkpUBrPc), and [guide 03](https://docs.google.com/document/d/13N0BPyZD_pqSy_Kc0zKQzJhwwgxTNO8TkSzJAvOXrHM).
- Repository: [README](../README.md), [ADR 001](architecture-decision-001.md), [federation protocol](federation.md), and [verification evidence](verification.md).
