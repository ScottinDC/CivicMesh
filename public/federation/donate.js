const form=document.querySelector('form'),button=form.querySelector('button'),status=document.querySelector('[role=status]');
const id=crypto.randomUUID();
form.onsubmit=async e=>{
  e.preventDefault();button.disabled=true;
  const row=Object.fromEntries(new FormData(form));
  try{
    const r=await fetch('/donate',{method:'POST',body:JSON.stringify({...row,id,quantity:Number(row.quantity),expires:Date.parse(row.expires)})});
    if(!r.ok)throw Error();
    form.remove();status.textContent='Submitted for staff review. Keep this reference · '+id;
  }catch{button.disabled=false;status.textContent='Check the service area, expiry and quantity or try again later.';}
};
