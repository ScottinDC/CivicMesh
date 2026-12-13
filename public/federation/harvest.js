// Geographic hierarchy is explicit. ZIP:94501:West and ZIP:94501:East
// share a parent but neither neighborhood includes its sibling.
export function areaKey(value){
  return value.trim().replace(/^(?:zip:)?(\d{5})(?=:|$)/i,'ZIP:$1').replace(/\s+/g,'_').toLowerCase();
}
export function overlap(a,b){
  const x=areaKey(a),y=areaKey(b);
  return x===y||x.startsWith(y+':')||y.startsWith(x+':');
}
export function allocation(lot,feeds,now){
  let left=lot.remaining;
  const seen=new Set(),rows=[];
  const options=feeds.filter(f=>f.until>now).flatMap(f=>f.needs.map(n=>({...n,peer:f.id})))
    .filter(n=>n.category===lot.category&&overlap(n.zone,lot.zone)&&Math.min(n.deadline,lot.availableUntil)>Math.max(now,lot.availableFrom))
    .sort((a,b)=>a.deadline-b.deadline||a.peer.localeCompare(b.peer)||a.id.localeCompare(b.id));
  for(const n of options){
    if(seen.has(n.peer)||left<=0)continue;
    const quantity=Math.min(n.quantity,n.capacity,left);
    rows.push({peer:n.peer,need:n.id,quantity,until:Math.min(lot.availableUntil,n.deadline)});
    left-=quantity;seen.add(n.peer);
  }
  return rows;
}
export function crew(event,snapshots,now){
  const candidates=snapshots.filter(s=>s.trusted&&!s.stale&&s.validUntil>now)
    .flatMap(s=>s.offers.filter(o=>overlap(event.zone,o.zone)&&o.availableFrom<=event.start&&o.availableUntil>=event.end&&o.remaining>0)
      .map(o=>({...o,peer:s.owner,validUntil:s.validUntil})));
  const required=[['skills:time','hour',Math.ceil((event.end-event.start)/3600000)*event.people],
    ['mobility:delivery','parcel',event.parcels]];
  return required.map(([category,unit,quantity])=>{
    const offer=candidates.filter(o=>o.category===category&&o.unit===unit&&o.remaining>=quantity)
      .sort((a,b)=>a.availableUntil-b.availableUntil)[0];
    return {offer,category,unit,quantity};
  });
}
