import { api } from '../api.js';
import { loadCosts } from '../costs/load.js';
import { monthOf } from '../costs/months.js';
import { VENDOR_IDS, vendor } from '../costs/vendors.js';
import { h, mount } from '../dom.js';
import { set } from '../state.js';

const KINDS = [['plan', 'Plan or seat'], ['api', 'API key'], ['prepaid', 'Prepaid credit']];
const CARDS = [['company', 'Company card'], ['personal', 'Personal card']];
const CURRENCIES = [['EUR', 'Euro'], ['USD', 'Dollar']];
const PERIODS = [['month', 'Every month'], ['year', 'Every year'], ['usage', 'Billed by use']];

function field(label, control, wide) {
  return h('label', { class: 'field' + (wide ? ' field-wide' : '') }, label, control);
}

function select(name, options, current) {
  return h('select', { name }, options.map(([value, text]) => h('option', { value, selected: value === current }, text)));
}

function input(name, value, attrs = {}) {
  return h('input', { name, value: value ?? '', ...attrs });
}

function read(form, id) {
  const f = new FormData(form);
  return {
    id,
    name: f.get('name').trim(),
    vendor: f.get('vendor'),
    account: f.get('account').trim(),
    kind: f.get('kind'),
    card: f.get('card'),
    price: Number(String(f.get('price') || '0').replace(',', '.')),
    currency: f.get('currency'),
    period: f.get('period'),
    started: f.get('started'),
    ended: f.get('ended') || null,
    notes: f.get('notes').trim(),
  };
}

export function renderCostsForm(s) {
  const sub = s.editing;
  const error = h('span', { class: 'form-error', role: 'alert' });
  const submit = (e) => {
    e.preventDefault();
    const data = read(e.target, sub ? sub.id : 0);
    const call = sub ? api.saveSubscription(data) : api.addSubscription(data);
    call.then(() => { set({ editing: null }); return loadCosts(); }).catch((err) => { error.textContent = err.message; });
  };

  const form = h('form', { class: 'form', onsubmit: submit },
    field('Name', input('name', sub?.name, { class: 'in-text', required: true, placeholder: 'Claude Team seat' })),
    field('Vendor', select('vendor', VENDOR_IDS.map((id) => [id, vendor(id).name]), sub?.vendor)),
    field('Account', input('account', sub?.account, { class: 'in-text', placeholder: 'Who it is billed to' })),
    field('Kind', select('kind', KINDS, sub?.kind)),
    field('Card', select('card', CARDS, sub?.card || (s.scope === 'all' ? 'company' : s.scope))),
    field('Billed', select('period', PERIODS, sub?.period)),
    field('Price', input('price', sub?.price, { class: 'in-num', inputmode: 'decimal', placeholder: '0,00' })),
    field('Currency', select('currency', CURRENCIES, sub?.currency)),
    field('First month', input('started', sub?.started || monthOf(), { type: 'month', size: 10, required: true })),
    field('Last month', input('ended', sub?.ended, { type: 'month', size: 10 })),
    field('Notes', input('notes', sub?.notes, { class: 'in-wide' }), true),
    h('div', { class: 'form-actions' },
      h('button', { class: 'primary', type: 'submit' }, sub ? 'Save changes' : 'Add subscription'),
      sub ? h('button', { class: 'link', type: 'button', onclick: () => set({ editing: null }) }, 'Cancel') : null,
      error));

  const hint = sub ? h('p', { class: 'note' }, 'A new price counts for every month. To keep the old price in past months, set a last month here and add the new price as its own entry.') : null;
  mount('costs-form', h('h2', {}, sub ? `Change ${sub.name}` : 'Add a subscription'), hint, form);
  if (sub) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
