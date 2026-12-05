import { api } from '../api.js';
import { activeIn, billOf, charge, inScope } from '../costs/charges.js';
import { loadCosts } from '../costs/load.js';
import { money } from '../costs/money.js';
import { monthLabel, monthOf } from '../costs/months.js';
import { vendor } from '../costs/vendors.js';
import { h, logo, mount } from '../dom.js';
import { set } from '../state.js';

const KIND = { plan: 'Plan or seat', api: 'API key', prepaid: 'Prepaid credit' };
const GROUPS = [['company', 'Company card'], ['personal', 'Personal card']];

function priceText(sub) {
  if (sub.period === 'month') return `${money(sub.price, sub.currency)} a month`;
  if (sub.period === 'year') return `${money(sub.price, sub.currency)} a year`;
  return 'Billed by use';
}

function details(sub) {
  const parts = [vendor(sub.vendor).name, sub.account, KIND[sub.kind], priceText(sub), `since ${monthLabel(sub.started)}`];
  if (sub.ended) parts.push(`until ${monthLabel(sub.ended)}`);
  return parts.filter(Boolean).join(', ');
}

function fail(e) {
  alert(e.message);
}

function remove(sub) {
  if (!confirm(`Remove ${sub.name} and every bill entered for it?`)) return;
  api.removeSubscription(sub.id).then(loadCosts).catch(fail);
}

function billForm(sub, bills) {
  const month = h('input', { type: 'month', size: 10, value: monthOf(), 'aria-label': `Month of the ${sub.name} bill` });
  const amount = h('input', { type: 'text', class: 'in-num', inputmode: 'decimal', placeholder: sub.currency, 'aria-label': `${sub.name} bill amount` });
  const fill = () => { amount.value = billOf(sub, month.value, bills)?.amount ?? ''; };
  fill();
  month.addEventListener('change', fill);
  const save = (e) => {
    e.preventDefault();
    const value = Number(amount.value.replace(',', '.'));
    if (!month.value || Number.isNaN(value)) return fail(new Error('Enter the month and the amount'));
    api.saveBill({ subscription_id: sub.id, month: month.value, amount: value }).then(loadCosts).catch(fail);
  };
  return h('form', { class: 'bill', onsubmit: save }, 'Bill for', month, amount, h('button', { class: 'link', type: 'submit' }, 'Save bill'));
}

function row(sub, s, now) {
  const running = activeIn(sub, now);
  return h('div', { class: 'sub' },
    logo(vendor(sub.vendor).logo, 20),
    h('div', { class: 'stack' },
      h('span', { class: 'row-title' }, sub.name),
      h('span', { class: 'row-sub' }, details(sub)),
      sub.notes ? h('span', { class: 'row-sub' }, sub.notes) : null,
      sub.period === 'usage' && running ? billForm(sub, s.costs.bills) : null),
    h('span', { class: 'row-value num' }, running ? money(charge(sub, now, s.costs.bills), sub.currency) : 'Ended'),
    h('div', { class: 'sub-actions' },
      h('button', { class: 'link', onclick: () => set({ editing: sub }) }, 'Edit'),
      h('button', { class: 'link', onclick: () => remove(sub) }, 'Remove')));
}

export function renderCostsList(s) {
  const now = monthOf();
  const subs = s.costs.subscriptions.filter((x) => inScope(x, s.scope));
  if (!subs.length) {
    mount('costs-list', h('h2', {}, 'Subscriptions'), h('p', { class: 'empty' }, 'No subscriptions yet. Add the first one below.'));
    return;
  }

  const groups = GROUPS.filter(([card]) => s.scope === 'all' || s.scope === card).map(([card, name]) => {
    const mine = subs.filter((x) => x.card === card);
    if (!mine.length) return null;
    return h('div', { class: 'subs' }, h('h2', {}, name), mine.map((x) => row(x, s, now)));
  });
  mount('costs-list', groups);
}
