import { h } from './dom.js';

const OFFSET = 12;
const PAD = 8;
const NATIVE = '.month-bar [title]';
const ANY = '[data-tip], ' + NATIVE;

const tips = new WeakMap();
let box = null;
let active = null;
let ready = false;

function ensureEl() {
  if (box) return box;
  box = h('div', { class: 'tip', role: 'tooltip', hidden: true });
  document.body.append(box);
  return box;
}

function renderTip(data) {
  const el = ensureEl();
  if (typeof data === 'string') {
    el.replaceChildren(h('div', { class: 'tip-head' }, data));
    return;
  }
  const nodes = [];
  if (data.head) nodes.push(h('div', { class: 'tip-head' }, data.head));
  for (const r of data.rows || []) {
    nodes.push(h('div', { class: 'tip-row' },
      r.color ? h('span', { class: 'tip-dot', style: { background: r.color, opacity: r.faded ? '0.45' : null } }) : null,
      h('span', { class: 'tip-label' }, r.label),
      h('span', { class: 'tip-val num' }, r.value)));
  }
  el.replaceChildren(...nodes);
}

function place(cx, cy) {
  const el = ensureEl();
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  let x = cx + OFFSET;
  let y = cy + OFFSET;
  if (x + w > window.innerWidth - PAD) x = cx - w - OFFSET;
  if (y + hgt > window.innerHeight - PAD) y = cy - hgt - OFFSET;
  x = Math.max(PAD, Math.min(x, window.innerWidth - w - PAD));
  y = Math.max(PAD, Math.min(y, window.innerHeight - hgt - PAD));
  el.style.left = x + 'px';
  el.style.top = y + 'px';
}

function hide() {
  active = null;
  if (box) box.hidden = true;
}

function findTarget(node) {
  if (!(node instanceof Element)) return null;
  const el = node.closest(ANY);
  if (!el) return null;
  if (!tips.has(el) && el.hasAttribute('title')) {
    tips.set(el, el.getAttribute('title'));
    el.dataset.tip = '1';
    el.removeAttribute('title');
  }
  return tips.has(el) ? el : null;
}

function onMove(e) {
  const target = findTarget(e.target);
  if (!target) {
    hide();
    return;
  }
  const data = tips.get(target);
  // A function gives content for the pointer's position, so it is asked on every move.
  if (typeof data === 'function') {
    const content = data(e);
    if (!content) {
      hide();
      return;
    }
    active = target;
    renderTip(content);
    ensureEl().hidden = false;
  } else if (target !== active) {
    active = target;
    renderTip(data);
    ensureEl().hidden = false;
  }
  place(e.clientX, e.clientY);
}

/** Installs shared pointer listeners once for all chart tooltips. */
export function initTips() {
  if (ready) return;
  ready = true;
  document.addEventListener('pointerover', onMove);
  document.addEventListener('pointermove', onMove);
  document.documentElement.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  window.addEventListener('scroll', hide, true);
}

/** Attaches tooltip content (string, { head, rows }, or a function of the pointer event) to an element. */
export function setTip(el, data) {
  initTips();
  tips.set(el, data);
  el.dataset.tip = '1';
  return el;
}
