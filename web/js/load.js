import { api } from './api.js';
import { loadHistories } from './cards/history.js';
import { FEED_SIZE, WINDOW } from './live.js';
import { set, state } from './state.js';
import { HOUR, weekDays } from './time.js';
import { periodFrom } from './views/period.js';

const RECENT_LIMIT = 500;

export async function load() {
  const params = { from: weekDays()[0], to: Date.now() + 1, scope: state.scope };
  const [totals, series, machines, projects, recent, snapshots, looks] = await Promise.all([
    api.totals(params),
    api.series({ ...params, bucket: HOUR }),
    api.machines({ ...params, from: periodFrom(state.periods.machines) }),
    api.projects({ ...params, from: periodFrom(state.periods.projects) }),
    api.recent({ limit: RECENT_LIMIT, scope: state.scope }),
    api.snapshots(),
    api.looks(),
  ]);
  const histories = await loadHistories(snapshots);
  const cut = Date.now() - WINDOW;
  set({
    totals,
    series,
    machines,
    projects,
    looks,
    snapshots,
    histories,
    feed: recent.slice(0, FEED_SIZE),
    recent: recent.filter((e) => e.ts > cut),
    snapRev: state.snapRev + 1,
  });
}
