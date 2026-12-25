// The cover: the notebook shut. The title, the standing figure, and Begin
// (which opens the form on which the accused is entered), Resume, Archive
// and Settings.

import type { Art } from '../contracts.ts';
import { button, el, svgBox } from './dom.ts';

export interface CoverOptions {
  readonly title: string;
  readonly tagline: string;
  readonly version: string;
  readonly art: Art;
  /** A line about the game in progress, beginning with whose file it is ("Marta M. · Month 2 of twelve · The Offices · 14 leaves"), or null when there is none to resume. */
  readonly resume: string | null;
  onBegin(): void;
  onResume(): void;
  onArchive(): void;
  onSettings(): void;
}

/** How long "Begin again" takes no press after it has appeared under the press that asked for it, in milliseconds: as long as a double tap takes. */
const ARMING_MS = 400;

/** What stands between the parts of the line about the game in progress. */
const RESUME_BETWEEN = ' \u00B7 ';

export function buildCover(options: CoverOptions): HTMLElement {
  let figure = '';
  try {
    figure = options.art.cover();
  } catch {
    figure = '';
  }

  /** True for a short while after Begin has come to say "Begin again": it then takes no press. */
  let arming = false;
  const begin = button('cover-button cover-begin', 'Begin', (event) => {
    // The second press of a double press is not a press of its own, whatever the button has come to say meanwhile.
    if (event.detail >= 2 || arming) return;
    // Beginning again throws away the game in progress, so it is asked for twice. (It is lost only when the form is completed.)
    if (options.resume !== null && begin.dataset['armed'] !== 'yes') {
      begin.dataset['armed'] = 'yes';
      begin.textContent = 'Begin again: the file in progress is lost';
      // Asked for twice means two presses, each of them meant: a double press, or a key held down, is one.
      arming = true;
      begin.classList.add('settling');
      window.setTimeout(() => {
        arming = false;
        begin.classList.remove('settling');
      }, ARMING_MS);
      return;
    }
    options.onBegin();
  });
  begin.addEventListener('keydown', (event) => {
    // A key held down is one press, however long it is held.
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  });

  const actions = el('nav', { class: 'cover-actions', aria: { label: 'The notebook' } });
  // A press that falls where Begin is taking none does not take the focus off it.
  actions.addEventListener('mousedown', (event) => {
    if (arming) event.preventDefault();
  });
  if (options.resume !== null) {
    const resume = button('cover-button', 'Resume', options.onResume);
    // Whose file, the month, the chapter and the leaves: each is kept whole, and the line breaks between them.
    const note = el('span', 'cover-button-note');
    const parts = options.resume.split(RESUME_BETWEEN);
    for (const [i, part] of parts.entries()) {
      if (i > 0) note.appendChild(document.createTextNode(' '));
      note.appendChild(el('span', { class: 'cover-note-part', text: i < parts.length - 1 ? `${part} \u00B7` : part }));
    }
    resume.appendChild(note);
    actions.append(resume, begin);
  } else {
    actions.append(begin);
  }
  actions.appendChild(el('div', 'cover-pair', button('cover-button lesser', 'Archive', options.onArchive), button('cover-button lesser', 'Settings', options.onSettings)));

  return el(
    'main',
    'screen cover',
    el('span', { class: 'cover-strap', aria: { hidden: 'true' } }),
    el(
      'div',
      'cover-label',
      el('h1', { class: 'cover-title', text: options.title }),
      el('p', { class: 'cover-tagline', text: options.tagline }),
      figure ? svgBox(figure, 'cover-figure', 'A thin man in a long coat, standing, drawn in ballpoint on ruled paper.') : null,
    ),
    actions,
    el('p', { class: 'cover-version', text: `v${options.version}` }),
  );
}
