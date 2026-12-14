import { api, canAnswer } from './api.js';
import { h } from './dom.js';

const TITLE = {
  permission: (p) => `Allow ${p.tool || 'a tool'}?`,
  question: () => 'Question',
  waiting: () => 'Waiting for you',
  done: () => 'Finished',
  error: () => 'Error',
};
const WAITS = new Set(['permission', 'question']);

/** Prompts a session is held on come first, oldest first; then notices, newest first. */
function order(list) {
  const held = list.filter((p) => WAITS.has(p.kind)).sort((a, b) => a.at - b.at);
  const notices = list.filter((p) => !WAITS.has(p.kind)).sort((a, b) => b.at - a.at);
  return [...held, ...notices];
}

function send(buttons, call) {
  for (const b of buttons) b.disabled = true;
  call().catch((e) => {
    console.error(e);
    for (const b of buttons) b.disabled = false;
  });
}

function permissionActions(p) {
  const allow = h('button', { class: 'mini-act primary', type: 'button' }, 'Allow');
  const deny = h('button', { class: 'mini-act', type: 'button' }, 'Deny');
  allow.onclick = () => send([allow, deny], () => api.answer(p.id, 'allow'));
  deny.onclick = () => send([allow, deny], () => api.answer(p.id, 'deny'));
  return [allow, deny];
}

/** One question answers at a click; several, or a multi-select, wait for Send. */
function questionBody(p) {
  const questions = p.question?.questions || [];
  const picked = new Map();
  const buttons = [];
  const single = questions.length === 1 && !questions[0].multiSelect;
  const sendBtn = h('button', { class: 'mini-act primary', type: 'button', disabled: true }, 'Send');
  const answers = () => Object.fromEntries(questions.map((q) => [q.question, q.multiSelect ? [...(picked.get(q.question) || [])] : picked.get(q.question)]));
  const ready = () => questions.every((q) => (q.multiSelect ? picked.get(q.question)?.size : picked.get(q.question)));
  sendBtn.onclick = () => send([...buttons, sendBtn], () => api.answer(p.id, { answers: answers() }));

  const blocks = questions.map((q) => {
    const opts = (q.options || []).map((o) => {
      const b = h('button', { class: 'mini-opt', type: 'button', title: o.description || null }, o.label);
      buttons.push(b);
      b.onclick = () => {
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
      };
      return b;
    });
    return h('div', { class: 'mini-q' }, h('p', { class: 'mini-prompt-text' }, q.question), h('div', { class: 'mini-opts' }, opts));
  });
  return single ? blocks : [...blocks, h('div', { class: 'mini-actions' }, sendBtn)];
}

function body(p) {
  const answerable = canAnswer();
  if (p.kind === 'question' && answerable) return questionBody(p);
  const text = p.kind === 'permission' ? h('code', { class: 'mini-prompt-code' }, p.text) : h('p', { class: 'mini-prompt-text' }, p.text);
  const parts = p.text ? [text] : [];
  if (p.kind === 'permission' && answerable) parts.push(h('div', { class: 'mini-actions' }, permissionActions(p)));
  if (WAITS.has(p.kind) && !answerable) parts.push(h('p', { class: 'mini-prompt-note muted' }, 'Answer in the terminal.'));
  return parts;
}

/** Shows the first card, or nothing. Returns whether a card is up. */
export function renderPrompts(el, list) {
  const [p, ...rest] = order(list);
  if (!p) {
    el.replaceChildren();
    return false;
  }
  const close = h('button', { class: 'mini-prompt-close', type: 'button', 'aria-label': 'Dismiss', onclick: () => api.dismiss(p.id).catch(console.error) }, '×');
  const where = [p.project, p.machine].filter(Boolean).join(' · ');
  el.replaceChildren(
    h('div', { class: `mini-prompt kind-${p.kind}` },
      h('div', { class: 'mini-prompt-head' },
        h('strong', { class: 'mini-prompt-title' }, TITLE[p.kind]?.(p) || p.kind),
        h('span', { class: 'mini-prompt-where muted' }, where),
        rest.length ? h('span', { class: 'mini-prompt-more num' }, `+${rest.length}`) : null,
        close),
      body(p)));
  return true;
}
