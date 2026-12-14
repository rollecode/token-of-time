import { h } from './dom.js';

/** Heat a digit gets each time it changes; a digit changing every frame stays at full. */
const KINDLE = 0.6;
/** How fast heat fades, per second. */
const COOL = 1.6;
const FLAMES_PER_SEC = 110;
const SPARKS_PER_SEC = 7;
const MAX_PARTICLES = 900;
const SPRITE_PX = 64;

/** Colour of a flame tongue from birth to death: white core, yellow, orange, red, ember. */
const RAMP = [
  [0, [255, 248, 222]],
  [0.12, [255, 218, 128]],
  [0.3, [255, 156, 52]],
  [0.55, [242, 84, 22]],
  [0.8, [158, 32, 10]],
  [1, [60, 10, 4]],
];
const SHADES = 24;

/** What is burning: a digit burns over its whole face, a bar only at its top. */
export const DIGIT = 'digit';
export const BAR = 'bar';
/** A small mark that keeps burning while it is relit every second. */
export const MARK = 'mark';
const MARK_FLAME = 16;
/** A mark cools this slowly, so a relight each second keeps it steady. */
const MARK_COOL = 0.15;
/** Flame size for bars, in pixels, whatever the bar's height. */
const BAR_FLAME_MIN = 18;
const BAR_FLAME_MAX = 40;

const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
const rand = (a, b) => a + Math.random() * (b - a);

function rampAt(t) {
  for (let i = 1; i < RAMP.length; i++) {
    const [p1, c1] = RAMP[i];
    const [p0, c0] = RAMP[i - 1];
    if (t > p1) {
      continue;
    }
    const k = (t - p0) / (p1 - p0);
    return c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
  }
  return RAMP[RAMP.length - 1][1];
}

function sprite([r, g, b]) {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE_PX;
  const x = c.getContext('2d');
  const half = SPRITE_PX / 2;
  const grad = x.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgb(${r} ${g} ${b} / 1)`);
  grad.addColorStop(0.35, `rgb(${r} ${g} ${b} / 0.55)`);
  grad.addColorStop(1, `rgb(${r} ${g} ${b} / 0)`);
  x.fillStyle = grad;
  x.fillRect(0, 0, SPRITE_PX, SPRITE_PX);
  return c;
}

let sprites = null;
function shades() {
  sprites ??= Array.from({ length: SHADES }, (_, i) => sprite(rampAt(i / (SHADES - 1))));
  return sprites;
}

/** The part of a bar that holds its segments: flames rise from its top. */
function barBox(el) {
  const r = el.getBoundingClientRect();
  let top = r.bottom;
  for (const c of el.children) {
    const cr = c.getBoundingClientRect();
    if (cr.height > 0) {
      top = Math.min(top, cr.top);
    }
  }
  const size = Math.min(BAR_FLAME_MAX, Math.max(BAR_FLAME_MIN, r.width * 3));
  return { x: r.left, y: top - size * 0.35, w: r.width, size, glow: false };
}

function digitBox(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, size: r.height, glow: true };
}

function markBox(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top + r.height / 2 - MARK_FLAME * 0.6, w: r.width, size: MARK_FLAME, glow: true };
}

// A hidden element measures 0 × 0 at the page origin, and would burn in the corner.
const offscreen = (b) => !b.w || b.x + b.w < 0 || b.x > innerWidth || b.y + b.size < 0 || b.y > innerHeight;

const hot = new Map();
const parts = [];
let canvas = null;
let ctx = null;
let running = false;
let last = 0;
let dpr = 1;

function spawn(e, b, dt) {
  e.flames += FLAMES_PER_SEC * e.heat * dt;
  e.sparks += SPARKS_PER_SEC * e.heat * dt;
  const { x, y, w, size } = b;
  while (e.flames >= 1 && parts.length < MAX_PARTICLES) {
    e.flames -= 1;
    parts.push({
      x: x + w * rand(0.12, 0.88),
      y: y + size * rand(0.3, 0.85),
      vx: size * rand(-0.08, 0.08),
      vy: -size * rand(0.7, 1.4),
      r: size * rand(0.1, 0.2) * (0.6 + 0.4 * e.heat),
      t: 0,
      life: rand(0.4, 0.8),
      sway: rand(0, Math.PI * 2),
      lift: size * 1.6,
      heat: e.heat,
      spark: false,
    });
  }
  while (e.sparks >= 1 && parts.length < MAX_PARTICLES) {
    e.sparks -= 1;
    parts.push({
      x: x + w * rand(0.2, 0.8),
      y: y + size * rand(0.2, 0.5),
      vx: size * rand(-0.35, 0.35),
      vy: -size * rand(1.4, 2.4),
      r: Math.max(1.2, size * 0.022),
      t: 0,
      life: rand(0.7, 1.3),
      sway: rand(0, Math.PI * 2),
      lift: size * 0.4,
      heat: 1,
      spark: true,
    });
  }
}

function layer() {
  if (canvas?.isConnected) {
    return;
  }
  canvas = h('canvas', { class: 'fire', 'aria-hidden': 'true' });
  document.body.append(canvas);
  ctx = canvas.getContext('2d');
}

function resize() {
  dpr = devicePixelRatio || 1;
  const w = Math.round(innerWidth * dpr);
  const hgt = Math.round(innerHeight * dpr);
  if (canvas.width !== w || canvas.height !== hgt) {
    canvas.width = w;
    canvas.height = hgt;
    // Sized in px, not vh: iOS Safari's 100vh is taller than innerHeight while its toolbar shows.
    canvas.style.width = `${innerWidth}px`;
    canvas.style.height = `${innerHeight}px`;
  }
}

/** The element now burning under key: a redraw replaces a bar, so find its successor by its data-fire key. */
function follow(key, e) {
  if (e.el.isConnected) {
    return e.el;
  }
  if (typeof key !== 'string') {
    return null;
  }
  const next = document.querySelector(`[data-fire="${CSS.escape(key)}"]`);
  if (next) {
    e.el = next;
  }
  return next;
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  resize();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  ctx.globalCompositeOperation = 'lighter';
  const tones = shades();

  for (const [key, e] of hot) {
    e.heat *= Math.exp(-(e.kind === MARK ? MARK_COOL : COOL) * dt);
    const el = follow(key, e);
    if (!el || e.heat < 0.02) {
      e.el.style.removeProperty('--heat');
      hot.delete(key);
      continue;
    }
    const b = e.kind === BAR ? barBox(el) : e.kind === MARK ? markBox(el) : digitBox(el);
    if (e.kind === DIGIT) {
      el.style.setProperty('--heat', e.heat.toFixed(3));
    }
    if (offscreen(b)) {
      continue;
    }
    spawn(e, b, dt);
    if (!b.glow) {
      continue;
    }
    // Warm light the fire throws around the digit.
    const glow = b.size * 0.9;
    ctx.globalAlpha = 0.22 * e.heat;
    ctx.drawImage(tones[9], b.x + b.w / 2 - glow, b.y + b.size * 0.55 - glow, glow * 2, glow * 2);
  }

  let live = 0;
  for (const p of parts) {
    p.t += dt;
    if (p.t >= p.life) {
      continue;
    }
    parts[live++] = p;
    const age = p.t / p.life;
    p.vy -= p.lift * dt;
    p.vx += Math.sin(now * 0.008 + p.sway) * p.r * 4 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const size = p.spark ? p.r : p.r * (1 - 0.75 * age);
    const shade = p.spark ? Math.min(SHADES - 1, 3 + Math.floor(age * 12)) : Math.floor(age * (SHADES - 1));
    ctx.globalAlpha = p.spark ? 1 - age : 0.6 * p.heat * (1 - age);
    ctx.drawImage(tones[shade], p.x - size, p.y - size, size * 2, size * 2);
  }
  parts.length = live;

  if (hot.size || parts.length) {
    requestAnimationFrame(frame);
    return;
  }
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  running = false;
}

/** Sets el burning, or burning hotter: a digit that changed, or a bar that grew. */
export function ignite(el, kind = DIGIT) {
  if (motionQuery.matches) {
    return;
  }
  const key = el.dataset.fire ?? el;
  const e = hot.get(key) ?? { el, heat: 0, flames: 0, sparks: 0, kind };
  e.el = el;
  // A bar grows only once a request lands, and a mark burns steadily, so both light fully.
  e.heat = kind === DIGIT ? Math.min(1, e.heat + KINDLE) : 1;
  hot.set(key, e);
  if (running) {
    return;
  }
  layer();
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}
