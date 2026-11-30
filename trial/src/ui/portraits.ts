// The portrait cards. Each character's drawing is put into the page once, out
// of sight, and every card on the sheet points at that one copy, so a long
// game does not carry the same drawing a hundred times. Tapping a card shows
// the portrait large.

import type { Art, Id, Story } from '../contracts.ts';
import { add, button, el } from './dom.ts';

const SVG = 'http://www.w3.org/2000/svg';

export interface Portraits {
  /** The node that keeps the drawings; it must be in the document for the cards to show. */
  readonly keep: Element;
  /** True when there is something better than a blank card for this character. */
  has(character: Id): boolean;
  /** A small card that opens the large portrait when tapped, or null when there is nothing to show. */
  card(character: Id): HTMLButtonElement | null;
}

export function createPortraits(story: Story, art: Art, host: HTMLElement): Portraits {
  const keep = document.createElementNS(SVG, 'svg');
  keep.setAttribute('class', 'kept-drawings');
  keep.setAttribute('aria-hidden', 'true');
  keep.setAttribute('width', '0');
  keep.setAttribute('height', '0');
  const known = new Map<Id, string | null>();

  /** The id of the kept drawing for a character, drawing it on first use; null when there is none. */
  function drawingId(character: Id): string | null {
    const before = known.get(character);
    if (before !== undefined) return before;
    const def = story.characters[character];
    let id: string | null = null;
    try {
      if (def && art.hasPortrait(character, def.look)) {
        const holder = document.createElementNS(SVG, 'g');
        holder.innerHTML = art.portrait(character, def.look);
        const drawing = holder.firstElementChild;
        if (drawing) {
          id = `portrait-${character}`;
          drawing.setAttribute('id', id);
          keep.appendChild(drawing);
        }
      }
    } catch {
      // A portrait that cannot be drawn is a character without a card.
      id = null;
    }
    known.set(character, id);
    return id;
  }

  /** A fresh picture of the kept drawing, 3 by 4. */
  function picture(id: string): SVGSVGElement {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 300 400');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG, 'use');
    use.setAttribute('href', `#${id}`);
    use.setAttribute('width', '300');
    use.setAttribute('height', '400');
    svg.appendChild(use);
    return svg;
  }

  function showLarge(character: Id, id: string, opener: HTMLElement): void {
    const def = story.characters[character];
    const name = def?.name ?? character;
    const close = (): void => {
      document.removeEventListener('keydown', onKey, true);
      box.remove();
      opener.focus({ preventScroll: true });
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    };
    const shut = button('lightbox-close', 'Put it back', close);
    const card = el('div', 'card card-large');
    card.appendChild(picture(id));
    const box = el(
      'div',
      { class: 'lightbox', role: 'dialog', aria: { modal: 'true', label: `Portrait: ${name}` }, onclick: close },
      el('div', 'lightbox-inner', card, el('p', { class: 'who lightbox-name', text: name }), def?.role ? el('p', { class: 'lightbox-role', text: def.role }) : null, shut),
    );
    add(host, box);
    document.addEventListener('keydown', onKey, true);
    shut.focus({ preventScroll: true });
  }

  return {
    keep,
    has: (character) => drawingId(character) !== null,
    card(character) {
      const id = drawingId(character);
      if (id === null) return null;
      const name = story.characters[character]?.name ?? character;
      const card = el('button', { class: 'card', type: 'button', aria: { label: `${name}: show the portrait` } });
      card.appendChild(picture(id));
      card.addEventListener('click', (event) => {
        event.stopPropagation();
        showLarge(character, id, card);
      });
      return card;
    },
  };
}
