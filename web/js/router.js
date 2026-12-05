const COSTS = '#costs';

export function viewOf(hash = location.hash) {
  return hash === COSTS ? 'costs' : 'usage';
}

export function go(view) {
  location.hash = view === 'costs' ? COSTS : '';
}

export function showView(view) {
  document.getElementById('usage-view').hidden = view !== 'usage';
  document.getElementById('costs-view').hidden = view !== 'costs';
}
