// No filesystem, staff credential or signing key access required.
export function scopedClient({ baseUrl = process.env.CIVICMESH_NODE_URL, token = process.env.CIVICMESH_APP_TOKEN } = {}) {
  const url = new URL(baseUrl);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password ||
      !/^cmapp\.[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Use a loopback node and app token');
  return async (action, input = {}) => {
    const response = await fetch(new URL('/app/v1', url), { method:'POST', redirect:'error',
      headers:{Authorization:'Bearer ' + token, 'Content-Type':'application/json'},
      body:JSON.stringify({action,input}), signal:AbortSignal.timeout(6000) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.result;
  };
}
