const KNOWN = {
  claude: { name: 'Claude', vendor: 'Anthropic', color: '#e0794f' },
  gemini: { name: 'Gemini', vendor: 'Google', color: '#338ced' },
  openai: { name: 'OpenAI', vendor: 'OpenAI', color: '#00a888' },
  openrouter: { name: 'OpenRouter', vendor: 'OpenRouter', color: '#9887ef' },
  deepseek: { name: 'DeepSeek', vendor: 'DeepSeek', color: '#e24d8b' },
  atlas: { name: 'Atlas Cloud', vendor: 'Atlas Cloud', color: '#d28e05' },
  zai: { name: 'Z.ai', vendor: 'Zhipu', color: '#3d6df2' },
  qwen: { name: 'Qwen', vendor: 'Alibaba', color: '#615ced' },
  xai: { name: 'Grok', vendor: 'xAI', color: '#d0d0d0' },
  perplexity: { name: 'Perplexity', vendor: 'Perplexity', color: '#22b8cd' },
  fal: { name: 'fal', vendor: 'fal', color: '#b17cff' },
  typesafe: { name: 'TypeSafe', vendor: 'TypeSafe', color: '#7aa2f7' },
  ollama: { name: 'Ollama', vendor: 'Local', color: '#b8b8b8' },
};

const OTHER = { name: 'Other', vendor: '', color: '#8a8a8a', logo: '/logos/other.svg' };

export const ORDER = Object.keys(KNOWN);

export function provider(id) {
  const known = KNOWN[id];
  if (!known) return { id, ...OTHER, name: id };
  return { id, logo: `/logos/${id}.svg`, ...known };
}

/** Known providers first in a fixed order, then the rest by name. */
export function sortIds(ids) {
  const rank = (id) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
  return [...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Bot use is drawn as a lighter tint of the provider's colour, so it reads as part of the same bar. */
export function botColor(color) {
  return `color-mix(in srgb, ${color} 55%, #fff)`;
}
