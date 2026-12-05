import { sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { NBSP, dec, int, usd, value } from '../format.js';
import { rate } from '../live.js';
import { roll } from '../roll.js';
import { startOfDay, weekDays } from '../time.js';
import { whoText } from './who.js';

export function renderHero(s) {
  const today = sumSince(s.series, s.unit, startOfDay());
  const week = sumSince(s.series, s.unit, weekDays()[0]);
  const r = rate(s.unit);
  const label = (s.unit === 'tok' ? 'Tokens today, ' : 'Spent today at API prices, ') + whoText(s.scope);
  const todayText = s.unit === 'tok' ? int(today) : dec(today, 2) + NBSP + '$';
  const rateText = s.unit === 'tok' ? int(r) : usd(r);
  const rateUnit = s.unit === 'tok' ? ' a second' : ' an hour';

  mount('hero',
    h('div', {},
      h('span', { class: 'hero-label' }, label),
      h('span', { class: 'hero-today num' }, roll('hero-today', todayText))),
    h('div', { class: 'hero-side num' },
      h('span', { class: 'hero-rate' }, roll('hero-rate', rateText), rateUnit),
      h('span', { class: 'hero-week' }, roll('hero-week', value(week, s.unit)), ' in 7 days')));
}
