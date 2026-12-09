const SAVED = 'tot-order';

/** This browser's section order, else the server's older shared one, so a first visit keeps the old layout. */
export function localOrder(shared) {
  const own = JSON.parse(localStorage.getItem(SAVED) || 'null');
  return Array.isArray(own) ? own : shared;
}

export function keepOrder(order) {
  localStorage.setItem(SAVED, JSON.stringify(order));
}
