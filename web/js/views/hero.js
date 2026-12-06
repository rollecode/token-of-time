import { sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { MARK, ignite } from '../fire.js';
import { NBSP, dec, int, rateNumber, value } from '../format.js';
import { agentsRunning, rate } from '../live.js';
import { tick } from '../ticker.js';
import { DAY, startOfDay, weekDays } from '../time.js';
import { updateTrendEl } from '../trend.js';
import { perUnit } from './rate.js';
import { heroLabel } from './who.js';

let built = '';
let dayTrendEl = null;
let weekTrendEl = null;
let agentsEl = null;

/** "3 agents running", or a dim "Nothing running" in the same space so the column does not jump. */
function showAgents(el, n) {
  const key = String(n);
  if (el.dataset.n === key) return;
  el.dataset.n = key;
  el.classList.toggle('idle', !n);
  const words = n ? [h('strong', {}, key), ` ${n === 1 ? 'agent' : 'agents'} running`] : ['Nothing running'];
  el.replaceChildren(h('span', { class: 'agents-dot', 'aria-hidden': 'true' }), ...words);
}

function sumBetween(series, unit, from, to) {
  let total = 0;
  for (const r of series) {
    if (r.t >= from && r.t < to) total += unit === 'tok' ? r.tokens : r.usd;
  }
  return total;
}

export function renderHero(s) {
  const day = startOfDay();
  const today = sumSince(s.series, s.unit, day);
  const week = sumSince(s.series, s.unit, weekDays()[0]);
  const prevWeek = (s.prevTotals || []).reduce((sum, r) => sum + (s.unit === 'tok' ? r.tokens : r.usd), 0);
  const yesterdaySameTime = sumBetween(s.series, s.unit, day - DAY, Date.now() - DAY);
  const allTime = (s.allTimeTotals || []).reduce((sum, r) => sum + (s.unit === 'tok' ? r.tokens : r.usd), 0);
  const r = rate(s.unit);
  const perSec = s.unit === 'tok' ? r : r / 3600;
  const step = s.unit === 'tok' ? 1 : 0.01;
  const ctx = `${s.unit}:${s.scope}`;

  const todayEl = tick('hero-today', {
    target: today,
    rate: perSec,
    step,
    context: `${ctx}:${day}`,
    rev: s.snapRev,
    format: (v) => (s.unit === 'tok' ? int(v) : dec(v, 2) + NBSP + '$'),
  });
  const rateEl = tick('hero-rate', {
    target: r,
    monotonic: false,
    step: s.unit === 'tok' ? 1 : 0.001,
    context: ctx,
    format: (v) => rateNumber(v, s.unit),
  });
  const weekEl = tick('hero-week', {
    target: week,
    rate: perSec,
    step,
    context: ctx,
    rev: s.snapRev,
    format: (v) => value(v, s.unit),
  });
  const allTimeEl = tick('hero-all-time', {
    target: allTime,
    rate: perSec,
    step,
    context: ctx,
    rev: s.snapRev,
    format: (v) => value(v, s.unit),
  });

  const key = `${s.unit}:${s.scope}`;
  if (built !== key) {
    built = key;
    dayTrendEl = h('span', { class: 'trend num hero-trend', hidden: true });
    weekTrendEl = h('span', { class: 'trend num hero-trend', hidden: true });
    const todaySpan = h('span', { class: 'hero-today num' }, todayEl);
    const [head, more] = heroLabel(s.unit, s.scope);
    mount('hero',
      h('div', {},
        h('span', { class: 'hero-label' }, h('span', {}, head, h('span', { class: 'hero-label-more' }, more)), dayTrendEl),
        todaySpan),
      h('div', { class: 'hero-side num' },
        h('span', { class: 'hero-rate' }, rateEl, perUnit(s.unit)),
        h('span', { class: 'hero-week' },
          h('strong', {}, weekEl), ' in 7 days', weekTrendEl,
          h('span', { class: 'hero-sep' }, ' \u00B7 '),
          h('strong', {}, allTimeEl), ' all time'),
        agentsEl = h('span', { class: 'hero-agents' })));
  }
  const running = agentsRunning();
  showAgents(agentsEl, running);
  if (running) ignite(agentsEl.firstChild, MARK);
  updateTrendEl(dayTrendEl, today, yesterdaySameTime, 'Today vs yesterday by this hour');
  updateTrendEl(weekTrendEl, week, prevWeek, 'Last 7 days vs previous 7 days');
}
