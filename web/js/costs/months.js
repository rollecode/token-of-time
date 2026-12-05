const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const YEAR = 12;

/** YYYY-MM of a date, the form the server stores. */
export function monthOf(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The last `n` months, newest first. */
export function lastMonths(n = YEAR) {
  const out = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < n; i++) {
    out.push(monthOf(d));
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}

export function monthLabel(m) {
  const [y, mo] = m.split('-');
  return `${NAMES[Number(mo) - 1]} ${y}`;
}

/** Months of this calendar year up to now, newest first. */
export function thisYear() {
  const year = String(new Date().getFullYear());
  return lastMonths().filter((m) => m.startsWith(year));
}
