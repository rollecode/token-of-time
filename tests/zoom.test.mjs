import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem() {} };

const { clipLine, zoomWindow } = await import('../web/js/cards/zoom.js');

const DAY = 86_400_000;

test('the widest zoom shows the whole week', () => {
  assert.deepEqual(zoomWindow(0, 0, 7 * DAY, 5 * DAY), [0, 7 * DAY]);
});

test('a zoomed week keeps now two thirds in and stays inside the week', () => {
  assert.deepEqual(zoomWindow(1, 0, 7 * DAY, 5 * DAY), [3 * DAY, 6 * DAY]);
  assert.deepEqual(zoomWindow(2, 0, 7 * DAY, 6.9 * DAY), [6 * DAY, 7 * DAY]);
  assert.deepEqual(zoomWindow(2, 0, 7 * DAY, 0.1 * DAY), [0, DAY]);
});

test('a line is cut at the window edges', () => {
  const line = [[0, 0], [10, 10], [20, 20], [30, 30]];
  assert.deepEqual(clipLine(line, 5, 25), [[5, 5], [10, 10], [20, 20], [25, 25]]);
  assert.deepEqual(clipLine(line, 40, 50), []);
});

test('an early reset drop inside the window keeps both its points', () => {
  const line = [[0, 0], [10, 30], [10, 0], [20, 5]];
  assert.deepEqual(clipLine(line, 5, 20), [[5, 15], [10, 30], [10, 0], [20, 5]]);
});
