import assert from 'node:assert/strict';
import test from 'node:test';

const { planToday } = await import('../web/js/cards/today.js');
const { DAY, HOUR, startOfDay } = await import('../web/js/time.js');

const now = startOfDay(Date.UTC(2026, 11, 8, 12)) + 15 * HOUR;
const today = startOfDay(now);
const reset = today + 3 * DAY;
const at = (t, used, weeklyReset = reset) => ({ at: t, data: { used, weekly_reset: weeklyReset } });

test('today is use since midnight, compared with yesterday by the same hour', () => {
  const readings = [at(today - DAY - HOUR, 20), at(today - DAY + 15 * HOUR, 26), at(today - HOUR, 30), at(today + 10 * HOUR, 38)];
  assert.deepEqual(planToday(readings, { used: 42, weekly_reset: reset }, now), { today: 12, yesterday: 6 });
});

test('a week that started today counts from zero', () => {
  const start = today + 2 * HOUR;
  const readings = [at(today - HOUR, 90, start), at(today + 5 * HOUR, 4, start + 7 * DAY)];
  assert.equal(planToday(readings, { used: 9, weekly_reset: start + 7 * DAY }, now).today, 9);
});

test('no reading before midnight leaves today unknown', () => {
  const readings = [at(today + 5 * HOUR, 4)];
  assert.deepEqual(planToday(readings, { used: 9, weekly_reset: reset }, now), { today: null, yesterday: null });
});
