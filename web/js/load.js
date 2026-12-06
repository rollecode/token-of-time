import { api } from './api.js';
import { loadHistories } from './cards/history.js';
import { FEED_SIZE, inWindow } from './live.js';
import { set, state } from './state.js';
import { DAY, HOUR, weekDays } from './time.js';
import { periodFrom, prevRange } from './views/period.js';

const RECENT_LIMIT = 500;
let loadSeq = 0;

export async function load() {
  const seq = ++loadSeq;
  const now = Date.now();
  const weekStart = weekDays()[0];
  const scope = state.scope;
  const params = { from: weekStart, to: now + 1, scope };

  // Stage 1: Critical path for immediate first paint (all fast/cached queries).
  const [totals, allTimeTotals, series, seriesProjects, machines, projects, models, platforms, highlights, recent, snapshots, looks, layout] = await Promise.all([
    api.totals(params),
    api.totals({ from: 0, to: params.to, scope }),
    api.series({ ...params, bucket: HOUR }),
    api.seriesProjects({ ...params, bucket: HOUR }),
    api.machines({ ...params, from: periodFrom(state.periods.machines) }),
    api.projects({ ...params, from: periodFrom(state.periods.projects) }),
    api.models({ ...params, from: periodFrom(state.periods.models) }),
    api.platforms({ ...params, from: periodFrom(state.periods.platforms) }),
    api.highlights({ scope }),
    api.recent({ limit: RECENT_LIMIT, scope }),
    api.snapshots(),
    api.looks(),
    api.layout(),
  ]);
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
    platforms,
    highlights,
    looks,
    layout: layout.order || [],
    snapshots,
    feed: recent.slice(0, FEED_SIZE),
    recent: recentWithArrival.filter((e) => inWindow(e, now)),
    snapRev: state.snapRev + 1,
  });

  // Stage 2: Secondary data (card sparkline histories, trend baselines, crons all-time)
  // loads right after first paint without holding up the skeleton.
  const pmRange = prevRange(state.periods.machines, now);
  const ppRange = prevRange(state.periods.projects, now);
  const [histories, prevTotals, prevMachines, prevProjects, allTimeProjects] = await Promise.all([
    loadHistories(snapshots),
    api.totals({ from: weekStart - 7 * DAY, to: weekStart, scope }),
    pmRange ? api.machines({ from: pmRange.from, to: pmRange.to, scope }) : Promise.resolve([]),
    ppRange ? api.projects({ from: ppRange.from, to: ppRange.to, scope }) : Promise.resolve([]),
    api.projects({ from: 0, to: params.to, scope }),
  ]);
  if (seq !== loadSeq) return;
  set({ histories, prevTotals, prevMachines, prevProjects, allTimeProjects });
}
