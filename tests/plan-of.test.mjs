import assert from 'node:assert/strict';
import test from 'node:test';

const { planOf } = await import('../web/js/plan-of.js');

const plan = (name, team, provider) => ({ kind: 'plan', name, team, data: { provider } });
const plans = [plan('Claude Ultra', 'personal', 'claude'), plan('Claude Team seat', 'company', 'claude'), plan('Google AI Pro', 'personal', 'gemini')];
const ev = (provider, team, account = '') => ({ provider, team, account });

test('a request names the plan its account belongs to', () => {
  assert.equal(planOf(ev('claude', 'company', 'Team seat'), plans), 'Claude Team seat');
  assert.equal(planOf(ev('claude', 'personal', 'Ultra'), plans), 'Claude Ultra');
});

test('without an account, the only plan of that provider and team', () => {
  assert.equal(planOf(ev('gemini', 'personal'), plans), 'Google AI Pro');
  assert.equal(planOf(ev('claude', 'personal'), plans), 'Claude Ultra');
});

test('no plan gives nothing', () => {
  assert.equal(planOf(ev('openrouter', 'personal', 'OpenRouter'), plans), null);
  assert.equal(planOf(ev('claude', 'personal', 'Max'), [...plans, plan('Claude Max', 'personal', 'claude')]), 'Claude Max');
});
