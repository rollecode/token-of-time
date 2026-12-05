import { byProvider, hourly } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { rateNumber, value } from '../format.js';
import { rate } from '../live.js';
import { botColor, provider, sortIds } from '../providers.js';
import { roll } from '../roll.js';
import { scroller } from '../scroll.js';
import { perUnit } from './rate.js';
import { tick } from '../ticker.js';
import { hourRange, hoursFrom, weekDays } from '../time.js';
import { setTip } from '../tooltip.js';

const LANE_PX = 38;
let activeIds = [];
let lastCtx = '';

function tickTip(p, t, you, bot, unit) {
  const rows = [];
  if (you > 0) rows.push({ color: p.color, label: 'You', value: value(you, unit) });
  if (bot > 0) rows.push({ color: botColor(p.color), label: 'Bots', value: value(bot, unit) });
  if (!rows.length) return null;
  return { head: `${p.name}, ${hourRange(t)}`, rows };
}

function ticks(series, p, hours, unit) {
  let max = 0;
  series.you.forEach((v, i) => { max = Math.max(max, v + series.bot[i]); });
  // Whole pixels only: a segment under a pixel draws as a faint stray line on the baseline.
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
    context: `${s.unit}:${s.scope}:${s.snapRev}`,
    format: (v) => (v < zero ? 'idle' : rateNumber(v, s.unit)),
    onRender: (el, v) => el.classList.toggle('faint', v < zero),
  });
}

/** Updates per-provider live rate tickers without re-mounting the lanes. */
export function refreshLanes(s) {
  for (const id of activeIds) laneRate(s, id);
}

export function renderLanes(s) {
  const hours = hoursFrom(weekDays()[0]);
  const per = hourly(s.series, s.unit, hours);
  const totals = byProvider(s.totals, s.unit);
  const ids = sortIds(totals.keys());
  activeIds = ids;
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

  const lanes = ids.map((id) => {
    const p = provider(id);
    const t = totals.get(id);
    const empty = { you: hours.map(() => 0), bot: hours.map(() => 0) };
    return h('div', { class: 'lane' },
      h('div', { class: 'who' }, logo(p.logo, 22),
        h('div', { class: 'stack' }, h('span', { class: 'who-name' }, p.name), h('span', { class: 'who-sub' }, p.vendor))),
      scroller(ticks(per.get(id) || empty, p, hours, s.unit)),
      h('div', { class: 'lane-total num' },
        h('b', {}, roll(`lane-total-${id}`, value(t.you + t.bot, s.unit), snap)),
        h('span', { class: 'lane-rate' }, laneRate(s, id), perUnit(s.unit))));
  });
  mount('lanes', head, lanes);
}
