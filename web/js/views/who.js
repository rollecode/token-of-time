/** The hero label: a short head that always shows, and the rest that phones leave out. */
export function heroLabel(unit, scope) {
  const whose = scope === 'all' ? '' : `, ${scope}`;
  if (unit === 'tok') return ['Tokens today', scope === 'all' ? ' in total' : whose];
  return ['Spent today', ' at API prices' + whose];
}
