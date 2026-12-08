import { DAY, startOfDay } from '../time.js';

const WEEK = 7 * DAY;

/** The last reading at or before `t`, from readings sorted oldest first. */
function readingAt(readings, t) {
  let last = null;
  for (const r of readings) {
    if (r.at > t) {
      break;
    }
    if (r.data?.used != null) {
      last = r;
    }
  }
  return last;
}

/** Weekly use at `t`: 0 when the week of the last reading had already reset by then. */
function usedAt(readings, t) {
  const r = readingAt(readings, t);
  if (!r) {
    return null;
  }
  const reset = r.data.weekly_reset;
  return reset != null && reset <= t ? 0 : r.data.used;
}

/** Points used from `from` up to a moment whose week started at `weekStart` and stood at `used`. */
function usedSince(readings, from, weekStart, used) {
  if (weekStart > from) {
    return used;
  }
  const base = usedAt(readings, from);
  return base == null ? null : Math.max(0, used - base);
}

function yesterdayUse(readings, now) {
  const then = now - DAY;
  const r = readingAt(readings, then);
  if (!r) {
    return null;
  }
  const reset = r.data.weekly_reset;
  const rolled = reset != null && reset <= then;
  const weekStart = rolled ? reset : reset - WEEK;
  return usedSince(readings, startOfDay(then), weekStart, rolled ? 0 : r.data.used);
}

/** Points of the weekly limit used today, and yesterday up to the same hour. Null where the readings do not reach back. */
export function planToday(readings, data, now = Date.now()) {
  const today = usedSince(readings, startOfDay(now), data.weekly_reset - WEEK, data.used);
  return { today, yesterday: yesterdayUse(readings, now) };
}
