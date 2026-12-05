const TOKEN_KEY = 'tot-token';

function token() {
  const fromUrl = new URLSearchParams(location.search).get('token');
  if (fromUrl) localStorage.setItem(TOKEN_KEY, fromUrl);
  return localStorage.getItem(TOKEN_KEY) || '';
}

function withToken(params = {}) {
  const q = new URLSearchParams(params);
  const t = token();
  if (t) q.set('token', t);
  return q.toString();
}

async function get(path, params) {
  const res = await fetch(`${path}?${withToken(params)}`);
  if (res.status === 401) {
    const t = prompt('This dashboard needs its read token');
    if (t) localStorage.setItem(TOKEN_KEY, t);
    location.reload();
  }
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export const api = {
  totals: (p) => get('/api/totals', p),
  series: (p) => get('/api/series', p),
  machines: (p) => get('/api/machines', p),
  recent: (p) => get('/api/recent', p),
  snapshots: () => get('/api/snapshots'),
};

/** Calls `onRequest` for each new request the server hears about. EventSource reconnects by itself. */
export function listen(onRequest) {
  const source = new EventSource(`/api/live?${withToken()}`);
  source.addEventListener('request', (e) => onRequest(JSON.parse(e.data)));
  return source;
}
