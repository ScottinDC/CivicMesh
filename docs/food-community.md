# CivicMesh Food · community pilot

Start the [persistent pair](food-network.md) with `npm run pilot:local`. The pair is for two organizations on one computer. Run `npm run pilot:food` for the disposable four-node exercise. Use synthetic records throughout the pilot.

## Discover partners and shared areas

In **Organization setup**, enter comma-separated codes such as `94501, Oakland:Fruitvale`. A five-digit ZIP becomes `ZIP:94501`. Use the saved code for inventory and demand. A colon separates a parent from a neighborhood. Spaces become underscores. Matching ignores case. A parent includes its children. Two sibling neighborhoods are distinct. This is a declared service hierarchy. There is no address lookup or inference from municipal boundaries.

Under **Community map and referrals**, an administrator can forward the organization's own signed HTTPS invitation to a trusted introducer. This authorizes that introducer to show it to its direct peers until expiry. Use a separate-host HTTPS endpoint for referrals. Loopback addresses work only on the originating computer. **Refresh community** retrieves approved points, upcoming harvests and opt-in referrals. An optional directory accepts a JSON array of up to 50 signed invitations for inspection without sending a request to the listed endpoints. Copy an individual invitation to **Partner directory**, verify its endpoint and fingerprint independently and accept it locally. A referral, directory entry or steward credential never connects a partner automatically.

Publish only an approved public meeting point. Each organization controls its own point. With points available the desk shows a north-up coordinate plot with a numbered list in place of the fictional map. Inventory comes from an independent signed stock refresh. Opening a map link shares those coordinates with OpenStreetMap. Refresh community and stock after changes. Cached results can remain visible on an open desk until refreshed. Withdrawal cannot retrieve copies another organization saved.

## Divide surplus among pantries

1. The donor records one private local lot. Each pantry shares a need with that donor. Include the maximum amount it can receive in a delivery and the deadline.
2. On the donor desk, check shared areas and needs for each pantry. Refresh these two-minute snapshots before dividing. The preview considers one eligible need per pantry, ordered by deadline then peer ID. Each portion fits the remaining lot, requested quantity and receiving capacity.
3. Review the preview. **Approve division** retires the original lot in one local transaction and creates separate offers visible to each designated pantry. A remainder becomes private stock. Already allocated lots, stale plans and previously assigned need IDs are rejected. A division is a stock change. Confirm the recipients first.
4. Each pantry refreshes donor stock and prepares its own request. Both organizations approve independently. Confirm actual quantities and exchange [signed receipts](food-network.md). Close or replace needs after a partial delivery. A division does not prove collection or delivery.

The automated example divides 100 kg of produce among three pantries as 40, 35 and 25 kg. Food measures produce in whole kilograms. The test checks independent approvals, audience isolation and final inventory.

## Harvest and transport

Choose **Harvests, volunteers and transport**. Enter site type, area, local start and end times, volunteer count and number of delivery parcels. The event is shared with trusted partners. Avoid home addresses and personal details. Cancel at the originating node. A cancellation leaves existing commitments for staff review.

Refresh providers' signed offers. The organizer can draft requests for Skills volunteer hours and Mobility parcel delivery covering the full event. The desk rounds each person's hours up and checks quantity, service overlap and time windows. Each request requires its own approval. Confirm actual drivers, vehicles, personnel, loading limits and handling separately. Harvest estimates never create inventory. Record what was collected using normal intake.

## Work through an interruption

The organization's node must remain reachable on its own computer. If a peer is offline, save a plan against a cached Food offer under **Offline requests**. The plan stays in the local SQLite store. Select **Recheck and draft** after reconnection. The node requests signed availability and compares the revision, area, resource, unit and remaining quantity. A failed connection leaves the plan intact. Review changed lots and discard or replace conflicting plans. Success creates an unapproved draft. Nothing is automatically reserved or replayed.

## Stewardship

See [release and verification procedures](stewardship.md) for optional organization credentials, distributing signed profiles and rollback. The network has no compulsory directory, territory owner or central inventory service.
