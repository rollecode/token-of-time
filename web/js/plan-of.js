/** The plan a request counts against, by name, from the plan readings: null when none matches. */
export function planOf(e, snapshots) {
  const plans = snapshots.filter((s) => s.kind === 'plan' && s.team === e.team && s.data?.provider === e.provider);
  if (e.account) {
    const named = plans.find((s) => s.name === e.account || s.name.endsWith(` ${e.account}`));
    if (named) {
      return named.name;
    }
  }
  return plans.length === 1 ? plans[0].name : null;
}
