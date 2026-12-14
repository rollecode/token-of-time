import { h } from '../dom.js';
import { setTip } from '../tooltip.js';
import { NBSP } from '../format.js';
import { dayPace } from './day-pace.js';
import { paceGap } from './pace.js';
import { WEEKLY, dayUse } from './today.js';

const NS = 'http://www.w3.org/2000/svg';

// One box for all 3 shapes, so they match in size whatever font the page falls back to.
export const UP = 'M5 1 9.5 9H.5z';
export const DOWN = 'M.5 1h9L5 9z';
const NEUTRAL = 'M5-.5 10.5 5 5 10.5-.5 5z';

export function shape(d) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'trend-icon');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** The line above a card's unit: an icon of fixed width, so lines start their text at the same place. */
function line(trend, icon, text) {
  return h('span', { class: `card-today trend num ${trend}` }, shape(icon), text);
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

const pct = (n) => `${Math.round(n)}${NBSP}%`;

const ON_PACE = 'on pace today';

/** A plan on even pace: green, as staying on pace is the goal. */
export function onPaceLine() {
  return line('trend-down', NEUTRAL, ON_PACE);
}

/** "▲ 4 % over today": the week's use against where even pace stands at the next 06:00, red when over, green when under or on pace. */
export function paceLine(readings, data, now, pace) {
  const day = dayPace(pace, readings, now);
  const gap = paceGap(pace.used - day.end);
  const trend = gap > 0 ? 'trend-up' : 'trend-down';
  const icon = gap > 0 ? UP : gap < 0 ? DOWN : NEUTRAL;
  const text = gap > 0 ? `${pct(gap)} over today` : gap < 0 ? `${pct(-gap)} under today` : ON_PACE;
  const rows = [{ label: 'Used', value: pct(pace.used) }, { label: 'Even pace by 06:00', value: pct(day.end) }];
  const { today } = dayUse(readings, data, WEEKLY, now);
  if (today != null) {
    rows.push({ label: 'Used today', value: pct(today) });
  }
  return setTip(line(trend, icon, text), { head: 'Weekly limit', rows });
}

/** A grey line with the neutral diamond, for a card with nothing to compare. */
export function quietLine(text) {
  return line('trend-flat', NEUTRAL, text);
}
