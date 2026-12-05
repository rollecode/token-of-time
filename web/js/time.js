export const HOUR = 3_600_000;
export const WEEK_DAYS = 7;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnights of the last 7 days, oldest first. */
export function weekDays() {
  const out = [];
  for (let i = WEEK_DAYS - 1; i >= 0; i--) {
    const d = new Date(startOfDay());
    d.setDate(d.getDate() - i);
    out.push(d.getTime());
  }
  return out;
}

export function dayLabel(t) {
  const d = new Date(t);
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`;
}

/** Hour starts from `from` to the end of today. */
export function hoursFrom(from) {
  const end = startOfDay() + 24 * HOUR;
  const out = [];
  for (let t = from; t < end; t += HOUR) out.push(t);
  return out;
}
