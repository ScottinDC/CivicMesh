import {app} from './domain.js';
import {mountApp} from './ui.js';

document.body.className=app.id;
document.title='CivicMesh / '+app.name;
const session = location.hash.slice(1) || sessionStorage.getItem('session') || '';
if (location.hash) {
  history.replaceState(null,'','/');
  sessionStorage.setItem('session',session);
}

mountApp(document,app,async(action,input)=>{
  const res=await fetch('/call',{method:'POST',headers:{'Content-Type':'application/json','X-Session':session},
    body:JSON.stringify({action,input})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Unable to contact node.');
  return data;
});
