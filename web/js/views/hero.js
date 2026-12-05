import { sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { NBSP, dec, int, rateNumber, value } from '../format.js';
import { rate } from '../live.js';
import { tick } from '../ticker.js';
import { startOfDay, weekDays } from '../time.js';
import { perUnit } from './rate.js';
import { heroLabel } from './who.js';

let built = '';
/** Tokens a second at which the number burns at full heat; heat grows with the logarithm of the rate. */
const FULL_HEAT = 100_000;
const IDLE = 0.5;

function heatOf(tokensPerSec) {
  if (tokensPerSec < IDLE) return 0;
  return Math.min(1, Math.log10(1 + tokensPerSec) / Math.log10(1 + FULL_HEAT));
}

export function renderHero(s) {
  const day = startOfDay();
  const today = sumSince(s.series, s.unit, day);
  const week = sumSince(s.series, s.unit, weekDays()[0]);
  const r = rate(s.unit);
  const perSec = s.unit === 'tok' ? r : r / 3600;
  const step = s.unit === 'tok' ? 1 : 0.01;
  const ctx = `${s.unit}:${s.scope}:${s.snapRev}`;

  const todayEl = tick('hero-today', {
    target: today,
    rate: perSec,
    step,
    context: `${ctx}:${day}`,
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
    format: (v) => value(v, s.unit),
  });

  document.getElementById('hero').style.setProperty('--heat', heatOf(rate('tok')).toFixed(3));

  const key = `${s.unit}:${s.scope}`;
  if (built === key) return;
  built = key;

  const [head, more] = heroLabel(s.unit, s.scope);
  mount('hero',
    h('div', {},
      h('span', { class: 'hero-label' }, h('span', {}, head, h('span', { class: 'hero-label-more' }, more))),
      h('span', { class: 'hero-today num' }, todayEl)),
    h('div', { class: 'hero-side num' },
      h('span', { class: 'hero-rate' }, rateEl, perUnit(s.unit)),
      h('span', { class: 'hero-week' }, weekEl, ' in 7 days')));
}
