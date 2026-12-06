import { api } from '../api.js';
import { h, mount } from '../dom.js';
import { int, value } from '../format.js';
import { provider } from '../providers.js';
import { drilldownSkeleton } from '../skeleton.js';
import { state } from '../state.js';
import { DAY } from '../time.js';
import { setTip } from '../tooltip.js';

const RANGES = [
  ['7d', '7 days', 7 * DAY],
  ['30d', '30 days', 30 * DAY],
  ['all', 'All time', 0],
];

let active = null;
let rangeKey = '7d';
let dismissedDiscovery = false;

function fromFor(key) {
  const found = RANGES.find(([k]) => k === key);
  if (!found || found[2] === 0) return 0;
  return Date.now() - found[2];
}

export function closeDrilldown() {
  active = null;
  document.body.style.overflow = '';
  const root = document.getElementById('drilldown');
  if (root) {
    root.hidden = true;
    root.replaceChildren();
  }
}

function miniChart(daily, unit) {
  if (!daily.length) return h('p', { class: 'empty' }, 'No daily activity in this range.');
  const vals = daily.map((d) => (unit === 'tok' ? d.tokens : d.usd));
  const max = Math.max(...vals, 0);
  const bars = daily.map((d, i) => {
    const pct = max > 0 ? Math.max(2, Math.round((vals[i] / max) * 100)) : 0;
    const bar = h('div', { class: 'drill-bar', style: { height: pct + '%' } });
    return setTip(bar, {
      head: d.day,
      rows: [
        { label: unit === 'tok' ? 'Tokens' : 'Cost', value: value(vals[i], unit) },
        { label: 'Requests', value: int(d.requests) },
      ],
    });
  });
  return h('div', { class: 'drill-bars', role: 'img', 'aria-label': 'Daily activity' }, bars);
}

function breakdown(title, items, unit) {
  if (!items || !items.length) return null;
  const max = Math.max(...items.map((x) => (unit === 'tok' ? x.tokens : x.usd)), 0);
  return h('div', { class: 'drill-group' },
    h('h3', {}, title),
    items.map((x) => {
      const amt = unit === 'tok' ? x.tokens : x.usd;
      const pct = max > 0 ? Math.max(1, (amt / max) * 100) : 0;
      return h('div', { class: 'drill-item' },
        h('div', { class: 'drill-item-top' },
          h('span', { class: 'drill-item-label' }, x.label || 'unknown'),
          h('span', { class: 'drill-item-val num' }, `${value(amt, unit)} \u00B7 ${int(x.requests)} req`)),
        h('div', { class: 'drill-track' }, h('div', { class: 'drill-fill', style: { width: pct + '%' } })));
    }));
}

function recentList(events, unit) {
  if (!events || !events.length) return null;
  return h('div', { class: 'drill-group' },
    h('h3', {}, 'Latest requests'),
    events.slice(0, 15).map((e) => {
      const t = new Date(e.ts).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit' });
      const amt = unit === 'tok' ? (e.input + e.output + e.cache_read + e.cache_write) : e.usd;
      const p = provider(e.provider);
      const who = e.user ? `${e.user}@${e.machine}` : e.machine;
      return h('div', { class: 'drill-req' },
        h('span', { class: 'drill-req-time num' }, t),
        h('span', { class: 'drill-req-who' }, `${who} \u00B7 ${e.model || p.name}`),
        h('span', { class: 'drill-req-val num' }, value(amt, unit)));
    }));
}

async function fetchAndRender() {
  if (!active) return;
  const root = document.getElementById('drilldown');
  if (!root) return;
  root.hidden = false;

  const { kind, val, title } = active;
  const unit = state.unit;

  const header = h('div', { class: 'drill-head' },
    h('div', { class: 'drill-title-wrap' },
      h('span', { class: 'drill-kind' }, kind),
      h('h2', {}, title || val)),
    h('div', { class: 'drill-controls' },
      h('div', { class: 'periods', role: 'group', 'aria-label': 'Drill-down range' },
        RANGES.map(([k, label]) => h('button', {
          type: 'button',
          class: 'period',
          'aria-pressed': String(k === rangeKey),
          onclick: () => { rangeKey = k; fetchAndRender(); },
        }, label))),
      h('button', { type: 'button', class: 'drill-close', 'aria-label': 'Close drill-down', onclick: closeDrilldown }, '\u00D7')));

  const body = h('div', { class: 'drill-body' }, drilldownSkeleton());
  const panel = h('div', { class: 'drill-panel', role: 'dialog', 'aria-label': title || val }, header, body);
  root.replaceChildren(panel);

  try {
    const rep = await api.drill({ kind, value: val, from: fromFor(rangeKey), to: Date.now() + 1, scope: state.scope });
    if (!active || active.kind !== kind || active.val !== val) return;
    const summary = h('div', { class: 'drill-summary num' },
      h('div', {}, h('span', { class: 'drill-k' }, 'Tokens'), h('b', {}, value(rep.tokens, 'tok'))),
      h('div', {}, h('span', { class: 'drill-k' }, 'List price'), h('b', {}, value(rep.usd, 'usd'))),
      h('div', {}, h('span', { class: 'drill-k' }, 'Requests'), h('b', {}, int(rep.requests))));
    body.replaceChildren(
      summary,
      miniChart(rep.daily || [], unit),
      h('div', { class: 'drill-cols' },
        kind !== 'model' ? breakdown('Models', rep.by_model, unit) : null,
        kind !== 'project' ? breakdown('Projects', rep.by_project, unit) : null,
        kind !== 'machine' ? breakdown('Logins', rep.by_machine, unit) : null),
      recentList(rep.recent || [], unit));
  } catch (e) {
    body.replaceChildren(h('p', { class: 'empty' }, `Could not load details: ${e.message}`));
  }
}

export function openDrilldown(kind, val, title) {
  active = { kind, val, title: title || val };
  document.body.style.overflow = 'hidden';
  fetchAndRender();
}

export function initDrilldown() {
  const root = document.getElementById('drilldown');
  if (root) {
    root.addEventListener('click', (e) => {
      if (e.target === root) closeDrilldown();
    });
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && active) closeDrilldown();
  });
}

/** Shows a quiet notice when a collector finds unconfigured local AI tools. */
export function renderDiscovery(s) {
  if (dismissedDiscovery) {
    mount('discovery');
    return;
  }
  const items = [];
  for (const snap of s.snapshots || []) {
    if (snap.kind !== 'discover') continue;
    const list = snap.data?.unconfigured || [];
    for (const u of list) {
      items.push({ machine: snap.data?.machine || snap.name, kind: u.kind, path: u.path });
    }
  }
  if (!items.length) {
    mount('discovery');
    return;
  }
  mount('discovery',
    h('div', { class: 'discover-bar' },
      h('div', { class: 'discover-text' },
        h('strong', {}, `${items.length} unconfigured AI ${items.length === 1 ? 'source' : 'sources'} detected`),
        h('span', { class: 'discover-list' }, items.map((i) => `${i.kind} on ${i.machine} (${i.path})`).join(' \u00B7 '))),
      h('button', {
        type: 'button',
        class: 'discover-dismiss',
        'aria-label': 'Dismiss source notice',
        onclick: () => { dismissedDiscovery = true; mount('discovery'); },
      }, 'Dismiss')));
}
