// What each thing on the record looks like on the sheet: narration, a
// character's line, the protagonist's own words, a voice's pencil note, a typed file line,
// the strip of form for a check, a coincidence, a small notice, a place, a
// chapter's calendar leaf, an ending. One function per kind; each returns a
// node ready to be put on the page.

import type { Art, CheckResult, GameEvent, Id, Story } from '../contracts.ts';
import { el, svgBox } from './dom.ts';
import { blotSvg, dieSvg, tickSvg } from './marks.ts';
import type { Portraits } from './portraits.ts';
import { OWN, checkKind, difficultyName, monthText, noticeText, signed, stampWord, voiceName } from './words.ts';
import type { Tell } from './words.ts';

export interface EntryContext {
  readonly story: Story;
  readonly art: Art;
  readonly portraits: Portraits;
  /**
   * Prints the protagonist's words into a text read straight from the story
   * (Engine.tell). What arrives in an event is printed already and is not
   * put through it again.
   */
  readonly tell: Tell;
}

/**
 * Who the last thing on the page belonged to, so that a second line from the
 * same person does not repeat the name and the card.
 */
export interface Continuity {
  last: string | null;
}

const emblems = new Map<Id, string>();

function emblem(ctx: EntryContext, group: Id): string {
  let mark = emblems.get(group);
  if (mark === undefined) {
    try {
      mark = ctx.art.emblem(group);
    } catch {
      mark = '';
    }
    emblems.set(group, mark);
  }
  return mark;
}

/** A group's pen-drawn mark, as decoration. */
export function emblemBox(ctx: EntryContext, group: Id): HTMLElement | null {
  const mark = emblem(ctx, group);
  return mark ? svgBox(mark, 'emblem') : null;
}

function narration(text: string): HTMLElement {
  return el('p', { class: 'e e-narr', text });
}

function said(ctx: EntryContext, character: Id, text: string, cont: Continuity): HTMLElement {
  const name = ctx.tell(ctx.story.characters[character]?.name ?? character);
  const key = `character:${character}`;
  const again = cont.last === key;
  cont.last = key;
  const hasCard = ctx.portraits.has(character);
  const entry = el('div', `e e-said${hasCard ? ' has-card' : ''}${again ? ' again' : ''}`);
  if (!again) {
    const card = ctx.portraits.card(character);
    if (card) entry.appendChild(card);
  }
  const body = el('div', 'said-body');
  if (!again) body.appendChild(el('span', { class: 'who fit', text: name }));
  else body.appendChild(el('span', { class: 'sr', text: `${name}: ` }));
  body.appendChild(el('p', { text }));
  entry.appendChild(body);
  return entry;
}

/**
 * The protagonist's own words. They have their card at the left as anybody
 * who speaks has: on a phone there is no strap beside the page, and this is
 * where their portrait is on the sheet. A protagonist who cannot be drawn has
 * no card, and the words are set a little indented instead.
 */
function ownWords(ctx: EntryContext, text: string, action: boolean, cont: Continuity): HTMLElement {
  const again = cont.last === 'k';
  cont.last = 'k';
  const hasCard = ctx.portraits.hasSelf();
  const entry = el('div', `e e-k${action ? ' deed' : ''}${hasCard ? ' has-card' : ''}${again ? ' again' : ''}`);
  if (hasCard && !again) {
    const card = ctx.portraits.selfCard();
    if (card) entry.appendChild(card);
  }
  const letter = ctx.tell(OWN.letter);
  const body = el('div', 'said-body');
  body.appendChild(again ? el('span', { class: 'sr', text: `${letter}: ` }) : el('span', { class: 'who', text: letter }));
  body.appendChild(el('p', { text }));
  entry.appendChild(body);
  return entry;
}

function voice(ctx: EntryContext, id: Id, text: string): HTMLElement {
  const def = ctx.story.voices[id];
  const head = el('span', 'voice-head', def ? emblemBox(ctx, def.group) : null, el('span', { class: 'who fit', text: voiceName(ctx.story, id, ctx.tell) }));
  return el('div', 'e e-voice', head, el('p', { text }));
}

function fileLine(text: string): HTMLElement {
  return el('div', 'e e-file', svgBox(tickSvg(text), 'tick'), el('p', {}, el('span', { class: 'file-word', text: 'FILE' }), ' ', text));
}

function check(ctx: EntryContext, result: CheckResult): HTMLElement {
  const kind = checkKind(result);
  const word = stampWord(result);
  const name = voiceName(ctx.story, result.voice, ctx.tell);
  const letter = ctx.tell(OWN.letter);
  const level = difficultyName(result.difficulty);
  const slips = result.mods.reduce((sum, mod) => sum + mod.n, 0);
  const [mine, theirs] = result.dice;

  const kParts = [`rating ${result.rating}`];
  if (result.mods.length > 0) kParts.push(`slips ${signed(slips)}`);
  kParts.push(`die ${mine}`);

  const side = (who: string, die: string, parts: string, total: number): HTMLElement =>
    el(
      'div',
      'check-side',
      svgBox(die, 'die'),
      el(
        'div',
        'check-sum',
        el('span', 'check-first', el('span', { class: 'check-who', text: who }), ' ', el('b', { class: 'check-total', text: String(total) })),
        el('span', { class: 'check-parts', text: parts }),
      ),
    );

  const visual = el(
    'div',
    { class: 'check-body', aria: { hidden: 'true' } },
    el('p', { class: 'check-head' }, el('b', { text: kind }), ` · ${name} · ${level}`),
    result.forced ? el('p', { class: 'check-title', text: result.title }) : null,
    el(
      'div',
      'check-rows',
      side(letter, dieSvg(mine, 'k', result.key), kParts.join(' · '), result.total),
      side('THE COURT', dieSvg(theirs, 'court', result.key), `difficulty ${result.difficulty} · die ${theirs}`, result.against),
      el('span', { class: `stamp stamp-${word.toLowerCase()}`, text: word }),
    ),
  );
  if (result.mods.length > 0) {
    const list = el('ul', 'slips');
    for (const mod of result.mods) list.appendChild(el('li', {}, el('b', { text: signed(mod.n) }), el('span', { text: mod.reason })));
    visual.appendChild(list);
  }

  const spoken =
    `${kind === 'HEARING' ? 'Hearing' : 'Application'}, ${ctx.tell(ctx.story.voices[result.voice]?.name ?? result.voice)}, ${level}. ` +
    (result.forced ? `${result.title} ` : '') +
    `${letter} rolls ${mine} and has ${result.total}. The Court rolls ${theirs} and has ${result.against}. ` +
    result.mods.map((mod) => `${signed(mod.n)}: ${mod.reason}. `).join('') +
    `${word.charAt(0)}${word.slice(1).toLowerCase()}.`;
  return el('div', `e e-check ${result.success ? 'passed' : 'failed'}`, el('span', { class: 'sr', text: spoken }), visual);
}

function coincidence(text: string): HTMLElement {
  return el('p', 'e e-coin', svgBox(blotSvg(text), 'blot'), text);
}

function notice(text: string): HTMLElement {
  return el('p', { class: 'e e-notice', text });
}

function place(ctx: EntryContext, id: Id): HTMLElement {
  return el('h3', { class: 'e e-place', text: ctx.tell(ctx.story.locations[id]?.name ?? id) });
}

function chapter(ctx: EntryContext, id: Id): HTMLElement {
  const def = ctx.story.chapters[id];
  if (!def) return el('h2', { class: 'e e-chapter', text: id });
  return el(
    'div',
    'e e-chapter',
    el(
      'div',
      'leaf',
      el('span', { class: 'leaf-month', text: monthText(def.month) }),
      el('span', { class: 'leaf-number', text: String(def.month), aria: { hidden: 'true' } }),
      el('h2', { class: 'leaf-name', text: ctx.tell(def.name) }),
      el('span', { class: 'leaf-date', text: ctx.tell(def.date) }),
    ),
  );
}

function ending(ctx: EntryContext, id: Id): HTMLElement {
  return el('div', 'e e-ending', el('span', { class: 'ending-rule', aria: { hidden: 'true' } }), el('h2', { class: 'ending-name', text: ctx.tell(ctx.story.endings[id]?.name ?? id) }));
}

/** A graphite line of the interface's own: "Resumed.", and the like. */
export function aside(text: string): HTMLElement {
  return el('p', { class: 'e e-aside', text });
}

/**
 * The node for one event, or null for the ones that leave no mark on the
 * page (sounds, and the changes that are deliberately not shown).
 */
export function entryFor(ctx: EntryContext, event: GameEvent, cont: Continuity): HTMLElement | null {
  switch (event.t) {
    case 'line':
      switch (event.who.kind) {
        case 'narrator':
          cont.last = null;
          return narration(event.text);
        case 'k':
          return ownWords(ctx, event.text, false, cont);
        case 'character':
          return said(ctx, event.who.id, event.text, cont);
        case 'voice':
          cont.last = null;
          return voice(ctx, event.who.id, event.text);
        case 'file':
          cont.last = null;
          return fileLine(event.text);
      }
      return null;
    case 'echo':
      return ownWords(ctx, event.text, event.action, cont);
    case 'check':
      cont.last = null;
      return check(ctx, event.result);
    case 'coincidence':
      cont.last = null;
      return coincidence(event.text);
    case 'notice': {
      const text = noticeText(ctx.story, event.notice, ctx.tell);
      return text === null ? null : notice(text);
    }
    case 'chapter':
      cont.last = null;
      return chapter(ctx, event.id);
    case 'place':
      cont.last = null;
      return place(ctx, event.id);
    case 'ending':
      cont.last = null;
      return ending(ctx, event.id);
    case 'sound':
      return null;
  }
}
