import { h } from './dom.js';
import { NBSP } from './format.js';

const ROLL_MS = 460;
const STAGGER_MS = 28;

const rollers = new Map();
const meta = new WeakMap();

const glyph = (c) => (c === ' ' ? NBSP : (c ?? ''));

function settle(el, text) {
  el.setAttribute('aria-label', text);
  el.replaceChildren(h('span', { 'aria-hidden': 'true' }, text));
}

function slot(from, to, i) {
  if (from === to) return h('span', { 'aria-hidden': 'true' }, to);
  const track = h('span', { class: 'roll-track' }, h('span', {}, glyph(from)), h('span', {}, glyph(to)));
  const cell = h('span', { class: 'roll-char', 'aria-hidden': 'true' }, track);
  cell.style.setProperty('--i', String(i));
  return cell;
}

/** Returns the persistent element for a live number key across re-renders. */
export function roller(key) {
  let el = rollers.get(key);
  if (!el) {
    el = h('span', { class: 'roll num' });
    rollers.set(key, el);
  }
  return el;
}

/** Animates only the characters that changed since the previous value. */
export function rollTo(el, text) {
  const next = String(text);
  const state = meta.get(el);
  if (!state) {
    meta.set(el, { to: next, turn: 0, timer: 0 });
    settle(el, next);
    return el;
  }
  if (state.to === next) return el;

  const from = state.to;
  clearTimeout(state.timer);
  state.to = next;
  state.turn += 1;
  const turn = state.turn;
  const length = Math.max(from.length, next.length);

  el.setAttribute('aria-label', next);
  const nodes = Array.from({ length }, (_, i) => slot(from[i], next[i], i));
  el.replaceChildren(...nodes);
  // Once rolled, drop the old characters so each slot takes its new width.
  state.timer = setTimeout(() => {
    if (state.turn === turn) settle(el, next);
  }, ROLL_MS + length * STAGGER_MS);
  return el;
}

export function roll(key, text) {
  return rollTo(roller(key), text);
}
