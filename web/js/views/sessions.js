import { h, mount } from '../dom.js';
import { int, value } from '../format.js';
import { lookOf } from '../projects/looks.js';
import { lengthText, momentText } from '../cards/words.js';
import { setTip } from '../tooltip.js';
import { openDrilldown } from './drilldown.js';
import { firstRows, listHead, periodSpan } from './period.js';
import { platformName } from './platforms.js';

const HOME_FOLDER = '~';

function amountOf(row, unit) {
  return unit === 'tok' ? row.tokens : row.usd;
}

/** A session's name (its /rename name, else its project, else its tmux place), and its project or login beside it. */
export function sessionText(r, looks) {
  const look = lookOf(r.project, looks).name;
  const project = r.project && r.project !== HOME_FOLDER ? look : '';
  const name = r.title || (project && r.who === 'bot' ? `${project} app` : project) || r.tmux || look || platformName(r.source);
  const context = project && !name.startsWith(project) ? project : r.machine;
  return { name, context };
}

/** The details the row leaves out: when it ran, where, and what it used. */
function rowTip(r, unit, color, name) {
  const rows = [
    { color, label: 'Used', value: value(amountOf(r, unit), unit) },
    { label: 'Requests', value: int(r.requests) },
    { label: 'From', value: momentText(r.first) },
    { label: 'To', value: momentText(r.last) },
    { label: 'Platform', value: platformName(r.source) },
    { label: 'Login', value: r.machine },
  ];
  if (r.tmux) rows.push({ label: 'tmux', value: r.tmux });
  return { head: name, rows };
}

function bar(r, max, unit, color) {
  const amount = amountOf(r, unit);
  const pct = max > 0 ? (amount / max) * 100 : 0;
  const seg = h('div', { style: { flex: '1', background: color } });
  return h('div', { class: 'split', style: { width: pct + '%', minWidth: amount > 0 ? '2px' : null } }, seg);
}

export function renderSessions(s) {
  const list = [...s.sessions].sort((a, b) => amountOf(b, s.unit) - amountOf(a, s.unit));
  const max = Math.max(...list.map((r) => amountOf(r, s.unit)), 0);
  const rows = list.map((r) => {
    const text = sessionText(r, s.looks);
    const sub = `${text.context}, ${lengthText(r.last - r.first)}`;
    const color = lookOf(r.project, s.looks).color;
    const row = h('div', { class: 'row row-machine drill-clickable', onclick: () => openDrilldown('session', r.session, text.name) },
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, text.name), h('span', { class: 'row-sub' }, sub)),
      bar(r, max, s.unit, color),
      h('span', { class: 'row-value num' }, value(amountOf(r, s.unit), s.unit)));
    return setTip(row, rowTip(r, s.unit, color, text.name));
  });
  mount('sessions', listHead('sessions', 'Sessions'),
    rows.length ? firstRows('sessions', rows, 'sessions') : h('p', { class: 'empty' }, `No session has run ${periodSpan('sessions')}.`));
}
