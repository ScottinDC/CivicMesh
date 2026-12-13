import { appOffer, appRequest, profileSchema } from './contract.js';

// Starter client for organization-local examples. The node's current /admin
// endpoint requires a named staff credential; no app-wide credential exists.
export function createAppClient({ baseUrl, staffToken, fetcher = fetch }) {
  const url = new URL(baseUrl);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || !staffToken) throw new Error('Local node URL and staff credential required');
  const endpoint = new URL('/admin', url);
  async function call(action, fields = {}) {
    const response = await fetcher(endpoint, { method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staffToken}` },
      body: JSON.stringify({ action, ...fields }), signal: AbortSignal.timeout(5000) });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `Node HTTP ${response.status}`);
    return body.result;
  }
  return {
    publish(profile, offer) { return call('publish', { offer: appOffer(profile, offer).offer }); },
    search(profile, request) { return call('match-offers', { query: appRequest(profile, request).request }); },
    sync(peer) { return call('sync', { peer }); },
    profile(profile) { return profileSchema.parse(profile); }
  };
}
