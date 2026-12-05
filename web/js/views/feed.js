import { eventTokens, loginName } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { clock, tokens, usd } from '../format.js';
import { modelName } from '../models.js';
import { lookOf } from '../projects/looks.js';
import { provider } from '../providers.js';
import { setTip } from '../tooltip.js';
import { platformName } from './platforms.js';

const FRESH_MS = 1000;

function projectLabel(e, looks) {
  if (!e.project) return '';
  return lookOf(e.project, looks).name;
}

function whereParts(e, proj, plat) {
  const parts = [];
  if (plat) parts.push(plat);
  if (e.job && proj) parts.push(proj);
  else if (e.repo) parts.push(e.repo);
  parts.push(loginName(e));
  if (e.model) parts.push(modelName(e.model));
  return parts.join(' \u00B7 ');
}

function rowTip(e, p, proj, plat) {
  const rows = [];
  if (plat) rows.push({ color: p.color, label: 'Platform', value: plat });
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
    const primary = e.job || proj || p.name;
    const row = h('div', { class: 'req' + (fresh ? ' new' : '') },
      h('span', { class: 'req-time' }, clock(e.ts)),
      logo(p.logo, 16),
      h('span', {}, primary),
      h('span', { class: 'req-where muted' }, whereParts(e, proj, plat)),
      h('span', { class: 'req-team faint' }, e.team === 'company' ? 'Company' : 'Personal'),
      h('span', { class: 'req-value', style: { color: p.color } }, '+' + (s.unit === 'tok' ? tokens(eventTokens(e)) : usd(e.usd))));
    return setTip(row, rowTip(e, p, proj, plat));
  });
  mount('feed',
    h('h2', {}, 'Live requests'),
    rows.length ? rows : h('p', { class: 'empty' }, 'Waiting for the first request.'));
}
