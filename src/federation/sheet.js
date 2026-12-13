import {readFileSync,statSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fingerprint} from './protocol.js';
import {previewFileImport,applyFileImport} from './file-import.js';
import food from '../../profiles/food.json' with {type:'json'};

export function sheet(node,config,approved){
  const path=join(dirname(config.database),'food.csv');
  const info=statSync(path,{throwIfNoEntry:false});
  if(!info && !approved) return {missing:true};
  if(!info?.isFile()||info.size>65536) throw Error('Check food.csv size and location');
  const [header,...lines]=readFileSync(path,'utf8').trim().split(/\r?\n/);
  if(header!=='reference,category,quantity,zone,from,until,peer'||lines.length>100)
    throw Error('Check food.csv header or row count');
  const offers=lines.map((line,i)=>{
    const fields=line.split(',').map(x=>x.trim());
    const [sourceId,category,count,zone,from,until,peer]=fields;
    const resource=food.resources.find(r=>r.category===category);
    if(fields.length!==7||!resource||!/^\d+$/.test(count)||![from,until].every(t=>t.endsWith('Z'))||
        (peer&&!Object.hasOwn(node.peers,peer))) throw Error('Check food.csv line '+(i+2));
    return {sourceId,category,unit:resource.unit,quantity:Number(count),zone,availableFrom:Date.parse(from),
      availableUntil:Date.parse(until),visibility:peer?'network':'private',audience:{peers:peer?[peer]:[],groups:[]}};
  });
  const revision=Math.floor(info.mtimeMs);
  const snapshot={format:'civicmesh-offers/1',owner:node.id,source:{system:'food-sheet',revision,observedAt:revision},offers};
  const preview=previewFileImport(node,snapshot);
  const review=fingerprint(preview);
  if(approved){
    if(review!==approved) throw Error('Sheet or allocation changed. Review again.');
    return applyFileImport(node,snapshot,preview.fingerprint);
  }
  return {...preview,review,offers};
}
