/** Reads "1 234,56" or "1234.56". Empty is null, anything else unreadable is NaN. */
export function parseAmount(text) {
  const clean = String(text).replace(/[\s €$]/g, '').replace(',', '.');
  if (clean === '') return null;
  return Number(clean);
}

/** An amount as a person would type it back: "130,14". */
export function amountText(n) {
  if (n == null) return '';
  return String(Math.round(n * 100) / 100).replace('.', ',');
}
