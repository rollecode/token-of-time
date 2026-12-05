import { h } from '../dom.js';
import { ORDER, provider } from '../providers.js';

const ICON_PX = 64;
const QUALITY = 0.85;
const SVG = 'http://www.w3.org/2000/svg';
const HOME = '~';
/** A house outline, for sessions started in a home folder. */
const HOME_PATH = 'M3.5 10.5 12 3.5l8.5 7M6 9v11h12V9M10 20v-6h4v6';
/** A dashed ring, for a project nothing is known about. */
const UNKNOWN_DASH = '2.6 2.6';

function glyph(draw) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  draw(svg);
  return svg;
}

function shape(tag, attrs) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const homeGlyph = () => glyph((svg) => svg.append(shape('path', { d: HOME_PATH })));
const unknownGlyph = () => glyph((svg) => svg.append(shape('circle', { cx: 12, cy: 12, r: 8, 'stroke-dasharray': UNKNOWN_DASH })));

/** What fills the icon box: its own image or emoji, a house for home, else the logo of the provider it used most, in the house's grey. */
function iconContent(look, dominant, size) {
  if (look.icon.startsWith('data:image/')) return ['p-icon-image', h('img', { src: look.icon, alt: '', width: size, height: size })];
  if (look.icon) return ['p-icon-text', look.icon];
  if (look.project === HOME) return ['p-icon-glyph', homeGlyph()];
  if (ORDER.includes(dominant)) {
    const mask = `url("${provider(dominant).logo}")`;
    return ['p-icon-logo', h('span', { class: 'p-icon-mask', style: { maskImage: mask, webkitMaskImage: mask, width: size - 6 + 'px', height: size - 6 + 'px' } })];
  }
  return ['p-icon-glyph', unknownGlyph()];
}

export function projectIcon(look, size = 24, dominant = '') {
  const [kind, content] = iconContent(look, dominant, size);
  const el = h('span', { class: 'p-icon ' + kind, style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' }, content);
  el.style.setProperty('--project', look.color);
  return el;
}

/** Shrinks a picked image to a small square, cropped from the middle, as a WebP data URL. */
export function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = ICON_PX;
      canvas.height = ICON_PX;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, ICON_PX, ICON_PX);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/webp', QUALITY));
    };
    img.onerror = () => reject(new Error('That file is not an image this browser can read'));
    img.src = URL.createObjectURL(file);
  });
}
