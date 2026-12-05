/** claude-opus-5-5 reads as Opus 5.5. Other names pass through. */
export function modelName(model) {
  const m = /claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(model || '');
  if (!m) return model || '';
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  return `${family} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
}
