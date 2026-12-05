export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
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

export function hourRange(t) {
  const h1 = String(new Date(t).getHours()).padStart(2, '0');
  const h2 = String((new Date(t).getHours() + 1) % 24).padStart(2, '0');
  return `${dayLabel(t)} ${h1}:00-${h2}:00`;
}

export function currentHour(t = Date.now()) {
  return Math.floor(t / HOUR) * HOUR;
}

/** Hour starts from `from` through the current hour. */
export function hoursFrom(from) {
  const end = currentHour();
  const out = [];
  for (let t = from; t <= end; t += HOUR) out.push(t);
  return out;
}

/** Number of hour slots in `hours` belonging to each day in `days`. */
export function dayCounts(days, hours) {
  return days.map((d, i) => {
    const next = days[i + 1] ?? Infinity;
    let n = 0;
    for (const t of hours) {
      if (t >= d && t < next) n += 1;
    }
    return Math.max(n, 1);
  });
}
