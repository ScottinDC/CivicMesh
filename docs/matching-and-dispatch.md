# Matching and dispatch pilot

Decision date: 2026-11-14. Adapt marketplace scheduling and dispatch workflow ideas; do not import a commercial clone or replace the independent-node architecture. No third-party marketplace code was copied. MITRE Thumbtack is unrelated forensic software; eSiteWorld's linked repository is promotional material. Sources reviewed: https://github.com/thumbtack, https://www.iscripts.com/uberforx/, https://github.com/mitre/thumbtack, https://github.com/esiteworld/thumbtack-clone, https://www.esiteworld.com/service-on-demand-apps/.

## Working prototype

Each requester node owns its delivery-run records in its existing private database. Food suppliers and transport providers retain authority over their own reservations. A run groups existing food commitments with exactly one transport-trip commitment. It does not move inventory into a centralized dispatcher. The transport reservation identifies a provider organization, not an individually authenticated driver.

Use the organization dashboard's **Delivery runs** section:

1. Refresh trusted peers under discovery. Find suitable offers by resource, quantity, service area and time window. Results use fresh signed snapshots, exact category/unit/zone filters, and overlapping windows; earliest deadline ranks first. A result is not guaranteed capacity.
2. The dashboard preserves the displayed matched time interval in the reservation draft. CLI/MCP callers should pass that interval explicitly (see the federation guide); omitted timing uses the remaining offer window. Prepare and approve reservations through the existing handoff workflow. Each supplier, including the transport provider, separately approves its own reservation. Coordinate again to commit it.
3. Select committed food reservations and one transport trip, then enter pickup and delivery times. The entire run window must fit every reservation. All stops must be in the same service zone.
4. Review the exact reservations and approve the run. This is a human attestation that vehicle capacity, handling requirements, itinerary and participant agreement have been checked. Reservation approvals do not themselves prove approval of a multi-stop itinerary.
5. Confirm physical pickup during the run window. Every owner must return a fresh signed committed status. Offline, revoked, conflicting or unavailable owners prevent pickup confirmation. Reconcile and retry the same run.
6. Confirm received handoffs. Each owner's existing fulfillment protocol is retried idempotently. Partial confirmation is possible across nodes: the run remains picked up until every owner confirms. A late confirmation is recorded as late rather than losing evidence of a real delivery.

Canceling before pickup releases the local transport assignment, not inventory. Canceling after pickup sets **attention** and retains the reservation assignment to prevent automatic reuse. Staff must reconcile physical custody; no automated reversal or post-pickup reassignment is implemented. An approved run with a missed deadline remains visible and blocked until staff cancels/reconciles it.

## Interfaces

MCP exposes `match_offers` and `propose_delivery_run`. Run approval, pickup and delivery confirmation are operator actions only, not MCP or peer operations. Existing authenticated local dashboard/admin endpoints expose the same actions. Each node supports individual staff credentials with viewer, coordinator, approver and administrator roles. Driver-specific credentials and production identity/MFA remain deferred.

CLI (JSON timestamps are Unix milliseconds):

```sh
npm run federation -- harbor match-offers /absolute/path/query.json
npm run federation -- harbor propose-run /absolute/path/run.json
npm run federation -- harbor approve-run RUN_ID
npm run federation -- harbor pickup-run RUN_ID
npm run federation -- harbor deliver-run RUN_ID
npm run federation -- harbor cancel-run RUN_ID
```

Query shape: `{ "category": "prepared_meals", "quantity": 4, "zone": "Alameda", "from": 1800000000000, "until": 1800003600000 }`. Replace example times with the desired future window.

Run shape: `{ "key": "staff-run-001", "reservations": ["FOOD_RESERVATION_UUID", "TRANSPORT_RESERVATION_UUID"], "pickupAt": 1800000000000, "deliverBy": 1800003600000 }`. Use real local reservation UUIDs and future times. Reusing a key with different terms fails; repeating identical terms returns the same run. Within a requester node, a reservation cannot belong to two approved/active runs. Different requester nodes still rely on the supplier's authoritative capacity checks.

## Limits and next steps

This is a staff-reviewed grouping workflow, not a route optimizer, distance estimator or automatic dispatch service. It does not calculate stop order, travel time, refrigeration capacity or vehicle load. Zone and offer windows are the initial service-area/calendar representation; recurring calendars, detailed handling fields, itineraries signed by all participants, individual driver access, travel matrices and optimized multi-stop routes are deferred. Approved capacity is still expressed in the original units; quantities with unlike units are never summed into a fictional vehicle capacity.

No live tracking, private addresses, paid routing dependency, central server, broad peer discovery or blockchain was introduced. The waterfront illustration is not a navigable road network.

## Verification

`test/logistics.test.js` exercises real independent databases and signed in-process exchanges: matching filters, immutable retries, competing assignments, offline pickup, repeated handoff confirmation, missed deadlines, cancellation preserving stock, and approval requirements. Existing federation tests cover supplier capacity competition, signature validation and HTTP access controls. UI changes are syntax-checked; this update does not claim a browser or screen-reader audit or a new Codex Security scan.
