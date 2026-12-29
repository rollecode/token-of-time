import { h } from '../dom.js';
import { nextWeekReset } from './pace.js';
import { LONG, leftText, SHORT } from './words.js';

export const FIVE_HOURS = 'five';
export const WEEKLY = 'week';
const LABELS = { [FIVE_HOURS]: '5 h reset', [WEEKLY]: 'Weekly reset' };

/** A plan's next resets. A 5 hour limit between windows has no time; a plan never seen with one has no entry. */
export function resetsOf(d, readings, now) {
  const list = [];
  if (d.five_hour_reset > now) list.push({ id: FIVE_HOURS, at: d.five_hour_reset });
  else if (d.five_hour_reset || readings.some((r) => r.data?.five_hour_reset)) list.push({ id: FIVE_HOURS, at: null });
  if (d.weekly_reset != null) list.push({ id: WEEKLY, at: nextWeekReset(d.weekly_reset, now) });
  return list;
}

function timeLeft(at, now) {
  if (at == null) return h('strong', {}, 'Not started');
  const form = (name) => h('span', { class: `reset-${name}`, 'data-form': name }, leftText(at - now, name));
  return h('strong', { 'data-reset-at': at }, form(LONG), form(SHORT));
}

/** One row a reset: its name and the time left, in both forms for the CSS to pick from. */
export function resetRows(resets, now) {
  if (!resets.length) return null;
  return h('dl', { class: 'card-line mini-resets' }, resets.flatMap(({ id, at }) => [h('dt', {}, LABELS[id]), h('dd', {}, timeLeft(at, now))]));
}

/** Rewrites the times in place, so rows keep their size. True once a reset has passed. */
export function tickResets(root, now) {
  let passed = false;
  for (const el of root.querySelectorAll('[data-reset-at]')) {
    const left = Number(el.dataset.resetAt) - now;
    passed ||= left <= 0;
    for (const span of el.children) span.textContent = leftText(left, span.dataset.form);
  }
  return passed;
}
