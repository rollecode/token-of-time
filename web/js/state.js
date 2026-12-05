const SAVED = 'tot-view';
const listeners = new Set();
let queued = false;

const saved = JSON.parse(localStorage.getItem(SAVED) || '{}');

export const state = {
  unit: saved.unit || 'tok',
  scope: saved.scope || 'all',
  hidden: {},
  totals: [],
  series: [],
  machines: [],
  snapshots: [],
  feed: [],
  recent: [],
};

/** Listeners run once per frame however many changes came in. */
export function notify() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    for (const fn of listeners) fn(state);
  });
}

export function set(patch) {
  Object.assign(state, patch);
  localStorage.setItem(SAVED, JSON.stringify({ unit: state.unit, scope: state.scope }));
  notify();
}

export function subscribe(fn) {
  listeners.add(fn);
}
