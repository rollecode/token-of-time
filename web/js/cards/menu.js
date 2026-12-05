import { h, logo } from '../dom.js';

const NS = 'http://www.w3.org/2000/svg';

/** Two small stacked squares: one option on top of another. */
function swapIcon() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'pick-icon');
  svg.setAttribute('viewBox', '0 0 8 12');
  svg.setAttribute('aria-hidden', 'true');
  for (const y of [1, 7]) {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x: 2, y, width: 4, height: 4 })) r.setAttribute(k, v);
    svg.append(r);
  }
  return svg;
}

/** A source picker drawn in the page's own style instead of the system dropdown. */
export function sourceMenu({ sources, current, label, onPick }) {
  const items = sources.map((x) => h('li', { role: 'option', tabindex: '-1', 'data-id': x.id, 'aria-selected': String(x.id === current?.id), class: 'pick-item' },
    logo(x.logo, 16), h('span', {}, x.label)));
  const list = h('ul', { class: 'pick-menu', role: 'listbox', 'aria-label': label, hidden: true }, items);
  const button = h('button', { class: 'pick', type: 'button', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
    current ? logo(current.logo, 18) : null, h('span', { class: 'pick-label' }, current?.label ?? 'Choose'), swapIcon());
  const wrap = h('div', { class: 'pick-wrap' }, button, list);

  const outside = (e) => { if (!wrap.contains(e.target)) close(); };
  function close(refocus) {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside);
    if (refocus) button.focus();
  }
  function open() {
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    (items.find((i) => i.getAttribute('aria-selected') === 'true') || items[0])?.focus();
    document.addEventListener('pointerdown', outside);
  }
  const pick = (item) => {
    close(true);
    if (item.dataset.id !== current?.id) onPick(item.dataset.id);
  };

  button.addEventListener('click', () => (list.hidden ? open() : close()));
  list.addEventListener('click', (e) => {
    const item = e.target.closest('.pick-item');
    if (item) pick(item);
  });
  list.addEventListener('keydown', (e) => {
    const at = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
    if (e.key === 'Tab') { close(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (at >= 0) pick(items[at]); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    items[(at + step + items.length) % items.length].focus();
  });
  return wrap;
}

export function menuOpen() {
  return document.querySelector('.pick-menu:not([hidden])') != null;
}
