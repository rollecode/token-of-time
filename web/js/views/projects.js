import { h, logo, mount } from '../dom.js';
import { value } from '../format.js';

const SHOWN = 10;
const GITHUB = 'https://github.com/';
const NAMES = { '~': 'Home folder', '': 'Scratch and temporary folders' };

function amountOf(row, unit) {
  return unit === 'tok' ? row.tokens : row.usd;
}

function repoLink(repo) {
  if (!repo) {
    return h('span', { class: 'row-sub' }, 'No repository');
  }
  return h('a', { class: 'row-sub repo', href: GITHUB + repo, target: '_blank', rel: 'noopener' }, logo('logos/github.svg', 13), repo);
}

function bar(amount, max) {
  const pct = max > 0 ? (amount / max) * 100 : 0;
  return h('div', { class: 'split' }, h('div', { class: 'project-fill', style: { width: pct + '%', minWidth: amount > 0 ? '2px' : null } }));
}

export function renderProjects(s) {
  const list = [...s.projects].sort((a, b) => amountOf(b, s.unit) - amountOf(a, s.unit)).slice(0, SHOWN);
  const max = Math.max(...list.map((p) => amountOf(p, s.unit)), 0);
  const rows = list.map((p) => h('div', { class: 'row row-project' },
    h('div', { class: 'stack' }, h('span', { class: 'row-title' }, NAMES[p.project] ?? p.project), repoLink(p.repo)),
    bar(amountOf(p, s.unit), max),
    h('span', { class: 'row-value num' }, value(amountOf(p, s.unit), s.unit))));
  mount('projects', h('h2', {}, 'Projects'), rows.length ? rows : h('p', { class: 'empty' }, 'No project has used anything in the last 7 days.'));
}
