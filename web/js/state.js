import { viewOf } from './router.js';

const SAVED = 'tot-view';
const listeners = new Set();
let queued = false;

const saved = JSON.parse(localStorage.getItem(SAVED) || '{}');

export const state = {
  view: viewOf(),
  loaded: false,
  costsLoaded: false,
  unit: saved.unit || 'tok',
  scope: saved.scope || 'all',
  hidden: {},
  totals: [],
  prevTotals: [],
  allTimeTotals: [],
  series: [],
  seriesProjects: [],
  machines: [],
  prevMachines: [],
  projects: [],
  prevProjects: [],
  allTimeProjects: [],
  models: [],
  sessions: [],
  highlights: null,
  looks: [],
  snapshots: [],
  histories: {},
  feed: [],
  recent: [],
  costs: { subscriptions: [], bills: [], usd_to_eur: null },
  mail: { configured: false, mailboxes: [], unmatched: [] },
  layout: [],
  resets: [],
  costsRev: 0,
  snapRev: 0,
  histRev: 0,
  editing: null,
  periods: { machines: 'week', projects: 'week', models: 'week', sessions: 'week' },
  expanded: { machines: false, projects: false, models: false, sessions: false, lanes: false },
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
