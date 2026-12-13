import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {register} from '../src/federation/register.js';
import {inspectPeerCard} from '../src/federation/peer-card.js';

export function setup(root){
  const key=randomBytes(32).toString('base64url');
  let used=false;
  const server=createServer(async(req,res)=>{
    const host='127.0.0.1:'+server.address().port;
    const reply=(status,data,type='text/plain')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
        'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; form-action 'none'"});
      res.end(data);
    };
    if(req.headers.host!==host || used) return reply(403,'Setup closed');
    if(req.method==='GET' && ['/','/setup.js'].includes(req.url)){
      const html=req.url==='/';
      return reply(200,readFileSync(new URL(html?'./setup.html':'./setup-client.js',import.meta.url)),html?'text/html':'text/javascript');
    }
    if(req.method!=='POST'||req.url!=='/register'||req.headers.origin!=='http://'+host||
       req.headers.authorization!=='Bearer '+key) return reply(403,'Open the private setup URL');
    try{
      let body='';
      req.setEncoding('utf8');
      for await(const chunk of req){body+=chunk;if(body.length>8192)throw Error();}
      const {id,name,port,admin,card,fingerprint}=JSON.parse(body);
      const peer=card?inspectPeerCard(JSON.parse(card)):null;
      if(peer && (peer.id===id || peer.keyFingerprint!==fingerprint)) return reply(400,'Check partner identity and fingerprint');
      if(used) return reply(403,'Setup closed');
      const result=register(root,id,name,port,admin,peer);
      used=true;
      reply(200,JSON.stringify(result),'application/json');
      server.close();
    }catch{reply(400,'Check ID, names, port, invitation and existing node directories.');}
  });
  return {server,key};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {server,key}=setup();
  server.listen(0,'127.0.0.1',()=>{
    console.log('Private first-run link (10 minutes) http://127.0.0.1:'+server.address().port+'/#'+key);
    setTimeout(()=>server.close(),600000).unref();
  });
}
