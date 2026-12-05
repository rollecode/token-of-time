/** Builds an element. Attributes starting with `on` become listeners; `style` takes an object. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') Object.assign(el.style, value);
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export function mount(id, ...nodes) {
  document.getElementById(id).replaceChildren(...nodes.flat().filter((n) => n != null && n !== false));
}

export function logo(src, size) {
  return h('img', { src, alt: '', width: size, height: size });
}
