import { h } from './dom.js';

/** Pixels from the right edge that still count as looking at the newest hour. */
const END_SLACK = 4;
/** Finger travel before a swipe counts as sideways or up and down. */
const AXIS_PX = 6;
/** How long after the finger lifts a vertical swipe still holds the chart, so its glide cannot move it either. */
const GLIDE_MS = 700;

const panes = new Set();
/** Shared scroll position; null keeps every chart pinned to the newest hour. */
let left = null;
let syncing = false;

function maxLeft(el) {
  return el.scrollWidth - el.clientWidth;
}

function place(el) {
  el.scrollLeft = left ?? maxLeft(el);
}

function follow(source) {
  if (syncing) {
    return;
  }
  left = maxLeft(source) - source.scrollLeft <= END_SLACK ? null : source.scrollLeft;
  syncing = true;
  for (const el of panes) {
    if (!el.isConnected) {
      panes.delete(el);
      continue;
    }
    if (el !== source) {
      place(el);
    }
  }
  requestAnimationFrame(() => {
    syncing = false;
  });
}

/** Wraps a chart, and what lines up under it, so it scrolls sideways on narrow screens in step with every other wrapped chart. */
export function scroller(...parts) {
  const el = h('div', { class: 'hscroll' }, ...parts);
  // Safari scrolls a sideways box with any diagonal swipe; a swipe that is mostly vertical holds the chart where it was.
  let start = null;
  let held = null;
  let release = 0;
  el.addEventListener('touchstart', (e) => {
    clearTimeout(release);
    start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    held = null;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!start || held !== null) {
      return;
    }
    const dx = Math.abs(e.touches[0].clientX - start.x);
    const dy = Math.abs(e.touches[0].clientY - start.y);
    if (Math.max(dx, dy) < AXIS_PX) {
      return;
    }
    start = null;
    held = dy > dx ? el.scrollLeft : null;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    release = setTimeout(() => { held = null; }, GLIDE_MS);
  }, { passive: true });
  el.addEventListener('scroll', () => {
    if (held !== null) {
      el.scrollLeft = held;
      return;
    }
    follow(el);
  }, { passive: true });
  panes.add(el);
  // After the caller mounts it but before the next paint: a redraw never shows the oldest hours first.
  queueMicrotask(() => place(el));
  return el;
}
