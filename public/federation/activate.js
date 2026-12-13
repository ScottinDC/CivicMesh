const token=location.hash.slice(1);
history.replaceState(null,'','/activate');
const button=document.querySelector('button'),status=document.querySelector('[role=status]');
button.onclick=async()=>{
  button.disabled=true;
  try{
    const r=await fetch('/activate',{method:'POST',headers:{authorization:'Bearer '+token}});
    if(!r.ok)throw Error();
    const input=document.querySelector('input');
    input.value=(await r.json()).credential;input.hidden=false;input.select();
    status.textContent='Save this 30-day credential privately before opening the desk.';
  }catch{status.textContent='Ask your administrator to check activation or replace the invitation.';}
};
