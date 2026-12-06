import { h, mount } from '../dom.js';
import { int, value } from '../format.js';
import { provider } from '../providers.js';
import { openDrilldown } from './drilldown.js';

const KEYWORDS = new Set([
  'def', 'return', 'import', 'from', 'if', 'else', 'elif', 'for', 'in', 'with', 'as', 'try', 'except', 'raise', 'not', 'and', 'or', 'None', 'True', 'False',
  'const', 'let', 'var', 'function', 'async', 'await', 'export', 'new', 'catch', 'throw',
  'set', 'export', 'if', 'then', 'fi', 'do', 'done',
]);

const TOKEN_RE = /(#.*$|\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

/** Lightweight Tokyo Night syntax highlighter for Python, JS and shell snippets. */
function highlightLine(line) {
  const nodes = [];
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) nodes.push(line.slice(last, m.index));
    const tok = m[0];
    let cls = null;
    if (tok.startsWith('#') || tok.startsWith('//')) cls = 'tn-com';
    else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) cls = 'tn-str';
    else if (/^\d/.test(tok)) cls = 'tn-num';
    else if (KEYWORDS.has(tok)) cls = 'tn-kw';
    else if (line[m.index + tok.length] === '(') cls = 'tn-fn';
    nodes.push(cls ? h('span', { class: cls }, tok) : tok);
    last = m.index + tok.length;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes;
}

function codeBlock(snippet, startLine = 1) {
  const lines = (snippet || '').split('\n');
  return h('pre', { class: 'tn-code' },
    h('code', {}, lines.map((line, i) =>
      h('span', { class: 'tn-line' },
        h('span', { class: 'tn-ln num' }, String(startLine + i)),
        h('span', { class: 'tn-src' }, highlightLine(line))))));
}

function inScope(snap, scope) {
  return scope === 'all' || snap.team === scope;
}

/** A project's coding and app rows summed, keyed by project. */
function byProject(rows) {
  const map = new Map();
  for (const p of rows || []) {
    const sum = map.get(p.project) || { project: p.project, tokens: 0, usd: 0, requests: 0 };
    sum.tokens += p.tokens;
    sum.usd += p.usd;
    sum.requests += p.requests;
    map.set(p.project, sum);
  }
  return map;
}

export function renderCrons(s) {
  const crons = (s.snapshots || [])
    .filter((snap) => snap.kind === 'cron' && inScope(snap, s.scope))
    .sort((a, b) => a.name.localeCompare(b.name));

  const weekMap = byProject(s.projects);
  const allMap = byProject(s.allTimeProjects);

  const totalWeek = crons.reduce((acc, c) => {
    const p = weekMap.get(c.data?.project);
    return acc + (p ? (s.unit === 'tok' ? p.tokens : p.usd) : 0);
  }, 0);
  const totalAll = crons.reduce((acc, c) => {
    const p = allMap.get(c.data?.project);
    return acc + (p ? (s.unit === 'tok' ? p.tokens : p.usd) : 0);
  }, 0);

  const hero = h('div', { class: 'crons-hero' },
    h('div', {},
      h('span', { class: 'hero-label' }, 'Fleet AI crons and timers'),
      h('span', { class: 'hero-today num' }, `${int(crons.length)}`),
      h('span', { class: 'crons-sub' }, `${value(totalWeek, s.unit)} in 7 days \u00B7 ${value(totalAll, s.unit)} all time`)));

  if (!crons.length) {
    mount('crons-list', hero, h('p', { class: 'empty' }, 'No fleet AI crons have been reported yet.'));
    return;
  }

  const cards = crons.map((snap) => {
    const d = snap.data || {};
    const proj = d.project || '';
    const w = weekMap.get(proj);
    const a = allMap.get(proj);
    const p = provider(d.provider || 'other');
    const weekAmt = w ? (s.unit === 'tok' ? w.tokens : w.usd) : 0;
    const allAmt = a ? (s.unit === 'tok' ? a.tokens : a.usd) : 0;
    const reqs = a ? a.requests : 0;

    return h('article', { class: 'cron-card' },
      h('div', { class: 'cron-top' },
        h('div', { class: 'cron-id' },
          h('div', { class: 'cron-title-row' },
            h('span', { class: 'cron-dot', style: { background: p.color } }),
            h('h3', { class: 'cron-name' }, snap.name),
            h('span', { class: 'cron-team' }, snap.team)),
          h('div', { class: 'cron-meta' },
            h('span', {}, d.host || ''),
            d.schedule ? h('span', { class: 'cron-sched num' }, d.schedule) : null,
            d.model ? h('span', {}, d.model) : null)),
        h('div', { class: 'cron-spend num' },
          h('span', { class: 'cron-spend-main' }, value(allAmt, s.unit)),
          h('span', { class: 'cron-spend-sub' }, `${value(weekAmt, s.unit)} / 7d \u00B7 ${int(reqs)} req`),
          proj ? h('button', {
            type: 'button',
            class: 'cron-drill',
            onclick: () => openDrilldown('project', proj, snap.name),
          }, 'Inspect usage') : null)),
      d.file ? h('div', { class: 'cron-file' }, d.file) : null,
      d.snippet ? codeBlock(d.snippet, d.line || 1) : null);
  });

  mount('crons-list', hero, h('div', { class: 'cron-grid' }, cards));
}
