import { h, mount } from '../dom.js';
import { load } from '../load.js';
import { set } from '../state.js';
import { dayLabel, weekDays } from '../time.js';

const SCOPES = [['all', 'Everything'], ['company', 'Company'], ['personal', 'Personal']];
const UNITS = [['tok', 'Tokens'], ['usd', 'Dollars']];

function tabs(label, options, current, pick) {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': label },
    options.map(([key, text]) => h('button', { class: 'tab', 'aria-pressed': String(key === current), onclick: () => pick(key) }, text)));
}

function pickScope(scope) {
  set({ scope, hidden: {} });
  load().catch((e) => console.error(e));
}

export function renderHeader(s) {
  const days = weekDays();
  mount('header',
    h('div', { class: 'brand' },
      h('span', { class: 'wordmark' }, 'Token of time'),
      h('span', { class: 'range' }, `${dayLabel(days[0])} to ${dayLabel(days[days.length - 1])}`)),
    h('div', { class: 'controls' },
      tabs('Whose use', SCOPES, s.scope, pickScope),
      h('span', { class: 'divider', 'aria-hidden': 'true' }),
      tabs('Unit', UNITS, s.unit, (unit) => set({ unit }))));
}
