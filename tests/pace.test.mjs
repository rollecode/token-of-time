import assert from 'node:assert/strict';
import test from 'node:test';

const { paceGap } = await import('../web/js/cards/pace.js');

test('pace gap rounds to whole points', () => {
  assert.equal(paceGap(4.4), 4);
  assert.equal(paceGap(-3.6), -4);
});

test('a point either way shows; under half a point counts as on pace', () => {
  assert.equal(paceGap(1.4), 1);
  assert.equal(paceGap(-1.4), -1);
  assert.equal(paceGap(0.4), 0);
  assert.equal(paceGap(-0.4), 0);
});

test('a week that started over early runs from that moment to the reset', async () => {
  const { weekPace } = await import('../web/js/cards/pace.js');
  const HOUR = 3_600_000;
  const p = weekPace({ used: 10, weekly_reset: 48 * HOUR, since: 0 }, 24 * HOUR);
  assert.equal(p.start, 0);
  assert.equal(p.even, 50);
  assert.equal(p.projected, 20);
});

const DAY = 86_400_000;
const RESET = 7 * DAY;
const read = (at, used, since) => ({ at, data: { used, weekly_reset: RESET, ...(since == null ? {} : { since }) } });

test('a plain week draws one line from zero to now', async () => {
  const { weekLine } = await import('../web/js/cards/pace.js');
  const readings = [{ at: -DAY, data: { used: 90, weekly_reset: 0 } }, read(DAY, 10), read(2 * DAY, 20)];
  assert.deepEqual(weekLine({ used: 25, weekly_reset: RESET }, readings, 3 * DAY), [[0, 0], [DAY, 10], [2 * DAY, 20], [3 * DAY, 25]]);
});

test('an early reset keeps the days before it and drops straight to zero', async () => {
  const { weekLine } = await import('../web/js/cards/pace.js');
  const readings = [read(DAY, 40), read(2 * DAY, 59), read(4 * DAY, 3, 3 * DAY)];
  assert.deepEqual(weekLine({ used: 8, weekly_reset: RESET, since: 3 * DAY }, readings, 5 * DAY), [
    [0, 0], [DAY, 40], [2 * DAY, 59], [3 * DAY, 59], [3 * DAY, 0], [4 * DAY, 3], [5 * DAY, 8],
  ]);
});

test('a reset shows before the history has a reading after it', async () => {
  const { weekLine } = await import('../web/js/cards/pace.js');
  assert.deepEqual(weekLine({ used: 0, weekly_reset: RESET, since: 2 * DAY }, [read(DAY, 40)], 3 * DAY), [
    [0, 0], [DAY, 40], [2 * DAY, 40], [2 * DAY, 0], [3 * DAY, 0],
  ]);
});
