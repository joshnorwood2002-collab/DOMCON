// The sheet: one continuous ruled page that grows downward. It takes the
// events the engine returned and puts them on the page a line at a time,
// waiting for a tap (or all at once, when the setting says so), keeps the
// newest line in view, and holds whatever stands at the foot of the page:
// the Continue button while lines are waiting, then the choices.
//
// Every entry is given a row of its own, and a voice's note is put in a box
// that shares the row of the line it follows. On a phone that changes nothing:
// the page is read straight down. On a wide page the stylesheet makes the page
// a grid of two columns, and the notes then stand in the left margin beside
// their lines, a row growing to hold whichever of the two is the taller.

import type { GameEvent, Settings } from '../contracts.ts';
import { add, button, clear, el, fitText, lessMotion } from './dom.ts';
import { aside, entryFor } from './entries.ts';
import type { Continuity, EntryContext } from './entries.ts';

export interface SheetHooks {
  /** Each event as it reaches the page, in order (also the ones that leave no mark, such as sounds). */
  onEvent(event: GameEvent): void;
  /** Everything that was played has been shown. */
  onSettled(): void;
}

export interface Sheet {
  /** The scrolling page. */
  readonly root: HTMLElement;
  /** Plays what the engine returned. The first line shows at once; the rest wait their turn. */
  play(events: readonly GameEvent[]): void;
  /** Puts a saved record back on the page at once, without sound or waiting. */
  restore(events: readonly GameEvent[]): void;
  /** A graphite line of the interface's own. */
  note(text: string): void;
  /** Adds a node of the caller's own to the end of the page and brings it into view. */
  append(node: HTMLElement): void;
  /** What stands at the foot of the page after the last line: the choices, or nothing. */
  setFoot(node: HTMLElement | null): void;
  /** True while lines are still waiting to be shown. */
  pending(): boolean;
  /** Shows the next waiting line. Returns false when there was none. */
  advance(): boolean;
  /** Shows everything that is waiting, at once. */
  flush(): void;
  /** Empties the page. */
  clear(): void;
  setPace(pace: Settings['pace']): void;
  /** Brings the end of the page into view, keeping the given node's top on screen when it can. */
  bringIntoView(from: HTMLElement | null): void;
  /** Sizes every name on the page to fit again: the page has changed width, or the size of its type. */
  refit(): void;
}

interface Step {
  readonly events: GameEvent[];
  /** The entry this step is about: a line, K.'s words, a check, a card. Null for a step of small things only. */
  readonly main: GameEvent | null;
}

function isEntry(event: GameEvent): boolean {
  return event.t === 'line' || event.t === 'echo' || event.t === 'check' || event.t === 'coincidence' || event.t === 'chapter' || event.t === 'ending';
}

/**
 * Groups events into the steps the player taps through. Small things (a
 * notice, a sound) arrive with the line they follow; a change of place leads
 * the line it comes before.
 */
function stepsOf(events: readonly GameEvent[]): Step[] {
  const steps: Step[] = [];
  let lead: GameEvent[] = [];
  let current: Step | null = null;
  for (const event of events) {
    if (isEntry(event)) {
      current = { events: [...lead, event], main: event };
      lead = [];
      steps.push(current);
    } else if (event.t !== 'place' && current && lead.length === 0) {
      current.events.push(event);
    } else {
      lead.push(event);
    }
  }
  if (lead.length > 0) {
    if (current) current.events.push(...lead);
    else steps.push({ events: lead, main: null });
  }
  return steps;
}

export function createSheet(ctx: EntryContext, hooks: SheetHooks): Sheet {
  const page = el('div', { class: 'page', role: 'log', aria: { live: 'polite', label: 'The record' } });
  const more = button('continue', 'Continue', (event) => {
    event.stopPropagation();
    step();
  });
  more.hidden = true;
  const footSlot = el('div', 'foot-slot');
  const foot = el('div', 'foot', more, footSlot);
  const root = el('div', { class: 'sheet', role: 'region', aria: { label: 'The sheet' } }, page, foot);
  // Reachable from the keyboard, so that the arrow keys can scroll it.
  root.tabIndex = 0;

  const cont: Continuity = { last: null };
  /** The row of the last entry on the page, and the box of margin notes that goes with it, if it has one yet. */
  let row = 0;
  let notes: HTMLElement | null = null;
  let queue: Step[] = [];
  let pace: Settings['pace'] = 'line';
  let settledOwed = false;
  let settling = false;

  function bringIntoView(from: HTMLElement | null): void {
    const view = root.clientHeight;
    const end = root.scrollHeight;
    let target = end - view;
    if (from) {
      // Never push the top of what is new off the screen: it is read from its first word.
      const top = from.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
      target = Math.min(target, top - 10);
    }
    target = Math.max(0, target);
    if (target <= root.scrollTop + 1) return;
    if (lessMotion() || typeof root.scrollTo !== 'function') root.scrollTop = target;
    else root.scrollTo({ top: target, behavior: 'smooth' });
  }

  /** Puts an entry on a new row of the page. */
  function onNewRow(node: HTMLElement): void {
    row++;
    notes = null;
    node.style.gridRow = String(row);
    page.appendChild(node);
  }

  /** Puts a voice's note with the line it follows. */
  function inMargin(node: HTMLElement): void {
    if (!notes) {
      notes = el('div', 'notes');
      notes.style.gridRow = String(Math.max(1, row));
      page.appendChild(notes);
    }
    notes.appendChild(node);
  }

  function put(event: GameEvent, fresh: boolean): HTMLElement | null {
    const node = entryFor(ctx, event, cont);
    if (!node) return null;
    if (fresh && !lessMotion()) node.classList.add('fresh');
    if (event.t === 'line' && event.who.kind === 'voice') inMargin(node);
    else onNewRow(node);
    for (const name of node.querySelectorAll<HTMLElement>('.fit')) fitText(name);
    return node;
  }

  /** Puts the next step on the page. Returns its first node, if it left any. */
  function reveal(): { first: HTMLElement | null; step: Step } | null {
    const next = queue.shift();
    if (!next) return null;
    let first: HTMLElement | null = null;
    for (const event of next.events) {
      const node = put(event, true);
      first ??= node;
      hooks.onEvent(event);
    }
    return { first, step: next };
  }

  function showFoot(): void {
    const waiting = queue.length > 0;
    more.hidden = !waiting;
    footSlot.hidden = waiting;
  }

  /** One tap's worth: the next step, and with the faster pace everything up to the next card. */
  function run(openingMove: boolean): void {
    let first: HTMLElement | null = null;
    let shown = reveal();
    first = shown?.first ?? null;
    // K.'s own words were just picked by the player: what they brought comes with them.
    if (openingMove && shown?.step.main?.t === 'echo') {
      shown = reveal() ?? shown;
      first ??= shown.first;
    }
    if (pace === 'all') {
      // A chapter's card always waits for its tap.
      while (queue.length > 0 && shown?.step.main?.t !== 'chapter') {
        shown = reveal();
        first ??= shown?.first ?? null;
      }
    }
    showFoot();
    if (queue.length === 0 && settledOwed) {
      settledOwed = false;
      // Whatever is put at the foot now is brought into view below, together with what was just shown.
      settling = true;
      hooks.onSettled();
      settling = false;
    }
    bringIntoView(first);
  }

  function step(): boolean {
    if (queue.length === 0) return false;
    run(false);
    return true;
  }

  root.addEventListener('click', (event) => {
    if (queue.length === 0) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('button, a, input, select, textarea')) return;
    step();
  });

  return {
    root,
    play(events) {
      queue.push(...stepsOf(events));
      settledOwed = true;
      run(true);
    },
    restore(events) {
      for (const event of events) put(event, false);
      showFoot();
    },
    note(text) {
      cont.last = null;
      onNewRow(aside(text));
    },
    append(node) {
      cont.last = null;
      onNewRow(node);
      bringIntoView(node);
    },
    setFoot(node) {
      clear(footSlot);
      if (node) add(footSlot, node);
      showFoot();
      if (node && queue.length === 0 && !settling) bringIntoView((page.lastElementChild as HTMLElement | null) ?? node);
    },
    pending: () => queue.length > 0,
    advance: step,
    flush() {
      if (queue.length === 0) return;
      while (queue.length > 0) reveal();
      showFoot();
      if (settledOwed) {
        settledOwed = false;
        settling = true;
        hooks.onSettled();
        settling = false;
      }
      bringIntoView(null);
    },
    clear() {
      queue = [];
      settledOwed = false;
      cont.last = null;
      row = 0;
      notes = null;
      clear(page);
      clear(footSlot);
      showFoot();
      root.scrollTop = 0;
    },
    setPace(next) {
      pace = next;
    },
    bringIntoView,
    refit() {
      for (const name of page.querySelectorAll<HTMLElement>('.fit')) fitText(name);
    },
  };
}
