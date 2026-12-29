const WEEK = 7 * 86_400_000;
const NEAR = 1;

/** Whole points over (+) or under (-) even pace; under half a point counts as on pace (0). */
export function paceGap(points) {
  const n = Math.round(Math.abs(points));
  return n < NEAR ? 0 : Math.sign(points) * n;
}

/** When a reading's week began: a week before its reset, or later when the allowance started over early. */
export const weekStart = (data) => data.since ?? data.weekly_reset - WEEK;

/** The first weekly reset after `now`: the reading's own, or a later one once that has passed. */
export function nextWeekReset(reset, now) {
  if (reset > now) return reset;
  return reset + (Math.floor((now - reset) / WEEK) + 1) * WEEK;
}

/** The plan week's use as [time, used] points; an allowance that started over early drops straight to zero. */
export function weekLine(data, readings, now) {
  let start = data.weekly_reset - WEEK;
  const line = [[start, 0]];
  const inWeek = readings.filter((r) => r.data?.weekly_reset === data.weekly_reset && r.data.used != null && r.at < now);
  for (const { at, data: d } of [...inWeek, { at: now, data }]) {
    const began = weekStart(d);
    if (began < start) {
      continue;
    }
    if (began > start) {
      line.push([began, line.at(-1)[1]], [began, 0]);
      start = began;
    }
    line.push([at, d.used ?? 0]);
  }
  return line;
}

/** Where a weekly plan stands, from its newest reading. */
export function weekPace(data, now = Date.now()) {
  const reset = data.weekly_reset;
  const start = weekStart(data);
  const gone = Math.min(1, Math.max(0, (now - start) / (reset - start)));
  const used = data.used ?? 0;
  const even = gone * 100;
  const ahead = used - even;
  // Too early in the week for a fair guess.
  const projected = gone > 0.03 ? used / gone : null;
  const outAt = used > 0 && projected > 100 ? start + (now - start) * (100 / used) : null;
  return { start, reset, used, even, ahead, projected, outAt };
}

/** Where a month's spend stands and where it is heading. */
export function monthPace(spent, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const gone = (now.getTime() - start) / (end - start);
  const projected = gone > 0.03 ? spent / gone : null;
  return { start, end, gone, projected };
}
