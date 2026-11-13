import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {contains,makeProjection,hubLocations} from './map-geometry.js';
import {neighborhoodIllustration} from './map-illustration.js';
const base=new URL('../public/federation/',import.meta.url);
export function buildMap(data){
  const ring=data.features.find(f=>f.properties.kind==='shoreline').geometry.coordinates[0];
  if(ring.length<100||JSON.stringify(ring[0])!==JSON.stringify(ring.at(-1)))throw new Error('Closed source coastline required');
  const project=makeProjection(ring),fmt=n=>n.toFixed(2),escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const path=coords=>coords.map((p,i)=>(i?'L':'M')+project(p).map(fmt).join(' ')).join(' ');
  const land=path(ring)+'Z';
  const svg=[`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 640" role="img" aria-labelledby="title desc">
<title id="title">Alameda Island — shoreline and streets from OpenStreetMap</title>
<desc id="desc">Real mapped shoreline and selected streets in a tilted illustrated projection. Synthetic hub locations and decorative buildings are fictional. Not for navigation. Oakland partner shown in an inset.</desc>
<metadata>Map data © OpenStreetMap contributors. ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/ . Source snapshot ${escape(data.retrievedOn)}. Derived data: alameda-geography.geojson .</metadata>
<defs>
<pattern id="paper" width="13" height="17" patternUnits="userSpaceOnUse"><path d="M2 3h1m7 9h1M4 15h1" stroke="#766e51" stroke-opacity=".12" stroke-width=".8"/></pattern>
<pattern id="water" width="73" height="43" patternUnits="userSpaceOnUse"><path d="M8 22q9-5 19 0m7 0q8-4 16 0" fill="none" stroke="#638c8c" stroke-opacity=".22" stroke-width="1"/></pattern>
<g id="tree" stroke="#657151" stroke-width="1"><path d="M0 2v14"/><path d="M-8 0q-9-12 1-17 3-10 12-5 10 3 7 12 6 10-5 14z" fill="#b6c394"/><path d="M-6-8q2-6 6-5m1 12q6-3 5-8" fill="none" opacity=".5"/></g>
<g id="hub-building" stroke="#646653" stroke-width="1" stroke-linejoin="round"><path d="M0 0 25 12 45 2 20-11Z" fill="#b77e65"/><path d="M0 0v22l25 12V12Z" fill="#ecd6b3"/><path d="M25 12v22l20-10V2Z" fill="#c8c6ad"/><path d="m5 10 0 7m7-3v7m7-3v7m12-7v7m7-11v7" fill="none"/><path d="m-2 0 10-14 25 12-8 14Z" fill="#c8c5b8"/><path d="m8-14 13-1 25 17-13-4Z" fill="#b5b2a6"/><path d="m2-1 8-11m-3 13 8-11m-3 13 8-11m-3 13 8-11m-3 13 8-11" stroke-width=".6" fill="none"/><path d="m8 22 9 4v-9l-9-4z" fill="#a9b2a0"/><path d="m5 24 14 6 4-3-14-6z" fill="#e9dfc8"/></g>
<clipPath id="island-clip"><path d="${land}"/></clipPath>
</defs>
<rect width="1000" height="640" rx="16" fill="#e0e8de"/><rect width="1000" height="640" rx="16" fill="url(#water)"/>
<path d="${land}" transform="translate(0 7)" fill="#afbdab" stroke="#91a28e" stroke-width="1"/>
<path id="actual-shoreline" d="${land}" fill="#f2ead7" stroke="#67765f" stroke-width="1.6" stroke-linejoin="round"/>
<g clip-path="url(#island-clip)">`];
  for(const f of data.features.filter(f=>['park','water'].includes(f.properties.kind))){svg.push(`<path data-osm-way="${f.properties.osmWayId}" d="${path(f.geometry.coordinates[0])}Z" fill="${f.properties.kind==='park'?'#c7d0ac':'#c9dcd5'}" stroke="${f.properties.kind==='park'?'#99ab83':'#9eb7ac'}" stroke-width=".5"/>`);}
  const streets=data.features.filter(f=>f.properties.kind==='street');
  for(const f of streets){const major=['primary','secondary','tertiary'].includes(f.properties.class);svg.push(`<path id="street-${f.properties.osmWayId}" data-osm-way="${f.properties.osmWayId}" d="${path(f.geometry.coordinates)}" fill="none" stroke="#aaa68c" stroke-width="${major?4:2.25}" stroke-linecap="round" stroke-linejoin="round"/>`);}
  for(const f of streets){const major=['primary','secondary','tertiary'].includes(f.properties.class);svg.push(`<path d="${path(f.geometry.coordinates)}" fill="none" stroke="${major?'#fff8df':'#f8f4e3'}" stroke-width="${major?2.65:1.35}" stroke-linecap="round" stroke-linejoin="round"/>`);}
  const illustration=neighborhoodIllustration(data,project,ring);
  svg.push(illustration.svg);
  // Trees decorate real park areas; they are not a surveyed tree inventory.
  for(const f of data.features.filter(f=>f.properties.kind==='park')){
    const coords=f.geometry.coordinates[0];const center=coords.reduce((a,p)=>[a[0]+p[0]/coords.length,a[1]+p[1]/coords.length],[0,0]);
    if(contains(coords,center)&&contains(ring,center)){const [x,y]=project(center);svg.push(`<use href="#tree" transform="translate(${fmt(x)} ${fmt(y)}) scale(.5)"/>`);}
  }
  svg.push('</g>');
  // A few key roads are labeled from their longest source segment. Geometry is never straightened.
  const labels=['Webster Street','Central Avenue','Santa Clara Avenue','Encinal Avenue','Park Street','Broadway','Otis Drive','Shore Line Drive','Main Street','Atlantic Avenue'];
  const length=f=>f.geometry.coordinates.slice(1).reduce((sum,p,i)=>{const a=project(p),b=project(f.geometry.coordinates[i]);return sum+Math.hypot(a[0]-b[0],a[1]-b[1]);},0);
  for(const name of labels){const f=streets.filter(f=>f.properties.name===name&&f.geometry.coordinates.every(p=>contains(ring,p))).sort((a,b)=>length(b)-length(a))[0];if(!f)continue;const coords=f.geometry.coordinates;const p=project(coords[Math.floor(coords.length/2)]);svg.push(`<text x="${fmt(p[0]+4)}" y="${fmt(p[1]-4)}" font-family="Georgia,serif" font-size="8" fill="#4b5f50" stroke="#f8f3e3" stroke-width="2.3" paint-order="stroke">${escape(name)}</text>`);}
  const positions={east:{x:85,y:17}};
  for(const [id,coordinate] of Object.entries(hubLocations)){
    if(!contains(ring,coordinate))throw new Error(`Synthetic hub ${id} is outside the source island`);
    const [x,y]=project(coordinate);positions[id]={x:Number((x/10).toFixed(4)),y:Number((y/6.4).toFixed(4))};
    svg.push(`<use href="#hub-building" transform="translate(${fmt(x-15)} ${fmt(y-32)}) scale(.7)"/>`);
  }
  svg.push(`<g fill="#5c7069" font-family="Georgia,serif"><text x="375" y="112" font-size="17" letter-spacing="4">OAKLAND ESTUARY</text><text x="343" y="584" font-size="21" letter-spacing="5">SAN FRANCISCO BAY</text><text x="90" y="560" font-size="12" font-style="italic">Alameda Point</text><text x="810" y="549" font-size="12" font-style="italic">East End</text></g>
<g transform="translate(770 35)"><rect width="190" height="120" rx="9" fill="#f7f2df" stroke="#8b9178" stroke-dasharray="4 4"/><text x="18" y="25" font-family="Georgia,serif" font-size="17" fill="#586953">Oakland partner</text><text x="18" y="43" font-family="Georgia,serif" font-size="10" fill="#586953">Inset · fictional placement</text><use href="#hub-building" transform="translate(30 71) scale(.65)"/><use href="#tree" transform="translate(155 101) scale(.7)"/></g>
<g transform="translate(45 95)" stroke="#66745f"><path d="M18 40 12 9 2 25 12 21 24 24 12 9" fill="none"/><text x="6" y="0" fill="#66745f" stroke="none" font-family="Georgia,serif" font-size="14">N</text></g>
<rect width="1000" height="640" rx="16" fill="url(#paper)" pointer-events="none"/>
<text x="25" y="619" font-family="sans-serif" font-size="10" fill="#465b4a">Map data © OpenStreetMap contributors · openstreetmap.org/copyright · ODbL 1.0 · ${escape(data.retrievedOn)}</text>
</svg>`);
  const css='/* Generated from the same projection as alameda-island.svg. */\n'+Object.entries(positions).map(([id,p])=>`.pin-${id}{left:${p.x}%;top:${p.y}%}`).join('\n')+'\n';
  return {illustration,svg:svg.join('\n')+'\n',css,positions};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const data=JSON.parse(readFileSync(new URL('alameda-geography.geojson',base)));const result=buildMap(data);
 writeFileSync(new URL('alameda-island.svg',base),result.svg);writeFileSync(new URL('map-positions.css',base),result.css);
 console.log(`Rendered source shoreline, ${data.features.filter(f=>f.properties.kind==='street').length} street segments and five geographic synthetic anchors plus Oakland inset.`);
}
