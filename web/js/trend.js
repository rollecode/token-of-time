import { h } from './dom.js';
import { int } from './format.js';
import { setTip } from './tooltip.js';
import { shape, UP, DOWN } from './cards/today-line.js';

const MAX_PCT = 999;

export function trendPct(current, previous) {
  if (!(previous > 0)) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return 0;
  return Math.max(-MAX_PCT, Math.min(MAX_PCT, pct));
}

function labelOf(pct) {
  if (pct === 0) return '0%';
  const abs = Math.abs(pct);
  return `${abs >= MAX_PCT ? `${int(MAX_PCT)}+` : int(abs)}%`;
}

/** The arrow as a drawn shape, so it sits at the text's own height in any font. */
function arrowOf(pct) {
  return pct === 0 ? null : shape(pct > 0 ? UP : DOWN);
}

/** Updates an existing trend badge in place so live ticks never rebuild surrounding DOM. */
export function updateTrendEl(el, current, previous, note) {
  const pct = trendPct(current, previous);
  if (pct === null) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.classList.add('trend', 'num');
  el.classList.remove('trend-up', 'trend-down', 'trend-flat');
  el.classList.add(pct > 0 ? 'trend-up' : pct < 0 ? 'trend-down' : 'trend-flat');
  el.replaceChildren(...[arrowOf(pct), labelOf(pct)].filter(Boolean));
  const dir = pct > 0 ? `+${pct}%` : `${pct}%`;
  setTip(el, { head: note, rows: [{ label: 'Change', value: dir }] });
}

export function trendBadge(current, previous, note) {
  const pct = trendPct(current, previous);
  if (pct === null) return null;
  const el = h('span', { class: `trend num ${pct > 0 ? 'trend-up' : pct < 0 ? 'trend-down' : 'trend-flat'}` }, arrowOf(pct), labelOf(pct));
  const dir = pct > 0 ? `+${pct}%` : `${pct}%`;
  return setTip(el, { head: note, rows: [{ label: 'Change', value: dir }] });
}
