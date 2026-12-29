/** Which parts of the mini card are hidden, kept in this browser. */
const KEY = 'tot-mini-hidden';

export const PARTS = [
  ['today', 'Tokens today'],
  ['agents', 'Running agents'],
  ['used', 'Usage'],
  ['chart', 'Chart'],
  ['pace', 'Even pace by 06:00'],
  ['offer', 'Plan offers'],
  ['five', '5 h reset'],
  ['week', 'Weekly reset'],
];

export function hiddenParts() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export const partOn = (id) => !hiddenParts().includes(id);

export function saveHiddenParts(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}
