import { eventTokens, loginName } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { clock, tokens, usd } from '../format.js';
import { modelName } from '../models.js';
import { planOf } from '../plan-of.js';
import { lookOf } from '../projects/looks.js';
import { provider } from '../providers.js';
import { setTip } from '../tooltip.js';
import { platformName } from './platforms.js';

const FRESH_MS = 1000;

function projectLabel(e, looks) {
  if (!e.project) return '';
  return lookOf(e.project, looks).name;
}

/** The home folder and the login's own name say nothing about what a request was for. */
const HOME_FOLDER = '~';

function telling(label, e) {
  return label && label !== HOME_FOLDER && label !== e.user ? label : '';
}

/**
 * What a row says: its name (the session's own name, else the project, or `<project> app` for an app's own call, else the caller), a muted
 * second fact beside it, and the details not already shown.
 */
export function rowText(e, proj, plat, fallback) {
  const project = telling(proj, e);
  const facts = [e.title, project && e.who === 'bot' ? `${project} app` : project, telling(e.job, e)].filter(Boolean);
  const name = facts[0] || plat || fallback;
  // With nothing else to tell, the tmux place says where it runs.
  const context = facts.find((f) => f !== name) || e.tmux || '';
  const where = [];
  if (plat && plat !== name) where.push(plat);
  if (e.tmux && e.tmux !== context) where.push(`tmux ${e.tmux}`);
  where.push(loginName(e));
  if (e.model) where.push(modelName(e.model));
  return { name, context, where };
}

const teamName = (e) => (e.team === 'company' ? 'Company' : 'Personal');

function rowTip(e, p, proj, plat, plan) {
  const rows = [];
  if (plan) rows.push({ label: 'Plan', value: plan });
  rows.push({ label: 'Team', value: teamName(e) });
  if (plat) rows.push({ color: p.color, label: 'Platform', value: plat });
  if (e.title) rows.push({ label: 'Session', value: e.title });
  if (e.tmux) rows.push({ label: 'tmux', value: e.tmux });
  if (proj) rows.push({ label: 'Project', value: e.repo ? `${proj} (${e.repo})` : proj });
  if (e.job) rows.push({ label: 'Caller', value: e.job });
  rows.push({ label: 'Login', value: loginName(e) });
  if (e.model) rows.push({ label: 'Model', value: e.model });
  rows.push({ label: 'Tokens', value: `${tokens(e.input)} in / ${tokens(e.output)} out` });
  if (e.usd > 0) rows.push({ label: 'List price', value: usd(e.usd) });
  return { head: `${clock(e.ts)} \u00B7 ${p.name}`, rows };
}

export function renderFeed(s) {
  const rows = s.feed.map((e) => {
    const p = provider(e.provider);
    const proj = projectLabel(e, s.looks);
    const plat = platformName(e.source, e.provider);
    const fresh = e.arrived && Date.now() - e.arrived < FRESH_MS;
    const text = rowText(e, proj, plat, p.name);
    const plan = planOf(e, s.snapshots);
    const row = h('div', { class: 'req' + (fresh ? ' new' : '') },
      h('span', { class: 'req-time' }, clock(e.ts)),
      logo(p.logo, 16),
      h('span', { class: 'req-main' }, h('span', { class: 'req-name' }, text.name), text.context ? h('span', { class: 'req-context' }, text.context) : null),
      h('span', { class: 'req-where' }, ...text.where.map((w) => h('span', {}, w))),
      h('span', { class: 'req-team faint' }, plan || teamName(e)),
      h('span', { class: 'req-value', style: { color: p.color } }, '+' + (s.unit === 'tok' ? tokens(eventTokens(e)) : usd(e.usd))));
    return setTip(row, rowTip(e, p, proj, plat, plan));
  });
  mount('feed',
    h('h2', {}, 'Live requests'),
    rows.length ? rows : h('p', { class: 'empty' }, 'Waiting for the first request.'));
}
