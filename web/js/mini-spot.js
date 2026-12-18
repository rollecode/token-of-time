import { onScreen, screenArea } from './mini-screen.js';

/**
 * Keeps the card's top-left corner, the anchor, where the user left it. Any move the app did not
 * make becomes the new anchor; the app never moves the window back. Positions are physical pixels, room is logical.
 */
export function spotKeeper({ win, dpi, storage, key, screens, size }) {
  let anchor = null;
  let placed = null;
  let pad = { top: 0, left: 0, rest: 0 };

  /** Moves the window so the card's corner sits on the anchor, never above or left of the screen, so macOS has nothing to push. */
  async function place(scale, room) {
    const r = Math.round(room * scale);
    const area = await screenArea(screens).catch(() => null);
    const edge = (at, start) => (area ? Math.max(at - r, Math.min(at, start)) : at - r);
    const want = { x: edge(anchor.x, area?.x), y: edge(anchor.y, area?.y) };
    await win.setPosition(new dpi.PhysicalPosition(want.x, want.y));
    const real = await win.outerPosition();
    placed = { x: real.x, y: real.y };
    // Wayland never lets a window move itself; the room on those sides then shrinks to nothing.
    const left = (corner, got) => Math.min(room, Math.max(0, (corner - got) / scale));
    pad = { top: left(anchor.y, real.y), left: left(anchor.x, real.x), rest: room };
    return pad;
  }

  /** Puts the card back where it was left, inside a screen in case the screens changed since. */
  async function restore() {
    const saved = JSON.parse(storage.getItem(key) || 'null');
    if (!saved) return;
    await win.setPosition(new dpi.PhysicalPosition(saved.x, saved.y));
    const area = await screenArea(screens);
    if (!area) return;
    const spot = onScreen(saved, size(area.scale), area);
    if (spot.x !== saved.x || spot.y !== saved.y) await win.setPosition(new dpi.PhysicalPosition(spot.x, spot.y));
  }

  /** A move the app did not make becomes the anchor. */
  async function check(scale) {
    if (!anchor && !placed) await restore();
    const pos = await win.outerPosition();
    if (anchor && placed && pos.x === placed.x && pos.y === placed.y) return false;
    anchor = { x: pos.x + Math.round(pad.left * scale), y: pos.y + Math.round(pad.top * scale) };
    placed = { x: pos.x, y: pos.y };
    storage.setItem(key, JSON.stringify(anchor));
    return false;
  }

  return { place, check, pad: () => pad };
}
