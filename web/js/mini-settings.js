import { h } from './dom.js';

const invoke = (cmd, args) => globalThis.__TAURI__.core.invoke(cmd, args);

/** Only the minitokens app shell can reach the hosts. */
export const hasSettings = () => Boolean(globalThis.__TAURI__?.core?.invoke);

function profileLine(p) {
  return h('li', { class: p.installed ? 'on' : null }, h('span', { class: 'mini-dot', 'aria-hidden': 'true' }), p.profile);
}

function hostRow(host, refresh) {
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
    host.error ? h('p', { class: 'mini-prompt-note bad' }, host.error) : h('ul', { class: 'mini-profiles' }, host.profiles.map(profileLine)),
    h('div', { class: 'mini-actions' }, toggle, host.ssh ? forget : null));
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

/** The settings view: hosts whose Claude Code hooks send questions and notices here. */
export function openSettings(el, onClose, onResize) {
  const list = h('div', { class: 'mini-hosts' }, h('p', { class: 'muted' }, 'Checking hosts…'));
  const refresh = async () => {
    const hosts = await invoke('hosts_status').catch((e) => (console.error(e), []));
    list.replaceChildren(...hosts.map((host) => hostRow(host, refresh)), addForm(refresh));
    onResize();
  };
  el.replaceChildren(
    h('div', { class: 'mini-settings-head' },
      h('strong', {}, 'Hooks'),
      h('button', { class: 'mini-act', type: 'button', onclick: onClose }, 'Done')),
    h('p', { class: 'mini-prompt-note muted' }, 'Connected hosts send their Claude Code questions, permission prompts and notices here.'),
    list);
  refresh();
}
