import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.location = { hash: '' };
globalThis.requestAnimationFrame = () => 0;

const { accept, rate, WINDOW } = await import('../web/js/live.js');
const { state } = await import('../web/js/state.js');
const { modelLabel } = await import('../web/js/views/models.js');
const { platformName } = await import('../web/js/views/platforms.js');

function resetState() {
  state.scope = 'all';
  state.totals = [];
  state.series = [];
  state.machines = [];
  state.projects = [];
  state.models = [];
  state.platforms = [];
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
