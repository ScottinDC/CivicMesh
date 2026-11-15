// Conservative segment/axis-aligned parcel intersection (including its padding).
export function crossesParcel(a,b,parcel,padding=0){
 const half=parcel.size/2+padding;
 let low=0,high=1;
 for(let axis=0;axis<2;axis++){
  const origin=axis===0?parcel.x:parcel.y,d=b[axis]-a[axis];
  if(Math.abs(d)<1e-12){if(a[axis]<origin-half||a[axis]>origin+half)return false;continue;}
  let t0=(origin-half-a[axis])/d,t1=(origin+half-a[axis])/d;
  if(t0>t1)[t0,t1]=[t1,t0];low=Math.max(low,t0);high=Math.min(high,t1);if(low>high)return false;
 }
 return true;
}
