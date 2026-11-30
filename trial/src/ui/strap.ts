// The elastic strap of the wide page: a black band across the right-hand
// column, as cards are kept in a pencil case, with the card of whoever is
// speaking tucked under it. On a phone it is not shown: the small card beside
// the line does the same work.

import type { Id } from '../contracts.ts';
import { clear, el } from './dom.ts';
import type { Portraits } from './portraits.ts';

export interface Strap {
  readonly root: HTMLElement;
  /** Tucks this character's card under the strap; null takes the card out. */
  show(character: Id | null): void;
}

export function createStrap(portraits: Portraits): Strap {
  const slot = el('div', 'strap-slot');
  const band = el('span', { class: 'strap-band', aria: { hidden: 'true' } });
  const root = el('div', { class: 'strap empty', role: 'group', aria: { label: 'Speaking' } }, slot, band);
  let showing: Id | null = null;

  return {
    root,
    show(character) {
      if (character === showing) return;
      showing = character;
      clear(slot);
      root.classList.toggle('empty', character === null);
      if (character === null) return;
      const { name, role } = portraits.caption(character);
      const card = portraits.card(character);
      if (card) {
        card.classList.add('strap-card');
        slot.appendChild(card);
      }
      slot.appendChild(el('div', 'strap-caption', el('span', { class: 'who fit', text: name }), role ? el('span', { class: 'strap-role', text: role }) : null));
    },
  };
}
