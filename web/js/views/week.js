import { hourly, sumSince } from '../agg.js';
import { h, mount } from '../dom.js';
import { value } from '../format.js';
import { provider, sortIds } from '../providers.js';
import { roll } from '../roll.js';
import { set } from '../state.js';
import { HOUR, dayLabel, hoursFrom, weekDays } from '../time.js';

const CHART_PX = 218;

function toggles(ids, hidden) {
  return h('div', { class: 'toggles', role: 'group', 'aria-label': 'Providers in the chart' },
    ids.map((id) => {
      const p = provider(id);
      const off = !!hidden[id];
      const swatch = { background: off ? 'transparent' : p.color, boxShadow: `inset 0 0 0 1px ${p.color}` };
      const flip = () => set({ hidden: { ...hidden, [id]: !off } });
      return h('button', { class: 'toggle', 'aria-pressed': String(!off), onclick: flip }, h('span', { class: 'swatch', style: swatch }), p.name);
    }));
}

function bars(per, ids, hours) {
  let max = 0;
  const sums = hours.map((_, i) => ids.reduce((a, id) => a + per.get(id).you[i] + per.get(id).bot[i], 0));
  for (const v of sums) max = Math.max(max, v);

  return h('div', { class: 'bars', role: 'img', 'aria-label': 'Use per hour, stacked by provider' },
    hours.map((_, i) => h('div', { class: 'bar' },
      ids.map((id) => {
        const v = per.get(id).you[i] + per.get(id).bot[i];
        if (!v) return null;
        return h('div', { style: { height: (v / (max || 1)) * CHART_PX + 'px', background: provider(id).color } });
      }))));
}

function dayTotals(rows, unit, hidden) {
  const shown = rows.filter((r) => !hidden[r.provider]);
  return h('div', { class: 'days' },
    weekDays().map((d) => h('div', { class: 'day' },
      h('span', { class: 'day-label' }, dayLabel(d)),
      h('span', { class: 'day-value num' }, roll(`day-${d}`, value(sumSince(shown, unit, d, d + 24 * HOUR), unit))))));
}

export function renderWeek(s) {
  const hours = hoursFrom(weekDays()[0]);
  const per = hourly(s.series, s.unit, hours);
  const ids = sortIds(per.keys());
  const shown = ids.filter((id) => !s.hidden[id]);

  if (!ids.length) {
    mount('week', h('p', { class: 'empty' }, 'No requests in the last 7 days. Start a collector and they show up here within seconds.'));
    return;
  }
  mount('week', toggles(ids, s.hidden), bars(per, shown, hours), dayTotals(s.series, s.unit, s.hidden));
}
