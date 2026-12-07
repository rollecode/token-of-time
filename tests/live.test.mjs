import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.location = { hash: '', pathname: '/', search: '' };
globalThis.requestAnimationFrame = () => 0;

const { accept, agentsRunning, rate, WINDOW } = await import('../web/js/live.js');
const { state } = await import('../web/js/state.js');
const { modelLabel } = await import('../web/js/views/models.js');
const { platformName } = await import('../web/js/views/platforms.js');
const { rowText } = await import('../web/js/views/feed.js');
const { sessionText } = await import('../web/js/views/sessions.js');
const { countdownText } = await import('../web/js/cards/words.js');
const { DEFAULT_ORDER, normalizeOrder } = await import('../web/js/layout.js');

function resetState() {
  state.scope = 'all';
  state.totals = [];
  state.allTimeTotals = [];
  state.series = [];
  state.seriesProjects = [];
  state.machines = [];
  state.projects = [];
  state.models = [];
  state.sessions = [];
  state.feed = [];
  state.recent = [];
}

function makeEvent(overrides) {
  return {
    ts: Date.now(),
    machine: 'workstation',
    user: 'rolle',
    source: 'antigravity',
    provider: 'gemini',
    account: 'Google AI Pro',
    team: 'personal',
    model: 'gemini-4-neon-medium',
    project: 'token-of-time',
    who: 'you',
    input: 3000,
    output: 3000,
    cache_read: 0,
    cache_write: 0,
    usd: 0.06,
    dedupe: `test:${Math.random()}`,
    ...overrides,
  };
}

test('long agy step arriving after 60s still counts as live burning', () => {
  resetState();
  const now = Date.now();
  // Step started 3 minutes ago and just arrived via SSE.
  accept(makeEvent({ ts: now - 3 * 60_000, input: 3000, output: 3000 }));
  assert.equal(rate('tok'), 6000 / (WINDOW / 1000));
});

test('old backlog arriving (>10 min old) does not spike live rate', () => {
  resetState();
  const now = Date.now();
  accept(makeEvent({ ts: now - 15 * 60_000, input: 60000, output: 0 }));
  assert.equal(rate('tok'), 0);
});

test('history loaded without arrival time only counts within 60s of ts', () => {
  resetState();
  const now = Date.now();
  state.recent = [
    makeEvent({ ts: now - 3 * 60_000, input: 60000, output: 0 }),
    makeEvent({ ts: now - 10_000, input: 6000, output: 0 }),
  ];
  assert.equal(rate('tok'), 6000 / (WINDOW / 1000));
});

test('modelLabel formats vendor/model pairs', () => {
  assert.equal(modelLabel('claude', 'claude-opus-5-5'), 'anthropic/opus-5-5');
  assert.equal(modelLabel('gemini', 'gemini-4-neon-medium'), 'google/gemini-4-neon-medium');
  assert.equal(modelLabel('openrouter', 'google/gemini-3-flash-preview'), 'openrouter/gemini-3-flash-preview');
});

test('platformName maps collector sources to plain labels', () => {
  assert.equal(platformName('claude-code', 'claude'), 'Claude Code');
  assert.equal(platformName('antigravity', 'gemini'), 'Antigravity');
  assert.equal(platformName('open-webui', 'ollama'), 'Ollama');
  assert.equal(platformName('open-webui', 'openrouter'), 'Open WebUI');
  assert.equal(platformName('usage-log', 'gemini'), 'Gemini API in code');
});

test('countdownText formats live reset countdown with seconds', () => {
  const ms = (10 * 3600 + 13 * 60 + 42) * 1000;
  assert.equal(countdownText(ms), '10 hours, 13 minutes, 42 seconds');
  assert.equal(countdownText((2 * 86400 + 3600 + 60 + 1) * 1000), '2 days, 1 hour, 1 minute, 1 second');
  assert.equal(countdownText(5000), '5 seconds');
});

test('normalizeOrder keeps Live requests before Providers by default and fills missing sections', () => {
  assert.deepEqual(DEFAULT_ORDER, ['hero', 'week', 'feed', 'lanes', 'cards', 'pair']);
  assert.deepEqual(normalizeOrder([]), DEFAULT_ORDER);
  assert.deepEqual(normalizeOrder(['pair', 'hero', 'bogus', 'hero']), ['pair', 'hero', 'week', 'feed', 'lanes', 'cards']);
});

test('a write answered with no content resolves', async () => {
  const { api } = await import('../web/js/api.js');
  globalThis.fetch = async () => new Response(null, { status: 204 });
  assert.equal(await api.removeMail('a@b.c'), null);
});

test('OpenRouter API traffic stays out of Logins', () => {
  resetState();
  accept(makeEvent({ source: 'openrouter-api', provider: 'openrouter' }));
  assert.equal(state.machines.length, 0);
  assert.equal(state.totals.length, 1);
});

test('only a build different from the first one heard is new', async () => {
  const { isNewBuild } = await import('../web/js/update.js');
  assert.equal(isNewBuild('a'), false);
  assert.equal(isNewBuild('a'), false);
  assert.equal(isNewBuild(''), false);
  assert.equal(isNewBuild('b'), true);
});

test('agents running counts sessions busy in the last five minutes, not calls or API bots', () => {
  resetState();
  const now = Date.now();
  accept(makeEvent({ session: 'a', ts: now - 30_000 }));
  accept(makeEvent({ session: 'b', ts: now - 4 * 60_000, arrived: undefined }));
  accept(makeEvent({ session: 'a', ts: now - 3 * 60_000 }));
  accept(makeEvent({ session: '', machine: 'laptop', ts: now - 60_000 }));
  for (const e of state.recent) e.arrived = e.ts;
  assert.equal(rate('tok'), 6000 / (WINDOW / 1000));
  accept(makeEvent({ session: 'call', who: 'bot', ts: now - 20_000 }));
  accept(makeEvent({ session: 'run', who: 'bot', ts: now - 40_000 }));
  accept(makeEvent({ session: 'run', who: 'bot', ts: now - 10_000 }));
  for (const e of state.recent) e.arrived = e.ts;
  assert.equal(agentsRunning(), 3);
  assert.equal(agentsRunning({ gemini: true }), 0);
});

test('a request row leads with the session name and never with the login folder', () => {
  const base = { user: 'sam', machine: 'laptop', model: 'claude-opus-5-5', title: '', tmux: '', job: '', repo: '' };
  assert.deepEqual(rowText({ ...base, title: 'usage', tmux: 'usage:claude-personal', job: 'token-of-time' }, 'token-of-time', 'Claude Code', 'Claude'),
    { name: 'usage', context: 'token-of-time', where: ['Claude Code', 'tmux usage:claude-personal', 'sam@laptop', 'Opus 5.5'] });
  assert.deepEqual(rowText({ ...base, job: 'sam' }, '~', 'Claude Code', 'Claude'),
    { name: 'Claude Code', context: '', where: ['sam@laptop', 'Opus 5.5'] });
  assert.deepEqual(rowText({ ...base, job: 'engine' }, 'notes', 'Claude Code', 'Claude').name, 'notes');
  assert.deepEqual(rowText({ ...base, job: 'engine' }, 'notes', 'Claude Code', 'Claude').context, 'engine');
});

test("an app's own call reads as that app, as the project list names it", () => {
  const base = { user: 'rolle', machine: 'workstation', model: '', title: '', tmux: '', repo: '' };
  const call = rowText({ ...base, who: 'bot', job: 'live_news._write_lines' }, 'Newsbot', '', 'Gemini');
  assert.deepEqual([call.name, call.context], ['Newsbot app', 'live_news._write_lines']);
  const coding = rowText({ ...base, who: 'you', title: 'Newsbot', tmux: 'Newsbot:agy' }, 'Newsbot', 'Antigravity', 'Gemini');
  assert.deepEqual([coding.name, coding.context, coding.where], ['Newsbot', 'Newsbot:agy', ['Antigravity', 'alex@workstation']]);
});

test('the 7-day lists say so, since they reach into last week', async () => {
  const { periodSpan } = await import('../web/js/views/period.js');
  state.periods = { ...state.periods, projects: 'week' };
  assert.equal(periodSpan('projects'), 'in the last 7 days');
});

test('a live request adds to its session and renames it', () => {
  resetState();
  state.sessions = [{ session: 's1', title: '', project: '~', tokens: 10, usd: 0.01, requests: 1, first: 1, last: 1 }];
  accept(makeEvent({ session: 's1', title: 'running-app', ts: 5000 }));
  accept(makeEvent({ session: '' }));
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].title, 'running-app');
  assert.equal(state.sessions[0].tokens, 6010);
  assert.equal(state.sessions[0].requests, 2);
  assert.equal(state.sessions[0].last, 5000);
});

test('sessionText names a session by its name, else its project, else its tmux place', () => {
  const looks = [];
  const base = { title: '', project: '~', who: 'you', source: 'claude-code', machine: 'alex@laptop', tmux: '' };
  assert.deepEqual(sessionText({ ...base, title: 'running-app' }, looks), { name: 'running-app', context: 'alex@laptop' });
  assert.deepEqual(sessionText({ ...base, title: 'crm-prod', project: 'acme-crm' }, looks), { name: 'crm-prod', context: 'acme-crm' });
  assert.deepEqual(sessionText({ ...base, project: 'acme-ai', who: 'bot' }, looks), { name: 'acme-ai app', context: 'alex@laptop' });
  assert.deepEqual(sessionText({ ...base, tmux: 'usage:claude' }, looks), { name: 'usage:claude', context: 'alex@laptop' });
  assert.deepEqual(sessionText(base, looks), { name: 'Home folder', context: 'alex@laptop' });
});
