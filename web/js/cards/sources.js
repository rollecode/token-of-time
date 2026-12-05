import { vendor } from '../costs/vendors.js';
import { provider } from '../providers.js';

const SAVED = 'tot-cards';
const COUNT = 4;

/** Everything a card can show: plan readings, spend read from a provider, and billed vendors. */
export function sourcesOf(s) {
  const plans = s.snapshots.filter((x) => x.kind === 'plan')
    .map((x) => ({ id: `plan:${x.name}`, kind: 'plan', name: x.name, label: x.name, logo: provider(x.data?.provider || 'other').logo }));
  const feeds = s.snapshots.filter((x) => x.kind === 'spend')
    .map((x) => ({ id: `feed:${x.name}`, kind: 'feed', name: x.name, label: x.name, logo: provider(x.data?.provider || 'other').logo }));
  const billed = [...new Set(s.costs.subscriptions.map((x) => x.vendor))]
    .map((id) => ({ id: `vendor:${id}`, kind: 'vendor', vendor: id, label: `${vendor(id).name} bills`, logo: vendor(id).logo, color: vendor(id).color }));
  return [...plans, ...feeds, ...billed];
}

function defaults(sources) {
  const has = (id) => sources.some((x) => x.id === id);
  const openrouter = sources.find((x) => x.kind === 'feed' && x.id.toLowerCase().includes('openrouter'))?.id || 'vendor:openrouter';
  const wanted = ['plan:Claude Team seat', 'plan:Claude Ultra', 'vendor:google', openrouter];
  return wanted.map((id, i) => (has(id) ? id : sources[i]?.id));
}

/** The source each of the four cards shows, as chosen, else the defaults. */
export function chosen(sources) {
  const saved = JSON.parse(localStorage.getItem(SAVED) || '[]');
  const fallback = defaults(sources);
  return Array.from({ length: COUNT }, (_, i) => {
    const id = sources.some((x) => x.id === saved[i]) ? saved[i] : fallback[i];
    return sources.find((x) => x.id === id) || null;
  });
}

export function choose(index, id) {
  const saved = JSON.parse(localStorage.getItem(SAVED) || '[]');
  saved[index] = id;
  localStorage.setItem(SAVED, JSON.stringify(saved));
}
