import { h, mount } from '../dom.js';
import { load } from '../load.js';
import { go } from '../router.js';
import { set } from '../state.js';
import { hourglass, hoverHourglass } from './hourglass.js';

const VIEWS = [['usage', 'Usage'], ['costs', 'Costs'], ['crons', 'Crons']];
const SCOPES = [['all', 'Everything'], ['company', 'Company'], ['personal', 'Personal']];
const UNITS = [['tok', 'tok', 'Tokens'], ['usd', '$', 'Dollars']];

function tabs(label, options, current, pick) {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': label },
    options.map(([key, text]) => h('button', { class: 'tab', 'aria-pressed': String(key === current), onclick: () => pick(key) }, text)));
}

function unitToggle(s) {
  const off = s.view === 'costs';
  return h('div', { class: 'unit' + (off ? ' is-disabled' : ''), role: 'group', 'aria-label': 'Unit', 'aria-disabled': off ? 'true' : null },
    UNITS.map(([key, glyph, name]) => h('button', {
      'aria-pressed': String(key === s.unit),
      'aria-label': name,
      disabled: off,
      onclick: () => set({ unit: key }),
    }, glyph)));
}

function pickScope(scope) {
  set({ scope, hidden: {} });
  load().catch((e) => console.error(e));
}

function goHome(e) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
  e.preventDefault();
  go('usage');
}

export function renderHeader(s) {
  mount('header',
    h('a', {
      class: 'wordmark',
      href: '#',
      'aria-label': 'Token of time',
      onclick: goHome,
      onmouseenter: () => hoverHourglass(true),
      onmouseleave: () => hoverHourglass(false),
    }, hourglass()),
    h('nav', { class: 'views' }, tabs('View', VIEWS, s.view, go)),
    h('div', { class: 'scopes' }, tabs('Whose', SCOPES, s.scope, pickScope)),
    unitToggle(s));
}
