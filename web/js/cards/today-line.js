import { h } from '../dom.js';
import { setTip } from '../tooltip.js';
import { dayUse } from './today.js';

const UP = '▲';
const DOWN = '▼';
const NEUTRAL = '\u25C6';

/** The line above a card's unit: an icon of fixed width, so lines start their text at the same place. */
function line(trend, icon, text) {
  return h('span', { class: `card-today trend num ${trend}` }, h('span', { class: 'trend-icon', 'aria-hidden': 'true' }, icon), text);
}

/**
 * "▲ 12 % today": red when today runs ahead of yesterday by the same hour, green when behind.
 * Nothing used today, or nothing to compare with, is grey with a neutral diamond.
 * `round` turns a figure into the steps it is shown in, so a change too small to show counts as none.
 */
export function todayLine(readings, data, now, { kind, format, round, head }) {
  const { today, yesterday } = dayUse(readings, data, kind, now);
  if (today == null) {
    return null;
  }
  const diff = round(today) === 0 || yesterday == null ? 0 : round(today) - round(yesterday);
  const trend = diff > 0 ? 'trend-up' : diff < 0 ? 'trend-down' : 'trend-flat';
  const icon = diff > 0 ? UP : diff < 0 ? DOWN : NEUTRAL;
  const rows = [{ label: 'Today', value: format(today) }];
  if (yesterday != null) {
    rows.push({ label: 'Yesterday by this hour', value: format(yesterday) });
  }
  return setTip(line(trend, icon, `${format(today)} today`), { head, rows });
}

/** A grey line with the neutral diamond, for a card with nothing to compare. */
export function quietLine(text) {
  return line('trend-flat', NEUTRAL, text);
}
