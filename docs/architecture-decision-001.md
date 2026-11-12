# ADR 001: Existing tools, independent coordination nodes, and optional shared ledgers

**Status: Accepted by Scott on November 12, 2026.**  
**Date: November 12, 2026.**  
**Scope:** Recommended direction for CivicMesh; Dashboard completion is authorized; live connectors, blockchain, and broader peer discovery remain deferred.

## Decision requested

Keep each organization's existing tools as its operational systems of record. Use its independent CivicMesh node to authorize network reservations and retain the durable evidence needed to recover them. Keep SQLite for that internal coordination store initially. Do not introduce blockchain consensus in the pilot; evaluate a shared ledger only for a specific requirement that signed participant records cannot satisfy.

Staff should not have to maintain duplicate inventory in CivicMesh. The node still needs durable state, but that should be managed infrastructure rather than another database application staff must operate.

## Current implementation versus proposal

The independent-node prototype already has separate SQLite stores, organization signing keys, allowlisted peers, signed availability, owner-approved reservations, and outage/retry tests. SQLite currently holds synthetic offers as well as coordination records. Slack and Airtable are mocks. Google Sheets and live provider synchronization are not implemented. At the time this decision was proposed, the independent-node dashboard was unfinished. It is now implemented against the existing protocol; the earlier dashboard remains a separate shared-store demonstration.

There is no blockchain, global consensus, open peer discovery, production human identity system, or proven organization-operated deployment. Existing test and security results cover the versions and boundaries recorded in [verification.md](verification.md); they do not validate the future design in this proposal.

The existing [federation protocol](federation.md) remains the implemented behavior until a reviewed change replaces it.

## Recommended ownership boundaries

| Information | Authoritative location | What CivicMesh keeps or shares |
| --- | --- | --- |
| Inventory, meal schedules, ordinary operating records | Organization's chosen operational tool | A minimal, versioned projection of fields authorized for coordination, with source ID and observation time |
| Quantity allocated specifically to CivicMesh | Explicit allocation approved by the supplying organization | Durable allocation identity and revision; the supplier node enforces consumption against that allocation |
| Draft requests, approvals, holds, commitments, receipt attestations | Relevant participant nodes; supplier is authoritative for its reservation state | Immutable terms, stable IDs, approval evidence, versions, deadlines, and signed peer responses |
| Private client notes, guest addresses, sensitive service records | Existing restricted systems | Excluded from shared availability and model-visible records by default; any future access needs a separate design |
| Notifications and staff discussion | Slack or another chosen communication tool | Delivery queue, destination references, delivery/reconciliation status; chat messages are not reservation authority |
| Operational outcome reporting | Existing tool receives a linked outcome record | Durable pending writeback and its result; a failed writeback does not undo a commitment |
| Remote availability | Owning peer | Expiring signed cache; never authority to commit that peer's inventory |
| Signing keys, provider credentials, access configuration | Organization-controlled secret/configuration storage | References where practical; never shared with peers, placed in ordinary source rows, or committed to Git |

An organization may choose Airtable, Sheets, or another supported tool. This is an adapter goal, not a claim that every tool supports equivalent concurrency, permissions, or delivery guarantees. Organizations without an operational tool could eventually use a small native inventory interface; that is optional future scope.

## What the node stores

Retain the minimum state required to enforce and explain commitments:

- Source record mappings, selected coordination fields, source versions or fingerprints, observation times, and authorized network allocations.
- Outgoing intents and incoming reservations, exact approved terms, consumed quantities, expirations, and stable retry identifiers.
- Signed peer evidence, sequence/version tracking, and pending operations needed to reconcile a lost reply.
- Connector synchronization checkpoints, durable outcome queues, delivery attempts, and reconciliation exceptions.
- Local audit events and access/approval attribution appropriate to the eventual human identity model.

Some of these records already exist; live connector checkpoints, production attribution, and allocation reconciliation are proposed additions. A minimal projection is still a copy of selected data, but it is not a second manually maintained operational inventory.

Keep SQLite initially because the current implementation uses local transactions to serialize allocations and persist state before sending network requests. An alternative store is acceptable if it provides equivalent atomic allocation, uniqueness, durable retries, and recovery. Merely moving reservation rows to a spreadsheet does not establish those guarantees. A connector-only, stateless node is not recommended.

Node storage must eventually have documented backup, restore, retention, and migration procedures. Restoring an old backup must not silently resurrect already consumed stock or accept older reservation versions. Local audit history is not tamper-proof against the node administrator.

## Reservation authority and external edits

For the first live pilot, recommend **explicit capacity allocated to CivicMesh**, rather than unrestricted synchronization of the entire operational inventory.

Example: an organization has 100 meals and allocates 20 to the network. Its node can approve reservations only within those 20. The remaining 80 stay outside CivicMesh. Staff must treat the allocated 20 as unavailable to other channels until properly released; the integration should make that distinction visible in the operational tool.

The proposed rules are:

1. Import only approved fields and validate their meaning, units, identifiers, and freshness. Publishing or increasing a network allocation requires authorized approval.
2. The supplier node checks the current allocation and outstanding consumption atomically before holding or committing capacity. A cached advertisement is never a reservation.
3. Bind approvals to exact terms. Changed terms require a new review; they cannot silently alter a commitment.
4. Treat external deletion, reduced capacity, lost access, or conflicting edits as reconciliation events. Pause new reservations for the affected allocation when its validity cannot be established.
5. Preserve existing commitments and show the conflict to an operator. Do not silently cancel, reduce, or replenish committed quantities because an import changed.
6. Record fulfillment against the same allocation. Replenishment requires a new allocation or explicitly reviewed revision, so fulfilled stock is not counted again.
7. Write outcomes back using stable identifiers and retry/reconciliation rules. Delayed reporting must remain visibly pending, without causing a second reservation.

This protects the node's allocation accounting. It cannot guarantee physical stock if staff spend allocated inventory elsewhere, another sales channel ignores the allocation, or the supplier reports inaccurate stock. Full shared-inventory operation would require a later design in which all competing channels respect one enforceable reservation authority.

## Connector contract and outage behavior

A live adapter should define field mapping, least-privilege access, stable source identifiers, version/change detection, freshness policy, deletion behavior, pagination, rate-limit handling, revocation, and recovery. Provider-specific capabilities must be verified during adapter design; this document prescribes no unverified provider API behavior.

Use durable queued delivery with duplicate detection and reconciliation. Do not claim exactly-once effects at an external provider unless its actual contract supports that guarantee. Notification delivery alone must never approve a reservation.

| Failure | Required behavior for the proposed pilot |
| --- | --- |
| Supplier node offline | Cached offers become stale; no new supplier commitment without its confirmation. Other organizations may continue unrelated work. |
| Reply lost after commit | Show uncertainty, retain the last verified state, and reconcile using the same reservation ID. |
| Operational source unavailable or access revoked | Stop source-dependent new holds/commitments when validity cannot be established; preserve existing commitments and expose the exception. |
| Notification or reporting destination unavailable | Keep the commitment and queue the outcome; report pending delivery and retry safely. |
| Source edit conflicts with an allocation | Quarantine affected new activity and request operator reconciliation; preserve history and commitments. |
| Node database lost or restored from an older backup | Suspend affected coordination until identity, reservations, and consumed capacity are reconciled; do not reseed as an outage workaround. |

Provider access loss and notification failure are different conditions even when the same product serves both roles. Their permissions and health states should be distinguishable.

## Distribution, MCP, and trust

Keep direct coordination between explicitly trusted organization nodes. Each organization controls its data, identity, and resource approvals. A dashboard and an AI host access that organization's node; neither becomes a central network authority. MCP is an interface to node capabilities, not a consensus mechanism. Human approval remains separate from model-generated proposals.

The pilot should use known organizations with configured peers. Real multi-host operation still needs authenticated people and roles, protected transport, organization onboarding, key rotation/revocation, and recovery procedures. Those are required deployment work, not properties supplied automatically by signing messages.

Managed hosting could reduce the operational burden, provided each organization retains clear ownership, export/recovery rights, and isolation. Hosting all nodes with one provider introduces a shared failure and control dependency and must be described honestly. It is an option to evaluate, not a change approved here.

## Where blockchain might fit

**Recommendation: no blockchain dependency for discovery, reservations, or handoffs in the first pilot.** Each resource already has an authoritative supplier, and unrelated organizations can coordinate without global agreement.

Consider a ledger later if participants identify a concrete need for transferable credits, common settlement, or a jointly governed record that no single participant can rewrite. A proposal would need to specify participants, validators, governance, finality, costs, privacy, dispute resolution, and behavior during ledger outages before selecting a technology.

| Option | Potential use | Limits and recommendation |
| --- | --- | --- |
| Signed participant receipts | Each party retains evidence of acknowledged reservation transitions | No global ordering or protection against all equivocation; recommended starting point |
| Optional anchoring of receipt hashes | Evidence that retained bytes match a previously anchored digest | Does not prove physical delivery or truthful inventory; metadata may reveal activity, and original receipts must remain available |
| Permissioned shared ledger | Joint governance of credits or settlement among known organizations | Adds validator governance, consensus and outage dependencies; evaluate only against a concrete requirement |
| Public blockchain | Settlement requiring public verification or externally transferable assets | Adds fees, public metadata, key custody and finality concerns; no current pilot requirement justifies it |

Keep personal records, household locations, operational inventory, credentials, and private notes off any ledger. Hashes are not automatically anonymous: predictable content and transaction metadata can expose information. Any anchoring design needs a privacy review.

A blockchain cannot establish whether a meal existed, was safe, or was delivered. Receipt confirmation remains an attestation. If a future ledger controls financial settlement, its finality and failure behavior must be designed explicitly; it cannot be bolted onto the current handoff states without review.

## Applications built on top

Expose stable, versioned coordination capabilities that both dashboards and applications can use. Preserve organization authorization, human approvals, and reservation invariants across every interface.

- **Surplus meals:** reuse availability, expiration, reservation and receipt tracking; add merchant experience, pickup details, prices and payment/refund rules separately.
- **Community dining:** reuse seat allocation and host approval; separately design household privacy, identity, consent, moderation and incident handling.
- **Bulk meal orders:** reuse supplier capacity; separately design aggregation, purchase thresholds, deadlines, conditional commitments and refunds. The current protocol does not provide atomic all-or-nothing group purchasing.

These applications should not need their own reservation authority that competes with the supplying node.

## Alternatives and consequences

**All records only in existing tools:** minimizes local storage, but makes protocol safety depend on each tool's transactional behavior and availability. Defer unless a specific provider can satisfy the full coordination contract.

**Move all operational work into CivicMesh:** simplifies one data model but imposes migration and duplicate workflows during adoption. Not recommended for the connector-first goal.

**One central coordination database:** easier to administer, but creates a mandatory central authority and failure dependency. Not recommended for the independent-node direction.

**Blockchain as primary storage:** introduces shared consensus without resolving source accuracy or private-data handling. Not recommended for the pilot.

The recommended approach preserves existing workflows and independent ownership, at the cost of maintaining a small durable node store and explicit reconciliation rules. It favors safe refusal over new commitments when authority or capacity is uncertain. Ease of use must include backup and connector management, not just a friendly dashboard.

## Accepted implementation sequence

1. Agree on the boundaries in this ADR and record accepted decisions and any amendments.
2. Complete the independent-node dashboard against the current protocol, with discovery, explicit approvals, uncertainty, and handoff tracking. Keep mock integrations clearly labeled.
3. Specify the allocation and adapter contracts, then implement one real operational connector. Choose Airtable or Sheets based on the first pilot organization's actual workflow.
4. Demonstrate two organizations completing the full workflow, including external edits, duplicate delivery, source access loss, offline peers, and restart recovery.
5. Complete human access controls, secure remote deployment, key lifecycle, backups and restoration tests before real operational use.
6. Review security and usability on the implemented release. Expand adapters and application features only after the pilot evidence supports them.

Acceptance evidence should show no over-allocation under concurrent requests; no duplicate commitment after a lost reply; no silent loss of committed stock after imports; rejection of unauthorized or changed-term approvals; privacy filtering; replay/version protection; and recovery from destination failures. Conduct an observed coordinator walkthrough without CLI use and record where staff need help. The new dashboard and future adapters are not covered merely by earlier passing tests.

## Accepted boundaries and remaining pilot choice

- Do existing tools remain the operational systems of record, with only selected fields copied into nodes?
- Is a managed internal coordination journal acceptable, with SQLite retained initially?
- Should the first live connector use explicit network allocations and supplier-node reservation authority?
- Is a known-organization federation the right initial trust model?
- Should blockchain remain deferred until a specific settlement or independent-verification requirement is established?
- Which pilot organization and operational tool should determine the first live connector?

Each organization’s node remains its own MCP entry point. The AI host connects to that node, which exchanges signed requests with configured trusted peers. No central MCP gateway is required. Broader peer discovery, live connectors, and blockchain remain deferred. The dashboard uses the existing reservation protocol.

Implementation requirements for the deferred connector phase are defined in the [live-connector security contract](live-connector-security.md). This does not change the accepted independent-node architecture or enable live providers.
