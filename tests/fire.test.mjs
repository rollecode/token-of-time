import assert from 'node:assert/strict';
import test from 'node:test';

// Anything the 2D context or a gradient is asked for answers with another no-op.
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop });
let frame = null;
let layer = null;
globalThis.Node = class {};
globalThis.matchMedia = () => ({ matches: false });
globalThis.requestAnimationFrame = (f) => { frame = f; return 0; };
globalThis.devicePixelRatio = 3;
globalThis.CSS = { escape: (s) => s };
globalThis.document = {
  createElement: () => ({ style: {}, getContext: () => noop, setAttribute() {}, append() {} }),
  body: { append: (el) => { layer = el; } },
  querySelector: () => null,
};

const { MARK, ignite } = await import('../web/js/fire.js');

test('the fire layer is exactly the drawn viewport, so flames sit on what burns', () => {
  // iPhone Safari with its toolbar showing: 100vh is taller than innerHeight.
  globalThis.innerWidth = 390;
  globalThis.innerHeight = 664;
  const el = { dataset: {}, isConnected: true, style: { setProperty() {}, removeProperty() {} },
    getBoundingClientRect: () => ({ left: 20, top: 400, width: 12, height: 12 }) };
  ignite(el, MARK);
  frame(performance.now());
  assert.deepEqual([layer.style.width, layer.style.height], ['390px', '664px']);
});
