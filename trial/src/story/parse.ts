// Turns the script files (story/*.docket, described in docs/STORY-FORMAT.md)
// into the compiled Story of contracts.ts.
//
// The work is done in four steps, each of which keeps going after a mistake so
// that one run reports everything a writer needs to fix:
//
//   1. lines     every file becomes a tree of lines, by indentation
//   2. names     every declaration's id is registered, so that a file may
//                refer to something declared in a later file
//   3. details   each declaration is read in full and every reference checked
//   4. nodes     a node's statements are checked for flow (every path must end
//                by going somewhere) and flattened into ops with jumps
//
// The messages are for a writer, not a programmer, and one mistake should
// cost one message: an id that is declared nowhere is reported at its first
// use (with the other places listed), a block that has slipped out of place
// is reported at its first line, and a node whose shape is in doubt is not
// also accused of falling off its end.
//
// Nothing here knows about play, and nothing here touches the disk.

import type {
  AddressDef,
  BuildDef,
  ChapterDef,
  CharacterDef,
  CheckDef,
  CheckMod,
  CoincidenceDef,
  CounterDef,
  CreationRules,
  Diagnostic,
  DispositionDef,
  Effect,
  EndingDef,
  Expr,
  GroupDef,
  Id,
  IdeaDef,
  ItemDef,
  LocationDef,
  Look,
  MeterDef,
  Modifier,
  NodeDef,
  Op,
  OptionDef,
  Pronouns,
  Protagonist,
  Rules,
  SourceRef,
  Speaker,
  SpotDef,
  Story,
  TaskDef,
  VoiceDef,
  WayDef,
} from '../contracts.ts';
import { typeset } from './text.ts';

export interface SourceFile {
  readonly name: string;
  readonly text: string;
}

/**
 * Where the parts of a compiled story were written. The Story itself records
 * a file and line only for nodes and locations; the validator wants to point
 * at the exact line of a misspelled flag or an over-long speech, so the parser
 * remembers the rest here, beside the story rather than inside it.
 */
export interface StoryOrigins {
  /** For each node, the line each of its ops came from (in the node's own file). */
  readonly ops: Readonly<Record<Id, readonly number[]>>;
  /**
   * Everything else, by name:
   *   "voice:pride", "item:apple", ...       the declaration ("kind:id")
   *   "item:apple.use", "idea:x.after", ...  one detail line of it
   *   "test.clerk#o2", "test.clerk#c1"       an option, a check
   *   "test.clerk#c1#m2"                     a check's second MOD line
   *   "test.corridor#a1", "#e1", "#s1", "#w1" a location's ART, ENTER, SPOT and WAY lines
   *   "coincidence#1"                        a COINCIDENCE (they have no ids, so they go by their keys)
   *   "start", "rules", "creation"
   *   "protagonist", "protagonist.look"      the PROTAGONIST and its LOOK line
   */
  readonly at: Readonly<Record<string, SourceRef>>;
}

const originsByStory = new WeakMap<Story, StoryOrigins>();

/** The origins of a story this module compiled, or undefined for a story that came from elsewhere (from JSON, say). */
export function originsOf(story: Story): StoryOrigins | undefined {
  return originsByStory.get(story);
}

// ================================================================ vocabulary

type Kind = 'group' | 'voice' | 'meter' | 'counter' | 'item' | 'idea' | 'character' | 'task' | 'ending' | 'chapter' | 'build' | 'address' | 'disposition' | 'location' | 'node';

const KINDS: readonly Kind[] = ['group', 'voice', 'meter', 'counter', 'item', 'idea', 'character', 'task', 'ending', 'chapter', 'build', 'address', 'disposition', 'location', 'node'];

/** Each kind with its article, for messages: "pride is a voice". */
const A_KIND: Readonly<Record<Kind, string>> = {
  group: 'a group',
  voice: 'a voice',
  meter: 'a meter',
  counter: 'a counter',
  item: 'an item',
  idea: 'an idea',
  character: 'a character',
  task: 'a task',
  ending: 'an ending',
  chapter: 'a chapter',
  build: 'a build',
  address: 'an address',
  disposition: 'a disposition',
  location: 'a location',
  node: 'a node',
};

/** A correct first line for each declaration, quoted back when one is malformed. */
const EXAMPLE: Readonly<Record<Kind, string>> = {
  group: 'GROUP bureau "The Bureau"',
  voice: 'VOICE procedure "Procedure" IN bureau',
  meter: 'METER breath "Breath" BASE 2 VOICE lungs',
  counter: 'COUNTER defiance "Defiance" CONDUCT',
  item: 'ITEM apple "An apple"',
  idea: 'IDEA all_a_joke "It Is All a Joke"',
  character: 'CHARACTER willem "Willem"',
  task: 'TASK find_office "Find the office"',
  ending: 'ENDING like_a_dog "Like a Dog"',
  chapter: 'CHAPTER arrest "The Arrest"',
  build: 'BUILD official "The Official"',
  address: 'ADDRESS herr "Herr"',
  disposition: 'DISPOSITION official "The Official"',
  location: 'LOCATION lodging.bedroom "Your room"',
  node: 'NODE arrest.wake',
};

const DECLARATION_WORDS: readonly string[] = [
  'RULES',
  'GROUP',
  'VOICE',
  'METER',
  'COUNTER',
  'ITEM',
  'IDEA',
  'CHARACTER',
  'TASK',
  'ENDING',
  'CHAPTER',
  'COINCIDENCE',
  'BUILD',
  'PROTAGONIST',
  'ADDRESS',
  'CREATION',
  'DISPOSITION',
  'START',
  'LOCATION',
  'NODE',
];

const STATEMENT_WORDS: readonly string[] = ['IF', 'ELIF', 'ELSE', 'CHOICE', 'CHECK', 'ROLL', 'MOD', 'PASS', 'FAIL', 'LOOP', 'EXIT', 'RETURN', 'END'];

const HEADER_WORDS: readonly string[] = ['IN', 'LOCKED', 'UNROLLED', 'BASE', 'CONDUCT', 'HABIT', 'PURSE', 'ONCE', 'DOOR', 'TAG', 'FINAL', 'AS', 'ART', 'ENTER', 'SPOT', 'WAY', 'ZERO'];

/** The numbers the engine keeps by itself. */
const SPECIALS: readonly string[] = ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked'];

const BUILT_IN_SPEAKERS: readonly string[] = ['narrator', 'k', 'file'];

const CONDITION_TESTS = ['seen', 'has', 'idea', 'mulling', 'task', 'done'] as const;
type ConditionTest = (typeof CONDITION_TESTS)[number];

/** What each test in a condition takes in its brackets. */
const TEST_TAKES: Readonly<Record<ConditionTest, Kind>> = { seen: 'node', has: 'item', idea: 'idea', mulling: 'idea', task: 'task', done: 'task' };

/**
 * Ids nothing may be declared as: the built-in speakers, the engine's own
 * numbers, and every word the format itself uses (so that PASS: or IF: can
 * never be somebody speaking, and "set" in a BONUS list is never a voice).
 */
const RESERVED: ReadonlySet<string> = new Set([
  ...BUILT_IN_SPEAKERS,
  ...SPECIALS,
  ...DECLARATION_WORDS.map((w) => w.toLowerCase()),
  ...STATEMENT_WORDS.map((w) => w.toLowerCase()),
  ...HEADER_WORDS.map((w) => w.toLowerCase()),
  ...CONDITION_TESTS,
  'and',
  'or',
  'not',
  'set',
  'unset',
]);

/**
 * The protagonist's words, exactly as a text writes them between braces
 * (docs/STORY-FORMAT.md, "The protagonist's words"). They are Josef K.'s own,
 * whoever the script's protagonist is declared to be; the engine prints the
 * player's protagonist's in their place (printText in engine/rules.ts knows
 * the same list).
 */
const PROTAGONIST_WORDS: readonly string[] = ['Josef', 'K', 'Herr', 'sir', 'Sir', 'he', 'He', 'him', 'Him', 'his', 'His', 'hers', 'Hers', 'himself', 'Himself'];

/** Those of them that another word is printed for, and that nothing can therefore be joined to with an apostrophe. */
const PRONOUN_WORDS: readonly string[] = ['he', 'He', 'him', 'Him', 'his', 'His', 'hers', 'Hers', 'himself', 'Himself'];

/**
 * Those of them that could be mistaken for the name of a number: `{he}` in a
 * text is the protagonist, so no voice, meter or counter may have that id.
 */
const WORDS_NOT_NUMBERS: readonly string[] = PROTAGONIST_WORDS.filter((word) => /^[a-z]/.test(word));

/**
 * What a writer reaches for when thinking of a protagonist who is not Josef
 * K., each with the word of his that the script writes instead (the first is
 * the commoner).
 */
const NOT_HIS_WORDS: Readonly<Record<string, readonly string[]>> = {
  she: ['he'],
  her: ['him', 'his'],
  herself: ['himself'],
  they: ['he'],
  them: ['him'],
  their: ['his'],
  theirs: ['hers'],
  themself: ['himself'],
  themselves: ['himself'],
  madam: ['sir'],
};

/** Voices, groups, meters, counters and characters share one set of names: see declare(). */
const SHARED_NAMES: readonly Kind[] = ['group', 'voice', 'meter', 'counter', 'character'];

const ONE_PART = /^[a-z][a-z0-9_]*$/;
const TWO_PARTS = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

const DEFAULT_RULES: Rules = {
  maxRating: 6,
  attemptsPerPoint: 4,
  pointsPerChapter: 1,
  pencilSlots: 3,
  leavesPerStage: 12,
};

const RULE_KEYS: Readonly<Record<string, keyof Rules>> = {
  MAX_RATING: 'maxRating',
  ATTEMPTS_PER_POINT: 'attemptsPerPoint',
  POINTS_PER_CHAPTER: 'pointsPerChapter',
  PENCIL_SLOTS: 'pencilSlots',
  LEAVES_PER_STAGE: 'leavesPerStage',
};

/**
 * Keys of the first draft of the rules. A script that still has one is not
 * misspelling anything, so it is told that the key has gone, and what (if
 * anything) does its work now, instead of being offered the nearest new key.
 */
const REMOVED_RULE_KEYS: Readonly<Record<string, string>> = {
  XP_PER_POINT: 'There are no experience points any more: a voice grows by habit (ATTEMPTS_PER_POINT) and by the point each chapter brings (POINTS_PER_CHAPTER).',
  XP_PER_CHECK: 'There are no experience points any more: a voice grows by habit (ATTEMPTS_PER_POINT) and by the point each chapter brings (POINTS_PER_CHAPTER).',
  XP_PER_CHAPTER: 'There are no experience points any more: what each chapter brings is POINTS_PER_CHAPTER.',
  XP_PER_IDEA: 'There are no experience points any more.',
  IDEA_SLOTS: 'How many paragraphs can be in pencil at once is now PENCIL_SLOTS.',
  MAX_IDEA_SLOTS: 'Room for ideas can no longer be bought: PENCIL_SLOTS is all there is.',
  DROP_COST: 'A paragraph in pencil is rubbed out for nothing, and one in ink cannot be withdrawn.',
  SECONDS_PER_LINE: 'No clock runs inside a scene any more.',
  CUSTOM_POINTS: 'Characters are no longer made by hand: every game begins from a BUILD.',
  CUSTOM_MIN: 'Characters are no longer made by hand: every game begins from a BUILD.',
  CUSTOM_MAX: 'Characters are no longer made by hand: every game begins from a BUILD.',
};

/**
 * Looks a word up in one of the tables above. Written the long way because a
 * plain `table[word]` also finds what every object inherits: "constructor"
 * would otherwise pass for a rule and for something that can happen.
 */
function lookup<T>(table: Readonly<Record<string, T>>, word: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, word) ? table[word] : undefined;
}

// ================================================================ lines

/** One line of a script that is not blank and not a comment, with the lines indented beneath it. */
interface Ln {
  readonly file: string;
  readonly line: number;
  readonly text: string;
  readonly kids: Ln[];
  /** The indentation of this line was wrong and has been guessed at, so what it belongs to is uncertain. */
  readonly shaky: boolean;
}

interface Ctx {
  /** Ids that are declared nowhere: the message already given for each, and the other places that use it. */
  readonly missing: Map<string, { readonly index: number; readonly also: SourceRef[] }>;
  readonly diagnostics: Diagnostic[];
  readonly names: Record<Kind, Map<string, SourceRef>>;
  /**
   * Two things a node needs to know about a declaration that may come after
   * it: which voices are UNROLLED (no check may use them) and which counters
   * are HABITs (only those may be a TAG). Both are read off the first line of
   * the declaration when its id is registered.
   */
  readonly unrolled: Set<string>;
  readonly habits: Set<string>;
  /** Voices that are LOCKED, read off the first line like the two above: a SIGNATURE may not be one. */
  readonly locked: Set<string>;
  rules: Rules;
  readonly at: Record<string, SourceRef>;
  /**
   * Every text the player reads, as it was written, with its line. Whether a
   * text names the protagonist outright can only be said once the PROTAGONIST
   * has been read, wherever it is declared, so they are looked through last.
   */
  readonly texts: { readonly where: SourceRef; readonly text: string }[];
}

function error(c: Ctx, where: SourceRef, message: string): void {
  c.diagnostics.push({ severity: 'error', file: where.file, line: where.line, message });
}

function warning(c: Ctx, where: SourceRef, message: string): void {
  c.diagnostics.push({ severity: 'warning', file: where.file, line: where.line, message });
}

function ref(where: SourceRef): SourceRef {
  return { file: where.file, line: where.line };
}

function readLines(c: Ctx, file: SourceFile): Ln[] {
  const roots: Ln[] = [];
  // stack[d] is the most recent line at depth d; a new line belongs to stack[depth - 1].
  const stack: Ln[] = [];
  const rawLines = file.text.replace(/^\uFEFF/, '').split('\n');
  // A block indented too far is one mistake, however many lines it has: once
  // its first line has been pulled back, the lines that follow at that depth
  // or deeper are pulled back by as much, without another message.
  let pulledFrom = Infinity;
  let pulledBy = 0;
  for (let index = 0; index < rawLines.length; index++) {
    const where = { file: file.name, line: index + 1 };
    let raw = (rawLines[index] ?? '').replace(/\r$/, '');
    if (raw.includes('\t')) {
      error(c, where, 'This line contains a tab character. Indent with spaces, two for each level, and use no tabs anywhere.');
      raw = raw.replace(/\t/g, '  ');
    }
    const text = raw.trim();
    if (text === '' || text.startsWith('//')) continue;
    const spaces = raw.length - raw.trimStart().length;
    let depth = spaces / 2;
    let shaky = false;
    if (spaces % 2 !== 0) {
      error(c, where, `Indentation is exactly two spaces for each level; this line begins with ${spaces} space${spaces === 1 ? '' : 's'}.`);
      // The likeliest intention is the depth of the line above (unless that is
      // the left margin, where only declarations live); failing that, the next level in.
      const above = stack.length - 1;
      depth = above >= 1 && (Math.floor(spaces / 2) === above || Math.ceil(spaces / 2) === above) ? above : Math.min(Math.ceil(spaces / 2), stack.length);
      shaky = true;
    } else if (depth >= pulledFrom) {
      depth = Math.min(depth - pulledBy, stack.length);
      shaky = true;
    } else if (depth > stack.length) {
      error(
        c,
        where,
        stack.length === 0
          ? 'This line is indented, but there is nothing above it for it to belong to. A file begins with a declaration at the left margin.'
          : `This line is indented too far: ${depth - stack.length + 1} levels deeper than the line above it, where one level (two spaces) is the most that means anything.`,
      );
      pulledFrom = depth;
      pulledBy = depth - stack.length;
      depth = stack.length;
      shaky = true;
    } else {
      pulledFrom = Infinity;
    }
    // No line inside anything begins with one of these words, so an indented
    // one is a declaration that has slipped; read as that, it costs one message
    // instead of one for every line that mentions what it declares.
    // (ADDRESS is also a detail of the PROTAGONIST; with a colon after it, it is that.)
    if (depth > 0 && DECLARATION_WORDS.includes(firstWord(text)) && !/^ADDRESS\s*:/.test(text)) {
      if (!shaky) error(c, where, `${firstWord(text)} starts a declaration, and a declaration starts at the left margin: this line is indented, so it would be read as part of what is above it.`);
      depth = 0;
      shaky = true;
    }
    const ln: Ln = { file: file.name, line: index + 1, text, kids: [], shaky };
    stack.length = depth;
    const parent = stack[depth - 1];
    if (parent) parent.kids.push(ln);
    else roots.push(ln);
    stack.push(ln);
  }
  return roots;
}

// ================================================================ small tools

/** Edit distance in which two neighbouring letters swapped count as one slip, since that is the commonest typing mistake. */
function distance(a: string, b: string): number {
  let beforeLast: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] ?? 0) + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1);
      let best = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution);
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
        best = Math.min(best, (beforeLast[j - 2] ?? 0) + 1);
      }
      current[j] = best;
    }
    beforeLast = previous;
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** The known word nearest to a misspelled one, when one is near enough to be worth suggesting. */
export function closest(word: string, known: Iterable<string>): string | null {
  const limit = Math.max(1, Math.min(3, Math.floor(word.length / 3)));
  let best: string | null = null;
  let bestDistance = limit + 1;
  for (const candidate of known) {
    if (candidate === word) continue;
    const d = distance(word, candidate);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}

function didYouMean(word: string, known: Iterable<string>): string {
  const near = closest(word, known);
  return near ? ` Did you mean "${near}"?` : '';
}

function list(words: readonly string[]): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`;
}

/** The word a line opens with: a whole identifier when it starts with a letter (so that "ELSE:" opens with ELSE), otherwise everything up to the first space. */
function firstWord(text: string): string {
  return (/^[A-Za-z_][A-Za-z0-9_]*/.exec(text) ?? /^\S+/.exec(text))?.[0] ?? '';
}

function wholeNumber(text: string | undefined): number | null {
  return text !== undefined && /^\d+$/.test(text) ? Number(text) : null;
}

function signedNumber(text: string | undefined): number | null {
  return text !== undefined && /^[+-]?\d+$/.test(text) ? Number(text) : null;
}

/** Player-facing text: trimmed and typeset. */
function prose(text: string): string {
  return typeset(text.trim());
}

/** A hidden counter may go without a name; it still needs one wherever a name is shown. */
function nameFromId(id: string): string {
  const spaced = id.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// ---------------------------------------------------------------- tokens of a header line

interface Tok {
  readonly k: 'word' | 'str';
  readonly v: string;
  readonly at: number;
  readonly end: number;
}

/** Reads a "quoted string" that starts at `from`. `\"` is a quotation mark and `\\` a backslash. */
function readQuoted(text: string, from: number): { value: string; end: number } | null {
  let value = '';
  for (let i = from + 1; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === '\\' && (text.charAt(i + 1) === '"' || text.charAt(i + 1) === '\\')) {
      value += text.charAt(i + 1);
      i++;
    } else if (ch === '"') {
      return { value, end: i + 1 };
    } else {
      value += ch;
    }
  }
  return null;
}

const UNCLOSED_QUOTE = 'A quotation mark is opened on this line and never closed. (Inside a label, write \\" for a quotation mark that is part of the text.)';

/** Splits a header line into bare words and "quoted strings". Reports an unclosed quotation mark and returns null. */
function tokens(c: Ctx, where: SourceRef, text: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text.charAt(i);
    if (ch === ' ') {
      i++;
    } else if (ch === '"') {
      const quoted = readQuoted(text, i);
      if (!quoted) {
        error(c, where, UNCLOSED_QUOTE);
        return null;
      }
      out.push({ k: 'str', v: quoted.value, at: i, end: quoted.end });
      i = quoted.end;
    } else {
      let end = i;
      while (end < text.length && text.charAt(end) !== ' ' && text.charAt(end) !== '"') end++;
      out.push({ k: 'word', v: text.slice(i, end), at: i, end });
      i = end;
    }
  }
  return out;
}

function isWord(tok: Tok | undefined, word: string): boolean {
  return tok !== undefined && tok.k === 'word' && tok.v === word;
}

function shown(tok: Tok): string {
  return tok.k === 'str' ? `"${tok.v}"` : tok.v;
}

/**
 * Splits off the `IF condition` that may end a line. Returns the tokens before
 * the IF, and the condition when there is one. Null when the line could not be
 * read at all (the problem has been reported).
 */
function splitIf(c: Ctx, where: SourceRef, text: string): { toks: Tok[]; cond?: Expr } | null {
  const toks = tokens(c, where, text);
  if (!toks) return null;
  const at = toks.findIndex((tok) => isWord(tok, 'IF'));
  if (at < 0) return { toks };
  const ifTok = toks[at];
  const source = ifTok ? text.slice(ifTok.end).trim() : '';
  if (source === '') {
    error(c, where, 'IF needs a condition after it.');
    // Still a condition, so that the line is not mistaken for one that always applies.
    return { toks: toks.slice(0, at), cond: { k: 'num', v: 1 } };
  }
  return { toks: toks.slice(0, at), cond: parseCondition(c, where, source) };
}

// ================================================================ names and references

function emptyNames(): Record<Kind, Map<string, SourceRef>> {
  return {
    group: new Map(),
    voice: new Map(),
    meter: new Map(),
    counter: new Map(),
    item: new Map(),
    idea: new Map(),
    character: new Map(),
    task: new Map(),
    ending: new Map(),
    chapter: new Map(),
    build: new Map(),
    address: new Map(),
    disposition: new Map(),
    location: new Map(),
    node: new Map(),
  };
}

function twoPart(kind: Kind): boolean {
  return kind === 'node' || kind === 'location';
}

/** What is wrong with the shape of an id of this kind, or null when it is well formed. */
function shapeProblem(kind: Kind, id: string): string | null {
  if (twoPart(kind)) {
    if (TWO_PARTS.test(id)) return null;
    if (ONE_PART.test(id)) return `"${id}" has one part, and the id of ${A_KIND[kind]} has two, joined by a dot: ${kind === 'node' ? 'arrest.wake' : 'lodging.bedroom'}. Ids are always written out in full.`;
    if (id.toLowerCase() !== id && TWO_PARTS.test(id.toLowerCase())) return `Ids are written in lowercase: "${id.toLowerCase()}".`;
    return `"${id}" is not the id of ${A_KIND[kind]}. It needs two parts joined by a dot, each of lowercase letters, digits and underscores starting with a letter: ${kind === 'node' ? 'arrest.wake' : 'lodging.bedroom'}.`;
  }
  if (ONE_PART.test(id)) return null;
  if (TWO_PARTS.test(id)) return `"${id}" has two parts, and the id of ${A_KIND[kind]} has one, with no dot. Only nodes and locations have two-part ids.`;
  if (id.toLowerCase() !== id && ONE_PART.test(id.toLowerCase())) return `Ids are written in lowercase: "${id.toLowerCase()}".`;
  return `"${id}" is not an id. An id is lowercase letters, digits and underscores, starting with a letter: frau_grubach.`;
}

/** What is wrong with a reference to something of this kind, or null when it exists. */
function referenceProblem(c: Ctx, kind: Kind, id: string): string | null {
  const shape = shapeProblem(kind, id);
  if (shape) return shape;
  if (c.names[kind].has(id)) return null;
  const elsewhere = KINDS.filter((other) => other !== kind && c.names[other].has(id)).map((other) => A_KIND[other]);
  const itIs = elsewhere.length > 0 ? ` "${id}" is ${elsewhere.join(' and ')}.` : '';
  return `There is no ${kind} called "${id}".${itIs}${didYouMean(id, c.names[kind].keys())}`;
}

/**
 * Reports a reference to something that does not exist. An id that is declared
 * as nothing at all is most often one missing declaration (or one misspelling,
 * copied), so it gets one message, at the first place that uses it, which then
 * lists the others. An id that exists as the wrong kind of thing is a different
 * mistake at each place, and is reported at each.
 */
function reportMissing(c: Ctx, where: SourceRef, id: string, message: string): void {
  if (KINDS.some((kind) => c.names[kind].has(id))) {
    error(c, where, message);
    return;
  }
  const first = c.missing.get(id);
  if (first) {
    first.also.push(ref(where));
    return;
  }
  c.missing.set(id, { index: c.diagnostics.length, also: [] });
  error(c, where, message);
}

/** Adds "also at lines ..." to the first message about each id that is declared nowhere. */
function finishMissing(c: Ctx): void {
  for (const { index, also } of c.missing.values()) {
    const first = c.diagnostics[index];
    if (!first) continue;
    const places: string[] = [];
    for (const place of also) {
      const text = place.file === first.file ? `${place.line}` : `${place.file}:${place.line}`;
      if (!(place.file === first.file && place.line === first.line) && !places.includes(text)) places.push(text);
    }
    if (places.length === 0) continue;
    const shown = places.slice(0, 8);
    const more = places.length > shown.length ? `, and ${places.length - shown.length} more` : '';
    c.diagnostics[index] = { ...first, message: `${first.message} (It is also used at line${places.length === 1 ? '' : 's'} ${shown.join(', ')}${more}.)` };
  }
}

/** Checks that something of this kind exists; reports and returns false when it does not. */
function known(c: Ctx, where: SourceRef, kind: Kind, id: string): boolean {
  const problem = referenceProblem(c, kind, id);
  if (problem) {
    if (shapeProblem(kind, id)) error(c, where, problem);
    else reportMissing(c, where, id, problem);
  }
  return !problem;
}

function isNumberName(c: Ctx, id: string): 'voice' | 'meter' | 'counter' | 'special' | null {
  if (SPECIALS.includes(id)) return 'special';
  if (c.names.voice.has(id)) return 'voice';
  if (c.names.meter.has(id)) return 'meter';
  if (c.names.counter.has(id)) return 'counter';
  return null;
}

function numberNames(c: Ctx): string[] {
  return [...SPECIALS, ...c.names.voice.keys(), ...c.names.meter.keys(), ...c.names.counter.keys()];
}

/** Checks a name the script is about to set or unset as a flag. */
function settableFlag(c: Ctx, where: SourceRef, id: string): boolean {
  if (!ONE_PART.test(id)) {
    error(c, where, `"${id}" is not a flag name. A flag is lowercase letters, digits and underscores, starting with a letter: told_inspector_name.`);
    return false;
  }
  if (id.startsWith('before_')) {
    error(c, where, `Flags that begin "before_" are set by the game itself, one for each ending reached in an earlier game. The script can read them but cannot set or unset them.`);
    return false;
  }
  const kind = isNumberName(c, id);
  if (kind === 'special') {
    error(c, where, `"${id}" is one of the game's own numbers, so it cannot also be a flag. Give the flag another name.`);
    return false;
  }
  if (kind) {
    const instead = kind === 'counter' ? `> add ${id} 1` : kind === 'meter' ? `> hurt ${id} 1 or > heal ${id} 1` : `> raise ${id} 1`;
    error(c, where, `"${id}" is ${A_KIND[kind]}, not a flag, so it cannot be set or unset. To change it write ${instead}; otherwise give the flag another name.`);
    return false;
  }
  if (BUILT_IN_SPEAKERS.includes(id)) {
    error(c, where, `"${id}" is built into the game and cannot be a flag. Give the flag another name.`);
    return false;
  }
  if (id === 'and' || id === 'or' || id === 'not' || (CONDITION_TESTS as readonly string[]).includes(id)) {
    error(c, where, `"${id}" is a word that conditions use for themselves, so a flag of that name could never be read. Give the flag another name.`);
    return false;
  }
  return true;
}

// ================================================================ what a text has in braces

/**
 * What stands between the braces of a number printed in a text: a name, and
 * perhaps a form after a colon. The engine fills these in when the text is
 * shown (printText in engine/rules.ts reads the same shape), so here they
 * are only checked, and the text is compiled as it was written.
 */
const NUMBER_IN_TEXT = /^([a-z][a-z0-9_]*)(?::([a-z][a-z0-9_]*))?$/;

/** The one form there is besides the plain one: `{name:figures}`. */
const NUMBER_FORMS: readonly string[] = ['figures'];

interface Braces {
  /** Every one of the protagonist's words, with the two characters that follow its closing brace. */
  readonly words: { readonly word: string; readonly raw: string; readonly after: string }[];
  /** Every form with a bar in it, as written: how many parts it has, and whether a brace is opened inside it. */
  readonly forms: { readonly raw: string; readonly parts: number; readonly nested: boolean }[];
  /** A word for a protagonist who is not Josef K. (`{her}`), with his word or words for it. */
  readonly wrong: { readonly raw: string; readonly instead: readonly string[] }[];
  /** Every `{name}` and `{name:form}`, as written. */
  readonly numbers: { readonly name: string; readonly form: string | null; readonly raw: string }[];
  /** A brace that belongs to none of them, and what it was probably meant to be (when that can be guessed). */
  readonly stray: { readonly meant: string | null } | null;
}

/** One of the protagonist's words with a capital where the writer put one: `{Him}` for `{Her}`. */
function inCase(word: string, like: string): string {
  return /^\p{Lu}/u.test(like) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** The protagonist's word that differs from this only in its capitals, if there is one: `{josef}` is `{Josef}`. */
function wordButForCase(written: string): string | null {
  const lower = written.toLowerCase();
  const same = PROTAGONIST_WORDS.filter((word) => word.toLowerCase() === lower);
  // "he" and "He" are both words: a writer who shouted (HE) most likely began a sentence.
  return same.find((word) => word.charAt(0) === written.charAt(0)) ?? same[0] ?? null;
}

function bracesIn(c: Ctx, text: string): Braces {
  const words: Braces['words'] = [];
  const forms: Braces['forms'] = [];
  const wrong: Braces['wrong'] = [];
  const numbers: Braces['numbers'] = [];
  let stray: Braces['stray'] = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch !== '{' && ch !== '}') continue;
    const end = ch === '{' ? text.indexOf('}', i + 1) : -1;
    const inner = end < 0 ? null : text.slice(i + 1, end);
    const raw = text.slice(i, end + 1);
    if (inner !== null && PROTAGONIST_WORDS.includes(inner)) {
      words.push({ word: inner, raw, after: text.slice(end + 1, end + 3) });
      i = end;
      continue;
    }
    if (inner !== null && inner.includes('|')) {
      forms.push({ raw, parts: inner.split('|').length, nested: inner.includes('{') });
      i = end;
      continue;
    }
    // (Unless the script itself counts something under that name: then it is a number like any other.)
    const instead = inner === null || isNumberName(c, inner) ? undefined : lookup(NOT_HIS_WORDS, inner.trim().toLowerCase());
    if (inner !== null && instead !== undefined) {
      wrong.push({ raw, instead: instead.map((word) => inCase(word, inner.trim())) });
      i = end;
      continue;
    }
    const match = inner === null ? null : NUMBER_IN_TEXT.exec(inner);
    if (match?.[1] !== undefined) {
      numbers.push({ name: match[1], form: match[2] ?? null, raw });
      i = end;
      continue;
    }
    // A capital letter or a space is the usual slip: say what the braces would have to hold.
    const word = inner === null ? null : wordButForCase(inner.trim());
    const tidy = inner === null ? null : NUMBER_IN_TEXT.exec(inner.trim().toLowerCase());
    const number = tidy?.[1] !== undefined && isNumberName(c, tidy[1]) && (tidy[2] === undefined || NUMBER_FORMS.includes(tidy[2])) ? `{${tidy[0]}}` : null;
    stray ??= { meant: word !== null ? `{${word}}` : number };
  }
  return { words, forms, wrong, numbers, stray };
}

/** " Did you mean ...?" for a name in braces that is nothing: the nearest number, or the nearest of the protagonist's words. */
function nearInBraces(c: Ctx, name: string): string {
  const sameWord = wordButForCase(name);
  if (sameWord !== null) return ` Did you mean {${sameWord}}, one of the protagonist's words?`;
  const number = closest(name, numberNames(c));
  if (number !== null) return ` Did you mean "${number}"?`;
  const word = closest(name, PROTAGONIST_WORDS);
  return word !== null ? ` Did you mean {${word}}, one of the protagonist's words?` : '';
}

const THREE_WAY = 'A three-way form gives the word for "he", for "she" and for "they", in that order, with two bars between them: {man|woman|person}. A part may be empty: Yes{, my boy|, my girl|}.';

/**
 * Checks the protagonist's words in a text, which may stand in any text the
 * player reads. `{K}` is the letter alone and the script writes the full stop
 * after it; nothing is joined to a pronoun with an apostrophe, because
 * another word (or a letter) is printed there for another protagonist; and a
 * form with bars has exactly three parts.
 */
function wordsInText(c: Ctx, where: SourceRef, braces: Braces): void {
  for (const { word, raw, after } of braces.words) {
    const next = after.charAt(0);
    if (word === 'K' && next !== '.') {
      error(c, where, `{K} is the protagonist's letter alone, and the script writes the full stop after it, every time: {K}. (and {K}.'s for what is the protagonist's). Here ${next === '' ? 'nothing' : `"${next}"`} follows it.`);
    } else if (PRONOUN_WORDS.includes(word) && (next === "'" || next === '\u2019') && /\p{L}/u.test(after.charAt(1))) {
      // (An apostrophe with no letter after it is a quotation mark closing, which joins nothing to the word.)
      const why =
        word.toLowerCase() === 'he'
          ? `For somebody who is "they" their letter is printed where the script has ${raw} ("T. had"), so write the words out: ${raw} had, ${raw} would, ${raw} is.`
          : 'Another word is printed there for another protagonist ("her", "their"), so write what is meant without the apostrophe.';
      error(c, where, `An apostrophe joins "${after.charAt(1)}" to ${raw}, and nothing can be joined to one of the protagonist's pronouns${word.toLowerCase() === 'he' ? `: no contraction, as in ${raw}'d` : ''}. ${why}`);
    }
  }
  for (const form of braces.forms) {
    if (form.nested) error(c, where, `${form.raw} has a brace inside it, and a three-way form holds plain text only. ${THREE_WAY}`);
    else if (form.parts !== 3) error(c, where, `${form.raw} has ${form.parts} parts, and a form with bars in it has exactly three. ${THREE_WAY}`);
  }
  for (const { raw, instead } of braces.wrong) {
    const [first = '', second] = instead;
    const write = second === undefined ? `{${first}}` : `{${first}} (as in "saw him") or {${second}} (as in "his hat")`;
    error(c, where, `${raw} is not one of the protagonist's words. The script writes Josef K.'s own word, and the word of whoever the player made is printed in its place: write ${write}.`);
  }
}

/**
 * Checks what a text shown while the story is played has in braces: the
 * protagonist's words, and the numbers it prints. `{doors_tried}` must name
 * something a condition could read as a number, and `{doors_tried:figures}`
 * is the only other form. A brace that is part of none of these is left in
 * the text, with a warning, since that is how it will be printed.
 */
function bracesInText(c: Ctx, where: SourceRef, text: string): void {
  if (!text.includes('{') && !text.includes('}')) return;
  const braces = bracesIn(c, text);
  wordsInText(c, where, braces);
  for (const number of braces.numbers) {
    if (!isNumberName(c, number.name)) {
      const elsewhere = KINDS.filter((kind) => c.names[kind].has(number.name)).map((kind) => A_KIND[kind]);
      const itIs = elsewhere.length > 0 ? `"${number.name}" is ${elsewhere.join(' and ')}, and` : `Nothing that is counted is called "${number.name}", and`;
      reportMissing(
        c,
        where,
        number.name,
        `${number.raw} cannot be printed. ${itIs} only a number can be printed in a text: a voice, a meter, a counter, or one of ${list(SPECIALS)}.${nearInBraces(c, number.name)}`,
      );
    } else if (number.form !== null && !NUMBER_FORMS.includes(number.form)) {
      error(
        c,
        where,
        `${number.raw} cannot be printed: there is no form called "${number.form}".${didYouMean(number.form, NUMBER_FORMS)} {${number.name}} prints the number in words up to twelve and in figures above; {${number.name}:figures} prints it in figures always.`,
      );
    }
  }
  // A form with a brace inside it has had its own message, and the brace that closes it is not another mistake.
  if (braces.stray && !braces.forms.some((form) => form.nested)) {
    warning(
      c,
      where,
      `This text has a brace that is not part of a number, so it will be printed as it stands.${braces.stray.meant ? ` Did you mean ${braces.stray.meant}?` : ''} A number is printed by {name} or {name:figures}: the name of a voice, a meter, a counter or one of ${list(SPECIALS)}, in lowercase, with nothing else between the braces. (The protagonist's words are written {Josef}, {K}., {he} and so on, and a three-way form as {man|woman|person}.)`,
    );
  }
}

/** Text that is shown while the story is played, where a number may be printed: checked, trimmed and typeset. */
function live(c: Ctx, where: SourceRef, text: string): string {
  c.texts.push({ where: ref(where), text });
  bracesInText(c, where, text);
  return prose(text);
}

/**
 * Text that describes something and is always the same (a name, an ABOUT, a
 * PROMPT): the interface reads it straight from the story. The protagonist's
 * words may stand in it like anywhere else (Engine.tell prints them), but no
 * number can be printed in it, and a writer who tries is told.
 */
function fixed(c: Ctx, where: SourceRef, text: string): string {
  c.texts.push({ where: ref(where), text });
  if (text.includes('{') || text.includes('}')) {
    const braces = bracesIn(c, text);
    wordsInText(c, where, braces);
    const first = braces.numbers[0];
    const nested = braces.forms.some((form) => form.nested);
    if (first) {
      const word = isNumberName(c, first.name) ? null : (wordButForCase(first.name) ?? closest(first.name, PROTAGONIST_WORDS));
      warning(
        c,
        where,
        `${first.raw} will be printed as it stands, braces and all: a number can be printed only in what a node says and offers (its lines, labels, titles and reasons) and in the labels of a location's SPOT and WAY lines, not in a description that is always the same.${word !== null ? ` (Did you mean {${word}}, one of the protagonist's words? Those can be written anywhere.)` : ''}`,
      );
    } else if (braces.stray && !nested) {
      const meant = braces.stray.meant !== null && PROTAGONIST_WORDS.includes(braces.stray.meant.slice(1, -1)) ? ` Did you mean ${braces.stray.meant}?` : '';
      warning(
        c,
        where,
        `This text has a brace that is not part of one of the protagonist's words, so it will be printed as it stands.${meant} The protagonist's words are written {Josef}, {K}., {Herr}, {sir}, {he}, {him}, {his}, {hers} and {himself}, and a three-way form as {man|woman|person}.`,
      );
    }
  }
  return prose(text);
}

// ---------------------------------------------------------------- the protagonist named outright

/** How many texts of one file are each given their own warning for naming the protagonist outright, before the rest are counted. */
const OUTRIGHT_SHOWN = 3;

function escapeForPattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The script never names its protagonist outright: the player's is called
 * something else. Looks through every text for the letter as a word ("K."),
 * the forename, and the letter with the forename or the form of address in
 * front ("Josef K.", "Herr K."), outside braces, and says what to write
 * instead. A script that has not been converted yet has hundreds of these,
 * so after the first few in a file the rest are counted in one warning.
 */
function namedOutright(c: Ctx, who: Protagonist, addressName: string): void {
  const letter = escapeForPattern(who.letter);
  const forename = escapeForPattern(who.forename);
  const address = escapeForPattern(addressName);
  // A word, not part of one: no letter or digit on either side (and no full stop before the letter, as in an abbreviation).
  const find = new RegExp(`(?<![\\p{L}\\p{N}])(?:(${forename})\\s+${letter}\\.|(${address})\\s+${letter}\\.|(?<!\\.)(${letter})\\.|(${forename})(?![\\p{L}\\p{N}]))`, 'gu');
  const found = new Map<string, { where: SourceRef; write: Map<string, string> }[]>();
  const seen = new Set<string>();
  for (const { where, text } of c.texts) {
    if (!text.includes(who.letter) && !text.includes(who.forename)) continue;
    // What stands in braces is the script's own way of naming the protagonist, or has had its own message.
    const outside = text.replace(/\{[^{}]*\}/g, ' ');
    const write = new Map<string, string>();
    for (const match of outside.matchAll(find)) {
      if (match[1] !== undefined) write.set(`${who.forename} ${who.letter}.`, '{Josef} {K}.');
      else if (match[2] !== undefined) write.set(`${addressName} ${who.letter}.`, '{Herr} {K}.');
      else if (match[3] !== undefined) write.set(`${who.letter}.`, '{K}.');
      else write.set(who.forename, '{Josef}');
    }
    const key = `${where.file}\u0000${where.line}`;
    if (write.size === 0 || seen.has(key)) continue;
    seen.add(key);
    const inFile = found.get(where.file) ?? [];
    inFile.push({ where, write });
    found.set(where.file, inFile);
  }
  for (const texts of found.values()) {
    texts.sort((a, b) => a.where.line - b.where.line);
    for (const { where, write } of texts.slice(0, OUTRIGHT_SHOWN)) {
      const instead = [...write.entries()].map(([name, braces]) => `${braces} for "${name}"`);
      warning(c, where, `This text names the protagonist outright, and the player's has another name: write ${list(instead)}, and the name the player chose is printed there.`);
    }
    const rest = texts.slice(OUTRIGHT_SHOWN);
    const first = rest[0];
    if (!first) continue;
    const lines = rest.map((entry) => entry.where.line);
    const shown = lines.slice(0, 60);
    const more = lines.length > shown.length ? `, and ${lines.length - shown.length} more` : '';
    warning(
      c,
      first.where,
      `${rest.length} more text${rest.length === 1 ? '' : 's'} in this file name${rest.length === 1 ? 's' : ''} the protagonist outright, at line${lines.length === 1 ? '' : 's'} ${shown.join(', ')}${more}. Write {K}. for "${who.letter}.", {Josef} {K}. for "${who.forename} ${who.letter}.", {Herr} {K}. for "${addressName} ${who.letter}." and {Josef} for "${who.forename}".`,
    );
  }
}

// ================================================================ conditions

/** The condition of something that has none of its own, and what stands in for one that could not be read: it always holds. */
const ALWAYS: Expr = { k: 'num', v: 1 };

class ConditionProblem extends Error {
  /** Set when the problem is a reference to an id, so that it can be reported once for the whole script. */
  missingId: string | null = null;
}

/** Parses what follows an IF. On a mistake, reports it and returns a condition that always holds, so that parsing can carry on. */
function parseCondition(c: Ctx, where: SourceRef, source: string): Expr {
  const toks: string[] = [];
  const pattern = /\s*(<=|>=|==|!=|<|>|!|\(|\)|=|-?\d+|[A-Za-z_][A-Za-z0-9_.]*|\S)/y;
  for (;;) {
    const match = pattern.exec(source);
    if (!match?.[1]) break;
    toks.push(match[1]);
  }
  let i = 0;
  const comparisons = new Set(['<', '<=', '>', '>=', '==', '!=']);
  // A declared function, not an arrow: only then does the compiler know that nothing after a call to it runs.
  function bad(message: string, missingId: string | null = null): never {
    const problem = new ConditionProblem(message);
    problem.missingId = missingId;
    throw problem;
  }
  /** A value, and whether it stands bare (not inside brackets), which only matters for what may be compared. */
  interface Value {
    readonly e: Expr;
    readonly bare: boolean;
  }

  const name = (word: string): Expr => {
    const lower = word.toLowerCase();
    if (word === 'and' || word === 'or') bad(`"${word}" needs a condition on both sides of it.`);
    if (word !== lower && (lower === 'and' || lower === 'or')) bad(`Write "${lower}" in lowercase.`);
    if (lower === 'not') bad('For "not", put an exclamation mark in front of the condition: !flag_name.');
    if (word !== lower && [...HEADER_WORDS, ...STATEMENT_WORDS].includes(word)) bad(`IF and its condition always come last on a line: move ${word} in front of the IF.`);
    if (TWO_PARTS.test(word)) bad(`"${word}" looks like a node. To test whether a node has been visited write seen(${word}).`);
    if (!ONE_PART.test(word)) bad(word !== lower && ONE_PART.test(lower) ? `Names in a condition are written in lowercase: "${lower}".` : `"${word}" is not a name a condition can use.`);
    const kind = isNumberName(c, word);
    if (kind) return { k: 'var', kind, id: word };
    if ((CONDITION_TESTS as readonly string[]).includes(word)) {
      const takes = TEST_TAKES[word as ConditionTest];
      bad(`${word} needs ${A_KIND[takes]} in brackets after it: ${word}(${takes === 'node' ? 'arrest.wake' : `some_${takes}`}).`);
    }
    if (BUILT_IN_SPEAKERS.includes(word)) bad(`"${word}" is built into the game and cannot be used as a flag.`);
    if (word.startsWith('before_')) {
      const ending = word.slice('before_'.length);
      if (!c.names.ending.has(ending)) {
        bad(`Flags that begin "before_" belong to the game: there is one for each ending, "before_" followed by the ending's id. There is no ending called "${ending}".${didYouMean(ending, c.names.ending.keys())}`);
      }
    }
    return { k: 'flag', id: word };
  };

  const test = (word: string): Expr => {
    if (!(CONDITION_TESTS as readonly string[]).includes(word)) {
      bad(`There is no test called ${word}(...). The tests are seen(node), has(item), idea(idea), mulling(idea), task(task) and done(task).${didYouMean(word, CONDITION_TESTS)}`);
    }
    const fn = word as ConditionTest;
    i++; // the opening bracket
    const arg = toks[i];
    if (arg === undefined || arg === ')') bad(`${fn}(...) needs the id of ${A_KIND[TEST_TAKES[fn]]} in its brackets.`);
    i++;
    if (toks[i] !== ')') bad(`${fn}(...) takes one id, and its bracket must be closed straight after it.`);
    i++;
    const problem = referenceProblem(c, TEST_TAKES[fn], arg ?? '');
    if (problem) bad(problem, shapeProblem(TEST_TAKES[fn], arg ?? '') ? null : (arg ?? null));
    return { k: 'call', fn, arg: arg ?? '' };
  };

  const primary = (): Value => {
    const tok = toks[i];
    if (tok === undefined) bad(i === 0 ? 'The condition is empty.' : 'The condition stops short: something is missing at its end.');
    const word = tok ?? '';
    i++;
    if (word === '(') {
      const e = either();
      if (toks[i] !== ')') bad('A bracket is opened in this condition and never closed.');
      i++;
      return { e, bare: false };
    }
    if (/^-?\d+$/.test(word)) return { e: { k: 'num', v: Number(word) }, bare: true };
    if (/^[A-Za-z_]/.test(word)) return { e: toks[i] === '(' ? test(word) : name(word), bare: true };
    if (word === ')') bad('A bracket is closed in this condition that was never opened.');
    if (word === '&') bad('Join two conditions with the word "and".');
    if (word === '|') bad('Join two conditions with the word "or".');
    if (word === '=') bad('To test that two numbers are equal write == (a single = means nothing here).');
    return bad(`"${word}" does not belong in a condition.`);
  };

  const mustBeNumber = (value: Value, op: string): void => {
    if (value.bare && (value.e.k === 'num' || value.e.k === 'var')) return;
    const what = `Only numbers can be compared: a number, a voice, a meter, a counter, or one of ${list(SPECIALS)}.`;
    if (value.bare && value.e.k === 'flag') {
      bad(`"${value.e.id}" is a flag, not a number, so it cannot be compared with ${op}. ${what}${didYouMean(value.e.id, numberNames(c))}`);
    }
    bad(`${what} What stands ${value.bare ? 'beside' : 'in the brackets beside'} ${op} here is not one.`);
  };

  const comparison = (): Expr => {
    const a = primary();
    const op = toks[i];
    if (op === '=') bad('To test that two numbers are equal write == (a single = means nothing here).');
    if (op === undefined || !comparisons.has(op)) return a.e;
    i++;
    const b = primary();
    mustBeNumber(a, op);
    mustBeNumber(b, op);
    if (comparisons.has(toks[i] ?? '')) bad('Comparisons cannot be chained. Write two comparisons and join them with "and".');
    return { k: 'cmp', op: op as '<' | '<=' | '>' | '>=' | '==' | '!=', a: a.e, b: b.e };
  };

  const negation = (): Expr => {
    if (toks[i] === '!') {
      i++;
      return { k: 'not', e: negation() };
    }
    return comparison();
  };

  const both = (): Expr => {
    let a = negation();
    while (toks[i] === 'and') {
      i++;
      a = { k: 'and', a, b: negation() };
    }
    return a;
  };

  function either(): Expr {
    let a = both();
    while (toks[i] === 'or') {
      i++;
      a = { k: 'or', a, b: both() };
    }
    return a;
  }

  try {
    const e = either();
    const extra = toks[i];
    if (extra !== undefined) {
      if (extra === ')') bad('A bracket is closed in this condition that was never opened.');
      if (extra === '=') bad('To test that two numbers are equal write == (a single = means nothing here).');
      if (extra === '&' || extra === '|') bad(`Join two conditions with the word "${extra === '&' ? 'and' : 'or'}".`);
      if (extra.toLowerCase() === 'and' || extra.toLowerCase() === 'or') bad(`Write "${extra.toLowerCase()}" in lowercase.`);
      if ([...HEADER_WORDS, ...STATEMENT_WORDS].includes(extra)) bad(`IF and its condition always come last on a line: move ${extra} in front of the IF.`);
      bad(`"${extra}" is not expected at this point of the condition. Join two conditions with "and" or "or".`);
    }
    return e;
  } catch (problem) {
    if (!(problem instanceof ConditionProblem)) throw problem;
    const message = `In the condition "${source}": ${problem.message}`;
    if (problem.missingId !== null) reportMissing(c, where, problem.missingId, message);
    else error(c, where, message);
    return { k: 'num', v: 1 };
  }
}

// ================================================================ effects and modifiers

const EFFECT_FORMS: Readonly<Record<string, string>> = {
  set: 'set flag_name',
  unset: 'unset flag_name',
  add: 'add counter 2',
  hurt: 'hurt meter 1',
  heal: 'heal meter 1',
  point: 'point 1',
  give: 'give item',
  take: 'take item',
  offer: 'offer idea',
  faircopy: 'faircopy',
  task: 'task task_id',
  done: 'done task_id',
  raise: 'raise voice 1',
  move: 'move lodging.parlour',
  chapter: 'chapter chapter_id',
  sound: 'sound door_slam',
};

/** Effects of the first draft of the rules, each with what a writer should do now. `LEAD` stands for the "> " of an effect line. */
const REMOVED_EFFECTS: Readonly<Record<string, string>> = {
  xp: '"xp" no longer exists: the game has no experience points. To give the player a point to place on a voice write "LEADpoint 1"; voices also grow by themselves, from use.',
  clock: '"clock" no longer exists: no clock runs inside a scene. The time of the story is the month of its chapter (MONTH, beneath CHAPTER), and ideas are fair-copied by "LEADfaircopy".',
};

/** One effect: the words after `>` on an effect line, or one entry of an item's USE list (`lead` says which, for the messages). */
function parseEffect(c: Ctx, where: SourceRef, source: string, lead: string): Effect | null {
  const words = source.trim().split(/\s+/).filter((w) => w !== '');
  const verb = words[0];
  if (verb === undefined) {
    error(c, where, `Something is missing here: an effect is written like "${lead}set flag_name" or "${lead}add counter 1".`);
    return null;
  }
  const removed = lookup(REMOVED_EFFECTS, verb);
  if (removed !== undefined) {
    error(c, where, removed.replace(/LEAD/g, lead));
    return null;
  }
  const form = lookup(EFFECT_FORMS, verb);
  if (form === undefined) {
    const lower = verb.toLowerCase();
    const hint = lookup(EFFECT_FORMS, lower) !== undefined ? ` Write it in lowercase: "${lower}".` : didYouMean(verb, Object.keys(EFFECT_FORMS));
    error(c, where, `"${verb}" is not something that can happen.${hint} The effects are ${list(Object.keys(EFFECT_FORMS))}.`);
    return null;
  }
  const wrong = (why: string): null => {
    error(c, where, `${why} Write it like this: "${lead}${form}".`);
    return null;
  };
  const a = words[1];
  const b = words[2];
  if (verb === 'faircopy') {
    // It names nothing: every paragraph in pencil is written out, whichever they are.
    if (words.length > 1) return wrong(`"faircopy" takes nothing after it (it fair-copies every paragraph that is in pencil), and "${words.slice(1).join(' ')}" follows it.`);
    return { fx: 'faircopy' };
  }
  const takes = verb === 'add' || verb === 'hurt' || verb === 'heal' || verb === 'raise' ? 2 : 1;
  if (words.length - 1 < takes || a === undefined) return wrong(`"${verb}" is missing something.`);
  if (words.length - 1 > takes) return wrong(`There is too much on this line after "${verb}".`);
  switch (verb) {
    case 'set':
      return settableFlag(c, where, a) ? { fx: 'set', flag: a } : null;
    case 'unset':
      return settableFlag(c, where, a) ? { fx: 'unset', flag: a } : null;
    case 'add': {
      const n = signedNumber(b);
      if (n === null) return wrong(`"${b ?? ''}" is not a whole number.`);
      return known(c, where, 'counter', a) ? { fx: 'add', counter: a, n } : null;
    }
    case 'hurt':
    case 'heal': {
      const n = wholeNumber(b);
      if (n === null || n < 1) return wrong(`"${b ?? ''}" is not a whole number above zero${verb === 'hurt' ? ' (to give some back, use heal)' : ' (to take some away, use hurt)'}.`);
      return known(c, where, 'meter', a) ? { fx: verb, meter: a, n } : null;
    }
    case 'point': {
      const n = wholeNumber(a);
      if (n === null || n < 1) return wrong(`"${a}" is not a whole number above zero: "point" says how many points the player is given to place.`);
      return { fx: 'point', n };
    }
    case 'give':
    case 'take':
      return known(c, where, 'item', a) ? { fx: verb, item: a } : null;
    case 'offer':
      return known(c, where, 'idea', a) ? { fx: 'offer', idea: a } : null;
    case 'task':
    case 'done':
      return known(c, where, 'task', a) ? { fx: verb, task: a } : null;
    case 'raise': {
      const n = signedNumber(b);
      if (n === null || n === 0) return wrong(`"${b ?? ''}" is not a whole number other than zero.`);
      return known(c, where, 'voice', a) ? { fx: 'raise', voice: a, n } : null;
    }
    case 'move':
      return known(c, where, 'location', a) ? { fx: 'move', location: a } : null;
    case 'chapter':
      return known(c, where, 'chapter', a) ? { fx: 'chapter', chapter: a } : null;
    default: {
      if (!ONE_PART.test(a)) return wrong(`"${a}" is not the name of a sound (lowercase letters, digits and underscores).`);
      return { fx: 'sound', cue: a };
    }
  }
}

/** A BONUS, WHILE or AFTER list: `pride +1, breath -1, set wearing_badge`. */
function parseModifiers(c: Ctx, where: SourceRef, key: string, source: string): Modifier[] {
  const out: Modifier[] = [];
  for (const part of source.split(',')) {
    const words = part.trim().split(/\s+/).filter((w) => w !== '');
    const a = words[0];
    const b = words[1];
    const form = `${key} is a list separated by commas, each entry "voice +1", "meter -1" or "set flag_name"`;
    if (a === undefined || b === undefined || words.length !== 2) {
      error(c, where, part.trim() === '' ? `There is an empty entry in this list (a comma with nothing beside it). ${form}.` : `"${part.trim()}" cannot be read. ${form}.`);
      continue;
    }
    if (a === 'set') {
      if (settableFlag(c, where, b)) out.push({ m: 'flag', id: b });
      continue;
    }
    const n = signedNumber(b);
    if (n === null || n === 0) {
      error(c, where, `"${part.trim()}" cannot be read: "${b}" should be a whole number with a sign, such as +1 or -1. ${form}.`);
      continue;
    }
    if (c.names.voice.has(a)) out.push({ m: 'voice', id: a, n });
    else if (c.names.meter.has(a)) out.push({ m: 'meter', id: a, n });
    else {
      const shape = shapeProblem('voice', a);
      const elsewhere = KINDS.filter((kind) => c.names[kind].has(a)).map((kind) => A_KIND[kind]);
      const itIs = elsewhere.length > 0 ? ` "${a}" is ${elsewhere.join(' and ')}.` : '';
      if (shape) error(c, where, shape);
      else reportMissing(c, where, a, `There is no voice or meter called "${a}".${itIs}${didYouMean(a, [...c.names.voice.keys(), ...c.names.meter.keys()])}`);
    }
  }
  return out;
}

// ================================================================ the statements of a node

interface Branch {
  readonly ln: Ln;
  /** Null for ELSE. */
  readonly cond: Expr | null;
  readonly body: Stmt[];
}

interface CheckBody {
  readonly def: CheckDef;
  readonly pass: Stmt[];
  readonly fail: Stmt[];
  readonly passLn: Ln;
  readonly failLn: Ln;
}

interface OptionHead {
  readonly key: string;
  readonly label: string;
  readonly action: boolean;
  readonly cond?: Expr;
  readonly once: boolean;
  readonly door: boolean;
  readonly tag?: Id;
}

interface Opt {
  readonly ln: Ln;
  readonly head: OptionHead;
  /** A plain option's lines. */
  readonly body: Stmt[];
  /** A CHECK option's outcomes, and the lines that follow either. */
  readonly check?: CheckBody & { readonly final: boolean; readonly tail: Stmt[] };
}

type Stmt =
  | { readonly t: 'line'; readonly ln: Ln; readonly op: Op }
  | { readonly t: 'fx'; readonly ln: Ln; readonly fx: Effect }
  | { readonly t: 'if'; readonly ln: Ln; readonly branches: Branch[] }
  | { readonly t: 'choice'; readonly ln: Ln; readonly options: Opt[] }
  | ({ readonly t: 'roll'; readonly ln: Ln } & CheckBody)
  | { readonly t: 'goto'; readonly ln: Ln; readonly node: Id }
  | { readonly t: 'exit'; readonly ln: Ln }
  | { readonly t: 'return'; readonly ln: Ln }
  | { readonly t: 'end'; readonly ln: Ln; readonly ending: Id }
  | { readonly t: 'loop'; readonly ln: Ln };

/** What is known about the node being read. */
interface NodeCtx {
  readonly id: Id;
  options: number;
  checks: number;
  /**
   * A line of the node could not be placed (bad indentation, a line that is
   * not a statement). The flow checks are skipped for such a node: they would
   * only repeat the first mistake in more confusing words.
   */
  unsure: boolean;
  /** Lines already reported as indented under something that takes nothing beneath it. */
  readonly stray: Set<Ln>;
}

const OPTION_OUTSIDE = 'An option (a line starting with *) must be inside a CHOICE block: put the word CHOICE on the line above the first option, one level further out.';

const NOT_A_PARENT = 'This line is indented beneath a line that cannot have anything under it. Check the indentation (and remember that a piece of text is written on one line, however long).';

function parseSpeakerLine(c: Ctx, ln: Ln): Op | null {
  const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*(\[[^\]]*\])?\s*:(.*)$/.exec(ln.text);
  if (!match) return null;
  const written = match[1] ?? '';
  const id = written.toLowerCase();
  const upper = written.toUpperCase();
  if (written !== upper) {
    error(c, ln, `A speaker is written in capitals: ${upper}: ... (If this line is narration, begin it with NARRATOR:.)`);
  }
  let who: Speaker = { kind: 'narrator' };
  let nobody = false;
  if (id === 'narrator') who = { kind: 'narrator' };
  else if (id === 'k') who = { kind: 'k' };
  else if (id === 'file') who = { kind: 'file' };
  else if (c.names.character.has(id)) who = { kind: 'character', id };
  else if (c.names.voice.has(id)) who = { kind: 'voice', id };
  else if (written === upper) {
    const elsewhere = KINDS.filter((kind) => c.names[kind].has(id)).map((kind) => A_KIND[kind]);
    const itIs = elsewhere.length > 0 ? ` "${id}" is ${elsewhere.join(' and ')}, and only characters and voices speak.` : '';
    const speakers = [...BUILT_IN_SPEAKERS, ...c.names.character.keys(), ...c.names.voice.keys()];
    const near = closest(id, speakers);
    reportMissing(c, ln, id, `Nobody called ${upper} can speak: there is no CHARACTER or VOICE with the id "${id}".${itIs}${near ? ` Did you mean ${near.toUpperCase()}?` : ''}`);
    nobody = true;
  }
  let gate: { voice: Id; threshold: number; below: boolean } | undefined;
  if (match[2] !== undefined) {
    const parts = /^\[\s*(<)?\s*(\d+)\s*\]$/.exec(match[2]);
    if (!parts) {
      error(c, ln, `${match[2]} is not a gate. A gate is a rating in square brackets: [5] shows the line at 5 or more, [<3] shows it below 3.`);
    } else if (nobody) {
      // Whether the gate is allowed depends on who this turns out to be.
    } else if (who.kind !== 'voice') {
      error(c, ln, `Only a voice's line can be gated by a rating, and ${upper} is not a voice. Remove ${match[2]}, or put the line inside an IF.`);
    } else {
      const threshold = Number(parts[2]);
      if (threshold < 1 || threshold > 12) error(c, ln, `A gate's rating must be from 1 to 12; ${threshold} is outside that.`);
      gate = { voice: who.id, threshold, below: parts[1] === '<' };
    }
  }
  const text = live(c, ln, match[3] ?? '');
  if (text === '') error(c, ln, `${upper}: has no text after the colon. A line is written whole on one line.`);
  return gate ? { op: 'line', who, text, gate } : { op: 'line', who, text };
}

/** `CHECK`/`ROLL` voice and difficulty, shared by both kinds of check. */
function checkNumbers(c: Ctx, ln: Ln, voice: string, difficultyText: string, what: string): { voice: Id; difficulty: number } {
  if (known(c, ln, 'voice', voice) && c.unrolled.has(voice)) {
    const rolled = [...c.names.voice.keys()].filter((id) => !c.unrolled.has(id));
    error(c, ln, `The voice "${voice}" is UNROLLED: it only ever speaks, and no ${what} may use it. ${rolled.length > 0 ? `The voices that can be rolled are ${list(rolled)}.` : 'Every voice in this script is UNROLLED, so nothing can be rolled at all.'}`);
  }
  let difficulty = wholeNumber(difficultyText);
  // The most a voice can bring by itself is its ceiling and a six; the least the Court can bring is the difficulty and a one.
  const beyond = c.rules.maxRating + 5;
  if (difficulty === null) {
    error(c, ln, `A ${what} needs a difficulty after the voice, and "${difficultyText}" is not a whole number.`);
    difficulty = 5;
  } else if (difficulty > 99) {
    error(c, ln, `A difficulty must be from 0 to 99; ${difficulty} is outside that. (For a voice rated 3: 1 is a formality, 3 is better than even, 5 is hard, 7 is a long shot.)`);
  } else if (difficulty > beyond && difficulty !== 99) {
    // 99 is how a script says "this is not meant to be passable" (the acquittal that exists only in legend), so it is not questioned.
    warning(c, ln, `A difficulty of ${difficulty} is far outside the usual range of 1 to 9: even a voice rated ${c.rules.maxRating} cannot pass it unless something adds ${difficulty - beyond} or more. (If it is meant to be impossible, write 99.)`);
  }
  return { voice, difficulty };
}

/** The MOD, PASS and FAIL lines under a ROLL or a CHECK option, and (for an option) the lines after them. */
function parseCheckLines(c: Ctx, n: NodeCtx, owner: Ln, what: 'ROLL' | 'CHECK', checkKey: string): { mods: CheckMod[]; pass: Stmt[]; fail: Stmt[]; passLn: Ln; failLn: Ln; tail: Stmt[] } {
  const mods: CheckMod[] = [];
  let pass: Stmt[] | null = null;
  let fail: Stmt[] | null = null;
  let passLn = owner;
  let failLn = owner;
  const tailLines: Ln[] = [];
  // Lines after a ROLL's outcomes come in a run (a whole block indented one level too far): one message.
  let strays = false;
  for (const kid of owner.kids) {
    if (kid.shaky) n.unsure = true;
    const word = firstWord(kid.text);
    if (word === 'MOD') {
      if (kid.kids[0]) error(c, kid.kids[0], NOT_A_PARENT);
      if (pass !== null || fail !== null) {
        error(c, kid, 'MOD lines come first, before PASS and FAIL: a modifier has to be known before the dice are rolled.');
        continue;
      }
      const toks = tokens(c, kid, kid.text);
      if (!toks) continue;
      const n1 = signedNumber(toks[1]?.k === 'word' ? toks[1].v : undefined);
      const reason = toks[toks.length - 1];
      const ifTok = toks[2];
      // The number and then the reason, with nothing between them: a slip that always applies.
      const always = toks.length === 3;
      if (n1 === null || n1 === 0 || !reason || reason.k !== 'str' || !ifTok || (!always && (!isWord(ifTok, 'IF') || toks.length < 5))) {
        const late = ifTok?.k === 'str' && toks.some((tok) => isWord(tok, 'IF')) ? ' Here the IF comes after the reason: the reason is always last.' : '';
        error(
          c,
          kid,
          `A modifier is written MOD +1 IF condition "reason", or MOD +1 "reason" for one that always applies: a number other than zero, a condition if there is one, and a reason in quotation marks that the player will read.${late}`,
        );
        continue;
      }
      const cond: Expr = always ? ALWAYS : parseCondition(c, kid, kid.text.slice(ifTok.end, reason.at).trim());
      if (reason.v.trim() === '') error(c, kid, 'This modifier has an empty reason. The player is shown the reason, so write it as a fact about K.\'s situation.');
      mods.push({ n: n1, cond, reason: live(c, kid, reason.v) });
      c.at[`${checkKey}#m${mods.length}`] = ref(kid);
    } else if (word === 'PASS' || word === 'FAIL') {
      if (kid.text !== word) error(c, kid, `${word} stands alone on its line. What happens then goes on the lines indented beneath it.`);
      if ((word === 'PASS' ? pass : fail) === null && tailLines.length > 0) {
        // Read all the same, so that the one mistake is not also reported as a missing outcome.
        error(c, kid, `${word} must come before the lines that follow either outcome. Put PASS and FAIL together, straight after any MOD lines.`);
        n.unsure = true;
      }
      if ((word === 'PASS' ? pass : fail) !== null) {
        error(c, kid, `This ${what} already has a ${word}. There is one PASS and one FAIL.`);
        n.unsure = true;
        continue;
      }
      const body = parseBody(c, n, kid.kids);
      if (word === 'PASS') {
        pass = body;
        passLn = kid;
      } else {
        fail = body;
        failLn = kid;
      }
    } else if (pass === null && fail === null) {
      error(c, kid, `Only MOD lines may stand between a ${what} line and its PASS and FAIL. Put this line under PASS or FAIL${what === 'CHECK' ? ', or after them if it follows either outcome' : ''}.`);
      n.unsure = true;
    } else if (what === 'ROLL') {
      if (!strays) error(c, kid, 'Nothing follows PASS and FAIL inside a ROLL. Lines that come after either outcome go after the whole block, at the same depth as the word ROLL.');
      strays = true;
      n.unsure = true;
    } else {
      tailLines.push(kid);
    }
  }
  if (pass === null || fail === null) {
    const lacking = pass === null && fail === null ? 'neither PASS nor FAIL' : pass === null ? 'no PASS' : 'no FAIL';
    error(c, owner, `This ${what} has ${lacking}. PASS and FAIL must both be present, indented one level beneath the ${what} line (either may have nothing under it).`);
    n.unsure = true;
  }
  return { mods, pass: pass ?? [], fail: fail ?? [], passLn, failLn, tail: parseBody(c, n, tailLines) };
}

function parseOption(c: Ctx, n: NodeCtx, ln: Ln): Opt | null {
  if (ln.shaky) n.unsure = true;
  let rest = ln.text.slice(1).trim();
  const isCheck = /^CHECK(\s|$)/.test(rest);
  let voice = '';
  let difficultyText = '';
  if (isCheck) {
    const head = /^CHECK\s+(\S+)\s+(\S+)\s*(.*)$/.exec(rest);
    if (!head || /^["[]/.test(head[1] ?? '') || /^["[]/.test(head[2] ?? '')) {
      error(c, ln, 'A check is written * CHECK voice difficulty "label": for example * CHECK procurist 3 "Stand up when you speak to me."');
      n.unsure = true;
      return null;
    }
    voice = head[1] ?? '';
    difficultyText = head[2] ?? '';
    rest = head[3] ?? '';
  }
  let label = '';
  let action = false;
  let after = '';
  if (rest.startsWith('"')) {
    const quoted = readQuoted(rest, 0);
    if (!quoted) {
      error(c, ln, UNCLOSED_QUOTE);
      n.unsure = true;
      return null;
    }
    label = quoted.value;
    after = rest.slice(quoted.end);
  } else if (rest.startsWith('[')) {
    // A condition never contains a square bracket, so the last one on the line closes the label.
    const end = rest.lastIndexOf(']');
    if (end < 0) {
      error(c, ln, 'This label opens with [ and is never closed with ].');
      n.unsure = true;
      return null;
    }
    label = rest.slice(1, end);
    action = true;
    after = rest.slice(end + 1);
  } else {
    error(c, ln, `An option needs a label: "in quotation marks" when K. says it, [in square brackets] when he does it.${rest === '' ? '' : ` "${firstWord(rest)}" is neither.`}`);
    n.unsure = true;
    return null;
  }
  if (label.trim() === '') error(c, ln, 'This option has an empty label.');
  if (after !== '' && !after.startsWith(' ')) {
    error(c, ln, `Leave a space after the label. (If the label itself contains a quotation mark, write it as \\".)`);
    n.unsure = true;
    after = '';
  }

  const order = isCheck ? ['FINAL', 'DOOR', 'TAG'] : ['ONCE', 'DOOR', 'TAG'];
  const inOrder = `After the label of ${isCheck ? 'a CHECK' : 'an option'} these may follow, in this order: ${order.join(', ')} habit, IF condition.`;
  const flags = { ONCE: false, FINAL: false, DOOR: false };
  let tag: Id | undefined;
  let stage = 0;
  const split = splitIf(c, ln, after);
  const toks = split?.toks ?? [];
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (!tok) continue;
    const at = tok.k === 'word' ? order.indexOf(tok.v) : -1;
    if (at < 0) {
      // What the line was meant to offer is now a guess, and the flow checks would only repeat the mistake.
      n.unsure = true;
      if (isWord(tok, 'FINAL')) error(c, ln, 'FINAL belongs to a CHECK option (one attempt, ever). For an option that disappears once picked, use ONCE.');
      else if (isWord(tok, 'ONCE')) error(c, ln, 'ONCE cannot be used on a CHECK. A failed check locks by itself until K.\'s chances improve; for a single attempt, ever, use FINAL.');
      else error(c, ln, `${shown(tok)} does not belong here. ${inOrder} (If the label itself contains a quotation mark, write it as \\".)`);
      continue;
    }
    // Out of order or repeated: say so, and take the word to mean what it says.
    if (at < stage) error(c, ln, `${tok.v} is out of place or repeated. ${inOrder}`);
    else stage = at + 1;
    if (tok.v === 'TAG') {
      const counter = toks[i + 1];
      if (!counter || counter.k !== 'word') {
        error(c, ln, 'TAG needs the id of a HABIT counter after it: TAG rank.');
      } else {
        i++;
        if (!known(c, ln, 'counter', counter.v)) continue;
        if (c.habits.has(counter.v)) tag = counter.v;
        else {
          // The tag's name is printed on the option, as one of K.'s habits; any other counter is changed with "> add".
          const habits = [...c.habits].filter((id) => c.names.counter.has(id));
          error(c, ln, `TAG marks an option as one of K.'s habits, and the counter "${counter.v}" is not a HABIT. ${habits.length > 0 ? `The habits are ${list(habits)}.` : 'No counter is declared as one yet: COUNTER rank "Rank" HABIT.'} (To count something else when the option is picked, write "> add ${counter.v} 1" beneath it.)`);
        }
      }
    } else if (tok.v === 'ONCE' || tok.v === 'FINAL' || tok.v === 'DOOR') {
      flags[tok.v] = true;
    }
  }

  n.options++;
  const key = `${n.id}#o${n.options}`;
  c.at[key] = ref(ln);
  const head: OptionHead = {
    key,
    label: live(c, ln, label),
    action,
    ...(split?.cond ? { cond: split.cond } : {}),
    once: flags.ONCE,
    door: flags.DOOR,
    ...(tag !== undefined ? { tag } : {}),
  };
  if (!isCheck) return { ln, head, body: parseBody(c, n, ln.kids) };

  n.checks++;
  const checkKey = `${n.id}#c${n.checks}`;
  c.at[checkKey] = ref(ln);
  const numbers = checkNumbers(c, ln, voice, difficultyText, 'CHECK');
  const lines = parseCheckLines(c, n, ln, 'CHECK', checkKey);
  const def: CheckDef = { key: checkKey, voice: numbers.voice, difficulty: numbers.difficulty, title: head.label, mods: lines.mods };
  return { ln, head, body: [], check: { def, final: flags.FINAL, pass: lines.pass, fail: lines.fail, passLn: lines.passLn, failLn: lines.failLn, tail: lines.tail } };
}

function parseRoll(c: Ctx, n: NodeCtx, ln: Ln): Stmt | null {
  const toks = tokens(c, ln, ln.text);
  const voice = toks?.[1];
  const difficulty = toks?.[2];
  const title = toks?.[3];
  if (!toks || !voice || !difficulty || !title || voice.k !== 'word' || difficulty.k !== 'word' || title.k !== 'str') {
    if (toks) error(c, ln, 'A roll is written ROLL voice difficulty "what is being attempted": for example ROLL stair 5 "Stay on his feet".');
    n.unsure = true;
    return null;
  }
  const extra = toks[4];
  if (extra) {
    error(c, ln, isWord(extra, 'IF') ? 'A ROLL takes no IF of its own. To roll only sometimes, put the whole ROLL inside an IF block.' : `Nothing follows the title of a ROLL, and ${shown(extra)} does.`);
  }
  if (title.v.trim() === '') error(c, ln, 'This ROLL has an empty title. The title is shown on the stamp: say what is being attempted.');
  n.checks++;
  const key = `${n.id}#c${n.checks}`;
  c.at[key] = ref(ln);
  const numbers = checkNumbers(c, ln, voice.v, difficulty.v, 'ROLL');
  const lines = parseCheckLines(c, n, ln, 'ROLL', key);
  const def: CheckDef = { key, voice: numbers.voice, difficulty: numbers.difficulty, title: live(c, ln, title.v), mods: lines.mods };
  return { t: 'roll', ln, def, pass: lines.pass, fail: lines.fail, passLn: lines.passLn, failLn: lines.failLn };
}

function parseBody(c: Ctx, n: NodeCtx, lines: readonly Ln[]): Stmt[] {
  const out: Stmt[] = [];
  const queue = [...lines];
  // A missing CHOICE or CHECK line leaves a run of orphans; each run is reported once.
  let orphanOptions = false;
  let orphanOutcomes = false;
  for (let i = 0; i < queue.length; i++) {
    const ln = queue[i];
    if (!ln) continue;
    if (ln.shaky) n.unsure = true;
    const word = firstWord(ln.text);
    // A line that takes nothing beneath it: say so, then read the stray lines
    // as if they followed it, so that their own mistakes are still found.
    const leaf = (): void => {
      const stray = ln.kids[0];
      if (!stray) return;
      if (!stray.shaky) error(c, stray, stray.text.startsWith('*') ? OPTION_OUTSIDE : NOT_A_PARENT);
      n.unsure = true;
      for (const kid of ln.kids) n.stray.add(kid);
      queue.splice(i + 1, 0, ...ln.kids);
    };
    const alone = (): void => {
      if (ln.text !== word) error(c, ln, `${word} stands alone on its line, and "${ln.text.slice(word.length).trim()}" follows it.`);
    };

    if (ln.text.startsWith('->')) {
      leaf();
      const target = ln.text.slice(2).trim();
      if (target === '') error(c, ln, '-> needs the id of the node to go on to: -> arrest.what_now.');
      else known(c, ln, 'node', target);
      out.push({ t: 'goto', ln, node: target });
    } else if (ln.text.startsWith('>')) {
      leaf();
      const fx = parseEffect(c, ln, ln.text.slice(1), '> ');
      if (fx) out.push({ t: 'fx', ln, fx });
    } else if (ln.text.startsWith('*')) {
      if (!orphanOptions && !n.stray.has(ln)) error(c, ln, OPTION_OUTSIDE);
      orphanOptions = true;
      n.unsure = true;
    } else if (word === 'IF') {
      const branches: Branch[] = [];
      const branch = (at: Ln, cond: Expr | null): void => {
        if (at.kids.length === 0) {
          error(c, at, `${firstWord(at.text)} has nothing indented beneath it. What happens then goes on the lines under it, two spaces further in.`);
          n.unsure = true;
        }
        branches.push({ ln: at, cond, body: parseBody(c, n, at.kids) });
      };
      const source = ln.text.slice(2).trim();
      if (source === '') error(c, ln, 'IF needs a condition after it.');
      branch(ln, source === '' ? { k: 'num', v: 1 } : parseCondition(c, ln, source));
      let closed = false;
      for (;;) {
        const next = queue[i + 1];
        const nextWord = next ? firstWord(next.text) : '';
        if (!next || (nextWord !== 'ELIF' && nextWord !== 'ELSE')) break;
        i++;
        if (next.shaky) n.unsure = true;
        if (closed) {
          error(c, next, `${nextWord} cannot follow ELSE: ELSE is the last branch of an IF.`);
          n.unsure = true;
          parseBody(c, n, next.kids);
          continue;
        }
        if (nextWord === 'ELSE') {
          if (next.text !== 'ELSE') error(c, next, 'ELSE stands alone on its line. For a second condition use ELIF.');
          closed = true;
          branch(next, null);
        } else {
          const elifSource = next.text.slice(4).trim();
          if (elifSource === '') error(c, next, 'ELIF needs a condition after it. For "in every other case" use ELSE.');
          branch(next, elifSource === '' ? { k: 'num', v: 1 } : parseCondition(c, next, elifSource));
        }
      }
      out.push({ t: 'if', ln, branches });
    } else if (word === 'ELIF' || word === 'ELSE') {
      error(c, ln, `${word} must come straight after an IF block at the same depth, and there is none here.`);
      n.unsure = true;
      parseBody(c, n, ln.kids);
    } else if (word === 'CHOICE') {
      alone();
      const options: Opt[] = [];
      for (const kid of ln.kids) {
        if (!kid.text.startsWith('*')) {
          error(c, kid, 'Directly inside a CHOICE every line is an option, and an option starts with *. What an option does is indented beneath it.');
          n.unsure = true;
          continue;
        }
        const option = parseOption(c, n, kid);
        if (option) options.push(option);
      }
      out.push({ t: 'choice', ln, options });
    } else if (word === 'ROLL') {
      const roll = parseRoll(c, n, ln);
      if (roll) out.push(roll);
    } else if (word === 'EXIT' || word === 'RETURN' || word === 'LOOP') {
      leaf();
      alone();
      out.push({ t: word === 'EXIT' ? 'exit' : word === 'RETURN' ? 'return' : 'loop', ln });
    } else if (word === 'END') {
      leaf();
      const ending = ln.text.slice(3).trim();
      if (ending === '') error(c, ln, 'END needs the id of an ending after it: END like_a_dog.');
      else known(c, ln, 'ending', ending);
      out.push({ t: 'end', ln, ending });
    } else if (word === 'PASS' || word === 'FAIL' || word === 'MOD') {
      if (!orphanOutcomes && !n.stray.has(ln)) error(c, ln, `${word} belongs directly beneath a ROLL line or a CHECK option, one level in from it, and this one is not.`);
      orphanOutcomes = true;
      n.unsure = true;
    } else if (word === 'CHECK') {
      error(c, ln, 'A CHECK is an option of a CHOICE: write * CHECK voice difficulty "label" inside a CHOICE block. For a check the player does not choose, use ROLL.');
      n.unsure = true;
    } else {
      const op = parseSpeakerLine(c, ln);
      if (op) {
        leaf();
        out.push({ t: 'line', ln, op });
        continue;
      }
      n.unsure = true;
      // Most often a long text broken over two lines: the indentation has been reported, and that is the thing to fix.
      if (n.stray.has(ln)) continue;
      const upper = word.toUpperCase();
      const capitals = word !== upper && (STATEMENT_WORDS.includes(upper) || DECLARATION_WORDS.includes(upper)) ? ` (${upper} is written in capitals.)` : '';
      error(
        c,
        ln,
        `This line is not something a node can contain.${capitals} A line of text begins with who says it and a colon (NARRATOR: ..., K: ..., or a character or voice in capitals); something that happens begins with >; a jump with ->.`,
      );
      n.unsure = true;
    }
  }
  return out;
}

// ================================================================ flow: every path must end by going somewhere

/**
 * True when play can run through the whole list and out of its end. Once a
 * statement leaves, nothing after it counts: such lines are reported as never
 * reached, and must not be mistaken for a path that falls off the end.
 */
function listFalls(stmts: readonly Stmt[]): boolean {
  return stmts.every(stmtFalls);
}

/** True when play can carry on with whatever follows this statement. */
function stmtFalls(stmt: Stmt): boolean {
  switch (stmt.t) {
    case 'line':
    case 'fx':
      return true;
    case 'goto':
    case 'exit':
    case 'return':
    case 'end':
    case 'loop':
      return false;
    case 'if':
      return stmt.branches[stmt.branches.length - 1]?.cond !== null || stmt.branches.some((branch) => listFalls(branch.body));
    case 'roll':
      return listFalls(stmt.pass) || listFalls(stmt.fail);
    case 'choice':
      return !stmt.options.some(alwaysAvailable) || stmt.options.some(optionFalls);
  }
}

/** An option that can never be missing from the menu: no IF, no ONCE, and not a CHECK (which can lock). */
function alwaysAvailable(option: Opt): boolean {
  return !option.check && !option.head.once && option.head.cond === undefined;
}

function optionFalls(option: Opt): boolean {
  if (!option.check) return listFalls(option.body);
  const tailReached = listFalls(option.check.pass) || listFalls(option.check.fail);
  return tailReached && listFalls(option.check.tail);
}

/** True when a ->, EXIT, RETURN or END appears anywhere in these statements, however deep. */
function goesSomewhere(stmts: readonly Stmt[]): boolean {
  return stmts.some((stmt) => {
    switch (stmt.t) {
      case 'goto':
      case 'exit':
      case 'return':
      case 'end':
        return true;
      case 'if':
        return stmt.branches.some((branch) => goesSomewhere(branch.body));
      case 'roll':
        return goesSomewhere(stmt.pass) || goesSomewhere(stmt.fail);
      case 'choice':
        return stmt.options.some((option) => goesSomewhere(option.body) || (option.check ? goesSomewhere(option.check.pass) || goesSomewhere(option.check.fail) || goesSomewhere(option.check.tail) : false));
      default:
        return false;
    }
  });
}

function optionLeaves(option: Opt): boolean {
  if (optionFalls(option)) return true;
  if (!option.check) return goesSomewhere(option.body);
  return goesSomewhere(option.check.pass) || goesSomewhere(option.check.fail) || goesSomewhere(option.check.tail);
}

const NEVER_REACHED = 'This line can never be reached: whatever comes before it always goes somewhere else. Remove it, or move it above the line that leaves.';

/** Reports lines that can never be reached, LOOPs outside a CHOICE, and CHOICEs that are empty or can never be left. */
function checkFlow(c: Ctx, stmts: readonly Stmt[], inOption: boolean): void {
  let live = true;
  let reported = false;
  for (const stmt of stmts) {
    if (!live && !reported) {
      error(c, stmt.ln, NEVER_REACHED);
      reported = true;
    }
    switch (stmt.t) {
      case 'loop':
        if (!inOption) error(c, stmt.ln, 'LOOP is only allowed inside a CHOICE option: it offers that choice again. To finish a node use -> and a node, EXIT, RETURN or END.');
        break;
      case 'if':
        for (const branch of stmt.branches) checkFlow(c, branch.body, inOption);
        break;
      case 'roll':
        checkFlow(c, stmt.pass, inOption);
        checkFlow(c, stmt.fail, inOption);
        break;
      case 'choice': {
        if (stmt.options.length === 0) {
          error(c, stmt.ln, 'This CHOICE has no options. Each option is a line beneath it, indented two spaces and starting with *.');
          break;
        }
        for (const option of stmt.options) {
          if (!option.check) {
            checkFlow(c, option.body, true);
            continue;
          }
          checkFlow(c, option.check.pass, true);
          checkFlow(c, option.check.fail, true);
          checkFlow(c, option.check.tail, true);
          const first = option.check.tail[0];
          if (first && !listFalls(option.check.pass) && !listFalls(option.check.fail)) {
            error(c, first.ln, 'This line can never be reached: both PASS and FAIL above it go somewhere else, so nothing after them is ever read. Remove it, or let one of the outcomes carry on.');
          }
        }
        const stays = stmt.options.find(alwaysAvailable);
        if (stays && !stmt.options.some(optionLeaves)) {
          error(
            c,
            stmt.ln,
            `This CHOICE can never be left: the option ${stmt.options.length === 1 ? '' : `"${stays.head.label}" `}is always available, and every option comes back to the choice with LOOP. Give one option a way out: ->, EXIT or END, or simply no LOOP at its end.`,
          );
        }
        break;
      }
      default:
        break;
    }
    live = live && stmtFalls(stmt);
  }
}

/** Where a list of statements that can fall through does so, for the message. */
function fallSite(stmts: readonly Stmt[], owner: Ln): { ln: Ln; why: 'line' | 'if' | 'choice' | 'empty' } {
  const last = stmts[stmts.length - 1];
  if (!last) return { ln: owner, why: 'empty' };
  switch (last.t) {
    case 'if': {
      const open = last.branches.find((branch) => listFalls(branch.body));
      return open ? fallSite(open.body, open.ln) : { ln: last.ln, why: 'if' };
    }
    case 'roll':
      return listFalls(last.pass) ? fallSite(last.pass, last.passLn) : fallSite(last.fail, last.failLn);
    case 'choice': {
      const open = last.options.find(optionFalls);
      if (!open) return { ln: last.ln, why: 'choice' };
      if (!open.check) return fallSite(open.body, open.ln);
      if (open.check.tail.length > 0) return fallSite(open.check.tail, open.ln);
      return listFalls(open.check.pass) ? fallSite(open.check.pass, open.check.passLn) : fallSite(open.check.fail, open.check.failLn);
    }
    default:
      return { ln: last.ln, why: 'line' };
  }
}

const FINISHERS = '-> and a node, EXIT, RETURN or END';

function reportFall(c: Ctx, id: Id, body: readonly Stmt[], nodeLn: Ln): void {
  const site = fallSite(body, nodeLn);
  if (site.why === 'empty' && site.ln === nodeLn) {
    error(c, nodeLn, `NODE ${id} is empty. A node runs from the top and must finish by going somewhere: ${FINISHERS}.`);
  } else if (site.why === 'empty') {
    error(c, site.ln, `NODE ${id} falls off the end: nothing is written beneath this line, so the story carries on past it, and there is nothing there. Finish the path with ${FINISHERS}.`);
  } else if (site.why === 'if') {
    error(c, site.ln, `NODE ${id} falls off the end: when no branch of this IF is taken, the story has nowhere to go. Add an ELSE that goes somewhere, or finish the node after the block with ${FINISHERS}.`);
  } else if (site.why === 'choice') {
    error(c, site.ln, `NODE ${id} falls off the end: when none of this CHOICE's options is available, the story has nowhere to go. Add an option with no IF and no ONCE, or finish the node after the block with ${FINISHERS}.`);
  } else {
    error(c, site.ln, `NODE ${id} falls off the end: after this line the story has nowhere to go. Finish the path with ${FINISHERS}.`);
  }
}

// ================================================================ flattening a node into ops

function compileNode(body: readonly Stmt[]): { ops: Op[]; lines: number[] } {
  const ops: Op[] = [];
  const lines: number[] = [];
  const emit = (op: Op, ln: Ln): number => {
    ops.push(op);
    lines.push(ln.line);
    return ops.length - 1;
  };
  /** A jump whose target is not known yet. */
  const later = (ln: Ln): number => emit({ op: 'jmp', to: -1 }, ln);
  const land = (jumps: readonly number[], to: number): void => {
    for (const at of jumps) ops[at] = { op: 'jmp', to };
  };

  const compile = (stmts: readonly Stmt[], choiceAt: number): void => {
    for (const stmt of stmts) {
      switch (stmt.t) {
        case 'line':
          emit(stmt.op, stmt.ln);
          break;
        case 'fx':
          emit({ op: 'fx', fx: stmt.fx }, stmt.ln);
          break;
        case 'goto':
          emit({ op: 'goto', node: stmt.node }, stmt.ln);
          break;
        case 'exit':
          emit({ op: 'exit' }, stmt.ln);
          break;
        case 'return':
          emit({ op: 'return' }, stmt.ln);
          break;
        case 'end':
          emit({ op: 'end', ending: stmt.ending }, stmt.ln);
          break;
        case 'loop':
          emit({ op: 'jmp', to: Math.max(choiceAt, 0) }, stmt.ln);
          break;
        case 'if': {
          const toEnd: number[] = [];
          stmt.branches.forEach((branch, index) => {
            const test = branch.cond ? emit({ op: 'jf', cond: branch.cond, to: -1 }, branch.ln) : -1;
            compile(branch.body, choiceAt);
            // The last branch runs straight on into whatever follows the block.
            if (index < stmt.branches.length - 1 && listFalls(branch.body)) toEnd.push(later(branch.ln));
            if (branch.cond) ops[test] = { op: 'jf', cond: branch.cond, to: ops.length };
          });
          land(toEnd, ops.length);
          break;
        }
        case 'roll': {
          const at = emit({ op: 'roll', check: stmt.def, pass: -1, fail: -1 }, stmt.ln);
          const after: number[] = [];
          const pass = ops.length;
          compile(stmt.pass, choiceAt);
          if (listFalls(stmt.pass)) after.push(later(stmt.passLn));
          const fail = ops.length;
          compile(stmt.fail, choiceAt);
          if (listFalls(stmt.fail)) after.push(later(stmt.failLn));
          land(after, ops.length);
          ops[at] = { op: 'roll', check: stmt.def, pass, fail };
          break;
        }
        case 'choice': {
          const at = emit({ op: 'choice', options: [], next: -1 }, stmt.ln);
          const options: OptionDef[] = [];
          const toNext: number[] = [];
          for (const option of stmt.options) {
            if (!option.check) {
              const to = ops.length;
              compile(option.body, at);
              if (listFalls(option.body)) toNext.push(later(option.ln));
              options.push({ ...option.head, to });
              continue;
            }
            const toTail: number[] = [];
            const pass = ops.length;
            compile(option.check.pass, at);
            if (listFalls(option.check.pass)) toTail.push(later(option.check.passLn));
            const fail = ops.length;
            compile(option.check.fail, at);
            if (listFalls(option.check.fail)) toTail.push(later(option.check.failLn));
            if (toTail.length > 0) {
              land(toTail, ops.length);
              compile(option.check.tail, at);
              if (listFalls(option.check.tail)) toNext.push(later(option.ln));
            }
            options.push({ ...option.head, check: option.check.def, final: option.check.final, pass, fail });
          }
          // `next` must always be a real op. When the choice can be passed, the
          // flow rules guarantee that something follows it. When it cannot
          // (some option is always there and none carries on), nothing may
          // follow, so a guard is placed for `next` to point at: should a menu
          // ever come up empty against all the rules, the conversation ends
          // quietly instead of running off the end of the node. The guard is a
          // RETURN because that is an EXIT which also does the right thing
          // inside an interruption.
          if (!stmtFalls(stmt)) emit({ op: 'return' }, stmt.ln);
          const next = stmtFalls(stmt) ? ops.length : ops.length - 1;
          land(toNext, next);
          ops[at] = { op: 'choice', options, next };
          break;
        }
      }
    }
  };
  compile(body, -1);
  return { ops, lines };
}

// ================================================================ declarations

interface Decl {
  readonly kind: Kind | 'rules' | 'start' | 'coincidence' | 'protagonist' | 'creation';
  readonly ln: Ln;
  readonly id: string;
  readonly name: string;
  /** What is left of the first line after the keyword, the id and the name. */
  readonly rest: Tok[];
}

/** Registers an id, refusing reserved words and anything declared before. */
function declare(c: Ctx, kind: Kind, id: string, ln: Ln): boolean {
  const shape = shapeProblem(kind, id);
  if (shape) {
    error(c, ln, shape);
    return false;
  }
  if (RESERVED.has(id)) {
    error(c, ln, `"${id}" cannot be used as an id: it is a word the format or the game uses for itself. Choose another.`);
    return false;
  }
  if ((kind === 'voice' || kind === 'meter' || kind === 'counter') && WORDS_NOT_NUMBERS.includes(id)) {
    error(c, ln, `"${id}" cannot be the id of ${A_KIND[kind]}: {${id}} in a text is one of the protagonist's words (${list(WORDS_NOT_NUMBERS.map((word) => `{${word}}`))}), so it could not also print a number. Choose another id.`);
    return false;
  }
  const before = c.names[kind].get(id);
  if (before) {
    error(c, ln, `The ${kind} "${id}" is declared twice: it is already declared at ${before.file}:${before.line}. Everything declared is global, whichever file it is in.`);
    return false;
  }
  // PRIDE: must be one speaker, "pride >= 5" one number and emblem(pride) one
  // picture, so these five kinds may not share an id among themselves.
  if (SHARED_NAMES.includes(kind)) {
    for (const other of SHARED_NAMES) {
      const clash = c.names[other].get(id);
      if (!clash) continue;
      error(c, ln, `"${id}" is already the id of ${A_KIND[other]} (${clash.file}:${clash.line}). Voices, groups, meters, counters and characters share one set of names, so this ${kind} needs an id of its own.`);
      // Registered all the same, so that the one mistake is not repeated at every line that mentions the id.
      break;
    }
  }
  c.names[kind].set(id, ref(ln));
  return true;
}

/** Step 2: reads the first line of every declaration and registers its id. */
function readDeclarations(c: Ctx, roots: readonly Ln[]): Decl[] {
  const decls: Decl[] = [];
  for (const ln of roots) {
    const word = firstWord(ln.text);
    if (!DECLARATION_WORDS.includes(word)) {
      // Its indentation has been reported already, and that is why it is out here.
      if (ln.shaky) continue;
      const upper = word.toUpperCase();
      if (DECLARATION_WORDS.includes(upper)) {
        error(c, ln, `${upper} is written in capitals.`);
      } else if (/^(>|->|\*)/.test(ln.text) || STATEMENT_WORDS.includes(word) || /^[A-Z][A-Z0-9_]*\s*(\[[^\]]*\])?\s*:/.test(ln.text)) {
        error(c, ln, 'This line is at the left margin, so it belongs to nothing. The lines of a node are indented two spaces beneath its NODE line (and the details of anything else beneath its first line).');
      } else {
        error(c, ln, `A line at the left margin starts a declaration, and "${word}" does not begin one.${didYouMean(word, DECLARATION_WORDS)} The declarations are ${list(DECLARATION_WORDS)}.`);
      }
      continue;
    }
    const toks = tokens(c, ln, ln.text);
    if (!toks) continue;
    if (word === 'RULES') {
      if (toks.length > 1) error(c, ln, 'RULES stands alone on its line; its numbers go on the lines indented beneath it.');
      decls.push({ kind: 'rules', ln, id: '', name: '', rest: [] });
      continue;
    }
    if (word === 'PROTAGONIST' || word === 'CREATION') {
      if (toks.length > 1) {
        error(c, ln, `${word} stands alone on its line; ${word === 'CREATION' ? 'its numbers go' : 'who the protagonist is goes'} on the lines indented beneath it${word === 'PROTAGONIST' ? ' (FORENAME: Josef, LETTER: K and the rest)' : ''}.`);
      }
      decls.push({ kind: word === 'CREATION' ? 'creation' : 'protagonist', ln, id: '', name: '', rest: [] });
      continue;
    }
    if (word === 'START') {
      const target = toks[2];
      if (!isWord(toks[1], '->') || !target || target.k !== 'word' || toks.length !== 3) {
        error(c, ln, 'The start of the game is written START -> and the id of a node: START -> arrest.wake.');
        continue;
      }
      decls.push({ kind: 'start', ln, id: target.v, name: '', rest: [] });
      continue;
    }
    if (word === 'COINCIDENCE') {
      // It has no id and no name: only an optional IF, which is read with the details, when every name is known.
      decls.push({ kind: 'coincidence', ln, id: '', name: '', rest: [] });
      continue;
    }
    const kind = word.toLowerCase() as Kind;
    const idTok = toks[1];
    const nameTok = toks[2];
    const needsName = kind !== 'node' && kind !== 'counter';
    if (!idTok || idTok.k !== 'word' || (needsName && (!nameTok || nameTok.k !== 'str'))) {
      error(c, ln, `${word} needs an id${kind === 'node' ? '' : ' and then a name in quotation marks'}: ${EXAMPLE[kind]}.`);
      continue;
    }
    const hasName = nameTok !== undefined && nameTok.k === 'str';
    if (kind === 'node' && toks.length > 2) {
      error(c, ln, `Nothing follows the id of a NODE, and ${toks[2] ? shown(toks[2]) : 'something'} does. Its lines go beneath it, indented two spaces.`);
    }
    if (hasName && nameTok.v.trim() === '') error(c, ln, `This ${kind} has an empty name.`);
    if (!declare(c, kind, idTok.v, ln)) continue;
    c.at[`${kind}:${idTok.v}`] = ref(ln);
    const rest = kind === 'node' ? [] : toks.slice(hasName ? 3 : 2);
    if (kind === 'voice' && rest.some((tok) => isWord(tok, 'UNROLLED'))) c.unrolled.add(idTok.v);
    if (kind === 'voice' && rest.some((tok) => isWord(tok, 'LOCKED'))) c.locked.add(idTok.v);
    if (kind === 'counter' && rest.some((tok) => isWord(tok, 'HABIT'))) c.habits.add(idTok.v);
    decls.push({ kind, ln, id: idTok.v, name: hasName ? fixed(c, ln, nameTok.v) : '', rest });
  }
  return decls;
}

interface Detail {
  readonly value: string;
  readonly ln: Ln;
}

/**
 * Reads the `KEY: value` lines beneath a declaration. Lines that are not one
 * of the keys allowed here are handed back in `others`, for declarations that
 * have lines of their own (a location's SPOT, a meter's ZERO).
 */
function readDetails(
  c: Ctx,
  decl: Ln,
  what: string,
  keys: readonly string[],
  otherWords: readonly string[] = [],
  /** Keys of the first draft of the format that no longer exist here, each with what to do now. */
  removed: Readonly<Record<string, string>> = {},
): { details: Map<string, Detail>; others: Ln[] } {
  const details = new Map<string, Detail>();
  const others: Ln[] = [];
  const allowed = [...keys.map((key) => `${key}:`), ...otherWords];
  // Lines that do not belong here usually come in a run (the first line of the
  // next declaration has gone missing): one message, which counts the rest.
  let strangers: { index: number; more: number } | null = null;
  for (const kid of decl.kids) {
    if (kid.kids[0] && !kid.kids[0].shaky) error(c, kid.kids[0], NOT_A_PARENT);
    const word = firstWord(kid.text);
    if (otherWords.includes(word)) {
      others.push(kid);
      continue;
    }
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:(.*)$/.exec(kid.text);
    const key = match?.[1] ?? '';
    const gone = match ? lookup(removed, key) : undefined;
    if (gone !== undefined) {
      error(c, kid, gone);
      continue;
    }
    if (!match || !keys.includes(key)) {
      const upper = (match ? key : word).toUpperCase();
      let hint = '';
      if (match && keys.includes(upper)) hint = ` ${upper} is written in capitals.`;
      else if (!match && keys.includes(word)) hint = ` Put a colon after ${word}.`;
      else if (match) hint = didYouMean(key, keys);
      else hint = didYouMean(word, otherWords);
      const can = allowed.length > 0 ? `Beneath ${what} there can be ${list(allowed)}.` : `${what} has nothing beneath it.`;
      if (strangers) strangers.more++;
      else {
        strangers = { index: c.diagnostics.length, more: 0 };
        error(c, kid, `This line does not belong to ${what}.${hint} ${can}`);
      }
      continue;
    }
    if (details.has(key)) {
      error(c, kid, `${key} is given twice for this ${what.replace(/^(an?|the) /, '')}.`);
      continue;
    }
    const value = (match[2] ?? '').trim();
    if (value === '') {
      error(c, kid, `${key}: has nothing after the colon.`);
      continue;
    }
    details.set(key, { value, ln: kid });
  }
  const first = strangers ? c.diagnostics[strangers.index] : undefined;
  if (strangers && first && strangers.more > 0) {
    c.diagnostics[strangers.index] = { ...first, message: `${first.message} (Nor ${strangers.more === 1 ? 'does one more line' : `do ${strangers.more} more lines`} beneath it. Is the first line of another declaration missing?)` };
  }
  return { details, others };
}

function noMore(c: Ctx, decl: Decl, from: number): void {
  const extra = decl.rest[from];
  if (extra && decl.kind !== 'rules' && decl.kind !== 'start' && decl.kind !== 'coincidence' && decl.kind !== 'protagonist' && decl.kind !== 'creation') {
    error(c, decl.ln, `${shown(extra)} is not expected on this line. A ${decl.kind} is declared like this: ${EXAMPLE[decl.kind]}.`);
  }
}

function about(c: Ctx, details: Map<string, Detail>, key = 'ABOUT'): string {
  const detail = details.get(key);
  return detail ? fixed(c, detail.ln, detail.value) : '';
}

function readRules(c: Ctx, decl: Decl): Rules {
  const rules: Record<keyof Rules, number> = { ...DEFAULT_RULES };
  const where: Partial<Record<keyof Rules, Ln>> = {};
  for (const kid of decl.ln.kids) {
    if (kid.kids[0]) error(c, kid.kids[0], NOT_A_PARENT);
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(kid.text);
    if (!match) {
      error(c, kid, 'A rule is a key, a colon and a number: MAX_RATING: 6.');
      continue;
    }
    const key = match[1] ?? '';
    const gone = lookup(REMOVED_RULE_KEYS, key);
    if (gone !== undefined) {
      error(c, kid, `The rule ${key} has been removed. ${gone} The rules are now ${list(Object.keys(RULE_KEYS))}.`);
      continue;
    }
    const field = lookup(RULE_KEYS, key);
    if (field === undefined) {
      const upper = key.toUpperCase();
      error(c, kid, `There is no rule called ${key}.${lookup(RULE_KEYS, upper) !== undefined ? ` Write it in capitals: ${upper}.` : didYouMean(key, Object.keys(RULE_KEYS))} The rules are ${list(Object.keys(RULE_KEYS))}.`);
      continue;
    }
    if (where[field]) {
      error(c, kid, `${key} is given twice.`);
      continue;
    }
    const value = wholeNumber(match[2]);
    if (value === null) {
      error(c, kid, `${key} needs a whole number, and nothing else on the line: "${match[2] ?? ''}" will not do.`);
      continue;
    }
    rules[field] = value;
    where[field] = kid;
  }
  const at = (field: keyof Rules): SourceRef => where[field] ?? decl.ln;
  // ATTEMPTS_PER_POINT and POINTS_PER_CHAPTER may be 0 (no habit, no points); the other three are divided by or counted up to.
  const atLeastOne = (field: keyof Rules, message: string): void => {
    if (rules[field] >= 1) return;
    error(c, at(field), message);
    // The default stands in, so that a build is not also told its ratings are above a ceiling of nothing.
    rules[field] = DEFAULT_RULES[field];
  };
  atLeastOne('maxRating', 'MAX_RATING must be at least 1.');
  atLeastOne('pencilSlots', 'PENCIL_SLOTS must be at least 1, or no paragraph of the Submission could ever be taken up.');
  atLeastOne('leavesPerStage', 'LEAVES_PER_STAGE must be at least 1: it is how many leaves of the file make one stage of the proceedings.');
  return rules;
}

function readGroup(c: Ctx, decl: Decl): GroupDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a GROUP', ['ABOUT']);
  return { id: decl.id, name: decl.name, about: about(c, details) };
}

function readVoice(c: Ctx, decl: Decl): VoiceDef {
  const group = decl.rest[1];
  let groupId = '';
  let locked = false;
  let unrolled = false;
  if (!isWord(decl.rest[0], 'IN') || !group || group.k !== 'word') {
    error(c, decl.ln, `A voice says which group it is in: ${EXAMPLE.voice}.`);
  } else {
    groupId = group.v;
    known(c, decl.ln, 'group', groupId);
    let at = 2;
    locked = isWord(decl.rest[at], 'LOCKED');
    if (locked) at++;
    unrolled = isWord(decl.rest[at], 'UNROLLED');
    if (unrolled) at++;
    if (unrolled && !locked && isWord(decl.rest[at], 'LOCKED')) {
      // Taken to mean both, so that the one slip is not also reported at every check that uses the voice.
      error(c, decl.ln, 'When a voice is both, LOCKED comes before UNROLLED.');
      locked = true;
      at++;
    }
    const extra = decl.rest[at];
    if (extra) error(c, decl.ln, `${shown(extra)} is not expected on this line. A voice is declared like this: ${EXAMPLE.voice}, and after the group may come LOCKED, then UNROLLED.`);
  }
  const { details } = readDetails(c, decl.ln, 'a VOICE', ['ABOUT', 'GROWS', 'CAPPED']);
  const grows = details.get('GROWS');
  let growth: VoiceDef['grows'];
  if (grows) {
    const match = /^(\S+)\s*\/\s*(\S+)$/.exec(grows.value);
    const per = wholeNumber(match?.[2]);
    const source = match?.[1] ?? '';
    if (!match || per === null || per < 1) {
      error(c, grows.ln, 'GROWS is written as a number, a slash and how many of it make one rating (at least 1): GROWS: leaves / 12.');
    } else if (SPECIALS.includes(source)) {
      growth = { kind: 'special', id: source, per };
    } else if (c.names.counter.has(source)) {
      growth = { kind: 'counter', id: source, per };
    } else {
      const numbers = [...SPECIALS, ...c.names.counter.keys()];
      error(c, grows.ln, `A voice can grow with a counter or with one of the game's own numbers (${list(SPECIALS)}), and "${source}" is neither.${didYouMean(source, numbers)}`);
    }
  }
  const capped = details.get('CAPPED');
  let cap: Id | undefined;
  if (capped) {
    if (!/^\S+$/.test(capped.value)) error(c, capped.ln, 'CAPPED names one meter, the one this voice can never be rated above: CAPPED: standing.');
    else if (known(c, capped.ln, 'meter', capped.value)) cap = capped.value;
  }
  return { id: decl.id, name: decl.name, group: groupId, about: about(c, details), locked, unrolled, ...(cap !== undefined ? { cap } : {}), ...(growth ? { grows: growth } : {}) };
}

function readMeter(c: Ctx, decl: Decl): MeterDef {
  const base = wholeNumber(decl.rest[1]?.k === 'word' ? decl.rest[1].v : undefined);
  let voice: Id | undefined;
  let group: Id | undefined;
  if (!isWord(decl.rest[0], 'BASE') || base === null) {
    error(c, decl.ln, `A meter says what its maximum starts from: ${EXAMPLE.meter} (the VOICE part is optional).`);
  } else {
    // After the base: VOICE and a voice whose rating is added, GROUP and a group whose score is added, either or both.
    const given = { VOICE: false, GROUP: false };
    for (let at = 2; decl.rest[at]; at += 2) {
      const word = decl.rest[at];
      const id = decl.rest[at + 1];
      const part = isWord(word, 'VOICE') ? 'VOICE' : isWord(word, 'GROUP') ? 'GROUP' : null;
      if (part === null) {
        noMore(c, decl, at);
        break;
      }
      if (!id || id.k !== 'word') {
        error(c, decl.ln, `${part} needs the id of a ${part === 'VOICE' ? 'voice' : 'group of voices'} after it: METER breath "Breath" BASE 4 ${part === 'VOICE' ? 'VOICE lungs' : 'GROUP attic'}.`);
        break;
      }
      if (given[part]) {
        error(c, decl.ln, `${part} is given twice for this meter.`);
        break;
      }
      given[part] = true;
      if (part === 'VOICE' && known(c, decl.ln, 'voice', id.v)) voice = id.v;
      if (part === 'GROUP' && known(c, decl.ln, 'group', id.v)) group = id.v;
    }
  }
  const { details, others } = readDetails(c, decl.ln, 'a METER', ['ABOUT'], ['ZERO']);
  let zero: Id | undefined;
  for (const ln of others) {
    const match = /^ZERO\s*->\s*(\S+)$/.exec(ln.text);
    if (!match?.[1]) {
      error(c, ln, 'ZERO is written with an arrow and the node that interrupts when the meter runs out: ZERO -> common.faint.');
    } else if (zero !== undefined) {
      error(c, ln, 'ZERO is given twice for this meter.');
    } else if (known(c, ln, 'node', match[1])) {
      zero = match[1];
      c.at[`meter:${decl.id}.zero`] = ref(ln);
    }
  }
  return { id: decl.id, name: decl.name, about: about(c, details), base: base ?? 0, ...(voice !== undefined ? { voice } : {}), ...(group !== undefined ? { group } : {}), ...(zero !== undefined ? { zero } : {}) };
}

/** Reads a counter. Its FEEDS line is handed back too, so that feeding in a circle can be reported on the right line once every counter has been read. */
function readCounter(c: Ctx, decl: Decl): { counter: CounterDef; feedsAt: Ln | null } {
  const word = decl.rest[0];
  let kind: CounterDef['kind'] = 'hidden';
  if (isWord(word, 'CONDUCT')) kind = 'conduct';
  else if (isWord(word, 'HABIT')) kind = 'habit';
  else if (isWord(word, 'PURSE')) kind = 'purse';
  else if (word) {
    error(
      c,
      decl.ln,
      `${shown(word)} is not expected here. After a counter's name comes CONDUCT (an account of how K. behaves, kept in the file), HABIT (one of K.'s habits, shown on the options tagged with it), PURSE (always visible, like money), or nothing (private bookkeeping).`,
    );
  }
  if (kind !== 'hidden') noMore(c, decl, 1);
  if (kind !== 'hidden' && decl.name === '') error(c, decl.ln, `A ${kind.toUpperCase()} counter is shown to the player, so it needs a name: ${EXAMPLE.counter}.`);
  const { details } = readDetails(c, decl.ln, 'a COUNTER', ['ABOUT', 'FEEDS']);
  const feedsLine = details.get('FEEDS');
  let feeds: Id | undefined;
  if (feedsLine) {
    if (!/^\S+$/.test(feedsLine.value)) error(c, feedsLine.ln, 'FEEDS names one other counter, which gains whatever this one gains: FEEDS: use.');
    else if (feedsLine.value === decl.id) error(c, feedsLine.ln, `The counter "${decl.id}" cannot feed itself. FEEDS names another counter, which gains whatever this one gains.`);
    else if (known(c, feedsLine.ln, 'counter', feedsLine.value)) feeds = feedsLine.value;
  }
  return {
    counter: { id: decl.id, name: decl.name === '' ? nameFromId(decl.id) : decl.name, about: about(c, details), kind, ...(feeds !== undefined ? { feeds } : {}) },
    feedsAt: feeds !== undefined && feedsLine ? feedsLine.ln : null,
  };
}

/**
 * Feeding must come to an end: were rank to feed use and use to feed rank,
 * one "> add" would never finish. Each circle is reported once, at the FEEDS
 * line of its first counter in order of declaration.
 */
function checkFeeding(c: Ctx, counters: Readonly<Record<Id, CounterDef>>, feedsAt: ReadonlyMap<Id, Ln>): void {
  const reported = new Set<Id>();
  for (const start of Object.keys(counters)) {
    if (reported.has(start)) continue;
    const chain: Id[] = [start];
    let at = counters[start]?.feeds;
    while (at !== undefined && !chain.includes(at)) {
      chain.push(at);
      at = counters[at]?.feeds;
    }
    // A chain that runs into a circle further along is not itself the circle; that one is reported from its own first counter.
    const where = feedsAt.get(start);
    if (at !== start || !where) continue;
    for (const id of chain) reported.add(id);
    const round = `${start} feeds ${[...chain.slice(1), start].join(', which feeds ')}`;
    error(c, where, `Feeding goes round in a circle: ${round}. One "> add" would never come to an end. Remove one of these FEEDS lines.`);
  }
}

function readItem(c: Ctx, decl: Decl): ItemDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'an ITEM', ['ABOUT', 'BONUS', 'USE']);
  const bonus = details.get('BONUS');
  const use = details.get('USE');
  let effects: Effect[] | undefined;
  if (bonus) c.at[`item:${decl.id}.bonus`] = ref(bonus.ln);
  if (use) {
    c.at[`item:${decl.id}.use`] = ref(use.ln);
    effects = [];
    for (const part of use.value.split(',')) {
      if (part.trim() === '') {
        error(c, use.ln, 'There is an empty entry in this USE list (a comma with nothing beside it).');
        continue;
      }
      if (part.trim().startsWith('>')) {
        error(c, use.ln, 'In a USE list the effects are written without the >: USE: heal breath 1, add money -2.');
        continue;
      }
      const fx = parseEffect(c, use.ln, part, '');
      if (fx) effects.push(fx);
    }
  }
  return {
    id: decl.id,
    name: decl.name,
    about: about(c, details),
    bonus: bonus ? parseModifiers(c, bonus.ln, 'BONUS', bonus.value) : [],
    ...(effects ? { use: effects } : {}),
  };
}

function readIdea(c: Ctx, decl: Decl): IdeaDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'an IDEA', ['PROMPT', 'WHILE', 'RESULT', 'AFTER', 'ENTRY', 'ENDLESS'], [], {
    MINUTES: 'MINUTES no longer exists: ideas do not mature with time. They are now fair-copied by "> faircopy" (an evening at the desk), every paragraph that is in pencil at once. Remove this line.',
  });
  const endlessLine = details.get('ENDLESS');
  if (endlessLine && endlessLine.value !== 'yes' && endlessLine.value !== 'no') error(c, endlessLine.ln, 'ENDLESS is yes or no: ENDLESS: yes.');
  // An unreadable ENDLESS is taken as yes, so that the one mistake is not also reported as a missing RESULT.
  const endless = endlessLine !== undefined && endlessLine.value !== 'no';
  const lacking: string[] = [];
  if (!details.has('PROMPT')) lacking.push('PROMPT');
  if (!endless && !details.has('RESULT')) lacking.push('RESULT');
  if (lacking.length > 0) {
    error(
      c,
      decl.ln,
      `The idea "${decl.id}" has no ${list(lacking)}. An idea needs a PROMPT (the thought as it first occurs to K., shown while it is in pencil) and a RESULT (what it turns out to mean, shown when it is fair-copied). One that is never finished says ENDLESS: yes, and then needs only the PROMPT.`,
    );
  }
  const during = details.get('WHILE');
  const after = details.get('AFTER');
  const entry = details.get('ENTRY');
  if (endlessLine?.value === 'yes') {
    // Nothing stops the game being played, but a writer who gives an endless idea an AFTER expects it to apply one day.
    const idle = ['RESULT', 'AFTER', 'ENTRY'].filter((key) => details.has(key));
    const first = details.get(idle[0] ?? '');
    if (first) {
      warning(c, first.ln, `The idea "${decl.id}" is ENDLESS: it stays in pencil and is never fair-copied, so its ${list(idle)} can never be shown or applied. Remove ${idle.length === 1 ? 'this line' : 'these lines'}, or remove ENDLESS: yes.`);
    }
  }
  if (during) c.at[`idea:${decl.id}.while`] = ref(during.ln);
  if (after) c.at[`idea:${decl.id}.after`] = ref(after.ln);
  if (entry) c.at[`idea:${decl.id}.entry`] = ref(entry.ln);
  return {
    id: decl.id,
    name: decl.name,
    prompt: about(c, details, 'PROMPT'),
    endless,
    during: during ? parseModifiers(c, during.ln, 'WHILE', during.value) : [],
    result: about(c, details, 'RESULT'),
    after: after ? parseModifiers(c, after.ln, 'AFTER', after.value) : [],
    ...(entry ? { entry: fixed(c, entry.ln, entry.value) } : {}),
  };
}

/** A LOOK line, of a CHARACTER or of the PROTAGONIST: pairs of key=value. What the art makes of them is checked later, by validate.ts. */
function readLook(c: Ctx, line: Detail): Record<string, string> {
  const look: Record<string, string> = {};
  for (const pair of line.value.split(/\s+/)) {
    const match = /^([a-z][a-z0-9_]*)=([a-z0-9][a-z0-9_-]*)$/.exec(pair);
    const key = match?.[1];
    const value = match?.[2];
    if (key === undefined || value === undefined) {
      error(c, line.ln, `"${pair}" cannot be read. A LOOK is pairs of key=value separated by spaces, with no spaces around the =: LOOK: build=stout head=bare.`);
      // One slip (a space beside an =) spoils every pair after it; one message is enough.
      break;
    } else if (lookup(look, key) !== undefined) {
      error(c, line.ln, `This LOOK gives "${key}" twice.`);
    } else {
      look[key] = value;
    }
  }
  return look;
}

function readCharacter(c: Ctx, decl: Decl): CharacterDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a CHARACTER', ['ROLE', 'LOOK']);
  const lookLine = details.get('LOOK');
  if (lookLine) c.at[`character:${decl.id}.look`] = ref(lookLine.ln);
  return { id: decl.id, name: decl.name, role: about(c, details, 'ROLE'), look: lookLine ? readLook(c, lookLine) : {} };
}

function readTask(c: Ctx, decl: Decl): TaskDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a TASK', ['ABOUT']);
  return { id: decl.id, name: decl.name, about: about(c, details) };
}

function readEnding(c: Ctx, decl: Decl): EndingDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'an ENDING', ['ABOUT']);
  return { id: decl.id, name: decl.name, about: about(c, details) };
}

function readChapter(c: Ctx, decl: Decl): { chapter: ChapterDef; numbered: boolean } {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a CHAPTER', ['NUMBER', 'MONTH', 'DATE'], [], {
    WEEK: 'WEEK no longer exists: the trial is counted in months. Write MONTH and the month of the year-long trial the chapter falls in, from 1 to 12.',
  });
  const read = (key: 'NUMBER' | 'MONTH', lowest: number, highest: number, meaning: string): number | null => {
    const detail = details.get(key);
    if (!detail) {
      // A line that was there and could not be read has had its own message, and so has a WEEK, which says to write MONTH.
      const written = decl.ln.kids.some((kid) => firstWord(kid.text) === key || (key === 'MONTH' && firstWord(kid.text) === 'WEEK'));
      if (!written) error(c, decl.ln, `The chapter "${decl.id}" has no ${key}: ${meaning}.`);
      return null;
    }
    const value = wholeNumber(detail.value);
    if (value === null || value < lowest || value > highest) {
      error(c, detail.ln, `${key} is ${meaning}; "${detail.value}" will not do.`);
      return null;
    }
    return value;
  };
  const position = read('NUMBER', 1, 999, 'the position of the chapter in the story, a whole number from 1');
  const month = read('MONTH', 1, 12, 'the month of the year-long trial the chapter falls in, from 1 to 12');
  return { chapter: { id: decl.id, name: decl.name, number: position ?? 1, date: about(c, details, 'DATE'), month: month ?? 1 }, numbered: position !== null };
}

/** One sentence in which the Court's world intrudes. It has no id: the engine knows it by its place among the others. */
function readCoincidence(c: Ctx, decl: Decl, ordinal: number): CoincidenceDef {
  const key = `coincidence#${ordinal}`;
  c.at[key] = ref(decl.ln);
  const split = splitIf(c, decl.ln, decl.ln.text.slice('COINCIDENCE'.length));
  const extra = split?.toks[0];
  if (extra) error(c, decl.ln, `${shown(extra)} is not expected on this line. A coincidence is the word COINCIDENCE alone, or COINCIDENCE IF and a condition; its sentence goes beneath it, on a TEXT: line.`);
  const { details } = readDetails(c, decl.ln, 'a COINCIDENCE', ['TEXT']);
  // Whatever is beneath it and is not a TEXT line has had its own message, which says that TEXT is what belongs here;
  // and when its own indentation was in doubt, so is what belongs to it.
  if (!details.has('TEXT') && decl.ln.kids.length === 0 && !decl.ln.shaky) {
    error(c, decl.ln, 'This COINCIDENCE has no TEXT line. Its one sentence goes beneath it, indented two spaces: TEXT: Somewhere below, a gramophone began the same record again.');
  }
  return { key, text: about(c, details, 'TEXT'), ...(split?.cond ? { cond: split.cond } : {}) };
}

function readBuild(c: Ctx, decl: Decl): BuildDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a BUILD', ['ABOUT', 'RATINGS', 'SCORES']);
  const scoresLine = details.get('SCORES');
  // A build's scores are its own business: any whole numbers, whatever CREATION allows a player.
  const scores = scoresLine ? readScores(c, scoresLine, `The build "${decl.id}"`) : undefined;
  const withScores = scores ? { scores } : {};
  const ratings: Record<Id, number> = {};
  // Voices the list tried to rate, however badly: one mistake should not also be reported as a voice left out.
  const attempted = new Set<string>();
  const line = details.get('RATINGS');
  if (!line) {
    error(c, decl.ln, `The build "${decl.id}" has no RATINGS line. A build gives a rating to every voice: RATINGS: procedure 4, ledger 4, lungs 2.`);
    return { id: decl.id, name: decl.name, about: about(c, details), ratings, ...withScores };
  }
  for (const part of line.value.split(',')) {
    const words = part.trim().split(/\s+/).filter((w) => w !== '');
    const voice = words[0];
    const rating = wholeNumber(words[1]);
    if (voice !== undefined) attempted.add(voice);
    if (voice === undefined || rating === null || words.length !== 2) {
      error(c, line.ln, `"${part.trim()}" cannot be read. RATINGS is a list separated by commas, each entry a voice and a whole number: procedure 4, ledger 4.`);
      continue;
    }
    if (!known(c, line.ln, 'voice', voice)) continue;
    if (lookup(ratings, voice) !== undefined) {
      error(c, line.ln, `This build rates the voice "${voice}" twice.`);
      continue;
    }
    if (rating > c.rules.maxRating) error(c, line.ln, `The rating ${rating} for "${voice}" is above MAX_RATING (${c.rules.maxRating}). A build's ratings run from 0 to ${c.rules.maxRating}.`);
    ratings[voice] = rating;
  }
  const missing = [...c.names.voice.keys()].filter((voice) => !attempted.has(voice));
  if (missing.length > 0) {
    error(c, line.ln, `The build "${decl.id}" must give a rating to every voice, and it leaves out ${list(missing)}. (A voice that starts at nothing is rated 0.)`);
  }
  return { id: decl.id, name: decl.name, about: about(c, details), ratings, ...withScores };
}

/** The most a group of voices can be given, anywhere: a save keeps nothing higher. */
const MAX_SCORE = 99;

/**
 * A SCORES line, of a BUILD or of a DISPOSITION: a whole number for every
 * group of voices. `whose` begins the message about a group left out ('The
 * build "josef_k"').
 */
function readScores(c: Ctx, line: Detail, whose: string): Record<Id, number> {
  const scores: Record<Id, number> = {};
  // Groups the list tried to score, however badly: one mistake should not also be reported as a group left out.
  const attempted = new Set<string>();
  for (const part of line.value.split(',')) {
    const words = part.trim().split(/\s+/).filter((w) => w !== '');
    const group = words[0];
    const score = wholeNumber(words[1]);
    if (group !== undefined) attempted.add(group);
    if (group === undefined || score === null || words.length !== 2) {
      error(c, line.ln, part.trim() === '' ? 'There is an empty entry in this SCORES list (a comma with nothing beside it).' : `"${part.trim()}" cannot be read. SCORES is a list separated by commas, each entry a group of voices and a whole number: bank 4, lodging 2, attic 1.`);
      continue;
    }
    if (!known(c, line.ln, 'group', group)) continue;
    if (lookup(scores, group) !== undefined) {
      error(c, line.ln, `These SCORES give the group "${group}" a score twice.`);
      continue;
    }
    if (score > MAX_SCORE) {
      error(c, line.ln, `The score ${score} for "${group}" is out of all proportion: a group's score runs from 0 to ${MAX_SCORE}.`);
      continue;
    }
    scores[group] = score;
  }
  const missing = [...c.names.group.keys()].filter((group) => !attempted.has(group));
  if (missing.length > 0) {
    error(c, line.ln, `${whose} must give a score to every group of voices, and it leaves out ${list(missing)}. (A group that is given nothing is scored 0.)`);
  }
  return scores;
}

// ---------------------------------------------------------------- the protagonist, and how a player makes their own

/** What a script that declares no PROTAGONIST is written about. */
const DEFAULT_PROTAGONIST = { forename: 'Josef', letter: 'K', address: 'herr', pronouns: 'he', face: 'k' } as const;

/** The one form of address of a script that declares none. */
const DEFAULT_ADDRESS: AddressDef = { id: 'herr', name: 'Herr', sir: 'sir' };

const PRONOUNS: readonly Pronouns[] = ['he', 'she', 'they'];

/** The longest forename there is room for (the engine cuts a player's to the same length). */
const FORENAME_MAX = 16;
/** What a FACE may be, and what a key or a value of the protagonist's LOOK may be: the engine keeps nothing else of a player's. */
const FACE = /^[a-z0-9-]{1,24}$/;
const PLAYABLE_LOOK = /^[a-z0-9_]{1,24}$/;
const PLAYABLE_LOOK_PAIRS = 24;

function readAddress(c: Ctx, decl: Decl): AddressDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'an ADDRESS', ['SIR']);
  const sirLine = details.get('SIR');
  if (!sirLine && !decl.ln.kids.some((kid) => firstWord(kid.text) === 'SIR')) {
    error(c, decl.ln, `The address "${decl.id}" has no SIR line: what is said to somebody so addressed where the script has {sir}. For example: SIR: sir, or SIR: madam, or the title itself (SIR: Doktor).`);
  }
  // Both words are printed as they stand, in place of {Herr} and {sir}: nothing in them is read again.
  if (/[{}]/.test(decl.name)) error(c, decl.ln, `The name of an address is printed as it stands where the script has {Herr}, so it cannot have braces in it.`);
  if (sirLine && /[{}]/.test(sirLine.value)) error(c, sirLine.ln, `SIR is printed as it stands where the script has {sir}, so it cannot have braces in it.`);
  return { id: decl.id, name: decl.name, sir: sirLine ? prose(sirLine.value) : DEFAULT_ADDRESS.sir };
}

/** Who the script is written about. Whatever is left out is Josef K.'s. */
function readProtagonist(c: Ctx, decl: Decl): Protagonist {
  const { details } = readDetails(c, decl.ln, 'the PROTAGONIST', ['FORENAME', 'LETTER', 'ADDRESS', 'PRONOUNS', 'FACE', 'LOOK']);
  let forename: string = DEFAULT_PROTAGONIST.forename;
  const forenameLine = details.get('FORENAME');
  if (forenameLine) {
    const length = Array.from(forenameLine.value).length;
    if (/[{}]/.test(forenameLine.value) || length > FORENAME_MAX) {
      error(c, forenameLine.ln, `FORENAME is the protagonist's first name as it is printed where the script has {Josef}: at most ${FORENAME_MAX} characters, with no braces among them. "${forenameLine.value}" will not do.`);
    } else forename = forenameLine.value;
  }
  let letter: string = DEFAULT_PROTAGONIST.letter;
  const letterLine = details.get('LETTER');
  if (letterLine) {
    if (/^\p{Lu}$/u.test(letterLine.value)) letter = letterLine.value;
    else {
      const bare = letterLine.value.replace(/\.$/, '');
      const hint = /^\p{Lu}$/u.test(bare) ? ` Leave out the full stop: LETTER: ${bare}.` : /^\p{L}$/u.test(bare) ? ` Write it as a capital: LETTER: ${bare.toUpperCase()}.` : '';
      error(c, letterLine.ln, `LETTER is the one capital letter the protagonist's surname is reduced to, and nothing else: the script writes the full stop after it itself ({K}.). "${letterLine.value}" will not do.${hint}`);
    }
  }
  // With no ADDRESS declared anywhere there is the one the format supplies, herr.
  const addresses = c.names.address.size > 0 ? [...c.names.address.keys()] : [DEFAULT_ADDRESS.id];
  let address: Id = addresses.includes(DEFAULT_PROTAGONIST.address) ? DEFAULT_PROTAGONIST.address : (addresses[0] ?? DEFAULT_ADDRESS.id);
  const addressLine = details.get('ADDRESS');
  if (addressLine) {
    const id = addressLine.value;
    const shape = shapeProblem('address', id);
    if (c.names.address.size > 0) {
      if (known(c, addressLine.ln, 'address', id)) address = id;
    } else if (shape) {
      error(c, addressLine.ln, shape);
    } else if (id !== DEFAULT_ADDRESS.id) {
      error(c, addressLine.ln, `The script declares no ADDRESS, so the one form of address there is is "${DEFAULT_ADDRESS.id}" (Herr, sir), and the protagonist's is given as "${id}". Declare it: ADDRESS ${id} "${nameFromId(id)}", with a SIR: line beneath it.`);
    }
  }
  let pronouns: Pronouns = DEFAULT_PROTAGONIST.pronouns;
  const pronounsLine = details.get('PRONOUNS');
  if (pronounsLine) {
    const given = PRONOUNS.find((p) => p === pronounsLine.value);
    if (given) pronouns = given;
    else {
      const lower = PRONOUNS.find((p) => p === pronounsLine.value.toLowerCase());
      const hint = lower ? ` Write it in lowercase: PRONOUNS: ${lower}.` : didYouMean(pronounsLine.value, PRONOUNS);
      error(c, pronounsLine.ln, `PRONOUNS is he, she or they: how the script's own protagonist is referred to. "${pronounsLine.value}" will not do.${hint}`);
    }
  }
  let face: string = DEFAULT_PROTAGONIST.face;
  const faceLine = details.get('FACE');
  if (faceLine) {
    if (FACE.test(faceLine.value)) face = faceLine.value;
    else error(c, faceLine.ln, `FACE is one short word that chooses the proportions of a head drawn by code, and the same word is always the same face: lowercase letters, digits and hyphens, at most 24 of them. "${faceLine.value}" will not do.`);
  }
  let look: Look = {};
  const lookLine = details.get('LOOK');
  if (lookLine) {
    c.at['protagonist.look'] = ref(lookLine.ln);
    const read = readLook(c, lookLine);
    // The protagonist is somebody a player could have made, and a player's look keeps only short plain words.
    const unplayable = Object.entries(read).find(([key, value]) => !PLAYABLE_LOOK.test(key) || !PLAYABLE_LOOK.test(value));
    if (unplayable) {
      error(c, lookLine.ln, `"${unplayable[0]}=${unplayable[1]}" will not do in the protagonist's LOOK: its keys and values are lowercase letters, digits and underscores, at most 24 of them each (no hyphens), like the ones a player chooses from.`);
    } else if (Object.keys(read).length > PLAYABLE_LOOK_PAIRS) {
      error(c, lookLine.ln, `The protagonist's LOOK has ${Object.keys(read).length} pairs, and there is room for ${PLAYABLE_LOOK_PAIRS}.`);
    } else look = read;
  }
  return { forename, letter, address, pronouns, appearance: { face, drawing: null, look } };
}

const CREATION_KEYS = ['POINTS', 'LOWEST', 'HIGHEST', 'REACH', 'SIGNATURE'] as const;

/**
 * The rules by which a player makes their own starting character. Null when
 * they could not be read: the mistakes have been reported, and a DISPOSITION
 * is then not also measured against numbers that are in doubt.
 */
function readCreation(c: Ctx, decl: Decl): CreationRules | null {
  const { details } = readDetails(c, decl.ln, 'CREATION', CREATION_KEYS);
  const numbers: Partial<Record<(typeof CREATION_KEYS)[number], number>> = {};
  let sound = true;
  const lacking: string[] = [];
  for (const key of CREATION_KEYS) {
    const detail = details.get(key);
    if (!detail) {
      // A line that was there and could not be read has had its own message.
      if (!decl.ln.kids.some((kid) => firstWord(kid.text) === key)) lacking.push(key);
      sound = false;
      continue;
    }
    const value = wholeNumber(detail.value);
    if (value === null) {
      error(c, detail.ln, `${key} needs a whole number from 0 up, and nothing else on the line: "${detail.value}" will not do.`);
      sound = false;
    } else numbers[key] = value;
  }
  if (lacking.length > 0) {
    error(
      c,
      decl.ln,
      `CREATION has no ${list(lacking)}. It needs all five of its numbers: POINTS (how many are placed on the groups of voices), LOWEST and HIGHEST (the least and the most one group may be given), REACH (how far above its group's score a voice can be raised) and SIGNATURE (what the voice singled out begins above the others).`,
    );
  }
  const { POINTS: points, LOWEST: lowest, HIGHEST: highest, REACH: reach, SIGNATURE: signature } = numbers;
  if (!sound || points === undefined || lowest === undefined || highest === undefined || reach === undefined || signature === undefined) return null;
  const at = (key: string): SourceRef => details.get(key)?.ln ?? decl.ln;
  if (highest < lowest) {
    error(c, at('HIGHEST'), `HIGHEST (${highest}) is below LOWEST (${lowest}): no group of voices could be given anything. HIGHEST is the most one group may be given and must be at least LOWEST.`);
    return null;
  }
  const groups = c.names.group.size;
  if (points < groups * lowest || points > groups * highest) {
    const span = groups * lowest === groups * highest ? `exactly ${groups * lowest}` : `between ${groups * lowest} and ${groups * highest}`;
    error(
      c,
      at('POINTS'),
      `POINTS is ${points}, and they could never all be placed: there ${groups === 1 ? 'is 1 group' : `are ${groups} groups`} of voices, each of which may be given ${lowest === highest ? `exactly ${lowest}` : `${lowest} to ${highest}`}, so POINTS must be ${span}.`,
    );
    return null;
  }
  if (highest + signature > c.rules.maxRating) {
    warning(
      c,
      at(signature > 0 ? 'SIGNATURE' : 'HIGHEST'),
      `A voice singled out in a group given HIGHEST (${highest}) would begin at ${highest + signature}, above MAX_RATING (${c.rules.maxRating}). The game can be played like that, but points and habit could then never raise that voice.`,
    );
  }
  return { points, lowest, highest, reach, signature };
}

/** A character ready-made in the proportions CREATION allows. `rules` is null when CREATION is missing or could not be read. */
function readDisposition(c: Ctx, decl: Decl, rules: CreationRules | null): DispositionDef {
  noMore(c, decl, 0);
  const { details } = readDetails(c, decl.ln, 'a DISPOSITION', ['ABOUT', 'SCORES', 'SIGNATURE']);
  const scoresLine = details.get('SCORES');
  let scores: Record<Id, number> = {};
  if (!scoresLine) {
    if (!decl.ln.kids.some((kid) => firstWord(kid.text) === 'SCORES')) {
      error(c, decl.ln, `The disposition "${decl.id}" has no SCORES line. A disposition gives a score to every group of voices: SCORES: bank 4, lodging 2, attic 1.`);
    }
  } else {
    scores = readScores(c, scoresLine, `The disposition "${decl.id}"`);
    // Measured against the rules only when every group came out of the list with a score: one mistake, one message.
    if (rules && [...c.names.group.keys()].every((group) => lookup(scores, group) !== undefined)) {
      const outside = Object.entries(scores).filter(([, score]) => score < rules.lowest || score > rules.highest);
      const sum = Object.values(scores).reduce((total, score) => total + score, 0);
      if (outside.length > 0) {
        error(
          c,
          scoresLine.ln,
          `The disposition "${decl.id}" gives ${list(outside.map(([group, score]) => `${group} ${score}`))}, and CREATION allows a group no fewer than ${rules.lowest} (LOWEST) and no more than ${rules.highest} (HIGHEST).`,
        );
      } else if (sum !== rules.points) {
        error(c, scoresLine.ln, `The scores of the disposition "${decl.id}" add up to ${sum}, and CREATION has ${rules.points} POINTS to place: all of them, and no more.`);
      }
    }
  }
  let signature: Id | null = null;
  const signatureLine = details.get('SIGNATURE');
  if (signatureLine) {
    if (!/^\S+$/.test(signatureLine.value)) {
      error(c, signatureLine.ln, 'SIGNATURE names one voice, the one this disposition singles out: SIGNATURE: procurist.');
    } else if (known(c, signatureLine.ln, 'voice', signatureLine.value)) {
      if (c.locked.has(signatureLine.value)) {
        const open = [...c.names.voice.keys()].filter((id) => !c.locked.has(id));
        error(
          c,
          signatureLine.ln,
          `The voice "${signatureLine.value}" is LOCKED: nobody arrives with more of it than anybody else, so it cannot be a SIGNATURE. ${open.length > 0 ? `The voices that can be singled out are ${list(open)}.` : 'Every voice in this script is LOCKED, so none can be singled out.'}`,
        );
      } else signature = signatureLine.value;
    }
  }
  return { id: decl.id, name: decl.name, about: about(c, details), scores, signature };
}

function readLocation(c: Ctx, decl: Decl): LocationDef {
  noMore(c, decl, 0);
  const { details, others } = readDetails(c, decl.ln, 'a LOCATION', ['ABOUT'], ['ART', 'ENTER', 'SPOT', 'WAY']);
  const art: { id: Id; cond?: Expr }[] = [];
  const enter: { key: string; node: Id; cond?: Expr }[] = [];
  const spots: SpotDef[] = [];
  const ways: WayDef[] = [];
  let plainArt: Ln | null = null;
  for (const ln of others) {
    const split = splitIf(c, ln, ln.text);
    if (!split) continue;
    const toks = split.toks;
    const cond = split.cond ? { cond: split.cond } : {};
    const word = toks[0]?.v ?? '';
    if (word === 'ART') {
      const id = toks[1];
      if (!id || id.k !== 'word' || toks.length !== 2 || !ONE_PART.test(id.v)) {
        error(c, ln, 'A picture is named by one id, with an optional condition last: ART bedroom_night IF night.');
        continue;
      }
      if (plainArt) warning(c, ln, `This ART line can never be used: the one at line ${plainArt.line} has no IF, and the first picture whose condition holds is the one shown. Put the plain one last.`);
      if (!split.cond && !plainArt) plainArt = ln;
      art.push({ id: id.v, ...cond });
      c.at[`${decl.id}#a${art.length}`] = ref(ln);
    } else if (word === 'ENTER') {
      const node = toks[2];
      if (!isWord(toks[1], '->') || !node || node.k !== 'word' || toks.length !== 3) {
        error(c, ln, 'ENTER is written with an arrow and a node, with an optional condition last: ENTER -> arrest.inspector_calls IF spoke_to_both_warders.');
        continue;
      }
      if (!known(c, ln, 'node', node.v)) continue;
      const key = `${decl.id}#e${enter.length + 1}`;
      enter.push({ key, node: node.v, ...cond });
      c.at[key] = ref(ln);
    } else if (word === 'SPOT') {
      const anchor = toks[1];
      const label = toks[2];
      let at = 3;
      let character: Id | undefined;
      let fine = anchor !== undefined && anchor.k === 'word' && label !== undefined && label.k === 'str';
      if (isWord(toks[at], 'AS')) {
        const who = toks[at + 1];
        if (who && who.k === 'word') character = who.v;
        else fine = false;
        at += 2;
      }
      const node = toks[at + 1];
      if (!isWord(toks[at], '->') || !node || node.k !== 'word') fine = false;
      at += 2;
      const once = isWord(toks[at], 'ONCE');
      if (once) at++;
      if (!fine || !anchor || !label || !node || toks[at]) {
        error(c, ln, 'A spot is written in this order: SPOT anchor "Label" AS character -> node ONCE IF condition. AS, ONCE and IF are optional; the anchor, the label, the arrow and the node are not.');
        continue;
      }
      if (!ONE_PART.test(anchor.v)) {
        error(c, ln, `"${anchor.v}" is not an anchor name. An anchor is a named position in the picture, written like an id: by_door.`);
        continue;
      }
      if (label.v.trim() === '') error(c, ln, 'This spot has an empty label.');
      const knownCharacter = character === undefined || known(c, ln, 'character', character);
      if (!known(c, ln, 'node', node.v) || !knownCharacter) continue;
      const key = `${decl.id}#s${spots.length + 1}`;
      spots.push({ key, anchor: anchor.v, label: live(c, ln, label.v), ...(character !== undefined ? { character } : {}), node: node.v, ...cond, once });
      c.at[key] = ref(ln);
    } else {
      const anchor = toks[1];
      const label = toks[2];
      const to = toks[4];
      if (!anchor || anchor.k !== 'word' || !label || label.k !== 'str' || !isWord(toks[3], '->') || !to || to.k !== 'word' || toks.length !== 5) {
        const once = toks.some((tok) => isWord(tok, 'ONCE')) ? ' (A way out cannot be ONCE.)' : '';
        error(c, ln, `A way out is written WAY anchor "Label" -> location, with an optional condition last: WAY door "The next room" -> lodging.parlour IF may_leave_bedroom.${once}`);
        continue;
      }
      if (!ONE_PART.test(anchor.v)) {
        error(c, ln, `"${anchor.v}" is not an anchor name. An anchor is a named position in the picture, written like an id: door.`);
        continue;
      }
      if (label.v.trim() === '') error(c, ln, 'This way out has an empty label.');
      if (!known(c, ln, 'location', to.v)) continue;
      const key = `${decl.id}#w${ways.length + 1}`;
      ways.push({ key, anchor: anchor.v, label: live(c, ln, label.v), to: to.v, ...cond });
      c.at[key] = ref(ln);
    }
  }
  if (art.length === 0) {
    error(c, decl.ln, `The location "${decl.id}" has no ART line, so there is nothing to show. Name its picture: ART bedroom.`);
  } else if (!plainArt) {
    error(c, decl.ln, `Every ART line of the location "${decl.id}" has an IF, so there may be no picture to show. End the list with a plain ART line that has no condition.`);
  }
  return { id: decl.id, name: decl.name, about: about(c, details), art, enter, spots, ways, source: ref(decl.ln) };
}

function readNode(c: Ctx, decl: Decl): { node: NodeDef; lines: number[] } {
  const n: NodeCtx = { id: decl.id, options: 0, checks: 0, unsure: false, stray: new Set() };
  const body = parseBody(c, n, decl.ln.kids);
  if (!n.unsure) {
    checkFlow(c, body, false);
    if (listFalls(body)) reportFall(c, decl.id, body, decl.ln);
  }
  const compiled = compileNode(body);
  return { node: { id: decl.id, ops: compiled.ops, source: ref(decl.ln) }, lines: compiled.lines };
}

// ================================================================ the version

/** FNV-1a over the UTF-8 bytes of the text, as eight hex digits. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  const mix = (byte: number): void => {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  };
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 0x80) mix(code);
    else if (code < 0x800) {
      mix(0xc0 | (code >> 6));
      mix(0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      mix(0xe0 | (code >> 12));
      mix(0x80 | ((code >> 6) & 0x3f));
      mix(0x80 | (code & 0x3f));
    } else {
      mix(0xf0 | (code >> 18));
      mix(0x80 | ((code >> 12) & 0x3f));
      mix(0x80 | ((code >> 6) & 0x3f));
      mix(0x80 | (code & 0x3f));
    }
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * The hash that names a compiled script. Anything that changes what is played
 * changes it. Where a node or a location was written (file and line) is left
 * out, so that adding a comment or a blank line does not make every save
 * believe the script has been rewritten.
 */
export function storyVersion(story: Omit<Story, 'version'>): string {
  // Only the story's own version is left out (a caller may pass a whole Story).
  // Leaving out every key called "version" would also leave out a counter, an
  // item or a LOOK key that happens to have that name, and rewriting it would
  // then not change the hash.
  const body: Record<string, unknown> = { ...story };
  delete body['version'];
  return fnv1a(JSON.stringify(body, (key: string, value: unknown) => (key === 'source' && isSourceRef(value) ? undefined : value)));
}

/** True for a file-and-line and nothing else, so that something whose id happens to be "source" is not left out of the hash with them. */
function isSourceRef(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const keys = Object.keys(value);
  return keys.length === 2 && 'file' in value && 'line' in value && typeof value.file === 'string' && typeof value.line === 'number';
}

// ================================================================ the whole thing

/**
 * Parses every file, in the order given, into one Story. Reports every problem
 * it can find in one run; `story` is null whenever there is at least one error.
 */
export function parseStory(files: readonly SourceFile[]): { story: Story | null; diagnostics: Diagnostic[] } {
  const c: Ctx = { missing: new Map(), diagnostics: [], names: emptyNames(), unrolled: new Set(), habits: new Set(), locked: new Set(), rules: DEFAULT_RULES, at: {}, texts: [] };
  const roots: Ln[] = [];
  for (const file of files) roots.push(...readLines(c, file));
  const decls = readDeclarations(c, roots);

  // RULES is read first whatever its place, because a BUILD is checked against MAX_RATING.
  let rulesAt: Ln | null = null;
  for (const decl of decls) {
    if (decl.kind !== 'rules') continue;
    if (rulesAt) {
      error(c, decl.ln, `RULES may appear only once, and it is already at ${rulesAt.file}:${rulesAt.line}.`);
      continue;
    }
    rulesAt = decl.ln;
    c.at['rules'] = ref(decl.ln);
    c.rules = readRules(c, decl);
  }

  // CREATION likewise, because a DISPOSITION is checked against its numbers (and it against MAX_RATING).
  let creation: CreationRules | null = null;
  let creationAt: Ln | null = null;
  for (const decl of decls) {
    if (decl.kind !== 'creation') continue;
    if (creationAt) {
      error(c, decl.ln, `CREATION may appear only once, and it is already at ${creationAt.file}:${creationAt.line}.`);
      continue;
    }
    creationAt = decl.ln;
    c.at['creation'] = ref(decl.ln);
    creation = readCreation(c, decl);
  }

  const groups: Record<Id, GroupDef> = {};
  const voices: Record<Id, VoiceDef> = {};
  const meters: Record<Id, MeterDef> = {};
  const counters: Record<Id, CounterDef> = {};
  const items: Record<Id, ItemDef> = {};
  const ideas: Record<Id, IdeaDef> = {};
  const characters: Record<Id, CharacterDef> = {};
  const tasks: Record<Id, TaskDef> = {};
  const endings: Record<Id, EndingDef> = {};
  const chapters: Record<Id, ChapterDef> = {};
  const builds: Record<Id, BuildDef> = {};
  const addresses: Record<Id, AddressDef> = {};
  const dispositions: Record<Id, DispositionDef> = {};
  let protagonist: Protagonist | null = null;
  let protagonistAt: Ln | null = null;
  let orphanDisposition = false;
  const coincidences: CoincidenceDef[] = [];
  const feedsAt = new Map<Id, Ln>();
  const locations: Record<Id, LocationDef> = {};
  const nodes: Record<Id, NodeDef> = {};
  const opLines: Record<Id, number[]> = {};
  let start: Id | null = null;
  let startAt: Ln | null = null;
  const chapterNumbers = new Map<number, Decl>();

  for (const decl of decls) {
    switch (decl.kind) {
      case 'rules':
      case 'creation':
        break;
      case 'protagonist':
        if (protagonistAt) {
          error(c, decl.ln, `PROTAGONIST may appear only once, and it is already at ${protagonistAt.file}:${protagonistAt.line}. (The player makes their own; this is only who the script is written about.)`);
          break;
        }
        protagonistAt = decl.ln;
        c.at['protagonist'] = ref(decl.ln);
        protagonist = readProtagonist(c, decl);
        break;
      case 'address':
        addresses[decl.id] = readAddress(c, decl);
        break;
      case 'disposition':
        if (!creationAt && !orphanDisposition) {
          orphanDisposition = true;
          error(
            c,
            decl.ln,
            `The disposition "${decl.id}" is a character made by the rules of CREATION, and the script has no CREATION. Add one (CREATION, with POINTS, LOWEST, HIGHEST, REACH and SIGNATURE beneath it), or offer this character as a BUILD instead.`,
          );
        }
        dispositions[decl.id] = readDisposition(c, decl, creation);
        break;
      case 'start':
        if (startAt) {
          error(c, decl.ln, `START may appear only once, and it is already at ${startAt.file}:${startAt.line}.`);
          break;
        }
        startAt = decl.ln;
        c.at['start'] = ref(decl.ln);
        if (decl.ln.kids[0]) error(c, decl.ln.kids[0], NOT_A_PARENT);
        if (known(c, decl.ln, 'node', decl.id)) start = decl.id;
        break;
      case 'group':
        groups[decl.id] = readGroup(c, decl);
        break;
      case 'voice':
        voices[decl.id] = readVoice(c, decl);
        break;
      case 'meter':
        meters[decl.id] = readMeter(c, decl);
        break;
      case 'counter': {
        const { counter, feedsAt: line } = readCounter(c, decl);
        counters[decl.id] = counter;
        if (line) feedsAt.set(decl.id, line);
        break;
      }
      case 'item':
        items[decl.id] = readItem(c, decl);
        break;
      case 'idea':
        ideas[decl.id] = readIdea(c, decl);
        break;
      case 'character':
        characters[decl.id] = readCharacter(c, decl);
        break;
      case 'task':
        tasks[decl.id] = readTask(c, decl);
        break;
      case 'ending':
        endings[decl.id] = readEnding(c, decl);
        break;
      case 'chapter': {
        const { chapter, numbered } = readChapter(c, decl);
        chapters[decl.id] = chapter;
        if (!numbered) break;
        const twin = chapterNumbers.get(chapter.number);
        if (twin) error(c, decl.ln, `The chapters "${twin.id}" and "${decl.id}" both have NUMBER ${chapter.number}. Each chapter has its own place in the story.`);
        else chapterNumbers.set(chapter.number, decl);
        break;
      }
      case 'coincidence':
        coincidences.push(readCoincidence(c, decl, coincidences.length + 1));
        break;
      case 'build':
        builds[decl.id] = readBuild(c, decl);
        break;
      case 'location':
        locations[decl.id] = readLocation(c, decl);
        break;
      case 'node': {
        const { node, lines } = readNode(c, decl);
        nodes[decl.id] = node;
        opLines[decl.id] = lines;
        break;
      }
    }
  }

  checkFeeding(c, counters, feedsAt);

  // A script that declares no form of address has the one; one that declares no protagonist is written about Josef K.
  if (Object.keys(addresses).length === 0) addresses[DEFAULT_ADDRESS.id] = DEFAULT_ADDRESS;
  const firstAddress = Object.keys(addresses)[0] ?? DEFAULT_ADDRESS.id;
  const written: Protagonist = protagonist ?? {
    forename: DEFAULT_PROTAGONIST.forename,
    letter: DEFAULT_PROTAGONIST.letter,
    address: lookup(addresses, DEFAULT_PROTAGONIST.address) ? DEFAULT_PROTAGONIST.address : firstAddress,
    pronouns: DEFAULT_PROTAGONIST.pronouns,
    appearance: { face: DEFAULT_PROTAGONIST.face, drawing: null, look: {} },
  };
  namedOutright(c, written, (lookup(addresses, written.address) ?? DEFAULT_ADDRESS).name);

  if (!startAt) {
    const first = files[0];
    error(c, { file: first ? first.name : 'story', line: 1 }, files.length === 0 ? 'There is no script: no .docket files were given.' : 'The script has no START line, so the game has nowhere to begin. Add one at the left margin: START -> arrest.wake.');
  }

  finishMissing(c);
  const order = new Map(files.map((file, index) => [file.name, index]));
  const seen = new Set<string>();
  const diagnostics = c.diagnostics
    .filter((d) => {
      const key = `${d.file}\u0000${d.line}\u0000${d.severity}\u0000${d.message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((d, index) => ({ d, index }))
    .sort((a, b) => (order.get(a.d.file) ?? 0) - (order.get(b.d.file) ?? 0) || a.d.line - b.d.line || a.index - b.index)
    .map((entry) => entry.d);

  if (start === null || diagnostics.some((d) => d.severity === 'error')) return { story: null, diagnostics };

  const body: Omit<Story, 'version'> = {
    rules: c.rules,
    groups,
    voices,
    meters,
    counters,
    items,
    ideas,
    characters,
    tasks,
    endings,
    chapters,
    builds,
    protagonist: written,
    addresses,
    creation,
    dispositions,
    coincidences,
    locations,
    nodes,
    start,
  };
  const story: Story = { version: storyVersion(body), ...body };
  originsByStory.set(story, { ops: opLines, at: c.at });
  return { story, diagnostics };
}
