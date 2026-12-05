/** The logo: a tilted glass hourglass whose sand runs out slowly, flips over when empty and spins once on hover. */
const FLOW_MS = 120_000;
const HOVER_FLOW_MS = 4_000;
const FLIP_MS = 700;
const SPIN_MS = 900;
const MAX_STEP_MS = 100;
const TILT = 20;
const NECK = 18;
const FULL = 5.5;
const EMPTY = 18;
const PILE_LOW = 36;
const PILE_HIGH = 25;
const MOUND = 2.5;
const FAR = 60;
/** Grains falling through the stream, and grains rolling off the heap where it lands. */
const FALLING = 7;
const ROLLING = 4;
const FALL_MS = 520;
const ROLL_MS = 900;
const GRAIN_R = 0.26;
// Sand is drawn in a frame turned back by the tilt, so its surface stays level and the stream falls straight down.
const LEVEL = `rotate(${-TILT} 12 ${NECK})`;
const GLASS = 'M5 2.5H19C19.4 9.5 13.3 14.2 12.9 18C13.3 21.8 19.4 26.5 19 33.5H5C4.6 26.5 10.7 21.8 11.1 18C10.7 14.2 4.6 9.5 5 2.5Z';

/** One blown glass vessel, frosted at the edges, with a thin bright rim and two highlights. */
const MARKUP = `<svg class="hourglass" viewBox="0 0 24 36" aria-hidden="true">
<defs>
<linearGradient id="hg-frost" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.04"/><stop offset="1" stop-color="#fff" stop-opacity="0.16"/></linearGradient>
<linearGradient id="hg-thread" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0.1"/></linearGradient>
<clipPath id="hg-inside"><path d="${GLASS}"/></clipPath>
<clipPath id="hg-upper"><rect x="-20" y="-20" width="64" height="${NECK + 20}"/></clipPath>
<clipPath id="hg-lower"><rect x="-20" y="${NECK}" width="64" height="40"/></clipPath>
</defs>
<path class="hg-body" d="${GLASS}"/>
<g clip-path="url(#hg-inside)" class="hg-sand">
<g clip-path="url(#hg-upper)"><path class="hg-top" transform="${LEVEL}"/></g>
<g clip-path="url(#hg-lower)"><path class="hg-bottom" transform="${LEVEL}"/></g>
</g>
<g class="hg-stream" transform="${LEVEL}"><path class="hg-flow"/>${'<circle class="hg-grain"/>'.repeat(FALLING + ROLLING)}</g>
<path class="hg-glass" d="${GLASS}"/>
<path class="hg-shine" d="M7.2 5C7.4 8.4 9 11 10.4 12.8"/>
<path class="hg-shine hg-shine-low" d="M7.4 31C7.6 28.4 8.6 26.4 9.8 24.8"/>
</svg>`;

let svg = null;
let sand = 0;
let busy = false;
let hovering = false;
let last = 0;

function turn(deg, ms) {
  svg.style.transition = ms ? `transform ${ms}ms cubic-bezier(0.65, 0, 0.35, 1)` : 'none';
  svg.style.transform = `rotate(${TILT + deg}deg)`;
}

const pileAt = () => PILE_LOW - sand * (PILE_LOW - PILE_HIGH);
/** Spread of each grain to either side of the stream, fixed so the grains do not jitter between frames. */
const spread = (i) => ((i * 0.618) % 1) * 2 - 1;

function draw() {
  const level = FULL + sand * (EMPTY - FULL);
  const pile = pileAt();
  const top = pile - MOUND;
  const [upper, lower, stream, flow] = ['.hg-top', '.hg-bottom', '.hg-stream', '.hg-flow'].map((s) => svg.querySelector(s));
  upper.setAttribute('d', `M-${FAR} ${level}H6Q12 ${Math.min(level + 3, NECK)} 18 ${level}H${FAR}V${FAR}H-${FAR}Z`);
  lower.setAttribute('d', `M-${FAR} ${pile}H3Q12 ${pile - MOUND * 2} 21 ${pile}H${FAR}V${FAR}H-${FAR}Z`);
  // A solid thread at the neck that thins as it speeds up and breaks into grains lower down.
  flow.setAttribute('d', `M11.7 ${NECK}H12.3L12.14 ${top}H11.86Z`);
  stream.style.opacity = !busy && sand < 1 ? '1' : '0';
}

function grains(now) {
  const top = pileAt() - MOUND;
  const dots = svg.querySelectorAll('.hg-grain');
  for (let i = 0; i < FALLING; i++) {
    // Falling from rest: the distance grows with the square of the time.
    const t = (now / FALL_MS + i / FALLING) % 1;
    const dot = dots[i];
    dot.setAttribute('cx', 12 + spread(i) * t * t * 0.45);
    dot.setAttribute('cy', NECK + t * t * (top - NECK));
    dot.setAttribute('r', GRAIN_R * 0.8);
  }
  for (let i = 0; i < ROLLING; i++) {
    // Off the top of the heap and down its side, with a small hop where it lands.
    const t = (now / ROLL_MS + i / ROLLING) % 1;
    const side = i % 2 ? 1 : -1;
    const dot = dots[FALLING + i];
    dot.setAttribute('cx', 12 + side * t * (1.4 + spread(i) * 0.5));
    dot.setAttribute('cy', top + t * t * MOUND * 0.9 - Math.sin(Math.PI * Math.min(t * 2, 1)) * 0.5);
    dot.setAttribute('r', GRAIN_R * (1 - t * 0.4));
    dot.style.opacity = String(1 - t);
  }
}

/** Turns half a turn and, since the glass looks the same upside down, settles back with the sand on top again. */
function flip() {
  busy = true;
  draw();
  turn(180, FLIP_MS);
  setTimeout(() => {
    turn(0, 0);
    sand = 0;
    busy = false;
    draw();
  }, FLIP_MS);
}

function spin() {
  if (busy) return;
  busy = true;
  turn(360, SPIN_MS);
  setTimeout(() => {
    turn(0, 0);
    busy = false;
  }, SPIN_MS);
}

function frame(now) {
  const step = Math.min(now - (last || now), MAX_STEP_MS);
  last = now;
  if (!busy) {
    sand = Math.min(1, sand + step / (hovering ? HOVER_FLOW_MS : FLOW_MS));
    draw();
    grains(now);
    if (sand >= 1) flip();
  }
  requestAnimationFrame(frame);
}

function create() {
  const box = document.createElement('span');
  box.className = 'logo';
  box.innerHTML = MARKUP;
  svg = box.firstElementChild;
  turn(0, 0);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sand = 0.5;
    draw();
    return box;
  }
  draw();
  requestAnimationFrame(frame);
  return box;
}

let logo = null;

/** The same element on every render, so the sand keeps its place when the header redraws. */
export function hourglass() {
  logo ??= create();
  return logo;
}

export function hoverHourglass(on) {
  if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  hovering = on;
  if (on) spin();
}
