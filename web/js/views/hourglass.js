/** The logo: a tilted old hourglass whose sand runs out slowly, flips over when empty and spins once on hover. */
const FLOW_MS = 120_000;
const HOVER_FLOW_MS = 4_000;
const FLIP_MS = 700;
const SPIN_MS = 900;
const MAX_STEP_MS = 100;
const TILT = 20;
const NECK = 20;
const FULL = 8;
const EMPTY = 20;
const PILE_LOW = 36;
const PILE_HIGH = 24;
const MOUND = 3.5;
const GLASS = 'M10.5 6.5H21.5C23.5 12 17.2 16.6 16.9 20C17.2 23.4 23.5 28 21.5 33.5H10.5C8.5 28 14.8 23.4 15.1 20C14.8 16.6 8.5 12 10.5 6.5Z';

/** An old turned hourglass: white turned caps and beaded posts around two blown glass bulbs. */
const MARKUP = `<svg class="hourglass" viewBox="0 0 32 40" aria-hidden="true">
<defs>
<linearGradient id="hg-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8c8c8c"/><stop offset="0.35" stop-color="#ffffff"/><stop offset="0.6" stop-color="#d6d6d6"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient>
<linearGradient id="hg-post" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7a7a7a"/><stop offset="0.45" stop-color="#f2f2f2"/><stop offset="1" stop-color="#7a7a7a"/></linearGradient>
<clipPath id="hg-glass"><path d="${GLASS}"/></clipPath>
</defs>
<g clip-path="url(#hg-glass)" class="hg-sand"><path class="hg-top"/><path class="hg-bottom"/></g>
<line class="hg-stream" x1="16" x2="16" y1="20"/>
<path class="hg-glass" d="${GLASS}"/>
<path class="hg-shine" d="M11.6 8.5C11.2 11.5 12.6 14 14 15.6"/>
<g fill="url(#hg-post)">
<rect x="4.4" y="6" width="1.8" height="28" rx="0.9"/><rect x="25.8" y="6" width="1.8" height="28" rx="0.9"/>
<ellipse cx="5.3" cy="13" rx="1.5" ry="1.1"/><ellipse cx="5.3" cy="20" rx="1.6" ry="1.3"/><ellipse cx="5.3" cy="27" rx="1.5" ry="1.1"/>
<ellipse cx="26.7" cy="13" rx="1.5" ry="1.1"/><ellipse cx="26.7" cy="20" rx="1.6" ry="1.3"/><ellipse cx="26.7" cy="27" rx="1.5" ry="1.1"/>
</g>
<g fill="url(#hg-brass)">
<rect x="2" y="1" width="28" height="4" rx="2"/><rect x="4" y="4.6" width="24" height="2.2" rx="1.1"/>
<rect x="2" y="35" width="28" height="4" rx="2"/><rect x="4" y="33.2" width="24" height="2.2" rx="1.1"/>
</g>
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

function draw() {
  const level = FULL + sand * (EMPTY - FULL);
  const pile = PILE_LOW - sand * (PILE_LOW - PILE_HIGH);
  const [upper, lower, stream] = ['.hg-top', '.hg-bottom', '.hg-stream'].map((s) => svg.querySelector(s));
  upper.setAttribute('d', `M0 ${NECK}V${level}Q16 ${Math.min(level + 2, NECK)} 32 ${level}V${NECK}Z`);
  lower.setAttribute('d', `M0 40V${pile}Q16 ${pile - MOUND} 32 ${pile}V40Z`);
  stream.setAttribute('y2', pile - MOUND / 2);
  stream.style.opacity = !busy && sand < 1 ? '1' : '0';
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
