import { h } from './dom.js';
import { hiddenParts, PARTS, saveHiddenParts } from './mini-parts.js';
import { KINDS, muted, saveMuted } from './mini-prefs.js';

const invoke = (cmd, args) => globalThis.__TAURI__.core.invoke(cmd, args);

/** Only the minitokens app shell can reach the hosts. */
export const hasSettings = () => Boolean(globalThis.__TAURI__?.core?.invoke);

function profileLine(p) {
  return h('li', { class: p.installed ? 'on' : null }, h('span', { class: 'mini-dot', 'aria-hidden': 'true' }), p.profile);
}

function check(label, on, value) {
  return h('label', { class: 'mini-check' }, h('input', { type: 'checkbox', checked: on, value }), label);
}

function hostRow(host, refresh, m) {
  const connected = host.profiles.length > 0 && host.profiles.every((p) => p.installed);
  const toggle = h('button', { class: `mini-act${connected ? '' : ' primary'}`, type: 'button' }, connected ? 'Disconnect' : 'Connect');
  toggle.onclick = async () => {
    toggle.disabled = true;
    toggle.textContent = connected ? 'Disconnecting…' : 'Connecting…';
    await invoke('hooks_set', { name: host.name, install: !connected }).catch((e) => console.error(e));
    refresh();
  };
  const forget = h('button', { class: 'mini-link muted', type: 'button', onclick: () => invoke('host_remove', { name: host.name }).then(refresh) }, 'Forget');
  return h('div', { class: 'mini-host' },
    h('div', { class: 'mini-host-head' }, h('strong', {}, host.name), host.ssh ? h('span', { class: 'muted' }, `ssh ${host.ssh}`) : h('span', { class: 'muted' }, 'this computer')),
    host.error ? h('p', { class: 'mini-note bad' }, host.error) : h('ul', { class: 'mini-profiles' }, host.profiles.map(profileLine)),
    h('div', { class: 'mini-actions' }, toggle, host.ssh ? forget : null,
      h('span', { class: 'mini-host-notify', 'data-machine': host.name }, check('Notify', !m.machines.includes(host.name), host.name))));
}

function addForm(refresh) {
  const name = h('input', { class: 'mini-input', placeholder: 'ssh host, such as homeserver', autocomplete: 'off', spellcheck: 'false' });
  const add = h('button', { class: 'mini-act', type: 'submit' }, 'Add host');
  return h('form', {
    class: 'mini-add',
    onsubmit: async (e) => {
      e.preventDefault();
      const ssh = name.value.trim();
      if (!ssh) return;
      add.disabled = true;
      await invoke('host_add', { name: ssh, ssh }).catch((err) => console.error(err));
      refresh();
    },
  }, name, add);
}

/** The app shell's own switches, named and labelled by the shell. An older shell has none. */
async function loadAppSwitches(box) {
  const switches = await invoke('app_settings').catch(() => null);
  if (!Array.isArray(switches)) return;
  box.replaceChildren(
    h('div', { class: 'mini-settings-head' }, h('strong', {}, 'App')),
    h('div', { class: 'mini-checks' }, switches.map((s) => check(s.label, s.on, s.name))));
}

function saveAppSwitches(box) {
  for (const input of box.querySelectorAll('input')) {
    if (input.checked === input.defaultChecked) continue;
    invoke('app_setting_set', { name: input.value, on: input.checked }).catch((e) => console.error(e));
  }
}

/** The settings view: what the card shows, hosts whose Claude Code hooks send questions and notices here, and which of them notify. */
export function openSettings(el, onClose, onResize) {
  const m = muted();
  const list = h('div', { class: 'mini-hosts' }, h('p', { class: 'muted' }, 'Checking hosts…'));
  const refresh = async () => {
    const hosts = await invoke('hosts_status').catch((e) => (console.error(e), []));
    list.replaceChildren(...hosts.map((host) => hostRow(host, refresh, m)), addForm(refresh));
    onResize();
  };
  const hidden = hiddenParts();
  const parts = h('div', { class: 'mini-checks pairs' }, PARTS.map(([id, label]) => check(label, !hidden.includes(id), id)));
  const kinds = h('div', { class: 'mini-checks' }, KINDS.map(([kind, label]) => check(label, !m.kinds.includes(kind), kind)));
  const app = h('div', { class: 'mini-app' });
  const phrases = h('textarea', { class: 'mini-input mini-phrases', rows: 3, spellcheck: 'false', placeholder: 'Nothing urgent' });
  phrases.value = m.phrases.join('\n');
  const unchecked = (box) => [...box.querySelectorAll('input[type=checkbox]:not(:checked)')].map((i) => i.value);
  const save = () => {
    const lines = phrases.value.split('\n').map((l) => l.trim()).filter(Boolean);
    saveMuted({ kinds: unchecked(kinds), machines: unchecked(list), phrases: lines });
    saveHiddenParts(unchecked(parts));
    saveAppSwitches(app);
    onClose();
  };
  el.replaceChildren(
    h('div', { class: 'mini-settings-head' }, h('strong', {}, 'Show')),
    parts,
    h('div', { class: 'mini-settings-head' }, h('strong', {}, 'Hooks')),
    h('p', { class: 'mini-note' }, 'Connected hosts send their Claude Code questions, permission prompts and notices here.'),
    list,
    h('div', { class: 'mini-settings-head' }, h('strong', {}, 'Notify me about')),
    kinds,
    h('div', { class: 'mini-settings-head' }, h('strong', {}, 'Ignore cards that say')),
    h('p', { class: 'mini-note' }, 'One phrase per line, matched with exact letter case.'),
    phrases,
    app,
    h('button', { class: 'mini-act primary wide', type: 'button', onclick: save }, 'Save'));
  refresh();
  loadAppSwitches(app).then(onResize);
}
