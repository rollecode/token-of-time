import { sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { dec, int, usd, value } from '../format.js';
import { rate } from '../live.js';
import { startOfDay, weekDays } from '../time.js';
import { whoText } from './who.js';

export function renderHero(s) {
  const today = sumSince(s.series, s.unit, startOfDay());
  const week = sumSince(s.series, s.unit, weekDays()[0]);
  const r = rate(s.unit);
  const label = (s.unit === 'tok' ? 'Tokens today, ' : 'Spent today at API prices, ') + whoText(s.scope);

  mount('hero',
    h('div', {},
      h('span', { class: 'hero-label' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), label),
      h('span', { class: 'hero-today num' }, s.unit === 'tok' ? int(today) : dec(today, 2) + ' $')),
    h('div', { class: 'hero-side num' },
      h('span', { class: 'hero-rate' }, s.unit === 'tok' ? `${int(r)} a second` : `${usd(r)} an hour`),
      h('span', { class: 'hero-week' }, `${value(week, s.unit)} in 7 days`)));
}
