const SECOND = 1000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function unit(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

const MONTH = 30.44 * DAY;
// Under this many days a length reads in days, from it in months.
const MONTH_FROM = 45;

/** "40 minutes", "11 hours", "23 days" or "2 months": how long something lasted, in its largest unit. */
export function lengthText(ms) {
  const left = Math.max(0, ms);
  const minutes = Math.round(left / MINUTE);
  if (minutes < 60) return unit(Math.max(1, minutes), 'minute');
  const hours = Math.round(left / HOUR);
  if (hours < 24) return unit(hours, 'hour');
  const days = Math.round(left / DAY);
  if (days < MONTH_FROM) return unit(days, 'day');
  return unit(Math.round(left / MONTH), 'month');
}

/** "3 days, 12 hours", "2 hours, 23 minutes" or "12 minutes": the two largest units, written out. */
export function spanText(ms) {
  const left = Math.max(0, ms);
  const days = Math.floor(left / DAY);
  const hours = Math.floor((left % DAY) / HOUR);
  const minutes = Math.round((left % HOUR) / MINUTE);
  if (days > 0) return hours ? `${unit(days, 'day')}, ${unit(hours, 'hour')}` : unit(days, 'day');
  if (hours > 0) return minutes ? `${unit(hours, 'hour')}, ${unit(minutes, 'minute')}` : unit(hours, 'hour');
  return unit(Math.max(1, minutes), 'minute');
}

/** Live per-second countdown: "10 hours, 13 minutes, 42 seconds" (or with days when >= 24 h). */
export function countdownText(ms) {
  const left = Math.max(0, Math.floor(ms / SECOND));
  const days = Math.floor(left / 86400);
  const hours = Math.floor((left % 86400) / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = left % 60;
  const parts = [];
  if (days > 0) parts.push(unit(days, 'day'));
  if (days > 0 || hours > 0) parts.push(unit(hours, 'hour'));
  if (days > 0 || hours > 0 || minutes > 0) parts.push(unit(minutes, 'minute'));
  parts.push(unit(seconds, 'second'));
  return parts.join(', ');
}

/** "Wednesday 9.12. at 14:00" */
export function momentText(t) {
  const d = new Date(t);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${DAYS[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}. at ${time}`;
}

/** "31.12." */
export function dayText(t) {
  const d = new Date(t);
  return `${d.getDate()}.${d.getMonth() + 1}.`;
}
