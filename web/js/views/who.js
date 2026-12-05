/** How a scope reads in labels. */
export function whoText(scope) {
  if (scope === 'company') return 'company';
  if (scope === 'personal') return 'personal';
  return 'every provider';
}
