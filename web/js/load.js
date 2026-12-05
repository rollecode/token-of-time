import { api } from './api.js';
import { loadHistories } from './cards/history.js';
import { FEED_SIZE, inWindow } from './live.js';
import { set, state } from './state.js';
import { HOUR, weekDays } from './time.js';
import { periodFrom } from './views/period.js';

const RECENT_LIMIT = 500;

export async function load() {
  const params = { from: weekDays()[0], to: Date.now() + 1, scope: state.scope };
  const [totals, allTimeTotals, series, seriesProjects, machines, projects, models, platforms, recent, snapshots, looks, layout] = await Promise.all([
    api.totals(params),
    api.totals({ from: 0, to: params.to, scope: state.scope }),
    api.series({ ...params, bucket: HOUR }),
    api.seriesProjects({ ...params, bucket: HOUR }),
    api.machines({ ...params, from: periodFrom(state.periods.machines) }),
    api.projects({ ...params, from: periodFrom(state.periods.projects) }),
    api.models({ ...params, from: periodFrom(state.periods.models) }),
    api.platforms({ ...params, from: periodFrom(state.periods.platforms) }),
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
  const now = Date.now();
  const recentWithArrival = recent.map((e) => {
    const arrived = arrivedByDedupe.get(e.dedupe);
    return arrived ? { ...e, arrived } : e;
  });
  set({
    totals,
    allTimeTotals,
    series,
    seriesProjects,
    machines,
    projects,
    models,
    platforms,
    looks,
    layout: layout.order || [],
    snapshots,
    histories,
    feed: recent.slice(0, FEED_SIZE),
    recent: recentWithArrival.filter((e) => inWindow(e, now)),
    snapRev: state.snapRev + 1,
  });
}
