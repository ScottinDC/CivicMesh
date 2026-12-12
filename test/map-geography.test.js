import {crossesParcel} from '../scripts/map-parcels.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildMap} from '../scripts/build-alameda-map.js';
import {contains,makeProjection,hubLocations} from '../scripts/map-geometry.js';
const base=new URL('../design/alameda-map/',import.meta.url);
const data=JSON.parse(readFileSync(new URL('alameda-geography.geojson',base)));
const ring=data.features.find(f=>f.properties.kind==='shoreline').geometry.coordinates[0];

test('source coastline closes around Alameda, excludes Oakland/Bay Farm, and retains major streets',()=>{
 assert.deepEqual(ring[0],ring.at(-1));assert.ok(ring.length>900);
 assert.equal(contains(ring,[-122.275,37.77]),true);
 assert.equal(contains(ring,[-122.29,37.80]),false);
 assert.equal(contains(ring,[-122.25,37.735]),false);
 const names=new Set(data.features.filter(f=>f.properties.kind==='street').map(f=>f.properties.name));
 for(const name of ['Webster Street','Central Avenue','Santa Clara Avenue','Park Street','Encinal Avenue','Otis Drive','Shore Line Drive'])assert.ok(names.has(name),name);
 assert.ok(data.features.filter(f=>f.properties.kind==='street').length>1000);
});
test('tilted projection is affine and uses the same coordinates for land, streets and synthetic hubs',()=>{
 const project=makeProjection(ring);const a=[-122.31,37.78],b=[-122.24,37.76],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
 const pa=project(a),pb=project(b),pm=project(mid);for(let i=0;i<2;i++)assert.ok(Math.abs(pm[i]-(pa[i]+pb[i])/2)<1e-8);
 const result=buildMap(data);
 for(const [id,coordinate] of Object.entries(hubLocations)){
  assert.ok(contains(ring,coordinate),id);const p=project(coordinate),position=result.positions[id];
  assert.ok(Math.abs(position.x*10-p[0])<.001);assert.ok(Math.abs(position.y*6.4-p[1])<.001);
 }
 for(const p of Object.values(result.positions))assert.ok(p.x>0&&p.x<100&&p.y>0&&p.y<100);
});
test('checked-in illustration and marker CSS rebuild exactly from licensed source data',()=>{
 const result=buildMap(data);assert.equal(readFileSync(new URL('alameda-island.svg',base),'utf8'),result.svg);assert.equal(readFileSync(new URL('map-positions.css',base),'utf8'),result.css);
 for(const f of data.features.filter(f=>f.properties.kind==='street'))assert.ok(result.svg.includes(`id="street-${f.properties.osmWayId}"`));
});
test('downloadable derived database carries provenance and excludes unrelated source tags',()=>{
 assert.equal(data.attribution,'© OpenStreetMap contributors');assert.equal(data.license,'https://opendatacommons.org/licenses/odbl/1-0/');assert.equal(data.retrievedOn,'2026-11-13');assert.equal(data.sources.length,7);
 for(const source of data.sources){assert.match(source.url,/^https:\/\/api\.openstreetmap\.org\/api\/0\.6\/map\?bbox=/);assert.match(source.sha256,/^[a-f0-9]{64}$/);}
 for(const f of data.features)for(const key of Object.keys(f.properties))assert.ok(['kind','name','class','osmWayId','osmWayIds'].includes(key));
 const view=readFileSync(new URL('neighborhood.js',base),'utf8');assert.ok(view.includes('https://www.openstreetmap.org/copyright'));assert.ok(view.includes('./alameda-geography.geojson'));assert.ok(view.includes('root.replaceChildren(intro,note,map,attribution,guidance,cards)'));
});

test('synthetic anchor placement keeps 44px mobile hit targets separate on a 250px map',()=>{
 const points=Object.entries(buildMap(data).positions).map(([id,p])=>({id,x:p.x*2.5,y:p.y*1.6}));
 for(const p of points){assert.ok(p.x>=22&&p.x<=228,p.id);assert.ok(p.y>=22&&p.y<=138,p.id);}
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)assert.ok(Math.abs(points[i].x-points[j].x)>=44||Math.abs(points[i].y-points[j].y)>=44,`${points[i].id} overlaps ${points[j].id}`);
});

test('illustrative buildings are deterministic and clear of roads and shoreline',()=>{
 const {illustration}=buildMap(data);
 assert.ok(illustration.buildings.length>100);
 for(const parcel of illustration.buildings){
  const {x,y,size}=parcel;
  for(const p of [[x,y],[x-size/2,y-size/2],[x+size/2,y-size/2],[x+size/2,y+size/2],[x-size/2,y+size/2]]){
   assert.ok(contains(illustration.boundary,p));assert.ok(illustration.excluded.every(poly=>!contains(poly,p)));
  }
  for(const [a,b] of illustration.segments)assert.equal(crossesParcel(a,b,parcel,1.5),false);
  for(const poly of [illustration.boundary,...illustration.excluded])for(let i=0;i<poly.length;i++)assert.equal(crossesParcel(poly[i],poly[(i+1)%poly.length],parcel,.1),false);
 }

});

test('adaptive lots include larger buildings without overlapping adjacent lots',()=>{
 const {buildings}=buildMap(data).illustration;
 assert.ok(buildings.some(b=>b.radius>=5));
 for(let i=0;i<buildings.length;i++)for(let j=i+1;j<buildings.length;j++){
  const a=buildings[i],b=buildings[j];assert.ok(Math.abs(a.x-b.x)+1e-8>=(a.radius+b.radius)/Math.SQRT2+.15||Math.abs(a.y-b.y)+1e-8>=(a.radius+b.radius)/Math.SQRT2+.15);
 }
});

test('neighborhood lots follow source street frontages with consistent setbacks',()=>{
 const {buildings,segments,svg}=buildMap(data).illustration;
 assert.ok(svg.includes('data-shared-yard'));
 for(const b of buildings){
  const [a,c]=segments[b.frontage],dx=c[0]-a[0],dy=c[1]-a[1],length=Math.hypot(dx,dy);
  const setback=Math.abs(dx*(b.y-a[1])-dy*(b.x-a[0]))/length;
  assert.ok(Math.abs(setback-b.setback)<1e-7);
 }
 assert.ok(buildings.some(a=>buildings.some(b=>b.frontage===a.frontage&&b.side===a.side&&b.depth===a.depth&&b.slot===a.slot+1)));
});
