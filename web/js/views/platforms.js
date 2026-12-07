import { h, mount } from '../dom.js';
import { int, value } from '../format.js';
import { provider } from '../providers.js';
import { setTip } from '../tooltip.js';
import { firstRows, listHead, periodSpan } from './period.js';

function amountOf(row, unit) {
  return unit === 'tok' ? row.tokens : row.usd;
}

/** Maps a collector source and provider to a plain platform name. */
export function platformName(source, prov) {
  if (source === 'claude-code') return 'Claude Code';
  if (source === 'claude-ai') return 'Claude.ai';
  if (source === 'antigravity') return 'Antigravity';
  if (source === 'openrouter-api') return 'OpenRouter API';
  if (source === 'open-webui') return prov === 'ollama' ? 'Ollama' : 'Open WebUI';
  if (source === 'usage-log') {
    if (prov === 'gemini') return 'Gemini API in code';
    if (prov === 'claude') return 'Claude API in code';
    if (prov === 'openrouter') return 'OpenRouter API in code';
    if (prov === 'other') return 'Other API in code';
    return `${provider(prov).name} API`;
  }
  return source || provider(prov).name;
}

function groupPlatforms(rows, unit) {
  const byName = new Map();
  for (const r of rows) {
    const name = platformName(r.source, r.provider);
    let item = byName.get(name);
    if (!item) {
      item = { name, total: 0, requests: 0, parts: new Map() };
      byName.set(name, item);
    }
    const amt = amountOf(r, unit);
    item.total += amt;
    item.requests += r.requests;
    item.parts.set(r.provider, (item.parts.get(r.provider) || 0) + amt);
  }
  return [...byName.values()].sort((a, b) => b.total - a.total || b.requests - a.requests);
}

function splitBar(item, max, unit) {
  const pct = max > 0 ? (item.total / max) * 100 : 0;
  const parts = [...item.parts].filter(([, v]) => v / (item.total || 1) > 0.004);
  const segs = parts.map(([id, v]) => {
    const p = provider(id);
    const seg = h('div', { style: { flex: String(v), background: p.color } });
    return setTip(seg, { head: item.name, rows: [{ color: p.color, label: p.name, value: value(v, unit) }] });
  });
  return h('div', { class: 'split', style: { width: pct + '%', minWidth: item.total > 0 ? '2px' : null } }, segs);
}

export function renderPlatforms(s) {
  const list = groupPlatforms(s.platforms, s.unit);
  const max = Math.max(...list.map((p) => p.total), 0);
  const rows = list.map((p) => {
    const reqs = `${int(p.requests)} ${p.requests === 1 ? 'request' : 'requests'}`;
    return h('div', { class: 'row row-machine' },
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, p.name), h('span', { class: 'row-sub' }, reqs)),
      splitBar(p, max, s.unit),
      h('span', { class: 'row-value num' }, value(p.total, s.unit)));
  });
  mount('platforms', listHead('platforms', 'Platforms'),
    rows.length ? firstRows('platforms', rows, 'platforms') : h('p', { class: 'empty' }, `No platform has reported ${periodSpan('platforms')}.`));
}
