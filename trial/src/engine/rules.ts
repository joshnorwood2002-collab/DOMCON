// The rules of the game as pure functions of (story, state): what a condition
// evaluates to, what a voice's rating is and what it is made of, how large a
// meter can be, what stage the proceedings are at, what the odds of a check
// are, which options a choice offers and what a place looks like. Nothing
// here changes the state, so the engine, the save loader and the tests can
// all ask the same questions and be sure of getting the same answers.

import type {
  CheckDef,
  Expr,
  GameState,
  Id,
  ModView,
  Modifier,
  Op,
  OptionDef,
  PlaceView,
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

/** The most a meter can hold right now. Never below 1, so a clamp can never empty a meter. */
export function meterMax(story: Story, state: GameState, meter: Id): number {
  const def = lookup(story.meters, meter);
  if (!def) return 1;
  let n = def.base + (def.voice === undefined ? 0 : effectiveRating(story, state, def.voice));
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

/** `{name}` or `{name:form}`, as story/parse.ts checks them when the script is compiled. */
const NUMBER_IN_TEXT = /\{([a-z][a-z0-9_]*)(?::([a-z][a-z0-9_]*))?\}/g;

/**
 * True when a word put in at this point of the text begins a sentence: it
 * stands first, or what comes before it ends in a full stop, a question mark
 * or an exclamation mark. Quotation marks, brackets and emphasis in between
 * are looked through. The stop after an initial (K.) ends nothing.
 */
function beginsSentence(text: string, at: number): boolean {
  const before = text.slice(0, at).replace(/[\s"'\u201C\u201D\u2018\u2019*_([]+$/, '');
  if (before === '') return true;
  if (!/[.!?]$/.test(before)) return false;
  return !/(^|[^\p{L}\p{N}])\p{Lu}\.$/u.test(before);
}

/**
 * The text with its numbers filled in: `{doors_tried}` becomes "three" (or
 * "Three" where it begins a sentence, "none" for nothing, "14" above twelve)
 * and `{doors_tried:figures}` becomes "3". The numbers are the ones a
 * condition would read at this moment. Braces that name nothing the story
 * counts, or a form there is not, are left as they are written.
 */
export function fillNumbers(story: Story, state: GameState, text: string): string {
  if (!text.includes('{')) return text;
  return text.replace(NUMBER_IN_TEXT, (written: string, name: string, form: string | undefined, at: number) => {
    const n = numberNamed(story, state, name);
    if (n === null || (form !== undefined && form !== 'figures')) return written;
    if (form === 'figures') return String(n);
    const word = numberInWords(n);
    return beginsSentence(text, at) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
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
  const mods = check.mods.map((mod) => ({ reason: fillNumbers(story, state, mod.reason), n: mod.n, active: evalExpr(story, state, mod.cond) }));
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
    const view = { key: spot.key, anchor: spot.anchor, label: fillNumbers(story, state, spot.label), usedBefore: used };
    spots.push(spot.character === undefined ? view : { ...view, character: spot.character });
  }
  const ways: WayView[] = [];
  for (const way of def.ways) {
    if (way.cond && !evalExpr(story, state, way.cond)) continue;
    ways.push({ key: way.key, anchor: way.anchor, label: fillNumbers(story, state, way.label), to: way.to });
  }
  return { id: def.id, name: def.name, about: def.about, art: art?.id ?? '', spots, ways };
}
