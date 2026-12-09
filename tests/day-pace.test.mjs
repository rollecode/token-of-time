import assert from 'node:assert/strict';
import test from 'node:test';

const { dayPace } = await import('../web/js/cards/day-pace.js');
const { DAY, HOUR, startOfDay } = await import('../web/js/time.js');

const WEEK = 7 * DAY;
const now = startOfDay(Date.UTC(2026, 11, 9, 12)) + 15 * HOUR;
const today = startOfDay(now);
const start = today - 3 * DAY;
const reset = start + WEEK;
const at = (t, used) => ({ at: t, data: { used, weekly_reset: reset } });

test('today ends at the even pace mark for midnight', () => {
  const p = dayPace({ start, reset, used: 50 }, [], now);
  assert.equal(Math.round(p.end * 10) / 10, 57.1);
  assert.equal(Math.round(p.left * 10) / 10, 7.1);
});

test('hours left come from the rate while busy, not the idle gaps', () => {
  // 2 busy hours burned 4 points; the idle hours between them do not slow the rate.
  const readings = [at(now - 6 * HOUR, 40), at(now - 5 * HOUR, 42), at(now - 2 * HOUR, 42), at(now - HOUR, 44)];
  const p = dayPace({ start, reset, used: 44 }, readings, now);
  assert.equal(p.rate, 2);
  assert.equal(Math.round(p.hours * 10) / 10, 6.6);
});

test('no busy readings leaves the hours unknown', () => {
  assert.equal(dayPace({ start, reset, used: 50 }, [at(now - HOUR, 50)], now).hours, null);
});

test('the last day ends at the reset', () => {
  const p = dayPace({ start: today - 6 * DAY - 12 * HOUR, reset: today + 12 * HOUR, used: 90 }, [], now);
  assert.equal(p.end, 100);
});
