export const NBSP = ' ';

function group(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/** Finnish style: space between thousands, comma for decimals. */
export function int(n) {
  return group(String(Math.round(n)));
}

export function dec(n, digits) {
  const [whole, part] = n.toFixed(digits).split('.');
  return group(whole) + (part ? ',' + part : '');
}

export function tokens(n) {
  if (n >= 1e9) return dec(n / 1e9, n >= 1e10 ? 1 : 2) + NBSP + 'B';
  if (n >= 1e6) return dec(n / 1e6, n >= 1e8 ? 0 : 1) + NBSP + 'M';
  if (n >= 1e3) return dec(n / 1e3, n >= 1e5 ? 0 : 1) + NBSP + 'k';
  return int(n);
}

export function usd(n) {
  if (n >= 100) return int(n) + NBSP + '$';
  if (n >= 0.995) return dec(n, 2) + NBSP + '$';
  if (n > 0) return dec(n, n < 0.01 ? 3 : 2) + NBSP + '$';
  return '0' + NBSP + '$';
}

export function value(n, unit) {
  return unit === 'tok' ? tokens(n) : usd(n);
}

/** The number of a rate; `perUnit` in views/rate.js draws the "/second" or "/hour" beside it. */
export function rateNumber(n, unit) {
  return unit === 'tok' ? int(n) : usd(n);
}

export function clock(ms) {
  return new Date(ms).toLocaleTimeString('fi-FI', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replaceAll('.', ':');
}
