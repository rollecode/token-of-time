import { provider } from '../providers.js';
import { lineChart } from './chart.js';
import { pct, tipOf } from './labels.js';
import { weekLine, weekPace } from './pace.js';
import { momentText } from './words.js';
import { clipBand, clipLine, zoomable, zoomLevel, zoomRange, zoomWindow } from './zoom.js';

const FULL = 100;
const WEEK = 7 * 86_400_000;

/** A running week's line against even pace and where this pace ends, with hover text. */
export function planChart(d, readings, now, name = '') {
  const color = provider(d.provider || 'claude').color;
  const p = weekPace(d, now);
  const ahead = p.projected != null && p.used < FULL ? [[now, p.used], [p.reset, p.projected]] : [];
  const full = [0, Math.max(FULL, Math.min(p.projected ?? 0, FULL * 2))];
  const draw = () => {
    const level = zoomLevel(name);
    const [x0, x1] = zoomWindow(level, p.reset - WEEK, p.reset, now);
    const used = clipLine(weekLine(d, readings, now), x0, x1);
    const [low, top] = (level && zoomRange(used)) || full;
    const cut = (pts) => (level ? clipBand(clipLine(pts, x0, x1), low, top) : pts);
    return lineChart({
      x0, x1, line: used, guide: cut([[p.start, 0], [p.reset, FULL]]), ahead: cut(ahead), limit: FULL, low, top, color,
      tip: ([t, v], projected) => tipOf(momentText(t), projected ? 'At this pace' : 'Used', pct(v), color),
    });
  };
  const build = () => zoomable(draw(), name, build);
  return { p, chart: build() };
}
