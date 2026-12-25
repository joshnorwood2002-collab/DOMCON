// The form a new game begins with: three leaves of the notebook on which the
// accused is entered. Particulars (a forename, the one letter of a surname, a
// form of address, how the file is to refer to them); the description of the
// person (a head from the sheet, and the wardrobe); and the disposition (the
// points placed on the groups of voices, and one voice singled out). A story
// without rules for making a character has no third leaf.
//
// The form arrives filled in, so that Next, Next, Open the file is enough,
// and every line of it can be corrected. Nothing is lost by turning back and
// forth: the three leaves are kept, and only shown and put away. Nor is
// anything lost by leaving: whenever the form changes it hands over a draft
// of itself, and it can be built again from one. Everything that needs no
// page (who the office enters, what is accepted, the words, how a draft is
// kept and read) is in accused.ts; the styles are in creation.css.
//
// One button at the foot is Next on one leaf and "Open the file" on the
// last, and the other is Back and then "Back to the cover": so for a short
// while after a leaf has turned neither takes a press, and the second press
// of a double press is never a press of its own.

import type { Appearance, Art, Disposition, Draft, Engine, Id, LookChoice, Particulars, Pronouns } from '../contracts.ts';
import {
  FIRST_SENTENCE,
  HEADS_PER_SHEET,
  asksForSignature,
  draughtsmansChoice,
  completeLook,
  enterSomebody,
  forenameKept,
  forenameRoom,
  headNumber,
  headWord,
  leftText,
  letterKept,
  numbersFrom,
  particularsOf,
  plainDisposition,
  readyMadeFor,
  refusals,
  rulesText,
  scoreText,
  seedFor,
  signatureText,
  supposedLook,
  whose,
} from './accused.ts';
import type { FormDraft, Made, ParticularsField, Typed } from './accused.ts';
import { button, clear, el, fitText, svgBox } from './dom.ts';
import { countWord } from './words.ts';

export interface CreationOptions {
  readonly engine: Engine;
  readonly art: Art;
  /** The build a new game starts from: it gives the voices nobody sets their ratings. */
  readonly build: Id;
  /** Whom the form arrives filled in with. */
  readonly entered: Made;
  /**
   * True when `entered` is nobody's choice but the office's own supposing.
   * The description is then supposed again when the pronouns are corrected,
   * for as long as nothing of it has been chosen by hand.
   */
  readonly supposed?: boolean;
  /** The form as it was last left, if it was left unfinished: it is shown again as it stood. */
  readonly draft?: FormDraft | null;
  /** Drives the office's other entries and the draughtsman's decisions. */
  readonly seed: number;
  /** The first leaf's way back: to the cover, with nothing begun. */
  onBack(): void;
  /** The file is to be opened. Returns why it could not be, in words, or null when the game has begun. */
  onDone(made: Made): string | null;
  /** Something on the form has changed, or a leaf was turned: this is how it now stands, to be kept. */
  onDraft?(draft: FormDraft): void;
}

export interface Creation {
  /** The screen, to be put in the stage. */
  readonly root: HTMLElement;
  /** Puts the focus on the heading of the leaf that is showing. Call once the screen is in the page. */
  focus(): void;
}

/** One of the three leaves, built once and kept. */
interface Leaf {
  readonly title: string;
  readonly section: HTMLElement;
  readonly heading: HTMLElement;
  /** Brings what the leaf shows up to date with what has been entered. Called whenever it is turned to. */
  sync(): void;
  /** True when the leaf can be left as it stands. Otherwise it says why in words, shows itself and puts the focus there. */
  accept(): boolean;
}

const PRONOUNS: readonly { readonly value: Pronouns; readonly label: string }[] = [
  { value: 'he', label: 'he' },
  { value: 'she', label: 'she' },
  { value: 'they', label: 'they' },
];

/** How many of the sketchbook's heads a narrow page shows before it is asked for the rest. */
const DRAWN_FOLD = 12;
/** How many heads are drawn at one go before the page is let breathe. */
const HEADS_AT_ONCE = 4;
/** The most sheets of heads the office will draw. */
const SHEETS_MOST = 12;
/**
 * How long the two buttons at the foot take no press from a finger or a
 * mouse after a leaf has turned, in milliseconds. A double tap takes about
 * this long: anything shorter lets its second press through.
 */
export const SETTLE_MS = 400;

let serial = 0;

/** A ticked box and its words: one answer of a question on the form. The input covers the whole of it. */
function answer(name: string, value: string, className: string, checked: boolean, pick: () => void, ...inside: (Node | null)[]): { label: HTMLLabelElement; input: HTMLInputElement } {
  const input = el('input', 'answer-input');
  input.type = 'radio';
  input.name = name;
  input.value = value;
  input.checked = checked;
  input.addEventListener('change', () => {
    if (input.checked) pick();
  });
  const label = el('label', `answer ${className}`, input, el('span', { class: 'answer-box', aria: { hidden: 'true' } }));
  for (const node of inside) if (node) label.appendChild(node);
  return { label, input };
}

/** A question with its answers: a radio group under its own small heading. */
function question(legend: string, className: string): { box: HTMLElement; answers: HTMLElement } {
  const id = `creation-q${++serial}`;
  const answers = el('div', 'answers');
  const box = el('div', { class: `question ${className}`, role: 'radiogroup', aria: { labelledby: id } }, el('p', { class: 'set-legend', id, text: legend }), answers);
  return { box, answers };
}

export function buildCreation(options: CreationOptions): Creation {
  const { engine, art, build } = options;
  const story = engine.story;
  const uid = ++serial;

  const wardrobe: readonly LookChoice[] = (() => {
    try {
      return art.wardrobe();
    } catch {
      return [];
    }
  })();
  const faces: readonly Id[] = (() => {
    try {
      return art.faces();
    } catch {
      return [];
    }
  })();
  const self = (appearance: Appearance): string => {
    try {
      return art.self(appearance);
    } catch {
      return '';
    }
  };

  // ---------------------------------------------------------------- what has been entered

  const entered = {
    forename: '',
    letter: '',
    address: story.protagonist.address,
    pronouns: 'he' as Pronouns,
    face: headWord(1),
    drawing: null as Id | null,
    look: {} as Record<string, string>,
    scores: {} as Record<Id, number>,
    signature: null as Id | null,
    /** The ready-made disposition chosen, or 'own'. */
    choice: 'own' as Id | 'own',
  };
  /** The last particulars that could be accepted: the texts are told for them while something is being corrected. */
  let lastGood: Particulars = { forename: options.entered.who.forename, letter: options.entered.who.letter, address: options.entered.who.address, pronouns: options.entered.who.pronouns };
  /** How many times the office has been asked for somebody else, and the draughtsman to decide. */
  let asked = 0;
  /**
   * True once anything of the description was chosen by hand: a head, an
   * answer of the wardrobe, or the draughtsman asked to decide. Until then
   * the description is the office's own supposing, and is supposed again
   * when the pronouns are corrected; after it, nothing of it is ever changed
   * behind the accused's back.
   */
  let byHand = options.draft ? options.draft.byHand : options.supposed !== true;
  /** What the office supposes of somebody the file calls he, she or they: kept, so that correcting the pronouns back brings the first description back. */
  const supposedFor = new Map<Pronouns, Record<string, string>>();

  function take(made: Made): void {
    const who = made.who;
    entered.forename = who.forename;
    entered.letter = who.letter;
    entered.address = who.address;
    entered.pronouns = who.pronouns;
    takeAppearance(who.appearance);
    takeDisposition(made.disposition);
  }

  function takeDisposition(given: Disposition | null): void {
    if (story.creation && given) {
      const plain = plainDisposition(story, given);
      entered.scores = { ...plain.scores };
      entered.signature = plain.signature;
      entered.choice = readyMadeFor(story, plain) ?? 'own';
    } else if (story.creation) {
      // Nobody's disposition was handed over: the least of everything, and the rest to be placed.
      entered.scores = {};
      for (const group of Object.keys(story.groups)) entered.scores[group] = story.creation.lowest;
      entered.signature = null;
      entered.choice = 'own';
    }
  }

  function takeAppearance(appearance: Appearance): void {
    entered.face = appearance.face;
    entered.drawing = appearance.drawing !== null && faces.includes(appearance.drawing) ? appearance.drawing : null;
    entered.look = completeLook(art, appearance);
  }

  /** From here on the description is the office's own supposing for the pronouns now entered, and for no others yet. */
  function supposedAfresh(): void {
    byHand = false;
    supposedFor.clear();
    supposedFor.set(entered.pronouns, { ...entered.look });
  }

  /**
   * The pronouns have been corrected. While the description is still the
   * office's own supposing it is supposed again, for whoever the file now
   * says the accused is: the head stays, the hair, the beard and the dress
   * are the office's guess at such a person. Returns true when the
   * description changed.
   */
  function supposeAgain(): boolean {
    if (byHand || entered.drawing !== null) return false;
    let look = supposedFor.get(entered.pronouns);
    if (!look) {
      const which = PRONOUNS.findIndex((option) => option.value === entered.pronouns);
      const guess = supposedLook(wardrobe, entered.pronouns, numbersFrom(seedFor(options.seed ^ 0x3c6ef372, asked * PRONOUNS.length + which)));
      look = completeLook(art, { face: entered.face, drawing: null, look: guess });
      supposedFor.set(entered.pronouns, look);
    }
    if (JSON.stringify(look) === JSON.stringify(entered.look)) return false;
    entered.look = { ...look };
    return true;
  }

  const typed = (): Typed => ({ forename: entered.forename, letter: entered.letter, address: entered.address, pronouns: entered.pronouns });
  /** The particulars as they would be kept, or, while something is missing, as they last could be. */
  function particulars(): Particulars {
    const now = particularsOf(engine, typed());
    if (now) lastGood = now;
    return now ?? { ...lastGood, address: entered.address, pronouns: entered.pronouns };
  }
  const tell = (text: string): string => engine.tell(text, particulars());
  const appearance = (): Appearance => ({ face: entered.face, drawing: entered.drawing, look: { ...entered.look } });
  const disposition = (): Disposition => ({ scores: { ...entered.scores }, signature: entered.signature });

  take(options.entered);
  if (options.draft) {
    // The form was left unfinished: it stands again as it stood, with whatever was missing still missing.
    const left = options.draft;
    entered.forename = left.typed.forename;
    entered.letter = left.typed.letter;
    if (Object.prototype.hasOwnProperty.call(story.addresses, left.typed.address)) entered.address = left.typed.address;
    if (PRONOUNS.some((option) => option.value === left.typed.pronouns)) entered.pronouns = left.typed.pronouns;
    takeAppearance(left.appearance);
    if (left.disposition) takeDisposition(left.disposition);
  }
  if (!byHand) supposedAfresh();

  // ---------------------------------------------------------------- the frame of the screen

  const names = story.creation ? ['Particulars of the accused', 'Description of the person', 'Disposition'] : ['Particulars of the accused', 'Description of the person'];
  /** The leaf that is showing, counting from 0. A form left unfinished opens again at the leaf it was left on. */
  let at = options.draft ? Math.min(names.length - 1, Math.max(0, Math.trunc(options.draft.leaf) || 0)) : 0;

  /** The form as it now stands, for whoever keeps it. */
  const draftNow = (): FormDraft => ({ typed: typed(), appearance: appearance(), disposition: story.creation ? disposition() : null, leaf: at, byHand });
  /** The form as it was last handed over, as text: it is handed over again only when something of it has changed. */
  let keptAs = '';
  function keep(): void {
    const now = draftNow();
    const text = JSON.stringify(now);
    if (text === keptAs) return;
    keptAs = text;
    options.onDraft?.(now);
  }

  const card = el('span', { class: 'card creation-card', role: 'img', aria: { label: 'The accused, as drawn' } });
  const count = el('p', 'creation-count');
  const name = el('p', 'who creation-name');
  const line = el('p', 'creation-line');
  const side = el(
    'header',
    'creation-side',
    el('div', 'creation-strap', card, el('span', { class: 'creation-band', aria: { hidden: 'true' } })),
    el('div', 'creation-caption', count, name, line),
  );
  /** Said to a screen reader when something on the form was changed for the player. */
  const said = el('p', { class: 'sr', role: 'status', aria: { live: 'polite' } });
  const page = el('div', { class: 'creation-page', role: 'region', aria: { label: 'The form' } });

  // The two buttons at the foot say something else on the next leaf, in the
  // same place: a second quick press would be a press of what they have
  // become. So after a leaf has turned they take no press from a finger or a
  // mouse until the turn has been seen, and the second press of a double
  // press is never taken at all. A press from the keyboard needs no such
  // wait: when a leaf turns, the focus leaves the button for the heading.
  let settling = false;
  let settleTimer = 0;
  function settle(): void {
    settling = true;
    foot.classList.add('settling');
    window.clearTimeout(settleTimer);
    settleTimer = window.setTimeout(() => {
      settling = false;
      foot.classList.remove('settling');
    }, SETTLE_MS);
  }
  /** A press of a button at the foot, unless it is the tail of an earlier one. */
  function pressed(event: MouseEvent, act: () => void): void {
    // The browser counts the presses of a double press: the second is not a press of its own.
    if (event.detail >= 2) return;
    // A press that has no count came from the keyboard.
    if (event.detail > 0 && settling) return;
    act();
  }
  const back = button('small-button creation-back', 'Back', (event) => pressed(event, turnBack));
  const next = button('creation-next', 'Next', (event) => pressed(event, turnOn));
  for (const one of [back, next]) {
    // A key held down is one press, however long it is held.
    one.addEventListener('keydown', (event) => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
    });
  }
  // In the page from the start, and empty: what is written into it later is then spoken.
  const refused = el('p', { class: 'creation-refused', role: 'alert' });
  const foot = el('footer', 'creation-foot', refused, el('div', 'creation-buttons', back, next));
  // A press that falls on the foot while its buttons take none does not take the focus from the heading it was just given to.
  foot.addEventListener('mousedown', (event) => {
    if (settling) event.preventDefault();
  });
  const root = el('main', 'screen creation', side, page, foot, said);

  /**
   * Says, or takes back, why the file could not be opened. A reason is
   * written afresh each time, so that it is said again to whoever asked
   * again; taking back what was never said writes nothing.
   */
  function refuse(why: string): void {
    if (why !== '' || refused.textContent !== '') refused.textContent = why;
  }

  let drawnAs = '';
  function drawCard(): void {
    const now = appearance();
    const key = JSON.stringify(now);
    if (key === drawnAs) return;
    drawnAs = key;
    card.innerHTML = self(now);
  }

  /** The name stays on one line, in type small enough to fit: under it the line of the address must stay above the band. */
  function fitName(): void {
    if (name.isConnected) fitText(name);
  }

  function caption(): void {
    const now = particularsOf(engine, typed());
    name.textContent = now ? whose(engine, now) : 'Not yet entered';
    const address = story.addresses[entered.address]?.name ?? '';
    line.textContent = address ? `${address}; ${entered.pronouns}` : entered.pronouns;
    fitName();
  }
  // The window may be turned or made narrower while the form is open.
  if (typeof ResizeObserver === 'function') {
    let width = -1;
    new ResizeObserver((entries) => {
      const now = Math.round(entries[0]?.contentRect.width ?? 0);
      if (now === width) return;
      width = now;
      fitName();
    }).observe(side);
  }

  function heading(title: string): HTMLElement {
    const node = el('h2', 'panel-head creation-title', el('span', { class: 'sr creation-where' }), title);
    node.tabIndex = -1;
    return node;
  }

  // ================================================================ leaf 1: particulars

  function buildParticulars(): Leaf {
    const title = names[0] ?? '';
    const head = heading(title);
    const room = forenameRoom(engine);

    function field(id: string, className: string, label: string, input: HTMLInputElement, note: string): { box: HTMLElement; error: HTMLElement } {
      input.id = id;
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('aria-required', 'true');
      input.setAttribute('aria-describedby', `${id}-note ${id}-error`);
      // In the page from the start, and empty: what is written into it later is spoken as it appears,
      // also when the focus is already in the field and has nowhere to move to.
      const error = el('p', { class: 'field-error', id: `${id}-error`, role: 'alert' });
      const box = el('div', `field ${className}`, el('label', { class: 'set-legend field-label', text: label }), input, el('p', { class: 'field-note', id: `${id}-note`, text: note }), error);
      box.querySelector('label')?.setAttribute('for', id);
      return { box, error };
    }

    const forename = el('input', 'field-input');
    forename.setAttribute('autocapitalize', 'words');
    forename.setAttribute('enterkeyhint', 'next');
    const forenameField = field(`creation-forename-${uid}`, 'field-forename', 'Forename', forename, `At most ${countWord(room)} characters.`);
    const letter = el('input', 'field-input field-letter');
    letter.setAttribute('autocapitalize', 'characters');
    letter.setAttribute('enterkeyhint', 'next');
    letter.size = 1;
    const letterField = field(`creation-letter-${uid}`, 'field-surname', 'Surname', letter, 'The form has room for one letter.');
    const errors: Readonly<Record<ParticularsField, { input: HTMLInputElement; error: HTMLElement }>> = {
      forename: { input: forename, error: forenameField.error },
      letter: { input: letter, error: letterField.error },
    };

    function clearError(which: ParticularsField): void {
      const { input, error } = errors[which];
      if (error.textContent !== '') error.textContent = '';
      input.removeAttribute('aria-invalid');
    }

    /** Puts into a field what the game would keep of it, leaving the caret where it was as nearly as can be. */
    function put(input: HTMLInputElement, value: string): void {
      if (input.value === value) return;
      const caret = input.selectionStart;
      input.value = value;
      if (caret !== null && document.activeElement === input) {
        const to = Math.min(caret, value.length);
        try {
          input.setSelectionRange(to, to);
        } catch {
          // A field that cannot have a selection keeps its caret where the browser puts it.
        }
      }
    }

    function forenameChanged(settled: boolean): void {
      const raw = forename.value;
      const kept = forenameKept(engine, raw);
      // A space typed at the end is the beginning of a second name, and is left alone until the field is left.
      if (settled || raw.trim() !== kept) put(forename, kept);
      entered.forename = forename.value;
      if (kept !== '') clearError('forename');
      changed();
    }

    let letterBefore = '';
    function letterChanged(): void {
      const raw = letter.value;
      let kept = letterKept(engine, raw);
      // A second letter typed beside the first is meant to replace it.
      const marks = Array.from(raw);
      if (letterBefore !== '' && marks.length === 2 && marks.includes(letterBefore)) {
        const other = letterKept(engine, marks[0] === letterBefore ? (marks[1] ?? '') : (marks[0] ?? ''));
        if (other !== '') kept = other;
      }
      put(letter, kept);
      letterBefore = kept;
      entered.letter = kept;
      if (kept !== '') clearError('letter');
      changed();
    }

    let composing = false;
    for (const input of [forename, letter]) {
      input.addEventListener('compositionstart', () => {
        composing = true;
      });
      input.addEventListener('compositionend', () => {
        composing = false;
        if (input === forename) forenameChanged(false);
        else letterChanged();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || composing || event.isComposing) return;
        event.preventDefault();
        // A key held down is one press.
        if (event.repeat) return;
        turnOn();
      });
    }
    forename.addEventListener('input', () => {
      if (!composing) forenameChanged(false);
    });
    forename.addEventListener('change', () => forenameChanged(true));
    forename.addEventListener('blur', () => forenameChanged(true));
    letter.addEventListener('input', () => {
      if (!composing) letterChanged();
    });
    letter.addEventListener('focus', () => letter.select());

    // ---- the form of address, and how the file is to refer to them
    const address = question('Form of address', 'q-address');
    const addressInputs = new Map<Id, HTMLInputElement>();
    for (const def of Object.values(story.addresses)) {
      const made = answer(`creation-address-${uid}`, def.id, 'answer-word', def.id === entered.address, () => {
        entered.address = def.id;
        changed();
      }, el('span', { class: 'answer-text', text: def.name }));
      addressInputs.set(def.id, made.input);
      address.answers.appendChild(made.label);
    }
    const pronouns = question('The file is to say', 'q-pronouns');
    const pronounInputs = new Map<Pronouns, HTMLInputElement>();
    for (const option of PRONOUNS) {
      const made = answer(`creation-pronouns-${uid}`, option.value, 'answer-word', option.value === entered.pronouns, () => {
        entered.pronouns = option.value;
        // What the office supposed of a "he" is not what it supposes of a "she": while nobody has chosen otherwise, it supposes again.
        if (supposeAgain()) {
          drawCard();
          said.textContent = `The office has supposed the description of the person again, for \u201C${option.label}\u201D.`;
        }
        changed();
      }, el('span', { class: 'answer-text', text: option.label }));
      pronounInputs.set(option.value, made.input);
      pronouns.answers.appendChild(made.label);
    }
    const theyNote = el('p', 'field-note they-note');
    pronouns.box.appendChild(theyNote);

    // ---- as it will be entered
    const sentence = el('p', 'entry-sentence');
    const strangers = el('p', 'entry-address');
    const entry = el('section', { class: 'creation-entry typed', aria: { label: 'As it will be entered' } }, el('p', { class: 'entry-head', text: 'As it will be entered:' }), sentence, strangers);

    function preview(): void {
      const now = particularsOf(engine, typed());
      if (now) {
        sentence.textContent = engine.tell(FIRST_SENTENCE, now);
        strangers.textContent = `To strangers: ${engine.tell('{Herr} {K}.', now)}`;
        strangers.hidden = false;
      } else {
        sentence.textContent = 'Nothing can be entered until the form has a forename and a letter.';
        strangers.hidden = true;
      }
      theyNote.hidden = entered.pronouns !== 'they';
      theyNote.textContent = now ? engine.tell('This file writes the letter where another would say \u201Che\u201D: \u201C{He} rang.\u201D', now) : 'This file writes the letter where another would say \u201Che\u201D.';
    }

    function changed(): void {
      preview();
      caption();
      keep();
    }

    const another = button('small-button somebody-else', 'Have the office enter somebody else', () => {
      const before = entered.forename;
      // Somebody else altogether: never the same forename twice running.
      for (let tries = 0; tries < 8; tries++) {
        take(enterSomebody(engine, wardrobe, seedFor(options.seed, ++asked)));
        if (entered.forename !== before) break;
      }
      // Nothing of this one has been chosen by anybody but the office.
      supposedAfresh();
      clearError('forename');
      clearError('letter');
      syncAll();
      // The name ends in the full stop of its letter, which ends the sentence too.
      said.textContent = `The office has entered ${whose(engine, particulars())}`;
    });

    const section = el(
      'section',
      'creation-leaf leaf-particulars',
      head,
      el('p', { class: 'typed creation-office', text: 'The office has entered what it had. Correct in ink whatever is wrong.' }),
      el('div', 'fields', forenameField.box, letterField.box),
      address.box,
      pronouns.box,
      entry,
      el('p', 'creation-act', another),
    );

    return {
      title,
      section,
      heading: head,
      sync() {
        forename.value = entered.forename;
        letter.value = entered.letter;
        letterBefore = letterKept(engine, entered.letter);
        const a = addressInputs.get(entered.address);
        if (a) a.checked = true;
        const p = pronounInputs.get(entered.pronouns);
        if (p) p.checked = true;
        changed();
      },
      /** Says in words, beside each field, what cannot be accepted, and puts the focus on the first. */
      accept() {
        forenameChanged(true);
        const found = refusals(engine, typed());
        for (const which of ['forename', 'letter'] as const) {
          const refusal = found.find((r) => r.field === which);
          if (!refusal) {
            clearError(which);
            continue;
          }
          const { input, error } = errors[which];
          // Written afresh each time the leaf is refused, so that it is said again to whoever asked again.
          error.textContent = refusal.message;
          input.setAttribute('aria-invalid', 'true');
        }
        const first = found[0];
        if (!first) return true;
        if (at !== 0) show(0, false);
        errors[first.field].input.focus();
        return false;
      },
    };
  }

  // ================================================================ leaf 2: the description of the person

  function buildDescription(): Leaf {
    const title = names[1] ?? '';
    const head = heading(title);
    const headName = `creation-head-${uid}`;

    interface Head {
      readonly label: HTMLLabelElement;
      readonly input: HTMLInputElement;
      readonly face: HTMLElement;
      /** The word that chooses a head drawn by the office; null for one of the sketchbook's. */
      readonly word: string | null;
      readonly drawing: Id | null;
    }

    function headCard(word: string | null, drawing: Id | null, label: string): Head {
      const face = el('span', { class: 'head-face', aria: { hidden: 'true' } });
      const made = answer(headName, drawing !== null ? `d:${drawing}` : `o:${word ?? ''}`, 'head-card', false, () => {
        if (drawing !== null) entered.drawing = drawing;
        else {
          entered.drawing = null;
          entered.face = word ?? entered.face;
        }
        byHand = true;
        headChanged();
        keep();
      }, face, el('span', { class: 'sr', text: label }));
      return { label: made.label, input: made.input, face, word, drawing };
    }

    // ---- the sketchbook's heads: drawn once, and never again
    const drawn: Head[] = [];
    const drawnGrid = el('div', 'heads heads-drawn');
    for (const [i, id] of faces.entries()) {
      const one = headCard(null, id, `Sketchbook head ${i + 1}`);
      one.face.innerHTML = self({ face: entered.face, drawing: id, look: {} });
      drawn.push(one);
      drawnGrid.appendChild(one.label);
    }
    const rest = button('small-button heads-rest', `The rest of the sketchbook (${countWord(Math.max(0, drawn.length - DRAWN_FOLD))} more)`, () => {
      drawnGrid.classList.remove('folded');
      rest.hidden = true;
      drawn[DRAWN_FOLD]?.input.focus();
    });
    if (drawn.length > DRAWN_FOLD) drawnGrid.classList.add('folded');
    else rest.hidden = true;

    // ---- the office's heads: sixteen to a sheet, drawn with the look chosen
    const office: Head[] = [];
    const stale = new Set<Head>();
    const officeGrid = el('div', 'heads heads-office');
    /** A head whose word is not one of the office's numbers (a file made elsewhere) leads the sheet. */
    let onFile: Head | null = null;
    let round = 0;

    function addHeads(upTo: number): void {
      for (let n = office.length + 1; n <= Math.min(upTo, HEADS_PER_SHEET * SHEETS_MOST); n++) {
        const one = headCard(headWord(n), null, `Head ${n}`);
        one.label.dataset['stale'] = 'yes';
        office.push(one);
        stale.add(one);
        officeGrid.appendChild(one.label);
      }
      more.hidden = office.length >= HEADS_PER_SHEET * SHEETS_MOST;
    }

    function drawHead(one: Head): void {
      stale.delete(one);
      delete one.label.dataset['stale'];
      one.face.innerHTML = self({ face: one.word ?? entered.face, drawing: null, look: entered.look });
    }

    /** Draws the heads that are out of date, the chosen one first, a few at a time. */
    function drawStale(): void {
      const mine = ++round;
      const order = (): Head[] => [...stale].sort((a, b) => Number(b.input.checked) - Number(a.input.checked));
      const some = (): void => {
        if (mine !== round) return;
        for (const one of order().slice(0, HEADS_AT_ONCE)) drawHead(one);
        if (stale.size > 0) window.setTimeout(some, 0);
      };
      some();
    }

    /** The look the office's heads were last drawn with, as text. */
    let lookDrawn = JSON.stringify(entered.look);

    /** Draws again whatever the office drew with a look that has since been changed. The sketchbook's heads are never among it. */
    function refresh(): void {
      const now = JSON.stringify(entered.look);
      if (now !== lookDrawn) {
        lookDrawn = now;
        for (const one of onFile ? [onFile, ...office] : office) {
          stale.add(one);
          one.label.dataset['stale'] = 'yes';
        }
      }
      drawStale();
    }

    const more = button('small-button heads-more', `${countWord(HEADS_PER_SHEET).replace(/^./, (c) => c.toUpperCase())} more heads`, () => {
      const first = office.length;
      addHeads(office.length + HEADS_PER_SHEET);
      drawStale();
      office[first]?.input.focus();
    });

    // ---- the wardrobe
    interface Group {
      readonly choice: LookChoice;
      readonly value: HTMLElement;
      readonly inputs: Map<string, HTMLInputElement>;
    }
    const groups: Group[] = [];
    const wardrobeList = el('div', 'wardrobe');
    for (const choice of wardrobe) {
      const bodyId = `creation-w${uid}-${choice.key}`;
      const value = el('span', 'wardrobe-value');
      const toggle = el('button', { class: 'wardrobe-toggle', type: 'button', aria: { expanded: 'false', controls: bodyId } }, el('span', { class: 'wardrobe-name', text: choice.name }), el('span', { class: 'sr', text: ': ' }), value, el('span', { class: 'wardrobe-arrow', aria: { hidden: 'true' } }));
      const body = el('div', { class: 'wardrobe-body answers', id: bodyId, role: 'radiogroup', aria: { label: choice.name } });
      body.hidden = true;
      toggle.addEventListener('click', () => {
        const open = body.hidden;
        body.hidden = !open;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      const inputs = new Map<string, HTMLInputElement>();
      for (const option of choice.values) {
        const made = answer(`creation-w${uid}-${choice.key}`, option.value, 'answer-word', entered.look[choice.key] === option.value, () => {
          entered.look[choice.key] = option.value;
          byHand = true;
          value.textContent = option.name;
          drawCard();
          refresh();
          keep();
        }, el('span', { class: 'answer-text', text: option.name }));
        inputs.set(option.value, made.input);
        body.appendChild(made.label);
      }
      groups.push({ choice, value, inputs });
      wardrobeList.appendChild(el('div', { class: 'wardrobe-group', data: { key: choice.key } }, toggle, body));
    }
    const aside = el('p', { class: 'field-note wardrobe-aside', text: 'A head from the sketchbook is taken as it was drawn. The wardrobe does not apply to it, and is put aside.' });

    function headChanged(): void {
      const fromSketchbook = entered.drawing !== null;
      aside.hidden = !fromSketchbook;
      wardrobeList.hidden = fromSketchbook;
      drawCard();
    }

    const decide = button('small-button draughtsman', 'Let the draughtsman decide', () => {
      takeAppearance(draughtsmansChoice(wardrobe, faces, entered.pronouns, numbersFrom(seedFor(options.seed ^ 0x5bd1e995, ++asked))));
      // Asked for by the accused, and seen: it is theirs now, and the office supposes nothing more.
      byHand = true;
      sync();
      keep();
      const chosen = [...drawn, ...office].find((one) => one.input.checked);
      said.textContent = `The draughtsman has decided: ${chosen?.label.querySelector('.sr')?.textContent?.toLowerCase() ?? 'a head'}.`;
    });

    function sync(): void {
      // The head that is chosen is on the sheet, whichever it is.
      const n = headNumber(entered.face);
      if (n === null && (onFile === null || onFile.word !== entered.face)) {
        onFile?.label.remove();
        onFile = headCard(entered.face, null, 'The head on the file');
        onFile.label.dataset['stale'] = 'yes';
        stale.add(onFile);
        officeGrid.prepend(onFile.label);
      }
      addHeads(Math.max(office.length, HEADS_PER_SHEET, Math.ceil((n ?? 1) / HEADS_PER_SHEET) * HEADS_PER_SHEET));
      const chosen = entered.drawing !== null ? drawn.find((one) => one.drawing === entered.drawing) : n === null ? onFile : office[n - 1];
      for (const one of [...drawn, ...office, ...(onFile ? [onFile] : [])]) one.input.checked = one === chosen;
      if (chosen && drawn.indexOf(chosen) >= DRAWN_FOLD) {
        drawnGrid.classList.remove('folded');
        rest.hidden = true;
      }
      for (const group of groups) {
        const now = entered.look[group.choice.key];
        for (const [value, input] of group.inputs) input.checked = value === now;
        group.value.textContent = group.choice.values.find((option) => option.value === now)?.name ?? '';
      }
      headChanged();
      refresh();
    }

    const sheet = el('div', { class: 'heads-sheet', role: 'radiogroup', aria: { label: 'The head' } });
    if (drawn.length > 0) sheet.append(el('h3', { class: 'panel-title', text: 'From the sketchbook' }), drawnGrid, el('p', 'creation-act heads-rest-row', rest), el('h3', { class: 'panel-title', text: 'Drawn by the office' }));
    else sheet.append(el('h3', { class: 'panel-title', text: 'The sheet of heads' }));
    sheet.append(officeGrid);

    const section = el(
      'section',
      'creation-leaf leaf-description',
      head,
      el('p', { class: 'typed creation-office', text: 'The accused is to be drawn. A head is chosen from the sheet; the rest is a matter of dress.' }),
      el('p', 'creation-act', decide),
      sheet,
      el('p', 'creation-act', more),
      el('h3', { class: 'panel-title', text: 'The wardrobe' }),
      aside,
      wardrobeList,
    );

    return { title, section, heading: head, sync, accept: () => true };
  }

  // ================================================================ leaf 3: the disposition

  function buildDisposition(): Leaf {
    const title = names[2] ?? '';
    const head = heading(title);
    const rules = story.creation;
    /** Texts read from the script, told again whenever the particulars have changed. */
    const told: { readonly node: HTMLElement; readonly text: string }[] = [];
    const telling = (node: HTMLElement, text: string): HTMLElement => {
      told.push({ node, text });
      node.textContent = tell(text);
      return node;
    };

    // ---- ready-made, or the player's own
    const ready = question('Ready-made, or the accused\u2019s own', 'q-disposition');
    const choiceInputs = new Map<string, HTMLInputElement>();
    const choiceName = `creation-disposition-${uid}`;
    for (const def of Object.values(story.dispositions)) {
      const made = answer(choiceName, def.id, 'disposition-card', false, () => {
        const plain = plainDisposition(story, def);
        entered.scores = { ...plain.scores };
        entered.signature = plain.signature;
        entered.choice = def.id;
        update();
      }, el('span', 'disposition-words', telling(el('span', 'who disposition-name'), def.name), telling(el('span', 'disposition-about'), def.about)));
      choiceInputs.set(def.id, made.input);
      ready.answers.appendChild(made.label);
    }
    {
      const made = answer(choiceName, 'own', 'disposition-card', false, () => {
        entered.choice = 'own';
        update();
      }, el('span', 'disposition-words', el('span', { class: 'who disposition-name', text: 'Your own' }), el('span', { class: 'disposition-about', text: 'The points as placed by hand, below.' })));
      choiceInputs.set('own', made.input);
      ready.answers.appendChild(made.label);
    }

    // ---- what is left, and what stands in the way
    const left = el('p', { class: 'typed creation-left', role: 'status', aria: { live: 'polite' } });
    const problemList = el('ul', 'creation-problem-list');
    const problems = el('div', { class: 'creation-problems', role: 'group', aria: { label: 'What stands in the way' } }, el('p', { class: 'creation-problems-head', text: 'The file cannot be opened as it stands.' }), problemList);
    problems.tabIndex = -1;

    // ---- the groups, their points and their voices
    interface GroupRow {
      readonly id: Id;
      readonly name: string;
      readonly score: HTMLElement;
      readonly scoreSaid: HTMLElement;
      readonly fewer: HTMLButtonElement;
      readonly more: HTMLButtonElement;
    }
    interface VoiceRow {
      readonly id: Id;
      readonly input: HTMLInputElement | null;
      readonly numbers: HTMLElement;
    }
    const groupRows: GroupRow[] = [];
    const voiceRows: VoiceRow[] = [];
    const signatureName = `creation-signature-${uid}`;
    const groupsBox = el('div', { class: 'creation-groups', role: 'radiogroup', aria: { label: 'The voice singled out' } });

    /**
     * One point more or fewer. At its limit a button refuses the press and
     * stays where it is, with the focus on it: were the focus handed to its
     * neighbour, a second press of the same key would take the point back.
     */
    function step(row: GroupRow, by: number): void {
      if (!rules) return;
      const now = entered.scores[row.id] ?? 0;
      const to = Math.min(rules.highest, Math.max(rules.lowest, now + by));
      if (to === now) return;
      entered.scores[row.id] = to;
      entered.choice = 'own';
      update();
      said.textContent = scoreText(row.name, to);
    }

    for (const group of Object.values(story.groups)) {
      const groupName = engine.tell(group.name, particulars());
      const score = el('span', { class: 'creation-score-n', aria: { hidden: 'true' } });
      const scoreSaid = el('span', 'sr');
      const row: GroupRow = {
        id: group.id,
        name: groupName,
        score,
        scoreSaid,
        fewer: button('small-button stepper-button', '\u2212', () => step(row, -1)),
        more: button('small-button stepper-button', '+', () => step(row, 1)),
      };
      row.fewer.setAttribute('aria-label', `${groupName}: one point fewer`);
      row.more.setAttribute('aria-label', `${groupName}: one point more`);
      groupRows.push(row);
      let emblem = '';
      try {
        emblem = art.emblem(group.id);
      } catch {
        emblem = '';
      }
      const voices = el('ul', 'creation-voices');
      for (const voice of Object.values(story.voices)) {
        if (voice.group !== group.id) continue;
        const numbers = el('span', 'typed voice-numbers');
        const words = el('span', 'voice-words', telling(el('span', 'who voice-name'), voice.name), numbers, telling(el('span', 'voice-about'), voice.about));
        if (voice.locked) {
          numbers.textContent = 'Not set on this form. Nobody arrives with it.';
          voices.appendChild(el('li', { class: 'voice-pick voice-locked', data: { voice: voice.id } }, words));
          voiceRows.push({ id: voice.id, input: null, numbers });
          continue;
        }
        const made = answer(signatureName, voice.id, 'voice-pick', false, () => {
          entered.signature = voice.id;
          entered.choice = 'own';
          update();
        }, words);
        made.label.dataset['voice'] = voice.id;
        voices.appendChild(el('li', 'voice-item', made.label));
        voiceRows.push({ id: voice.id, input: made.input, numbers });
      }
      groupsBox.appendChild(
        el(
          'section',
          { class: 'creation-group', data: { group: group.id } },
          el(
            'div',
            'creation-group-head',
            el('h3', 'panel-title creation-group-name', emblem ? svgBox(emblem, 'emblem') : null, el('span', { text: groupName })),
            el('div', { class: 'stepper', role: 'group', aria: { label: `${groupName}: points` } }, row.fewer, el('span', 'creation-score typed', score, scoreSaid), row.more),
          ),
          telling(el('p', 'creation-group-about'), group.about),
          voices,
        ),
      );
    }

    // ---- what the reserves would hold
    const meters = el('dl', 'creation-meters typed');
    const meterValues = new Map<Id, HTMLElement>();
    for (const meter of Object.values(story.meters)) {
      const value = el('dd', 'creation-meter-value');
      meterValues.set(meter.id, value);
      meters.appendChild(el('div', { class: 'creation-meter', data: { meter: meter.id } }, telling(el('dt', 'creation-meter-name'), meter.name), value));
    }

    function draft(): Draft | null {
      try {
        return engine.draft(build, disposition());
      } catch {
        return null;
      }
    }

    /** A button that can do nothing more says so and keeps its place: it is not taken out of the order of the Tab key, and the focus is not thrown off it. */
    function limit(one: HTMLButtonElement, reached: boolean): void {
      if (reached) one.setAttribute('aria-disabled', 'true');
      else one.removeAttribute('aria-disabled');
    }

    /** The sentences about a voice's numbers, each kept whole: where the column is narrow the line breaks between them. */
    function numbersOf(...sentences: string[]): Node[] {
      const nodes: Node[] = [];
      for (const [i, sentence] of sentences.entries()) {
        if (i > 0) nodes.push(document.createTextNode(' '));
        nodes.push(el('span', { class: 'voice-number', text: sentence }));
      }
      return nodes;
    }

    function update(): void {
      const now = draft();
      for (const [id, input] of choiceInputs) input.checked = id === entered.choice;
      for (const row of groupRows) {
        const score = entered.scores[row.id] ?? 0;
        row.score.textContent = String(score);
        row.scoreSaid.textContent = scoreText(row.name, score);
        limit(row.fewer, !rules || score <= rules.lowest);
        limit(row.more, !rules || score >= rules.highest);
      }
      for (const row of voiceRows) {
        if (!row.input) continue;
        row.input.checked = row.id === entered.signature;
        const begins = now?.ratings[row.id] ?? 0;
        const taught = now?.ceilings[row.id] ?? begins;
        const sentences = [`Begins at ${begins}.`, `Can be taught to ${taught}.`, ...(row.id === entered.signature ? ['Singled out.'] : [])];
        if (row.numbers.textContent !== sentences.join(' ')) row.numbers.replaceChildren(...numbersOf(...sentences));
      }
      for (const [id, value] of meterValues) value.textContent = String(now?.meters[id] ?? 0);
      left.textContent = leftText(story, now?.left ?? 0);
      const found = now ? [...now.problems] : ['The disposition cannot be worked out.'];
      // The form's own rule, which the engine does not keep for it: where the points are placed by hand, one voice is singled out.
      if (now && entered.signature === null && entered.choice === 'own' && asksForSignature(story)) found.push('No voice has been singled out: the accused is to choose one.');
      clear(problemList);
      for (const problem of found) problemList.appendChild(el('li', { text: problem }));
      problems.hidden = found.length === 0;
      refuse('');
      keep();
    }

    const section = el('section', 'creation-leaf leaf-disposition', head);
    for (const sentence of rulesText(story)) section.appendChild(el('p', { class: 'typed creation-office', text: sentence }));
    section.append(
      ready.box,
      left,
      problems,
      el('p', { class: 'field-note signature-note', text: `${signatureText(story)} The accused chooses which, among the voices that can be taught.` }),
      groupsBox,
      el('h3', { class: 'panel-title', text: 'What the reserves would hold' }),
      meters,
    );

    return {
      title,
      section,
      heading: head,
      sync() {
        for (const { node, text } of told) node.textContent = tell(text);
        update();
      },
      /** While anything stands in the way the last button does nothing but point at it. */
      accept() {
        update();
        if (problems.hidden) return true;
        const mine = builders.length - 1;
        if (at !== mine) show(mine, false);
        problems.scrollIntoView({ block: 'center' });
        problems.focus({ preventScroll: true });
        return false;
      },
    };
  }

  // ---------------------------------------------------------------- turning the leaves

  const builders: readonly (() => Leaf)[] = story.creation ? [buildParticulars, buildDescription, buildDisposition] : [buildParticulars, buildDescription];
  const leaves: (Leaf | undefined)[] = builders.map(() => undefined);

  /** The leaf with this number, built the first time it is asked for. */
  function leaf(n: number): Leaf | undefined {
    const builder = builders[n];
    if (!builder) return undefined;
    let made = leaves[n];
    if (!made) {
      made = builder();
      leaves[n] = made;
      made.section.hidden = true;
      // Kept in the order of the form, whichever was built first.
      const after = leaves.slice(n + 1).find((other) => other !== undefined);
      page.insertBefore(made.section, after?.section ?? null);
      // A leaf may be built without ever having been shown: a form left on its last leaf opens there, and
      // "Open the file" looks every leaf over. It must hold what has been entered before it is asked anything.
      made.sync();
    }
    return made;
  }

  /** Every leaf that has been built shows what has been entered: the office has entered somebody else. */
  function syncAll(): void {
    for (const made of leaves) made?.sync();
    drawCard();
    caption();
  }

  function show(n: number, takeFocus: boolean): void {
    const made = leaf(n);
    if (!made) return;
    // Another leaf: the buttons at the foot are about to say something else.
    if (n !== at) settle();
    at = n;
    for (const [i, other] of leaves.entries()) if (other) other.section.hidden = i !== n;
    const where = `Leaf ${n + 1} of ${builders.length}`;
    root.dataset['leaf'] = String(n + 1);
    count.textContent = where;
    const sr = made.heading.querySelector('.creation-where');
    if (sr) sr.textContent = `${where}. `;
    back.textContent = n === 0 ? 'Back to the cover' : 'Back';
    next.textContent = n === builders.length - 1 ? 'Open the file' : 'Next';
    refuse('');
    made.sync();
    drawCard();
    caption();
    page.scrollTop = 0;
    if (takeFocus) made.heading.focus({ preventScroll: true });
    keep();
  }

  function turnBack(): void {
    if (at === 0) options.onBack();
    else show(at - 1, true);
  }

  function turnOn(): void {
    if (!(leaf(at)?.accept() ?? true)) return;
    if (at < builders.length - 1) {
      show(at + 1, true);
      return;
    }
    // The last leaf: everything is looked over once more, and the file is opened.
    for (let n = 0; n < builders.length; n++) if (!(leaf(n)?.accept() ?? true)) return;
    const now = particularsOf(engine, typed());
    if (!now) return;
    const who = engine.tidy({ ...now, appearance: appearance() });
    const why = options.onDone({ who, disposition: story.creation ? disposition() : null });
    if (why !== null) refuse(why);
  }

  // The form as it arrives is not a draft of anything: it is kept only once something on it has been changed.
  keptAs = JSON.stringify(draftNow());
  show(at, false);

  return {
    root,
    focus() {
      leaves[at]?.heading.focus({ preventScroll: true });
      // Now that the form is in the page, the name can be measured.
      fitName();
    },
  };
}
