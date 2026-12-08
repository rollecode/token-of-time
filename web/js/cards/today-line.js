import { h } from '../dom.js';
import { NBSP } from '../format.js';
import { setTip } from '../tooltip.js';
import { planToday } from './today.js';

const UP = '▲';
const DOWN = '▼';

const pct = (n) => `${Math.round(n)}${NBSP}%`;

/** "▲ 12 % today": red when today runs ahead of yesterday by the same hour, green when behind. */
export function todayLine(readings, data, now) {
  const { today, yesterday } = planToday(readings, data, now);
  if (today == null) {
    return null;
  }
  const diff = yesterday == null ? 0 : Math.round(today) - Math.round(yesterday);
  const trend = diff > 0 ? 'trend-up' : diff < 0 ? 'trend-down' : 'trend-flat';
  const arrow = diff > 0 ? `${UP}${NBSP}` : diff < 0 ? `${DOWN}${NBSP}` : '';
  const el = h('span', { class: `card-today trend num ${trend}` }, `${arrow}${pct(today)} today`);
  const rows = [{ label: 'Today', value: pct(today) }];
  if (yesterday != null) {
    rows.push({ label: 'Yesterday by this hour', value: pct(yesterday) });
  }
  return setTip(el, { head: 'Weekly limit used', rows });
}
