import { api } from '../api.js';
import { h } from '../dom.js';
import { set, state } from '../state.js';
import { weekDays } from '../time.js';

/** The first rows a list shows before "Show all". */
export const SHOWN = 10;
const PERIODS = [['week', 'This week'], ['month', 'This month'], ['all', 'All time']];
const SPANS = { week: 'this week', month: 'this month', all: 'yet' };

export function periodFrom(period) {
  if (period === 'all') return 0;
  if (period !== 'month') return weekDays()[0];
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

export function periodSpan(list) {
  return SPANS[state.periods[list]];
}

async function pick(list, period) {
  set({ periods: { ...state.periods, [list]: period } });
  const rows = await api[list]({ from: periodFrom(period), to: Date.now() + 1, scope: state.scope });
  if (state.periods[list] === period) set({ [list]: rows });
}

/** The list's heading with its This week, This month and All time switch. */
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
