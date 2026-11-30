// The cover: the notebook shut. The title, the standing figure, and Begin,
// Resume, Archive and Settings. (Archive and Settings are placeholders here:
// the buttons are present and say "soon".)

import type { Art } from '../contracts.ts';
import { button, el, svgBox } from './dom.ts';

export interface CoverOptions {
  readonly title: string;
  readonly tagline: string;
  readonly version: string;
  readonly art: Art;
  /** A line about the game in progress ("Month 2 · The Offices · 14 leaves"), or null when there is none to resume. */
  readonly resume: string | null;
  onBegin(): void;
  onResume(): void;
}

export function buildCover(options: CoverOptions): HTMLElement {
  let figure = '';
  try {
    figure = options.art.cover();
  } catch {
    figure = '';
  }

  const begin = button('cover-button', 'Begin', () => {
    // Beginning again throws away the game in progress, so it is asked for twice.
    if (options.resume !== null && begin.dataset['armed'] !== 'yes') {
      begin.dataset['armed'] = 'yes';
      begin.textContent = 'Begin again: the file in progress is lost';
      return;
    }
    options.onBegin();
  });

  const actions = el('nav', { class: 'cover-actions', aria: { label: 'The notebook' } });
  if (options.resume !== null) {
    const resume = button('cover-button', 'Resume', options.onResume);
    resume.appendChild(el('span', { class: 'cover-button-note', text: options.resume }));
    actions.append(resume, begin);
  } else {
    actions.append(begin);
  }
  for (const label of ['Archive', 'Settings']) {
    const later = el('button', { class: 'cover-button later', type: 'button', disabled: true }, label, el('span', { class: 'cover-button-note', text: 'soon' }));
    actions.appendChild(later);
  }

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
