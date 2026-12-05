import { Pot } from './money.js';

const YEAR = 12;

export function activeIn(sub, month) {
  return sub.started <= month && (!sub.ended || month <= sub.ended);
}

export function inScope(sub, scope) {
  return scope === 'all' || sub.card === scope;
}

export function billOf(sub, month, bills) {
  return bills.find((b) => b.subscription_id === sub.id && b.month === month);
}

/** What a subscription costs in a month, in its own currency. A yearly price counts a twelfth each month. */
export function charge(sub, month, bills) {
  if (!activeIn(sub, month)) return 0;
  if (sub.period === 'month') return billOf(sub, month, bills)?.amount ?? sub.price;
  if (sub.period === 'year') return sub.price / YEAR;
  return billOf(sub, month, bills)?.amount ?? 0;
}

export function total(subs, months, costs) {
  const pot = new Pot(costs.usd_to_eur);
  for (const sub of subs) {
    for (const m of months) pot.add(charge(sub, m, costs.bills), sub.currency);
  }
  return pot;
}

/** Usage-billed subscriptions running in `month` whose bill is not in yet. */
export function missingBills(subs, month, bills) {
  return subs.filter((s) => s.period === 'usage' && activeIn(s, month) && !billOf(s, month, bills));
}
