// The accused before there is a game: who the office enters on the form a new
// game begins with, what the form will accept, what it says about the points
// to be placed, and the protagonist it remembers from the last time. Nothing
// here touches the page, so all of it can be tested without a browser. It
// talks to the engine and the art only through the contracts.

import type { Appearance, Art, Disposition, Engine, Id, Look, LookChoice, Particulars, Pronouns, Protagonist, SaveStore, Story } from '../contracts.ts';
import { ACCUSED_SLOT, DRAFT_SLOT } from './store.ts';
import { CountWord, countWord } from './words.ts';

/** A protagonist as the form a new game begins with hands them over. */
export interface Made {
  readonly who: Protagonist;
  /** Their starting character in the player's own proportions, or null for the story's ready-made one. */
  readonly disposition: Disposition | null;
}

// ---------------------------------------------------------------- small things

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function own(v: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(v, key) ? v[key] : undefined;
}

function has<T>(table: Readonly<Record<string, T>>, id: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, id);
}

/** The build a new game starts from: the story's first. Null in a story that has none. */
export function firstBuild(story: Story): Id | null {
  return Object.keys(story.builds)[0] ?? null;
}

/** A run of numbers from 0 up to (not including) 1 that is the same every time for the same seed. */
export function numbersFrom(seed: number): () => number {
  let a = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed of its own for the nth thing drawn from one seed. */
export function seedFor(seed: number, n: number): number {
  return (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n + 1, 0xc2b2ae35)) >>> 0;
}

function pick<T>(next: () => number, list: readonly T[]): T | undefined {
  return list[Math.min(list.length - 1, Math.floor(next() * list.length))];
}

// ---------------------------------------------------------------- the clerk's list

export interface ListedName {
  readonly forename: string;
  /** An id of the story's forms of address. */
  readonly address: Id;
  readonly pronouns: Pronouns;
}

/**
 * The forenames the office enters when it has nothing better: of the place
 * and the period, and none of them anybody's in the script. Each comes with
 * the form of address and the pronouns the office supposes go with it.
 */
export const CLERKS_LIST: readonly ListedName[] = [
  { forename: 'Emil', address: 'herr', pronouns: 'he' },
  { forename: 'Otto', address: 'herr', pronouns: 'he' },
  { forename: 'Viktor', address: 'herr', pronouns: 'he' },
  { forename: 'Ludwig', address: 'herr', pronouns: 'he' },
  { forename: 'Oskar', address: 'herr', pronouns: 'he' },
  { forename: 'Hugo', address: 'herr', pronouns: 'he' },
  { forename: 'Anton', address: 'herr', pronouns: 'he' },
  { forename: 'Theodor', address: 'herr', pronouns: 'he' },
  { forename: 'Ernst', address: 'herr', pronouns: 'he' },
  { forename: 'Wenzel', address: 'herr', pronouns: 'he' },
  { forename: 'Gustav', address: 'herr', pronouns: 'he' },
  { forename: 'Leopold', address: 'doktor', pronouns: 'he' },
  { forename: 'Julius', address: 'doktor', pronouns: 'he' },
  { forename: 'Klara', address: 'fraulein', pronouns: 'she' },
  { forename: 'Ottilie', address: 'fraulein', pronouns: 'she' },
  { forename: 'Rosa', address: 'fraulein', pronouns: 'she' },
  { forename: 'Johanna', address: 'fraulein', pronouns: 'she' },
  { forename: 'Ida', address: 'fraulein', pronouns: 'she' },
  { forename: 'Olga', address: 'fraulein', pronouns: 'she' },
  { forename: 'Agnes', address: 'fraulein', pronouns: 'she' },
  { forename: 'Hedwig', address: 'frau', pronouns: 'she' },
  { forename: 'Emilie', address: 'frau', pronouns: 'she' },
  { forename: 'Therese', address: 'frau', pronouns: 'she' },
  { forename: 'Mathilde', address: 'frau', pronouns: 'she' },
  { forename: 'Margarete', address: 'frau', pronouns: 'she' },
  { forename: 'Paula', address: 'frau', pronouns: 'she' },
  { forename: 'Hermine', address: 'doktor', pronouns: 'she' },
  { forename: 'Toni', address: 'doktor', pronouns: 'they' },
  { forename: 'Sascha', address: 'doktor', pronouns: 'they' },
  { forename: 'Friedl', address: 'doktor', pronouns: 'they' },
];

/** The letters a surname is reduced to on the office's own entries. */
const LETTERS = 'ABCDEFGHLMNOPRSTVWZ';

// ---------------------------------------------------------------- how somebody is drawn

type ByPronoun = Readonly<Record<Pronouns, readonly string[]>>;

const everybody = (values: readonly string[]): ByPronoun => ({ he: values, she: values, they: values });

/**
 * What the office supposes of somebody it has not seen, for the questions of
 * the wardrobe it knows. A value named twice is twice as likely. Whatever the
 * art no longer offers is passed over, and a question not listed here is
 * answered with any of its answers.
 */
const USUAL: Readonly<Record<string, ByPronoun>> = {
  hair: {
    he: ['short', 'cropped', 'parted', 'parted', 'quiff', 'tousled', 'curls', 'bald'],
    she: ['bob', 'long', 'plait', 'bun', 'bun', 'curls', 'tousled'],
    they: ['short', 'cropped', 'parted', 'tousled', 'curls', 'bob', 'long'],
  },
  face: {
    he: ['clean', 'clean', 'clean', 'clean', 'stubble', 'moustache', 'moustache', 'goatee', 'full_beard', 'whiskers'],
    she: ['clean'],
    they: ['clean'],
  },
  head: {
    he: ['bare', 'bare', 'bare', 'bare', 'bowler', 'cap'],
    she: ['bare', 'bare', 'bare', 'bare', 'kerchief', 'shawl'],
    they: ['bare', 'bare', 'bare', 'bare', 'cap'],
  },
  dress: {
    he: ['suit', 'suit', 'frock_coat', 'overcoat', 'travelling_suit', 'jumper'],
    she: ['blouse', 'blouse', 'dress', 'dress', 'apron', 'overcoat', 'travelling_suit'],
    they: ['suit', 'overcoat', 'travelling_suit', 'jumper', 'blouse', 'smock'],
  },
  eyes: everybody(['plain', 'plain', 'plain', 'staring', 'hollow', 'shadowed']),
  extra: everybody(['none', 'none', 'none', 'none', 'spectacles']),
  age: everybody(['young', 'young', 'middle', 'middle', 'old']),
  turn: everybody(['front', 'front', 'three_quarter']),
  // No blue-black wash: see NEVER_SUPPOSED below.
  skin: everybody(['violet', 'violet', 'violet', 'paper', 'graphite', 'paper']),
  ground: everybody(['none', 'none', 'none', 'hatch', 'red', 'violet']),
  medium: everybody(['pen', 'pen', 'pen', 'colour', 'pencil']),
};

/**
 * What the office and the draughtsman never suppose, because at the size of a
 * head on the sheet no face can be made out under it. The blue-black wash is
 * so nearly the colour of the ink that whatever is drawn on it is lost,
 * whatever it is drawn in. The accused may still choose it by hand.
 */
const NEVER_SUPPOSED: Readonly<Record<string, readonly string[]>> = { skin: ['blue'] };

/** The washes that leave the skin dark. */
const DARK_WASH: readonly string[] = ['blue', 'graphite'];

/**
 * Answers that are never supposed together, for the same reason. Under a
 * dark wash on the skin a pencil line is lost altogether, a hatched ground
 * takes the outline of the head with it, and eyes that are hollow or in
 * shadow are no longer there. So a dark wash is supposed only of a head
 * drawn in ballpoint, on bare paper or a coloured ground, with its eyes as
 * they come or staring. By hand, any of them may still be chosen.
 */
const UNREADABLE: readonly { readonly key: string; readonly values: readonly string[]; readonly with: string; readonly others: readonly string[] }[] = [
  { key: 'skin', values: DARK_WASH, with: 'medium', others: ['pencil'] },
  { key: 'skin', values: DARK_WASH, with: 'ground', others: ['hatch'] },
  { key: 'skin', values: DARK_WASH, with: 'eyes', others: ['hollow', 'shadowed'] },
];

/** True when a face can still be read once this answer is added to those already supposed. */
function readable(look: Readonly<Record<string, string>>, key: string, value: string): boolean {
  if (has(NEVER_SUPPOSED, key) && (NEVER_SUPPOSED[key] ?? []).includes(value)) return false;
  return UNREADABLE.every((pair) => {
    if (key === pair.key && pair.values.includes(value)) return !pair.others.includes(look[pair.with] ?? '');
    if (key === pair.with && pair.others.includes(value)) return !pair.values.includes(look[pair.key] ?? '');
    return true;
  });
}

/**
 * True for a look the office or the draughtsman could have supposed, as far
 * as the reading of the face goes: it has no answer that is never supposed,
 * and no two that are never supposed together.
 */
export function faceCanBeRead(look: Readonly<Record<string, string>>): boolean {
  return Object.keys(look).every((key) => readable(look, key, look[key] ?? ''));
}

/**
 * An answer to every question of the wardrobe, such as the office would
 * suppose of somebody so addressed. One number is drawn for each question,
 * whatever comes of it. An answer under which the face could no longer be
 * read, given what has been supposed already, is not taken: the first of the
 * usual answers that leaves a face (the commonest) stands in its place.
 */
export function supposedLook(wardrobe: readonly LookChoice[], pronouns: Pronouns, next: () => number): Record<string, string> {
  const look: Record<string, string> = {};
  for (const choice of wardrobe) {
    const offered = choice.values.map((v) => v.value);
    const usual = has(USUAL, choice.key) ? (USUAL[choice.key]?.[pronouns] ?? []).filter((value) => offered.includes(value)) : [];
    const from = usual.length > 0 ? usual : offered;
    const drawn = pick(next, from);
    const value = drawn === undefined || readable(look, choice.key, drawn) ? drawn : (from.find((other) => readable(look, choice.key, other)) ?? drawn);
    if (value !== undefined) look[choice.key] = value;
  }
  return look;
}

/** How many heads the office draws on one sheet. */
export const HEADS_PER_SHEET = 16;

/** The word that chooses the nth head drawn by the office, counting from 1. */
export function headWord(n: number): string {
  return String(Math.max(1, Math.trunc(n)));
}

/** Which head drawn by the office a face word chooses, counting from 1; null when the word is not one of the office's. */
export function headNumber(face: string): number | null {
  if (!/^[1-9][0-9]{0,3}$/.test(face)) return null;
  return Number(face);
}

/**
 * A head and a look as the draughtsman would decide them: one of the office's
 * heads from its first three sheets, or, one time in three in a build that
 * has them, one of the sketchbook's.
 */
export function draughtsmansChoice(wardrobe: readonly LookChoice[], faces: readonly Id[], pronouns: Pronouns, next: () => number): Appearance {
  const face = headWord(1 + Math.floor(next() * HEADS_PER_SHEET * 3));
  const drawn = faces.length > 0 && next() < 1 / 3 ? (pick(next, faces) ?? null) : null;
  return { face, drawing: drawn, look: supposedLook(wardrobe, pronouns, next) };
}

/**
 * The look with an answer to every question of the wardrobe, as the form
 * shows it. An answer the wardrobe does not offer is put aside; a question
 * the look does not answer is given the answer the art draws when there is
 * none (the one whose card is the same as the card without it), or the first.
 */
export function completeLook(art: Pick<Art, 'self' | 'wardrobe'>, appearance: Appearance): Record<string, string> {
  const look: Record<string, string> = {};
  const given: Look = isRecord(appearance.look) ? appearance.look : {};
  const missing: LookChoice[] = [];
  for (const choice of art.wardrobe()) {
    const value = own(given as Record<string, unknown>, choice.key);
    if (typeof value === 'string' && choice.values.some((v) => v.value === value)) look[choice.key] = value;
    else missing.push(choice);
  }
  if (missing.length === 0) return look;
  const face = typeof appearance.face === 'string' ? appearance.face : '';
  let bare = '';
  try {
    bare = art.self({ face, drawing: null, look });
  } catch {
    bare = '';
  }
  for (const choice of missing) {
    let found = choice.values[0]?.value;
    for (const { value } of choice.values) {
      try {
        if (bare !== '' && art.self({ face, drawing: null, look: { ...look, [choice.key]: value } }) === bare) {
          found = value;
          break;
        }
      } catch {
        // An answer that cannot be drawn is not the one drawn by default.
      }
    }
    if (found !== undefined) look[choice.key] = found;
  }
  return look;
}

// ---------------------------------------------------------------- the disposition

function sameScores(story: Story, a: Readonly<Record<Id, number>>, b: Readonly<Record<Id, number>>): boolean {
  return Object.keys(story.groups).every((group) => (a[group] ?? 0) === (b[group] ?? 0));
}

/** The ready-made disposition that is exactly this one, or null when it is the player's own. */
export function readyMadeFor(story: Story, disposition: Disposition): Id | null {
  for (const ready of Object.values(story.dispositions)) {
    if (ready.signature === disposition.signature && sameScores(story, ready.scores, disposition.scores)) return ready.id;
  }
  return null;
}

/** A copy of a disposition with a score for every group of the story and for nothing else. */
export function plainDisposition(story: Story, disposition: Disposition): Disposition {
  const scores: Record<Id, number> = {};
  for (const group of Object.keys(story.groups)) scores[group] = has(disposition.scores, group) ? (disposition.scores[group] ?? 0) : 0;
  return { scores, signature: disposition.signature };
}

/** The points of the rules placed at random within their limits, and a voice of the best-provided group singled out. */
function spread(story: Story, next: () => number): Disposition | null {
  const rules = story.creation;
  if (!rules) return null;
  const groups = Object.keys(story.groups);
  const scores: Record<Id, number> = {};
  for (const group of groups) scores[group] = rules.lowest;
  let left = rules.points - rules.lowest * groups.length;
  while (left > 0) {
    const open = groups.filter((group) => (scores[group] ?? 0) < rules.highest);
    const group = pick(next, open);
    if (group === undefined) break;
    scores[group] = (scores[group] ?? 0) + 1;
    left--;
  }
  const best = [...groups].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0))[0];
  const teachable = Object.values(story.voices).filter((voice) => !voice.locked);
  const signature = pick(next, teachable.filter((voice) => voice.group === best)) ?? pick(next, teachable);
  return { scores, signature: signature?.id ?? null };
}

/**
 * A disposition the office supposes: one of the story's ready-made ones, or,
 * in a story that offers none that can be played, the points placed at
 * random. Null in a story without rules for making a character.
 */
export function supposedDisposition(engine: Pick<Engine, 'story' | 'draft'>, build: Id, next: () => number): Disposition | null {
  const story = engine.story;
  if (!story.creation) return null;
  const playable = Object.values(story.dispositions)
    .map((ready) => plainDisposition(story, ready))
    .filter((ready) => engine.draft(build, ready).problems.length === 0);
  return pick(next, playable) ?? spread(story, next);
}

// ---------------------------------------------------------------- the office's entry

/**
 * Somebody the office has entered: a forename from the clerk's list with the
 * form of address and the pronouns that go with it, a letter, one of the
 * heads of the first sheet, a look and a disposition. The same seed is always
 * the same person, and the person is never the script's own protagonist.
 */
export function enterSomebody(engine: Pick<Engine, 'story' | 'tidy' | 'draft'>, wardrobe: readonly LookChoice[], seed: number): Made {
  const story = engine.story;
  const next = numbersFrom(seed);
  const listed = CLERKS_LIST.filter((name) => name.forename !== story.protagonist.forename);
  const name = pick(next, listed) ?? { forename: 'Emil', address: story.protagonist.address, pronouns: 'he' as const };
  const letters = Array.from(LETTERS).filter((letter) => letter !== story.protagonist.letter);
  const letter = pick(next, letters) ?? 'B';
  // A story that has lost a form of address the list names gives its first instead.
  const address = has(story.addresses, name.address) ? name.address : (Object.keys(story.addresses)[0] ?? story.protagonist.address);
  const face = headWord(1 + Math.floor(next() * HEADS_PER_SHEET));
  const look = supposedLook(wardrobe, name.pronouns, next);
  const who = engine.tidy({ forename: name.forename, letter, address, pronouns: name.pronouns, appearance: { face, drawing: null, look } });
  const build = firstBuild(story);
  return { who, disposition: build === null ? null : supposedDisposition(engine, build, next) };
}

// ---------------------------------------------------------------- what the form accepts

/**
 * A forename as the game will keep it (Engine.tidy): trimmed, without braces
 * or control characters, cut to length. Empty when nothing of it is left,
 * where the engine itself would put the script's own protagonist's.
 */
export function forenameKept(engine: Pick<Engine, 'tidy'>, typed: string): string {
  if (typeof typed !== 'string') return '';
  // With a letter put in front, a forename of which nothing is left comes back as that letter alone.
  if (engine.tidy({ forename: `x${typed}` }).forename === 'x') return '';
  return engine.tidy({ forename: typed }).forename;
}

/** The letter the game will keep of a surname (Engine.tidy): its first letter, as a capital. Empty when it has no letter. */
export function letterKept(engine: Pick<Engine, 'tidy'>, typed: string): string {
  if (typeof typed !== 'string') return '';
  // Whatever is put after it, a surname with a letter of its own keeps that letter.
  const one = engine.tidy({ letter: `${typed}A` }).letter;
  const other = engine.tidy({ letter: `${typed}B` }).letter;
  return one === other ? one : '';
}

/** The most characters a forename may have, as the engine cuts it. */
export function forenameRoom(engine: Pick<Engine, 'tidy'>): number {
  return Array.from(engine.tidy({ forename: 'm'.repeat(96) }).forename).length;
}

export type ParticularsField = 'forename' | 'letter';

/** Something on the first leaf that cannot be accepted, in words for whoever is filling it in. */
export interface Refusal {
  readonly field: ParticularsField;
  readonly message: string;
}

/** What is typed on the first leaf. */
export interface Typed {
  readonly forename: string;
  readonly letter: string;
  readonly address: Id;
  readonly pronouns: Pronouns;
}

/** What cannot be accepted of the particulars as typed, in the order of the form. Empty when all of it can. */
export function refusals(engine: Pick<Engine, 'tidy'>, typed: Typed): Refusal[] {
  const out: Refusal[] = [];
  if (forenameKept(engine, typed.forename) === '') out.push({ field: 'forename', message: 'A forename is required.' });
  if (letterKept(engine, typed.letter) === '') out.push({ field: 'letter', message: 'A letter is required.' });
  return out;
}

/**
 * A forename as the office enters it. One typed without a single capital is
 * given one for its first letter ("anna maria" is entered as "Anna maria"),
 * and nothing else of it is touched. A forename with a capital anywhere is
 * left exactly as typed: whoever wrote "anna Maria" or "d'Arcy" meant it.
 * So is one that does not begin with a letter that has a capital of its own:
 * an apostrophe, a figure, a script without capitals, or the sharp s, whose
 * capital is two letters.
 */
export function forenameEntered(engine: Pick<Engine, 'tidy'>, typed: string): string {
  const kept = forenameKept(engine, typed);
  if (kept === '' || /[\p{Lu}\p{Lt}]/u.test(kept)) return kept;
  const first = Array.from(kept)[0] ?? '';
  const capital = capitalAtTheHead(first);
  if (capital === null) return kept;
  const entered = capital + kept.slice(first.length);
  // It is entered so only if the game keeps it exactly so.
  return engine.tidy({ forename: entered }).forename === entered ? entered : kept;
}

/** The four letters that are two letters in one: at the head of a name only the first of the two is a capital. */
const TWO_IN_ONE: Readonly<Record<string, string>> = { '\u01C6': '\u01C5', '\u01C9': '\u01C8', '\u01CC': '\u01CB', '\u01F3': '\u01F2' };

/** The capital a letter takes at the head of a name, or null where it takes none. */
function capitalAtTheHead(letter: string): string | null {
  if (has(TWO_IN_ONE, letter)) return TWO_IN_ONE[letter] ?? null;
  // Georgian writes a name without a capital: its capitals are for words set in capitals throughout.
  if (/^[\u10D0-\u10FF]$/.test(letter)) return null;
  const capital = letter.toUpperCase();
  return capital !== letter && Array.from(capital).length === 1 ? capital : null;
}

/** The particulars as the game will keep them, or null while something typed cannot be accepted. */
export function particularsOf(engine: Pick<Engine, 'tidy'>, typed: Typed): Particulars | null {
  if (refusals(engine, typed).length > 0) return null;
  const tidy = engine.tidy({ forename: forenameEntered(engine, typed.forename), letter: typed.letter, address: typed.address, pronouns: typed.pronouns });
  return { forename: tidy.forename, letter: tidy.letter, address: tidy.address, pronouns: tidy.pronouns };
}

/** The script's first sentence, in which the form shows how somebody will be entered. */
export const FIRST_SENTENCE = 'Somebody must have slandered {Josef} {K}., because one morning, without {his} having done anything wrong, {he} was arrested.';

/** "Marta M.": whose file it is, as the file has it. */
export function whose(engine: Pick<Engine, 'tell'>, who: Particulars): string {
  return engine.tell('{Josef} {K}.', who);
}

// ---------------------------------------------------------------- the words of the third leaf

function pointsWord(n: number): string {
  return `${countWord(n)} point${n === 1 ? '' : 's'}`;
}

/** The rules by which the points are placed, in sentences. Empty in a story without them. */
export function rulesText(story: Story): string[] {
  const rules = story.creation;
  if (!rules) return [];
  const groups = Object.keys(story.groups).length;
  const placed = `${CountWord(rules.points)} point${rules.points === 1 ? ' is' : 's are'} to be placed on the ${countWord(groups)} group${groups === 1 ? '' : 's'} of voices: ${rules.lowest > 0 ? `no fewer than ${countWord(rules.lowest)} and ` : ''}no more than ${countWord(rules.highest)} on each.`;
  const begins = `A voice that can be taught begins at the score of its group, and can be taught ${rules.reach === 0 ? 'no' : countWord(rules.reach)} further, never beyond ${countWord(story.rules.maxRating)}.`;
  return [placed, begins];
}

/** What being singled out does for a voice, in a sentence. */
export function signatureText(story: Story): string {
  const n = story.creation?.signature ?? 0;
  if (!(n > 0)) return 'One voice is singled out.';
  return `One voice is singled out. It begins ${countWord(n)} higher and can be taught ${countWord(n)} further.`;
}

/** The points not yet placed, as the form announces them. */
export function leftText(story: Story, left: number): string {
  if (left === 0) return 'Points left to place: none.';
  if (left > 0) return `Points left to place: ${countWord(left)}.`;
  return `Points placed beyond the ${countWord(story.creation?.points ?? 0)}: ${countWord(-left)}.`;
}

/** What a group has been given, for a screen reader: "The Bank: three points." */
export function scoreText(name: string, score: number): string {
  return `${name}: ${pointsWord(score)}.`;
}

// ---------------------------------------------------------------- remembering

const RECORD_FORMAT = 1;

/** Keeps the protagonist last made on this device, so that the form arrives filled in with them the next time. */
export function remember(store: SaveStore, made: Made): void {
  store.write(ACCUSED_SLOT, JSON.stringify({ format: RECORD_FORMAT, who: made.who, disposition: made.disposition }));
}

/** A disposition read from a record: only what the story has, and only when the rules allow it. */
function recalledDisposition(engine: Pick<Engine, 'story' | 'draft'>, build: Id, raw: unknown): Disposition | null {
  const story = engine.story;
  if (!story.creation || !isRecord(raw)) return null;
  const given = own(raw, 'scores');
  if (!isRecord(given)) return null;
  const scores: Record<Id, number> = {};
  for (const group of Object.keys(story.groups)) {
    const score = own(given, group);
    if (typeof score !== 'number' || !Number.isInteger(score)) return null;
    scores[group] = score;
  }
  const wanted = own(raw, 'signature');
  if (wanted !== null && wanted !== undefined && (typeof wanted !== 'string' || !has(story.voices, wanted))) return null;
  const disposition: Disposition = { scores, signature: typeof wanted === 'string' ? wanted : null };
  try {
    return engine.draft(build, disposition).problems.length === 0 ? singledOut(engine, build, disposition) : null;
  } catch {
    return null;
  }
}

/** True where the form asks for a voice to be singled out: in a story with rules for making a character and a voice that can be taught. */
export function asksForSignature(story: Story): boolean {
  return story.creation !== null && story.creation !== undefined && Object.values(story.voices).some((voice) => !voice.locked);
}

/**
 * A disposition with a voice singled out, as the form's own rule has it
 * ("One voice is singled out"). One that has none is given the first voice
 * that can be taught in the group with the most points, or failing that the
 * first anywhere, with which the rules are still kept. It comes back as it
 * was only where no voice can be singled out at all.
 */
export function singledOut(engine: Pick<Engine, 'story' | 'draft'>, build: Id, disposition: Disposition): Disposition {
  const story = engine.story;
  if (disposition.signature !== null || !asksForSignature(story)) return disposition;
  const groups = Object.keys(story.groups);
  // The best-provided group first; among equals, the order of the script.
  const order = [...groups].sort((a, b) => (disposition.scores[b] ?? 0) - (disposition.scores[a] ?? 0));
  const place = (group: Id): number => {
    const at = order.indexOf(group);
    return at < 0 ? order.length : at;
  };
  const teachable = Object.values(story.voices)
    .filter((voice) => !voice.locked)
    .sort((a, b) => place(a.group) - place(b.group));
  for (const voice of teachable) {
    const tried: Disposition = { scores: disposition.scores, signature: voice.id };
    try {
      if (engine.draft(build, tried).problems.length === 0) return tried;
    } catch {
      // A voice the rules will not have singled out is passed over.
    }
  }
  return disposition;
}

/**
 * The protagonist remembered from the last time, read as a save is read:
 * nothing in it is believed. The name must be one the game would keep as it
 * stands, or nobody is remembered (and nobody is ever given the script's own
 * protagonist's in its place). An appearance or a disposition that cannot be
 * used is replaced by the one of `otherwise`, the office's own entry.
 */
export function recall(store: SaveStore, engine: Pick<Engine, 'story' | 'tidy' | 'draft'>, otherwise: Made): Made | null {
  try {
    const text = store.read(ACCUSED_SLOT);
    if (text === null || text.length > 20_000) return null;
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) return null;
    const given = own(raw, 'who');
    if (!isRecord(given)) return null;
    const forename = own(given, 'forename');
    const letter = own(given, 'letter');
    if (typeof forename !== 'string' || typeof letter !== 'string') return null;
    if (forenameKept(engine, forename) === '' || letterKept(engine, letter) === '') return null;
    const tidy = engine.tidy(given);
    const drawn = own(given, 'appearance');
    const appearance = isRecord(drawn) && typeof own(drawn, 'face') === 'string' && tidy.appearance.face === own(drawn, 'face') ? tidy.appearance : otherwise.who.appearance;
    const build = firstBuild(engine.story);
    const disposition = build === null ? null : recalledDisposition(engine, build, own(raw, 'disposition'));
    return { who: { ...tidy, appearance }, disposition: disposition ?? otherwise.disposition };
  } catch {
    // Not JSON, or something that only pretends to be plain data: nobody is remembered.
    return null;
  }
}

// ---------------------------------------------------------------- the form half filled in

/**
 * The form as it was last left, before the file was opened. Unlike a
 * protagonist it need not be complete: a field may be empty, and points may
 * be left to place.
 */
export interface FormDraft {
  /** What stood in the fields, as the game would keep it; either may be empty. */
  readonly typed: Typed;
  readonly appearance: Appearance;
  /** The points as far as they were placed, and the voice singled out, if one was. Null in a story without rules for making a character. */
  readonly disposition: Disposition | null;
  /** The leaf that was showing, counting from 0. */
  readonly leaf: number;
  /** True once anything of the description was chosen by hand: the office supposes nothing more about it. */
  readonly byHand: boolean;
}

/** Keeps the form as it stands, for as long as the tab is open (the store keeps this one slot for the visit only). */
export function keepDraft(store: SaveStore, draft: FormDraft): void {
  store.write(DRAFT_SLOT, JSON.stringify({ format: RECORD_FORMAT, typed: draft.typed, appearance: draft.appearance, disposition: draft.disposition, leaf: draft.leaf, byHand: draft.byHand }));
}

/** The form is done with: the file was opened. */
export function forgetDraft(store: SaveStore): void {
  store.remove(DRAFT_SLOT);
}

/** A disposition read from a draft: every group's points a whole number within the rules' limits, and a voice that can be singled out or none. The points need not all be placed. */
function draftedDisposition(story: Story, raw: unknown): Disposition | null {
  const rules = story.creation;
  if (!rules || !isRecord(raw)) return null;
  const given = own(raw, 'scores');
  if (!isRecord(given)) return null;
  const scores: Record<Id, number> = {};
  for (const group of Object.keys(story.groups)) {
    const score = own(given, group);
    if (typeof score !== 'number' || !Number.isInteger(score) || score < rules.lowest || score > rules.highest) return null;
    scores[group] = score;
  }
  const wanted = own(raw, 'signature');
  if (wanted === null || wanted === undefined) return { scores, signature: null };
  if (typeof wanted !== 'string' || !has(story.voices, wanted) || story.voices[wanted]?.locked !== false) return null;
  return { scores, signature: wanted };
}

/**
 * The form as it was last left in this tab, read as the remembered
 * protagonist is read: nothing in it is believed. What is typed comes back
 * only as the game would keep it (and may come back empty); a form of
 * address or pronouns the story has not, a head that could not be one of the
 * art's, or a disposition outside the rules is replaced by that of
 * `otherwise`, with whom the form would have arrived. Null when there is no
 * draft, or none that can be read.
 */
export function recallDraft(store: SaveStore, engine: Pick<Engine, 'story' | 'tidy'>, otherwise: Made): FormDraft | null {
  try {
    const text = store.read(DRAFT_SLOT);
    if (text === null || text.length > 20_000) return null;
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) return null;
    const given = own(raw, 'typed');
    if (!isRecord(given)) return null;
    const forename = own(given, 'forename');
    const letter = own(given, 'letter');
    if (typeof forename !== 'string' || typeof letter !== 'string') return null;
    const drawn = own(raw, 'appearance');
    const tidy = engine.tidy({ address: own(given, 'address'), pronouns: own(given, 'pronouns'), appearance: drawn });
    const appearance = isRecord(drawn) && typeof own(drawn, 'face') === 'string' && tidy.appearance.face === own(drawn, 'face') ? tidy.appearance : otherwise.who.appearance;
    const leaf = own(raw, 'leaf');
    return {
      typed: {
        forename: forenameKept(engine, forename),
        letter: letterKept(engine, letter),
        address: tidy.address === own(given, 'address') ? tidy.address : otherwise.who.address,
        pronouns: tidy.pronouns === own(given, 'pronouns') ? tidy.pronouns : otherwise.who.pronouns,
      },
      appearance,
      disposition: draftedDisposition(engine.story, own(raw, 'disposition')) ?? otherwise.disposition,
      // The form has three leaves at the most; one with fewer shows its last.
      leaf: typeof leaf === 'number' && Number.isInteger(leaf) && leaf >= 0 && leaf <= 2 ? leaf : 0,
      byHand: own(raw, 'byHand') === true,
    };
  } catch {
    // Not JSON, or something that only pretends to be plain data: there is no draft.
    return null;
  }
}
