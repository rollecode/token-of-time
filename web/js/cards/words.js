const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function unit(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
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
