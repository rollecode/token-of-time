import { h, mount } from '../dom.js';
import { int, value } from '../format.js';
import { provider } from '../providers.js';
import { setTip } from '../tooltip.js';
import { openDrilldown } from './drilldown.js';
import { firstRows, listHead, periodSpan } from './period.js';

const VENDOR_PREFIX = {
  claude: 'anthropic',
  gemini: 'google',
};

function amountOf(row, unit) {
  return unit === 'tok' ? row.tokens : row.usd;
}

/** Formats provider and model id as `vendor/model` (e.g. `anthropic/opus-5-5`). */
export function modelLabel(prov, raw) {
  const prefix = VENDOR_PREFIX[prov] || prov || 'other';
  const name = (raw || '').trim();
  if (!name) return `${prefix}/unknown`;
  if (prov === 'claude' && name.startsWith('claude-')) {
    return `${prefix}/${name.slice('claude-'.length)}`;
  }
  if (prov === 'openrouter' && name.includes('/')) {
    return `${prefix}/${name.slice(name.indexOf('/') + 1)}`;
  }
  if (name.startsWith(`${prefix}/`)) return name;
  return `${prefix}/${name}`;
}

function modelBar(row, max, unit) {
  const amount = amountOf(row, unit);
  const pct = max > 0 ? (amount / max) * 100 : 0;
  const p = provider(row.provider);
  const seg = h('div', { style: { flex: '1', background: p.color } });
  setTip(seg, {
    head: modelLabel(row.provider, row.model),
    rows: [
      { color: p.color, label: p.name, value: value(amount, unit) },
      { color: '#6b6b6b', label: 'Requests', value: int(row.requests) },
    ],
  });
  return h('div', { class: 'split', style: { width: pct + '%', minWidth: amount > 0 ? '2px' : null } }, seg);
}

export function renderModels(s) {
  const list = [...s.models].sort((a, b) => amountOf(b, s.unit) - amountOf(a, s.unit));
  const max = Math.max(...list.map((m) => amountOf(m, s.unit)), 0);
  const rows = list.map((m) => {
    const label = modelLabel(m.provider, m.model);
    const reqs = `${int(m.requests)} ${m.requests === 1 ? 'request' : 'requests'}`;
    return h('div', { class: 'row row-machine drill-clickable', onclick: () => openDrilldown('model', m.model, label) },
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, label), h('span', { class: 'row-sub' }, reqs)),
      modelBar(m, max, s.unit),
      h('span', { class: 'row-value num' }, value(amountOf(m, s.unit), s.unit)));
  });
  mount('models', listHead('models', 'Models'),
    rows.length ? firstRows('models', rows, 'models') : h('p', { class: 'empty' }, `No model has been used ${periodSpan('models')}.`));
}
