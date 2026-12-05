import { h, logo, mount } from '../dom.js';
import { usd } from '../format.js';
import { provider } from '../providers.js';

const FULL = 100;

function valueOf(d) {
  if (d.used != null) return [`${d.used} %`, d.used >= FULL];
  if (d.left != null) return [`${usd(d.left)} left`, false];
  if (d.month != null) return [`${usd(d.month)} this month`, false];
  return ['', false];
}

function meter(d) {
  if (d.used == null) return null;
  const fill = d.used >= FULL ? 'var(--bad)' : provider('claude').color;
  return h('div', { class: 'meter' },
    h('div', { class: 'meter-fill', style: { width: Math.min(d.used, FULL) + '%', background: fill } }),
    d.pace != null ? h('div', { class: 'meter-pace', title: `Even pace ${d.pace} %`, style: { left: d.pace + '%' } }) : null);
}

export function renderPlans(s) {
  const shown = s.snapshots.filter((x) => s.scope === 'all' || x.team === s.scope);
  const rows = shown.map((x) => {
    const d = x.data || {};
    const [text, bad] = valueOf(d);
    return h('div', { class: 'row row-plan' },
      logo(provider(d.provider || 'other').logo, 20),
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, x.name), h('span', { class: 'row-sub' }, d.note || '')),
      h('span', { class: 'row-value num' + (bad ? ' bad' : '') }, text),
      meter(d));
  });
  mount('plans', h('h2', {}, 'Plans and balances'), rows.length ? rows : h('p', { class: 'empty' }, 'No plan or balance readings yet.'));
}
