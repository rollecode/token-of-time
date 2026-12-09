import { h } from '../dom.js';
import { NBSP } from '../format.js';
import { startOfDay } from '../time.js';
import { dayPace } from './day-pace.js';

const pct = (n) => `${Math.round(n)}${NBSP}%`;
const b = (text) => h('strong', {}, text);
/** Clauses wrap as wholes, so a narrow card breaks the sentence at its commas. */
const clause = (...parts) => h('span', { class: 'clause' }, ...parts);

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

/** "Tomorrow at 06:00 we are at 60 %, 10 % left, roughly 6 hours." */
export function dayLine(pace, readings, now) {
  const day = dayPace(pace, readings, now);
  const ends = clause(`${whenText(day, pace, now)} we are at `, b(pct(day.end)), ',');
  if (Math.round(day.left) <= 0) {
    return h('p', { class: 'card-line' }, ends, ' ', clause("today's share is used up."));
  }
  const left = clause(b(pct(day.left)), day.hours == null ? ' left.' : ' left,');
  const hours = day.hours == null ? null : clause('roughly ', b(hoursText(day.hours)), '.');
  return h('p', { class: 'card-line' }, ends, ' ', left, hours ? ' ' : null, hours);
}
