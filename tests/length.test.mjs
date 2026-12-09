import assert from 'node:assert/strict';
import test from 'node:test';

const { lengthText } = await import('../web/js/cards/words.js');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test('a length is one rounded unit', () => {
  assert.equal(lengthText(40 * MINUTE), '40 minutes');
  assert.equal(lengthText(11 * HOUR + 20 * MINUTE), '11 hours');
  assert.equal(lengthText(23 * DAY + 5 * HOUR), '23 days');
  assert.equal(lengthText(61 * DAY), '2 months');
});

test('a single request is at least a minute', () => {
  assert.equal(lengthText(0), '1 minute');
});

test('a day and an hour read in the singular', () => {
  assert.equal(lengthText(HOUR), '1 hour');
  assert.equal(lengthText(DAY + 2 * HOUR), '1 day');
});

test('a length rounds to the nearest unit, moving up a unit when it rounds over', () => {
  assert.equal(lengthText(5 * DAY - MINUTE), '5 days');
  assert.equal(lengthText(23 * HOUR + 50 * MINUTE), '1 day');
  assert.equal(lengthText(59 * MINUTE + 50000), '1 hour');
});
