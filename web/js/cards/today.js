import { DAY, startOfDay } from '../time.js';
import { weekStart } from './pace.js';

function monthStart(t) {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

/** A plan's weekly use: the week starts at its reset, or at the next one once that has passed. */
export const WEEKLY = {
  value: (d) => d.used,
  start: (d, t) => {
    if (d.weekly_reset == null) {
      return -Infinity;
    }
    return d.weekly_reset <= t ? d.weekly_reset : weekStart(d);
  },
};

/** A spend feed's month so far: the month starts on the 1st. */
export const MONTHLY = { value: (d) => d.month, start: (_d, t) => monthStart(t) };

/** The last reading with a value at or before `t`, from readings sorted oldest first. */
function readingAt(readings, t, kind) {
  let last = null;
  for (const r of readings) {
    if (r.at > t) {
      break;
    }
    if (r.data && kind.value(r.data) != null) {
      last = r;
    }
  }
  return last;
}

/** The figure at `t`: 0 when its week or month started after the last reading. */
function valueAt(readings, t, kind) {
  const r = readingAt(readings, t, kind);
  if (!r) {
    return null;
  }
  return kind.start(r.data, t) > r.at ? 0 : kind.value(r.data);
}

/** How much the figure grew from `from` to a moment where it stood at `value`, in a period that started at `start`. */
function grownSince(readings, from, start, value, kind) {
  if (start > from) {
    return value;
  }
  const base = valueAt(readings, from, kind);
  return base == null ? null : Math.max(0, value - base);
}

function yesterdayUse(readings, now, kind) {
  const then = now - DAY;
  const r = readingAt(readings, then, kind);
  if (!r) {
    return null;
  }
  return grownSince(readings, startOfDay(then), kind.start(r.data, then), valueAt(readings, then, kind), kind);
}

/** Growth today, and yesterday up to the same hour. Null where the readings do not reach back. */
export function dayUse(readings, data, kind, now = Date.now()) {
  const today = grownSince(readings, startOfDay(now), kind.start(data, now), kind.value(data), kind);
  return { today, yesterday: yesterdayUse(readings, now, kind) };
}
