import { h } from '../dom.js';
import { setTip } from '../tooltip.js';

const NS = 'http://www.w3.org/2000/svg';
const W = 300;
const H = 72;
/** Keeps a zero or full line off the very edge, where half its stroke would be lost. */
const INSET = 1.5;

function el(tag, attrs) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Slopes that keep a curve from overshooting its points (Fritsch and Carlson). */
function slopes(pts) {
  const n = pts.length;
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0] || 1));
  const m = pts.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const r = a * a + b * b;
    if (r > 9) {
      const t = 3 / Math.sqrt(r);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return m;
}

/** A smooth path through screen points that never bends past them. */
function curve(pts) {
  const f = (n) => n.toFixed(1);
  if (pts.length < 3) return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)},${f(y)}`).join('');
  const m = slopes(pts);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const dx = (x1 - x0) / 3;
    d += `C${f(x0 + dx)},${f(y0 + m[i] * dx)} ${f(x1 - dx)},${f(y1 - m[i + 1] * dx)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

function scale(x0, x1, low, top) {
  return {
    x: (t) => ((t - x0) / (x1 - x0)) * W,
    y: (v) => H - INSET - ((Math.min(v, top) - low) / (top - low)) * (H - 2 * INSET),
  };
}

/** The point nearest the pointer, from what happened and what is projected. */
function nearest(points, svg, e) {
  const box = svg.getBoundingClientRect();
  const at = ((e.clientX - box.left) / box.width) * W;
  let best = null;
  for (const p of points) {
    if (!best || Math.abs(p.sx - at) < Math.abs(best.sx - at)) best = p;
  }
  return best;
}

/**
 * A line over a time window: `line` is what happened, `guide` the even pace and `ahead` the projection,
 * each a list of [time, value]. `limit` draws a ceiling, such as 100 % of a plan.
 * `low` and `top` are the values at the bottom and the top.
 * `tip(point, projected)` gives the hover text for a point.
 */
export function lineChart({ x0, x1, line, guide = [], ahead = [], limit = null, low = 0, top, color, tip }) {
  const s = scale(x0, x1, low, top);
  const screen = (pts) => pts.map(([t, v]) => [s.x(t), s.y(v)]);
  const svg = el('svg', { class: 'card-chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  if (limit != null && limit <= top) svg.append(el('line', { x1: 0, x2: W, y1: s.y(limit), y2: s.y(limit), class: 'chart-limit' }));
  if (guide.length) svg.append(el('path', { d: curve(screen(guide)), class: 'chart-guide' }));
  if (ahead.length) svg.append(el('path', { d: curve(screen(ahead)), class: 'chart-ahead', stroke: color }));
  if (line.length) svg.append(el('path', { d: curve(screen(line)), class: 'chart-line', stroke: color }));

  const wrap = h('div', { class: 'card-plot' }, svg);
  if (!tip) return wrap;

  const points = [
    ...line.map((p) => ({ p, projected: false })),
    ...ahead.slice(1).map((p) => ({ p, projected: true })),
  ].map((x) => ({ ...x, sx: s.x(x.p[0]), sy: s.y(x.p[1]) }));
  const dot = h('div', { class: 'card-dot', hidden: true, style: { background: color } });
  wrap.append(dot);
  wrap.addEventListener('pointerleave', () => { dot.hidden = true; });
  return setTip(wrap, (e) => {
    const hit = nearest(points, svg, e);
    if (!hit) return null;
    dot.hidden = false;
    dot.classList.toggle('card-dot-ahead', hit.projected);
    dot.style.left = (hit.sx / W) * 100 + '%';
    dot.style.top = (hit.sy / H) * 100 + '%';
    return tip(hit.p, hit.projected);
  });
}
