// The portrait cards. Each character's drawing is put into the page once, out
// of sight, and every card on the sheet points at that one copy, so a long
// game does not carry the same drawing a hundred times. Tapping a card shows
// the portrait large. The protagonist's own card is drawn from how the
// player described them, and is kept the same way.

import type { Art, Engine, Id, Story } from '../contracts.ts';
import { openDialog } from './dialog.ts';
import { button, el } from './dom.ts';
import { OWN } from './words.ts';

const SVG = 'http://www.w3.org/2000/svg';

export interface Portraits {
  /** The node that keeps the drawings; it must be in the document for the cards to show. */
  readonly keep: Element;
  /** True when there is something better than a blank card for this character. */
  has(character: Id): boolean;
  /** A small card that opens the large portrait when tapped, or null when there is nothing to show. */
  card(character: Id): HTMLButtonElement | null;
  /** The name and the role of a character, as the cards give them. */
  caption(character: Id): { readonly name: string; readonly role: string };
  /**
   * The game the cards are for. Names and roles are printed for its
   * protagonist from then on (Engine.tell), and the protagonist's own card is
   * drawn from its state. The open notebook calls this when it is made.
   */
  follow(engine: Engine): void;
  /** True when selfCard() has a card to give: a game is followed and its protagonist can be drawn. */
  hasSelf(): boolean;
  /** The protagonist's own card, as `card` gives a character's; null when no game is followed or nothing can be drawn. */
  selfCard(): HTMLButtonElement | null;
  /** The protagonist's name as the file has it, and what they are to the Court. */
  selfCaption(): { readonly name: string; readonly role: string };
}

/** The kept drawing of the protagonist. No character's can have this id: theirs all begin "portrait-". */
const SELF_ID = 'self-portrait';

export function createPortraits(story: Story, art: Art, host: HTMLElement): Portraits {
  const keep = document.createElementNS(SVG, 'svg');
  keep.setAttribute('class', 'kept-drawings');
  keep.setAttribute('aria-hidden', 'true');
  keep.setAttribute('width', '0');
  keep.setAttribute('height', '0');
  const known = new Map<Id, string | null>();
  let engine: Engine | null = null;
  /** The appearance the kept drawing of the protagonist was made from, as text; null when none is kept. */
  let selfDrawn: string | null = null;

  /** A text of the story, printed for the protagonist of the game followed. */
  const tell = (text: string): string => (engine ? engine.tell(text) : text);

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

  function caption(character: Id): { name: string; role: string } {
    const def = story.characters[character];
    return { name: tell(def?.name ?? character), role: tell(def?.role ?? '') };
  }

  function selfCaption(): { name: string; role: string } {
    return { name: tell(OWN.name), role: 'The accused' };
  }

  /**
   * The id of the kept drawing of the protagonist, drawn afresh whenever
   * they are not who was drawn last (another game has been begun or
   * resumed); null when there is nothing to show.
   */
  function selfDrawingId(): string | null {
    if (!engine) return null;
    let wanted: string;
    let markup = '';
    try {
      const appearance = engine.state.who.appearance;
      wanted = JSON.stringify(appearance);
      if (wanted === selfDrawn) return SELF_ID;
      markup = art.self(appearance);
    } catch {
      // A game from before there was a protagonist, or a head that cannot be drawn: no card.
      return null;
    }
    keep.querySelector(`#${SELF_ID}`)?.remove();
    selfDrawn = null;
    const holder = document.createElementNS(SVG, 'g');
    holder.innerHTML = markup;
    const drawing = holder.firstElementChild;
    if (!drawing) return null;
    drawing.setAttribute('id', SELF_ID);
    keep.appendChild(drawing);
    selfDrawn = wanted;
    return SELF_ID;
  }

  /** `said` is how the portrait is announced: a character's name, or the protagonist's with what they are. */
  function showLarge(id: string, name: string, role: string, said: string): void {
    const dialog = openDialog(host, { label: `Portrait: ${said}`, className: 'lightbox', shutOnSurround: true });
    const shut = button('lightbox-close', 'Put it back', () => dialog.shut());
    shut.dataset['autofocus'] = 'yes';
    const card = el('div', 'card card-large');
    card.appendChild(picture(id));
    dialog.box.append(card, el('p', { class: 'who lightbox-name', text: name }));
    if (role) dialog.box.appendChild(el('p', { class: 'lightbox-role', text: role }));
    dialog.box.appendChild(shut);
    // A tap anywhere on a portrait puts it back.
    dialog.box.addEventListener('click', () => dialog.shut());
    dialog.focus();
  }

  function cardOf(id: string, name: string, role: string, said: string): HTMLButtonElement {
    const card = el('button', { class: 'card', type: 'button', aria: { label: `${said}: show the portrait` } });
    card.appendChild(picture(id));
    card.addEventListener('click', (event) => {
      event.stopPropagation();
      showLarge(id, name, role, said);
    });
    return card;
  }

  return {
    keep,
    has: (character) => drawingId(character) !== null,
    card(character) {
      const id = drawingId(character);
      if (id === null) return null;
      const { name, role } = caption(character);
      return cardOf(id, name, role, name);
    },
    caption,
    follow(next) {
      engine = next;
    },
    hasSelf: () => selfDrawingId() !== null,
    selfCard() {
      const id = selfDrawingId();
      if (id === null) return null;
      const { name, role } = selfCaption();
      const card = cardOf(id, name, role, `${name}, the accused`);
      card.classList.add('card-self');
      return card;
    },
    selfCaption,
  };
}
