import test from 'node:test';
import assert from 'node:assert/strict';
import {createNeighborhood} from '../design/alameda-map/neighborhood.js';

// Minimal DOM adapter exercises event behavior without a runtime dependency.
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.dataset={};this.scrollLeft=0;this.scrollTop=0;this.clientWidth=1000;this.clientHeight=640;this.offsetLeft=400;this.offsetTop=300;this.classList={add:()=>{}};}
 append(...nodes){this.children.push(...nodes);for(const n of nodes)n.parent=this;}
 prepend(n){this.children.unshift(n);n.parent=this;}
 after(n){this.parent.append(n);}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attributes[k]=v;}
 removeAttribute(k){delete this.attributes[k];}
 focus(){this.focused=true;}
 querySelector(selector){return all(this).find(n=>selector==='h3'?n.tag==='h3':selector==='.atlas-status'?n.className==='atlas-status':false);}
}
const all=n=>n.children.flatMap(c=>[c,...all(c)]);
test('zoom limits, hub targeting, reset and accessible list remain usable',()=>{
 const previous=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag),createTextNode:text=>Object.assign(new Element('#text'),{textContent:text})};
 try{
  const root=new Element('root'),ui=createNeighborhood(root,{now:()=>0});
  ui.update({node:'harbor',peers:[],availability:[]},()=>{});
  const find=text=>all(root).find(n=>n.textContent===text);
  const canvas=all(root).find(n=>n.className==='atlas-canvas zoom-1');
  const viewport=all(root).find(n=>n.className==='atlas-viewport');
  const pins=all(canvas).filter(n=>n.className?.startsWith('atlas-pin '));assert.equal(pins.length,6);
  const plus=find('+ Zoom in'),minus=find('− Zoom out');assert.equal(minus.disabled,true);
  plus.onclick();assert.equal(canvas.className,'atlas-canvas zoom-2');
  assert.equal(viewport.scrollLeft,500);assert.equal(viewport.scrollTop,320);
  plus.onclick();plus.onclick();assert.equal(canvas.className,'atlas-canvas zoom-8');assert.equal(plus.disabled,true);
  const chooser=all(root).find(n=>n.tag==='select');chooser.value='east';chooser.onchange();
  assert.equal(pins.find(n=>n.className.includes('pin-east')).attributes['aria-pressed'],'true');
  const cards=all(root).find(n=>n.className==='atlas-cards');
  assert.equal(cards.children.filter(c=>!c.hidden).length,1);
  find('Accessible list').onclick();assert.equal(cards.children.filter(c=>!c.hidden).length,6);
  find('Illustrated map').onclick();assert.equal(cards.children.filter(c=>!c.hidden).length,1);
  find('Whole island').onclick();assert.equal(canvas.className,'atlas-canvas zoom-1');assert.equal(minus.disabled,true);
  assert.equal(viewport.tabIndex,0);assert.equal(pins.length,6);
 }finally{globalThis.document=previous;}
});
