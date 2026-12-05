import { api } from '../api.js';
import { set, state } from '../state.js';

export async function loadCosts() {
  const costs = await api.costs();
  set({ costs, costsRev: state.costsRev + 1 });
}
