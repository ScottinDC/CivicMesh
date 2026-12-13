const key=location.hash.slice(1);
history.replaceState(null,'','/');
const form=document.querySelector('form'),status=document.querySelector('[role=status]');
form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(form));
  data.port=Number(data.port);
  form.querySelector('button').disabled=true;
  try{
    const response=await fetch('/register',{method:'POST',headers:{Authorization:'Bearer '+key},body:JSON.stringify(data)});
    if(!response.ok) throw Error(await response.text());
    const result=await response.json();
    form.remove();
    status.textContent='Save your administrator credential privately, then close this page. Start the node in your terminal and open the desk.';
    document.querySelector('pre').textContent=[result.credential,result.start,result.desk].join('\n');
  }catch(error){status.textContent=error.message;form.querySelector('button').disabled=false;}
};
