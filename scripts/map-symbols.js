import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('../docs/2026.11.15-map-symbol-import.json',import.meta.url),'utf8'));
const catalog=manifest.files.filter(f=>f.name!=='isometric-town-map');
export const symbolNames=catalog.map(f=>f.name);
// Visual choices only: never infer an organization's offered services from its art.
export const hubArtwork={wheels:'community-center',harbor:'house-gable',garden:'meeting-space',bridge:'library',kitchen:'town-hall',east:'recreation-center'};
// Checked-in art only; no runtime uploads or external asset references.
export function symbolDefinitions(){return symbolNames.map(name=>{
  const source=readFileSync(new URL(`../design/alameda-map/symbols/${catalog.find(f=>f.name===name).file}`,import.meta.url),'utf8');
 if(/<!|<\?|\bon\w+\s*=|(?:href|src)\s*=|url\s*\(|<\/?(?!svg\b|g\b|path\b|circle\b)[a-z]/i.test(source))throw new Error(`Unsupported SVG content: ${name}`);
 const view=source.match(/viewBox="([^"]+)"/)?.[1];
 if(!view||view.split(/\s+/).length!==4||!view.split(/\s+/).every(v=>Number.isFinite(Number(v))))throw new Error(`Invalid viewBox: ${name}`);
 const body=source.replace(/^\s*<svg\b[^>]*>/,'').replace(/<\/svg>\s*$/,'').replace(/\bid="([^"]+)"/g,(_,id)=>`id="asset-${name}-${id}"`);
 return `<symbol id="asset-${name}" viewBox="${view}">${body}</symbol>`;
}).join('\n');}
export function useSymbol(name,x,y,size){if(!symbolNames.includes(name))throw new Error('Unknown map symbol');return `<use href="#asset-${name}" x="${(x-size/2).toFixed(3)}" y="${(y-size/2).toFixed(3)}" width="${size.toFixed(3)}" height="${size.toFixed(3)}"/>`;}
