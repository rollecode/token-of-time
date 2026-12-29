import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem() {} };

const { clipBand, clipLine, zoomRange, zoomWindow } = await import('../web/js/cards/zoom.js');

const DAY = 86_400_000;

test('the widest zoom shows the whole week', () => {
  assert.deepEqual(zoomWindow(0, 0, 7 * DAY, 5 * DAY), [0, 7 * DAY]);
});

test('a zoomed week keeps now near the right edge and stays inside the week', () => {
  const [from, to] = zoomWindow(1, 0, 7 * DAY, 5 * DAY);
  assert.equal(to - from, 3 * DAY);
  assert.equal(Math.round(((5 * DAY - from) / (to - from)) * 10), 9);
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

test('a zoomed chart runs from the lowest value in view to just above the highest', () => {
  assert.deepEqual(zoomRange([[0, 20], [5, 25], [9, 30]]), [20, 31]);
});

test('a flat line keeps a few points of height and never starts under zero', () => {
  assert.deepEqual(zoomRange([[0, 30], [9, 30]]), [25, 30.5]);
  assert.deepEqual(zoomRange([[0, 1], [9, 1]]), [0, 1.5]);
  assert.equal(zoomRange([]), null);
});

test('a rising line is cut where it leaves the height in view', () => {
  assert.deepEqual(clipBand([[0, 0], [10, 100]], 20, 40), [[2, 20], [4, 40]]);
  assert.deepEqual(clipBand([[0, 50], [10, 100]], 20, 40), []);
});
