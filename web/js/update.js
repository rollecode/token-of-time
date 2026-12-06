import { h } from './dom.js';

/** The build this page was loaded with: the first one the server names. */
let own = '';
let shown = false;

/** True when the server now serves other web files than this page runs. */
export function isNewBuild(build) {
  if (!build) return false;
  if (!own) {
    own = build;
    return false;
  }
  return build !== own;
}

/** Offers a reload once, at the bottom right, when a deploy has replaced the web files. */
export function heardBuild(build) {
  if (shown || !isNewBuild(build)) return;
  shown = true;
  document.body.append(h('div', { class: 'update', role: 'status', 'aria-live': 'polite' },
    h('span', {}, 'New version available'),
    h('button', { type: 'button', class: 'primary', onclick: () => location.reload() }, 'Reload')));
}
