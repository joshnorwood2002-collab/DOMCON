// Small helpers for building the page by hand. Text always goes in as text
// (textContent), never as markup; the one exception is drawings from the art
// module, which are trusted SVG and go in through svgBox.

export type Child = Node | string | null | undefined | false;

export interface Props {
  class?: string;
  /** Set as textContent before any children are added. */
  text?: string;
  id?: string;
  title?: string;
  role?: string;
  /** For buttons. */
  type?: 'button';
  hidden?: boolean;
  disabled?: boolean;
  /** aria-* attributes, without the prefix. */
  aria?: Readonly<Record<string, string>>;
  /** data-* attributes, without the prefix. */
  data?: Readonly<Record<string, string>>;
  onclick?: (event: MouseEvent) => void;
}

/** Makes an element. `props` may be just a class name. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | string, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const p: Props = typeof props === 'string' ? { class: props } : (props ?? {});
  if (p.class) node.className = p.class;
  if (p.text !== undefined) node.textContent = p.text;
  if (p.id) node.id = p.id;
  if (p.title) node.title = p.title;
  if (p.role) node.setAttribute('role', p.role);
  if (p.type) node.setAttribute('type', p.type);
  if (p.hidden) node.hidden = true;
  if (p.disabled) node.setAttribute('disabled', '');
  for (const [key, value] of Object.entries(p.aria ?? {})) node.setAttribute(`aria-${key}`, value);
  for (const [key, value] of Object.entries(p.data ?? {})) node.setAttribute(`data-${key}`, value);
  if (p.onclick) node.addEventListener('click', p.onclick as EventListener);
  add(node, ...children);
  return node;
}

/** A button with a text label. */
export function button(className: string, label: string, onclick: (event: MouseEvent) => void): HTMLButtonElement {
  return el('button', { class: className, type: 'button', text: label, onclick });
}

export function add(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    parent.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
}

export function clear(node: Element): void {
  node.replaceChildren();
}

/**
 * A box holding a drawing from the art module (or one of the interface's own
 * small drawings). With a label it is announced as a picture; without one it
 * is decoration and hidden from screen readers.
 */
export function svgBox(markup: string, className: string, label?: string): HTMLSpanElement {
  const box = el('span', className);
  box.innerHTML = markup;
  if (label) {
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', label);
  } else {
    box.setAttribute('aria-hidden', 'true');
  }
  return box;
}

/**
 * Shrinks the type of a one-line label until it fits its box, down to 60% of
 * its size. Names must not wrap, so they are sized to fit. Call it once the
 * node is in the document.
 */
export function fitText(node: HTMLElement): void {
  node.style.fontSize = '';
  const available = node.clientWidth;
  const wanted = node.scrollWidth;
  if (available <= 0 || wanted <= available) return;
  const size = parseFloat(getComputedStyle(node).fontSize);
  if (!(size > 0)) return;
  node.style.fontSize = `${Math.max(size * 0.6, (size * available) / wanted - 0.2).toFixed(2)}px`;
}

/** True when the system or the setting asks for less motion. */
export function lessMotion(): boolean {
  if (document.documentElement.dataset['motion'] === 'less') return true;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}
