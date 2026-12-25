import { chosen, choose, sourcesOf } from '../cards/sources.js';
import { lineChart } from '../cards/chart.js';
import { dayLine } from '../cards/day-line.js';
import { menuOpen, sourceMenu } from '../cards/menu.js';
import { monthPace, paceGap, weekPace, weekStart } from '../cards/pace.js';
import { promoOf } from '../cards/promo.js';
import { feedSpend, vendorSpend } from '../cards/spend.js';
import { onPaceLine, paceLine, quietLine, todayLine } from '../cards/today-line.js';
import { MONTHLY } from '../cards/today.js';
import { countdownText, dayText, momentText, spanText } from '../cards/words.js';
import { monthLabel } from '../costs/months.js';
import { money } from '../costs/money.js';
import { h, mount } from '../dom.js';
import { NBSP, usd } from '../format.js';
import { provider } from '../providers.js';

const FULL = 100;
const MINUTE = 60_000;
const WEEK = 7 * 86_400_000;
const STALE = 6 * 60 * MINUTE;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let built = '';

const b = (text) => h('strong', {}, text);
const pct = (n) => `${Math.round(n)}${NBSP}%`;
const line = (...parts) => h('p', { class: 'card-line' }, ...parts);
const text = (...lines) => h('div', { class: 'card-text' }, lines);
const tipOf = (head, label, value, color) => ({ head, rows: [{ label, value, color }] });
const CENTS = 100;
const FEED_DAY = { kind: MONTHLY, format: usd, round: (n) => Math.round(n * CENTS), head: 'Spent' };

function aheadText(points) {
  const n = paceGap(points);
  if (n === 0) return [b('right on even pace')];
  return ['so you are ', b(`${Math.abs(n)} points ${n > 0 ? 'ahead' : 'behind'}`)];
}

/** A week or month starts at nothing, so its line starts at zero even before the first reading. */
function fromZero(start, points) {
  if (points.length && points[0][0] <= start) return points;
  return [[start, 0], ...points];
}

function ageLine(at, now) {
  if (now - at < STALE) return null;
  return h('p', { class: 'card-line faint' }, `Last reading ${spanText(now - at)} ago`);
}

/** A running week's line against even pace and where this pace ends, with hover text. */
export function planChart(d, readings, now) {
  const color = provider(d.provider || 'claude').color;
  const p = weekPace(d, now);
  const week = fromZero(p.start, readings.filter((r) => r.data?.weekly_reset === d.weekly_reset && r.data.used != null && weekStart(r.data) === p.start).map((r) => [r.at, r.data.used]));
  const ahead = p.projected != null && p.used < FULL ? [[now, p.used], [p.reset, p.projected]] : [];
  const chart = lineChart({
    x0: p.start, x1: p.reset, line: [...week, [now, p.used]], guide: [[p.start, 0], [p.reset, FULL]], ahead,
    limit: FULL, top: Math.max(FULL, Math.min(p.projected ?? 0, FULL * 2)), color,
    tip: ([t, v], projected) => tipOf(momentText(t), projected ? 'At this pace' : 'Used', pct(v), color),
  });
  return { p, chart };
}

/** "2x usage until Mon 4.1. at 02:00", while the plan's provider runs an offer nothing else reports. */
export function promoLine(d, now) {
  const promo = promoOf(d.provider || 'claude', now);
  return promo ? line(b('2x usage'), ` until ${momentText(promo.to)}, use counts half.`) : null;
}

/** "73 %" with how today compares to its share and "of this week used". */
export function planBig(d, readings, now, p) {
  return h('div', { class: 'card-big num' + (p.used >= FULL ? ' bad' : '') }, pct(p.used), h('span', { class: 'card-unit' }, paceLine(readings, d, now, p), 'of this week used'));
}

function planBody(snap, readings, now) {
  const d = snap.data || {};
  if (d.weekly_reset == null || d.used == null) return [h('p', { class: 'card-line muted' }, 'This reading has no weekly figure.')];
  const color = provider(d.provider || 'claude').color;
  if (d.weekly_reset <= now) {
    let start = d.weekly_reset;
    while (start + WEEK <= now) start += WEEK;
    const reset = start + WEEK;
    const chart = lineChart({
      x0: start, x1: reset, line: [[start, 0], [now, 0]], guide: [[start, 0], [reset, FULL]], ahead: [],
      limit: FULL, top: FULL, color,
      tip: ([t, v]) => tipOf(momentText(t), 'Used', pct(v), color),
    });
    const resetText = reducedMotion.matches ? spanText(reset - now) : countdownText(reset - now);
    return [
      h('div', { class: 'card-big num' }, pct(0), h('span', { class: 'card-unit' }, onPaceLine(), 'of this week used')),
      chart,
      text(
        line(`The week reset ${momentText(d.weekly_reset)}. No usage recorded yet.`),
        line('Resets in ', h('strong', { class: 'num', 'data-reset-at': String(reset) }, resetText), '.'),
      ),
    ];
  }
  const { p, chart } = planChart(d, readings, now);
  const lines = [line('Even pace would be ', b(pct(p.even)), ', ', ...aheadText(p.ahead), '.')];
  if (p.used < FULL) lines.push(dayLine(p, readings, now));
  if (p.used >= FULL) lines.push(line(b('Used up'), ' until the reset.'));
  else if (p.outAt && p.outAt < p.reset) lines.push(line('At this pace it runs out by ', b(momentText(p.outAt)), '.'));
  else if (p.projected != null) lines.push(line('At this pace the week ends at ', b(pct(p.projected)), '.'));
  const resetText = reducedMotion.matches ? spanText(p.reset - now) : countdownText(p.reset - now);
  lines.push(line('Resets in ', h('strong', { class: 'num', 'data-reset-at': String(p.reset) }, resetText), '.'));
  lines.push(promoLine(d, now));
  return [
    planBig(d, readings, now, p),
    chart, text(...lines, ageLine(snap.at, now)),
  ];
}

export function feedBody(snap, readings, now) {
  const d = snap.data || {};
  const f = feedSpend(readings, new Date(now));
  const spent = d.month ?? 0;
  const pace = monthPace(spent, new Date(now));
  const ahead = pace.projected != null ? [[now, spent], [f.end, pace.projected]] : [];
  const top = Math.max(spent, pace.projected ?? 0, f.last ?? 0, 1) * 1.1;
  const color = provider(d.provider || 'other').color;
  const tip = ([t, v], projected) => tipOf(momentText(t), projected ? 'On course for' : 'Spent', usd(v), color);
  const chart = lineChart({ x0: f.start, x1: f.end, line: [...fromZero(f.start, f.month), [now, spent]], ahead, limit: f.last, top, color, tip });
  const lines = [];
  if (pace.projected != null) lines.push(line('On course for ', b(usd(pace.projected)), ` by ${dayText(f.end - 1)}`, compareText(pace.projected, f.last, usd)));
  if (d.left != null) lines.push(line(b(usd(d.left)), ' left on the key.'));
  const unit = h('span', { class: 'card-unit' }, todayLine(readings, d, now, FEED_DAY), 'this month so far');
  return [h('div', { class: 'card-big num' }, usd(spent), unit), chart, text(...lines, ageLine(snap.at, now))];
}

function compareText(course, last, fmt) {
  if (last == null || last <= 0) return '';
  const diff = course - last;
  if (Math.abs(diff) < last * 0.02) return ', the same as last month.';
  return [', ', b(fmt(Math.abs(diff)) + (diff > 0 ? ' more' : ' less')), ' than last month.'];
}

export function vendorBody(costs, id, color, now) {
  const v = vendorSpend(costs, id, new Date(now));
  const points = v.months.map((m, i) => [i, m.pot.weight()]);
  const last = points.length - 1;
  const course = v.course.weight();
  const top = Math.max(...points.map(([, n]) => n), course, 1) * 1.1;
  const tip = ([i], projected) => tipOf(monthLabel(v.months[i].month), projected ? 'Likely' : 'Bills', projected ? v.course.text() : v.months[i].pot.text(), color);
  const chart = lineChart({ x0: 0, x1: last, line: points.slice(0, last), ahead: [points[last - 1], [last, course]], top, color, tip });
  const before = v.months[last - 1];
  const lines = text(
    line('Likely ', b(v.course.text()), ` by ${dayText(v.end - 1)}`, compareText(course, before.pot.weight(), (n) => money(n, Object.keys(v.course.sums)[0] || 'EUR'))),
    line(`${monthLabel(before.month)} came to `, b(before.pot.text()), '.'),
    h('p', { class: 'card-line faint' }, 'Estimated from the bills of the last three months.'),
  );
  // Bills carry a month and no day, so a bill card has no figure for today.
  const unit = h('span', { class: 'card-unit' }, quietLine('billed monthly'), 'this month so far');
  return [h('div', { class: 'card-big num' }, v.now.text(), unit), chart, lines];
}

function picker(index, source, sources) {
  const onPick = (id) => {
    choose(index, id);
    built = '';
    renderCards(last);
    document.querySelectorAll('#cards .pick')[index]?.focus();
  };
  return h('div', { class: 'card-head' }, sourceMenu({ sources, current: source, label: 'What this card shows', onPick }));
}

function body(source, s, now) {
  if (!source) return [h('p', { class: 'card-line muted' }, 'Nothing to show yet.')];
  if (source.kind === 'vendor') return vendorBody(s.costs, source.vendor, source.color, now);
  const snap = s.snapshots.find((x) => x.name === source.name);
  const readings = s.histories[source.name] || [];
  return source.kind === 'plan' ? planBody(snap, readings, now) : feedBody(snap, readings, now);
}

let last = null;

export function renderCards(s) {
  last = s;
  const now = Date.now();
  const key = `${s.snapRev}:${s.histRev}:${s.costsRev}:${Math.floor(now / MINUTE)}`;
  // An open menu would close under the pointer if the cards were rebuilt now.
  if (key === built || menuOpen()) return;
  built = key;
  const sources = sourcesOf(s);
  const cards = chosen(sources).map((source, i) => h('article', { class: 'card' }, picker(i, source, sources), body(source, s, now)));
  mount('cards', cards);
}

/** Updates plan reset countdowns in place every second without rebuilding card DOM. */
export function refreshCountdowns() {
  if (reducedMotion.matches) return;
  const now = Date.now();
  let expired = false;
  for (const el of document.querySelectorAll('#cards [data-reset-at]')) {
    const left = Number(el.dataset.resetAt) - now;
    if (left <= 0) {
      expired = true;
      continue;
    }
    el.textContent = countdownText(left);
  }
  if (expired && last) {
    built = '';
    renderCards(last);
  }
}
