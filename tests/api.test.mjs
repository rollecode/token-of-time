import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
const calls = [];
let replaced = null;
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
globalThis.location = { search: '?token=read-secret&x=1', pathname: '/costs', hash: '#bills' };
globalThis.history = { state: null, replaceState: (_s, _t, url) => { replaced = url; } };
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url, init });
  return { ok: true, status: 200, json: async () => ({}) };
};

const { api } = await import('../web/js/api.js');

test('the read token goes in a header and leaves the address bar', async () => {
  await api.totals({ from: 1 });
  assert.equal(calls[0].url, '/api/totals?from=1');
  assert.equal(calls[0].init.headers.authorization, 'Bearer read-secret');
  assert.equal(store.get('tot-token'), 'read-secret');
  assert.equal(replaced, '/costs?x=1#bills');
});
