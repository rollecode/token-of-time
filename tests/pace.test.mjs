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
