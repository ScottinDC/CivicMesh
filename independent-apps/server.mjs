import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {openPilot} from './store.mjs';
import {render} from './views.mjs';
import pickup from './pickup/app.mjs';
import restaurant from './restaurant/app.mjs';
import hosted from './hosted/app.mjs';
import prepaid from './prepaid/app.mjs';

const css=readFileSync(new URL('./style.css',import.meta.url));
export const apps={pickup,restaurant,hosted,prepaid};

// This is a separate organization request, never a customer's reservation.
export async function partnerRequest(store,app,call,{event,amount}){
  const e=store.events().find(row=>row.id===event && row.state==='open');
  if(!e||e.selling===false||e.starts<=Date.now()||!Number.isInteger(+amount)||+amount<1||+amount>20)throw Error();
  const grant=await call('check');
  if(grant.profile!==app.profile || grant.version!==1 || grant.scopes.length!==1 || grant.scopes[0]!=='request')throw Error();
  if(app===prepaid && !store.events().some(row=>row.id===event && row.selling))throw Error();
  const input={key:randomUUID(),request:{category:app.category,unit:app.unit,zone:'Alameda',
    quantity:+amount,from:e.starts,until:e.starts+3600000}};
  store.run('INSERT OR IGNORE INTO needs VALUES(?,?,NULL)',e.id,JSON.stringify(input));
  const saved=store.one('SELECT * FROM needs WHERE id=?',e.id);
  if(saved.reference)return 'Partner request already saved.';
  const original=JSON.parse(saved.input);
  if(original.request.quantity!==+amount)throw Error();
  const result=await call('request',original);
  store.run('UPDATE needs SET reference=? WHERE id=?',result.id,e.id);
  return 'Partner request sent for staff review.';
}

export function createPilot(app,{call,store=openPilot(app)}={}){
  const key=randomUUID(),sessions=new Map(),cookie='pilot_'+app.id;
  const server=createServer(async(req,res)=>{
    const host='127.0.0.1:'+server.address().port;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const end=(status,body='This page is unavailable. Return to the app and refresh before trying again.')=>{res.statusCode=status;res.end(body)};
    if(req.headers.host!==host)return end(403);
    if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');return end(200,css)}
    if(!['/','/mine','/team',...(app===hosted?['/host']:[])].includes(req.url))return end(404);
    let user=(req.headers.cookie??'').split('; ').find(v=>v.startsWith(cookie+'='))?.split('=')[1];
    let session=sessions.get(user);
    if(req.method==='POST'){
      if(!session || req.headers.origin!=='http://'+host ||
        req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return end(403);
      let body='';
      try{
        for await(const chunk of req){body+=chunk;if(body.length>2048)return end(413)}
        const input=Object.fromEntries(new URLSearchParams(body));
        if(input.action==='login'){
          if(input.key!==key)throw Error();
          session.staff=true;
          session.note='Team access enabled for this demo session.';
        }else if(input.action==='logout'){
          session.staff=false;
          session.note='Team access locked.';
        }else if(input.action==='partners'){
          if(!call||!session.staff)throw Error();
          session.note=await partnerRequest(store,app,call,input);
        }else{
          session.note=store.change(user,session.staff,input,!call);
        }
        res.setHeader('Location',input.action==='book'?'/mine':req.url);
        return end(303,'');
      }catch{
        res.setHeader('Content-Type','text/html; charset=utf-8');
        return end(400,render(app,store,req.url,user,session.staff,!!call,
          'Could not complete that action. Check access and availability. If a partner reply was lost, retry the same request.'));
      }
    }
    if(req.method!=='GET')return end(405);
    if(!session){
      user=randomUUID();
      session={staff:false};
      sessions.set(user,session);
      res.setHeader('Set-Cookie',cookie+'='+user+'; Path=/; HttpOnly; SameSite=Strict');
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');
    end(200,render(app,store,req.url,user,session.staff,!!call,session.note));
    delete session.note;
  });
  server.on('close',()=>store.db.close());
  return {server,key};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=Object.hasOwn(apps,process.argv[2]) && apps[process.argv[2]];
  if(!app)throw Error('Choose pickup, restaurant, hosted or prepaid');
  const token=process.env[app.id.toUpperCase()+'_REQUEST_TOKEN'];
  const call=token?(await import('../src/app/scoped.js')).scopedClient({token}):undefined;
  const {server,key}=createPilot(app,{call});
  server.listen(Number(process.env.PORT??app.port),'127.0.0.1',()=>{
    console.log(app.name+' · local practice only · http://127.0.0.1:'+server.address().port+'/');
    console.log('Private demo team code for this run only: '+key);
  });
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close());
}
