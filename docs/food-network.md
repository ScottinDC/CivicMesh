# CivicMesh Food network

## Who governs what

The nonprofit steward maintains the open-source applications, publishes versions and compatibility notes, and coordinates fixes. Each organization operates its own node, selects updates, controls its keys, chooses peers and approves commitments. No central inventory, sign-in service, exclusive territory or mandatory registry is required. An organization may operate several apps. Each app uses local grants and calls other apps when the workflow needs them.

The distribution model borrows peer redistribution from BitTorrent. Peers may mirror identical release archives and signatures, including over an independently operated torrent. CivicMesh uses signed direct HTTPS exchanges for operational data. It has no built-in torrent client, automatic installer or global replication of private records.

## Start a persistent pair

On macOS with Node 24 and OpenSSL installed, double-click **Start CivicMesh Food.command**. The launcher installs locked dependencies if missing. Alternatively run `npm ci --ignore-scripts` once, then `npm run pilot:local`. For a startup and connection check that exits, run `npm run pilot:local -- --check`.

Open [Garden](http://127.0.0.1:18761/) or [Pantry](http://127.0.0.1:18762/). Use the corresponding local credential in `data/food-pair/garden/initial-access.txt` or `data/food-pair/pantry/initial-access.txt`. Store it privately, remove the temporary copy after saving and manage access through the desk. Initial credentials expire in 30 days. See [staff recovery](staff-access.md). Keep the entire data directory private.

One process runs both organizations. Each has a separate database, signing key and staff roster. The two local HTTPS listeners use ports 18861 and 18862 with a dedicated local certificate valid for one year. Only the two configured local endpoints are supported. The browser uses loopback for local forms. Press Ctrl+C to stop. Reopening uses existing identities and never reconnects a deliberately removed partner. Both nodes must be new for automatic pairing.

## Practice a handoff

1. Garden serves Alameda and Oakland. Pantry serves Alameda and Berkeley. Additional nodes may serve any of these areas. ZIP and neighborhood codes can overlap through [explicit parent areas](food-community.md). In **Pantry needs and overlapping service areas**, Pantry shares a produce need addressed to Garden with a deadline and maximum quantity per delivery.
2. Garden checks Pantry. The check sends Garden's service codes directly to Pantry. The reply includes the intersection and needs addressed to Garden in that intersection. Refresh within two minutes. Withdrawn requests can remain visible until cache expiry.
3. A Garden administrator can enable **Community donations** and share the form URL and area code. The form accepts synthetic quantities, expiry and storage only. No names or contact details. Review the reference with the donor separately. Confirm actual receipt before creating private stock. Delete unsuitable submissions. Explicitly share available stock with Pantry.
4. Pantry refreshes Garden inventory and adds a volunteer shift. A rescue suggestion uses capacity, area, units, deadlines and a free 15-minute window. Check handling requirements independently. Draft one alternative, get approvals and assign the volunteer separately. Close fulfilled needs manually.
5. After receipt is verified, the pantry approver sends the counts and reason code. The supplier approves or disputes that revision. Check the decision at Pantry. For a dispute, reconcile privately, record a correction and send the next revision. Both nodes keep signed evidence for the latest exchange. The signed reservation and donor inventory remain unchanged.
6. Review the local rolling 30-day panel. Completion covers retained assignments scheduled during the window. Volunteer codes and distributed quantities count verified deliveries by delivery date. Shortages are current. The targets are pilot goals, not network-wide totals.

## Access and retention

Administrators can issue one-hour single-use local invitations to viewers, coordinators and approvers. Activate on the issuing desk. Revoke pending invitations there or disable activated staff through staff management. Restart cancels pending links. Volunteers use separate revocable assignment links.

Public intake starts closed. It allows 20 valid submissions per minute per node and a maximum queue of 100. Review the local queue before use. Administrator export includes pending submissions and own needs. Delete pending submissions individually or withdraw a need. Cleanup runs on startup and hourly. Offers awaiting review expire at their stated deadline or seven days, whichever comes first. New shifts age out one day after ending and new feedback after 30 days. These controls exclude historical commitments, audit records, downloaded copies and backups.

## Deploy on separate hosts

Use [the hosting guide](connected-food.md) to register each organization independently. Keep the rehearsal keys on the rehearsal computer. On each Linux host, install Node 24, the reviewed checkout with locked dependencies under `/opt/civicmesh`, and a dedicated unprivileged service user. Provide private writable data and backup directories. Use the [environment example](../examples/food-host/node.env.example) and [service template](../examples/food-host/civicmesh.service) with that host's actual addresses, paths and readable certificate files. Keep staff access on loopback. Exchange and independently verify new partner cards. Check the actual endpoints and physical devices before considering a live pilot.

## Verify mirrored updates

Use a separate offline Ed25519 release key managed by the steward. Distribute the public key fingerprint independently. The following example uses illustrative filenames and version numbers. Never distribute a signing key or include node data in a release.

```sh
node scripts/app-release.js sign food 1.0.0 food.tar.gz steward-private.pem food-release.json
node scripts/app-release.js verify food 1.0.0 food.tar.gz pinned-steward-public.pem food-release.json
```

The steward signs once. Mirrors distribute the archive and manifest. Operators choose the expected application and version independently, verify the archive, review changes and test a backup before installing. The command checks the signer, app, version and SHA-256 digest. It performs no installation. The desk separately supports [reviewed, data-only profile updates](stewardship.md). No real nonprofit signing identity ships in this repository.
