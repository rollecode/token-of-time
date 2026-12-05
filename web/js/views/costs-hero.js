import { inScope, missingBills, total } from '../costs/charges.js';
import { lastMonths, monthLabel, thisYear } from '../costs/months.js';
import { h, mount } from '../dom.js';

const CARD_NAMES = { company: 'Company card', personal: 'Personal card' };
const PAID_IN = { EUR: 'Paid in euros', USD: 'Paid in dollars' };

function label(scope) {
  return scope === 'all' ? 'Monthly costs' : `Monthly costs, ${CARD_NAMES[scope].toLowerCase()}`;
}

function figure(name, value) {
  return h('div', { class: 'figure' }, h('span', { class: 'figure-name' }, name), h('span', { class: 'figure-value num' }, value));
}

export function renderCostsHero(s) {
  const subs = s.costs.subscriptions.filter((x) => inScope(x, s.scope));
  const [now, previous] = lastMonths(2);
  const missing = missingBills(subs, now, s.costs.bills).length;
  const month = total(subs, [now], s.costs);
  const parts = month.parts();
  const currencies = parts.length > 1 ? parts.map(([c, text]) => figure(PAID_IN[c] ?? c, text)) : [];
  const cards = s.scope === 'all'
    ? Object.entries(CARD_NAMES).map(([card, name]) => figure(name, total(subs.filter((x) => x.card === card), [now], s.costs).text()))
    : [];

  mount('costs-hero',
    h('div', {},
      h('span', { class: 'hero-label' }, label(s.scope)),
      h('span', { class: 'hero-today num' }, month.text()),
      missing ? h('span', { class: 'hero-missing' }, `${missing} ${missing === 1 ? 'bill' : 'bills'} for ${monthLabel(now)} not entered yet`) : null),
    h('div', { class: 'figures' },
      currencies,
      cards,
      figure(monthLabel(previous), total(subs, [previous], s.costs).text()),
      figure('This year so far', total(subs, thisYear(), s.costs).text())));
}
