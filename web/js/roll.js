import { h } from './dom.js';

const ROLL_MS = 460;
/** How long a digit stays hot after it last changed. */
const COOL_MS = 500;

const rollers = new Map();
const meta = new WeakMap();
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

const isDigit = (c) => c >= '0' && c <= '9';
const reducedMotion = () => motionQuery.matches;

function sameShape(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (isDigit(a[i]) && isDigit(b[i])) continue;
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function makeSlot(i, ch, now) {
  const el = h('span', { class: 'roll-plain', 'aria-hidden': 'true' }, ch);
  return { i, el, ch, last: now, turn: 0, timer: 0, cool: 0 };
}

function rebuild(el, state, text, now) {
  for (const s of state.slots) {
    clearTimeout(s.timer);
    clearTimeout(s.cool);
  }
  state.to = text;
  state.slots = [];
  const nodes = [];
  let plain = '';
  const flush = () => {
    if (!plain) return;
    nodes.push(h('span', { 'aria-hidden': 'true' }, plain));
    plain = '';
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (isDigit(ch)) {
      flush();
      const slot = makeSlot(i, ch, now);
      state.slots.push(slot);
      nodes.push(slot.el);
    } else {
      plain += ch;
    }
  }
  flush();
  el.setAttribute('aria-label', text);
  el.replaceChildren(...nodes);
}

/** A digit that rolls glows briefly; digits that change every frame stay white, or the low half of the number would always burn. */
function heat(slot) {
  slot.el.classList.add('roll-hot');
  clearTimeout(slot.cool);
  slot.cool = setTimeout(() => slot.el.classList.remove('roll-hot'), COOL_MS);
}

function updateSlot(slot, next, now) {
  const prev = slot.ch;
  const dt = now - slot.last;
  slot.ch = next;
  slot.last = now;
  clearTimeout(slot.timer);

  if (reducedMotion() || dt < ROLL_MS) {
    slot.turn += 1;
    slot.el.className = 'roll-plain';
    slot.el.textContent = next;
    return;
  }

  const turn = ++slot.turn;
  const track = h('span', { class: 'roll-track' }, h('span', {}, prev), h('span', {}, next));
  slot.el.className = 'roll-char';
  slot.el.replaceChildren(track);
  heat(slot);
  slot.timer = setTimeout(() => {
    if (slot.turn !== turn) return;
    slot.el.className = slot.el.classList.contains('roll-hot') ? 'roll-plain roll-hot' : 'roll-plain';
    slot.el.textContent = slot.ch;
  }, ROLL_MS + 20);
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

/** Animates slow-changing digits and snaps cleanly when text shape changes. */
export function rollTo(el, text, instant = false) {
  const next = String(text);
  const now = performance.now();
  let state = meta.get(el);
  if (!state) {
    state = { to: '', slots: [] };
    meta.set(el, state);
    rebuild(el, state, next, now);
    return el;
  }
  if (state.to === next && !instant) return el;
  if (instant || !sameShape(state.to, next)) {
    rebuild(el, state, next, now);
    return el;
  }

  state.to = next;
  el.setAttribute('aria-label', next);
  for (const slot of state.slots) {
    const ch = next[slot.i];
    if (slot.ch !== ch) updateSlot(slot, ch, now);
  }
  return el;
}

export function roll(key, text, instant = false) {
  return rollTo(roller(key), text, instant);
}
