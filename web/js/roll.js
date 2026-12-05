import { h } from './dom.js';

const ROLL_MS = 460;
/** A digit that changed sooner than this snaps instead of rolling, so a roll is never cut off halfway. */
const ROLL_GAP_MS = ROLL_MS * 2;

const rollers = new Map();
const meta = new WeakMap();
let growHook = null;
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

const isDigit = (c) => c >= '0' && c <= '9';
const reducedMotion = () => motionQuery.matches;

/** Same-shape texts hold equally many digits, so their digit strings compare like the numbers. */
const digitsOf = (text) => text.replace(/\D/g, '');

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
  return { i, el, ch, last: now, turn: 0, timer: 0 };
}

function rebuild(el, state, text, now) {
  for (const s of state.slots) {
    clearTimeout(s.timer);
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

function updateSlot(slot, next, now) {
  const prev = slot.ch;
  const dt = now - slot.last;
  slot.ch = next;
  slot.last = now;
  clearTimeout(slot.timer);

  if (reducedMotion() || dt < ROLL_GAP_MS) {
    slot.turn += 1;
    slot.el.className = 'roll-plain';
    slot.el.textContent = next;
    return;
  }

  const turn = ++slot.turn;
  const track = h('span', { class: 'roll-track' }, h('span', {}, prev), h('span', {}, next));
  slot.el.className = 'roll-char';
  slot.el.replaceChildren(track);
  slot.timer = setTimeout(() => {
    if (slot.turn !== turn) return;
    slot.el.className = 'roll-plain';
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

  const grew = digitsOf(next) > digitsOf(state.to);
  state.to = next;
  el.setAttribute('aria-label', next);
  for (const slot of state.slots) {
    const ch = next[slot.i];
    if (slot.ch !== ch) {
      updateSlot(slot, ch, now);
      if (grew) {
        growHook?.(slot.el);
      }
    }
  }
  return el;
}

/** Calls fn with each digit element that changed while its number grew. */
export function onGrow(fn) {
  growHook = fn;
}

export function roll(key, text, instant = false) {
  return rollTo(roller(key), text, instant);
}
