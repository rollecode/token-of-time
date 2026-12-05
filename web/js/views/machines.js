import { machinesOf } from '../agg.js';
import { h, mount } from '../dom.js';
import { value } from '../format.js';
import { provider } from '../providers.js';
import { setTip } from '../tooltip.js';
import { trendBadge } from '../trend.js';
import { openDrilldown } from './drilldown.js';
import { firstRows, listHead, periodSpan } from './period.js';

const LIVE_MS = 10 * 60_000;

function stateText(last) {
  const ago = Date.now() - last;
  if (ago < LIVE_MS) return 'live';
  const hours = Math.round(ago / 3_600_000);
  if (hours === 0) return 'last seen just now';
  return hours < 48 ? `last seen ${hours} h ago` : `last seen ${Math.round(hours / 24)} days ago`;
}

function splitBar(m, max, unit) {
  const pct = max > 0 ? (m.total / max) * 100 : 0;
  const parts = [...m.parts].filter(([, v]) => v / (m.total || 1) > 0.004);
  const segs = parts.map(([id, v]) => {
    const p = provider(id);
    const seg = h('div', { style: { flex: String(v), background: p.color } });
    return setTip(seg, { head: m.name, rows: [{ color: p.color, label: p.name, value: value(v, unit) }] });
  });
  return h('div', { class: 'split', style: { width: pct + '%', minWidth: m.total > 0 ? '2px' : null } }, segs);
}

export function renderMachines(s) {
  const list = machinesOf(s.machines, s.unit);
  const prevMap = new Map(machinesOf(s.prevMachines || [], s.unit).map((m) => [m.name, m.total]));
  const showTrend = s.periods.machines !== 'all';
  const note = `vs previous ${s.periods.machines}`;
  const max = Math.max(...list.map((m) => m.total), 0);
  const rows = list.map((m) => {
    const badge = showTrend ? trendBadge(m.total, prevMap.get(m.name) || 0, note) : null;
    return h('div', { class: 'row row-machine drill-clickable', onclick: () => openDrilldown('machine', m.name, m.name) },
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, m.name), h('span', { class: 'row-sub' }, stateText(m.last))),
      splitBar(m, max, s.unit),
      h('div', { class: 'row-val-wrap' }, h('span', { class: 'row-value num' }, value(m.total, s.unit)), badge));
  });
  mount('machines', listHead('machines', 'Logins'),
    rows.length ? firstRows('machines', rows, 'logins') : h('p', { class: 'empty' }, `No login has reported ${periodSpan('machines')}.`));
}
