import assert from 'node:assert/strict';
import test from 'node:test';
import { leftText, SHORT } from '../web/js/cards/words.js';
import { FIVE_HOURS, resetsOf, WEEKLY } from '../web/js/cards/resets.js';
import { nextWeekReset } from '../web/js/cards/pace.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const now = 100 * DAY;

test('time left reads in the 2 units that fit its length', () => {
  assert.equal(leftText(DAY + 20 * HOUR + 59 * MINUTE), '1 day, 20 hours');
  assert.equal(leftText(DAY), '1 day, 0 hours');
  assert.equal(leftText(10 * HOUR + 2 * MINUTE + 30 * SECOND), '10 hours, 2 minutes');
  assert.equal(leftText(2 * HOUR + MINUTE), '2 hours, 1 minute');
  assert.equal(leftText(2 * HOUR + 48 * SECOND), '120 minutes, 48 seconds');
  assert.equal(leftText(MINUTE + SECOND), '1 minute, 1 second');
  assert.equal(leftText(48 * SECOND), '48 seconds');
  assert.equal(leftText(-SECOND), '0 seconds');
});

test('the short form has no space inside a unit', () => {
  assert.equal(leftText(DAY + 20 * HOUR, SHORT), '1d, 20h');
  assert.equal(leftText(10 * HOUR + 2 * MINUTE, SHORT), '10h, 2min');
  assert.equal(leftText(MINUTE + 2 * SECOND, SHORT), '1min, 2s');
});

test('a plan with both limits has both resets', () => {
  const d = { weekly_reset: now + DAY, five_hour_reset: now + HOUR };
  assert.deepEqual(resetsOf(d, [], now), [{ id: FIVE_HOURS, at: now + HOUR }, { id: WEEKLY, at: now + DAY }]);
});

test('a plan never seen with a 5 hour limit has only the weekly reset', () => {
  const d = { weekly_reset: now + DAY, five_hour_reset: null };
  assert.deepEqual(resetsOf(d, [{ at: now - DAY, data: d }], now), [{ id: WEEKLY, at: now + DAY }]);
});

test('a 5 hour limit that is not running keeps its row', () => {
  const past = { weekly_reset: now + DAY, five_hour_reset: now - HOUR };
  assert.deepEqual(resetsOf(past, [], now)[0], { id: FIVE_HOURS, at: null });
  const none = { weekly_reset: now + DAY, five_hour_reset: null };
  assert.deepEqual(resetsOf(none, [{ at: now - DAY, data: past }], now)[0], { id: FIVE_HOURS, at: null });
});

test('a week that is over counts to the next one', () => {
  assert.equal(nextWeekReset(now + DAY, now), now + DAY);
  assert.equal(nextWeekReset(now, now), now + 7 * DAY);
  assert.equal(nextWeekReset(now - 8 * DAY, now), now + 6 * DAY);
});
