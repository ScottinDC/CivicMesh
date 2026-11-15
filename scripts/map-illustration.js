import {crossesParcel} from './map-parcels.js';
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
  // Square parcels fit actual blocks more closely than circular clearance zones.
  for(const size of [10,7,4.5])for(const road of roads){
    const {a,b,length}=road;if(length<size)continue;
    const ux=(b[0]-a[0])/length,uy=(b[1]-a[1])/length;
    const spacing=(size+.18)/Math.max(Math.abs(ux),Math.abs(uy));
    const count=Math.floor(length/spacing);
    for(const depth of [0,1,2,3,.5,1.5,2.5])for(const phase of [0,.33,.66])for(const side of [-1,1])for(let slot=0;slot<count;slot++){
      const along=(slot+.5+phase)*length/count,setback=(size/2+1.5)*(Math.abs(ux)+Math.abs(uy))+.05+depth*spacing;
      const x=a[0]+ux*along-uy*setback*side,y=a[1]+uy*along+ux*setback*side,center=[x,y];
      const parcel={x,y,size,radius:size/Math.SQRT2,frontage:road.index,slot,side,setback,depth,phase};
      if(!contains(boundary,center)||excluded.some(poly=>contains(poly,center)))continue;
      if(buildings.some(p=>Math.abs(p.x-x)<(p.size+size)/2+.15&&Math.abs(p.y-y)<(p.size+size)/2+.15))continue;
      if(segments.some(([c,d])=>crossesParcel(c,d,parcel,1.5)))continue;
      if([boundary,...excluded].some(poly=>poly.some((p,i)=>crossesParcel(p,poly[(i+1)%poly.length],parcel,.1))))continue;
      buildings.push(parcel);
    }
  }
  buildings.sort((a,b)=>a.y-b.y||a.x-b.x);
  const priority=['school','clinic','warehouse','bicycle-hub','cooling-warming-center','community-center'];
  const types=[...priority,...symbolNames.filter(n=>!['block-vacant','lot-lawn-fence','trees','park',...priority].includes(n))];
  const homes=['cottage','house-gable','house-l-plan','rowhouse-brick','apartments','duplex'];
  const gardenLinks=[];
  for(const a of buildings){
    const b=buildings.find(b=>b.frontage===a.frontage&&b.side===a.side&&b.depth===a.depth&&b.phase===a.phase&&b.radius===a.radius&&b.slot===a.slot+1);
    if(!b)continue;
    const width=a.radius*.8;
    const samples=Array.from({length:9},(_,i)=>[a.x+(b.x-a.x)*i/8,a.y+(b.y-a.y)*i/8]);
    if(samples.some(p=>!contains(boundary,p)||excluded.some(poly=>contains(poly,p))||segments.some(([c,d])=>distance(p,c,d)<width/2+1.5)))continue;
    gardenLinks.push(`<path data-shared-yard="true" d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="#cbd2aa" stroke-opacity=".6" stroke-width="${width}" fill="none"/>`);
    for(const t of [.35,.65])gardenLinks.push(useSymbol('trees',a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,width*.55));
  }
  let civicIndex=0;
  const frontageTypes=new Map();
  for(const b of buildings)if(!frontageTypes.has(b.frontage))frontageTypes.set(b.frontage,b.frontage%7===0?types[civicIndex++%types.length]:homes[b.frontage%homes.length]);
  const civicPlaced=new Set();
  const svg=gardenLinks.join('\n')+buildings.map(({x,y,radius,frontage,slot},i)=>{
    const size=radius*Math.SQRT2;
    // All artwork stays within the tested rectangular parcel.
    const civic=frontage%7===0&&!civicPlaced.has(frontage);
    const type=civic?frontageTypes.get(frontage):homes[(frontage+slot*5+Math.floor(i/7))%homes.length];
    if(civic)civicPlaced.add(frontage);
    return `<g data-illustrative-building="${i}" data-symbol="${type}">${useSymbol('lot-lawn-fence',x,y,size)}${useSymbol(type,x,y-size*.01,size*.98)}${useSymbol('trees',x+size*.31,y+size*.25,size*.35)}${useSymbol('trees',x-size*.32,y+size*.26,size*.32)}</g>`;
  }).join('\n');
  return {svg,buildings,segments,boundary,excluded};
}
