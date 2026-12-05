import { api } from '../api.js';

const DAY = 86_400_000;
const SPAN = 35 * DAY;
const BUCKET = 30 * 60_000;

/** Readings of every plan and spend feed over the last five weeks, by name. */
export async function loadHistories(snapshots) {
  const now = Date.now();
  const names = snapshots.filter((x) => x.kind === 'plan' || x.kind === 'spend').map((x) => x.name);
  const lists = await Promise.all(names.map((name) => api.history({ name, from: now - SPAN, to: now + 1, bucket: BUCKET })));
  return Object.fromEntries(names.map((name, i) => [name, lists[i]]));
}
