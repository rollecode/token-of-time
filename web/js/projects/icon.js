import { h } from '../dom.js';

const ICON_PX = 64;
const QUALITY = 0.85;
const FILLER = ['and', 'of', 'the', 'for'];

/** "holiday-game" is DX, "notes" is Z: one or two letters for a project without an icon. */
function initials(name) {
  const words = name.split(/[\s\-_.\/]+/).filter((w) => w && !FILLER.includes(w.toLowerCase()));
  if (!words.length) return name.slice(0, 1) || '?';
  if (words.length === 1) return [...words[0]][0].toUpperCase();
  return ([...words[0]][0] + [...words[1]][0]).toUpperCase();
}

/** The project's image, its emoji or text, or its initials on a tint of its color. */
export function projectIcon(look, size = 24) {
  const box = { width: size + 'px', height: size + 'px' };
  const el = look.icon.startsWith('data:image/')
    ? h('span', { class: 'p-icon p-icon-image', style: box }, h('img', { src: look.icon, alt: '', width: size, height: size }))
    : h('span', { class: 'p-icon' + (look.icon ? ' p-icon-text' : ''), style: box, 'aria-hidden': 'true' }, look.icon || initials(look.name));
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
