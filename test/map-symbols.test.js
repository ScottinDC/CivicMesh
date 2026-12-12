import test from 'node:test';
import assert from 'node:assert/strict';
import {symbolDefinitions,symbolNames,useSymbol,hubArtwork} from '../scripts/map-symbols.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
test('all updated user SVGs retain their imported bytes',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../docs/2026.11.15-map-symbol-import.json',import.meta.url)));
 assert.equal(manifest.files.length,54);
 for(const f of manifest.files)assert.equal(createHash('sha256').update(readFileSync(new URL('../design/alameda-map/symbols/'+f.file,import.meta.url))).digest('hex'),f.sha256);
});
test('symbol library embeds unique self-contained definitions with original viewBoxes',()=>{
 const defs=symbolDefinitions(),ids=[...defs.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 assert.equal(symbolNames.length,53);assert.doesNotMatch(defs,/<script|<foreignObject|(?:href|src)="https?:/i);assert.throws(()=>useSymbol('unknown',0,0,10));
 const manifest=JSON.parse(readFileSync(new URL('../docs/2026.11.15-map-symbol-import.json',import.meta.url)));
 for(const f of manifest.files.filter(f=>f.name!=='isometric-town-map'))assert.ok(defs.includes(`id="asset-${f.name}" viewBox="${f.viewBox}"`));
});
test('broad community artwork is distinct from services and geographic data',()=>{
 const svg=readFileSync(new URL('../design/alameda-map/alameda-island.svg',import.meta.url),'utf8');
 for(const name of ['cottage','trees','lot-lawn-fence','apartments','community-center','clinic','school','warehouse','bicycle-hub','cooling-warming-center'])assert.ok(svg.includes(`href="#asset-${name}"`),name);
 assert.equal(Object.keys(hubArtwork).length,6);assert.ok(Object.values(hubArtwork).every(n=>symbolNames.includes(n)));
 const ui=readFileSync(new URL('../design/alameda-map/neighborhood.js',import.meta.url),'utf8');assert.ok(ui.includes('building appearance does not indicate services'));
 assert.ok(!svg.includes('href="#hub-building"'));assert.ok(!svg.includes('asset-isometric-town-map'));
});
