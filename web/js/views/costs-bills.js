import { api } from '../api.js';
import { parseAmount, amountText } from '../costs/amount.js';
import { activeIn, billOf } from '../costs/charges.js';
import { loadCosts } from '../costs/load.js';
import { lastMonths, monthLabel } from '../costs/months.js';
import { h } from '../dom.js';

const SHOWN = 6;

function save(sub, month, input) {
  const value = parseAmount(input.value);
  if (value == null) return;
  if (Number.isNaN(value)) {
    input.setCustomValidity('Write the amount as a number, such as 130,14');
    input.reportValidity();
    return;
  }
  input.setCustomValidity('');
  input.classList.add('saving');
  api.saveBill({ subscription_id: sub.id, month, amount: value }).then(loadCosts).catch((e) => {
    input.classList.remove('saving');
    input.setCustomValidity(e.message);
    input.reportValidity();
  });
}

function cell(sub, month, bills) {
  const bill = billOf(sub, month, bills);
  const input = h('input', {
    type: 'text', inputmode: 'decimal', class: 'bill-in num', value: amountText(bill?.amount), placeholder: 'Not entered',
    'data-key': `bill-${sub.id}-${month}`, 'aria-label': `${sub.name}, bill for ${monthLabel(month)}`,
  });
  input.addEventListener('change', () => save(sub, month, input));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  return h('label', { class: 'bill-cell' + (bill ? '' : ' bill-missing') },
    h('span', { class: 'bill-month' }, monthLabel(month)), h('span', { class: 'bill-field' }, input, h('span', { class: 'bill-cur' }, sub.currency === 'USD' ? '$' : '€')));
}

/** The last months of a usage-billed subscription, each with its bill to fill in. */
export function billStrip(sub, bills) {
  const months = lastMonths(SHOWN).reverse().filter((m) => activeIn(sub, m));
  return h('div', { class: 'bills' }, months.map((m) => cell(sub, m, bills)));
}
