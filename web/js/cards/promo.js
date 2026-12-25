/** Published plan offers that no reading reports. Claude's holiday 2026 offer counts use at half rate. */
const PROMOS = [{ provider: 'claude', from: Date.UTC(2026, 11, 21, 19), to: Date.UTC(2027, 0, 4) }];

/** The offer running for a provider's plan at `now`, else null. */
export const promoOf = (provider, now) => PROMOS.find((p) => p.provider === provider && now >= p.from && now < p.to) ?? null;
