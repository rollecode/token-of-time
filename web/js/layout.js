import { h } from './dom.js';

export const DEFAULT_ORDER = ['hero', 'week', 'feed', 'lanes', 'cards', 'pair'];

/** Returns a complete, deduplicated section order falling back to DEFAULT_ORDER. */
export function normalizeOrder(order) {
  const clean = [];
  for (const id of Array.isArray(order) ? order : []) {
    if (DEFAULT_ORDER.includes(id) && !clean.includes(id)) {
      clean.push(id);
    }
  }
  for (const id of DEFAULT_ORDER) {
    if (!clean.includes(id)) {
      clean.push(id);
    }
  }
  return clean;
}

/** Reorders `#usage-view` slots only when the target order differs from the live DOM. */
export function applyOrder(order) {
  const view = document.getElementById('usage-view');
  if (!view) return;
  const want = normalizeOrder(order);
  const slots = [...view.querySelectorAll(':scope > .slot[data-section]')];
  const current = slots.map((el) => el.dataset.section);
  if (current.length === want.length && current.every((id, i) => id === want[i])) {
    return;
  }
  const byId = new Map(slots.map((el) => [el.dataset.section, el]));
  for (const id of want) {
    const el = byId.get(id);
    if (el) view.appendChild(el);
  }
}

/** Pointer-based section drag-and-drop: zero DOM mutations mid-drag, single GPU-positioned drop line. */
export function initLayout(onSave) {
  const view = document.getElementById('usage-view');
  if (!view || view.dataset.layoutReady) return;
  view.dataset.layoutReady = '1';

  const line = h('div', { class: 'drop-line', hidden: true });
  view.appendChild(line);

  let drag = null;

  function dropIndex(clientY) {
    const y = clientY + window.scrollY;
    for (let i = 0; i < drag.rects.length; i++) {
      if (y < drag.rects[i].mid) return i;
    }
    return drag.rects.length;
  }

  function lineY(idx) {
    const { rects, viewTop } = drag;
    if (idx <= 0) return rects[0].top - viewTop - 10;
    if (idx >= rects.length) return rects[rects.length - 1].bottom - viewTop + 10;
    return (rects[idx - 1].bottom + rects[idx].top) / 2 - viewTop;
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const idx = dropIndex(e.clientY);
    drag.targetIdx = idx;
    const sameSpot = idx === drag.fromIdx || idx === drag.fromIdx + 1;
    if (sameSpot) {
      line.hidden = true;
      return;
    }
    line.style.transform = `translateY(${Math.round(lineY(idx))}px)`;
    line.hidden = false;
  }

  function finish(commit) {
    if (!drag) return;
    const { el, fromIdx, targetIdx, slots } = drag;
    el.classList.remove('dragging');
    document.body.classList.remove('reordering');
    line.hidden = true;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    drag = null;

    if (!commit || targetIdx === fromIdx || targetIdx === fromIdx + 1) return;
    const ref = slots[targetIdx] || null;
    view.insertBefore(el, ref);
    const next = [...view.querySelectorAll(':scope > .slot[data-section]')].map((s) => s.dataset.section);
    onSave(next);
  }

  function onUp(e) {
    if (drag && e.pointerId === drag.pointerId) finish(true);
  }

  function onCancel(e) {
    if (drag && e.pointerId === drag.pointerId) finish(false);
  }

  view.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.section-grip');
    if (!grip || e.button !== 0) return;
    const slot = grip.closest('.slot[data-section]');
    if (!slot || slot.parentElement !== view) return;
    e.preventDefault();

    const slots = [...view.querySelectorAll(':scope > .slot[data-section]')];
    const viewTop = view.getBoundingClientRect().top + window.scrollY;
    const rects = slots.map((s) => {
      const r = s.getBoundingClientRect();
      const top = r.top + window.scrollY;
      const bottom = r.bottom + window.scrollY;
      return { top, bottom, mid: (top + bottom) / 2 };
    });
    const fromIdx = slots.indexOf(slot);

    drag = { el: slot, pointerId: e.pointerId, slots, rects, viewTop, fromIdx, targetIdx: fromIdx };
    slot.classList.add('dragging');
    document.body.classList.add('reordering');
    try {
      grip.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if synthetic pointer event has no active capture.
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}
