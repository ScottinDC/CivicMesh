# Alameda neighborhood map prototype

The independent organization desk now includes an original ink-and-muted-color isometric island illustration with six synthetic hub controls, selectable offer cards, and an **Accessible list** view. Its shoreline and selected street layout now come from OpenStreetMap coordinates, rendered in a tilted illustrated projection. It is not a survey, navigation tool or directory of real services. Building icons and hub positions remain fictional. Bay Farm is outside this first island composition. East Bay Mutual Aid remains an Oakland node and appears in a labeled inset; its existing zone is not changed.

## Try it

Use the existing independent-node setup in the README: `npm ci --ignore-scripts`, then `npm run federation:init` only if node directories do not already exist. Start the desired organization with `npm run node -- harbor` and open `http://127.0.0.1:8800`. Unlock with that node's operator token. Never reset node identities to refresh the map.

Under **Discover offers**, select a numbered hub. Its card shows the signed availability already cached by this node. Select **Refresh [organization]** to request a new snapshot from that trusted peer; that peer must be running to respond. No map-driven background polling or automatic discovery starts. Initial cards correctly show “Not refreshed” until a snapshot is obtained. The local organization card identifies your own node; local capacity remains under Incoming approvals.

Select an offer quantity and **Prepare draft**. This is the same existing draft/approval workflow: it does not reserve inventory or bypass either organization's approval. The map and list share the exact same card DOM and commands; switching views does not duplicate requests. **Accessible list** displays all six hub cards without requiring interpretation of the illustration.

## Independence and freshness

The hub catalog contains synthetic names and service descriptions. Fictional geographic anchors generate the marker CSS through the same transform as the map. It contains no provider credentials, real addresses, peer endpoints, quantities or operational data. The display uses this node's existing `/dashboard/api` state, trusted-peer list and verified signed availability. Each organization retains its database, keys, MCP entry point and reservation authority. There is no central map data server, shared inventory database or new API command.

Statuses distinguish your node, untrusted peers, missing snapshots, cached offers and expired snapshots. “Cached” is intentionally not “online”: a peer may go offline after signing. The browser updates expiry labels and disables stale draft actions using its existing server-adjusted clock, while the server independently enforces expiry and approval. The map never converts a cached offer into a commitment. It does not expose the private local offers of other nodes or publish Airtable preview data.

This first composition catalogs the six existing synthetic organizations. It is not a general peer-discovery UI. Adding real organizations, address consent, routing or broader discovery needs separate work. Blockchain, operational provider writes and automatic publishing remain deferred.

## Accessibility and assets

Hub controls are native buttons with organization/status names, pressed states, visible focus and minimum 44-pixel targets. Keyboard activation moves focus to the selected card heading. The alternate list uses normal article headings and native forms. The illustration has an empty alt attribute in the interactive view because all actionable information is represented by HTML; the standalone SVG includes a title and description. Status is expressed in text, not only color. Small screens retain numbered buttons and the full accessible names/list. No animation is required.

The generated `public/federation/alameda-island.svg` uses OpenStreetMap shoreline/street geometry, original decorative vector symbols and system fonts, with no external tile service, tracking, map SDK, paid API, geolocation permission or added dependency. Labels and provider data are inserted using textContent. Existing CSP, Host, Origin and operator-token protections remain in place. Styling and behavior live in `neighborhood.css`, `neighborhood.js` and `neighborhood-model.js`; `map-positions.css` is generated from the geographic projection. Read the [source provenance, attribution, ODbL notice and offline rebuild instructions](map-data-notice.md). A readable source credit and data download link remain available in both map and list views.

## Verification

`npm run verify` passes 98 tests, including the original four map regressions: six-node identity/inset integrity, unavailable/untrusted/expired state handling, real signed snapshots expiring after a peer goes offline without mutating local capacity, and self-contained SVG safety. Five further geography regressions cover source coastline/street integrity, affine projection and hub alignment, reproducible assets, attribution/provenance, and non-overlapping mobile targets. Existing HTTP tests verify the map assets and downloadable GeoJSON under the node’s security headers. Existing reservation/outage tests remain unchanged and pass.

Manual in-app-browser checks used a disposable fixture with six separate node databases and signed in-process transport, not operational data: keyboard hub selection and heading focus, a draft from the selected Kitchen offer, all six list cards, lock/unlock recovery, expiry disabling draft actions, and a 390-pixel mobile viewport with no horizontal overflow and 44×44 hub targets. No browser console errors were observed. Temporary browser tab, listener and fixture databases were removed afterward. This is not a formal screen-reader/WCAG audit or a new Codex Security scan.

The geography rebuild was also checked in the in-app browser at desktop and 320px widths: six 44×44 targets without overlap, no page overflow, keyboard focus, both view switches, all six list cards, visible attribution/data link, and no console errors. Runtime nodes still fetch no third-party map assets.

### Reference-inspired architectural layer (2026-11-13)

The November 13 reference images guide the illustration treatment: warm cream land, pale sage water and planting, charcoal outlines, pitched roofs, fine roof hatching, muted brick accents, and small porch details. The reference photographs themselves (including their desk, tools, and branding) are not distributed or embedded.

`npm run map:build` now adds 325 deterministic decorative neighborhood buildings using `scripts/map-illustration.js`. Buildings are scaled to available clearance near streets; their visible silhouettes avoid source streets, parks, water polygons, and the shoreline. They are illustrative, not surveyed buildings or an accurate density inventory. At whole-island scale the details are intentionally small to preserve road legibility; this is a vector interpretation of the references, not a photorealistic reproduction.

The source GeoJSON, affine projection, six hub coordinates, accessible list and keyboard controls, attribution, and independent-node behavior are unchanged. No image-generation service, external map service, or runtime dependency was added. Regression coverage checks deterministic output and decorative-building clearance as well as existing geographic and mobile target checks.

### Zoomable neighborhoods

Use **Zoom in** / **Zoom out** for 1×, 2×, 4×, and 8× views. The neighborhood selector centers any of the six hubs at 8×, including the Oakland inset. **Whole island** restores the overview. Scroll or swipe within the map to pan; keyboard users can focus the map region and use arrow keys. Standard browser page zoom is not intercepted. The accessible list remains available independently of map zoom.

Art and hub anchors share a single enlarged canvas, while hub buttons retain their readable size and minimum 44px targets. Zoom uses local CSS classes and native scrolling, without inline styles, network calls, or new dependencies. Fenced yards, paths, small trees, windows and dormers enrich the decorative building layer. These details remain fictional and do not alter source geography or imply real addresses.

The zoom interaction regression uses a small DOM adapter to exercise zoom limits, neighborhood selection, overview reset and map/list switching. It does not substitute for real-browser touch, layout, or assistive-technology testing.

### Updated community-wide SVG artwork (2026-11-15)

The supplied Isometric Designs library now replaces procedural building icons. See [integration and service separation](2026.11.15-map-symbol-integration.md). Buildings represent visual forms, not offered services. Housing, care, mobility, learning, goods, resilience, community facilities and food artwork share the same geographic map and six independent hubs.

### Adaptive lot sizing (2026-11-15)

Neighborhood placement now samples available space more densely, fits larger lots first, and fills remaining gaps with smaller buildings. Building scale follows clearance from actual streets, shore and protected park/water polygons; adjacent lot envelopes do not overlap. A maximum lot size keeps oversized civic icons from dominating neighboring homes. Buildings occupy more of their lot than before. The layout remains illustrative rather than surveyed building footprints, and visual building types do not assert services.

### Street-frontage rows (2026-11-15)

Building centers now follow actual projected street segments with consistent setbacks on both sides, plus up to two interior rows where clearance allows. Related homes repeat along a frontage, with supplied fenced yards and trees and checked connecting garden strips. Rectangular artwork bounds permit tighter spacing than the previous circular packing rule. Streets and shoreline are unchanged; source-line setback and non-overlap tests cover the layout. Building silhouettes retain the supplied isometric orientation (they are not surveyed/rotated footprints). This replaces the adaptive free-space packing described above.

### Varied rectangular parcels (2026-11-15)

Replaced circular road clearance with conservative padded rectangle/segment intersection so larger square illustration parcels can fit safely along diagonal streets. Offset infill rows reduce gaps. House types vary within each frontage; civic facilities appear once per selected frontage rather than repeating along the whole row. Houses occupy almost the full symbol viewport, with two tree groups per lot and additional clusters in shared garden links. Original street/shoreline geometry and hub coordinates remain unchanged. Supplied building orientation is still fixed; placement is illustrative, not cadastral data. This supersedes the circular-clearance description above.
