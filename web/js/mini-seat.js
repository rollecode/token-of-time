import { dayLine } from './cards/day-line.js';
import { planChart } from './cards/plan-chart.js';
import { resetRows, resetsOf } from './cards/resets.js';
import { h } from './dom.js';
import { partOn } from './mini-parts.js';
import { state } from './state.js';
import { feedBody, planBig, promoLine, vendorBody } from './views/cards.js';

const note = (text) => h('p', { class: 'card-line muted' }, text);

function textBlock(...lines) {
  const list = lines.filter(Boolean);
  return list.length ? h('div', { class: 'card-text' }, list) : null;
}

function planBody(d, readings, now, name) {
  if (d.weekly_reset == null || d.used == null) return [note('This reading has no weekly figure.')];
  const resets = resetRows(resetsOf(d, readings, now).filter((r) => partOn(r.id)), now);
  if (d.weekly_reset <= now) return [note('A new week, no usage recorded yet.'), textBlock(resets)];
  const { p, chart } = planChart(d, readings, now, name);
  return [
    partOn('used') && planBig(d, readings, now, p),
    partOn('chart') && chart,
    textBlock(partOn('pace') && dayLine(p, readings, now), partOn('offer') && promoLine(d, now), resets),
  ];
}

/** Bill and key cards come as the big number, the chart and the text. */
const pickParts = ([big, chart, text]) => [partOn('used') && big, partOn('chart') && chart, text];

/** The picked source's part of the card, without what the settings hide. */
export function seatBody(source, readings, now) {
  if (source.kind === 'vendor') return pickParts(vendorBody(state.costs, source.vendor, source.color, now)).filter(Boolean);
  const snap = state.snapshots.find((x) => x.name === source.name);
  if (source.kind === 'feed') return pickParts(feedBody(snap, readings, now)).filter(Boolean);
  return planBody(snap?.data || {}, readings, now, source.name).filter(Boolean);
}
