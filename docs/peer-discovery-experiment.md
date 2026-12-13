# Peer discovery experiment

**Status:** peer-card issuance and inspection are implemented for manual introductions. No public DHT, automatic trust, relay service or NAT traversal is implemented. The [app contract and profiles](app-developer-kit.md) can be tested without this experiment.

## Goal and boundary

An organization should be able to meet and verify a peer without registering with a mandatory central directory. Its node remains the authority for its own signing key, offers, approvals, reservations and history. A self-signed peer card can carry an endpoint and prove control of its included public key. It cannot prove who operates that key. The receiving organization must verify the fingerprint through a separate trusted channel and choose whether to pin it.

BitTorrent's [BEP 5](https://www.bittorrent.org/beps/bep_0005.html) is an analogy for locating peers without one tracker. CivicMesh's peer discovery must preserve consent and must not broadcast private inventories, resident data or sensitive partner relationships into a public DHT.

## Separate test sequence

1. Exchange two fresh peer cards by file or another participant-chosen channel. Inspect signatures, expiry and key fingerprints, then manually pin each key. Demonstrate signed availability and a reservation without any directory service.
2. Forward the same card through a third node. Verify that forwarding changes neither the card nor its trust status. An unpinned node must not fetch availability or accept commitments from the introduced peer.
3. Replay an expired card, substitute its endpoint or key, and present conflicting cards for one node ID. Reject expiry and tampering; flag conflicts for human resolution.
4. Simulate an offline peer and later reconnection. Existing reservation IDs and signed owner status must remain authoritative; discovery must never create a replacement commitment automatically.
5. Only after those tests, prototype an optional relay that forwards opaque, audience-bound signed envelopes and never stores private records or decides approvals. Direct communication must still work when the relay is absent.

Success means two independently operated nodes can discover and verify one another, share only authorized short-lived availability, complete the existing approval flow, and recover from an outage without relying on one service's availability. Metrics should include setup steps, failed introductions, stale-card handling and privacy exposure, not only network latency.
