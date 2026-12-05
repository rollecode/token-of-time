import { machinesOf } from '../agg.js';
import { h, mount } from '../dom.js';
import { value } from '../format.js';
import { provider } from '../providers.js';

const LIVE_MS = 10 * 60_000;
const SHOWN = 10;

function stateText(last) {
  const ago = Date.now() - last;
  if (ago < LIVE_MS) return 'live';
  const hours = Math.round(ago / 3_600_000);
  return hours < 48 ? `last seen ${hours} h ago` : `last seen ${Math.round(hours / 24)} days ago`;
}

export function renderMachines(s) {
  const list = machinesOf(s.machines, s.unit).slice(0, SHOWN);
  const rows = list.map((m) => h('div', { class: 'row row-machine' },
    h('div', { class: 'stack' }, h('span', { class: 'row-title' }, m.name), h('span', { class: 'row-sub' }, stateText(m.last))),
    h('div', { class: 'split' }, [...m.parts].filter(([, v]) => v / (m.total || 1) > 0.004)
      .map(([id, v]) => h('div', { style: { flex: String(v), background: provider(id).color } }))),
    h('span', { class: 'row-value num' }, value(m.total, s.unit))));
  mount('machines', h('h2', {}, 'Machines'), rows.length ? rows : h('p', { class: 'empty' }, 'No machine has reported in the last 7 days.'));
}
