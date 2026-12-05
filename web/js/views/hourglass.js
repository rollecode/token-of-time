/** The logo: a tilted hourglass whose sand runs out slowly, flips over when empty and spins once on hover. */
const FLOW_MS = 120_000;
const HOVER_FLOW_MS = 4_000;
const FLIP_MS = 700;
const SPIN_MS = 900;
const MAX_STEP_MS = 100;
const TILT = 20;
const NECK = 14;
const FULL = 4;
const FLOOR = 25;
const PILE = 7;

const MARKUP = `<svg class="hourglass" viewBox="0 0 20 28" aria-hidden="true">
<defs>
<clipPath id="hg-top"><path d="M5 3H15L10.6 14H9.4Z"/></clipPath>
<clipPath id="hg-bottom"><path d="M9.4 14H10.6L15 25H5Z"/></clipPath>
</defs>
<rect class="hg-sand hg-top" x="0" width="20" clip-path="url(#hg-top)"/>
<rect class="hg-sand hg-bottom" x="0" width="20" clip-path="url(#hg-bottom)"/>
<line class="hg-stream" x1="10" x2="10" y1="14"/>
<path class="hg-glass" d="M5 3H15L10.6 14L15 25H5L9.4 14Z"/>
<path class="hg-frame" d="M3 2.5H17M3 25.5H17"/>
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
  const top = FULL + sand * (NECK - FULL);
  const pile = sand * PILE;
  const [upper, lower, stream] = ['.hg-top', '.hg-bottom', '.hg-stream'].map((s) => svg.querySelector(s));
  upper.setAttribute('y', top);
  upper.setAttribute('height', NECK - top);
  lower.setAttribute('y', FLOOR - pile);
  lower.setAttribute('height', pile);
  stream.setAttribute('y2', FLOOR - pile);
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
