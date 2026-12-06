import { api } from './api.js';
import { loadHistories } from './cards/history.js';
import { FEED_SIZE, inWindow } from './live.js';
import { set, state } from './state.js';
import { DAY, HOUR, weekDays } from './time.js';
import { periodFrom, prevRange } from './views/period.js';

const RECENT_LIMIT = 500;

export async function load() {
  const now = Date.now();
  const weekStart = weekDays()[0];
  const params = { from: weekStart, to: now + 1, scope: state.scope };
  const pmRange = prevRange(state.periods.machines, now);
  const ppRange = prevRange(state.periods.projects, now);
  const [totals, prevTotals, allTimeTotals, series, seriesProjects, machines, prevMachines, projects, prevProjects, allTimeProjects, models, platforms, highlights, recent, snapshots, looks, layout] = await Promise.all([
    api.totals(params),
    api.totals({ from: weekStart - 7 * DAY, to: weekStart, scope: state.scope }),
    api.totals({ from: 0, to: params.to, scope: state.scope }),
    api.series({ ...params, bucket: HOUR }),
    api.seriesProjects({ ...params, bucket: HOUR }),
    api.machines({ ...params, from: periodFrom(state.periods.machines) }),
    pmRange ? api.machines({ from: pmRange.from, to: pmRange.to, scope: state.scope }) : Promise.resolve([]),
    api.projects({ ...params, from: periodFrom(state.periods.projects) }),
    ppRange ? api.projects({ from: ppRange.from, to: ppRange.to, scope: state.scope }) : Promise.resolve([]),
    api.projects({ from: 0, to: params.to, scope: state.scope }),
    api.models({ ...params, from: periodFrom(state.periods.models) }),
    api.platforms({ ...params, from: periodFrom(state.periods.platforms) }),
    api.highlights({ scope: state.scope }),
    api.recent({ limit: RECENT_LIMIT, scope: state.scope }),
    api.snapshots(),
    api.looks(),
    api.layout(),
  ]);
  const histories = await loadHistories(snapshots);
  const arrivedByDedupe = new Map();
  for (const e of state.recent) {
    if (e.arrived) {
      arrivedByDedupe.set(e.dedupe, e.arrived);
    }
  }
  const recentWithArrival = recent.map((e) => {
    const arrived = arrivedByDedupe.get(e.dedupe);
    return arrived ? { ...e, arrived } : e;
  });
  set({
    loaded: true,
    totals,
    prevTotals,
    allTimeTotals,
    series,
    seriesProjects,
    machines,
    prevMachines,
    projects,
    prevProjects,
    allTimeProjects,
    models,
    platforms,
    highlights,
    looks,
    layout: layout.order || [],
    snapshots,
    histories,
    feed: recent.slice(0, FEED_SIZE),
    recent: recentWithArrival.filter((e) => inWindow(e, now)),
    snapRev: state.snapRev + 1,
  });
}
