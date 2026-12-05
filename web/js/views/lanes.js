import { byProvider, hourly } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { int, usd, value } from '../format.js';
import { rate } from '../live.js';
import { provider, sortIds } from '../providers.js';
import { roll } from '../roll.js';
import { hoursFrom, weekDays } from '../time.js';

const LANE_PX = 38;

function ticks(series, p) {
  let max = 0;
  series.you.forEach((v, i) => { max = Math.max(max, v + series.bot[i]); });
  const px = (v) => (max ? (v / max) * LANE_PX : 0) + 'px';
  return h('div', { class: 'ticks', role: 'img', 'aria-label': `${p.name}, own scale` },
    series.you.map((v, i) => h('div', { class: 'tick' },
      h('div', { style: { height: px(v), background: p.color } }),
      h('div', { style: { height: px(series.bot[i]), background: p.color, opacity: '0.45' } }))));
}

function liveText(unit, id) {
  const r = rate(unit, id);
  if (r <= 0) return ['idle', 'idle'];
  return [unit === 'tok' ? `${int(r)} tokens/s` : `${usd(r)} an hour`, ''];
}

export function renderLanes(s) {
  const hours = hoursFrom(weekDays()[0]);
  const per = hourly(s.series, s.unit, hours);
  const totals = byProvider(s.totals, s.unit);
  const ids = sortIds(totals.keys());
  if (!ids.length) {
    mount('lanes');
    return;
  }

  const head = h('div', { class: 'lane-head' },
    h('span', {}, 'Provider'), h('span', {}, 'Each lane has its own scale. Solid: you. Faded: bots.'),
    h('span', { style: { textAlign: 'right' } }, s.unit === 'tok' ? 'Tokens, 7 days' : 'Dollars, 7 days'));

  const lanes = ids.map((id) => {
    const p = provider(id);
    const t = totals.get(id);
    const [live, idle] = liveText(s.unit, id);
    const empty = { you: hours.map(() => 0), bot: hours.map(() => 0) };
    return h('div', { class: 'lane' },
      h('div', { class: 'who' }, logo(p.logo, 22),
        h('div', { class: 'stack' }, h('span', { class: 'who-name' }, p.name), h('span', { class: 'who-sub' }, p.vendor))),
      ticks(per.get(id) || empty, p),
      h('div', { class: 'lane-total num' },
        h('b', {}, roll(`lane-total-${id}`, value(t.you + t.bot, s.unit))),
        h('span', { class: idle ? 'faint' : '' }, roll(`lane-rate-${id}`, live))));
  });
  mount('lanes', head, lanes);
}
