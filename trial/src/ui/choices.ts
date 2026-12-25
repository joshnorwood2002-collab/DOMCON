// What stands at the end of the page when the game is waiting for the
// player: the options of a choice, or the things and ways of a place, as
// numbered paragraphs (§1, §2 ...). Number keys pick them.

import type { OptionView, PlaceView, Story } from '../contracts.ts';
import { el } from './dom.ts';
import { OWN, checkKind, difficultyName, percent, voiceName } from './words.ts';
import type { Tell } from './words.ts';

export interface Numbered {
  readonly node: HTMLElement;
  /** Picks paragraph n (from 1), as a number key does. Does nothing when there is no such paragraph or it cannot be picked. */
  pick(n: number): void;
}

function paragraph(n: number, extra: string, body: HTMLElement, onPick: (() => void) | null): HTMLLIElement {
  const item = el('button', { class: `choice${extra}`, type: 'button' }, el('span', { class: 'num', text: `§${n}` }), body);
  if (onPick) {
    item.addEventListener('click', (event) => {
      event.stopPropagation();
      onPick();
    });
  } else {
    // Still read out and still focusable, but it does nothing.
    item.setAttribute('aria-disabled', 'true');
    item.addEventListener('click', (event) => event.stopPropagation());
  }
  return el('li', {}, item);
}

function optionBody(story: Story, tell: Tell, option: OptionView): HTMLElement {
  const body = el('span', 'choice-body');
  if (option.tag !== undefined) {
    const habit = tell(story.counters[option.tag]?.name ?? option.tag);
    body.appendChild(el('span', { class: 'tag', text: habit }));
    body.appendChild(document.createTextNode(' '));
  }
  body.appendChild(el('span', { class: `label${option.action ? ' deed' : ''}`, text: option.label }));
  if (option.door) {
    body.appendChild(document.createTextNode(' '));
    body.appendChild(el('span', { class: 'not-now', text: 'Not now.' }));
  }
  if (option.check) {
    const check = option.check;
    const line = `${checkKind(check)} · ${voiceName(story, check.voice, tell)} · ${difficultyName(check.difficulty)} · ${check.locked ? 'adjourned' : percent(check.chance)}`;
    body.appendChild(el('span', { class: 'check-line', text: line }));
  }
  return body;
}

/** The options of a choice, in the order the engine gives them. `tell` prints the protagonist's words (Engine.tell). */
export function optionList(story: Story, tell: Tell, options: readonly OptionView[], choose: (key: string) => void): Numbered {
  const picks: ((() => void) | null)[] = [];
  const list = el('ol', { class: 'choices', aria: { label: tell(OWN.mayDo) } });
  options.forEach((option, index) => {
    const locked = option.check?.locked === true;
    const onPick = locked ? null : () => choose(option.key);
    picks.push(onPick);
    const extra = `${option.door ? ' door' : ''}${locked ? ' locked' : ''}${option.chosenBefore ? ' before' : ''}`;
    list.appendChild(paragraph(index + 1, extra, optionBody(story, tell, option), onPick));
  });
  return { node: list, pick: (n) => picks[n - 1]?.() };
}

/** One thing in a place that can be gone up to: a spot, or a way out. The picture marks them with the same numbers. */
export interface PlaceEntry {
  readonly n: number;
  readonly key: string;
  readonly anchor: string;
  readonly label: string;
  readonly way: boolean;
  readonly used: boolean;
}

export function placeEntries(place: PlaceView): PlaceEntry[] {
  const entries: PlaceEntry[] = [];
  for (const spot of place.spots) entries.push({ n: entries.length + 1, key: spot.key, anchor: spot.anchor, label: spot.label, way: false, used: spot.usedBefore });
  for (const way of place.ways) entries.push({ n: entries.length + 1, key: way.key, anchor: way.anchor, label: way.label, way: true, used: false });
  return entries;
}

/** The things and ways of a place, listed under its picture. */
export function placeList(place: PlaceView, entries: readonly PlaceEntry[], go: (entry: PlaceEntry) => void): Numbered {
  const list = el('ol', { class: 'choices around', aria: { label: `Looking around: ${place.name}` } });
  for (const entry of entries) {
    const body = el('span', 'choice-body');
    if (entry.way) body.appendChild(el('span', { class: 'arrow', text: '→ ', aria: { hidden: 'true' } }));
    body.appendChild(el('span', { class: 'label', text: entry.label }));
    if (entry.way) body.appendChild(el('span', { class: 'sr', text: ' (a way out)' }));
    list.appendChild(paragraph(entry.n, `${entry.way ? ' way' : ' spot'}${entry.used ? ' before' : ''}`, body, () => go(entry)));
  }
  return { node: list, pick: (n) => {
    const entry = entries[n - 1];
    if (entry) go(entry);
  } };
}
