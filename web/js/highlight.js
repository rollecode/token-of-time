import { h } from './dom.js';

const PY_KW = new Set([
  'def', 'return', 'if', 'elif', 'else', 'for', 'in', 'while', 'with', 'as',
  'try', 'except', 'raise', 'import', 'from', 'not', 'and', 'or', 'is', 'None',
  'True', 'False', 'pass', 'continue', 'break', 'class', 'lambda', 'async', 'await',
]);
const SH_KW = new Set([
  'if', 'then', 'else', 'fi', 'for', 'do', 'done', 'export', 'set', 'cd', 'cat', 'echo', 'local', 'return',
]);
const JS_KW = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'of', 'in',
  'async', 'await', 'new', 'try', 'catch', 'import', 'from', 'export', 'true', 'false', 'null',
]);

const TOKEN_RE = /(#.*$|\/\/.*$|f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*'|\$[A-Za-z_][A-Za-z0-9_]*|\$\{[^}]+\}|--?[A-Za-z0-9_-]+|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

function classify(tok, lang) {
  if (tok.startsWith('#') || tok.startsWith('//')) return 'tn-cm';
  if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('f"') || tok.startsWith("f'")) return 'tn-str';
  if (tok.startsWith('$')) return 'tn-var';
  if (tok.startsWith('-')) return 'tn-flag';
  if (/^\d/.test(tok)) return 'tn-num';
  const kws = lang === 'bash' ? SH_KW : lang === 'js' ? JS_KW : PY_KW;
  if (kws.has(tok)) return 'tn-kw';
  return null;
}

function highlightLine(line, lang) {
  const nodes = [];
  let last = 0;
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(line)) !== null) {
    if (m.index > last) nodes.push(line.slice(last, m.index));
    const tok = m[0];
    let cls = classify(tok, lang);
    if (!cls && line[m.index + tok.length] === '(') cls = 'tn-fn';
    nodes.push(cls ? h('span', { class: cls }, tok) : tok);
    last = m.index + tok.length;
  }
  if (last < line.length) nodes.push(line.slice(last));
  return nodes.length ? nodes : [' '];
}

/** Renders a Tokyo Night syntax-highlighted code snippet with line numbers. */
export function codeSnippet(code, lang = 'python', startLine = 1) {
  const lines = (code || '').split('\n');
  return h('pre', { class: 'tn-code' },
    h('code', {},
      lines.map((line, i) => h('span', { class: 'tn-line' },
        h('span', { class: 'tn-ln num', 'aria-hidden': 'true' }, String(startLine + i)),
        h('span', { class: 'tn-src' }, highlightLine(line, lang))))));
}
