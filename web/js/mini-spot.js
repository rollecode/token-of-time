import { onScreen, screenArea } from './mini-screen.js';

/**
 * Keeps the card's top-left corner, the anchor, where it was dragged. Only a drag moves it:
 * the glow's room, resizes and macOS pushing the window off the menu bar never do.
 * Positions are physical pixels, room is logical.
 */
export function spotKeeper({ win, dpi, storage, key, screens, size }) {
  let anchor = null;
  let placed = null;
  let dragged = false;
  let pad = { top: 0, left: 0, rest: 0 };

  /** Moves the window so the card's corner sits on the anchor; the room shrinks where macOS pushed it. */
  async function place(scale, room) {
    const want = { x: anchor.x - Math.round(room * scale), y: anchor.y - Math.round(room * scale) };
    await win.setPosition(new dpi.PhysicalPosition(want.x, want.y));
    const real = await win.outerPosition();
    placed = { x: real.x, y: real.y };
    // Wayland never lets a window move itself; the room on those sides then shrinks to nothing.
    const left = (got, asked) => Math.min(room, Math.max(0, room - (got - asked) / scale));
    pad = { top: left(real.y, want.y), left: left(real.x, want.x), rest: room };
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

  /** A drag moves the anchor; any other move puts the card back on it. Returns whether the room changed. */
  async function check(scale) {
    if (!anchor && !placed) await restore();
    const pos = await win.outerPosition();
    const moved = !placed || pos.x !== placed.x || pos.y !== placed.y;
    if (anchor && !moved) {
      dragged = false;
      return false;
    }
    if (anchor && !dragged) {
      await place(scale, pad.rest);
      return true;
    }
    anchor = { x: pos.x + Math.round(pad.left * scale), y: pos.y + Math.round(pad.top * scale) };
    placed = { x: pos.x, y: pos.y };
    storage.setItem(key, JSON.stringify(anchor));
    return false;
  }

  return { place, check, drag: () => (dragged = true), pad: () => pad };
}
