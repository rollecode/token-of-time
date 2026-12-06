import { api } from '../api.js';
import { amountText, parseAmount } from '../costs/amount.js';
import { loadCosts } from '../costs/load.js';
import { monthOf } from '../costs/months.js';
import { VENDOR_IDS, vendor } from '../costs/vendors.js';
import { h, logo, mount } from '../dom.js';
import { set } from '../state.js';

const KINDS = [['plan', 'Plan or seat'], ['api', 'API key'], ['prepaid', 'Prepaid credit']];
const CARDS = [['company', 'Company'], ['personal', 'Personal']];
const CURRENCIES = [['EUR', '€'], ['USD', '$']];
const PERIODS = [['month', 'Every month'], ['year', 'Every year'], ['usage', 'By use']];
const NEW = { id: 0 };

function row(label, ...controls) {
  return h('div', { class: 'f-row' }, h('span', { class: 'f-label' }, label), h('div', { class: 'f-controls' }, controls));
}

/** Radio buttons drawn as one segmented control. */
function choice(name, options, current, label, onchange) {
  return h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label },
    options.map(([value, text]) => h('label', {},
      h('input', { type: 'radio', name, value, checked: value === current, onchange }),
      h('span', {}, text))));
}

function vendors(current) {
  return h('div', { class: 'vendors', role: 'radiogroup', 'aria-label': 'Vendor' },
    VENDOR_IDS.map((id) => h('label', {},
      h('input', { type: 'radio', name: 'vendor', value: id, checked: id === current, required: true }),
      h('span', {}, logo(vendor(id).logo, 16), vendor(id).name))));
}

function read(form, id) {
  const f = new FormData(form);
  const period = f.get('period');
  return {
    id,
    name: f.get('name').trim(),
    vendor: f.get('vendor'),
    account: f.get('account').trim(),
    kind: f.get('kind'),
    card: f.get('card'),
    price: period === 'usage' ? 0 : parseAmount(f.get('price')) ?? 0,
    currency: f.get('currency'),
    period,
    started: f.get('started'),
    ended: f.get('ended') || null,
    notes: f.get('notes').trim(),
  };
}

function closed() {
  mount('costs-form', h('div', { class: 'form-bar' },
    h('h2', {}, 'Subscriptions'),
    h('button', { class: 'primary', type: 'button', onclick: () => set({ editing: NEW }) }, 'Add a subscription')));
}

export function renderCostsForm(s) {
  const sub = s.editing;
  if (!sub) {
    closed();
    return;
  }
  const isNew = !sub.id;
  const period = sub.period || 'month';
  const error = h('p', { class: 'form-error', role: 'alert' });
  const priceRow = row('Price',
    h('input', { name: 'price', class: 'in-num num', inputmode: 'decimal', value: amountText(sub.price || null), placeholder: '0.00', 'aria-label': 'Price' }));
  priceRow.hidden = period === 'usage';
  const onPeriod = (e) => { priceRow.hidden = e.target.value === 'usage'; };

  const submit = (e) => {
    e.preventDefault();
    const data = read(e.target, sub.id);
    if (Number.isNaN(data.price)) {
      error.textContent = 'Write the price as a number, such as 22,99.';
      return;
    }
    const call = isNew ? api.addSubscription(data) : api.saveSubscription(data);
    call.then(() => { set({ editing: null }); return loadCosts(); }).catch((err) => { error.textContent = err.message; });
  };
  const cancel = () => set({ editing: null });

  const form = h('form', { class: 'form', onsubmit: submit },
    row('Name', h('input', { name: 'name', class: 'in-name', required: true, value: sub.name || '', placeholder: 'Claude Team seat', 'aria-label': 'Name' })),
    row('Vendor', vendors(sub.vendor || VENDOR_IDS[0])),
    row('Kind', choice('kind', KINDS, sub.kind || 'plan', 'Kind')),
    row('Paid with', choice('card', CARDS, sub.card || (s.scope === 'all' ? 'company' : s.scope), 'Card')),
    row('Billed', choice('period', PERIODS, period, 'Billed', onPeriod), choice('currency', CURRENCIES, sub.currency || 'EUR', 'Currency')),
    priceRow,
    row('Months',
      h('label', { class: 'f-inline' }, 'From', h('input', { name: 'started', type: 'month', required: true, value: sub.started || monthOf() })),
      h('label', { class: 'f-inline' }, 'Until', h('input', { name: 'ended', type: 'month', value: sub.ended || '' })),
      h('span', { class: 'f-hint' }, 'Leave the end empty while it runs.')),
    row('Account', h('input', { name: 'account', class: 'in-text', value: sub.account || '', placeholder: 'Who it is billed to', 'aria-label': 'Account' })),
    row('Notes', h('input', { name: 'notes', class: 'in-wide', value: sub.notes || '', 'aria-label': 'Notes' })),
    h('div', { class: 'form-actions' },
      h('button', { class: 'primary', type: 'submit' }, isNew ? 'Add subscription' : 'Save changes'),
      h('button', { class: 'act', type: 'button', onclick: cancel }, 'Cancel')),
    error);

  const hint = isNew ? null : h('p', { class: 'note' }, 'A new price counts for every month. To keep the old price in past months, end this entry and add the new price as its own.');
  mount('costs-form', h('div', { class: 'form-panel' },
    h('div', { class: 'form-bar' }, h('h2', {}, isNew ? 'Add a subscription' : `Change ${sub.name}`)), hint, form));
  form.querySelector('[name="name"]')?.focus({ preventScroll: true });
  form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
