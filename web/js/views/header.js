import { h, mount } from '../dom.js';
import { load } from '../load.js';
import { go } from '../router.js';
import { set } from '../state.js';
import { dayLabel, weekDays } from '../time.js';

const VIEWS = [['usage', 'Usage'], ['costs', 'Costs']];
const SCOPES = [['all', 'Everything'], ['company', 'Company'], ['personal', 'Personal']];
const CARDS = [['all', 'Both cards'], ['company', 'Company card'], ['personal', 'Personal card']];
const UNITS = [['tok', 'Tokens'], ['usd', 'Dollars']];

function tabs(label, options, current, pick) {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': label },
    options.map(([key, text]) => h('button', { class: 'tab', 'aria-pressed': String(key === current), onclick: () => pick(key) }, text)));
}

function pickScope(scope) {
  set({ scope, hidden: {} });
  load().catch((e) => console.error(e));
}

function range(s) {
  if (s.view === 'costs') return 'Last 12 months';
  const days = weekDays();
  return `${dayLabel(days[0])} to ${dayLabel(days[days.length - 1])}`;
}

export function renderHeader(s) {
  const costs = s.view === 'costs';
  mount('header',
    h('div', { class: 'brand' },
      h('span', { class: 'wordmark' }, 'Token of time'),
      h('span', { class: 'range' }, range(s))),
    h('div', { class: 'controls' },
      tabs('View', VIEWS, s.view, go),
      h('span', { class: 'divider', 'aria-hidden': 'true' }),
      tabs(costs ? 'Which card' : 'Whose use', costs ? CARDS : SCOPES, s.scope, pickScope),
      costs ? null : h('span', { class: 'divider', 'aria-hidden': 'true' }),
      costs ? null : tabs('Unit', UNITS, s.unit, (unit) => set({ unit }))));
}
