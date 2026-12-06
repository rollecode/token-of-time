import { h } from './dom.js';

/** Pixels from the right edge that still count as looking at the newest hour. */
const END_SLACK = 4;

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
  el.addEventListener('scroll', () => follow(el), { passive: true });
  panes.add(el);
  requestAnimationFrame(() => place(el));
  return el;
}
