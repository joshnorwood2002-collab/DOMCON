// The rules of the game as pure functions of (story, state): what a condition
// evaluates to, what a voice's rating is and what it is made of, how large a
// meter can be, what stage the proceedings are at, what the odds of a check
// are, which options a choice offers and what a place looks like. Nothing
// here changes the state, so the engine, the save loader and the tests can
// all ask the same questions and be sure of getting the same answers.

import type {
  AddressDef,
  CheckDef,
  Disposition,
  Expr,
  GameState,
  Id,
  ModView,
  Modifier,
  Op,
  OptionDef,
  Particulars,
  PlaceView,
  Pronouns,
  Protagonist,
  RatingPart,
  SpotView,
  Story,
  WayView,
} from '../contracts.ts';

/** The numbers the engine keeps by itself, with the words shown for them where a rating is taken apart. */
const SPECIAL_NAMES: Readonly<Record<string, string>> = {
  leaves: 'Leaves in the file',
  stage: 'Stage of the proceedings',
  doors_tried: 'Doors tried',
  doors_untried: 'Doors left untried',
  month: 'Months of the trial',
  inked: 'Paragraphs in ink',
};

// Ids are lowercase words, and `constructor` is one: a plain `table[id]` would
// find Object's own machinery under that name. Every lookup goes through these.

/** `table[id]`, but only when the table itself has that entry. */
export function lookup<T>(table: Readonly<Record<string, T>>, id: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined;
}

/** True when a set kept as a record (flags, seen, chosen, fired...) has the key. */
export function isSet(set: Readonly<Record<string, true>>, key: string): boolean {
  return lookup(set, key) === true;
}

/** A number kept in a record (counters, meters, items, ratings), or 0 when it is not there. */
export function numberIn(table: Readonly<Record<string, number>>, id: string): number {
  const v = lookup(table, id);
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

// ---------------------------------------------------------------- modifiers

/** A modifier that applies right now, with the name of the idea or item it comes from. */
export interface AppliedModifier {
  readonly mod: Modifier;
  readonly source: string;
}

/**
 * Every modifier in force: an idea's `during` while it is in pencil (which,
 * for an endless idea, is for as long as it is kept), its `after` once it is
 * in ink, and the bonus of each kind of item carried, once however many are
 * carried.
 */
export function activeModifiers(story: Story, state: GameState): AppliedModifier[] {
  const out: AppliedModifier[] = [];
  for (const id of Object.keys(story.ideas)) {
    const def = story.ideas[id];
    const mine = lookup(state.ideas, id);
    if (!def || !mine) continue;
    const mods = mine.status === 'mulling' ? def.during : mine.status === 'held' ? def.after : [];
    for (const mod of mods) out.push({ mod, source: def.name });
  }
  for (const id of Object.keys(story.items)) {
    const def = story.items[id];
    if (!def || numberIn(state.items, id) <= 0) continue;
    for (const mod of def.bonus) out.push({ mod, source: def.name });
  }
  return out;
}

/** A flag reads as set when the script set it, when an earlier game earned it, or while an idea or item says so. */
export function flagIsSet(story: Story, state: GameState, flag: Id): boolean {
  if (isSet(state.flags, flag)) return true;
  if (flag.startsWith('before_') && state.before.includes(flag.slice('before_'.length))) return true;
  return activeModifiers(story, state).some((a) => a.mod.m === 'flag' && a.mod.id === flag);
}

// ---------------------------------------------------------------- numbers

/** The most stages the proceedings have: the file may go on growing, the stage does not. */
const LAST_STAGE = 5;

/**
 * The stage of the proceedings, 1 to 5: the first, and one more for every
 * Rules.leavesPerStage leaves in the file. A favourable leaf counts exactly
 * as much as an unfavourable one.
 */
export function stageOf(story: Story, state: GameState): number {
  const per = story.rules.leavesPerStage;
  // A script that sets no size for a stage has only the one.
  if (!(per > 0)) return 1;
  return 1 + Math.min(LAST_STAGE - 1, Math.floor(state.file.length / per));
}

/** How many paragraphs of the Submission are in ink. */
function inked(state: GameState): number {
  let n = 0;
  for (const id of Object.keys(state.ideas)) if (lookup(state.ideas, id)?.status === 'held') n++;
  return n;
}

/** One of the numbers the engine keeps by itself. Unknown names read as 0. */
export function specialNumber(story: Story, state: GameState, id: Id): number {
  switch (id) {
    case 'leaves':
      return state.file.length;
    case 'stage':
      return stageOf(story, state);
    case 'doors_tried':
      return Object.keys(state.doorsTried).length;
    case 'doors_untried': {
      let n = 0;
      for (const key of Object.keys(state.doorsSeen)) if (!isSet(state.doorsTried, key)) n++;
      return n;
    }
    case 'month':
      return state.chapter === null ? 0 : (lookup(story.chapters, state.chapter)?.month ?? 0);
    case 'inked':
      return inked(state);
    default:
      return 0;
  }
}

/** What a voice has gained by growing by itself. */
function growth(story: Story, state: GameState, voice: Id): number {
  const grows = lookup(story.voices, voice)?.grows;
  if (!grows || !(grows.per > 0)) return 0;
  const n = grows.kind === 'counter' ? numberIn(state.counters, grows.id) : specialNumber(story, state, grows.id);
  return Math.max(0, Math.floor(n / grows.per));
}

/**
 * A voice's rating before its cap: base, growth and modifiers, never below 0.
 * Kept apart so that ratingParts and effectiveRating cannot disagree.
 */
function uncappedRating(story: Story, state: GameState, voice: Id): number {
  let n = numberIn(state.ratings, voice) + growth(story, state, voice);
  for (const a of activeModifiers(story, state)) if (a.mod.m === 'voice' && a.mod.id === voice) n += a.mod.n;
  return Math.max(0, n);
}

/**
 * The ceiling a capped voice is under right now: what its meter holds at this
 * moment (not what the meter could hold). Null for a voice with no cap, or
 * one whose cap names a meter the story does not have.
 */
function capOf(story: Story, state: GameState, voice: Id): { meter: Id; at: number } | null {
  const cap = lookup(story.voices, voice)?.cap;
  if (cap === undefined || !lookup(story.meters, cap)) return null;
  return { meter: cap, at: Math.max(0, numberIn(state.meters, cap)) };
}

/** What a voice's rating is made of. The parts always add up to effectiveRating. */
export function ratingParts(story: Story, state: GameState, voice: Id): RatingPart[] {
  const def = lookup(story.voices, voice);
  if (!def) return [];
  const parts: RatingPart[] = [{ reason: 'Base', n: numberIn(state.ratings, voice) }];
  const grown = growth(story, state, voice);
  if (grown !== 0 && def.grows) {
    const of = def.grows.kind === 'counter' ? lookup(story.counters, def.grows.id)?.name : lookup(SPECIAL_NAMES, def.grows.id);
    parts.push({ reason: of ?? def.grows.id, n: grown });
  }
  for (const a of activeModifiers(story, state)) {
    if (a.mod.m === 'voice' && a.mod.id === voice && a.mod.n !== 0) parts.push({ reason: a.source, n: a.mod.n });
  }
  let sum = parts.reduce((total, part) => total + part.n, 0);
  // A rating never reads below zero; say so rather than show parts that do not add up.
  if (sum < 0) {
    parts.push({ reason: 'Cannot fall below nothing', n: -sum });
    sum = 0;
  }
  // The cap is the last word, and is shown as what it takes away.
  const cap = capOf(story, state, voice);
  if (cap && sum > cap.at) parts.push({ reason: `No higher than ${lookup(story.meters, cap.meter)?.name ?? cap.meter}`, n: cap.at - sum });
  return parts;
}

/**
 * A voice's rating as checks, gates and conditions use it: base, growth and
 * modifiers, never below 0, and then never above what its cap (a meter)
 * holds at this moment.
 */
export function effectiveRating(story: Story, state: GameState, voice: Id): number {
  if (!lookup(story.voices, voice)) return 0;
  const n = uncappedRating(story, state, voice);
  const cap = capOf(story, state, voice);
  return cap ? Math.min(n, cap.at) : n;
}

/**
 * The highest points and habit can take a voice's base rating in this game.
 * A locked voice is not theirs to raise at all (0). In a game with scores,
 * under a story with creation rules, it is the score of the voice's group and
 * the reach, and the signature's extra for the voice that was singled out;
 * never above Rules.maxRating, and simply Rules.maxRating otherwise. The
 * script's own "> raise" is bound by none of this.
 */
export function ceilingOf(story: Story, state: GameState, voice: Id): number {
  const def = lookup(story.voices, voice);
  if (!def || def.locked) return 0;
  const most = story.rules.maxRating;
  const score = lookup(state.scores, def.group);
  if (!story.creation || typeof score !== 'number' || !Number.isFinite(score)) return most;
  return Math.min(most, score + story.creation.reach + (state.signature === voice ? story.creation.signature : 0));
}

/** The most a meter can hold right now. Never below 1, so a clamp can never empty a meter. */
export function meterMax(story: Story, state: GameState, meter: Id): number {
  const def = lookup(story.meters, meter);
  if (!def) return 1;
  let n = def.base + (def.voice === undefined ? 0 : effectiveRating(story, state, def.voice)) + (def.group === undefined ? 0 : numberIn(state.scores, def.group));
  for (const a of activeModifiers(story, state)) if (a.mod.m === 'meter' && a.mod.id === meter) n += a.mod.n;
  return Math.max(1, n);
}

/**
 * Paragraphs in pencil, against how many may be at once. Endless ones count
 * for as long as they are kept; a paragraph in ink takes no room any more.
 */
export function pencilRoom(story: Story, state: GameState): { used: number; total: number } {
  let used = 0;
  for (const id of Object.keys(state.ideas)) if (lookup(state.ideas, id)?.status === 'mulling') used++;
  return { used, total: Math.max(0, story.rules.pencilSlots) };
}

// ---------------------------------------------------------------- numbers in text

/**
 * The value of anything a condition can read as a number, by its name alone:
 * one of the engine's own numbers, a voice's rating, what a meter holds, a
 * counter. Null when the story has nothing of that name.
 */
export function numberNamed(story: Story, state: GameState, id: Id): number | null {
  if (lookup(SPECIAL_NAMES, id) !== undefined) return specialNumber(story, state, id);
  if (lookup(story.voices, id)) return effectiveRating(story, state, id);
  if (lookup(story.meters, id)) return numberIn(state.meters, id);
  if (lookup(story.counters, id)) return numberIn(state.counters, id);
  return null;
}

/** Nothing is "none"; the rest are the numbers a sentence spells out. */
const NUMBER_WORDS: readonly string[] = ['none', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** A number as a sentence prints it: in words up to twelve, in figures above (and for anything that is not a plain count). */
export function numberInWords(n: number): string {
  return (Number.isInteger(n) ? NUMBER_WORDS[n] : undefined) ?? String(n);
}

/** `name` or `name:form`, what stands between the braces of a number: story/parse.ts checks them when the script is compiled. */
const NUMBER_IN_TEXT = /^([a-z][a-z0-9_]*)(?::([a-z][a-z0-9_]*))?$/;

/** Anything in braces that has no brace inside it: a number, one of the protagonist's words, or a three-way form. */
const IN_BRACES = /\{([^{}]*)\}/g;

/**
 * True when a word put in after this much of a text begins a sentence: it
 * stands first, or what comes before it ends in a full stop, a question mark
 * or an exclamation mark. Quotation marks, brackets and emphasis in between
 * are looked through. The stop after an initial (K.) ends nothing.
 */
function beginsSentence(printed: string): boolean {
  const before = printed.replace(/[\s"'\u201C\u201D\u2018\u2019*_([]+$/, '');
  if (before === '') return true;
  if (!/[.!?]$/.test(before)) return false;
  return !/(^|[^\p{L}\p{N}])\p{Lu}\.$/u.test(before);
}

/** The word with its first letter made a capital. */
function capital(word: string): string {
  const first = Array.from(word)[0] ?? '';
  return first.toUpperCase() + word.slice(first.length);
}

// ---------------------------------------------------------------- the protagonist's words

/**
 * The words that stand for the protagonist where the script has Josef K.'s:
 * `{him}`, `{his}` (before a noun), `{hers}` (standing alone) and
 * `{himself}`. Somebody who is "they" has no word for `{he}`: their letter is
 * printed there, so that no verb has to change.
 */
const PRONOUN_WORDS: Readonly<Record<Pronouns, { readonly he: string | null; readonly him: string; readonly his: string; readonly hers: string; readonly himself: string }>> = {
  he: { he: 'he', him: 'him', his: 'his', hers: 'his', himself: 'himself' },
  she: { he: 'she', him: 'her', his: 'her', hers: 'hers', himself: 'herself' },
  they: { he: null, him: 'them', his: 'their', hers: 'theirs', himself: 'themself' },
};

/** Where each pronoun's part stands in a three-way form: `{man|woman|person}`. */
const THREE_WAY: Readonly<Record<Pronouns, number>> = { he: 0, she: 1, they: 2 };

/** What is said when a story has lost the form of address somebody was given: the format's own default. */
const PLAIN_ADDRESS: AddressDef = { id: 'herr', name: 'Herr', sir: 'sir' };

/** The form of address somebody has: their own, else the story's protagonist's, else the first there is. */
function addressOf(story: Story, who: Particulars): AddressDef {
  return lookup(story.addresses, who.address) ?? lookup(story.addresses, story.protagonist.address) ?? Object.values(story.addresses)[0] ?? PLAIN_ADDRESS;
}

/**
 * What one of the protagonist's words prints for this protagonist, or null
 * when the word in the braces is not one of them. `stopFollows` says that the
 * script itself writes a full stop straight after the braces: the letter that
 * stands for "he" then brings none of its own, so that only one is printed.
 */
function protagonistWord(story: Story, who: Particulars, word: string, stopFollows: boolean): string | null {
  const words = lookup(PRONOUN_WORDS, who.pronouns) ?? PRONOUN_WORDS.he;
  switch (word) {
    case 'Josef':
      return who.forename;
    case 'K':
      return who.letter;
    case 'Herr':
      return addressOf(story, who).name;
    case 'sir':
      return addressOf(story, who).sir;
    case 'Sir':
      return capital(addressOf(story, who).sir);
    case 'he':
    case 'He':
      if (words.he === null) return stopFollows ? who.letter : `${who.letter}.`;
      return word === 'He' ? capital(words.he) : words.he;
    case 'him':
      return words.him;
    case 'Him':
      return capital(words.him);
    case 'his':
      return words.his;
    case 'His':
      return capital(words.his);
    case 'hers':
      return words.hers;
    case 'Hers':
      return capital(words.hers);
    case 'himself':
      return words.himself;
    case 'Himself':
      return capital(words.himself);
    default:
      return null;
  }
}

/**
 * A text as the player reads it, printed for a protagonist. One pass over the
 * text does all of it, and nothing that has been printed is read again: a
 * forename that looked like `{he}` would stay as it was typed.
 *
 *   - The protagonist's words (docs/STORY-FORMAT.md): `{Josef}` `{K}` `{Herr}`
 *     `{sir}` `{he}` `{him}` `{his}` `{hers}` `{himself}`, and the same with a
 *     capital where the script writes one. `{he}` for somebody who is "they"
 *     prints their letter and a full stop, and only the letter when the script
 *     follows it with a stop of its own.
 *   - A three-way form prints its part for "he", "she" or "they", as written:
 *     `{man|woman|person}`, `Yes{, my boy|, my girl|}.`
 *   - With a `state`, the text is one shown while the story is played, and its
 *     numbers are filled in as well: `{doors_tried}` becomes "three" (or
 *     "Three" where it begins a sentence, "none" for nothing, "14" above
 *     twelve) and `{doors_tried:figures}` becomes "3". The numbers are the
 *     ones a condition would read at this moment. Without a state the text is
 *     a description that is always the same, and no number is printed in it.
 *
 * Braces that are none of these are left as they are written.
 */
export function printText(story: Story, who: Particulars, text: string, state: GameState | null = null): string {
  if (!text.includes('{')) return text;
  let out = '';
  let from = 0;
  for (const found of text.matchAll(IN_BRACES)) {
    const written = found[0];
    const inner = found[1] ?? '';
    const end = found.index + written.length;
    out += text.slice(from, found.index);
    from = end;
    const word = protagonistWord(story, who, inner, text.charAt(end) === '.');
    if (word !== null) {
      out += word;
      continue;
    }
    if (inner.includes('|')) {
      const parts = inner.split('|');
      out += parts.length === 3 ? (parts[lookup(THREE_WAY, who.pronouns) ?? 0] ?? '') : written;
      continue;
    }
    const number = state === null ? null : NUMBER_IN_TEXT.exec(inner);
    const n = state === null || !number?.[1] ? null : numberNamed(story, state, number[1]);
    const form = number?.[2];
    if (n === null || (form !== undefined && form !== 'figures')) out += written;
    else if (form === 'figures') out += String(n);
    else out += beginsSentence(out) ? capital(numberInWords(n)) : numberInWords(n);
  }
  return out + text.slice(from);
}

/** A text shown while the story is played, printed for the protagonist of the game in progress, with its numbers as they stand. */
export function printLive(story: Story, state: GameState, text: string): string {
  return printText(story, state.who, text, state);
}

// ---------------------------------------------------------------- making a protagonist

/** The longest forename a protagonist may have, in characters. */
export const FORENAME_MAX = 16;

const FACE = /^[a-z0-9-]{1,24}$/;
const DRAWING = /^[a-z0-9_]{1,40}$/;
const LOOK_WORD = /^[a-z0-9_]{1,24}$/;
const LOOK_KEYS_MAX = 24;

/** The story's own protagonist, as a copy nobody else holds. */
export function ownProtagonist(story: Story): Protagonist {
  const own = story.protagonist;
  return {
    forename: own.forename,
    letter: own.letter,
    address: own.address,
    pronouns: own.pronouns,
    appearance: { face: own.appearance.face, drawing: own.appearance.drawing, look: { ...own.appearance.look } },
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function ownField(v: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(v, key) ? v[key] : undefined;
}

/** What a reader takes for one character (a letter with its accents, an emoji joined of several), where the machine can say. */
const GRAPHEMES: { segment(text: string): Iterable<{ segment: string }> } | null = (() => {
  try {
    return new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  } catch {
    return null;
  }
})();

/** The beginning of a text, at most `max` characters long, and never cut in the middle of what a reader takes for one character. */
function cutTo(text: string, max: number): string {
  if (GRAPHEMES === null) return Array.from(text).slice(0, max).join('');
  let kept = '';
  let length = 0;
  for (const { segment } of GRAPHEMES.segment(text)) {
    const size = Array.from(segment).length;
    if (length + size > max) break;
    kept += segment;
    length += size;
  }
  return kept;
}

/** A forename as it may be printed: letters and their accents composed, no brace and no control character in it, spaces single, at most FORENAME_MAX characters. Empty when nothing is left. */
function tidyForename(v: unknown): string {
  if (typeof v !== 'string') return '';
  const plain = v
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(/[{}\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, '')
    .replace(/ +/g, ' ')
    .trim();
  return cutTo(plain, FORENAME_MAX).trim();
}

/** The first letter of what is given, as a capital. Empty when there is no letter in it. */
function tidyLetter(v: unknown): string {
  if (typeof v !== 'string') return '';
  const first = /\p{L}/u.exec(v)?.[0] ?? '';
  // One letter can become two when it is made a capital (the German sharp s): the first of them is the letter.
  return Array.from(first.toUpperCase())[0] ?? '';
}

/**
 * Makes whatever it is given into a protagonist that can be played. What is
 * usable is kept (a forename trimmed and cut to length, the first letter of a
 * surname as a capital); what is not is replaced by the story's own, and in a
 * look simply left out. It believes nothing about what it is handed and never
 * throws: a save, a form and a test all come through here.
 */
export function tidyProtagonist(story: Story, who: unknown): Protagonist {
  const own = ownProtagonist(story);
  try {
    if (!isRecord(who)) return own;
    const address = ownField(who, 'address');
    const pronouns = ownField(who, 'pronouns');
    const drawn = ownField(who, 'appearance');
    let appearance = own.appearance;
    if (isRecord(drawn)) {
      const face = ownField(drawn, 'face');
      const drawing = ownField(drawn, 'drawing');
      const given = ownField(drawn, 'look');
      const look: Record<string, string> = {};
      if (isRecord(given)) {
        let kept = 0;
        for (const key of Object.keys(given)) {
          const value = given[key];
          // The art ignores what it does not know; all that is asked here is that a pair could be one of its own.
          if (kept >= LOOK_KEYS_MAX || key === '__proto__' || !LOOK_WORD.test(key) || typeof value !== 'string' || !LOOK_WORD.test(value)) continue;
          look[key] = value;
          kept++;
        }
      }
      appearance = {
        face: typeof face === 'string' && FACE.test(face) ? face : own.appearance.face,
        drawing: typeof drawing === 'string' && DRAWING.test(drawing) ? drawing : null,
        look,
      };
    }
    return {
      forename: tidyForename(ownField(who, 'forename')) || own.forename,
      letter: tidyLetter(ownField(who, 'letter')) || own.letter,
      address: typeof address === 'string' && lookup(story.addresses, address) !== undefined ? address : own.address,
      pronouns: pronouns === 'he' || pronouns === 'she' || pronouns === 'they' ? pronouns : own.pronouns,
      appearance,
    };
  } catch {
    // Something that only pretends to be plain data (a getter that throws) is nobody: the story's own stands in.
    return own;
  }
}

// ---------------------------------------------------------------- the starting character

/** The scores a build gives the groups of voices: whole numbers from 0 up, for the groups the story has. Empty for a build without any. */
export function buildScores(story: Story, build: Id): Record<Id, number> {
  const scores: Record<Id, number> = {};
  const given = lookup(story.builds, build)?.scores;
  if (!given) return scores;
  for (const group of Object.keys(story.groups)) {
    const score = lookup(given, group);
    if (typeof score === 'number' && Number.isFinite(score)) scores[group] = Math.max(0, Math.trunc(score));
  }
  return scores;
}

/** What a game would start as: the numbers a new state is given before its meters are filled. */
export interface Beginning {
  readonly ratings: Record<Id, number>;
  readonly scores: Record<Id, number>;
  readonly signature: Id | null;
  /** Points of CreationRules.points not yet placed (0 without a disposition). */
  readonly left: number;
  /** Why a game cannot be started like this, in words for the player. */
  readonly problems: string[];
}

function points(n: number): string {
  return `${n} point${n === 1 ? '' : 's'}`;
}

/**
 * Works out a starting character from a build and, when the player has made
 * their own, a disposition. From the build alone every voice has the build's
 * rating and every group the build's score. With a disposition, every voice
 * that is not locked begins at its group's score, the signature
 * CreationRules.signature higher, and the locked voices keep what the build
 * gives them. Whatever is wrong is listed, and the numbers are still worked
 * out as far as they can be, so that a form can show them while it is filled in.
 */
export function beginning(story: Story, build: unknown, disposition?: Disposition): Beginning {
  const problems: string[] = [];
  const def = typeof build === 'string' ? lookup(story.builds, build) : undefined;
  if (!def) problems.push(`There is no build called "${String(build)}".`);
  const ratings: Record<Id, number> = {};
  for (const id of Object.keys(story.voices)) ratings[id] = Math.max(0, Math.trunc(numberIn(def?.ratings ?? {}, id)));
  if (disposition === undefined || disposition === null) {
    return { ratings, scores: def ? buildScores(story, def.id) : {}, signature: null, left: 0, problems };
  }

  const rules = story.creation;
  if (!rules) problems.push('This story does not let a character be made by hand: a game starts from one of its builds.');
  const given: Record<string, unknown> = isRecord(disposition) && isRecord(disposition.scores) ? disposition.scores : {};
  const scores: Record<Id, number> = {};
  let placed = 0;
  for (const group of Object.keys(story.groups)) {
    const name = lookup(story.groups, group)?.name ?? group;
    const score = ownField(given, group);
    if (score !== undefined && (typeof score !== 'number' || !Number.isInteger(score))) {
      problems.push(`${name} has been given something that is not a whole number of points.`);
    }
    const n = typeof score === 'number' && Number.isFinite(score) ? Math.min(99, Math.max(0, Math.trunc(score))) : 0;
    scores[group] = n;
    placed += n;
    if (rules && typeof score === 'number' && Number.isInteger(score) && (score < rules.lowest || score > rules.highest)) {
      problems.push(`${name} has ${points(score)}: a group may be given no fewer than ${rules.lowest} and no more than ${rules.highest}.`);
    } else if (rules && score === undefined && rules.lowest > 0) {
      problems.push(`${name} has no points: a group may be given no fewer than ${rules.lowest} and no more than ${rules.highest}.`);
    }
  }
  for (const group of Object.keys(given)) {
    if (lookup(story.groups, group) === undefined) problems.push(`There is no group of voices called "${group}".`);
  }
  const left = rules ? rules.points - placed : 0;
  if (left > 0) problems.push(`${points(left)} ${left === 1 ? 'is' : 'are'} still to be placed.`);
  else if (left < 0) problems.push(`${points(-left)} too many ${left === -1 ? 'has' : 'have'} been placed: there are ${rules?.points ?? 0} in all.`);

  const wanted: unknown = isRecord(disposition) ? disposition.signature : null;
  let signature: Id | null = null;
  if (wanted !== null && wanted !== undefined) {
    const voice = typeof wanted === 'string' ? lookup(story.voices, wanted) : undefined;
    if (!voice) problems.push(`There is no voice called "${String(wanted)}".`);
    else if (voice.locked) problems.push(`${voice.name} cannot be singled out: nobody arrives with that voice, and it is not theirs to set.`);
    else signature = voice.id;
  }
  for (const id of Object.keys(story.voices)) {
    const voice = story.voices[id];
    if (!voice || voice.locked) continue;
    ratings[id] = numberIn(scores, voice.group) + (signature === id ? Math.max(0, Math.trunc(rules?.signature ?? 0)) : 0);
  }
  return { ratings, scores, signature, left, problems };
}

// ---------------------------------------------------------------- conditions

/** The value of an expression as a number. Conditions count as 1 when they hold and 0 when they do not. */
export function evalNumber(story: Story, state: GameState, expr: Expr): number {
  if (expr.k === 'num') return expr.v;
  if (expr.k === 'var') {
    switch (expr.kind) {
      case 'voice':
        return effectiveRating(story, state, expr.id);
      case 'meter':
        return numberIn(state.meters, expr.id);
      case 'counter':
        return numberIn(state.counters, expr.id);
      case 'special':
        return specialNumber(story, state, expr.id);
    }
  }
  return evalExpr(story, state, expr) ? 1 : 0;
}

function compare(op: '<' | '<=' | '>' | '>=' | '==' | '!=', a: number, b: number): boolean {
  switch (op) {
    case '<':
      return a < b;
    case '<=':
      return a <= b;
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    case '==':
      return a === b;
    case '!=':
      return a !== b;
  }
}

function call(state: GameState, fn: 'seen' | 'has' | 'idea' | 'mulling' | 'task' | 'done', arg: Id): boolean {
  switch (fn) {
    case 'seen':
      return isSet(state.seen, arg);
    case 'has':
      return numberIn(state.items, arg) > 0;
    case 'idea':
      return lookup(state.ideas, arg)?.status === 'held';
    case 'mulling':
      return lookup(state.ideas, arg)?.status === 'mulling';
    case 'task':
      return lookup(state.tasks, arg) === 'open';
    case 'done':
      return lookup(state.tasks, arg) === 'done';
  }
}

/** Whether a condition holds. A bare number holds when it is above zero. */
export function evalExpr(story: Story, state: GameState, expr: Expr): boolean {
  switch (expr.k) {
    case 'flag':
      return flagIsSet(story, state, expr.id);
    case 'num':
    case 'var':
      return evalNumber(story, state, expr) > 0;
    case 'not':
      return !evalExpr(story, state, expr.e);
    case 'and':
      return evalExpr(story, state, expr.a) && evalExpr(story, state, expr.b);
    case 'or':
      return evalExpr(story, state, expr.a) || evalExpr(story, state, expr.b);
    case 'cmp':
      return compare(expr.op, evalNumber(story, state, expr.a), evalNumber(story, state, expr.b));
    case 'call':
      return call(state, expr.fn, expr.arg);
  }
}

// ---------------------------------------------------------------- checks

/**
 * The exact chance that `bonus` plus K.'s die reaches `difficulty` plus the
 * Court's die, counted over the 36 ways the two dice can fall. No roll passes
 * or fails by itself, so the answer can be exactly 0 or exactly 1.
 */
export function successChance(bonus: number, difficulty: number): number {
  let wins = 0;
  for (let k = 1; k <= 6; k++) {
    for (let court = 1; court <= 6; court++) {
      if (bonus + k >= difficulty + court) wins++;
    }
  }
  return wins / 36;
}

/** What a check would be rolled with at this moment. */
export interface CheckOdds {
  /** The voice's effective rating. */
  readonly rating: number;
  /** Every modifier the script lists, with whether it applies now. */
  readonly mods: readonly ModView[];
  /** Rating plus the modifiers that apply: what is added to K.'s die. */
  readonly bonus: number;
  readonly chance: number;
}

export function checkOdds(story: Story, state: GameState, check: CheckDef): CheckOdds {
  const rating = effectiveRating(story, state, check.voice);
  const mods = check.mods.map((mod) => ({ reason: printLive(story, state, mod.reason), n: mod.n, active: evalExpr(story, state, mod.cond) }));
  const bonus = mods.reduce((total, mod) => (mod.active ? total + mod.n : total), rating);
  return { rating, mods, bonus, chance: successChance(bonus, check.difficulty) };
}

// ---------------------------------------------------------------- choices

export type ChoiceOp = Extract<Op, { op: 'choice' }>;

/** An option that is on offer, and what the player would roll if it is a check. */
export interface Offer {
  readonly def: OptionDef;
  /** A failed retryable check whose odds have not improved yet: shown, but it cannot be picked. */
  readonly locked: boolean;
  readonly odds?: CheckOdds;
}

/**
 * The options a choice offers right now, in script order. An option is left
 * out when its condition fails, when it was a ONCE option and has been picked,
 * and when it is a check that has been passed or has failed for good.
 */
export function offeredOptions(story: Story, state: GameState, choice: ChoiceOp): Offer[] {
  const out: Offer[] = [];
  for (const def of choice.options) {
    if (def.once && isSet(state.chosen, def.key)) continue;
    if (def.cond && !evalExpr(story, state, def.cond)) continue;
    if (!def.check) {
      out.push({ def, locked: false });
      continue;
    }
    const memory = lookup(state.checks, def.check.key);
    if (memory && memory.status !== 'locked') continue;
    const odds = checkOdds(story, state, def.check);
    // A locked check reopens by itself the moment the total is better than it was at the failure.
    out.push({ def, locked: memory !== undefined && odds.bonus <= memory.bonus, odds });
  }
  return out;
}

/** The choice the story is waiting at, or null when it is not waiting at one. */
export function choiceAt(story: Story, state: GameState): ChoiceOp | null {
  if (!state.at) return null;
  const op = lookup(story.nodes, state.at.node)?.ops[state.at.pc];
  return op && op.op === 'choice' ? op : null;
}

// ---------------------------------------------------------------- places

/**
 * The current location as the player sees it while looking around, or null
 * when K. is nowhere yet. A ONCE spot that has been used is gone, and among
 * the remaining spots that share an anchor only the first whose condition
 * holds is there.
 */
export function placeView(story: Story, state: GameState): PlaceView | null {
  if (state.location === null) return null;
  const def = lookup(story.locations, state.location);
  if (!def) return null;
  const art = def.art.find((a) => !a.cond || evalExpr(story, state, a.cond)) ?? def.art[def.art.length - 1];
  const spots: SpotView[] = [];
  const taken = new Set<string>();
  for (const spot of def.spots) {
    if (taken.has(spot.anchor)) continue;
    const used = isSet(state.fired, spot.key);
    if (spot.once && used) continue;
    if (spot.cond && !evalExpr(story, state, spot.cond)) continue;
    taken.add(spot.anchor);
    const view = { key: spot.key, anchor: spot.anchor, label: printLive(story, state, spot.label), usedBefore: used };
    spots.push(spot.character === undefined ? view : { ...view, character: spot.character });
  }
  const ways: WayView[] = [];
  for (const way of def.ways) {
    if (way.cond && !evalExpr(story, state, way.cond)) continue;
    ways.push({ key: way.key, anchor: way.anchor, label: printLive(story, state, way.label), to: way.to });
  }
  // The name and the description are always the same, so no number is printed in them; the protagonist's words are.
  return { id: def.id, name: printText(story, state.who, def.name), about: printText(story, state.who, def.about), art: art?.id ?? '', spots, ways };
}
