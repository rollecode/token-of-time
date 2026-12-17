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
import { onScreen, screenArea } from './mini-screen.js';
import { playFor } from './mini-sound.js';
import { shown } from './mini-prefs.js';
import { initTips } from './tooltip.js';
import { updateTrendEl } from './trend.js';
import { feedBody, planBig, planChart, vendorBody } from './views/cards.js';
import { heroLabel } from './views/who.js';

const RESYNC = 5 * 60_000;
const MINUTE = 60_000;
const HISTORY_BUCKET = 30 * 60_000;
const RECENT_LIMIT = 500;
const SAVED = 'tot-mini-seat';
/** Pointer travel that turns a press into a window drag instead of a click. */
const DRAG_PX = 4;
/** Presses on these keep their own meaning; anywhere else a press that moves drags the window. */
const OWN_CONTROLS = 'button, input, textarea, select, a, .pick-menu';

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
  return sourcesOf(state);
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
  if (source.kind === 'vendor') return vendorBody(state.costs, source.vendor, source.color, now);
  if (source.kind === 'feed') return feedBody(state.snapshots.find((x) => x.name === source.name), readings, now);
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
  const head = h('div', { class: 'card-head' }, sourceMenu({ sources: plans(), current: source, label: 'What this shows', onPick: pick }));
  seatEl.replaceChildren(head, ...(source ? seatBody(source, Date.now()) : [h('p', { class: 'card-line muted' }, 'Nothing to show yet.')]));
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

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  cog: 'M13.40 6.51L15.11 6.84L15.11 9.16L13.40 9.49L12.87 10.76L13.85 12.20L12.20 13.85L10.76 12.87L9.49 13.40L9.16 15.11L6.84 15.11L6.51 13.40L5.24 12.87L3.80 13.85L2.15 12.20L3.13 10.76L2.60 9.49L0.89 9.16L0.89 6.84L2.60 6.51L3.13 5.24L2.15 3.80L3.80 2.15L5.24 3.13L6.51 2.60L6.84 0.89L9.16 0.89L9.49 2.60L10.76 3.13L12.20 2.15L13.85 3.80L12.87 5.24ZM10.40 8a2.4 2.4 0 1 0 -4.80 0a2.4 2.4 0 1 0 4.80 0Z',
  close: 'M4 4l8 8M12 4l-8 8',
  external: 'M9 3h4v4M13 3L7 9M11 9.5V13H3V5h3.5',
};

/** A 16 px line icon, so both tools share one box and one centre. */
function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon-${name}`);
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/** The cog, the dashboard arrow and the cross, shown while the pointer is over the window; the cross closes open settings, else quits. */
function tools() {
  if (!win) return null;
  const cog = hasSettings() ? h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Settings', onclick: () => (settingsEl.hidden ? showSettings() : hideSettings()) }, icon('cog')) : null;
  const open = h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Open dashboard', title: 'Open dashboard', onclick: () => (location.href = dashboard) }, icon('external'));
  // Closing ends the app shell, or leaves it in the menu bar.
  const close = h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Close', onclick: () => (settingsEl.hidden ? win.close() : hideSettings()) }, icon('close'));
  return h('div', { class: 'mini-tools' }, cog, open, close);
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
  showPrompts();
}

/** Transparent room around the card for its outer glow, only while it glows. */
const GLOW_PAD = 60;
const RESIZE_MS = 220;
/** Room on each side; the top and left shrink when macOS keeps the window off the menu bar or the screen edge. */
let pad = { top: 0, left: 0, rest: 0 };
/** The card's last size, so a change can be eased from it. */
let cardSize = null;
/** The card's top-left corner on screen, in physical pixels; resizes keep it still. */
let anchor = null;
/** Where the window was last put, so a move by anything else reads as a drag. */
let placed = null;
let tween = 0;

const ease = (t) => 1 - (1 - t) ** 3;

/** Eases the window's size; its top-left corner stays put. */
function animateSize(dpi, from, to) {
  const id = ++tween;
  const start = performance.now();
  const step = (now) => {
    if (id !== tween) return;
    const k = ease(Math.min(1, (now - start) / RESIZE_MS));
    win.setSize(new dpi.LogicalSize(Math.round(from.w + (to.w - from.w) * k), Math.round(from.h + (to.h - from.h) * k))).catch(() => {});
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const outer = (card, p) => ({ w: card.w + p.left + p.rest, h: card.h + p.top + p.rest });

/** Moves the window so the card's corner sits on the anchor, and returns the room left where macOS pushed it. */
async function place(dpi, scale, room) {
  const want = { x: anchor.x - Math.round(room * scale), y: anchor.y - Math.round(room * scale) };
  await win.setPosition(new dpi.PhysicalPosition(want.x, want.y));
  const real = await win.outerPosition();
  placed = { x: real.x, y: real.y };
  // Wayland never lets a window move itself; the room on those sides then shrinks to nothing.
  const left = (got, asked) => Math.min(room, Math.max(0, room - (got - asked) / scale));
  return { top: left(real.y, want.y), left: left(real.x, want.x), rest: room };
}

/** Where the card was left, kept across restarts: a killed app never saves its window state. */
const SPOT = 'mini-spot';
const SPOT_CHECK = 2000;

/** Puts the card back where it was left, inside a screen in case the screens changed since. */
async function restore(dpi) {
  const saved = JSON.parse(localStorage.getItem(SPOT) || 'null');
  if (!saved) return;
  await win.setPosition(new dpi.PhysicalPosition(saved.x, saved.y));
  const area = await screenArea(globalThis.__TAURI__.window);
  if (!area) return;
  const size = { w: Math.round(innerWidth * area.scale), h: Math.round(innerHeight * area.scale) };
  const spot = onScreen(saved, size, area);
  if (spot.x !== saved.x || spot.y !== saved.y) await win.setPosition(new dpi.PhysicalPosition(spot.x, spot.y));
}

/** A move by anything but fit is a drag: the card's corner there becomes the anchor. */
async function remember(scale) {
  const pos = await win.outerPosition();
  if (anchor && placed && pos.x === placed.x && pos.y === placed.y) return;
  anchor = { x: pos.x + Math.round(pad.left * scale), y: pos.y + Math.round(pad.top * scale) };
  placed = { x: pos.x, y: pos.y };
  localStorage.setItem(SPOT, JSON.stringify(anchor));
}

/** The app shell's window follows the card's size, plus the glow's room, keeping the card still on screen. */
function fit() {
  const dpi = globalThis.__TAURI__?.dpi;
  if (!win || !dpi) return;
  requestAnimationFrame(async () => {
    const el = document.getElementById('mini');
    const card = { w: el.offsetWidth, h: el.offsetHeight };
    const room = el.dataset.glow ? GLOW_PAD : 0;
    try {
      const scale = await win.scaleFactor();
      if (!anchor) await restore(dpi);
      await remember(scale);
      const before = cardSize || card;
      cardSize = card;
      if (room !== pad.rest) {
        // Grow first so the move is never clipped, then settle the room macOS allowed.
        document.body.style.padding = `${room}px`;
        await win.setSize(new dpi.LogicalSize(before.w + 2 * room, before.h + 2 * room));
        pad = await place(dpi, scale, room);
        document.body.style.padding = `${pad.top}px ${pad.rest}px ${pad.rest}px ${pad.left}px`;
        // Linux has no window shadow to switch.
        await win.setShadow(room === 0).catch(() => {});
        await win.setSize(new dpi.LogicalSize(outer(before, pad).w, outer(before, pad).h));
      }
      const from = outer(before, pad);
      const to = outer(card, pad);
      if (from.w === to.w && from.h === to.h) {
        return;
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await win.setSize(new dpi.LogicalSize(to.w, to.h));
        return;
      }
      animateSize(dpi, from, to);
    } catch (e) {
      console.error(e);
    }
  });
}

const GLOW = { permission: 'wait', question: 'wait', waiting: 'wait', done: 'done', error: 'error' };

function showPrompts() {
  const up = renderPrompts(promptsEl, shown(settled(prompts)), showPrompts, fit);
  const card = document.getElementById('mini');
  const kind = up && promptsEl.querySelector('.mini-prompt')?.className.match(/kind-(\w+)/)?.[1];
  card.dataset.glow = (kind && GLOW[kind]) || '';
  heroEl.hidden = up;
  seatEl.hidden = up;
  fit();
}

// A card gone within this time (a scripted run ending) is never shown or heard.
const SETTLE = 3000;

/** When each card id first arrived; cards there at the first load count as settled. */
const arrived = new Map();
let loaded = false;

const settled = (list) => list.filter((p) => Date.now() - arrived.get(p.id) >= SETTLE);

function loadPrompts() {
  api.prompts().then((list) => {
    const first = !loaded;
    loaded = true;
    const fresh = list.filter((p) => !arrived.has(p.id));
    for (const p of fresh) arrived.set(p.id, first ? 0 : Date.now());
    for (const id of arrived.keys()) if (!list.some((p) => p.id === id)) arrived.delete(id);
    prompts = list;
    showPrompts();
    if (first || !fresh.length) return;
    setTimeout(() => {
      const still = shown(settled(prompts)).filter((p) => fresh.some((f) => f.id === p.id)).sort((a, b) => b.at - a.at)[0];
      showPrompts();
      if (still) playFor(still.kind);
    }, SETTLE);
  }).catch((e) => console.error(e));
}

async function load() {
  const now = Date.now();
  const [b, costs] = await Promise.all([
    api.boot({ from: weekDays()[0], to: now + 1, scope: 'all', bucket: HOUR, limit: RECENT_LIMIT }),
    api.costs().catch(() => state.costs),
  ]);
  set({
    costs,
    loaded: true,
    series: b.series,
    snapshots: b.snapshots,
    recent: b.recent.filter((e) => inWindow(e, now, RUNNING)),
    snapRev: state.snapRev + 1,
  });
  const source = current();
  readings = source?.name ? await api.history({ name: source.name, from: now - 8 * DAY, to: now + 1, bucket: HISTORY_BUCKET }) : [];
  renderSeat();
  fit();
}

function sync() {
  load().catch((e) => console.error(e));
  loadPrompts();
}

/** A press that moves drags the window when the app shell allows it. */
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
setInterval(fit, SPOT_CHECK);
// The menu bar's Settings item.
window.addEventListener('minitokens-settings', () => hasSettings() && showSettings());
