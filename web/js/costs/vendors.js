import { provider } from '../providers.js';

/** id, name, the provider whose colour and logo it shares, or its own. */
const LIST = [
  ['anthropic', 'Anthropic', 'claude'],
  ['google', 'Google', 'gemini'],
  ['openai', 'OpenAI', 'openai'],
  ['openrouter', 'OpenRouter', 'openrouter'],
  ['deepseek', 'DeepSeek', 'deepseek'],
  ['atlas', 'Atlas Cloud', 'atlas'],
  ['zai', 'Z.ai', 'zai'],
  ['perplexity', 'Perplexity', null, '#2bb3c0'],
  ['xai', 'xAI', null, '#d0d0d0'],
  ['fal', 'fal', null, '#6f8cff'],
  ['suno', 'Suno', null, '#f5f5f5'],
  ['novita', 'Novita AI', null, '#23d57c'],
  ['deepinfra', 'Deep Infra', null, '#5699db'],
  ['huggingface', 'Hugging Face', null, '#ffd21e'],
  ['other', 'Other', null, '#8a8a8a'],
];

export const VENDOR_IDS = LIST.map(([id]) => id);

export function vendor(id) {
  const row = LIST.find(([key]) => key === id) || LIST[LIST.length - 1];
  const [key, name, shares, color] = row;
  if (shares) {
    const p = provider(shares);
    return { id: key, name, logo: p.logo, color: p.color };
  }
  return { id: key, name, logo: `/logos/${key}.svg`, color };
}
