// Tiny DOM helpers for the admin page. Text always goes through textContent (never innerHTML),
// so user-written data can not inject markup.

type Child = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  }
  append(node, children);
  return node;
}

export function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    parent.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(node: Node): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function button(label: string, onClick: (b: HTMLButtonElement) => void, cls = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', class: cls });
  b.textContent = label;
  b.addEventListener('click', () => onClick(b));
  return b;
}

export function select(options: readonly string[], value: string, onChange: (v: string) => void): HTMLSelectElement {
  const s = el('select');
  for (const o of options) {
    const opt = el('option', { value: o });
    opt.textContent = o;
    s.appendChild(opt);
  }
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

/** A simple table. Cells are text or nodes. */
export function table(headers: string[], rows: Child[][], empty = 'No data yet.'): HTMLElement {
  if (rows.length === 0) return el('p', { class: 'muted' }, empty);
  const thead = el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', {}, h))));
  const tbody = el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c)))));
  return el('table', {}, thead, tbody);
}

export function section(title: string, ...children: Child[]): HTMLElement {
  return el('section', { class: 'card' }, el('h2', {}, title), ...children);
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}
