import { hubs, hubAvailability } from './neighborhood-model.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};

export function createNeighborhood(root,{now}) {
  let state, selected='garden', mode='map', zoom=1;
  const intro=el('div',undefined,'atlas-heading');
  const title=el('div');title.append(el('p','A SMALL ISLAND. MANY HELPING HANDS.','eyebrow'),el('h2','Around the neighborhood'),el('p','Six fictional hubs, connected by community. Choose a place to see what it has shared.','muted'));
  const views=el('div',undefined,'atlas-switch');views.setAttribute('role','group');views.setAttribute('aria-label','Discovery view');
  const mapButton=el('button','Illustrated map'),listButton=el('button','Accessible list');mapButton.type=listButton.type='button';views.append(mapButton,listButton);intro.append(title,views);
  const note=el('p','Alameda shoreline and streets from OpenStreetMap · fictional hub locations and building icons · building appearance does not indicate services · not for navigation. Oakland partner shown in an inset.','atlas-note');
  note.id='atlas-note';
  const map=el('div',undefined,'atlas-map');map.setAttribute('role','group');map.setAttribute('aria-label','Six synthetic community hubs');map.setAttribute('aria-describedby','atlas-note');
  const toolbar=el('div',undefined,'atlas-zoom-controls');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Map zoom');
  const zoomOut=el('button','− Zoom out'),zoomIn=el('button','+ Zoom in'),reset=el('button','Whole island');
  const zoomStatus=el('span','100%');zoomStatus.setAttribute('aria-live','polite');
  for(const b of [zoomOut,zoomIn,reset])b.type='button';
  const neighborhood=el('select');neighborhood.setAttribute('aria-label','Zoom to neighborhood hub');
  neighborhood.append(el('option','Choose a neighborhood'));
  for(const hub of hubs){const option=el('option',hub.name);option.value=hub.id;neighborhood.append(option);}
  toolbar.append(zoomOut,zoomIn,reset,zoomStatus,neighborhood);
  const viewport=el('div',undefined,'atlas-viewport');viewport.tabIndex=0;viewport.setAttribute('role','region');viewport.setAttribute('aria-label','Scrollable neighborhood map. Use arrow keys to pan, or scroll with touch.');
  const canvas=el('div',undefined,'atlas-canvas zoom-1');viewport.append(canvas);map.append(toolbar,viewport);
  const art=el('img');art.src='./alameda-island.svg';art.alt='';art.width=1000;art.height=640;canvas.append(art);
  const markers=new Map();
  for(const [index,hub] of hubs.entries()){
    const b=el('button',undefined,`atlas-pin pin-${hub.id}`);b.type='button';b.setAttribute('aria-controls','atlas-cards');
    b.append(el('span',String(index+1),'atlas-number'),el('span',hub.short,'atlas-pin-name'));
    b.onclick=()=>select(hub.id,true);canvas.append(b);markers.set(hub.id,b);
  }
  function setZoom(next,hubId){
    const old=zoom;zoom=Math.max(1,Math.min(8,next));
    const cx=(viewport.scrollLeft+viewport.clientWidth/2)/old,cy=(viewport.scrollTop+viewport.clientHeight/2)/old;
    canvas.className=`atlas-canvas zoom-${zoom}`;
    zoomStatus.textContent=`${zoom*100}%`;zoomOut.disabled=zoom===1;zoomIn.disabled=zoom===8;
    const pin=hubId?markers.get(hubId):null;
    viewport.scrollLeft=(pin?pin.offsetLeft:cx*zoom)-viewport.clientWidth/2;
    viewport.scrollTop=(pin?pin.offsetTop:cy*zoom)-viewport.clientHeight/2;
  }
  zoomOut.disabled=true;
  zoomOut.onclick=()=>setZoom(zoom/2);zoomIn.onclick=()=>setZoom(zoom*2);
  reset.onclick=()=>{setZoom(1);neighborhood.selectedIndex=0;};
  neighborhood.onchange=()=>{if(markers.has(neighborhood.value)){setZoom(8,neighborhood.value);select(neighborhood.value);}};
  const attribution=el('p',undefined,'atlas-attribution');
  const credit=el('a','© OpenStreetMap contributors · ODbL 1.0');credit.href='https://www.openstreetmap.org/copyright';
  const source=el('a','Download map data');source.href='./alameda-geography.geojson';source.download='alameda-geography.geojson';
  attribution.append(credit,document.createTextNode(' · '),source,document.createTextNode(' · source snapshot 2026-11-13'));
  const cards=el('div',undefined,'atlas-cards');cards.id='atlas-cards';
  const guidance=el('p','Shared availability is a signed snapshot, not a live connection or guaranteed reservation. Refresh a peer before requesting; each owner approves its own commitments.','atlas-note');
  root.replaceChildren(intro,note,map,attribution,guidance,cards);
  function select(id,focus=false){
    selected=id;for(const [hub,b] of markers)b.setAttribute('aria-pressed',String(hub===id));
    for(const card of cards.children)card.hidden=mode==='map'&&card.dataset.hub!==selected;
    if(focus){const heading=cards.querySelector(`[data-hub="${id}"] h3`);heading?.focus();}
  }
  function view(next){mode=next;map.hidden=mode!=='map';mapButton.setAttribute('aria-pressed',String(mode==='map'));listButton.setAttribute('aria-pressed',String(mode==='list'));select(selected);}
  mapButton.onclick=()=>view('map');listButton.onclick=()=>view('list');
  function tick(){if(!state)return;for(const hub of hubs){const status=hubAvailability(state,hub.id,now());const pin=markers.get(hub.id);pin.dataset.status=status.kind;pin.setAttribute('aria-label',`${hub.name}: ${status.label}. Show offer card.`);const badge=cards.querySelector(`[data-hub="${hub.id}"] .atlas-status`);if(badge){badge.textContent=status.label;badge.dataset.status=status.kind;}}}
  return {
    update(next,makePeerCard){
      state=next;cards.replaceChildren();
      for(const [index,hub] of hubs.entries()){
        let card;
        if(hub.id!==state.node&&state.peers.includes(hub.id))card=makePeerCard(hub.id);
        else {card=el('article',undefined,'card');card.append(el('h3',hub.name));card.append(el('p',hub.id===state.node?'This is your organization. Review your local capacity under Incoming approvals.':'This hub is not in your node’s trusted peer list. Its offers cannot be requested.'));}
        card.dataset.hub=hub.id;card.classList.add('atlas-hub-card');const heading=card.querySelector('h3');heading.tabIndex=-1;
        const caption=el('p',`${String(index+1).padStart(2,'0')} / ${hub.service} · ${hub.place}`,'eyebrow');card.prepend(caption);
        const badge=el('p',undefined,'atlas-status');heading.after(badge);cards.append(card);
      }
      view(mode);tick();
    },tick,
    clear(){state=null;cards.replaceChildren();for(const b of markers.values()){b.removeAttribute('data-status');b.setAttribute('aria-label','Synthetic hub');}}
  };
}
