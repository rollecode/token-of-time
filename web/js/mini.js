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
import { playFor } from './mini-sound.js';
import { shown } from './mini-prefs.js';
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

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  cog: 'M13.40 6.51L15.11 6.84L15.11 9.16L13.40 9.49L12.87 10.76L13.85 12.20L12.20 13.85L10.76 12.87L9.49 13.40L9.16 15.11L6.84 15.11L6.51 13.40L5.24 12.87L3.80 13.85L2.15 12.20L3.13 10.76L2.60 9.49L0.89 9.16L0.89 6.84L2.60 6.51L3.13 5.24L2.15 3.80L3.80 2.15L5.24 3.13L6.51 2.60L6.84 0.89L9.16 0.89L9.49 2.60L10.76 3.13L12.20 2.15L13.85 3.80L12.87 5.24ZM10.40 8a2.4 2.4 0 1 0 -4.80 0a2.4 2.4 0 1 0 4.80 0Z',
  close: 'M4 4l8 8M12 4l-8 8',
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

/** The cog and the quit cross, shown while the pointer is over the window. */
function tools() {
  if (!win) return null;
  const cog = hasSettings() ? h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Settings', onclick: showSettings }, icon('cog')) : null;
  // Closing the only window ends the app shell.
  const close = h('button', { class: 'mini-tool', type: 'button', 'aria-label': 'Quit', onclick: () => win.close() }, icon('close'));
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
  showPrompts();
}

/** Transparent room around the card for its outer glow, only while it glows. */
const GLOW_PAD = 60;
const RESIZE_MS = 220;
let pad = 0;
/** The window's last logical size, so a change can be eased from it. */
let size = null;
/** The card's top-left corner on screen in physical pixels; resizes keep it still. */
let anchor = null;
let tween = 0;
let tweening = false;

const ease = (t) => 1 - (1 - t) ** 3;

/** Eases the window's size; its top-left corner stays put. */
function animateSize(dpi, from, to) {
  const id = ++tween;
  tweening = true;
  const start = performance.now();
  const step = (now) => {
    if (id !== tween) return;
    const t = Math.min(1, (now - start) / RESIZE_MS);
    const k = ease(t);
    win.setSize(new dpi.LogicalSize(Math.round(from.w + (to.w - from.w) * k), Math.round(from.h + (to.h - from.h) * k))).catch(() => {});
    if (t < 1) {
      requestAnimationFrame(step);
      return;
    }
    tweening = false;
  };
  requestAnimationFrame(step);
}

/** The app shell's window follows the card's size, plus the glow's room, keeping the card in place on screen. */
function fit() {
  const dpi = globalThis.__TAURI__?.dpi;
  if (!win || !dpi) return;
  requestAnimationFrame(async () => {
    const card = document.getElementById('mini');
    const next = card.dataset.glow ? GLOW_PAD : 0;
    try {
      const scale = await win.scaleFactor();
      // Only a resting window tells where it was dragged to.
      if (!tweening || !anchor) {
        const pos = await win.outerPosition();
        anchor = { x: pos.x + Math.round(pad * scale), y: pos.y + Math.round(pad * scale) };
      }
      const shift = next - pad;
      const to = { w: card.offsetWidth + 2 * next, h: card.offsetHeight + 2 * next };
      const from = size ? { w: size.w + 2 * shift, h: size.h + 2 * shift } : to;
      size = to;
      if (shift) {
        pad = next;
        document.body.style.padding = `${pad}px`;
        await win.setShadow(pad === 0);
        await win.setSize(new dpi.LogicalSize(from.w, from.h));
        await win.setPosition(new dpi.PhysicalPosition(anchor.x - Math.round(pad * scale), anchor.y - Math.round(pad * scale)));
      }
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
  const up = renderPrompts(promptsEl, shown(prompts), showPrompts, fit);
  const card = document.getElementById('mini');
  const kind = up && promptsEl.querySelector('.mini-prompt')?.className.match(/kind-(\w+)/)?.[1];
  card.dataset.glow = (kind && GLOW[kind]) || '';
  heroEl.hidden = up;
  seatEl.hidden = up;
  fit();
}

/** Ids already shown, so a refresh does not play a card's sound again; null until the first load. */
let heard = null;

function loadPrompts() {
  api.prompts().then((list) => {
    if (heard) {
      const fresh = shown(list).filter((p) => !heard.has(p.id)).sort((a, b) => b.at - a.at)[0];
      if (fresh) playFor(fresh.kind);
    }
    heard = new Set(list.map((p) => p.id));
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
