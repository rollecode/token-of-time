const PATHS = { usage: '/', costs: '/costs', crons: '/crons' };
/** Old #costs style links, still accepted so bookmarks keep working. */
const LEGACY = { '#costs': 'costs', '#crons': 'crons' };

function trimmed(path) {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

export function viewOf(path = location.pathname) {
  const legacy = LEGACY[location.hash];
  if (legacy) return legacy;
  const found = Object.entries(PATHS).find(([, p]) => p === trimmed(path));
  return found ? found[0] : 'usage';
}

/** Rewrites the address bar to the view's clean path, dropping any hash or trailing slash. */
export function tidyUrl(view = viewOf()) {
  const clean = PATHS[view] + location.search;
  if (location.pathname + location.search + location.hash === clean) return;
  history.replaceState(null, '', clean);
}

export function go(view) {
  if (PATHS[view] !== location.pathname) history.pushState(null, '', PATHS[view] + location.search);
  dispatchEvent(new PopStateEvent('popstate'));
}

export function showView(view) {
  document.getElementById('usage-view').hidden = view !== 'usage';
  document.getElementById('costs-view').hidden = view !== 'costs';
  const crons = document.getElementById('crons-view');
  if (crons) crons.hidden = view !== 'crons';
}
