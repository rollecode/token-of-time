import assert from 'node:assert/strict';
import test from 'node:test';

const { paceGap } = await import('../web/js/cards/pace.js');

test('pace gap rounds to whole points', () => {
  assert.equal(paceGap(4.4), 4);
  assert.equal(paceGap(-3.6), -4);
});

test('a gap under 2 points counts as on pace', () => {
  assert.equal(paceGap(1.4), 0);
  assert.equal(paceGap(-1.4), 0);
});
