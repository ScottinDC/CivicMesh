const token=location.hash.slice(1);
history.replaceState(null,'','/pickup');
const form=document.querySelector('form'),status=document.querySelector('[role=status]');
const panel=document.querySelector('section'),button=form.querySelector('button');
const decline=document.querySelector('#decline');
decline.onclick=()=>{if(confirm('Release this pickup for another volunteer?'))update({stage:'declined'});};
const retry=document.querySelector('#retry');
retry.onclick=()=>update({stage:'check'});
let next;
async function update(command){
  retry.hidden=true;decline.disabled=button.disabled=true;
  try{
    const response=await fetch('/pickup',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(command)});
    if(!response.ok) throw Error();
    const result=await response.json();
    if(command.stage==='check'){
      document.querySelector('h2').textContent=result.supplier+' · '+result.zone;
      document.querySelector('#details').textContent=result.quantity+' '+result.unit+' · '+result.category+' · '+
        new Date(result.at).toLocaleString()+' – '+new Date(result.until).toLocaleTimeString();
      document.querySelector('#area').href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(result.zone);
      form.elements.collected.max=form.elements.received.max=result.quantity;
      form.elements.collected.value=result.quantity;
      panel.hidden=false;
    }
    decline.hidden=!['assigned','accepted'].includes(result.stage);
    if(result.stage==='declined'){
      panel.remove();status.textContent='Pickup released for reassignment.';return;
    }
    if(result.stage==='delivered'){
      panel.remove();status.textContent='Delivery reported. Staff will verify receipt.';return;
    }
    next={assigned:'accepted',accepted:'collected',collected:'delivered'}[result.stage];
    status.textContent=({accepted:'1 of 3 · Review pickup',collected:'2 of 3 · Count collected',delivered:'3 of 3 · Confirm delivery'})[next];
    if(command.stage==='collected')form.elements.received.max=command.collected;
    document.querySelector('#load').hidden=next!=='collected';
    button.textContent={accepted:'Accept pickup',collected:'Confirm collection',delivered:'Report delivery'}[next];
    form.querySelector('div').hidden=next!=='delivered';
    for(const input of form.querySelectorAll('input')){
      input.required=input.name==='collected'?next==='collected':next==='delivered';
      input.disabled=!input.required;
    }
  }catch{retry.hidden=false;panel.hidden=true;status.textContent='Check the link, time window and quantities. Reopen the original link to check status or contact your coordinator.';}
  finally{decline.disabled=button.disabled=false;}
}
form.onsubmit=e=>{
  e.preventDefault();
  const command={stage:next};
  if(next!=='accepted')for(const [k,v] of new FormData(form))command[k]=Number(v);
  update(command);
};
update({stage:'check'});
