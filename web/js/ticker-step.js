const CATCHUP_K = 1.2;
const RATE_K = 4.0;
const LEASH_SEC = 10;

/** Moves a live number's shown value dt seconds on; returns whether it still has to move. */
export function advance(e, dt) {
  if (!e.monotonic) {
    const gap = e.target - e.shown;
    if (Math.abs(gap) <= e.step * 0.25) {
      e.shown = e.target;
      return false;
    }
    e.shown += gap * Math.min(1, RATE_K * dt);
    return true;
  }

  const gap = e.target - e.shown;
  if (gap > 0) {
    const speed = e.rate + gap * CATCHUP_K;
    const next = e.shown + speed * dt;
    if (e.rate <= 0 && (next >= e.target || gap < e.step * 0.5)) {
      e.shown = e.target;
      return false;
    }
    e.shown = next;
    return true;
  }
  if (e.rate <= 0) {
    return false;
  }

  // Slow down smoothly if extrapolation ran ahead of the latest real event.
  const lead = e.shown - e.target;
  const leash = Math.max(e.rate * LEASH_SEC, e.step);
  const speed = e.rate * Math.exp(-lead / leash);
  if (speed < e.step * 0.01) {
    return false;
  }
  e.shown += speed * dt;
  return true;
}

/** After a reload, jump only when the real total is far above what is shown; a lower total is held. */
export function farBelow(e, target, rate, step) {
  if (!e.monotonic) {
    return false;
  }
  return target - e.shown > Math.max(rate * LEASH_SEC, step);
}
