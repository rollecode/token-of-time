import { api } from '../api.js';
import { loadCosts } from '../costs/load.js';
import { money } from '../costs/money.js';
import { h, mount } from '../dom.js';

function syncedText(ts) {
  if (!ts) return 'Not synced yet';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `Synced ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()} ${hh}:${mm}`;
}

export function renderCostsMail(s) {
  const m = s.mail || { configured: false, mailboxes: [], unmatched: [] };
  const boxes = m.mailboxes || [];
  const unmatched = m.unmatched || [];

  const actions = [];
  if (m.configured) {
    actions.push(h('a', { class: 'mail-btn primary', href: '/api/mail/connect' }, 'Add inbox'));
    if (boxes.length) {
      actions.push(h('button', {
        type: 'button',
        class: 'mail-btn',
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          btn.textContent = 'Syncing...';
          try {
            await api.syncMail();
            await loadCosts();
          } finally {
            btn.disabled = false;
            btn.textContent = 'Sync now';
          }
        },
      }, 'Sync now'));
    }
  }

  const head = h('div', { class: 'mail-head' },
    h('div', {},
      h('h2', {}, 'Receipt inboxes'),
      h('p', { class: 'mail-note' }, m.configured
        ? 'Connected Gmail accounts fill monthly bills from Anthropic, OpenRouter, PayPal and Google Cloud receipts.'
        : 'Add [mail] with Google OAuth client_id, client_secret and redirect_url in server.toml to sync receipt emails automatically.')),
    actions.length ? h('div', { class: 'mail-actions' }, actions) : null);

  const boxRows = boxes.map((b) => h('div', { class: 'mail-row' },
    h('div', { class: 'stack' },
      h('span', { class: 'row-title' }, b.email),
      h('span', { class: b.error ? 'mail-err' : 'row-sub' }, b.error || syncedText(b.last_sync))),
    h('button', {
      type: 'button',
      class: 'mail-rm',
      onclick: async () => {
        await api.removeMail(b.email);
        await loadCosts();
      },
    }, 'Disconnect')));

  const unmatchedBlock = unmatched.length
    ? h('div', { class: 'mail-unmatched' },
      h('h3', {}, `Unmatched receipts (${unmatched.length})`),
      unmatched.map((r) => h('div', { class: 'mail-row' },
        h('div', { class: 'stack' },
          h('span', { class: 'row-title' }, r.label),
          h('span', { class: 'row-sub' }, `${r.mailbox} \u00B7 ${r.month}`)),
        h('span', { class: 'row-value num' }, money(r.amount, r.currency)))))
    : null;

  mount('costs-mail', head, boxRows.length ? h('div', { class: 'mail-list' }, boxRows) : null, unmatchedBlock);
}
