import assert from 'node:assert/strict';
import test from 'node:test';

const { onScreen } = await import('../web/js/mini-screen.js');

const area = { x: 0, y: 30, w: 3440, h: 1410 };
const size = { w: 300, h: 284 };

test('a spot inside the screen stays put', () => {
  assert.deepEqual(onScreen({ x: 3120, y: 444 }, size, area), { x: 3120, y: 444 });
});

test('a spot saved on a wider screen moves back inside', () => {
  assert.deepEqual(onScreen({ x: 3444, y: 444 }, size, area), { x: 3140, y: 444 });
});

test('a spot above or left of the screen moves in', () => {
  assert.deepEqual(onScreen({ x: -500, y: 0 }, size, area), { x: 0, y: 30 });
});
