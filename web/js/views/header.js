import { h, mount } from '../dom.js';
import { load } from '../load.js';
import { go } from '../router.js';
import { set } from '../state.js';
import { dayLabel, weekDays } from '../time.js';
import { hourglass, hoverHourglass } from './hourglass.js';

const VIEWS = [['usage', 'Usage'], ['costs', 'Costs']];
const SCOPES = [['all', 'Everything'], ['company', 'Company'], ['personal', 'Personal']];
const UNITS = [['tok', 'tok', 'Tokens'], ['usd', '$', 'Dollars']];

function tabs(label, options, current, pick) {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': label },
    options.map(([key, text]) => h('button', { class: 'tab', 'aria-pressed': String(key === current), onclick: () => pick(key) }, text)));
}

function unitToggle(s) {
  return h('div', { class: 'unit', role: 'group', 'aria-label': 'Unit', hidden: s.view === 'costs' },
    UNITS.map(([key, glyph, name]) => h('button', { 'aria-pressed': String(key === s.unit), 'aria-label': name, title: name, onclick: () => set({ unit: key }) }, glyph)));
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

function goHome(e) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
  e.preventDefault();
  go('usage');
}

export function renderHeader(s) {
  mount('header',
    h('div', { class: 'brand' },
      h('a', {
        class: 'wordmark',
        href: '#',
        'aria-label': 'Token of time',
        title: 'Token of time',
        onclick: goHome,
        onmouseenter: () => hoverHourglass(true),
        onmouseleave: () => hoverHourglass(false),
      }, hourglass()),
      h('span', { class: 'range' }, range(s))),
    h('nav', { class: 'controls' },
      tabs('View', VIEWS, s.view, go),
      h('span', { class: 'divider', 'aria-hidden': 'true' }),
      tabs('Whose', SCOPES, s.scope, pickScope)),
    unitToggle(s));
}
