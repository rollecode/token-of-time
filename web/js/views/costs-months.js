import { charge, inScope, total } from '../costs/charges.js';
import { lastMonths, monthLabel } from '../costs/months.js';
import { Pot } from '../costs/money.js';
import { vendor } from '../costs/vendors.js';
import { h, mount } from '../dom.js';
import { setTip } from '../tooltip.js';

const CARDS = ['company', 'personal'];

/** One segment per vendor, widths against the busiest month. */
function bar(subs, month, costs, max) {
  const per = new Map();
  for (const sub of subs) {
    const pot = per.get(sub.vendor) || new Pot(costs.usd_to_eur);
    per.set(sub.vendor, pot.add(charge(sub, month, costs.bills), sub.currency));
  }
  return h('div', { class: 'month-bar', 'aria-hidden': 'true' },
    [...per].filter(([, pot]) => pot.weight() > 0).map(([id, pot]) =>
      setTip(h('div', { style: { width: (pot.weight() / max) * 100 + '%', background: vendor(id).color } }),
        { head: monthLabel(month), rows: [{ color: vendor(id).color, label: vendor(id).name, value: pot.text() }] })));
}

export function renderCostsMonths(s) {
  const subs = s.costs.subscriptions.filter((x) => inScope(x, s.scope));
  if (!subs.length) {
    mount('costs-months');
    return;
  }

  const months = lastMonths();
  const both = s.scope === 'all';
  const cls = 'month' + (both ? ' month-all' : '');
  const max = Math.max(...months.map((m) => total(subs, [m], s.costs).weight()), 1);
  const head = h('div', { class: cls + ' month-head' },
    h('span', {}, 'Month'), h('span', {}, 'By vendor'),
    both ? CARDS.map((c) => h('span', { class: 'num' }, c === 'company' ? 'Company' : 'Personal')) : null,
    h('span', { class: 'num' }, 'Total'));

  const rows = months.map((m) => h('div', { class: cls },
    h('span', {}, monthLabel(m)),
    bar(subs, m, s.costs, max),
    both ? CARDS.map((c) => h('span', { class: 'num muted' }, total(subs.filter((x) => x.card === c), [m], s.costs).text())) : null,
    h('span', { class: 'num' }, total(subs, [m], s.costs).text())));

  const note = s.costs.usd_to_eur ? null : h('p', { class: 'note' }, 'Dollars and euros are summed apart until usd_to_eur is set in server.toml. The bars count a dollar as a euro.');
  mount('costs-months', h('h2', {}, 'Month by month'), h('div', { class: 'months' }, head, rows), note);
}
