/** Colors drawn on the black page: any color is lifted until it reads clearly. */
const MIN_CONTRAST = 4.5;
const STEP = 0.02;
const DEFAULT_S = 0.62;
const DEFAULT_L = 0.66;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

function rgbToHsl([r, g, b]) {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === rr ? (gg - bb) / d + (gg < bb ? 6 : 0) : max === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** Contrast against black, as WCAG counts it. */
function contrast(rgb) {
  const lin = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return (y + 0.05) / 0.05;
}

/** The same hue, lighter until it stands out on black. Black itself becomes a mid grey. */
export function readable(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  let [h, s, l] = rgbToHsl(hexToRgb(hex));
  while (contrast(hslToRgb([h, s, l])) < MIN_CONTRAST && l < 1) l = Math.min(1, l + STEP);
  return rgbToHex(hslToRgb([h, s, l]));
}

/** A stable color picked from the name, so a project keeps its color between visits. */
export function colorFromName(name) {
  let hash = 2166136261;
  for (const ch of name) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  // Mix the bits so similar names land far apart on the color wheel.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  const hue = (hash >>> 0) % 360;
  return rgbToHex(hslToRgb([hue, DEFAULT_S, DEFAULT_L]));
}
