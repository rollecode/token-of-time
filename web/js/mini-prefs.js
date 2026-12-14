/** Which card kinds, machines and phrases the mini page hides, kept in this browser. */
const KEY = 'tot-mini-muted';

export const KINDS = [
  ['permission', 'Permission prompts'],
  ['question', 'Questions'],
  ['waiting', 'Waiting for you'],
  ['done', 'Finished'],
  ['error', 'Errors'],
];

// Status replies from scheduled agents that say nothing happened.
const PHRASES = ['Nothing urgent', 'Nothing has changed'];

export function muted() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY)) || {};
    return { kinds: m.kinds || [], machines: m.machines || [], phrases: m.phrases || PHRASES };
  } catch {
    return { kinds: [], machines: [], phrases: PHRASES };
  }
}

/** Whether a card's text holds an ignored phrase, letter case and all. */
export function ignored(p, phrases) {
  return phrases.some((phrase) => (p.text || '').includes(phrase));
}

export function saveMuted(m) {
  localStorage.setItem(KEY, JSON.stringify(m));
}

export function shown(list) {
  const m = muted();
  return list.filter((p) => !m.kinds.includes(p.kind) && !m.machines.includes(p.machine) && !ignored(p, m.phrases));
}
