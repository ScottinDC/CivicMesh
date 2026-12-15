import {operationsReport} from './reporting.js';
import {taskAction,taskDirectory} from './followups.js';
import {managePlugin,pluginState} from '../app/management.js';
import {reviewReceipt,reviewQueue} from './receipt-review.js';
import {threadAction,staffThreads} from './coordination.js';
import {communityAction} from './community.js';
import {updateAction} from './updates.js';
import {boardAction,boardState,cleanBoard,submitGuest,accepting} from './board.js';
import {staffInvites} from './staff.js';
import {remoteAllowed} from './remote.js';
import {partnerAction,restorePartners} from './partners.js';
import {googleRows,liveReview} from './live.js';
import {volunteerLinks} from './volunteer.js';
import {notifier} from './reminders.js';
import {sheet} from './sheet.js';
import {reconcile} from './reconcile.js';
import { intake } from './intake.js';
import { createPeerCard } from './peer-card.js';
import { foodAction } from './food.js';
import { issueApp, revokeApp, authenticateApp, appAction, allows } from '../app/api.js';
import { verifyHistory, recordReceipt } from './ledger.js';
import {authenticateStaff,authorizeStaff,staffAction,permissions} from './staff.js';
import {matchOffers,proposeRun,approveRun,pickupRun,deliverRun,cancelRun} from './logistics.js';
import { loadOAuth, callbackPath } from '../connectors/airtable-oauth.js';
import { previewFileImport, applyFileImport } from './file-import.js';
import { createServer } from 'node:http';
import { FederationNode } from './node.js';
import { saveInventory, dashboardAsset, dashboardCommand, dashboardState } from './dashboard.js';

const MAX_BYTES = 256 * 1024;
async function readBounded(stream,limit=MAX_BYTES) {
  const chunks = []; let size = 0;
  for await (const chunk of stream) { size += chunk.length; if (size > limit) throw new Error('Message too large'); chunks.push(Buffer.from(chunk)); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export function httpTransport(peers, { timeout = 1500 } = {}) {
  return async (peer, request) => {
    const entry = peers[peer]; if (!entry) throw new Error('Untrusted peer');
    const url = new URL(entry.url);
    if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) throw new Error('Peer URL requires HTTPS outside loopback');
    const response = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`Peer HTTP ${response.status}`);
    return readBounded(response.body);
  };
}
export function createNodeServer(config, { node = new FederationNode(config, { transport: httpTransport(config.peers) }), oauth = loadOAuth(config), remote=null,localPilot=false } = {}) {
  restorePartners(node);
  const links=volunteerLinks(node);
  const invites=staffInvites(node);
  cleanBoard(node);

  const notify=notifier(process.env.CIVICMESH_FOOD_REMINDER_EMAIL);
  const oauthStaff = new Map();
  const handler=async (req, res) => {
    const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(value)); };
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const port = server.address()?.port || config.port;
    if(req.socket.encrypted){
      if(!remoteAllowed(req,remote)) return send(404,{});
    }else if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, { error: 'Local host required' });
    const origin = req.socket.encrypted?remote.origin:`http://${req.headers.host}`;
    let requestUrl;
    try { requestUrl = new URL(req.url, origin); } catch { return send(400,{error:'Invalid request target'}); }
    if (req.method === 'GET' && requestUrl.pathname === callbackPath) {
      // The OAuth redirect is authenticated by one-use state AND a browser-bound cookie,
      // not by provider Origin or by the operator bearer token.
      try {
        if (!oauth || origin !== new URL(oauth.client.redirectUri).origin) throw new Error();
        const cookies = (req.headers.cookie || '').split(';').map(s=>s.trim()).filter(s=>s.startsWith(oauth.cookieName+'='));
        if (cookies.length !== 1) throw new Error();
        const pendingState=requestUrl.searchParams.get('state'),pending=oauthStaff.get(pendingState);
        oauthStaff.delete(pendingState);
        if(!pending||pending.expiresAt<=node.clock())throw new Error();
        authorizeStaff(node,pending.principal,'airtable-connect');
        await oauth.callback(requestUrl.searchParams,cookies[0].slice(oauth.cookieName.length+1));
        try { authorizeStaff(node,pending.principal,'airtable-connect'); } catch { oauth.disconnect(); throw new Error(); }
        node.actorContext.run(pending.principal,()=>node.audit('airtable_connected',node.id));
        res.setHeader('Set-Cookie',`${oauth.cookieName}=; HttpOnly; SameSite=Lax; Path=${callbackPath}; Max-Age=0`);
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        return res.end('<!doctype html><title>Airtable connected</title><h1>Airtable connected</h1><p>Return to your organization desk, unlock it, and select the inventory fields to preview.</p><a href="/">Return to organization desk</a>');
      } catch { return send(400,{error:'Airtable authorization failed or expired. Return to the desk and connect again.'}); }
    }
    if (req.method === 'POST' && req.url === '/app/v1') {
      if (req.headers.origin) return send(403,{error:'Local app required'});
      try {
        const raw = await readBounded(req);
        const grant = authenticateApp(node, req.headers.authorization);
        if (!grant || (raw.action !== 'check' && !allows(grant,raw.action))) return send(403,{error:'App permission denied'});
        const actor = { type:'app', id:grant.id, name:grant.profile.id, role:'app' };
        const result = await node.actorContext.run(actor, () => appAction(node, grant, raw));
        return send(200,{result});
      } catch { return send(400,{error:'Invalid or unavailable app request. Check profile, peer, window and approval.'}); }
    }
    if(req.url==='/activate'&&req.method==='POST'){
      if(req.headers.origin!==origin)return send(403,{});
      try{return send(200,invites.activate(req.headers.authorization));}catch{return send(403,{});}
    }
    if(req.url==='/donate'){
      if(!accepting(node))return send(404,{});
      if(req.method==='POST'){
        if(req.headers.origin!==origin)return send(403,{});
        try{submitGuest(node,await readBounded(req,2048));return send(202,{queued:true});}
        catch{return send(400,{error:'Check the area, expiry and amount or try later.'});}
      }
    }
    if(req.method==='POST'&&req.url==='/pickup'){
      if(req.headers.origin!==origin || !/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.authorization||'')) return send(403,{});
      try{return send(200,links.call(req.headers.authorization.slice(7),await readBounded(req)));}
      catch{return send(403,{error:'Pickup unavailable'});}
    }
    let principal;
    const browserApi = req.method === 'POST' && req.url === '/dashboard/api';
    if (browserApi) {
      // Same-origin is mandatory, even for callers with an operator token. No CORS.
      if (req.headers.origin !== origin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) return send(403, { error: 'Same-origin dashboard request required' });
      principal=authenticateStaff(node,req.headers.authorization);
      if (!principal) return send(403, { error: 'Valid staff credential required' });
    } else if (req.headers.origin && (req.headers.origin !== origin || ['/peer', '/admin'].includes(req.url))) {
      return send(403, { error: 'Origin denied' });
    }
    if (req.method === 'GET' && req.url === '/health') return send(200, { node: config.id, ready: true });
    if (req.method === 'GET') {
      try {
        const asset = dashboardAsset(req.url);
        if (asset) { res.writeHead(200, { 'Content-Type': asset.type }); return res.end(asset.body); }
      } catch { return send(500, { error: 'Dashboard asset unavailable' }); }
    }
    if (!browserApi && (req.method !== 'POST' || !['/peer', '/admin'].includes(req.url))) return send(404, { error: 'Not found' });
    if (req.url === '/admin') {principal=authenticateStaff(node,req.headers.authorization);if(!principal)return send(403,{error:'Valid staff credential required'});}
    try {
      const payload = await readBounded(req);
      if (req.url === '/peer') return send(200, node.receive(payload));
      try { principal=authorizeStaff(node,principal,payload.action); } catch { return send(403,{error:'Staff permission denied'}); }
      return await node.actorContext.run(principal,async()=>{
      if(browserApi&&['staff-invite','staff-revoke-invite'].includes(payload.action))
        return send(200,{result:invites.manage(principal,dashboardCommand.parse(payload))});
      if (payload.action.startsWith('staff-')) return send(200,{result:staffAction(node,payload)});
      if (browserApi) {
        const command = dashboardCommand.parse(payload);
        if(command.action.startsWith('plugin-'))return send(200,{result:await managePlugin(node,command)});
        if(command.action==='receipt-review')return send(200,{result:reviewReceipt(node,command)});
        if(command.action.startsWith('update-'))return send(200,{result:await updateAction(node,command)});
        if(command.action.startsWith('community-'))return send(200,{result:await communityAction(node,command)});
        if(command.action.startsWith('board-'))return send(200,{result:await boardAction(node,command)});
        if(command.action.startsWith('partner-'))return send(200,{result:partnerAction(node,command)});
        if(command.action==='live-review'){
          let rows;
          try{
            rows=command.provider==='google'?await googleRows(process.env):(await oauth.preview()).rows;
          }catch{throw Error('Read failed. Check provider settings, permissions and sheet format.');}
          authorizeStaff(node,principal,command.action);
          return send(200,{result:liveReview(node,command.provider,rows,command.review)});
        }
        if(command.action==='pickup-link')return send(200,{result:{...links.issue(principal,command),origin:localPilot?undefined:remote?.origin}});
        if(command.action==='sheet-preview'||command.action==='sheet-apply')return send(200,{result:sheet(node,config,command.review)});
        if(command.action==='food-correct')return send(200,{result:reconcile(node,command)});
        if(command.action==='food-alerts')return send(200,{result:await notify(dashboardState(node))});
        if (command.action==='desk-invite') return send(200,{result:createPeerCard(config,node.clock(),86400000,remote?remote.origin+'/peer':undefined)});
        if (['desk-profile','food-intake','food-skip','food-schedule'].includes(command.action)) return send(200,{result:intake(node,command)});
        if (command.action.startsWith('food-')) return send(200,{result:foodAction(node,command)});
        if (command.action === 'publish') return send(200,{result:saveInventory(node,command)});
        if(command.action.startsWith('airtable-')) {
          if(command.action==='airtable-status') return send(200,{result:oauth?oauth.state():{configured:false,connected:false,status:'setup-required'}});
          if(!oauth)throw new Error('Node administrator must register Airtable OAuth first');
          if(command.action==='airtable-connect'){for(const [key,value] of oauthStaff)if(value.expiresAt<=node.clock())oauthStaff.delete(key);if(oauthStaff.size>=100)throw new Error('Too many pending authorizations');const started=oauth.start(origin);oauthStaff.set(new URL(started.url).searchParams.get('state'),{principal,expiresAt:node.clock()+600000});node.audit('airtable_connect_started',node.id);res.setHeader('Set-Cookie',started.cookie);return send(200,{result:{url:started.url}});}
          const result=await airtableAction(oauth,command);node.audit(command.action,node.id);return send(200,{result});
        }
        if(command.action!=='state')return send(200,{result:await localAction(node,command)});
        const allowed=permissions[principal.role];
        const administrator=principal.role==='administrator';
        return send(200,{result:{
          ...dashboardState(node),plugins:pluginState(node),
          ...(allowed.includes('receipt-review')?{receiptReviews:reviewQueue(node)}:{}),
          ...(allowed.includes('thread-list')?{threads:staffThreads(node),followups:taskDirectory(node)}:{}),
          board:boardState(node,administrator),invites:administrator?invites.list():[],
          remote:localPilot?undefined:remote?.origin,staff:principal,permissions:allowed
        }});
      }
      return send(200, { result: await localAction(node, payload) });
      });
    } catch (error) { return send(400, { error: error.message.slice(0, 1000) }); }
  };
  const server=createServer(handler);
  server.once('listening',()=>{
    const cleanup=setInterval(()=>{try{cleanBoard(node);}catch{console.error('Pilot retention check failed');}},3600000);
    cleanup.unref();
    server.once('close',()=>clearInterval(cleanup));
  });
  server.requestTimeout = 5000; server.headersTimeout = 5000;
  return { server, node, handler };
}
export async function localAction(node, a) {
  switch (a.action) {
    case 'operations-report': return operationsReport(node,a);
    case 'task-create': case 'task-assign': case 'task-state': return taskAction(node,a);
    case 'thread-list': return staffThreads(node);
    case 'thread-link': case 'thread-end': return threadAction(node,a);
    case 'app-issue': return issueApp(node,a.input);
    case 'app-revoke': return revokeApp(node,a.id);
    case 'ledger-check': return verifyHistory(node);
    case 'receipt-sign': return recordReceipt(node,a.input);
    case 'receipt-import': return recordReceipt(node,a.input,true);
    case 'match-offers': return matchOffers(node,a.query);
    case 'propose-run': return proposeRun(node,a.run);
    case 'approve-run': return approveRun(node,a.id);
    case 'pickup-run': return pickupRun(node,a.id);
    case 'deliver-run': return deliverRun(node,a.id);
    case 'cancel-run': return cancelRun(node,a.id);
    case 'state': return node.state({ desk: node.actorContext.getStore()?.role !== 'administrator' });
    case 'sync': return node.sync(a.peer);
    case 'prepare': return node.prepare(a.peer, a.offerId, a.quantity, a.key, a.window);
    case 'approve-intent': return node.approveIntent(a.id);
    case 'approve-reservation': return node.approveReservation(a.id);
    case 'coordinate': return node.act(a.id);
    case 'status': case 'cancel': case 'fulfill': return node.act(a.id, a.action);
    case 'flush': return node.flush();
    case 'connection': return node.setConnection(a.provider, a.state);
    case 'visibility': return node.setVisibility(a.offerId, a.visibility);
    case 'publish': return node.publishOffer(a.offer);
    case 'import-preview': return previewFileImport(node, a.export);
    case 'import-apply': return applyFileImport(node, a.export, a.fingerprint);
    default: throw new Error('Unknown local action');
  }
}

async function airtableAction(oauth,command){
  try{switch(command.action){
    case 'airtable-disconnect':return oauth.disconnect();
    case 'airtable-bases':return await oauth.bases();
    case 'airtable-tables':return await oauth.tables(command.baseId);
    case 'airtable-configure':return await oauth.configure(command.mapping);
    case 'airtable-preview':return await oauth.preview();
    default:throw new Error();
  }}catch{throw new Error('Airtable action unavailable. Check connection and selected fields, or reconnect.');}
}
