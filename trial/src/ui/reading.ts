// The Reading: at the end of every game the file is typed out on the sheet,
// leaf by leaf, in order. A tap skips to the end of it.

import type { FileLeaf } from '../contracts.ts';
import { el, lessMotion } from './dom.ts';
import type { Sheet } from './sheet.ts';

export interface Reading {
  /** Types out everything that is left at once. */
  skip(): void;
}

export interface ReadingOptions {
  readonly sheet: Sheet;
  readonly leaves: readonly FileLeaf[];
  /** Plays one of the interface's sounds. */
  cue(id: string): void;
  onDone(): void;
}

const TICK_MS = 36;
const LETTERS_PER_TICK = 3;
/** One key is heard for every few that are struck: a machine, not a hailstorm. */
const TICKS_PER_KEY = 3;

export function startReading(options: ReadingOptions): Reading {
  const { sheet, leaves } = options;
  const list = el('ol', { class: 'leaves typed', aria: { label: 'The file, leaf by leaf' } });
  const box = el('div', 'e reading', el('h3', { class: 'e-place reading-head', text: 'The Reading' }), list);
  sheet.append(box);

  let leaf = 0;
  let letter = 0;
  let ticks = 0;
  let item: HTMLLIElement | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let finished = false;

  function finish(): void {
    if (finished) return;
    finished = true;
    if (timer !== null) clearInterval(timer);
    timer = null;
    options.onDone();
  }

  function skip(): void {
    if (finished) return;
    if (item) item.textContent = leaves[leaf]?.text ?? '';
    for (let i = item ? leaf + 1 : leaf; i < leaves.length; i++) list.appendChild(el('li', { text: leaves[i]?.text ?? '' }));
    if (leaves.length === 0) list.appendChild(el('li', { class: 'panel-empty', text: 'Nothing was entered.' }));
    leaf = leaves.length;
    finish();
    sheet.bringIntoView(null);
  }

  function tick(): void {
    const text = leaves[leaf]?.text;
    if (text === undefined) {
      finish();
      return;
    }
    if (!item) {
      item = el('li');
      list.appendChild(item);
      letter = 0;
      sheet.bringIntoView(item);
    }
    letter = Math.min(text.length, letter + LETTERS_PER_TICK);
    item.textContent = text.slice(0, letter);
    if (ticks++ % TICKS_PER_KEY === 0) options.cue('type');
    if (letter >= text.length) {
      item = null;
      leaf++;
      if (leaf >= leaves.length) finish();
    }
  }

  if (lessMotion() || leaves.length === 0) skip();
  else timer = setInterval(tick, TICK_MS);

  return { skip };
}
