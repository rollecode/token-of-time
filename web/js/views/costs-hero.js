import { inScope, missingBills, total } from '../costs/charges.js';
import { lastMonths, thisYear } from '../costs/months.js';
import { h, mount } from '../dom.js';

const CARD_NAMES = { company: 'Company card', personal: 'Personal card' };

function label(scope) {
  return scope === 'all' ? 'This month, both cards' : `This month, ${CARD_NAMES[scope].toLowerCase()}`;
}

export function renderCostsHero(s) {
  const subs = s.costs.subscriptions.filter((x) => inScope(x, s.scope));
  const [now, previous] = lastMonths(2);
  const missing = missingBills(subs, now, s.costs.bills).length;
  const cards = s.scope === 'all'
    ? Object.entries(CARD_NAMES).map(([card, name]) =>
      h('span', { class: 'hero-week' }, `${name} ${total(subs.filter((x) => x.card === card), [now], s.costs).text()}`))
    : [];

  mount('costs-hero',
    h('div', {},
      h('span', { class: 'hero-label' }, label(s.scope)),
      h('span', { class: 'hero-today num' }, total(subs, [now], s.costs).text())),
    h('div', { class: 'hero-side num' },
      cards,
      h('span', { class: 'hero-week' }, `Last month ${total(subs, [previous], s.costs).text()}`),
      h('span', { class: 'hero-week' }, `This year so far ${total(subs, thisYear(), s.costs).text()}`),
      missing ? h('span', { class: 'hero-week' }, `${missing} ${missing === 1 ? 'bill' : 'bills'} for this month not entered yet`) : null));
}
