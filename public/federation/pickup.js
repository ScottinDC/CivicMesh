const token=location.hash.slice(1);
history.replaceState(null,'','/pickup');
const form=document.querySelector('form'),status=document.querySelector('[role=status]');
const panel=document.querySelector('section'),button=form.querySelector('button');
const decline=document.querySelector('#decline');
decline.onclick=()=>{if(confirm('Release this pickup for another volunteer?'))update({stage:'declined'});};
let next;
async function update(command){
  decline.disabled=button.disabled=true;
  try{
    const response=await fetch('/pickup',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(command)});
    if(!response.ok) throw Error();
    const result=await response.json();
    if(command.stage==='check'){
      document.querySelector('h2').textContent=result.supplier+' · '+result.zone;
      document.querySelector('#details').textContent=result.quantity+' '+result.unit+' · '+result.category+' · '+
        new Date(result.at).toLocaleString()+' – '+new Date(result.until).toLocaleTimeString();
      form.elements.received.max=result.quantity;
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
    status.textContent='Pickup status · '+result.stage;
    button.textContent={accepted:'Accept pickup',collected:'Confirm collection',delivered:'Report delivery'}[next];
    form.querySelector('div').hidden=next!=='delivered';
    for(const input of form.querySelectorAll('input')) input.required=next==='delivered';
  }catch{status.textContent='Check the link, time window and quantities. Reopen the original link to check status or contact your coordinator.';}
  finally{decline.disabled=button.disabled=false;}
}
form.onsubmit=e=>{
  e.preventDefault();
  const command={stage:next};
  if(next==='delivered')for(const [k,v] of new FormData(form))command[k]=Number(v);
  update(command);
};
update({stage:'check'});
