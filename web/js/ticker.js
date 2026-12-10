import { rollTo, roller } from './roll.js';
import { advance, farBelow } from './ticker-step.js';

const MAX_DT = 0.1;

const entries = new Map();
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let rafId = 0;
let lastFrame = 0;

function paint(e, instant) {
  const next = e.format(e.shown);
  if (e.onRender) e.onRender(e.el, e.shown, next);
  if (next === e.text && !instant) return;
  e.text = next;
  rollTo(e.el, next, instant);
}

function stepEntry(e, dt) {
  if (motionQuery.matches) {
    e.shown = e.target;
    return false;
  }
  return advance(e, dt);
}

function frame(now) {
  rafId = 0;
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, MAX_DT) : 0;
  lastFrame = now;

  let active = false;
  for (const e of entries.values()) {
    if (!e.el.isConnected) continue;
    if (e.snapped) {
      e.snapped = false;
      if (e.shown !== e.target || e.rate > 0) active = true;
      continue;
    }
    if (stepEntry(e, dt)) active = true;
    paint(e, false);
  }
  if (active) rafId = requestAnimationFrame(frame);
  else lastFrame = 0;
}

function wake() {
  if (rafId) return;
  lastFrame = performance.now();
  rafId = requestAnimationFrame(frame);
}

/** Registers or updates a live-ticking number and returns its persistent element. */
export function tick(key, opts) {
  const el = roller(key);
  const target = opts.target ?? 0;
  const rate = Math.max(0, opts.rate ?? 0);
  const step = opts.step ?? 1;
  const monotonic = opts.monotonic !== false;
  const context = opts.context ?? '';
  let e = entries.get(key);

  if (!e) {
    e = { el, shown: target, target, rate, step, monotonic, context, rev: opts.rev, format: opts.format, onRender: opts.onRender, text: '', snapped: true };
    entries.set(key, e);
    paint(e, true);
    if (rate > 0) wake();
    return el;
  }

  const reloaded = opts.rev !== e.rev;
  e.rev = opts.rev;
  const snap = Boolean(opts.snap) || e.context !== context || motionQuery.matches || (reloaded && farBelow(e, target, rate, step));
  e.target = target;
  e.rate = rate;
  e.step = step;
  e.monotonic = monotonic;
  e.context = context;
  e.format = opts.format;
  e.onRender = opts.onRender;

  if (snap) {
    e.shown = target;
    e.snapped = true;
    paint(e, true);
  }
  if (e.shown !== e.target || e.rate > 0) wake();
  return el;
}
