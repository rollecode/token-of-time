import { NBSP } from './format.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

/** "3 d 4 h", "2 h 30 min" or "12 min" until a moment. */
export function untilText(at, now = Date.now()) {
  const left = Math.max(0, at - now);
  const days = Math.floor(left / DAY);
  const hours = Math.floor((left % DAY) / HOUR);
  const minutes = Math.ceil((left % HOUR) / MINUTE);
  if (days > 0) return `${days}${NBSP}d ${hours}${NBSP}h`;
  if (hours > 0) return `${hours}${NBSP}h ${minutes}${NBSP}min`;
  return `${minutes}${NBSP}min`;
}

/** Share of a window already gone, as a percent: where even use would be now. */
export function evenPace(resetAt, length, now = Date.now()) {
  const gone = length - (resetAt - now);
  return Math.min(100, Math.max(0, (gone / length) * 100));
}
