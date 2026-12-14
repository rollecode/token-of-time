const TOKEN_KEY = 'tot-token';
const ADMIN_KEY = 'tot-admin';
const UNAUTHORIZED = 401;
const NO_CONTENT = 204;

/** A `?token=` link is stored once and taken out of the address bar, so it stays out of history and shared links. */
function token() {
  const query = new URLSearchParams(location.search);
  const fromUrl = query.get('token');
  if (fromUrl) {
    localStorage.setItem(TOKEN_KEY, fromUrl);
    query.delete('token');
    const rest = query.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  }
  return localStorage.getItem(TOKEN_KEY) || '';
}

/** Only the live stream sends the token in its URL: EventSource cannot set headers. */
function withToken(params = {}) {
  const q = new URLSearchParams(params);
  const t = token();
  if (t) q.set('token', t);
  return q.toString();
}

async function get(path, params) {
  const t = token();
  const query = new URLSearchParams(params).toString();
  const res = await fetch(query ? `${path}?${query}` : path, { headers: t ? { authorization: `Bearer ${t}` } : {} });
  if (res.status === UNAUTHORIZED) {
    const t = prompt('This dashboard needs its read token');
    if (t) localStorage.setItem(TOKEN_KEY, t);
    location.reload();
  }
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

/** A harmless change, such as dismissing a notice, needs only the read token. */
async function post(path) {
  const t = token();
  const res = await fetch(path, { method: 'POST', headers: t ? { authorization: `Bearer ${t}` } : {} });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

/** Writes need the admin token. A wrong or missing one is asked for once, then the call runs again. */
async function write(method, path, body, asked = false) {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${localStorage.getItem(ADMIN_KEY) || ''}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === UNAUTHORIZED && !asked) {
    const t = prompt('Saving changes needs the admin token: admin_token in server.toml');
    if (!t) throw new Error('Changes need the admin token');
    localStorage.setItem(ADMIN_KEY, t);
    return write(method, path, body, true);
  }
  if (!res.ok) throw new Error((await res.text()) || `${path}: ${res.status}`);
  return res.status === NO_CONTENT ? null : res.json();
}

export const api = {
  boot: (p) => get('/api/boot', p),
  totals: (p) => get('/api/totals', p),
  series: (p) => get('/api/series', p),
  seriesProjects: (p) => get('/api/series/projects', p),
  machines: (p) => get('/api/machines', p),
  projects: (p) => get('/api/projects', p),
  models: (p) => get('/api/models', p),
  sessions: (p) => get('/api/sessions', p),
  highlights: (p) => get('/api/highlights', p),
  drill: (p) => get('/api/drill', p),
  looks: () => get('/api/projects/looks'),
  saveLook: (look) => write('PUT', '/api/projects/looks', look),
  recent: (p) => get('/api/recent', p),
  snapshots: () => get('/api/snapshots'),
  history: (p) => get('/api/snapshots/history', p),
  layout: () => get('/api/layout'),
  costs: () => get('/api/costs'),
  mail: () => get('/api/mail'),
  syncMail: () => write('POST', '/api/mail/sync'),
  removeMail: (email) => write('DELETE', `/api/mail/${encodeURIComponent(email)}`),
  addSubscription: (sub) => write('POST', '/api/subscriptions', sub),
  saveSubscription: (sub) => write('PUT', `/api/subscriptions/${sub.id}`, sub),
  removeSubscription: (id) => write('DELETE', `/api/subscriptions/${id}`),
  saveBill: (bill) => write('POST', '/api/bills', bill),
  prompts: () => get('/api/hooks'),
  answer: (id, decision) => write('POST', `/api/hooks/${id}/answer`, { decision }),
  dismiss: (id) => post(`/api/hooks/${id}/dismiss`),
};

/** Keeps an admin token handed over in the address's `#admin=`, out of history like the read token. */
export function adoptAdmin() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const t = hash.get('admin');
  if (!t) return;
  localStorage.setItem(ADMIN_KEY, t);
  history.replaceState(history.state, '', `${location.pathname}${location.search}`);
}

export const canAnswer = () => Boolean(localStorage.getItem(ADMIN_KEY));

/** Wait before opening the stream again after the server went away, as it does during a deploy. */
const RECONNECT_MS = 5_000;

/**
 * Calls `onRequest` for each new request the server hears about, `onGap` when some may have been missed
 * (after a reconnect, or when the server says this reader fell behind), and `onBuild` with the web build
 * the server names each time the stream opens, `onReadings` when plan readings or bills changed, and
 * `onPrompts` when questions, permission prompts or notices from hooks changed.
 */
export function listen(onRequest, onGap, onBuild, onReadings, onPrompts = () => {}) {
  let source;
  let retry;
  let dropped = false;
  const open = () => {
    source = new EventSource(`/api/live?${withToken()}`);
    source.addEventListener('request', (e) => onRequest(JSON.parse(e.data)));
    source.addEventListener('resync', onGap);
    source.addEventListener('build', (e) => onBuild(e.data));
    source.addEventListener('readings', onReadings);
    source.addEventListener('prompts', onPrompts);
    source.addEventListener('error', () => {
      dropped = true;
      // A proxy's error page while the server restarts closes the stream for good; open it again.
      if (source.readyState === EventSource.CLOSED) {
        clearTimeout(retry);
        retry = setTimeout(open, RECONNECT_MS);
      }
    });
    source.addEventListener('open', () => {
      if (!dropped) {
        return;
      }
      dropped = false;
      onGap();
    });
  };
  open();
  return {
    close() {
      clearTimeout(retry);
      source.close();
    },
  };
}
