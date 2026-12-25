import assert from 'node:assert/strict';
import test from 'node:test';

const { promoOf } = await import('../web/js/cards/promo.js');

test('the holiday offer runs from 21.12. 11am PT to 3.1. 4pm PT, for Claude only', () => {
  const start = Date.UTC(2026, 11, 21, 19);
  const end = Date.UTC(2027, 0, 4);
  assert.equal(promoOf('claude', start - 1), null);
  assert.equal(promoOf('claude', start)?.to, end);
  assert.equal(promoOf('claude', end - 1)?.to, end);
  assert.equal(promoOf('claude', end), null);
  assert.equal(promoOf('gemini', start), null);
});
