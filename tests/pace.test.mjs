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
