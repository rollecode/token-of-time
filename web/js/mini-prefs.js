/** Which card kinds and machines the mini page shows, kept in this browser. */
const KEY = 'tot-mini-muted';

export const KINDS = [
  ['permission', 'Permission prompts'],
  ['question', 'Questions'],
  ['waiting', 'Waiting for you'],
  ['done', 'Finished'],
  ['error', 'Errors'],
];

export function muted() {
  try {
    const m = JSON.parse(localStorage.getItem(KEY)) || {};
    return { kinds: m.kinds || [], machines: m.machines || [] };
  } catch {
    return { kinds: [], machines: [] };
  }
}

export function saveMuted(m) {
  localStorage.setItem(KEY, JSON.stringify(m));
}

export function shown(list) {
  const m = muted();
  return list.filter((p) => !m.kinds.includes(p.kind) && !m.machines.includes(p.machine));
}
