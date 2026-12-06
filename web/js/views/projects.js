import { h, logo, mount } from '../dom.js';
import { value } from '../format.js';
import { editingProject, lookPanel, nameField, panelProject, repoField, showPanel } from '../projects/editor.js';
import { projectIcon } from '../projects/icon.js';
import { lookOf } from '../projects/looks.js';
import { set } from '../state.js';
import { trendBadge } from '../trend.js';
import { openDrilldown } from './drilldown.js';
import { firstRows, listHead, periodSpan } from './period.js';

const GITHUB = 'https://github.com/';
let shownLooks = null;
let last = null;

function amountOf(row, unit) {
  return unit === 'tok' ? row.tokens : row.usd;
}

/** The GitHub mark opens the repository; the name beside it is edited in place. */
function repoLine(look, found) {
  const repo = look.repo || found;
  const mark = repo
    ? h('a', { class: 'repo-open', href: GITHUB + repo, target: '_blank', rel: 'noopener', 'aria-label': `Open ${repo} on GitHub` }, logo('/logos/github.svg', 13))
    : h('span', { class: 'repo-open' }, logo('/logos/github.svg', 13));
  return h('div', { class: 'row-sub repo' }, mark, repoField(look, found));
}

function bar(amount, max, color) {
  const pct = max > 0 ? (amount / max) * 100 : 0;
  return h('div', { class: 'split' }, h('div', { class: 'project-fill', style: { width: pct + '%', minWidth: amount > 0 ? '2px' : null, background: color } }));
}

function closePanel() {
  showPanel(null);
  document.removeEventListener('pointerdown', outside);
  set({});
}

function outside(e) {
  if (!e.target.closest('.p-panel, .p-icon-button')) closePanel();
}

function togglePanel(project) {
  const opening = panelProject() !== project;
  showPanel(opening ? project : null);
  if (opening) document.addEventListener('pointerdown', outside);
  shownLooks = null;
  renderProjects(last);
}

/** Coding a project and the project's own calls when it runs are separate rows. */
const isApp = (p) => p.who === 'bot';
const rowKey = (p) => `${isApp(p) ? 'app' : 'coding'}:${p.project}`;

function row(p, s, max, prevMap) {
  const look = lookOf(p.project, s.looks);
  const key = rowKey(p);
  const name = isApp(p) ? `${look.name} app` : look.name;
  const iconButton = h('button', {
    type: 'button', class: 'p-icon-button', 'aria-label': `Color and icon of ${look.name}`,
    'aria-expanded': String(panelProject() === key), onclick: () => togglePanel(key),
  }, projectIcon(look, 24, p.provider));
  const cur = amountOf(p, s.unit);
  const badge = s.periods.projects !== 'all'
    ? trendBadge(cur, prevMap.get(key) || 0, `vs previous ${s.periods.projects}`)
    : null;
  return h('div', { class: 'row row-project' },
    iconButton,
    h('div', { class: 'stack' }, isApp(p) ? h('span', { class: 'p-name' }, name) : nameField(look), repoLine(look, p.repo)),
    bar(cur, max, look.color),
    h('div', {
      class: 'row-val-wrap drill-clickable',
      onclick: () => openDrilldown(isApp(p) ? 'app' : 'coding', p.project, name),
    }, h('span', { class: 'row-value num' }, value(cur, s.unit)), badge),
    panelProject() === key ? lookPanel(look, closePanel) : null);
}

export function renderProjects(s) {
  last = s;
  // Live requests redraw often; while a name or panel is being edited, only a saved change redraws.
  if (editingProject() && s.looks === shownLooks) return;
  shownLooks = s.looks;
  const list = [...s.projects].sort((a, b) => amountOf(b, s.unit) - amountOf(a, s.unit));
  const prevMap = new Map((s.prevProjects || []).map((p) => [rowKey(p), amountOf(p, s.unit)]));
  const max = Math.max(...list.map((p) => amountOf(p, s.unit)), 0);
  const rows = list.map((p) => row(p, s, max, prevMap));
  mount('projects', listHead('projects', 'Projects'),
    rows.length ? firstRows('projects', rows, 'projects') : h('p', { class: 'empty' }, `No project has used anything ${periodSpan('projects')}.`));
}
