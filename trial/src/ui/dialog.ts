// A dialog inside the page: Settings, the Archive, a portrait shown large.
// While one is open everything behind it is inert, Tab goes round inside it,
// Escape shuts it, and when it shuts the focus goes back to whatever opened
// it. Nothing here uses window.confirm or window.alert: the page may be shown
// in a frame that suppresses them.

import { el } from './dom.ts';

export interface DialogOptions {
  /** What a screen reader calls it. */
  readonly label: string;
  /** Extra class names for the box. */
  readonly className?: string;
  /** A tap on the dark surround shuts it. */
  readonly shutOnSurround?: boolean;
  /** Called once, after it has shut. */
  onShut?(): void;
}

export interface Dialog {
  /** The box to put things in. */
  readonly box: HTMLElement;
  /** Puts the focus on the first thing marked data-autofocus, or on the box. Call once the content is in. */
  focus(): void;
  shut(): void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** True while any dialog is open: the game then leaves the keys alone. */
export function dialogOpen(): boolean {
  return document.querySelector('.dialog-surround') !== null;
}

export function openDialog(host: HTMLElement, options: DialogOptions): Dialog {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const box = el('div', { class: `dialog${options.className ? ` ${options.className}` : ''}`, role: 'dialog', aria: { modal: 'true', label: options.label } });
  box.tabIndex = -1;
  const surround = el('div', 'dialog-surround', box);

  // Everything else in the page is out of reach until this is shut.
  const stilled: Element[] = [];
  for (const sibling of Array.from(host.children)) {
    if (sibling.hasAttribute('inert')) continue;
    sibling.setAttribute('inert', '');
    stilled.push(sibling);
  }
  host.appendChild(surround);

  let open = true;

  function tabbable(): HTMLElement[] {
    return Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((node) => node.getClientRects().length > 0);
  }

  function shut(): void {
    if (!open) return;
    open = false;
    surround.remove();
    for (const sibling of stilled) sibling.removeAttribute('inert');
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    options.onShut?.();
  }

  surround.addEventListener('keydown', (event) => {
    // Keys pressed in a dialog are the dialog's own: the game behind it never hears them.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      shut();
      return;
    }
    if (event.key !== 'Tab') return;
    const stops = tabbable();
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) {
      event.preventDefault();
      box.focus({ preventScroll: true });
      return;
    }
    const at = document.activeElement;
    if (event.shiftKey && (at === first || at === box)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && at === last) {
      event.preventDefault();
      first.focus();
    }
  });
  surround.addEventListener('click', (event) => {
    event.stopPropagation();
    if (options.shutOnSurround && event.target === surround) shut();
  });

  return {
    box,
    focus() {
      const wanted = box.querySelector<HTMLElement>('[data-autofocus]');
      (wanted ?? box).focus({ preventScroll: true });
    },
    shut,
  };
}
