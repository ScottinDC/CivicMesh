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
  const buildings=[];
  for(let y=165,row=0;y<535;y+=5,row++)for(let x=65+(row%2)*3;x<940;x+=6){
    const center=[x,y];
    const nearest=Math.min(...segments.map(([a,b])=>distance(center,a,b)));
    if(nearest>11)continue;
    const scale=nearest>5.6?.55:.35,radius=6.4*scale;
    const samples=[center,...Array.from({length:16},(_,i)=>[x+radius*Math.cos(i*Math.PI/8),y+radius*Math.sin(i*Math.PI/8)])];
    if(samples.some(p=>!contains(boundary,p)||excluded.some(poly=>contains(poly,p))))continue;
    if(segments.some(([a,b])=>distance(center,a,b)<radius+1.5))continue;
    if(excluded.some(poly=>poly.some((b,i)=>distance(center,poly[(i+poly.length-1)%poly.length],b)<radius)))continue;
    const variant=(Math.round(x)+row)%3;
    buildings.push({x,y,radius,variant,scale});
  }
  const types=symbolNames.filter(n=>!['block-vacant','lot-lawn-fence','trees','park'].includes(n));
  const homes=['cottage','house-gable','house-l-plan','rowhouse-brick','apartments','duplex'];
  const svg=buildings.map(({x,y,radius},i)=>{
    const size=radius*Math.SQRT2;
    // All layers fit inside the existing tested clearance circle.
    const type=i%5<3?homes[i%homes.length]:types[i%types.length];
    return `<g data-illustrative-building="${i}" data-symbol="${type}">${useSymbol('lot-lawn-fence',x,y,size)}${useSymbol(type,x-size*.12,y-size*.08,size*.77)}${useSymbol('trees',x+size*.28,y-size*.15,size*.36)}</g>`;
  }).join('\n');
  return {svg,buildings,segments,boundary,excluded};
}
