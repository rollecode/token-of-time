import { api } from '../api.js';
import { set, state } from '../state.js';

export async function loadCosts() {
  const [costs, mail] = await Promise.all([api.costs(), api.mail().catch(() => ({ configured: false, mailboxes: [], unmatched: [] }))]);
  set({ costsLoaded: true, costs, mail, costsRev: state.costsRev + 1 });
}
