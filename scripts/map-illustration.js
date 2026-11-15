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
  const roads=segments.map(([a,b],index)=>({a,b,index,length:Math.hypot(b[0]-a[0],b[1]-a[1])})).sort((a,b)=>b.length-a.length||a.index-b.index);
  // Continuous frontage rows follow actual street segments on both sides.
  // Try a consistent lot size along each run before filling tighter streets.
  for(const radius of [5,3.2,2.1])for(const road of roads){
    const {a,b,length}=road;if(length<radius*2)continue;
    const ux=(b[0]-a[0])/length,uy=(b[1]-a[1])/length;
    const count=Math.floor(length/(Math.SQRT2*radius+.2));
    for(const depth of [0,1,2])for(const side of [-1,1])for(let slot=0;slot<count;slot++){
      const along=(slot+.5)*length/count,setback=radius+1.55+depth*(Math.SQRT2*radius+.2);
      const x=a[0]+ux*along-uy*setback*side,y=a[1]+uy*along+ux*setback*side,center=[x,y];
      if(!contains(boundary,center)||excluded.some(poly=>contains(poly,center)))continue;
      if(buildings.some(p=>Math.abs(p.x-x)<(p.radius+radius)/Math.SQRT2+.15&&Math.abs(p.y-y)<(p.radius+radius)/Math.SQRT2+.15))continue;
      if(segments.some(([c,d])=>distance(center,c,d)<radius+1.5))continue;
      if([boundary,...excluded].some(poly=>poly.some((p,i)=>distance(center,p,poly[(i+1)%poly.length])<radius+.1)))continue;
      buildings.push({x,y,radius,frontage:road.index,slot,side,setback,depth});
    }
  }
  buildings.sort((a,b)=>a.y-b.y||a.x-b.x);
  const priority=['school','clinic','warehouse','bicycle-hub','cooling-warming-center','community-center'];
  const types=[...priority,...symbolNames.filter(n=>!['block-vacant','lot-lawn-fence','trees','park',...priority].includes(n))];
  const homes=['cottage','house-gable','house-l-plan','rowhouse-brick','apartments','duplex'];
  const gardenLinks=[];
  for(const a of buildings){
    const b=buildings.find(b=>b.frontage===a.frontage&&b.side===a.side&&b.depth===a.depth&&b.radius===a.radius&&b.slot===a.slot+1);
    if(!b)continue;
    const width=a.radius*.8;
    const samples=Array.from({length:9},(_,i)=>[a.x+(b.x-a.x)*i/8,a.y+(b.y-a.y)*i/8]);
    if(samples.some(p=>!contains(boundary,p)||excluded.some(poly=>contains(poly,p))||segments.some(([c,d])=>distance(p,c,d)<width/2+1.5)))continue;
    gardenLinks.push(`<path data-shared-yard="true" d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#cbd2aa" stroke-opacity=".6" stroke-width="${width}" fill="none"/>`);
  }
  let civicIndex=0;
  const frontageTypes=new Map();
  for(const b of buildings)if(!frontageTypes.has(b.frontage))frontageTypes.set(b.frontage,b.frontage%7===0?types[civicIndex++%types.length]:homes[b.frontage%homes.length]);
  const svg=gardenLinks.join('\n')+buildings.map(({x,y,radius,frontage,slot},i)=>{
    const size=radius*Math.SQRT2;
    // All layers fit inside the existing tested clearance circle.
    const type=frontageTypes.get(frontage);
    return `<g data-illustrative-building="${i}" data-symbol="${type}">${useSymbol('lot-lawn-fence',x,y,size)}${useSymbol(type,x-size*.04,y-size*.03,size*.92)}${useSymbol('trees',x+size*.32,y+size*.12,size*.28)}</g>`;
  }).join('\n');
  return {svg,buildings,segments,boundary,excluded};
}
