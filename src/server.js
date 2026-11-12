import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Mesh } from './domain.js';

export function createConsole(mesh, { port = 8787 } = {}) {
  const token = randomBytes(32).toString('hex');
  const assets = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
    '/style.css': ['style.css', 'text/css; charset=utf-8']
  };
  const server = createServer(async (req, res) => {
    const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const actualPort = server.address()?.port || port;
    if (![`127.0.0.1:${actualPort}`, `localhost:${actualPort}`].includes(req.headers.host)) return json(403, { error: 'Local host required' });
    const origin = req.headers.origin;
    if (origin && ![`http://127.0.0.1:${actualPort}`, `http://localhost:${actualPort}`].includes(origin)) return json(403, { error: 'Origin denied' });
    try {
      const url = new URL(req.url, `http://127.0.0.1:${actualPort}`);
      if (req.method === 'GET' && assets[url.pathname]) {
        const [file, type] = assets[url.pathname];
        const content = readFileSync(new URL(`../public/${file}`, import.meta.url), 'utf8').replace('__CSRF_TOKEN__', token);
        res.writeHead(200, { 'Content-Type': type }); return res.end(content);
      }
      if (req.headers['x-civicmesh-token'] !== token) return json(403, { error: 'Console session token required' });
      if (req.method === 'GET' && url.pathname === '/api/state') return json(200, mesh.snapshot(url.searchParams.get('org') || 'harbor'));
      if (req.method !== 'POST' || url.pathname !== '/api/action') return json(404, { error: 'Not found' });
      let body = '';
      for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 16384) return json(413, { error: 'Request too large' }); }
      const a = JSON.parse(body); mesh.actor(a.actor);
      let result;
      switch (a.action) {
        case 'create': result = mesh.createItem(a.actor, a.kind, a.item, a.key); break;
        case 'find': result = mesh.findMatches(a.actor, a.needId); break;
        case 'propose': result = mesh.propose(a.actor, a.needId, a.offerId, a.key); break;
        case 'approve': result = mesh.approve(a.actor, a.matchId); break;
        case 'accept': result = mesh.accept(a.actor, a.matchId, a.key); break;
        case 'complete': result = mesh.complete(a.actor, a.matchId, a.key); break;
        case 'decline': result = mesh.decline(a.actor, a.matchId); break;
        case 'connection': result = mesh.setConnection(a.actor, a.provider, a.state); break;
        case 'flush': result = mesh.flush(a.actor); break;
        case 'sync': result = mesh.syncAirtable(a.actor); break;
        case 'referral': result = mesh.createReferral(a.actor, a.target, a.category, a.key); break;
        case 'transition': result = mesh.transitionReferral(a.actor, a.referralId, a.transition, a.target); break;
        default: throw new Error('Unknown action');
      }
      return json(200, { result });
    } catch (error) { return json(400, { error: error.message }); }
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mesh = new Mesh();
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const server = createConsole(mesh, { port });
  server.listen(port, '127.0.0.1', () => console.log(`CivicMesh synthetic console: http://127.0.0.1:${port}\nMock providers only. Ctrl+C stops the console.`));
  server.on('error', error => { console.error(error.message); mesh.close(); process.exitCode = 1; });
  const stop = () => server.close(() => { mesh.close(); process.exit(0); });
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}
