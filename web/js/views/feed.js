import { eventTokens } from '../agg.js';
import { h, logo, mount } from '../dom.js';
import { clock, tokens, usd } from '../format.js';
import { modelName } from '../models.js';
import { provider } from '../providers.js';

const FRESH_MS = 1000;

export function renderFeed(s) {
  const rows = s.feed.map((e) => {
    const p = provider(e.provider);
    const fresh = e.arrived && Date.now() - e.arrived < FRESH_MS;
    return h('div', { class: 'req' + (fresh ? ' new' : '') },
      h('span', { class: 'req-time' }, clock(e.ts)),
      logo(p.logo, 16),
      h('span', {}, e.job || p.name),
      h('span', { class: 'req-where muted' }, `${e.machine}, ${modelName(e.model)}`),
      h('span', { class: 'req-team faint' }, e.team === 'company' ? 'Company' : 'Personal'),
      h('span', { class: 'req-value', style: { color: p.color } }, '+' + (s.unit === 'tok' ? tokens(eventTokens(e)) : usd(e.usd))));
  });
  mount('feed',
    h('h2', {}, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'Requests as they happen'),
    rows.length ? rows : h('p', { class: 'empty' }, 'Waiting for the first request.'));
}
