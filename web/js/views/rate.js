import { h } from '../dom.js';

/** "/second" for tokens, "/hour" for dollars, with the slash drawn apart. */
export function perUnit(unit) {
  return h('span', { class: 'per' }, h('span', { class: 'per-slash', 'aria-hidden': 'true' }, '/'), unit === 'tok' ? 'second' : 'hour');
}
