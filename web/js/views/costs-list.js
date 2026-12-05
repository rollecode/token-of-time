import { api } from '../api.js';
import { activeIn, billOf, charge, inScope } from '../costs/charges.js';
import { loadCosts } from '../costs/load.js';
import { money } from '../costs/money.js';
import { monthLabel, monthOf } from '../costs/months.js';
import { vendor } from '../costs/vendors.js';
import { h, logo, mount } from '../dom.js';
import { set } from '../state.js';
import { billStrip } from './costs-bills.js';

const KIND = { plan: 'Plan or seat', api: 'API key', prepaid: 'Prepaid credit' };
const GROUPS = [['company', 'Company card'], ['personal', 'Personal card']];
const open = new Set();
let last = null;

function billing(sub) {
  if (sub.period === 'month') return [h('strong', {}, money(sub.price, sub.currency)), ' a month'];
  if (sub.period === 'year') return [h('strong', {}, money(sub.price, sub.currency)), ' a year'];
  return 'Billed by use';
}

function about(sub) {
  return [vendor(sub.vendor).name, sub.account, KIND[sub.kind]].filter(Boolean).join(', ');
}

function thisMonth(sub, s, now) {
  if (!activeIn(sub, now)) return h('span', { class: 'sub-amount faint' }, sub.ended ? `Ended ${monthLabel(sub.ended)}` : `Starts ${monthLabel(sub.started)}`);
  if (sub.period === 'usage' && !billOf(sub, now, s.costs.bills)) return h('span', { class: 'sub-amount faint' }, 'Not entered');
  return h('span', { class: 'sub-amount num' }, money(charge(sub, now, s.costs.bills), sub.currency));
}

function toggle(id) {
  if (open.has(id)) open.delete(id);
  else open.add(id);
  renderCostsList(last);
}

function remove(sub) {
  if (!confirm(`Remove ${sub.name} and every bill entered for it?`)) return;
  api.removeSubscription(sub.id).then(loadCosts).catch((e) => alert(e.message));
}

function actions(sub) {
  const usage = sub.period === 'usage';
  return h('div', { class: 'sub-actions' },
    usage ? h('button', { class: 'act', type: 'button', 'aria-expanded': String(open.has(sub.id)), onclick: () => toggle(sub.id) }, 'Bills') : null,
    h('button', { class: 'act', type: 'button', onclick: () => set({ editing: sub }) }, 'Edit'),
    h('button', { class: 'act act-quiet', type: 'button', onclick: () => remove(sub) }, 'Remove'));
}

function row(sub, s, now) {
  const ended = !activeIn(sub, now);
  return h('div', { class: 'sub' + (ended ? ' sub-ended' : '') },
    logo(vendor(sub.vendor).logo, 20),
    h('div', { class: 'stack' },
      h('span', { class: 'sub-name' }, sub.name),
      h('span', { class: 'sub-about' }, about(sub)),
      sub.notes ? h('span', { class: 'sub-note' }, sub.notes) : null),
    h('span', { class: 'sub-billing' }, billing(sub)),
    thisMonth(sub, s, now),
    actions(sub),
    open.has(sub.id) ? billStrip(sub, s.costs.bills) : null);
}

function group(card, name, subs, s, now) {
  const mine = subs.filter((x) => x.card === card);
  if (!mine.length) return null;
  const running = mine.filter((x) => activeIn(x, now));
  const ended = mine.filter((x) => !activeIn(x, now));
  return h('div', { class: 'subs' },
    h('div', { class: 'subs-head' }, h('h3', {}, name), h('span', {}, 'Price'), h('span', { class: 'num' }, monthLabel(now))),
    running.map((x) => row(x, s, now)),
    ended.length ? h('h4', { class: 'subs-ended' }, `Ended (${ended.length})`) : null,
    ended.map((x) => row(x, s, now)));
}

/** Keeps the field a person was typing in when the list redraws after a save. */
function keepFocus(draw) {
  const key = document.activeElement?.dataset?.key;
  draw();
  if (key) document.querySelector(`[data-key="${key}"]`)?.focus();
}

export function renderCostsList(s) {
  last = s;
  const now = monthOf();
  const subs = s.costs.subscriptions.filter((x) => inScope(x, s.scope));
  if (!subs.length) {
    mount('costs-list', h('p', { class: 'empty' }, 'No subscriptions yet. Add the first one above.'));
    return;
  }
  const groups = GROUPS.filter(([card]) => s.scope === 'all' || s.scope === card).map(([card, name]) => group(card, name, subs, s, now));
  keepFocus(() => mount('costs-list', groups));
}
