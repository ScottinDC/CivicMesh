import {useSymbol,symbolNames} from './map-symbols.js';
import {contains} from './map-geometry.js';

// Illustrative buildings, not surveyed footprints. Clearance covers their full
// visible silhouette so roofs cannot obscure mapped streets or public spaces.
export function neighborhoodIllustration(data, project, ring) {
  const boundary=ring.map(project);
  const excluded=data.features.filter(f=>['park','water'].includes(f.properties.kind)).map(f=>f.geometry.coordinates[0].map(project));
  const segments=data.features.filter(f=>f.properties.kind==='street').flatMap(f=>{
    const points=f.geometry.coordinates.map(project);
    return points.slice(1).map((b,i)=>[points[i],b]);
  });
  const distance=(p,a,b)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy;
    const t=den?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den)):0;
    return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
  };
  const candidates=[];
  for(let y=165,row=0;y<535;y+=2,row++)for(let x=65+(row%2);x<940;x+=2){
    const center=[x,y];
    if(!contains(boundary,center)||excluded.some(poly=>contains(poly,center)))continue;
    const nearest=Math.min(...segments.map(([a,b])=>distance(center,a,b)));
    if(nearest>18)continue;
    let radius=Math.min(5.5,nearest-1.5);
    if(radius<1.8)continue;
    for(const poly of [boundary,...excluded])for(let i=0;i<poly.length;i++)radius=Math.min(radius,distance(center,poly[i],poly[(i+1)%poly.length])-.25);
    if(radius<1.8)continue;
    const samples=[center,...Array.from({length:16},(_,i)=>[x+radius*Math.cos(i*Math.PI/8),y+radius*Math.sin(i*Math.PI/8)])];
    if(samples.some(p=>!contains(boundary,p)||excluded.some(poly=>contains(poly,p))))continue;
    if(segments.some(([a,b])=>distance(center,a,b)<radius+1.5))continue;
    if(excluded.some(poly=>poly.some((b,i)=>distance(center,poly[(i+poly.length-1)%poly.length],b)<radius)))continue;
    const variant=(Math.round(x)+row)%3;
    candidates.push({x,y,radius,variant});
  }
  // Pack large lots first, then fill remaining street-side gaps with smaller homes.
  // Clearance circles prevent both overlapping artwork and obstruction of roads.
  candidates.sort((a,b)=>b.radius-a.radius||a.y-b.y||a.x-b.x);
  const buildings=[];
  for(const candidate of candidates){
    let radius=candidate.radius;
    for(const b of buildings)radius=Math.min(radius,Math.hypot(b.x-candidate.x,b.y-candidate.y)-b.radius-.15);
    if(radius<1.8)continue;
    buildings.push({...candidate,radius});
  }
  buildings.sort((a,b)=>a.y-b.y||a.x-b.x);
  const types=symbolNames.filter(n=>!['block-vacant','lot-lawn-fence','trees','park'].includes(n));
  const homes=['cottage','house-gable','house-l-plan','rowhouse-brick','apartments','duplex'];
  const svg=buildings.map(({x,y,radius},i)=>{
    const size=radius*Math.SQRT2;
    // All layers fit inside the existing tested clearance circle.
    const type=i%5<3?homes[i%homes.length]:types[i%types.length];
    return `<g data-illustrative-building="${i}" data-symbol="${type}">${useSymbol('lot-lawn-fence',x,y,size)}${useSymbol(type,x-size*.04,y-size*.03,size*.92)}${useSymbol('trees',x+size*.32,y+size*.12,size*.28)}</g>`;
  }).join('\n');
  return {svg,buildings,segments,boundary,excluded};
}
