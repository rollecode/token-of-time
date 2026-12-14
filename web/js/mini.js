import { sumSince } from './agg.js';
import { api, listen } from './api.js';
import { lineChart } from './cards/chart.js';
import { weekPace } from './cards/pace.js';
import { h, mount } from './dom.js';
import { MARK, ignite } from './fire.js';
import { NBSP, int } from './format.js';
import { RUNNING, accept, agentsRunning, inWindow, rate } from './live.js';
import { provider } from './providers.js';
import { onGrow } from './roll.js';
import { set, state, subscribe } from './state.js';
import { tick } from './ticker.js';
import { DAY, HOUR, startOfDay, weekDays } from './time.js';

const FULL = 100;
const RESYNC = 5 * 60_000;
const HISTORY_BUCKET = 30 * 60_000;
const RECENT_LIMIT = 500;
/** Pointer travel that turns a press into a window drag instead of a click. */
const DRAG_PX = 4;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const query = new URLSearchParams(location.search);
const seatName = query.get('seat') || '';
const dashboard = query.get('dashboard') || '/';

let readings = [];
let todayEl;
let rateEl;
let agentsEl;
let seatEl;

/** The chosen plan reading, or the fullest Claude plan when none is chosen. */
function seat() {
  const plans = state.snapshots.filter((s) => s.kind === 'plan' && s.data?.weekly_reset != null);
  const named = plans.find((s) => s.name === seatName);
  if (named) return named;
  return plans.filter((s) => s.data.provider === 'claude').sort((a, b) => (b.data.used ?? 0) - (a.data.used ?? 0))[0] || plans[0];
}

/** "Today at 06:00", "Tomorrow at 06:00" or "Wednesday at 06:00". */
function whenText(t, now) {
  const d = new Date(t);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const days = Math.round((startOfDay(t) - startOfDay(now)) / DAY);
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : DAYS[d.getDay()];
  return `${day} at ${time}`;
}

const lower = (s) => (s.startsWith('To') ? s[0].toLowerCase() + s.slice(1) : s);
const pct = (v) => `${Math.round(v)}${NBSP}%`;

function forecast(p, now) {
  if (p.used >= FULL) return `Used up until ${lower(whenText(p.reset, now))}.`;
  if (p.outAt && p.outAt < p.reset) return `At this pace it runs out ${lower(whenText(p.outAt, now))}.`;
  if (p.projected == null) return `${whenText(p.reset, now)} the week resets, ${pct(p.used)} used so far.`;
  return `${whenText(p.reset, now)} we are at ${pct(p.projected)}.`;
}

function renderSeat() {
  const snap = seat();
  if (!snap) {
    seatEl.replaceChildren(h('p', { class: 'mini-line' }, 'No plan readings yet.'));
    return;
  }
  const now = Date.now();
  const p = weekPace(snap.data, now);
  const color = provider(snap.data.provider || 'claude').color;
  const week = readings.filter((r) => r.data?.weekly_reset === snap.data.weekly_reset && r.data?.used != null).map((r) => [r.at, r.data.used]);
  const line = week.length && week[0][0] <= p.start ? week : [[p.start, 0], ...week];
  const ahead = p.projected != null && p.used < FULL ? [[now, p.used], [p.reset, p.projected]] : [];
  const chart = lineChart({
    x0: p.start, x1: p.reset, line: [...line, [now, p.used]], guide: [[p.start, 0], [p.reset, FULL]], ahead,
    limit: FULL, top: Math.max(FULL, Math.min(p.projected ?? 0, FULL * 2)), color,
  });
  seatEl.title = `${snap.name}: ${pct(p.used)} of this week used`;
  seatEl.replaceChildren(chart, h('p', { class: 'mini-line' }, forecast(p, now)));
}

function renderAgents() {
  const n = agentsRunning();
  if (agentsEl.dataset.n === String(n)) return;
  agentsEl.dataset.n = String(n);
  agentsEl.classList.toggle('idle', !n);
  const words = n ? [h('strong', {}, String(n)), ` ${n === 1 ? 'agent' : 'agents'}`] : ['Nothing running'];
  agentsEl.replaceChildren(h('span', { class: 'agents-dot', 'aria-hidden': 'true' }), ...words);
  if (n) ignite(agentsEl.firstChild, MARK);
}

function renderNumbers() {
  const today = sumSince(state.series, 'tok', startOfDay());
  const perSec = rate('tok');
  tick('mini-today', { target: today, rate: perSec, step: 1, context: `day:${startOfDay()}`, rev: state.snapRev, format: int });
  tick('mini-rate', { target: perSec, monotonic: false, step: 1, format: int });
  renderAgents();
}

function build() {
  todayEl = h('span', { class: 'mini-today num' }, tick('mini-today', { target: 0, format: int }));
  rateEl = h('span', { class: 'mini-rate num' }, tick('mini-rate', { target: 0, monotonic: false, format: int }), '/s');
  agentsEl = h('span', { class: 'mini-agents' });
  seatEl = h('section', { class: 'mini-seat' });
  mount('mini',
    h('div', { class: 'mini-head' }, h('span', { class: 'mini-label' }, 'Tokens today'), h('span', { class: 'mini-side' }, rateEl, agentsEl)),
    todayEl,
    seatEl);
}

async function load() {
  const now = Date.now();
  const b = await api.boot({ from: weekDays()[0], to: now + 1, scope: 'all', bucket: HOUR, limit: RECENT_LIMIT });
  set({
    loaded: true,
    series: b.series,
    snapshots: b.snapshots,
    recent: b.recent.filter((e) => inWindow(e, now, RUNNING)),
    snapRev: state.snapRev + 1,
  });
  const snap = seat();
  readings = snap ? await api.history({ name: snap.name, from: now - 8 * DAY, to: now + 1, bucket: HISTORY_BUCKET }) : [];
  renderSeat();
}

function sync() {
  load().catch((e) => console.error(e));
}

/** A press that moves drags the window when the app shell allows it; a press that stays put opens the dashboard. */
function initPointer() {
  const win = globalThis.__TAURI__?.window?.getCurrentWindow?.();
  let start = null;
  addEventListener('pointerdown', (e) => {
    if (e.button === 0) start = [e.screenX, e.screenY];
  });
  addEventListener('pointermove', (e) => {
    if (!start || !win) return;
    if (Math.hypot(e.screenX - start[0], e.screenY - start[1]) < DRAG_PX) return;
    start = null;
    win.startDragging().catch((err) => console.error(err));
  });
  addEventListener('pointerup', () => {
    if (start) location.href = dashboard;
    start = null;
  });
}

build();
initPointer();
onGrow((digit) => ignite(digit));
subscribe(renderNumbers);
listen(accept, sync, () => {}, sync);
sync();
setInterval(renderNumbers, 1000);
setInterval(renderSeat, 60_000);
setInterval(sync, RESYNC);
