const DAY = 86_400_000;
/** Days a plan chart shows, widest first: a click steps in, a right click steps out. */
const SPANS = [7, 3, 1];
/** Where now sits across a zoomed chart, so the projection stays in view. */
const NOW_AT = 2 / 3;
const KEY = 'tot-zoom';

function saved() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

/** The zoom level a chart was left at, 0 for the whole week. */
export const zoomLevel = (name) => saved()[name] ?? 0;

function setLevel(name, level) {
  localStorage.setItem(KEY, JSON.stringify({ ...saved(), [name]: level }));
}

/** The part of [x0, x1] a chart shows at `level`, with now two thirds in. */
export function zoomWindow(level, x0, x1, now) {
  const span = (SPANS[level] ?? SPANS[0]) * DAY;
  if (span >= x1 - x0) {
    return [x0, x1];
  }
  const from = Math.min(Math.max(x0, now - span * NOW_AT), x1 - span);
  return [from, from + span];
}

/** A line of [time, value] points cut to the window, with points added where it crosses an edge. */
export function clipLine(points, from, to) {
  const at = ([t0, v0], [t1, v1], t) => [t, v0 + ((v1 - v0) * (t - t0)) / (t1 - t0)];
  const out = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (prev && prev[0] < from && p[0] > from) {
      out.push(at(prev, p, from));
    }
    if (p[0] >= from && p[0] <= to) {
      out.push(p);
    }
    if (prev && prev[0] < to && p[0] > to) {
      out.push(at(prev, p, to));
    }
  });
  return out;
}

/** A click zooms the chart in and a right click out; `redraw` builds it again at the new level. */
export function zoomable(node, name, redraw) {
  const step = (by) => (e) => {
    const level = Math.min(SPANS.length - 1, Math.max(0, zoomLevel(name) + by));
    e.preventDefault();
    if (level === zoomLevel(name)) {
      return;
    }
    setLevel(name, level);
    node.replaceWith(redraw());
  };
  node.addEventListener('click', step(1));
  node.addEventListener('contextmenu', step(-1));
  return node;
}
