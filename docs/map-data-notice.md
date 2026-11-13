# Map data attribution and license notice

**Map data © OpenStreetMap contributors.** OpenStreetMap data is made available under the **Open Database License (ODbL) 1.0**:

- Copyright, attribution and contributor information: https://www.openstreetmap.org/copyright
- License: https://opendatacommons.org/licenses/odbl/1-0/
- Full license text: https://opendatacommons.org/licenses/odbl/1-0/index.html

The derived database `public/federation/alameda-geography.geojson` is distributed under ODbL 1.0. It contains coordinates selected from OpenStreetMap, source way identifiers, download URLs, original-response SHA-256 hashes, and the retrieval date. It is directly downloadable through **Download map data** beside the dashboard map, including when list view is selected. Keep this notice and the dataset's attribution/license properties with redistributed data and comply with ODbL's applicable share-alike obligations.

`public/federation/alameda-island.svg` is a rendered work made from that database. Its visible credit and embedded metadata identify the source, license, retrieval date and local derived database. Keep the visible credit when sharing or exporting the illustration. The dashboard also displays a linked attribution notice outside the image, readable on small screens. This data license does not grant a new license over unrelated CivicMesh software.

Original CivicMesh styling, decorative building/tree symbols and synthetic hub placements are not claims about real organizations, structures or trees. OpenStreetMap contributors do not endorse CivicMesh. The map is not a survey, navigational chart, completeness guarantee or live service directory.

## Source and processing

Source: the official OpenStreetMap 0.6 map API, downloaded November 13, 2026 in seven bounded requests after larger requests exceeded the API's node limit. Exact request URLs and hashes are in the GeoJSON. No rendered map tiles, Google imagery, proprietary street data, or copied third-party cartography were used. Attempted Overpass requests failed and contributed no data.

The importer keeps `natural=coastline`, closed `natural=water` and `leisure=park` ways, plus these street classes: primary, secondary, tertiary, residential, unclassified, living_street and pedestrian. It joins coastline ways at shared OSM node IDs, requires a closed ring containing an Alameda reference point, and selects street/park/water features intersecting the island by vertex containment. It retains the source coordinates; the renderer clips features at the shoreline. Service roads, footpaths, runways, link roads, multipolygon-only water/park relations and mainland streets are not comprehensive in this view. This is an island street-layout illustration, not a routing database.

The resulting database has **934 coastline vertices from six source ways**, **1,323 street segments**, and **42 park/water polygons**, totaling **1,366 features**. Individual requests were made sequentially, so the retrieval date is a dated extract, not a transactionally atomic OSM snapshot. The source data may change after that date.

The renderer uses a local equirectangular approximation centered on Alameda, then a fixed -10° rotation and 0.68 vertical compression, uniformly scaled into the canvas. Streets and shoreline use that same affine transform; no road curves are straightened and no artificial shoreline closes a data gap. SVG coordinates are rounded to two decimal screen units. Building heights, paper texture, shadows and decorative trees provide the illustrated appearance. Five fictional geographic hub anchors use the same projection; the sixth stays in a clearly labeled Oakland inset.

## Rebuild and update

`npm run map:build` rebuilds the SVG and marker-position CSS **offline** from the checked-in GeoJSON. It makes no provider requests and needs no new dependencies. Tests compare the output byte-for-byte with the checked-in assets and verify source identifiers and marker alignment.

To update geography, download appropriately bounded OSM XML extracts following the provider's current usage limits, retaining complete coastline ways. The importer accepts `.osm` and `.osm.gz` files:

```sh
python3 scripts/import-alameda-osm.py --retrieved-on YYYY-MM-DD data/map-source/*.osm.gz
npm run map:build
npm run verify
```

Use the actual retrieval date, review the source changes and coverage, and update the dashboard's displayed source date and these counts before publishing. A newly downloaded extract need not match the old hashes; the checked-in derived database is the reproducible source for this release. Do not query map providers at dashboard runtime. Never treat synthetic anchor coordinates as real service addresses.
