import {fingerprint} from './protocol.js';
import {previewFileImport,applyFileImport} from './file-import.js';
import food from '../../profiles/food.json' with {type:'json'};

export async function googleRows(env,request=fetch){
  const id=env.CIVICMESH_SHEET_ID,token=env.CIVICMESH_SHEET_TOKEN;
  if(!id||!/^[A-Za-z0-9_-]{10,150}$/.test(id)||!token)throw Error('Configure a Sheets ID and read-only access token');
  const response=await request('https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values/Food!A1:G102?majorDimension=ROWS',{
    method:'GET',headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok){await response.body?.cancel();throw Error('Sheets read failed');}
  let size=0;const chunks=[];
  for await(const chunk of response.body){
    if((size+=chunk.length)>131072)throw Error('Sheet too large');
    chunks.push(chunk);
  }
  const {values}=JSON.parse(Buffer.concat(chunks));
  if(!Array.isArray(values)||values.length>101||JSON.stringify(values[0])!==JSON.stringify(
    ['id','category','unit','quantity','zone','availableFrom','availableUntil']))throw Error('Check Food sheet header and row count');
  return values.slice(1).map(row=>{
    if(!Array.isArray(row)||row.length!==7||!/^\d+$/.test(row[3]))throw Error('Incomplete Food sheet row');
    const [id,category,unit,count,zone,availableFrom,availableUntil]=row;
    return {id,category,unit,quantity:Number(count),zone,availableFrom,availableUntil};
  });
}

// Re-read before applying. Bind approval to the normalized rows, source, local changes and prior revision.
export function liveReview(node,provider,rows,approval){
  if(!Array.isArray(rows)||!rows.length||rows.length>100)throw Error('Expected 1–100 complete food rows');
  const system='live-'+provider;
  const offers=rows.map(({id,category,quantity,unit,zone,availableFrom,availableUntil})=>{
    if(!food.resources.some(r=>r.category===category&&r.unit===unit)||!availableFrom.endsWith('Z')||!availableUntil.endsWith('Z'))
      throw Error('Check Food units and UTC timestamps');
    return {sourceId:id,category,unit,quantity,zone,availableFrom:Date.parse(availableFrom),availableUntil:Date.parse(availableUntil),
      visibility:'private',audience:{peers:[],groups:[]}};
  }).sort((a,b)=>a.sourceId.localeCompare(b.sourceId));
  const previous=node.store.get('source_exports',system);
  const source={system,revision:(previous?.revision??0)+1,observedAt:node.clock()};
  const snapshot={format:'civicmesh-offers/1',owner:node.id,source,offers};
  const plan=previewFileImport(node,snapshot);
  const review=fingerprint([node.id,system,source.revision,offers,plan.changes]);
  const changed=plan.changes.some(c=>c.action!=='refresh'&&!(c.action==='withdraw'&&node.store.get('offers',c.id)?.sourceStatus==='withdrawn'));
  if(approval){
    if(approval!==review)throw Error('Inventory changed. Review again.');
    return applyFileImport(node,snapshot,plan.fingerprint);
  }
  return {review,changed,offers,changes:plan.changes};
}
