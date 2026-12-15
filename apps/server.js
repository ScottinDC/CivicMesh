import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { scopedClient } from '../src/app/scoped.js';

import { domains } from './domains.js';

const [, , domain, mode] = process.argv;
if (!domains.has(domain) || (mode && mode !== '--demo')) throw Error('Choose a registered app and optionally --demo');
const demo = mode === '--demo';
const backend = demo ? (await import('./practice.js')).practice(domain) : {call:scopedClient()};
const grant = await backend.call('check');
if (grant.profile !== domain || grant.version !== 1) throw Error('Use a matching version 1 app grant');
const key = randomUUID();
const assets = new Map([['/', 'index.html'], ['/style.css','style.css'], ['/app.js','app.js'], ['/ui.js','ui.js'], ['/reports.css','reports.css'], ['/reports.js','reports.js'], ['/metrics.js','metrics.js'], ['/domain.js',domain+'.js']]);
const types = {html:'text/html',css:'text/css',js:'text/javascript'};
const server = createServer(async (req,res) => {
  const host = '127.0.0.1:' + server.address().port;
  const send = (code,data,type='application/json') => {
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
      'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  if (req.headers.host !== host) return send(403,{});
  try {
    if (req.method === 'GET' && assets.has(req.url)) {
      const file = assets.get(req.url);
      return send(200,readFileSync(new URL('./web/'+file,import.meta.url)),types[file.split('.').pop()]);
    }
    if (req.method !== 'POST' || req.url !== '/call' || req.headers.origin !== 'http://'+host ||
        (!demo && req.headers['x-session'] !== key)) return send(403,{error:'Open the link printed by the app.'});
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      if ((size += chunk.length) > 16384) throw Error();
      chunks.push(chunk);
    }
    const {action,input} = JSON.parse(Buffer.concat(chunks).toString());
    const result = await backend.call(action,input);
    send(200,{result,demo});
  } catch {
    send(400,{error:'Request unavailable. Check permissions, availability and staff approval before retrying.'});
  }
});
server.listen(Number(process.env.CIVICMESH_APP_PORT ?? domains.get(domain).port), '127.0.0.1',()=>{
  console.log('http://127.0.0.1:'+server.address().port+'/' + (demo ? '' : '#'+key));
});
function close() {
  server.close(()=>backend.close?.());
  server.closeIdleConnections();
}
process.once('SIGTERM',close);
process.once('SIGINT',close);
