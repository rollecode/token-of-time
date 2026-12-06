import { h } from './dom.js';
import { int } from './format.js';
import { setTip } from './tooltip.js';

const MAX_PCT = 999;

export function trendPct(current, previous) {
  if (!(previous > 0)) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return 0;
  return Math.max(-MAX_PCT, Math.min(MAX_PCT, pct));
}

function labelOf(pct) {
  if (pct === 0) return '0%';
  const arrow = pct > 0 ? '\u25B2' : '\u25BC';
  const abs = Math.abs(pct);
  const cap = abs >= MAX_PCT ? `${int(MAX_PCT)}+` : int(abs);
  return `${arrow}\u00A0${cap}%`;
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
  el.textContent = labelOf(pct);
  const dir = pct > 0 ? `+${pct}%` : `${pct}%`;
  setTip(el, { head: note, rows: [{ label: 'Change', value: dir }] });
}

export function trendBadge(current, previous, note) {
  const pct = trendPct(current, previous);
  if (pct === null) return null;
  const el = h('span', { class: `trend num ${pct > 0 ? 'trend-up' : pct < 0 ? 'trend-down' : 'trend-flat'}` }, labelOf(pct));
  const dir = pct > 0 ? `+${pct}%` : `${pct}%`;
  return setTip(el, { head: note, rows: [{ label: 'Change', value: dir }] });
}
