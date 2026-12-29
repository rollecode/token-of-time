import { api } from './api.js';
import { loadHistories } from './cards/history.js';
import { FEED_SIZE, RUNNING, inWindow } from './live.js';
import { localOrder } from './order.js';
import { set, state } from './state.js';
import { DAY, HOUR, weekDays } from './time.js';
import { periodFrom, prevRange } from './views/period.js';

const RECENT_LIMIT = 500;
let loadSeq = 0;

/** Plan readings and their histories again, after the server heard new ones. */
export async function loadReadings() {
  const seq = loadSeq;
  const snapshots = await api.snapshots();
  const histories = await loadHistories(snapshots);
  if (seq !== loadSeq) return;
  set({ snapshots, snapRev: state.snapRev + 1, histories, histRev: state.histRev + 1 });
}

export async function load() {
  const seq = ++loadSeq;
  const now = Date.now();
  const weekStart = weekDays()[0];
  const scope = state.scope;
  const params = { from: weekStart, to: now + 1, scope };
  const allWeek = state.periods.machines === 'week'
    && state.periods.projects === 'week'
    && state.periods.models === 'week'
    && state.periods.sessions === 'week';

  let totals;
  let allTimeTotals;
  let series;
  let seriesProjects;
  let machines;
  let projects;
  let models;
  let sessions;
  let highlights;
  let recent;
  let snapshots;
  let looks;
  let layout;
  let resets = state.resets;

  if (allWeek) {
    // Stage 1 fast path: single HTTP round trip and single DB lock.
    const b = await api.boot({ ...params, bucket: HOUR, limit: RECENT_LIMIT });
    totals = b.totals;
    allTimeTotals = b.all_time_totals;
    series = b.series;
    seriesProjects = b.series_projects;
    machines = b.machines;
    projects = b.projects;
    models = b.models;
    sessions = b.sessions;
    highlights = b.highlights;
    recent = b.recent;
    snapshots = b.snapshots;
    looks = b.looks;
    layout = localOrder(b.layout || []);
    resets = b.resets || [];
  } else {
    const res = await Promise.all([
      api.totals(params),
      api.totals({ from: 0, to: params.to, scope }),
      api.series({ ...params, bucket: HOUR }),
      api.seriesProjects({ ...params, bucket: HOUR }),
      api.machines({ ...params, from: periodFrom(state.periods.machines) }),
      api.projects({ ...params, from: periodFrom(state.periods.projects) }),
      api.models({ ...params, from: periodFrom(state.periods.models) }),
      api.sessions({ ...params, from: periodFrom(state.periods.sessions) }),
      api.highlights({ scope }),
      api.recent({ limit: RECENT_LIMIT, scope }),
      api.snapshots(),
      api.looks(),
      api.layout(),
    ]);
    [totals, allTimeTotals, series, seriesProjects, machines, projects, models, sessions, highlights, recent, snapshots, looks] = res;
    layout = localOrder(res[12].order || []);
  }
  if (seq !== loadSeq) return;

  const arrivedByDedupe = new Map();
  for (const e of state.recent) {
    if (e.arrived) arrivedByDedupe.set(e.dedupe, e.arrived);
  }
  const recentWithArrival = recent.map((e) => {
    const arrived = arrivedByDedupe.get(e.dedupe);
    return arrived ? { ...e, arrived } : e;
  });

  set({
    loaded: true,
    totals,
    allTimeTotals,
    series,
    seriesProjects,
    machines,
    projects,
    models,
    sessions,
    highlights,
    looks,
    layout,
    resets,
    snapshots,
    feed: recent.slice(0, FEED_SIZE),
    recent: recentWithArrival.filter((e) => inWindow(e, now, RUNNING)),
    snapRev: state.snapRev + 1,
  });

  // Stage 2: Secondary data (card sparkline histories, trend baselines, crons all-time)
  // loads right after first paint without holding up the skeleton.
  const pmRange = prevRange(state.periods.machines, now);
  const ppRange = prevRange(state.periods.projects, now);
  const showHistories = async () => {
    const histories = await loadHistories(snapshots);
    if (seq === loadSeq) {
      set({ histories, histRev: state.histRev + 1 });
    }
  };
  // Asked for first, since the server answers in order: plan lines are wrong without their history.
  const shown = showHistories();
  const [prevTotals, prevMachines, prevProjects, allTimeProjects] = await Promise.all([
    api.totals({ from: weekStart - 7 * DAY, to: weekStart, scope }),
    pmRange ? api.machines({ from: pmRange.from, to: pmRange.to, scope }) : Promise.resolve([]),
    ppRange ? api.projects({ from: ppRange.from, to: ppRange.to, scope }) : Promise.resolve([]),
    api.projects({ from: 0, to: params.to, scope }),
    shown,
  ]);
  if (seq !== loadSeq) return;
  set({ prevTotals, prevMachines, prevProjects, allTimeProjects });
}
