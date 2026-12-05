import { api } from '../api.js';
import { h, logo, mount } from '../dom.js';
import { int, value } from '../format.js';
import { codeSnippet } from '../highlight.js';
import { provider } from '../providers.js';
import { openDrilldown } from './drilldown.js';

let projCache = { scope: '', map: new Map() };

async function ensureProjects(scope) {
  if (projCache.scope === scope && projCache.map.size > 0) return projCache.map;
  const rows = await api.projects({ from: 0, to: Date.now() + 1, scope });
  const map = new Map();
  for (const r of rows) map.set(r.project, r);
  projCache = { scope, map };
  return map;
}

function allCrons(s) {
  const out = [];
  for (const snap of s.snapshots || []) {
    if (snap.kind !== 'crons') continue;
    for (const c of snap.data?.crons || []) {
      if (s.scope !== 'all' && c.team && c.team !== s.scope) continue;
      out.push(c);
    }
  }
  return out;
}

export function renderCrons(s) {
  const list = allCrons(s);
  ensureProjects(s.scope).then((projMap) => {
    const withStats = list.map((c) => {
      const p = projMap.get(c.project);
      return {
        ...c,
        tokens: p ? p.tokens : 0,
        usd: p ? p.usd : 0,
        requests: p ? p.requests : 0,
      };
    }).sort((a, b) => (s.unit === 'tok' ? b.tokens - a.tokens : b.usd - a.usd) || b.requests - a.requests);

    const totalAmt = withStats.reduce((sum, c) => sum + (s.unit === 'tok' ? c.tokens : c.usd), 0);
    const totalReqs = withStats.reduce((sum, c) => sum + c.requests, 0);

    const head = h('div', { class: 'crons-hero' },
      h('div', {},
        h('span', { class: 'hero-label' }, 'Fleet AI crons & scheduled jobs'),
        h('span', { class: 'hero-today num' }, `${int(withStats.length)} jobs`)),
      h('div', { class: 'hero-side num' },
        h('span', { class: 'hero-rate' }, value(totalAmt, s.unit)),
        h('span', { class: 'hero-week' }, h('strong', {}, int(totalReqs)), ' all-time requests')));

    const cards = withStats.map((c) => {
      const p = provider(c.provider || 'other');
      const amt = s.unit === 'tok' ? c.tokens : c.usd;
      return h('article', { class: 'cron-card' },
        h('div', { class: 'cron-head' },
          h('div', { class: 'cron-title-row' },
            logo(p.logo, 20),
            h('div', { class: 'stack' },
              h('button', {
                type: 'button',
                class: 'cron-name',
                onclick: () => openDrilldown('project', c.project, c.name),
              }, c.name),
              h('span', { class: 'cron-meta' },
                `${c.host} \u00B7 ${c.schedule} \u00B7 ${c.model || p.name}`))),
          h('div', { class: 'cron-stats num' },
            h('b', {}, value(amt, s.unit)),
            h('span', {}, `${int(c.requests)} ${c.requests === 1 ? 'request' : 'requests'}`))),
        h('div', { class: 'cron-file' }, `${c.file}:${c.line || 1}`),
        codeSnippet(c.code, c.lang || 'python', c.line || 1));
    });

    mount('crons',
      head,
      cards.length
        ? h('div', { class: 'crons-list' }, cards)
        : h('p', { class: 'empty' }, 'No fleet AI crons reported yet.'));
  }).catch((e) => console.error(e));
}
