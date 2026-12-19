import { api, canAnswer } from './api.js';
import { h } from './dom.js';
import { play } from './mini-sound.js';

const TITLE = {
  permission: (p) => `Allow ${p.tool || 'a tool'}?`,
  question: () => 'Question',
  waiting: () => 'Waiting for you',
  done: () => 'Finished',
  error: () => 'Error',
};
const WAITS = new Set(['permission', 'question']);

/** Which card is in view, by id, so a refresh keeps it. */
let shownId = null;

/** Prompts a session is held on come first, oldest first; then notices, newest first. */
function order(list) {
  const held = list.filter((p) => WAITS.has(p.kind)).sort((a, b) => a.at - b.at);
  const notices = list.filter((p) => !WAITS.has(p.kind)).sort((a, b) => b.at - a.at);
  return [...held, ...notices];
}

function send(buttons, call) {
  for (const b of buttons) b.disabled = true;
  call().then(() => play('approve'), (e) => {
    console.error(e);
    for (const b of buttons) b.disabled = false;
  });
}

function option(label, note, onclick) {
  return h('button', { class: 'mini-choice', type: 'button', onclick },
    h('span', { class: 'mini-choice-label' }, label),
    note ? h('span', { class: 'mini-choice-note' }, note) : null);
}

function permissionActions(p) {
  const allow = h('button', { class: 'mini-act primary', type: 'button' }, 'Allow');
  const deny = h('button', { class: 'mini-act', type: 'button' }, 'Deny');
  allow.onclick = () => send([allow, deny], () => api.answer(p.id, 'allow'));
  deny.onclick = () => send([allow, deny], () => api.answer(p.id, 'deny'));
  return h('div', { class: 'mini-actions split' }, deny, allow);
}

/** One question answers at a click; several, or a multi-select, wait for Send. */
function questionParts(p) {
  const questions = p.question?.questions || [];
  const picked = new Map();
  const buttons = [];
  const single = questions.length === 1 && !questions[0].multiSelect;
  const sendBtn = h('button', { class: 'mini-act primary wide', type: 'button', disabled: true }, 'Send');
  const answers = () => Object.fromEntries(questions.map((q) => [q.question, q.multiSelect ? [...(picked.get(q.question) || [])] : picked.get(q.question)]));
  const ready = () => questions.every((q) => (q.multiSelect ? picked.get(q.question)?.size : picked.get(q.question)));
  sendBtn.onclick = () => send([...buttons, sendBtn], () => api.answer(p.id, { answers: answers() }));

  const blocks = questions.map((q) => {
    const choices = (q.options || []).map((o) => {
      const b = option(o.label, o.description, () => {
        if (single) return send(buttons, () => api.answer(p.id, { answers: { [q.question]: o.label } }));
        if (q.multiSelect) {
          const set = picked.get(q.question) || new Set();
          set.has(o.label) ? set.delete(o.label) : set.add(o.label);
          picked.set(q.question, set);
          b.classList.toggle('on', set.has(o.label));
        } else {
          picked.set(q.question, o.label);
          for (const sib of b.parentNode.children) sib.classList.toggle('on', sib === b);
        }
        sendBtn.disabled = !ready();
      });
      buttons.push(b);
      return b;
    });
    return [h('div', { class: 'mini-box' }, h('p', { class: 'mini-message' }, q.question)), h('div', { class: 'mini-choices' }, choices)];
  });
  return single ? blocks.flat() : [...blocks.flat(), sendBtn];
}

function bodyOf(p) {
  if (p.kind === 'question' && canAnswer()) return questionParts(p);
  const message = p.kind === 'permission'
    ? h('code', { class: 'mini-command' }, p.text || p.tool)
    : h('p', { class: 'mini-message' }, p.text || 'No message.');
  const parts = [h('div', { class: 'mini-box' }, message)];
  if (p.kind === 'permission' && canAnswer()) parts.push(permissionActions(p));
  if (WAITS.has(p.kind) && !canAnswer()) parts.push(h('p', { class: 'mini-note' }, 'Answer in the terminal.'));
  return parts;
}

function pager(list, at, rerender) {
  const count = h('span', { class: 'num' }, `${at + 1}/${list.length}`);
  if (list.length < 2) return h('div', { class: 'mini-pager' }, count);
  const go = (step) => () => {
    shownId = list[(at + step + list.length) % list.length].id;
    rerender();
  };
  return h('div', { class: 'mini-pager' },
    h('button', { class: 'mini-page', type: 'button', 'aria-label': 'Previous', onclick: go(-1) }, '‹'),
    count,
    h('button', { class: 'mini-page', type: 'button', 'aria-label': 'Next', onclick: go(1) }, '›'));
}

/** Shows one card in place of the rest of the view, or nothing. Returns whether a card is up. */
export function dismissCurrent() {
  if (!shownId) return false;
  api.dismiss(shownId).catch(console.error);
  return true;
}

export function renderPrompts(el, list, rerender, rerenderSize = () => {}) {
  const cards = order(list);
  const found = cards.findIndex((c) => c.id === shownId);
  const at = found < 0 ? 0 : found;
  const p = cards[at];
  if (!p) {
    shownId = null;
    el.replaceChildren();
    return false;
  }
  shownId = p.id;
  const card = h('article', { class: `mini-prompt kind-${p.kind}` });
  // Open brings the session's terminal forward; only the app shell can.
  const invoke = globalThis.__TAURI__?.core?.invoke;
  const open = invoke
    ? h('button', { class: 'mini-small', type: 'button', onclick: () => invoke('open_session', { machine: p.machine, pane: p.pane || '', cwd: p.cwd || '' }).then(() => api.dismiss(p.id)).catch(console.error) }, 'Open')
    : null;
  card.onclick = (e) => {
    if (!e.target.closest('.mini-box') || e.target.closest('button')) return;
    card.classList.toggle('open');
    rerenderSize();
  };
  const dismiss = h('button', { class: 'mini-small', type: 'button', onclick: () => api.dismiss(p.id).catch(console.error) }, 'Dismiss');
  card.append(
    h('header', { class: 'mini-prompt-head' },
      h('span', { class: 'mini-kind' }, h('span', { class: 'mini-kind-dot', 'aria-hidden': 'true' }), TITLE[p.kind]?.(p) || p.kind),
      h('span', { class: 'mini-where' }, [p.project, p.machine].filter(Boolean).join(' · ')),
      p.asked ? h('span', { class: 'mini-asked' }, h('span', { class: 'mini-asked-label' }, 'You asked '), p.asked) : null),
      ...bodyOf(p),
      h('footer', { class: 'mini-prompt-foot' }, h('div', { class: 'mini-smalls' }, dismiss, open), pager(cards, at, rerender)));
  el.replaceChildren(card);
  return true;
}
