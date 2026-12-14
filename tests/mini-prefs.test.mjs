import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ignored } from '../web/js/mini-prefs.js';

test('ignored phrases match with exact letter case', () => {
  const phrases = ['Nothing urgent'];
  assert.equal(ignored({ text: 'Nothing urgent in the last 20 minutes.' }, phrases), true);
  assert.equal(ignored({ text: 'nothing urgent, but the deploy failed' }, phrases), false);
  assert.equal(ignored({ text: 'The deploy failed.' }, phrases), false);
  assert.equal(ignored({}, phrases), false);
});
