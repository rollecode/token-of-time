import { api } from '../api.js';
import { h } from '../dom.js';
import { set, state } from '../state.js';
import { readable } from './color.js';
import { shrinkImage } from './icon.js';

const SWATCHES = ['#e8323c', '#ff7a45', '#f0b429', '#9bd35a', '#3ecf8e', '#2bb3c0', '#4c9aff', '#7b8cff', '#b17cff', '#ff7eb6', '#c9a27e', '#b8b8b8'];
let renaming = false;
let panelFor = null;

/** True while a name or a look panel is being edited, so live updates do not redraw under it. */
export function editingProject() {
  return renaming || panelFor != null;
}

/** The project whose color and icon panel is open, if any. */
export function panelProject() {
  return panelFor;
}

export function showPanel(project) {
  panelFor = project;
}

/** Saves a project's look and shows it at once, before the server answers. */
export function saveLook(project, patch) {
  const current = state.looks.find((l) => l.project === project) || { project, name: '', color: '', icon: '', repo: '' };
  const next = { ...current, ...patch };
  const looks = [...state.looks.filter((l) => l.project !== project), next];
  set({ looks });
  return api.saveLook(next).catch((e) => alert(e.message));
}

/** Text that turns editable in place when clicked, so nothing moves. Enter saves, Escape cancels. */
function inlineEdit({ text, shown = text, className, label, onSave }) {
  const el = h('span', { class: className, role: 'button', tabindex: '0', 'aria-label': label, spellcheck: 'false' }, shown);
  const finish = (keep) => {
    el.contentEditable = 'false';
    delete el.dataset.editing;
    const typed = el.textContent.trim();
    renaming = false;
    if (!keep || typed === text) {
      el.textContent = shown;
      set({});
      return;
    }
    onSave(typed);
  };
  const start = () => {
    if (el.dataset.editing) return;
    renaming = true;
    el.dataset.editing = '1';
    el.textContent = text;
    try {
      el.contentEditable = 'plaintext-only';
    } catch {
      el.contentEditable = 'true';
    }
    el.focus();
    getSelection().selectAllChildren(el);
  };
  el.addEventListener('click', start);
  el.addEventListener('keydown', (e) => {
    if (!el.dataset.editing) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); }
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
    if (e.key === 'Escape') { e.preventDefault(); el.dataset.cancel = '1'; el.blur(); }
  });
  el.addEventListener('blur', () => {
    if (!el.dataset.editing) return;
    const cancel = el.dataset.cancel === '1';
    delete el.dataset.cancel;
    finish(!cancel);
  });
  return el;
}

/** Click to rename. An empty name, or the default one typed back, clears the custom name. */
export function nameField(look) {
  return inlineEdit({
    text: look.name, className: 'p-name', label: `Rename ${look.name}`,
    onSave: (typed) => saveLook(look.project, { name: typed === look.project ? '' : typed }),
  });
}

/** "owner/name" from what was typed or pasted, such as a GitHub address. */
function repoFrom(typed) {
  const path = typed.replace(/^(https?:\/\/)?(www\.)?github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  return path.split('/').slice(0, 2).join('/');
}

/** Click to set or change the repository; emptied, it goes back to the one the collector found. */
export function repoField(look, found) {
  const repo = look.repo || found;
  return inlineEdit({
    text: repo, shown: repo || 'Add repository', className: 'p-repo' + (repo ? '' : ' p-repo-empty'), label: repo ? `Change repository ${repo}` : 'Add repository',
    onSave: (typed) => saveLook(look.project, { repo: !typed || typed === found ? '' : repoFrom(typed) }),
  });
}

function swatches(look) {
  return h('div', { class: 'p-swatches', role: 'group', 'aria-label': 'Color' },
    SWATCHES.map((c) => h('button', {
      type: 'button', class: 'p-swatch', style: { background: c }, 'aria-label': `Color ${c}`,
      'aria-pressed': String(readable(c) === look.color), onclick: () => saveLook(look.project, { color: c }),
    })),
    h('label', { class: 'p-swatch p-custom', 'aria-label': 'Any color' },
      h('input', { type: 'color', value: look.color, 'aria-label': 'Any color', onchange: (e) => saveLook(look.project, { color: e.target.value }) })));
}

function iconControls(look) {
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true });
  file.addEventListener('change', () => {
    const picked = file.files[0];
    if (!picked) return;
    shrinkImage(picked).then((icon) => saveLook(look.project, { icon })).catch((e) => alert(e.message));
  });
  const text = h('input', {
    type: 'text', class: 'p-icon-in', maxlength: 4, placeholder: 'Emoji', 'aria-label': 'Emoji or letters as the icon',
    value: look.icon.startsWith('data:') ? '' : look.icon,
  });
  text.addEventListener('change', () => saveLook(look.project, { icon: text.value.trim() }));
  return h('div', { class: 'p-icon-row' },
    text,
    h('button', { type: 'button', class: 'act', onclick: () => file.click() }, 'Upload image'),
    look.icon ? h('button', { type: 'button', class: 'act act-quiet', onclick: () => saveLook(look.project, { icon: '' }) }, 'Remove icon') : null,
    file);
}

/** The panel that sets a project's color and icon, laid over the list so the rows stay put. */
export function lookPanel(look, close) {
  const panel = h('div', { class: 'p-panel', role: 'dialog', 'aria-label': `Color and icon of ${look.name}` },
    h('div', { class: 'p-panel-row' }, h('span', { class: 'p-panel-label' }, 'Color'), swatches(look)),
    h('div', { class: 'p-panel-row' }, h('span', { class: 'p-panel-label' }, 'Icon'), iconControls(look)),
    h('div', { class: 'p-panel-foot' },
      look.rawColor ? h('button', { type: 'button', class: 'act', onclick: () => saveLook(look.project, { color: '' }) }, 'Back to its own color') : h('span'),
      h('button', { type: 'button', class: 'act', onclick: close }, 'Done')));
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  return panel;
}
