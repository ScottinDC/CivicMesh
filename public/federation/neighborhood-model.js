import { offerUsable } from './dashboard-view.js';

// Illustration positions only: not coordinates, addresses, or a peer registry.
export const hubs = Object.freeze([
  {id:'harbor',name:'Harbor Pantry',short:'Harbor',service:'Pantry boxes',place:'West End · illustrative',x:23,y:61},
  {id:'garden',name:'Island Garden Collective',short:'Garden',service:'Produce & pantry',place:'Central island · illustrative',x:45,y:57},
  {id:'kitchen',name:'Community Table Kitchen',short:'Kitchen',service:'Prepared meals',place:'East End · illustrative',x:70,y:56},
  {id:'wheels',name:'Neighbor Wheels',short:'Wheels',service:'Transport support',place:'Alameda Point · illustrative',x:16,y:38},
  {id:'bridge',name:'Bridge Food Hub',short:'Bridge',service:'Storage & pantry',place:'Estuary side · illustrative',x:56,y:35},
  {id:'east',name:'East Bay Mutual Aid',short:'East Bay',service:'Pantry boxes',place:'Oakland partner · inset',x:85,y:18}
].map(Object.freeze));

export function hubAvailability(state,id,now) {
  if(id===state.node)return {kind:'local',label:'Your node',count:null};
  if(!state.peers.includes(id))return {kind:'untrusted',label:'Not a trusted peer',count:0};
  const snapshot=state.availability.find(s=>s.owner===id);
  if(!snapshot)return {kind:'unknown',label:'Not refreshed',count:0};
  if(!snapshot.trusted)return {kind:'untrusted',label:'Not trusted',count:0};
  if(snapshot.validUntil<=now)return {kind:'stale',label:'Expired · refresh needed',count:0};
  const count=snapshot.offers.filter(o=>offerUsable(snapshot,o,now)).length;
  return {kind:'cached',label:count?`${count} cached offer${count===1?'':'s'}`:'No usable cached offers',count};
}
