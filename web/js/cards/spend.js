import { charge } from '../costs/charges.js';
import { Pot } from '../costs/money.js';
import { lastMonths, monthOf } from '../costs/months.js';
import { monthPace } from './pace.js';

const MONTHS_SHOWN = 6;
const TYPICAL = 3;

function monthPot(subs, month, costs) {
  const pot = new Pot(costs.usd_to_eur);
  for (const sub of subs) pot.add(charge(sub, month, costs.bills), sub.currency);
  return pot;
}

/** A vendor's bills: this month so far, where it is heading, and the months before it. */
export function vendorSpend(costs, id, now = new Date()) {
  const subs = costs.subscriptions.filter((x) => x.vendor === id);
  const month = monthOf(now);
  const { end } = monthPace(0, now);
  const before = lastMonths(TYPICAL + 1).slice(1);
  const course = new Pot(costs.usd_to_eur);
  for (const sub of subs) {
    const so = charge(sub, month, costs.bills);
    // A bill is a top-up, not a reading, so a usage bill is expected to land near its recent months.
    const usual = before.reduce((sum, m) => sum + charge(sub, m, costs.bills), 0) / TYPICAL;
    course.add(sub.period === 'usage' ? Math.max(so, usual) : so, sub.currency);
  }
  const months = lastMonths(MONTHS_SHOWN).reverse().map((m) => ({ month: m, pot: monthPot(subs, m, costs) }));
  return { now: months[months.length - 1].pot, course, months, end };
}

/** A spend feed: the month's readings, the newest month total and last month's final one. */
export function feedSpend(readings, now = new Date()) {
  const { start, end } = monthPace(0, now);
  const month = readings.filter((r) => r.at >= start && r.data?.month != null).map((r) => [r.at, r.data.month]);
  const before = readings.filter((r) => r.at < start && r.data?.month != null);
  const last = before.length ? before[before.length - 1].data.month : null;
  return { start, end, month, last };
}
