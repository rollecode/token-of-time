import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.Node = class {};
globalThis.requestAnimationFrame = () => 0;
const handlers = {};
globalThis.document = {
  createElement: () => ({
    style: {}, scrollLeft: 0, scrollWidth: 840, clientWidth: 390, isConnected: true,
    setAttribute() {}, append() {}, addEventListener: (type, f) => { handlers[type] = f; },
  }),
};

const { scroller } = await import('../web/js/scroll.js');

test('a redrawn chart is at the newest hour before the next paint, so it never flashes the oldest', async () => {
  const el = scroller();
  await Promise.resolve();
  assert.equal(el.scrollLeft, 450);
});

test('a vertical swipe over the chart scrolls only the page', () => {
  const el = scroller();
  el.scrollLeft = 450;
  handlers.touchstart({ touches: [{ clientX: 100, clientY: 300 }] });
  handlers.touchmove({ touches: [{ clientX: 104, clientY: 260 }] });
  el.scrollLeft = 430;
  handlers.scroll();
  assert.equal(el.scrollLeft, 450);
});
