// Small, deterministic local map projection. No routing or geographic discovery.
export function contains(ring,[x,y]) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
  }
  return inside;
}
export function makeProjection(ring) {
  const radians=Math.PI/180,angle=-10*radians;
  const raw=([lon,lat])=>{const east=(lon+122.28)*Math.cos(37.77*radians),north=lat-37.77;return [east*Math.cos(angle)+north*Math.sin(angle),.68*(east*Math.sin(angle)-north*Math.cos(angle))];};
  const points=ring.map(raw),minX=Math.min(...points.map(p=>p[0])),maxX=Math.max(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1])),maxY=Math.max(...points.map(p=>p[1]));
  const scale=Math.min(880/(maxX-minX),420/(maxY-minY));
  const tx=500-(maxX+minX)*scale/2,ty=355-(maxY+minY)*scale/2;
  return p=>{const [x,y]=raw(p);return [x*scale+tx,y*scale+ty];};
}
export const hubLocations=Object.freeze({
  wheels:[-122.323,37.786],harbor:[-122.30,37.784],garden:[-122.277,37.77],bridge:[-122.25,37.775],kitchen:[-122.23,37.756]
});
