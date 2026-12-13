const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
export async function renderStaff({api,notice,isCurrent,allowed,onCredential,invites}){
 const root=document.getElementById('staff-controls');root.replaceChildren();document.getElementById('staff-section').hidden=!allowed;
 if(!allowed)return;
 const accounts=await api({action:'staff-list'});if(!isCurrent())return;
 const roles=['viewer','coordinator','approver','administrator'];
 function roleSelect(value='viewer'){const s=el('select');for(const role of roles){const o=el('option',role);o.value=role;s.append(o);}s.value=value;s.setAttribute('aria-label','Staff role');return s;}
 const secret=el('div');secret.setAttribute('role','status');
 const showCredential=result=>{secret.replaceChildren();if(result.credential){secret.append(el('p','Save this individual credential securely now. It is shown only in this response and expires in 30 days.'));const value=el('input');value.readOnly=true;value.type='password';value.value=result.credential;value.autocomplete='off';value.setAttribute('aria-label','New staff credential');const reveal=el('button','Show credential');reveal.type='button';reveal.onclick=()=>{value.type=value.type==='password'?'text':'password';};secret.append(value,reveal);}};
 let working=false;
 async function act(command){
  if(working)return;
  working=true;
  try{
   const result=await api(command);
   if(!isCurrent())return;
   const own=onCredential(result);
   if(!own)await renderStaff({api,notice,isCurrent,allowed,onCredential,invites});
   // Lock or account switching may occur while the staff list is refreshing.
   // The nested renderer's stale return must also stop this credential response.
   if(!isCurrent())return;
   const current=document.getElementById('staff-controls');
   showCredential(result);current.append(secret);
   notice('Staff account updated. Role changes and rotation replace the credential.');
  }catch(e){if(isCurrent())notice(e.message,true);}
  finally{working=false;}
 }

 const form=el('form'),name=el('input'),role=roleSelect();name.required=true;name.minLength=2;name.maxLength=80;const label=el('label','Staff name');label.append(name);form.append(label,role,el('button','Create staff account'));form.onsubmit=e=>{e.preventDefault();act({action:'staff-create',name:name.value,role:role.value});};root.append(form);
 const invite=el('button','Create one-hour invitation');
 invite.type='button';
 invite.onclick=async()=>{
   if(working||!form.reportValidity())return;
   working=true;
   try{
     const info=await api({action:'staff-invite',name:name.value,role:role.value});
     if(!isCurrent())return;
     const value=el('input'),revoke=el('button','Revoke invitation'),box=el('div');
     value.readOnly=true;value.setAttribute('aria-label','Private activation link');
     value.value=location.origin+'/activate#'+info.token;
     revoke.onclick=async()=>{
       try{await api({action:'staff-revoke-invite',id:info.id});box.remove();}
       catch(e){if(isCurrent())notice(e.message,true);}
     };
     box.append(el('p','Open privately on this desk. Single use. Restarting the node cancels pending invitations.'),value,revoke);
     root.append(box);value.select();
   }catch(e){if(isCurrent())notice(e.message,true);}finally{working=false;}
 };
 form.append(invite);
 root.append(el('p','Invitations support viewer, coordinator and approver roles.'));
 for(const item of invites??[]){
   const box=el('div'),revoke=el('button','Revoke pending invitation');
   revoke.onclick=async()=>{
     try{await api({action:'staff-revoke-invite',id:item.id});box.remove();}
     catch(e){if(isCurrent())notice(e.message,true);}
   };
   box.append(el('p',item.name+' · expires '+new Date(item.expires).toLocaleString()),revoke);root.append(box);
 }
 for(const account of accounts){const row=el('article');row.append(el('h3',account.name),el('p',`${account.role} · ${account.active?'enabled':'disabled'} · credential expires ${new Date(account.expiresAt).toLocaleString()}`));const role=roleSelect(account.role);const update=el('button','Save role & issue credential');update.type='button';update.onclick=()=>act({action:'staff-update',id:account.id,role:role.value,active:true});const disable=el('button','Disable account');disable.type='button';disable.disabled=!account.active;disable.onclick=()=>{if(window.confirm(`Disable ${account.name}? Their credential will stop working.`))act({action:'staff-update',id:account.id,role:account.role,active:false});};const rotate=el('button','Replace credential');rotate.type='button';rotate.disabled=!account.active;rotate.onclick=()=>act({action:'staff-rotate',id:account.id});row.append(role,update,disable,rotate);root.append(row);}
}
