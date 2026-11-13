const $=id=>document.getElementById(id);
const fields=['category','unit','zone','quantity','availableFrom','availableUntil'];
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
export async function renderAirtable({api,notice,isCurrent}){
 const state=await api({action:'airtable-status'});if(!isCurrent())return;
 const root=$('airtable-controls');root.replaceChildren();$('airtable-mapping').replaceChildren();$('airtable-preview').replaceChildren();
 root.append(el('p',!state.configured?'Administrator setup required: register an Airtable OAuth integration for this node.':state.connected?'Connected with read-only access.':state.status==='reconnect-required'?'Access unavailable. Reconnect Airtable.':'Not connected.'));
 const action=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch{if(isCurrent())notice('Airtable action failed. Check access and try again.',true);}finally{b.disabled=false;}};return b;};
 if(!state.configured)return;
 root.append(action(state.connected?'Reconnect Airtable':'Connect Airtable',async()=>{const r=await api({action:'airtable-connect'});if(isCurrent()){const u=new URL(r.url);if(u.origin!=='https://airtable.com'||u.pathname!=='/oauth2/v1/authorize')throw new Error();window.location.assign(u.href);}}));
 const revoke=el('a','Manage provider access in Airtable');revoke.href='https://airtable.com/account';root.append(revoke);
 if(!state.connected)return;
 root.append(action('Disconnect from this node',async()=>{await api({action:'airtable-disconnect'});if(isCurrent()){await renderAirtable({api,notice,isCurrent});notice('Local credentials removed. Revoke this integration in Airtable as well to end the provider grant.');}}));
 root.append(action('Choose inventory fields',async()=>{
  const bases=await api({action:'airtable-bases'});if(!isCurrent())return;
  const container=$('airtable-mapping');container.replaceChildren();
  const select=(label,options)=>{const l=el('label',label),s=el('select');s.required=true;s.append(new Option('Choose…',''));for(const o of options)s.append(new Option(o.name,o.id));l.append(s);return {l,s};};
  const base=select('Inventory base',bases),tablesRoot=el('div');container.append(base.l,tablesRoot);
  let selection=0;
  base.s.onchange=async()=>{const revision=++selection;tablesRoot.replaceChildren();if(!base.s.value)return;try{
   const tables=await api({action:'airtable-tables',baseId:base.s.value});if(!isCurrent()||revision!==selection)return;
   const table=select('Inventory table',tables),mapRoot=el('div');tablesRoot.append(table.l,mapRoot);
   table.s.onchange=()=>{mapRoot.replaceChildren();const t=tables.find(t=>t.id===table.s.value);if(!t)return;const form=el('form'),inputs={};
    for(const name of fields){const f=select(name,t.fields);inputs[name]=f.s;const match=t.fields.find(f=>f.name===name);if(match)f.s.value=match.id;form.append(f.l);}
    const save=el('button','Save approved fields');form.append(save);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await api({action:'airtable-configure',mapping:{baseId:base.s.value,tableId:table.s.value,fields:Object.fromEntries(fields.map(f=>[f,inputs[f].value]))}});if(isCurrent()){await renderAirtable({api,notice,isCurrent});notice('Inventory fields saved. Preview before using the data.');}}catch{if(isCurrent())notice('Could not save fields. Select six different fields from this table.',true);}finally{save.disabled=false;}};mapRoot.append(form);};
  }catch{if(isCurrent())notice('Could not list tables. Check Airtable access.',true);}};
 }));
 if(state.mapping){root.append(el('p','Six inventory fields selected. Previews stay on this node.'));root.append(action('Preview inventory',async()=>{const result=await api({action:'airtable-preview'});if(!isCurrent())return;const box=$('airtable-preview');box.replaceChildren(el('p',`${result.rows.length} ${result.rows.length===1?'row':'rows'} · preview only · not reservable inventory`));const table=el('table'),head=el('tr');for(const f of fields)head.append(el('th',f));table.append(head);for(const row of result.rows){const tr=el('tr');for(const f of fields)tr.append(el('td',String(row[f])));table.append(tr);}box.append(table);}));}
}
