const isDigit = (c) => c >= '0' && c <= '9';

/** Same-shape texts hold equally many digits, so their digit strings compare like the numbers. */
const digitsOf = (text) => text.replace(/\D/g, '');

/** Whether b can roll from a in place: digits stand where digits stood, everything else is unchanged. */
export function sameShape(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (isDigit(a[i]) && isDigit(b[i])) continue;
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Places of the characters that catch fire going from a to b: the changed ones, when the number grew. */
export function burning(a, b) {
  if (!sameShape(a, b) || digitsOf(b) <= digitsOf(a)) {
    return [];
  }
  return [...b].flatMap((c, i) => (c === a[i] ? [] : [i]));
}

export { digitsOf, isDigit };
