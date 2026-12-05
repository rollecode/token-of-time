const COSTS = '#costs';
const CRONS = '#crons';

export function viewOf(hash = location.hash) {
  if (hash === COSTS) return 'costs';
  if (hash === CRONS) return 'crons';
  return 'usage';
}

export function go(view) {
  location.hash = view === 'costs' ? COSTS : view === 'crons' ? CRONS : '';
}

export function showView(view) {
  document.getElementById('usage-view').hidden = view !== 'usage';
  document.getElementById('costs-view').hidden = view !== 'costs';
  const crons = document.getElementById('crons-view');
  if (crons) crons.hidden = view !== 'crons';
}
