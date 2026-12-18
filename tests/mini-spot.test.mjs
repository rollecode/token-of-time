import assert from 'node:assert/strict';
import test from 'node:test';

const { spotKeeper } = await import('../web/js/mini-spot.js');

const MENU_BAR = 30;

/** A window macOS keeps below the menu bar, at scale 1. */
function fakeWindow(start) {
  const w = { pos: { ...start }, moves: 0 };
  w.setPosition = async (p) => {
    w.moves++;
    w.pos = { x: p.x, y: Math.max(MENU_BAR, p.y) };
  };
  w.outerPosition = async () => ({ ...w.pos });
  return w;
}

function keeper(win, saved = {}) {
  const storage = { getItem: (k) => saved[k] ?? null, setItem: (k, v) => (saved[k] = v) };
  const dpi = { PhysicalPosition: function (x, y) { this.x = x; this.y = y; } };
  const screens = { currentMonitor: async () => ({ scaleFactor: 1, workArea: { position: { x: 0, y: MENU_BAR }, size: { width: 3440, height: 1410 } } }) };
  return { spot: spotKeeper({ win, dpi, storage, key: 'spot', screens, size: () => ({ w: 300, h: 260 }) }), saved };
}

const card = (win, spot) => ({ x: win.pos.x + spot.pad().left, y: win.pos.y + spot.pad().top });

test('the glow near the menu bar never moves the card or the saved spot', async () => {
  const win = fakeWindow({ x: 3100, y: 40 });
  const { spot, saved } = keeper(win);
  await spot.check(1);
  for (let round = 0; round < 3; round++) {
    await spot.place(1, 60);
    assert.deepEqual(win.pos, { x: 3040, y: MENU_BAR });
    assert.deepEqual(card(win, spot), { x: 3100, y: 40 });
    await spot.check(1);
    await spot.place(1, 0);
    await spot.check(1);
    assert.deepEqual(win.pos, { x: 3100, y: 40 });
  }
  assert.deepEqual(JSON.parse(saved.spot), { x: 3100, y: 40 });
});

test('a move is never undone, glowing or not', async () => {
  const win = fakeWindow({ x: 3100, y: 40 });
  const { spot, saved } = keeper(win);
  await spot.check(1);
  await spot.place(1, 60);
  const moves = win.moves;
  win.pos = { x: 1500, y: 600 };
  await spot.check(1);
  await spot.check(1);
  assert.equal(win.moves, moves);
  assert.deepEqual(win.pos, { x: 1500, y: 600 });
  assert.deepEqual(JSON.parse(saved.spot), { x: 1560, y: 610 });
  await spot.place(1, 0);
  assert.deepEqual(win.pos, { x: 1560, y: 610 });
});

test('a spot saved off screen opens inside it', async () => {
  const win = fakeWindow({ x: 0, y: 0 });
  const { spot } = keeper(win, { spot: JSON.stringify({ x: 3444, y: 444 }) });
  await spot.check(1);
  assert.deepEqual(win.pos, { x: 3140, y: 444 });
});
