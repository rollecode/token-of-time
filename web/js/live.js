import { eventTokens, loginName } from './agg.js';
import { notify, state } from './state.js';
import { currentHour } from './time.js';

export const WINDOW = 60_000;
/** An agent counts as running for this long after its last request, as in the server's peak record. */
export const RUNNING = 5 * 60_000;
export const LATE_MAX_AGE = 10 * 60_000;
export const FEED_SIZE = 12;

function effectiveTime(e) {
  if (e.arrived && e.arrived - e.ts < LATE_MAX_AGE) {
    return Math.max(e.ts, e.arrived);
  }
  return e.ts;
}

/** True while an event still counts toward the live 60 s burn rate, or toward another span. */
export function inWindow(e, now = Date.now(), span = WINDOW) {
  return effectiveTime(e) > now - span;
}

function foldSeries(t, e, tokens) {
  const row = state.series.find((r) => r.t === t && r.provider === e.provider && r.who === e.who);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    return;
  }
  state.series.push({ t, provider: e.provider, who: e.who, tokens, usd: e.usd });
}

function foldSeriesProjects(t, e, tokens) {
  if (!e.project) return;
  const row = state.seriesProjects.find((r) => r.t === t && r.project === e.project && r.provider === e.provider);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    return;
  }
  state.seriesProjects.push({ t, project: e.project, provider: e.provider, tokens, usd: e.usd });
}

function foldTotalsInto(list, e, tokens) {
  const row = list.find((r) => r.provider === e.provider && r.who === e.who);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    row.requests += 1;
    return;
  }
  list.push({ provider: e.provider, who: e.who, tokens, usd: e.usd, requests: 1 });
}

function foldTotals(e, tokens) {
  foldTotalsInto(state.totals, e, tokens);
  foldTotalsInto(state.allTimeTotals, e, tokens);
}

/** OpenRouter's key-level billing has no login behind it, so the server leaves it out of Logins too. */
const KEY_BILLING_SOURCE = 'openrouter-api';

function foldMachines(e, tokens) {
  if (e.source === KEY_BILLING_SOURCE) {
    return;
  }
  const row = state.machines.find((r) => r.machine === e.machine && (r.user || '') === (e.user || '') && r.provider === e.provider);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    row.last = Math.max(row.last, e.ts);
    return;
  }
  state.machines.push({ machine: e.machine, user: e.user || '', provider: e.provider, tokens, usd: e.usd, last: e.ts });
}

function foldProjects(e, tokens) {
  const row = state.projects.find((r) => r.project === e.project && r.who === e.who);
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    row.requests += 1;
    row.last = Math.max(row.last, e.ts);
    return;
  }
  state.projects.push({ project: e.project, repo: e.repo || '', tokens, usd: e.usd, requests: 1, last: e.ts, who: e.who });
}

function foldModels(e, tokens) {
  const row = state.models.find((r) => r.provider === e.provider && (r.model || '') === (e.model || ''));
  if (row) {
    row.tokens += tokens;
    row.usd += e.usd;
    row.requests += 1;
    row.last = Math.max(row.last, e.ts);
    return;
  }
  state.models.push({ provider: e.provider, model: e.model || '', tokens, usd: e.usd, requests: 1, last: e.ts });
}

function foldSessions(e, tokens) {
  if (!e.session) return;
  const row = state.sessions.find((r) => r.session === e.session);
  if (!row) {
    state.sessions.push({ session: e.session, title: e.title || '', tmux: e.tmux || '', project: e.project, who: e.who, machine: loginName(e), source: e.source, tokens, usd: e.usd, requests: 1, first: e.ts, last: e.ts });
    return;
  }
  row.tokens += tokens;
  row.usd += e.usd;
  row.requests += 1;
  row.last = Math.max(row.last, e.ts);
  if (e.title) row.title = e.title;
  if (e.tmux) row.tmux = e.tmux;
}

/** Folds one live request into everything on screen. */
export function accept(e) {
  if (state.scope !== 'all' && e.team !== state.scope) return;
  if (state.feed.some((f) => f.dedupe === e.dedupe)) return;
  if (state.recent.some((f) => f.dedupe === e.dedupe)) return;

  const tokens = eventTokens(e);
  const t = Math.min(currentHour(e.ts), currentHour());
  foldSeries(t, e, tokens);
  foldSeriesProjects(t, e, tokens);
  foldTotals(e, tokens);
  foldMachines(e, tokens);
  foldProjects(e, tokens);
  foldModels(e, tokens);
  foldSessions(e, tokens);

  e.arrived = Date.now();
  state.feed = [e, ...state.feed].slice(0, FEED_SIZE);
  state.recent.push(e);
  notify();
}

function sumWindow(unit, match) {
  const now = Date.now();
  state.recent = state.recent.filter((e) => inWindow(e, now, RUNNING));
  let sum = 0;
  for (const e of state.recent) {
    if (!match(e) || !inWindow(e, now)) continue;
    sum += unit === 'tok' ? eventTokens(e) : e.usd;
  }
  const perSecond = sum / (WINDOW / 1000);
  return unit === 'tok' ? perSecond : perSecond * 3600;
}

/** Tokens a second, or dollars an hour, over the last minute. */
export function rate(unit, providerId) {
  return sumWindow(unit, (e) => !providerId || e.provider === providerId);
}

/** Live rate across all providers not hidden in the week chart. */
export function rateShown(unit, hidden = {}) {
  return sumWindow(unit, (e) => !hidden[e.provider]);
}

/**
 * Sessions with a request in the last five minutes. Traffic without a session is a program calling an
 * API, and a headless run of one request is a single call: neither is an agent.
 */
export function agentsRunning(hidden = {}) {
  const now = Date.now();
  const requests = new Map();
  const people = new Set();
  for (const e of state.recent) {
    if (hidden[e.provider] || !e.session || e.ts <= now - RUNNING) continue;
    requests.set(e.session, (requests.get(e.session) || 0) + 1);
    if (e.who === 'you') people.add(e.session);
  }
  let n = 0;
  for (const [session, count] of requests) if (people.has(session) || count > 1) n++;
  return n;
}
