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
  const svg=buildings.map(({x,y,variant,scale},i)=>`<g data-illustrative-building="${i}" transform="translate(${x} ${y}) scale(${scale})" stroke="#686458" stroke-width=".35" stroke-linejoin="round">
<path data-yard="true" d="m-5-2 5-3 5 5-4 5-6-3z" fill="#cbd2aa" stroke="#a4ad8d" stroke-width=".2"/>
<path d="m-4 3 4 1 3-2M-4 2v1.5m1-.9v1.2m1-.8v1.2m1-.8v1.2" fill="none" stroke="#8b8973" stroke-width=".18"/>
<path d="m1 3 2 1-2 1-2-1z" fill="#e8dfc7" stroke="none"/>
<g transform="translate(-.5 -.5) scale(.75)">
<path d="m-4 2 7-2 4 3-7 2z" fill="#827964" opacity=".15" stroke="none"/>
<path d="m-4-1 5 2v4l-5-2z" fill="${variant===1?'#c99b83':'#eee3ca'}"/>
<path d="m1 1 3-2v4L1 5z" fill="#c7c3ac"/>
<path d="m-5-1 2-4 5 2-1 4z" fill="#d0cec2"/><path d="m2-3 3 2-4 2z" fill="#aaa99c"/>
<path d="m-3.8-.7 1.5-3m-.1 3.5 1.4-3m-.1 3.6 1.3-3M-3 1v1.1m1-.5v1.1M2 1v1.2" fill="none"/>
<path d="m-3.2 .6 .7 .3v1l-.7-.3zM-1.8 1.1l.7.3v1l-.7-.3zM2 .9l.8-.5v1.1l-.8.5z" fill="#879e99" stroke-width=".15"/>
${variant===1?'<path d="m-1-2 1-1 1 1v1l-2-.6z" fill="#eee5d0"/><path d="m-.6-2 .7.2v.5l-.7-.2z" fill="#849991"/>':''}
${variant===2?'<path d="m-3 3 2 .7v1l-2-.7z" fill="#f3ead6"/>':''}
</g>
<g data-yard-tree="true" transform="translate(3 -1)" stroke="#7b8663" stroke-width=".18"><path d="M0 0v2"/><path d="M-1.4 0q-1-1.2 0-2 .1-1.3 1.3-1 1-.6 1.5.4 1.3.4.7 1.5.4 1.1-.8 1.3z" fill="${variant===1?'#b5c397':'#c4ce9e'}"/><path d="M-.8-1q.4-.6 1-.6m0 1q.7 0 .8-.5" fill="none"/></g>
${variant===0?'<path d="m-3 3 .6.2m.4-.6 .6.2" stroke="#b68b77" stroke-width=".5"/>':''}
</g>`).join('\n');
  return {svg,buildings,segments,boundary,excluded};
}
