import { api } from '../api.js';
import { h } from '../dom.js';
import { set, state } from '../state.js';
import { weekDays } from '../time.js';

/** The first rows a list shows before "Show all". */
export const SHOWN = 10;
const PERIODS = [['week', 'Last 7 days'], ['month', 'This month'], ['all', 'All time']];
const SPANS = { week: 'in the last 7 days', month: 'this month', all: 'yet' };

export function periodFrom(period) {
  if (period === 'all') return 0;
  if (period !== 'month') return weekDays()[0];
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

export function prevRange(period, now = Date.now()) {
  if (period === 'all') return null;
  const from = periodFrom(period);
  const span = Math.max(1, now - from);
  return { from: from - span, to: from };
}

export function periodSpan(list) {
  return SPANS[state.periods[list]];
}

const PREV_KEY = { machines: 'prevMachines', projects: 'prevProjects' };

async function pick(list, period) {
  set({ periods: { ...state.periods, [list]: period } });
  const now = Date.now();
  const prev = PREV_KEY[list] ? prevRange(period, now) : null;
  const [rows, prevRows] = await Promise.all([
    api[list]({ from: periodFrom(period), to: now + 1, scope: state.scope }),
    prev ? api[list]({ from: prev.from, to: prev.to, scope: state.scope }) : Promise.resolve([]),
  ]);
  if (state.periods[list] === period) {
    const patch = { [list]: rows };
    if (PREV_KEY[list]) patch[PREV_KEY[list]] = prevRows;
    set(patch);
  }
}

/** The list's heading with its Last 7 days, This month and All time switch. */
export function listHead(list, title) {
  const current = state.periods[list];
  return h('div', { class: 'list-head' },
    h('h2', {}, title),
    h('div', { class: 'periods', role: 'group', 'aria-label': `${title} period` },
      PERIODS.map(([key, text]) => h('button', {
        class: 'period',
        'aria-pressed': String(key === current),
        onclick: () => pick(list, key).catch((e) => console.error(e)),
      }, text))));
}

/** The first rows, or all of them once opened, and the button that opens or closes the rest. */
export function firstRows(list, rows, noun) {
  const open = state.expanded[list];
  if (rows.length <= SHOWN) return rows;
  const toggle = () => set({ expanded: { ...state.expanded, [list]: !open } });
  const label = open ? 'Show fewer' : `Show all (${rows.length} ${noun})`;
  return [...(open ? rows : rows.slice(0, SHOWN)), h('button', { class: 'show-all', onclick: toggle }, label)];
}
