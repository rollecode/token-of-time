import assert from 'node:assert/strict';
import test from 'node:test';

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const { localOrder, keepOrder } = await import('../web/js/order.js');

test('a browser without its own order takes the shared one', () => {
  assert.deepEqual(localOrder(['week', 'hero']), ['week', 'hero']);
});

test('an order kept in this browser wins over the shared one', () => {
  keepOrder(['cards', 'hero']);
  assert.deepEqual(localOrder(['week', 'hero']), ['cards', 'hero']);
});
