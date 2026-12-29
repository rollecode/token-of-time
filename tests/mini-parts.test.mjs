import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { hiddenParts, PARTS, partOn, saveHiddenParts } from '../web/js/mini-parts.js';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
beforeEach(() => store.clear());

test('the card shows its parts until one is unticked', () => {
  assert.ok(PARTS.every(([id]) => partOn(id)));
  saveHiddenParts(['five']);
  assert.equal(partOn('five'), false);
  assert.equal(partOn('week'), true);
});

test('a broken setting counts as none', () => {
  store.set('tot-mini-hidden', '{oops');
  assert.deepEqual(hiddenParts(), []);
  store.set('tot-mini-hidden', '{"a":1}');
  assert.deepEqual(hiddenParts(), []);
});
