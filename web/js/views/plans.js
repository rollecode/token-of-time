import { h, logo, mount } from '../dom.js';
import { NBSP, usd } from '../format.js';
import { provider } from '../providers.js';
import { WEEK, evenPace, untilText } from '../resets.js';

const FULL = 100;

/** A reading taken before its week reset no longer says anything about this week. */
function weekOver(d, now) {
  return d.weekly_reset != null && d.weekly_reset <= now;
}

function windowText(d, now) {
  if (d.five_hour == null || d.five_hour_reset == null || d.five_hour_reset <= now) return '';
  return `5${NBSP}h window ${Math.round(d.five_hour)}${NBSP}%, resets in ${untilText(d.five_hour_reset, now)}`;
}

function subText(d, now) {
  if (weekOver(d, now)) return 'Week reset since the last reading';
  if (d.weekly_reset == null) return d.note || '';
  const week = `Week resets in ${untilText(d.weekly_reset, now)}`;
  const five = windowText(d, now);
  return five ? `${week}. ${five}` : week;
}

function valueOf(d, now) {
  if (weekOver(d, now)) return ['Reset', false];
  if (d.used != null) return [`${Math.round(d.used)}${NBSP}%`, d.used >= FULL];
  if (d.left != null) return [`${usd(d.left)} left`, false];
  if (d.month != null) return [`${usd(d.month)} this month`, false];
  return ['', false];
}

function paceOf(d, now) {
  if (d.weekly_reset != null) return evenPace(d.weekly_reset, WEEK, now);
  return d.pace ?? null;
}

function meter(d, now) {
  if (d.used == null || weekOver(d, now)) return null;
  const pace = paceOf(d, now);
  const fill = d.used >= FULL ? 'var(--bad)' : provider('claude').color;
  return h('div', { class: 'meter' },
    h('div', { class: 'meter-fill', style: { width: Math.min(d.used, FULL) + '%', background: fill } }),
    pace != null ? h('div', { class: 'meter-pace', title: `Even use would be ${Math.round(pace)}${NBSP}% by now`, style: { left: pace + '%' } }) : null);
}

export function renderPlans(s) {
  const now = Date.now();
  const shown = s.snapshots.filter((x) => s.scope === 'all' || x.team === s.scope);
  const rows = shown.map((x) => {
    const d = x.data || {};
    const [text, bad] = valueOf(d, now);
    return h('div', { class: 'row row-plan' },
      logo(provider(d.provider || 'other').logo, 20),
      h('div', { class: 'stack' }, h('span', { class: 'row-title' }, x.name), h('span', { class: 'row-sub' }, subText(d, now))),
      h('span', { class: 'row-value num' + (bad ? ' bad' : '') }, text),
      meter(d, now));
  });
  mount('plans', h('h2', {}, 'Plans and balances'), rows.length ? rows : h('p', { class: 'empty' }, 'No plan or balance readings yet.'));
}
