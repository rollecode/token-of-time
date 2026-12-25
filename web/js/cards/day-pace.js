import { DAY, HOUR, startOfDay } from '../time.js';
import { weekStart } from './pace.js';

const LOOKBACK = DAY;
// A longer gap between readings says nothing about how fast work burns the limit.
const MAX_GAP = 2 * HOUR;
// Nights stay idle, so a day's share runs until work starts again at 06:00.
const MORNING = 6 * HOUR;

/** The next 06:00 after `now`, local time. */
function nextMorning(now) {
  const today = startOfDay(now) + MORNING;
  return today > now ? today : startOfDay(now + DAY) + MORNING;
}

/** Points per hour while the plan was in use, over the last day of readings. Null without any. */
function busyRate(readings, reset, start, now) {
  let points = 0;
  let time = 0;
  let prev = null;
  for (const r of readings) {
    if (r.data?.weekly_reset !== reset || r.data.used == null || r.at > now || weekStart(r.data) !== start) {
      continue;
    }
    const grew = prev ? r.data.used - prev.data.used : 0;
    if (prev && grew > 0 && r.at - prev.at <= MAX_GAP && r.at >= now - LOOKBACK) {
      points += grew;
      time += r.at - prev.at;
    }
    prev = r;
  }
  return time > 0 ? points / (time / HOUR) : null;
}

/** Where even pace stands at the next 06:00 (or the reset, if sooner), how much of it is left, and how many busy hours that is. */
export function dayPace(pace, readings, now = Date.now()) {
  const endsAt = Math.min(nextMorning(now), pace.reset);
  const end = ((endsAt - pace.start) / (pace.reset - pace.start)) * 100;
  const left = end - pace.used;
  const rate = busyRate(readings, pace.reset, pace.start, now);
  const hours = left > 0 && rate ? left / rate : null;
  return { endsAt, end, left, rate, hours };
}
