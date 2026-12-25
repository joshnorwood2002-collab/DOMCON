// The Archive, reached from the cover: the endings as frames, filled for
// those that have been reached on this device and empty for the rest, and a
// last frame, "Actual acquittal", which is always empty. Under it the legends
// accumulate, one for each game completed, each contradicting the one before.

import type { Story } from '../contracts.ts';
import { openDialog } from './dialog.ts';
import { button, el } from './dom.ts';
import type { ArchiveEntry } from './store.ts';
import { countWord, leavesText } from './words.ts';

/** The legends of old acquittals, in the order they are told. */
export const LEGENDS: readonly string[] = [
  'It is told that in the time of the old judges a man was acquitted outright because he never once asked what he was accused of. The file was burned in the stove of the lowest office. The stove is still shown. It is a different stove in every account.',
  'Others have it that he asked every day, at the same door, in the same words, for eleven years, and was acquitted to be rid of him. There was no fire. The file was simply not to be found, which with this Court comes to the same thing and has never happened.',
  'In a third telling it was a woman, and she was acquitted because a judge of the highest rank happened to be standing in the corridor when she fainted. Nobody of that rank has ever been seen in a corridor. That is why it is told.',
  'The painter\'s father painted it, they say: an accused walking out through the great door with his hat on, and the doorkeepers bowing. The picture hung in a judge\'s bedroom and is the only evidence. It shows the wrong kind of hat for the period.',
  'According to the ushers nobody was ever acquitted. A file was once mislaid for a generation, the accused died of old age at liberty, and the legend grew out of the funeral, which several officials attended in error.',
  'The last of them says that every one of the legends is true and concerns the same man, acquitted six times in six ways, each acquittal being required to cancel the one before.',
];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-30" as "30 November 2026"; anything else as it came. */
export function dateText(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const month = MONTH_NAMES[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : iso;
}

/** How many legends are told after so many games completed. */
export function legendsTold(completed: number): number {
  return Math.min(LEGENDS.length, Math.max(0, Math.trunc(completed)));
}

function frame(className: string, ...inside: (Node | null)[]): HTMLElement {
  const mat = el('div', 'frame-mat');
  for (const node of inside) if (node) mat.appendChild(node);
  return el('li', `frame ${className}`, mat);
}

/**
 * Opens the Archive. `entries` is every file closed on this device, in order.
 * An ending's caption is the one kept with the file, as it was printed for
 * that accused; `tell` prints the script's caption for a file that kept none.
 */
export function openArchive(host: HTMLElement, story: Story, entries: readonly ArchiveEntry[], tell: (text: string) => string): void {
  const dialog = openDialog(host, { label: 'Archive', className: 'sheet-dialog archive' });
  const box = dialog.box;
  const done = button('small-button dialog-done', 'Back', () => dialog.shut());
  done.dataset['autofocus'] = 'yes';
  box.appendChild(el('div', 'dialog-head', el('h2', { class: 'panel-head', text: 'Archive' }), done));

  const frames = el('ol', { class: 'frames', aria: { label: 'The endings' } });
  for (const ending of Object.values(story.endings)) {
    const times = entries.filter((entry) => entry.id === ending.id);
    const last = times[times.length - 1];
    if (!last) {
      frames.appendChild(frame('empty', el('span', { class: 'sr', text: 'An ending not yet reached.' })));
      continue;
    }
    frames.appendChild(
      frame(
        'reached',
        el('h3', { class: 'frame-name', text: ending.name }),
        el('p', { class: 'frame-about', text: last.about ?? tell(ending.about) }),
        // Whose file it was. A file closed before the accused had a name of their own says nothing.
        last.who ? el('p', { class: 'typed frame-whose', text: `In the matter of ${last.who}` }) : null,
        el('p', { class: 'typed frame-when', text: `${dateText(last.date)}. ${leavesText(last.leaves)}.` }),
        times.length > 1 ? el('p', { class: 'typed frame-when', text: `Reached ${countWord(times.length)} times.` }) : null,
      ),
    );
  }
  // The last frame has its name on a plate under it, and nothing in it, ever.
  const acquittal = frame('empty acquittal-frame', el('span', { class: 'sr', text: 'This frame is empty.' }));
  acquittal.appendChild(el('h3', { class: 'who frame-plate', text: 'Actual acquittal' }));
  frames.appendChild(acquittal);
  box.appendChild(frames);

  const told = legendsTold(entries.length);
  const legends = el('ol', { class: 'legends', aria: { label: 'The legends of actual acquittal' } });
  for (let i = 0; i < told; i++) legends.appendChild(el('li', { class: 'legend', text: LEGENDS[i] ?? '' }));
  box.appendChild(
    el(
      'section',
      'acquittal',
      el('h3', { class: 'panel-title', text: 'Actual acquittal: the legends' }),
      told > 0 ? legends : el('p', { class: 'panel-empty acquittal-none', text: 'It is known only from legends. None has been told yet.' }),
    ),
  );
  dialog.focus();
}
