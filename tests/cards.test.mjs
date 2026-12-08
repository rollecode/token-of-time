import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.Node = class {};
globalThis.location = { pathname: '/', search: '', hash: '' };
globalThis.matchMedia = () => ({ matches: false });
globalThis.localStorage = { getItem: () => null, setItem() {} };
let mounts = 0;
const el = () => ({ style: {}, setAttribute() {}, append() {}, addEventListener() {} });
globalThis.document = { createElement: el, createElementNS: el, querySelector: () => null, getElementById: () => ({ replaceChildren: () => { mounts++; } }) };

const { renderCards } = await import('../web/js/views/cards.js');
const { state } = await import('../web/js/state.js');

test('plan lines redraw when their histories arrive after the first paint', () => {
  const s = { ...state, snapRev: 1, histories: {} };
  renderCards(s);
  const before = mounts;
  renderCards({ ...s, histories: { 'Claude Ultra': [] }, histRev: s.histRev + 1 });
  assert.equal(mounts, before + 1);
});
