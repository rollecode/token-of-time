/** Moves a window spot so the whole window lies in the area, all in physical pixels. */
export function onScreen(pos, size, area) {
  const inside = (at, len, start, room) => Math.max(start, Math.min(at, start + room - len));
  return { x: inside(pos.x, size.w, area.x, area.w), y: inside(pos.y, size.h, area.y, area.h) };
}

/** The screen the window is on, else the main one: a window left off every screen has none. */
export async function screenArea(api) {
  const screen = (await api.currentMonitor().catch(() => null)) || (await api.primaryMonitor?.().catch(() => null));
  if (!screen) return null;
  const { position, size } = screen.workArea;
  return { x: position.x, y: position.y, w: size.width, h: size.height, scale: screen.scaleFactor };
}
