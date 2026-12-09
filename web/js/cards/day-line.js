import { h } from '../dom.js';
import { NBSP } from '../format.js';
import { startOfDay } from '../time.js';
import { dayPace } from './day-pace.js';

const pct = (n) => `${Math.round(n)}${NBSP}%`;
const b = (text) => h('strong', {}, text);

function hoursText(hours) {
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))} minutes`;
  }
  const n = Math.round(hours);
  return n === 1 ? '1 hour' : `${n} hours`;
}

/** When the day's share runs out: the reset on the last day, else 06:00 this morning or tomorrow. */
function whenText(day, pace, now) {
  if (day.endsAt === pace.reset) {
    return 'At the reset';
  }
  return startOfDay(day.endsAt) === startOfDay(now) ? 'At 06:00' : 'Tomorrow at 06:00';
}

/** "Tomorrow at 06:00 we are at 60 %, about 6 hours left." One line: a card too narrow for the hours drops them (cards.css). */
export function dayLine(pace, readings, now) {
  const day = dayPace(pace, readings, now);
  const hours = day.hours == null ? null : h('span', { class: 'day-hours' }, ', about ', b(hoursText(day.hours)), ' left');
  return h('p', { class: 'card-line day-line' }, `${whenText(day, pace, now)} we are at `, b(pct(day.end)), hours, '.');
}
