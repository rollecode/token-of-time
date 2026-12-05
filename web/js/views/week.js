import { hourly, sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { BAR, ignite } from '../fire.js';
import { value } from '../format.js';
import { rateShown } from '../live.js';
import { provider, sortIds } from '../providers.js';
import { roll } from '../roll.js';
import { scroller } from '../scroll.js';
import { set, state } from '../state.js';
import { tick } from '../ticker.js';
import { dayCounts, dayLabel, hourRange, hoursFrom, startOfDay, weekDays } from '../time.js';
import { setTip } from '../tooltip.js';

const CHART_PX = 218;
let lastCtx = '';
let toggleRow = null;
let toggleKey = '';
/** Each hour's total as last drawn, so an hour that grew can burn. */
const drawn = new Map();

function hiddenKey(hidden) {
  return Object.keys(hidden).filter((k) => hidden[k]).sort().join(',');
}

/** The first click shows only that provider; later clicks add or remove one, and removing the last shows all again. */
function pick(ids, id) {
  const hidden = state.hidden;
  if (ids.every((x) => !hidden[x])) return Object.fromEntries(ids.filter((x) => x !== id).map((x) => [x, true]));
  const next = { ...hidden, [id]: !hidden[id] };
  return ids.every((x) => next[x]) ? {} : next;
}

/** Only the hovered provider, while the pointer rests on its name and nothing is picked yet. */
function shownHidden(s, ids) {
  if (!s.preview || !ids.includes(s.preview) || ids.some((x) => s.hidden[x])) return s.hidden;
  return Object.fromEntries(ids.filter((x) => x !== s.preview).map((x) => [x, true]));
}

function buildToggles(ids, hidden) {
  return h('div', { class: 'toggles', role: 'group', 'aria-label': 'Providers in the chart', onmouseleave: () => set({ preview: null }) },
    ids.map((id) => {
      const p = provider(id);
      const off = !!hidden[id];
      const swatch = { background: off ? 'transparent' : p.color, boxShadow: `inset 0 0 0 1px ${p.color}` };
      return h('button', {
        class: 'toggle',
        'aria-pressed': String(!off),
        onclick: () => set({ hidden: pick(ids, id), preview: null }),
        onmouseenter: () => state.preview !== id && set({ preview: id }),
      }, h('span', { class: 'swatch', style: swatch }), p.name);
    }));
}

/** The same row while nothing in it changes, so a hover is not lost when the chart redraws under it. */
function toggles(ids, hidden) {
  const key = ids.join(',') + '|' + hiddenKey(hidden);
  if (key !== toggleKey) {
    toggleRow = buildToggles(ids, hidden);
    toggleKey = key;
  }
  return toggleRow;
}

function barTip(per, ids, i, t, unit) {
  const rows = [];
  let sum = 0;
  for (const id of ids) {
    const v = per.get(id).you[i] + per.get(id).bot[i];
    if (!v) continue;
    sum += v;
    const p = provider(id);
    rows.push({ color: p.color, label: p.name, value: value(v, unit) });
  }
  if (!rows.length) return null;
  if (rows.length > 1) rows.push({ label: 'Total', value: value(sum, unit) });
  return { head: hourRange(t), rows };
}

function bars(per, ids, hours, unit) {
  let max = 0;
  const sums = hours.map((_, i) => ids.reduce((a, id) => a + per.get(id).you[i] + per.get(id).bot[i], 0));
  for (const v of sums) max = Math.max(max, v);

  return h('div', { class: 'bars', role: 'img', 'aria-label': 'Use per hour, stacked by provider' },
    hours.map((t, i) => {
      const el = h('div', { class: 'bar' },
        ids.map((id) => {
          const v = per.get(id).you[i] + per.get(id).bot[i];
          if (!v) return null;
          return h('div', { style: { height: (v / (max || 1)) * CHART_PX + 'px', background: provider(id).color } });
        }));
      const tip = barTip(per, ids, i, t, unit);
      return tip ? setTip(el, tip) : el;
    }));
}

function burnGrown(chart, per, ids, hours, fresh) {
  hours.forEach((t, i) => {
    const sum = ids.reduce((a, id) => a + per.get(id).you[i] + per.get(id).bot[i], 0);
    const before = drawn.get(t);
    drawn.set(t, sum);
    chart.children[i].dataset.fire = `week:${t}`;
    if (!fresh && before !== undefined && sum > before) {
      ignite(chart.children[i], BAR);
    }
  });
}

function todayTick(s, today, sum, hidden = s.hidden) {
  const r = rateShown(s.unit, hidden);
  return tick(`day-${today}`, {
    target: sum,
    rate: s.unit === 'tok' ? r : r / 3600,
    step: s.unit === 'tok' ? 1 : 0.01,
    context: `${s.unit}:${s.scope}:${hiddenKey(hidden)}:${today}`,
    rev: s.snapRev,
    format: (v) => value(v, s.unit),
  });
}

function dayTotals(s, days, hours, snap, hidden) {
  const shown = s.series.filter((r) => !hidden[r.provider]);
  const cols = dayCounts(days, hours).map((n) => `${n}fr`).join(' ');
  const last = days.length - 1;
  const el = h('div', { class: 'days' },
    days.map((d, i) => {
      const next = days[i + 1] ?? Infinity;
      const sum = sumSince(shown, s.unit, d, next);
      const val = i === last ? todayTick(s, d, sum, hidden) : roll(`day-${d}`, value(sum, s.unit), snap);
      return h('div', { class: 'day' },
        h('span', { class: 'day-label' }, dayLabel(d)),
        h('span', { class: 'day-value num' }, val));
    }));
  el.style.setProperty('--day-cols', cols);
  return el;
}

/** Updates today's live ticker rate without re-mounting the week chart. */
export function refreshToday(s) {
  if (!s.series.length) return;
  const today = startOfDay();
  const hidden = shownHidden(s, sortIds(new Set(s.series.map((r) => r.provider))));
  const shown = s.series.filter((r) => !hidden[r.provider]);
  todayTick(s, today, sumSince(shown, s.unit, today), hidden);
}

export function renderWeek(s) {
  const days = weekDays();
  const hours = hoursFrom(days[0]);
  const per = hourly(s.series, s.unit, hours);
  const ids = sortIds(per.keys());
  const hidden = shownHidden(s, ids);
  const shown = ids.filter((id) => !hidden[id]);

  if (!ids.length) {
    mount('week', h('p', { class: 'empty' }, 'No requests in the last 7 days. Start a collector and they show up here within seconds.'));
    return;
  }
  const ctx = `${s.unit}:${s.scope}:${s.snapRev}:${hiddenKey(hidden)}`;
  const snap = ctx !== lastCtx;
  lastCtx = ctx;
  const chart = bars(per, shown, hours, s.unit);
  mount('week', h('h2', {}, 'Last 7 days'), toggles(ids, s.hidden), scroller(chart), dayTotals(s, days, hours, snap, hidden));
  burnGrown(chart, per, shown, hours, snap);
}
