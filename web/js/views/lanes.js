import { byProvider, hourly } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { BAR, ignite } from '../fire.js';
import { int, rateNumber, value } from '../format.js';
import { rate } from '../live.js';
import { lookOf } from '../projects/looks.js';
import { botColor, provider } from '../providers.js';
import { roll } from '../roll.js';
import { scroller } from '../scroll.js';
import { set } from '../state.js';
import { tick } from '../ticker.js';
import { hourRange, hoursFrom, weekDays } from '../time.js';
import { setTip } from '../tooltip.js';
import { openDrilldown } from './drilldown.js';
import { perUnit } from './rate.js';

const LANE_PX = 38;
const TOP_PROVIDERS = 3;
let activeIds = [];
let lastCtx = '';
/** Each provider's hourly totals as last drawn, so an hour that grew can burn. */
const drawn = new Map();

function tickTip(p, t, you, bot, unit) {
  const rows = [];
  if (you > 0) rows.push({ color: p.color, label: 'You', value: value(you, unit) });
  if (bot > 0) rows.push({ color: botColor(p.color), label: 'Bots', value: value(bot, unit) });
  if (!rows.length) return null;
  return { head: `${p.name}, ${hourRange(t)}`, rows };
}

function burnGrown(chart, id, series, hours, fresh) {
  hours.forEach((t, i) => {
    const key = `${id}:${t}`;
    const sum = series.you[i] + series.bot[i];
    const before = drawn.get(key);
    drawn.set(key, sum);
    chart.children[i].dataset.fire = `lane:${key}`;
    if (!fresh && before !== undefined && sum > before) {
      ignite(chart.children[i], BAR);
    }
  });
}

function ticks(series, p, hours, unit) {
  let max = 0;
  series.you.forEach((v, i) => { max = Math.max(max, v + series.bot[i]); });
  const px = (v) => (max ? Math.round((v / max) * LANE_PX) : 0);
  return h('div', { class: 'ticks', role: 'img', 'aria-label': `${p.name}, own scale` },
    series.you.map((v, i) => {
      const bot = series.bot[i];
      const total = v + bot > 0 ? Math.max(1, px(v + bot)) : 0;
      const botPx = v > 0 ? Math.min(px(bot), total) : total;
      const el = h('div', { class: 'tick' },
        h('div', { style: { height: total - botPx + 'px', background: p.color } }),
        h('div', { style: { height: botPx + 'px', background: botColor(p.color) } }));
      const tip = tickTip(p, hours[i], v, bot, unit);
      return tip ? setTip(el, tip) : el;
    }));
}

function laneRate(s, id) {
  const isTok = s.unit === 'tok';
  const zero = isTok ? 0.5 : 0.0005;
  return tick(`lane-rate-${id}`, {
    target: rate(s.unit, id),
    monotonic: false,
    step: isTok ? 1 : 0.001,
    context: `${s.unit}:${s.scope}`,
    format: (v) => (v < zero ? 'idle' : rateNumber(v, s.unit)),
    onRender: (el, v) => el.classList.toggle('faint', v < zero),
  });
}

function formatDuration(ms) {
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

function formatIsoDay(iso) {
  const [y, m, d] = (iso || '').split('-');
  if (!y || !m || !d) return iso || '';
  return `${Number(d)}.${Number(m)}.${y}`;
}

function formatDate(ms) {
  const d = new Date(ms);
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
}

function statRow(label, val, sub) {
  return h('div', { class: 'stat-row' },
    h('span', { class: 'stat-label' }, label),
    h('div', { class: 'stat-right' },
      h('span', { class: 'stat-val num' }, val),
      sub ? h('span', { class: 'stat-sub' }, sub) : null));
}

function statsPanel(s) {
  const hl = s.highlights;
  if (!hl) return null;
  const rows = [];
  if (hl.longest_session) {
    const ls = hl.longest_session;
    const name = lookOf(ls.project, s.looks).name;
    rows.push(statRow('Longest session', formatDuration(ls.duration_ms), `${name} on ${ls.machine}`));
  }
  if (hl.peak_agents && hl.peak_agents.count > 0) {
    rows.push(statRow('Most simultaneous agents', int(hl.peak_agents.count), formatDate(hl.peak_agents.at)));
  }
  if (hl.top_project) {
    const tp = hl.top_project;
    const name = lookOf(tp.project, s.looks).name;
    rows.push(statRow('Most tokens in a project', value(s.unit === 'tok' ? tp.tokens : tp.usd, s.unit), name));
  }
  if (hl.busiest_day) {
    const bd = hl.busiest_day;
    rows.push(statRow('Busiest day', value(s.unit === 'tok' ? bd.tokens : bd.usd, s.unit), formatIsoDay(bd.day)));
  }
  if (hl.total_requests > 0) {
    rows.push(statRow('All-time requests', int(hl.total_requests), `${int(hl.total_machines)} hosts \u00B7 ${int(hl.total_projects)} projects`));
  }
  if (!rows.length) return null;
  return h('aside', { class: 'lane-stats', 'aria-label': 'Records' },
    h('div', { class: 'lane-head' }, h('span', {}, 'Records')),
    rows);
}

/** Updates per-provider live rate tickers without re-mounting the lanes. */
export function refreshLanes(s) {
  for (const id of activeIds) laneRate(s, id);
}

export function renderLanes(s) {
  const hours = hoursFrom(weekDays()[0]);
  const per = hourly(s.series, s.unit, hours);
  const totals = byProvider(s.totals, s.unit);
  const ids = [...totals.keys()].sort((a, b) => {
    const ta = totals.get(a);
    const tb = totals.get(b);
    return (tb.you + tb.bot) - (ta.you + ta.bot);
  });
  const open = Boolean(s.expanded?.lanes);
  const shown = open ? ids : ids.slice(0, TOP_PROVIDERS);
  activeIds = shown;
  if (!ids.length) {
    mount('lanes');
    return;
  }

  const ctx = `${s.unit}:${s.scope}:${s.snapRev}`;
  const snap = ctx !== lastCtx;
  lastCtx = ctx;

  const head = h('div', { class: 'lane-head' },
    h('span', {}, 'Provider'),
    h('span', { style: { textAlign: 'right' } }, s.unit === 'tok' ? 'Tokens, 7 days' : 'Dollars, 7 days'));

  const lanes = shown.map((id) => {
    const p = provider(id);
    const t = totals.get(id);
    const empty = { you: hours.map(() => 0), bot: hours.map(() => 0) };
    const series = per.get(id) || empty;
    const chart = ticks(series, p, hours, s.unit);
    burnGrown(chart, id, series, hours, snap);
    return h('div', { class: 'lane drill-clickable', onclick: () => openDrilldown('provider', id, p.name) },
      h('div', { class: 'who' }, logo(p.logo, 22),
        h('div', { class: 'stack' }, h('span', { class: 'who-name' }, p.name), h('span', { class: 'who-sub' }, p.vendor))),
      scroller(chart),
      h('div', { class: 'lane-total num' },
        h('b', {}, roll(`lane-total-${id}`, value(t.you + t.bot, s.unit), snap)),
        h('span', { class: 'lane-rate' }, laneRate(s, id), perUnit(s.unit))));
  });

  const toggle = ids.length > TOP_PROVIDERS
    ? h('button', {
      class: 'show-all',
      onclick: () => set({ expanded: { ...s.expanded, lanes: !open } }),
    }, open ? 'Show fewer' : `Show all (${ids.length} providers)`)
    : null;

  const left = h('div', { class: 'lanes-main' }, head, lanes, toggle);
  const right = statsPanel(s);
  mount('lanes', h('div', { class: right ? 'lanes-grid' : 'lanes-single' }, left, right));
}
