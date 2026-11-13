# Alameda neighborhood map prototype

The independent organization desk now includes an original ink-and-muted-color isometric island illustration with six synthetic hub controls, selectable offer cards, and an **Accessible list** view. It is a schematic visual prototype, not GIS, a navigation tool or a directory of real services. Buildings, streets and hub positions are illustrative. Bay Farm is outside this first island composition. East Bay Mutual Aid remains an Oakland node and appears in a labeled inset; its existing zone is not changed.

## Try it

Use the existing independent-node setup in the README: `npm ci --ignore-scripts`, then `npm run federation:init` only if node directories do not already exist. Start the desired organization with `npm run node -- harbor` and open `http://127.0.0.1:8800`. Unlock with that node's operator token. Never reset node identities to refresh the map.

Under **Discover offers**, select a numbered hub. Its card shows the signed availability already cached by this node. Select **Refresh [organization]** to request a new snapshot from that trusted peer; that peer must be running to respond. No map-driven background polling or automatic discovery starts. Initial cards correctly show “Not refreshed” until a snapshot is obtained. The local organization card identifies your own node; local capacity remains under Incoming approvals.

Select an offer quantity and **Prepare draft**. This is the same existing draft/approval workflow: it does not reserve inventory or bypass either organization's approval. The map and list share the exact same card DOM and commands; switching views does not duplicate requests. **Accessible list** displays all six hub cards without requiring interpretation of the illustration.

## Independence and freshness

The illustration catalog contains only synthetic names, service descriptions and layout positions. It contains no provider credentials, real addresses, peer endpoints, quantities or operational data. The display uses this node's existing `/dashboard/api` state, trusted-peer list and verified signed availability. Each organization retains its database, keys, MCP entry point and reservation authority. There is no central map data server, shared inventory database or new API command.

Statuses distinguish your node, untrusted peers, missing snapshots, cached offers and expired snapshots. “Cached” is intentionally not “online”: a peer may go offline after signing. The browser updates expiry labels and disables stale draft actions using its existing server-adjusted clock, while the server independently enforces expiry and approval. The map never converts a cached offer into a commitment. It does not expose the private local offers of other nodes or publish Airtable preview data.

This first composition catalogs the six existing synthetic organizations. It is not a general peer-discovery UI. Adding real organizations, verified geography, address consent, routing or broader discovery needs separate work. Blockchain, operational provider writes and automatic publishing remain deferred.

## Accessibility and assets

Hub controls are native buttons with organization/status names, pressed states, visible focus and minimum 44-pixel targets. Keyboard activation moves focus to the selected card heading. The alternate list uses normal article headings and native forms. The illustration has an empty alt attribute in the interactive view because all actionable information is represented by HTML; the standalone SVG includes a title and description. Status is expressed in text, not only color. Small screens retain numbered buttons and the full accessible names/list. No animation is required.

The original `public/federation/alameda-island.svg` uses local vector shapes and system fonts, with no external tile service, tracking, map SDK, paid API, geolocation permission or added dependency. Labels and provider data are inserted using textContent. Existing CSP, Host, Origin and operator-token protections remain in place. Styling and behavior live in `neighborhood.css`, `neighborhood.js` and `neighborhood-model.js`.

## Verification

`npm run verify` passes 93 tests, including four new map regressions: six-node identity/inset integrity, unavailable/untrusted/expired state handling, real signed snapshots expiring after a peer goes offline without mutating local capacity, and self-contained SVG safety. Existing HTTP tests also verify all four map assets under the node's security headers. Existing reservation/outage tests remain unchanged and pass.

Manual in-app-browser checks used a disposable fixture with six separate node databases and signed in-process transport, not operational data: keyboard hub selection and heading focus, a draft from the selected Kitchen offer, all six list cards, lock/unlock recovery, expiry disabling draft actions, and a 390-pixel mobile viewport with no horizontal overflow and 44×44 hub targets. No browser console errors were observed. Temporary browser tab, listener and fixture databases were removed afterward. This is not a formal screen-reader/WCAG audit or a new Codex Security scan.
