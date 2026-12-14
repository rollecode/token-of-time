import { sumSince } from './agg.js';
import { adoptAdmin, api, listen } from './api.js';
import { dayLine } from './cards/day-line.js';
import { menuOpen, sourceMenu } from './cards/menu.js';
import { sourcesOf } from './cards/sources.js';
import { h, mount } from './dom.js';
import { MARK, ignite } from './fire.js';
import { int } from './format.js';
import { RUNNING, accept, agentsRunning, inWindow, rate } from './live.js';
import { onGrow } from './roll.js';
import { set, state, subscribe } from './state.js';
import { tick } from './ticker.js';
import { DAY, HOUR, startOfDay, weekDays } from './time.js';
import { hasSettings, openSettings } from './mini-settings.js';
import { renderPrompts } from './mini-prompts.js';
import { initTips } from './tooltip.js';
import { updateTrendEl } from './trend.js';
import { planBig, planChart } from './views/cards.js';
import { heroLabel } from './views/who.js';

const RESYNC = 5 * 60_000;
const MINUTE = 60_000;
const HISTORY_BUCKET = 30 * 60_000;
const RECENT_LIMIT = 500;
const SAVED = 'tot-mini-seat';
/** Pointer travel that turns a press into a window drag instead of a click. */
const DRAG_PX = 4;
/** Presses on these stay inside the window instead of opening the dashboard. */
const OWN_CONTROLS = 'button, input, .pick-menu, .card-plot, .mini-prompt, .mini-settings';

const query = new URLSearchParams(location.search);
const dashboard = query.get('dashboard') || '/';

let readings = [];
let trendEl;
let agentsEl;
let seatEl;
let heroEl;
let promptsEl;
let mainEl;
let settingsEl;
let prompts = [];
const win = globalThis.__TAURI__?.window?.getCurrentWindow?.();

function plans() {
  return sourcesOf(state).filter((x) => x.kind === 'plan');
}

/** The picked plan, else the one the app shell names, else the first. */
function current() {
  const list = plans();
  const wanted = localStorage.getItem(SAVED) || `plan:${query.get('seat') || ''}`;
  return list.find((x) => x.id === wanted) || list[0] || null;
}

function pick(id) {
  localStorage.setItem(SAVED, id);
  readings = [];
  sync();
}

function seatBody(source, now) {
  const snap = state.snapshots.find((x) => x.name === source.name);
  const d = snap?.data || {};
  if (d.weekly_reset == null || d.used == null) return [h('p', { class: 'card-line muted' }, 'This reading has no weekly figure.')];
  if (d.weekly_reset <= now) return [h('p', { class: 'card-line muted' }, 'A new week, no usage recorded yet.')];
  const { p, chart } = planChart(d, readings, now);
  return [planBig(d, readings, now, p), chart, h('div', { class: 'card-text' }, dayLine(p, readings, now))];
}

function renderSeat() {
  // An open menu would close under the pointer if the card were rebuilt now.
  if (menuOpen()) return;
  const source = current();
  const head = h('div', { class: 'card-head' }, sourceMenu({ sources: plans(), current: source, label: 'Plan', onPick: pick }));
  seatEl.replaceChildren(head, ...(source ? seatBody(source, Date.now()) : [h('p', { class: 'card-line muted' }, 'No plan readings yet.')]));
}

function renderAgents() {
  const n = agentsRunning();
  if (agentsEl.dataset.n === String(n)) return;
  agentsEl.dataset.n = String(n);
  agentsEl.classList.toggle('idle', !n);
  const words = n ? [h('strong', {}, String(n)), ` ${n === 1 ? 'agent' : 'agents'} running`] : ['Nothing running'];
  agentsEl.replaceChildren(h('span', { class: 'agents-dot', 'aria-hidden': 'true' }), ...words);
  if (n) ignite(agentsEl.firstChild, MARK);
}

function sumBetween(from, to) {
  return state.series.reduce((sum, r) => (r.t >= from && r.t < to ? sum + r.tokens : sum), 0);
}

function renderNumbers() {
  const day = startOfDay();
  const today = sumSince(state.series, 'tok', day);
  tick('mini-today', { target: today, rate: rate('tok'), step: 1, context: `tok:all:${day}`, rev: state.snapRev, format: int });
  updateTrendEl(trendEl, today, sumBetween(day - DAY, Date.now() - DAY), 'Today vs yesterday by this hour');
  renderAgents();
}

function build() {
  const [head, more] = heroLabel('tok', 'all');
  trendEl = h('span', { class: 'trend num hero-trend', hidden: true });
  agentsEl = h('span', { class: 'hero-agents' });
  seatEl = h('section', { class: 'mini-seat' });
  promptsEl = h('section', { class: 'mini-prompts' });
  heroEl = h('div', { class: 'mini-hero' },
    h('span', { class: 'hero-label' }, h('span', {}, head, h('span', { class: 'hero-label-more' }, more)), trendEl),
    h('span', { class: 'hero-today num' }, tick('mini-today', { target: 0, format: int })),
    agentsEl);
  mainEl = h('div', { class: 'mini-main' }, heroEl, promptsEl, seatEl);
  settingsEl = h('div', { class: 'mini-settings', hidden: true });
  mount('mini', tools(), mainEl, settingsEl);
}

/** The cog and the quit cross, shown while the pointer is over the window. */
function tools() {
  if (!win) return null;
  const cog = hasSettings() ? h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Settings', onclick: showSettings }, '\u2699\uFE0E') : null;
  // Closing the only window ends the app shell.
  const close = h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Quit', onclick: () => win.close() }, '\u00D7');
  return h('div', { class: 'mini-tools' }, cog, close);
}

function showSettings() {
  mainEl.hidden = true;
  settingsEl.hidden = false;
  openSettings(settingsEl, hideSettings, fit);
  fit();
}

function hideSettings() {
  settingsEl.hidden = true;
  mainEl.hidden = false;
  fit();
}

/** The app shell's window follows the card's height, so a card with options is not cut off. */
function fit() {
  const LogicalSize = globalThis.__TAURI__?.dpi?.LogicalSize;
  if (!win || !LogicalSize) return;
  requestAnimationFrame(() => {
    const card = document.getElementById('mini');
    win.setSize(new LogicalSize(card.offsetWidth, card.offsetHeight)).catch((e) => console.error(e));
  });
}

function showPrompts() {
  heroEl.hidden = renderPrompts(promptsEl, prompts);
  fit();
}

function loadPrompts() {
  api.prompts().then((list) => {
    prompts = list;
    showPrompts();
  }).catch((e) => console.error(e));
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
  const source = current();
  readings = source ? await api.history({ name: source.name, from: now - 8 * DAY, to: now + 1, bucket: HISTORY_BUCKET }) : [];
  renderSeat();
  fit();
}

function sync() {
  load().catch((e) => console.error(e));
  loadPrompts();
}

/** A press that moves drags the window when the app shell allows it; a press that stays put opens the dashboard. */
function initPointer() {
  let start = null;
  addEventListener('pointerdown', (e) => {
    start = e.button === 0 && !e.target.closest(OWN_CONTROLS) ? [e.screenX, e.screenY] : null;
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

adoptAdmin();
initTips();
build();
initPointer();
onGrow((digit) => ignite(digit));
subscribe(renderNumbers);
listen(accept, sync, () => {}, sync, loadPrompts);
sync();
setInterval(renderNumbers, 1000);
setInterval(renderSeat, MINUTE);
setInterval(sync, RESYNC);
