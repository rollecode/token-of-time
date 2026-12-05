import { eventTokens } from './agg.js';
import { notify, state } from './state.js';
import { HOUR } from './time.js';

export const WINDOW = 60_000;
export const FEED_SIZE = 12;

/** Folds one live request into everything on screen. */
export function accept(e) {
  if (state.scope !== 'all' && e.team !== state.scope) return;
  if (state.feed.some((f) => f.dedupe === e.dedupe)) return;

  const tokens = eventTokens(e);
  const row = { t: Math.floor(e.ts / HOUR) * HOUR, provider: e.provider, who: e.who, tokens, usd: e.usd };
  state.series.push(row);
  state.totals.push({ ...row, requests: 1 });
  state.machines.push({ machine: e.machine, provider: e.provider, tokens, usd: e.usd, last: e.ts });

  e.arrived = Date.now();
  state.feed = [e, ...state.feed].slice(0, FEED_SIZE);
  state.recent.push(e);
  notify();
}

/** Tokens a second, or dollars an hour, over the last minute. */
export function rate(unit, providerId) {
  const cut = Date.now() - WINDOW;
  state.recent = state.recent.filter((e) => e.ts > cut);
  let sum = 0;
  for (const e of state.recent) {
    if (providerId && e.provider !== providerId) continue;
    sum += unit === 'tok' ? eventTokens(e) : e.usd;
  }
  const perSecond = sum / (WINDOW / 1000);
  return unit === 'tok' ? perSecond : perSecond * 3600;
}
