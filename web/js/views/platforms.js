import { provider } from '../providers.js';

/** Maps a collector source and provider to a plain platform name. */
export function platformName(source, prov) {
  if (source === 'claude-code') return 'Claude Code';
  if (source === 'claude-ai') return 'Claude.ai';
  if (source === 'antigravity') return 'Antigravity';
  if (source === 'openrouter-api') return 'OpenRouter API';
  if (source === 'open-webui') return prov === 'ollama' ? 'Ollama' : 'Open WebUI';
  if (source === 'usage-log') {
    if (prov === 'gemini') return 'Gemini API in code';
    if (prov === 'claude') return 'Claude API in code';
    if (prov === 'openrouter') return 'OpenRouter API in code';
    if (prov === 'other') return 'Other API in code';
    return `${provider(prov).name} API`;
  }
  return source || provider(prov).name;
}
