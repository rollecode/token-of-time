import assert from 'node:assert/strict';
import test from 'node:test';

const { spotKeeper } = await import('../web/js/mini-spot.js');

const MENU_BAR = 30;

/** A window macOS keeps below the menu bar, at scale 1. */
function fakeWindow(start) {
  const w = { pos: { ...start } };
  w.setPosition = async (p) => (w.pos = { x: p.x, y: Math.max(MENU_BAR, p.y) });
  w.outerPosition = async () => ({ ...w.pos });
  return w;
}

let now = 0;

function keeper(win, saved = {}) {
  const storage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => (saved[k] = v) };
  const dpi = { PhysicalPosition: function (x, y) { this.x = x; this.y = y; } };
  const screens = { currentMonitor: async () => ({ scaleFactor: 1, workArea: { position: { x: 0, y: MENU_BAR }, size: { width: 3440, height: 1410 } } }) };
  return { spot: spotKeeper({ win, dpi, storage, key: 'spot', screens, size: () => ({ w: 300, h: 260 }), clock: () => now }), saved };
}

const card = (win, spot) => ({ x: win.pos.x + spot.pad().left, y: win.pos.y + spot.pad().top });

test('the glow near the menu bar never moves the card or the saved spot', async () => {
  const win = fakeWindow({ x: 3100, y: 40 });
  const { spot, saved } = keeper(win);
  await spot.check(1);
  for (let round = 0; round < 3; round++) {
    await spot.place(1, 60);
    assert.deepEqual(card(win, spot), { x: 3100, y: 40 });
    // macOS settling the window somewhere else later reads as no drag.
    win.pos.y += 7;
    await spot.check(1);
    assert.deepEqual(card(win, spot), { x: 3100, y: 40 });
    await spot.place(1, 0);
    await spot.check(1);
    assert.deepEqual(win.pos, { x: 3100, y: 40 });
  }
  assert.deepEqual(JSON.parse(saved.spot), { x: 3100, y: 40 });
});

test('a drag moves the saved spot', async () => {
  const win = fakeWindow({ x: 3100, y: 40 });
  const { spot, saved } = keeper(win);
  await spot.check(1);
  spot.drag();
  win.pos = { x: 2000, y: 300 };
  await spot.check(1);
  await spot.check(1);
  assert.deepEqual(JSON.parse(saved.spot), { x: 2000, y: 300 });
  win.pos = { x: 2000, y: 320 };
  await spot.check(1);
  assert.deepEqual(win.pos, { x: 2000, y: 300 });
});

test('a spot saved off screen opens inside it', async () => {
  const win = fakeWindow({ x: 0, y: 0 });
  const { spot } = keeper(win, { spot: JSON.stringify({ x: 3444, y: 444 }) });
  await spot.check(1);
  assert.deepEqual(win.pos, { x: 3140, y: 444 });
});

test('a move long after the app last moved the window stays where it was put', async () => {
  const win = fakeWindow({ x: 3100, y: 40 });
  const { spot, saved } = keeper(win);
  await spot.check(1);
  await spot.place(1, 60);
  await spot.place(1, 0);
  now += 5000;
  win.pos = { x: 1500, y: 600 };
  await spot.check(1);
  await spot.check(1);
  assert.deepEqual(win.pos, { x: 1500, y: 600 });
  assert.deepEqual(JSON.parse(saved.spot), { x: 1500, y: 600 });
});
