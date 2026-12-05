import { dec, NBSP } from '../format.js';

const SYMBOL = { EUR: '€', USD: '$' };
const WHOLE_FROM = 1000;

export function money(n, currency) {
  return dec(n, n >= WHOLE_FROM ? 0 : 2) + NBSP + SYMBOL[currency];
}

/** Sums kept per currency, or all in euros once a rate is known. */
export class Pot {
  constructor(rate) {
    this.rate = rate;
    this.sums = {};
  }

  add(amount, currency) {
    const converted = this.rate && currency === 'USD';
    const key = converted ? 'EUR' : currency;
    this.sums[key] = (this.sums[key] || 0) + (converted ? amount * this.rate : amount);
    return this;
  }

  /** One number for bar widths. A dollar counts as a euro while no rate is set. */
  weight() {
    return Object.values(this.sums).reduce((a, b) => a + b, 0);
  }

  text() {
    const parts = Object.entries(this.sums).filter(([, n]) => n > 0).map(([c, n]) => money(n, c));
    return parts.length ? parts.join(' + ') : money(0, 'EUR');
  }
}
