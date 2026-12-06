import { h, mount } from '../dom.js';
import { load } from '../load.js';
import { go } from '../router.js';
import { set } from '../state.js';
import { hourglass, hoverHourglass } from './hourglass.js';

const VIEWS = [['usage', 'Usage'], ['costs', 'Costs'], ['crons', 'Crons']];
const SCOPES = [['all', 'Everything'], ['company', 'Company'], ['personal', 'Personal']];
const UNITS = [['tok', 'tok', 'Tokens'], ['usd', '$', 'Dollars']];

/** Line icons for the phone's bottom bar, on a 24 by 24 grid. */
const ICONS = {
  usage: 'M7 3h10M7 21h10M8 3v2.5L12 12l-4 6.5V21M16 3v2.5L12 12l4 6.5V21',
  costs: 'M17 6.5a7 7 0 1 0 0 11M4 10h9M4 14h9',
  crons: 'M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4h4M12 7.5V12l3 2',
  company: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  personal: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21c1.4-3.8 4.2-5.6 7.5-5.6s6.1 1.8 7.5 5.6',
};
const FILTERS = [['company', 'Company'], ['personal', 'Personal']];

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

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

function barItem(name, label, on, pick) {
  return h('button', { class: 'bb-item', 'aria-pressed': String(on), onclick: pick }, icon(name), label);
}

/** Phones: the views, then Company and Personal as filters; neither on shows everything. */
function bottomBar(s) {
  return h('nav', { class: 'bottombar', 'aria-label': 'Views and filters' },
    VIEWS.map(([key, text]) => barItem(key, text, s.view === key, () => go(key))),
    h('span', { class: 'bb-sep', 'aria-hidden': 'true' }),
    FILTERS.map(([key, text]) => barItem(key, text, s.scope === key, () => pickScope(s.scope === key ? 'all' : key))));
}

export function renderHeader(s) {
  mount('header',
    h('a', {
      class: 'wordmark',
      href: '/',
      'aria-label': 'Token of time',
      onclick: goHome,
      onmouseenter: () => hoverHourglass(true),
      onmouseleave: () => hoverHourglass(false),
    }, hourglass()),
    h('nav', { class: 'views' }, tabs('View', VIEWS, s.view, go)),
    h('div', { class: 'scopes' }, tabs('Whose', SCOPES, s.scope, pickScope)),
    unitToggle(s),
    bottomBar(s));
}
