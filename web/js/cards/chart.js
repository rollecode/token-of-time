const NS = 'http://www.w3.org/2000/svg';
const W = 300;
const H = 72;

function el(tag, attrs) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function path(points, x0, x1, top) {
  const x = (t) => ((t - x0) / (x1 - x0)) * W;
  const y = (v) => H - (Math.min(v, top) / top) * H;
  return points.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join('');
}

/**
 * A line over a time window: `line` is what happened, `guide` the even pace and `ahead` the projection,
 * each a list of [time, value]. `limit` draws a ceiling, such as 100 % of a plan.
 */
export function lineChart({ x0, x1, line, guide = [], ahead = [], limit = null, top, color }) {
  const svg = el('svg', { class: 'card-chart', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  if (limit != null) {
    svg.append(el('line', { x1: 0, x2: W, y1: H - (limit / top) * H, y2: H - (limit / top) * H, class: 'chart-limit' }));
  }
  if (guide.length) svg.append(el('path', { d: path(guide, x0, x1, top), class: 'chart-guide' }));
  if (ahead.length) svg.append(el('path', { d: path(ahead, x0, x1, top), class: 'chart-ahead', stroke: color }));
  if (line.length) svg.append(el('path', { d: path(line, x0, x1, top), class: 'chart-line', stroke: color }));
  return svg;
}
