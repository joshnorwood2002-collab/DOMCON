// Turning a game in progress into text and back.
//
// Writing is easy. Reading is the careful half: a save comes back from
// storage that the player, a browser extension or an older version of the
// game may have touched, so nothing in it is believed. Every field is rebuilt
// from scratch against the story as it is today: ids the story does not have
// are dropped, numbers are forced into the range the rules allow, and a save
// that cannot be made sense of is refused (null) rather than half-loaded.
// loadState never throws.
//
// A save has grown since format 2 began: it now also says who is accused
// (`who`) and what the groups of voices were given when the character was
// made (`scores`, `signature`). A save without them is an older one and is
// read as the story's own protagonist's, so the format's number has not moved.

import type {
  CheckMemory,
  CheckResult,
  Disposition,
  Draft,
  FileLeaf,
  GameEvent,
  GameState,
  Id,
  IdeaState,
  Notice,
  Position,
  Speaker,
  Story,
} from '../contracts.ts';
import { beginning, buildScores, ceilingOf, choiceAt, lookup, meterMax, numberIn, offeredOptions, ownProtagonist, pencilRoom, tidyProtagonist } from './rules.ts';
import type { Beginning } from './rules.ts';

/**
 * Bumped whenever the shape of a save changes in a way an older reader could
 * not cope with. Format 1 was the first draft of the rules (experience, a
 * clock, ideas that matured with time); a save in it is refused, not converted.
 */
export const SAVE_FORMAT = 2;

/** How much of the record a state keeps: enough to show what was just said after loading. */
export const RECORD_MAX = 400;

// Ceilings for numbers a save claims. Nothing in honest play comes near them;
// they exist so that a doctored save cannot make arithmetic misbehave.
const MAX_TEXT = 4_000_000;
const MAX_RATING = 99;
const MAX_SCORE = 99;
const MAX_COUNT = 1_000_000_000;
const MAX_ITEMS = 999;
const MAX_LEAVES = 5000;
const MAX_LINE = 4000;
const MAX_STACK = 32;
/** More than any meter can hold: where a meter stands before it is cut down to its maximum. */
const METER_CEILING = 1_000_000;

/** The state before a game has been started: nothing set, nowhere, nothing waiting. */
export function blankState(story: Story): GameState {
  return {
    story: story.version,
    before: [],
    rng: 0,
    who: ownProtagonist(story),
    scores: {},
    signature: null,
    ratings: {},
    meters: {},
    counters: {},
    flags: {},
    items: {},
    ideas: {},
    attempts: {},
    coincidences: {},
    tasks: {},
    seen: {},
    chosen: {},
    checks: {},
    fired: {},
    collapsing: {},
    file: [],
    doorsSeen: {},
    doorsTried: {},
    points: 0,
    chapter: null,
    location: null,
    at: null,
    stack: [],
    ending: null,
    record: [],
    tally: { lines: 0, checksPassed: 0, checksFailed: 0, collapses: 0 },
  };
}

/**
 * An independent copy. Events, leaves, positions and the protagonist are
 * never changed once made, so the copy shares them; everything the engine
 * writes to is copied.
 */
export function cloneState(s: GameState): GameState {
  const ideas: Record<Id, IdeaState> = {};
  for (const id of Object.keys(s.ideas)) {
    const idea = s.ideas[id];
    if (idea) ideas[id] = { status: idea.status };
  }
  const checks: Record<string, CheckMemory> = {};
  for (const key of Object.keys(s.checks)) {
    const memory = s.checks[key];
    if (memory) checks[key] = { status: memory.status, bonus: memory.bonus };
  }
  return {
    story: s.story,
    before: s.before.slice(),
    rng: s.rng,
    who: s.who,
    scores: { ...s.scores },
    signature: s.signature,
    ratings: { ...s.ratings },
    meters: { ...s.meters },
    counters: { ...s.counters },
    flags: { ...s.flags },
    items: { ...s.items },
    ideas,
    attempts: { ...s.attempts },
    coincidences: { ...s.coincidences },
    tasks: { ...s.tasks },
    seen: { ...s.seen },
    chosen: { ...s.chosen },
    checks,
    fired: { ...s.fired },
    collapsing: { ...s.collapsing },
    file: s.file.slice(),
    doorsSeen: { ...s.doorsSeen },
    doorsTried: { ...s.doorsTried },
    points: s.points,
    chapter: s.chapter,
    location: s.location,
    at: s.at,
    stack: s.stack.slice(),
    ending: s.ending,
    record: s.record.slice(),
    tally: { ...s.tally },
  };
}

/**
 * Cuts every meter that holds more than it can down to its maximum, and says
 * what was cut. A voice may be capped by what one meter holds and may in turn
 * set what another can hold, so one cut can call for another: this goes round
 * until nothing more gives. A cut only ever lowers, and never below 1, so it ends.
 */
export function trimMeters(story: Story, state: GameState): { id: Id; delta: number }[] {
  const cuts: { id: Id; delta: number }[] = [];
  for (let again = true; again; ) {
    again = false;
    for (const id of Object.keys(story.meters)) {
      const now = numberIn(state.meters, id);
      const max = meterMax(story, state, id);
      if (now > max) {
        state.meters[id] = max;
        cuts.push({ id, delta: max - now });
        again = true;
      }
    }
  }
  return cuts;
}

/**
 * Fills every meter. With capped voices "full" is the most the meters can
 * hold together, so they all start from more than any could hold and are
 * cut down from there.
 */
export function fillMeters(story: Story, state: GameState): void {
  for (const id of Object.keys(story.meters)) state.meters[id] = METER_CEILING;
  trimMeters(story, state);
}

/**
 * Gives a state in which nothing has happened yet the numbers a game starts
 * with (the ratings, the scores of the groups and the signature) and fills
 * its meters. Used by the engine's start() on the real state and by draftOf()
 * on one that is thrown away.
 */
export function beginState(story: Story, state: GameState, from: Beginning): void {
  state.ratings = { ...from.ratings };
  state.scores = { ...from.scores };
  state.signature = from.signature;
  fillMeters(story, state);
}

/**
 * What a starting character would come to, for the form on which it is made:
 * the ratings, how far each unlocked voice could be raised, what every meter
 * would hold, the points still to place, and what is wrong with it. Nothing
 * is changed: the sums are done on a state of their own.
 */
export function draftOf(story: Story, build: Id, disposition?: Disposition): Draft {
  const from = beginning(story, build, disposition);
  const state = blankState(story);
  beginState(story, state, from);
  const ceilings: Record<Id, number> = {};
  for (const id of Object.keys(story.voices)) if (story.voices[id]?.locked === false) ceilings[id] = ceilingOf(story, state, id);
  return { ratings: from.ratings, ceilings, meters: state.meters, left: from.left, problems: from.problems };
}

export function serializeState(state: GameState): string {
  return JSON.stringify({ format: SAVE_FORMAT, state });
}

// ---------------------------------------------------------------- reading

type Bag = Record<string, unknown>;

const ID = /^[a-z][a-z0-9_]*$/;

function isBag(v: unknown): v is Bag {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** The field as a plain object, or an empty one. Only its own entries are ever read. */
function bag(v: unknown): Bag {
  return isBag(v) ? v : {};
}

function own(b: Bag, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(b, key) ? b[key] : undefined;
}

function list(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** A whole number forced into [min, max], or the fallback when the value is not a number at all. */
function int(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(v)));
}

function text(v: unknown, max: number): string | null {
  return typeof v === 'string' && v.length <= max ? v : null;
}

/** The id, when it is a string naming an entry of the table. */
function known<T>(table: Readonly<Record<string, T>>, v: unknown): Id | null {
  return typeof v === 'string' && lookup(table, v) !== undefined ? v : null;
}

/** The keys of a saved set (a record of `true`) that pass the test. */
function keepSet(v: unknown, keep: (key: string) => boolean): Record<string, true> {
  const out: Record<string, true> = {};
  const b = bag(v);
  for (const key of Object.keys(b)) if (b[key] === true && keep(key)) out[key] = true;
  return out;
}

/** Every key the story could ever put into the state's sets, gathered once per load. */
function storyKeys(story: Story) {
  const options = new Set<string>();
  const doors = new Set<string>();
  const checks = new Map<string, boolean>(); // check key -> final
  const fired = new Set<string>();
  const coincidences = new Set<string>();
  for (const coincidence of story.coincidences) coincidences.add(coincidence.key);
  for (const id of Object.keys(story.nodes)) {
    for (const op of story.nodes[id]?.ops ?? []) {
      if (op.op !== 'choice') continue;
      for (const option of op.options) {
        options.add(option.key);
        if (option.door) doors.add(option.key);
        if (option.check) checks.set(option.check.key, option.final === true);
      }
    }
  }
  for (const id of Object.keys(story.locations)) {
    const location = story.locations[id];
    if (!location) continue;
    for (const enter of location.enter) fired.add(enter.key);
    for (const spot of location.spots) fired.add(spot.key);
  }
  return { options, doors, checks, fired, coincidences };
}

function readPosition(story: Story, v: unknown): Position | null {
  if (!isBag(v)) return null;
  const node = known(story.nodes, own(v, 'node'));
  const pc = own(v, 'pc');
  if (node === null || typeof pc !== 'number' || !Number.isInteger(pc)) return null;
  const ops = lookup(story.nodes, node)?.ops ?? [];
  return pc >= 0 && pc < ops.length ? { node, pc } : null;
}

function readSpeaker(story: Story, v: unknown): Speaker | null {
  if (!isBag(v)) return null;
  const kind = own(v, 'kind');
  if (kind === 'narrator' || kind === 'k' || kind === 'file') return { kind };
  if (kind === 'character') {
    const id = known(story.characters, own(v, 'id'));
    return id === null ? null : { kind, id };
  }
  if (kind === 'voice') {
    const id = known(story.voices, own(v, 'id'));
    return id === null ? null : { kind, id };
  }
  return null;
}

function readNotice(story: Story, v: unknown): Notice | null {
  if (!isBag(v)) return null;
  const kind = own(v, 'kind');
  const num = (key: string): number | null => {
    const n = own(v, key);
    return typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : null;
  };
  switch (kind) {
    case 'meter':
    case 'counter': {
      const table = kind === 'meter' ? story.meters : story.counters;
      const id = known<unknown>(table, own(v, 'id'));
      const delta = num('delta');
      return id === null || delta === null ? null : { kind, id, delta };
    }
    case 'voice': {
      const id = known(story.voices, own(v, 'id'));
      const delta = num('delta');
      const habit = own(v, 'habit');
      return id === null || delta === null || typeof habit !== 'boolean' ? null : { kind, id, delta, habit };
    }
    case 'item': {
      const id = known(story.items, own(v, 'id'));
      const gained = own(v, 'gained');
      return id === null || typeof gained !== 'boolean' ? null : { kind, id, gained };
    }
    case 'point':
      return { kind };
    case 'idea': {
      const id = known(story.ideas, own(v, 'id'));
      const what = own(v, 'what');
      return id === null || (what !== 'offered' && what !== 'matured') ? null : { kind, id, what };
    }
    case 'task': {
      const id = known(story.tasks, own(v, 'id'));
      const what = own(v, 'what');
      return id === null || (what !== 'opened' && what !== 'done') ? null : { kind, id, what };
    }
    default:
      return null;
  }
}

function readCheckResult(story: Story, v: unknown): CheckResult | null {
  if (!isBag(v)) return null;
  const key = text(own(v, 'key'), 200);
  const voice = known(story.voices, own(v, 'voice'));
  const title = text(own(v, 'title'), MAX_LINE);
  const dice = list(own(v, 'dice'));
  const success = own(v, 'success');
  const final = own(v, 'final');
  const forced = own(v, 'forced');
  const d1 = dice[0];
  const d2 = dice[1];
  const die = (d: unknown): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= 6;
  if (key === null || voice === null || title === null || dice.length !== 2 || !die(d1) || !die(d2)) return null;
  if (typeof success !== 'boolean' || typeof final !== 'boolean' || typeof forced !== 'boolean') return null;
  const mods: { reason: string; n: number }[] = [];
  for (const m of list(own(v, 'mods')).slice(0, 50)) {
    if (!isBag(m)) continue;
    const reason = text(own(m, 'reason'), MAX_LINE);
    const n = own(m, 'n');
    if (reason !== null && typeof n === 'number' && Number.isFinite(n)) mods.push({ reason, n: Math.trunc(n) });
  }
  return {
    key,
    voice,
    title,
    difficulty: int(own(v, 'difficulty'), -MAX_RATING, 1000, 0),
    dice: [d1, d2],
    rating: int(own(v, 'rating'), 0, 1000, 0),
    mods,
    total: int(own(v, 'total'), -1000, 3000, 0),
    against: int(own(v, 'against'), -1000, 3000, 0),
    success,
    // Whether the dice matched is a fact about the dice, so it is read off them rather than believed.
    matched: d1 === d2,
    final,
    forced,
  };
}

/** One entry of the record, rebuilt field by field, or null when it is not an event this story could have produced. */
function readEvent(story: Story, v: unknown): GameEvent | null {
  if (!isBag(v)) return null;
  switch (own(v, 't')) {
    case 'line': {
      const who = readSpeaker(story, own(v, 'who'));
      const words = text(own(v, 'text'), MAX_LINE);
      if (who === null || words === null) return null;
      const g = own(v, 'gate');
      if (isBag(g)) {
        const voice = known(story.voices, own(g, 'voice'));
        const below = own(g, 'below');
        if (voice !== null && typeof below === 'boolean') {
          return { t: 'line', who, text: words, gate: { voice, threshold: int(own(g, 'threshold'), -MAX_RATING, MAX_RATING, 0), below } };
        }
      }
      return { t: 'line', who, text: words };
    }
    case 'echo': {
      const words = text(own(v, 'text'), MAX_LINE);
      const action = own(v, 'action');
      return words === null || typeof action !== 'boolean' ? null : { t: 'echo', text: words, action };
    }
    case 'check': {
      const result = readCheckResult(story, own(v, 'result'));
      return result === null ? null : { t: 'check', result };
    }
    case 'coincidence': {
      const words = text(own(v, 'text'), MAX_LINE);
      return words === null ? null : { t: 'coincidence', text: words };
    }
    case 'notice': {
      const notice = readNotice(story, own(v, 'notice'));
      return notice === null ? null : { t: 'notice', notice };
    }
    case 'chapter': {
      const id = known(story.chapters, own(v, 'id'));
      return id === null ? null : { t: 'chapter', id };
    }
    case 'place': {
      const id = known(story.locations, own(v, 'id'));
      return id === null ? null : { t: 'place', id };
    }
    case 'ending': {
      const id = known(story.endings, own(v, 'id'));
      return id === null ? null : { t: 'ending', id };
    }
    default:
      // Sounds are never kept in the record, and anything else is not an event.
      return null;
  }
}

/**
 * Reads a save back against the story as it is now. Returns null for anything
 * that cannot be resumed. `revised` is true when the script has changed since
 * the save was made: the conversation that was in progress is then abandoned
 * and the player is left looking around the place K. was in.
 */
export function loadState(story: Story, input: string): { state: GameState; revised: boolean } | null {
  try {
    return read(story, input);
  } catch {
    // The reader is written not to throw; this is the promise kept even if it is wrong about that.
    return null;
  }
}

function read(story: Story, input: string): { state: GameState; revised: boolean } | null {
  if (typeof input !== 'string' || input.length > MAX_TEXT) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return null;
  }
  if (!isBag(parsed) || own(parsed, 'format') !== SAVE_FORMAT) return null;
  const raw = own(parsed, 'state');
  if (!isBag(raw)) return null;

  const keys = storyKeys(story);
  const state = blankState(story);

  for (const e of list(own(raw, 'before'))) {
    const id = known(story.endings, e);
    if (id !== null && !state.before.includes(id)) state.before.push(id);
  }
  state.rng = int(own(raw, 'rng'), 0, 0xffffffff, 0);

  // Who is accused. A save written before a player could make their own has
  // nobody in it, and is the story's own protagonist's; anything else goes
  // through the same tidying as a new game's.
  const who = own(raw, 'who');
  state.who = who === undefined ? ownProtagonist(story) : tidyProtagonist(story, who);

  // The scores of the groups of voices. A save from before there were any
  // gets those of the build it would have started from: the story's first
  // build that gives scores (none, when no build does).
  const scores = own(raw, 'scores');
  if (isBag(scores)) {
    for (const id of Object.keys(story.groups)) {
      const n = own(scores, id);
      if (typeof n === 'number' && Number.isFinite(n)) state.scores[id] = int(n, 0, MAX_SCORE, 0);
    }
  } else {
    const build = Object.keys(story.builds).find((id) => story.builds[id]?.scores !== undefined);
    if (build !== undefined) state.scores = buildScores(story, build);
  }
  const signature = known(story.voices, own(raw, 'signature'));
  state.signature = signature !== null && lookup(story.voices, signature)?.locked === false ? signature : null;

  const ratings = bag(own(raw, 'ratings'));
  for (const id of Object.keys(story.voices)) state.ratings[id] = int(own(ratings, id), 0, MAX_RATING, 0);

  const counters = bag(own(raw, 'counters'));
  for (const id of Object.keys(story.counters)) {
    const n = int(own(counters, id), 0, MAX_COUNT, 0);
    if (n > 0) state.counters[id] = n;
  }

  // Flags are not declared anywhere, so the most that can be asked is that the name could be one.
  state.flags = keepSet(own(raw, 'flags'), (key) => ID.test(key) && key.length <= 80);

  const items = bag(own(raw, 'items'));
  for (const id of Object.keys(story.items)) {
    const n = int(own(items, id), 0, MAX_ITEMS, 0);
    if (n > 0) state.items[id] = n;
  }

  const ideas = bag(own(raw, 'ideas'));
  for (const id of Object.keys(story.ideas)) {
    const def = story.ideas[id];
    const saved = own(ideas, id);
    if (!def || !isBag(saved)) continue;
    const claimed = own(saved, 'status');
    if (claimed !== 'offered' && claimed !== 'mulling' && claimed !== 'held') continue;
    let status: IdeaState['status'] = claimed;
    // An endless paragraph is never fair-copied, so a save that has one in ink is mistaken about it.
    if (status === 'held' && def.endless) status = 'mulling';
    // Only so many can be in pencil at once; whatever does not fit goes back to being merely offered.
    // Ink is for good and takes no room, so a paragraph in ink is always kept.
    if (status === 'mulling' && pencilRoom(story, state).used >= pencilRoom(story, state).total) status = 'offered';
    state.ideas[id] = { status };
  }

  // Habit: how far each voice is towards its next point. Where habit is switched on the
  // count is always short of a full set, since a full set is spent the moment it is reached.
  const attempts = bag(own(raw, 'attempts'));
  const perPoint = story.rules.attemptsPerPoint;
  for (const id of Object.keys(story.voices)) {
    const n = int(own(attempts, id), 0, perPoint > 0 ? Math.max(0, Math.trunc(perPoint) - 1) : MAX_COUNT, 0);
    if (n > 0) state.attempts[id] = n;
  }
  state.coincidences = keepSet(own(raw, 'coincidences'), (key) => keys.coincidences.has(key));

  const tasks = bag(own(raw, 'tasks'));
  for (const id of Object.keys(story.tasks)) {
    const status = own(tasks, id);
    if (status === 'open' || status === 'done') state.tasks[id] = status;
  }

  state.seen = keepSet(own(raw, 'seen'), (key) => lookup(story.nodes, key) !== undefined);
  state.chosen = keepSet(own(raw, 'chosen'), (key) => keys.options.has(key));
  state.fired = keepSet(own(raw, 'fired'), (key) => keys.fired.has(key));
  state.doorsSeen = keepSet(own(raw, 'doorsSeen'), (key) => keys.doors.has(key));
  state.doorsTried = keepSet(own(raw, 'doorsTried'), (key) => keys.doors.has(key));
  // A door that was tried was necessarily offered first.
  for (const key of Object.keys(state.doorsTried)) state.doorsSeen[key] = true;

  const checks = bag(own(raw, 'checks'));
  for (const [key, final] of keys.checks) {
    const saved = own(checks, key);
    if (!isBag(saved)) continue;
    const status = own(saved, 'status');
    const bonus = int(own(saved, 'bonus'), -1000, 1000, 0);
    if (status === 'passed') state.checks[key] = { status, bonus };
    // The script decides whether a failure is for good, not the save.
    else if (status === 'failed' || status === 'locked') state.checks[key] = { status: final ? 'failed' : 'locked', bonus };
  }

  state.chapter = known(story.chapters, own(raw, 'chapter'));
  for (const leaf of list(own(raw, 'file')).slice(0, MAX_LEAVES)) {
    if (!isBag(leaf)) continue;
    const words = text(own(leaf, 'text'), MAX_LINE);
    if (words !== null) state.file.push({ text: words, chapter: known(story.chapters, own(leaf, 'chapter')) } satisfies FileLeaf);
  }

  state.points = int(own(raw, 'points'), 0, 1000, 0);

  // Meters last: what a meter can hold depends on ratings, ideas, items and the file, and
  // through a capped voice on what another meter holds. So the saved values all go in
  // first (a missing one as more than full) and are then cut down to their maximums.
  const meters = bag(own(raw, 'meters'));
  for (const id of Object.keys(story.meters)) state.meters[id] = int(own(meters, id), 0, METER_CEILING, METER_CEILING);
  trimMeters(story, state);
  state.collapsing = keepSet(
    own(raw, 'collapsing'),
    (key) => lookup(story.meters, key)?.zero !== undefined && numberIn(state.meters, key) === 0,
  );

  const record = list(own(raw, 'record'));
  for (const e of record.slice(Math.max(0, record.length - RECORD_MAX))) {
    const event = readEvent(story, e);
    if (event) state.record.push(event);
  }

  const tally = bag(own(raw, 'tally'));
  state.tally = {
    lines: int(own(tally, 'lines'), 0, MAX_COUNT, 0),
    checksPassed: int(own(tally, 'checksPassed'), 0, MAX_COUNT, 0),
    checksFailed: int(own(tally, 'checksFailed'), 0, MAX_COUNT, 0),
    collapses: int(own(tally, 'collapses'), 0, MAX_COUNT, 0),
  };

  state.location = known(story.locations, own(raw, 'location'));
  state.ending = known(story.endings, own(raw, 'ending'));
  const revised = own(raw, 'story') !== story.version;

  if (state.ending !== null) return { state, revised };

  if (!revised) {
    state.at = readPosition(story, own(raw, 'at'));
    for (const p of list(own(raw, 'stack')).slice(0, MAX_STACK)) {
      const position = readPosition(story, p);
      if (position) state.stack.push(position);
    }
    // The only place a game ever waits inside a node is a choice with something to pick.
    const choice = choiceAt(story, state);
    if (!choice || !offeredOptions(story, state, choice).some((offer) => !offer.locked)) {
      state.at = null;
      state.stack = [];
    }
  }
  // A conversation may be in progress before K. is anywhere (the game can open on a
  // choice), but only where the script is bound to put him somewhere before it ends.
  // A save that claims otherwise would run the engine into an EXIT with no place to exit to.
  if (state.at !== null && state.location === null && (state.stack.length > 0 || canEndNowhere(story, state.at))) {
    state.at = null;
    state.stack = [];
  }
  // With no conversation to resume, K. must at least be somewhere.
  if (state.at === null && state.location === null) return null;
  return { state, revised };
}

/**
 * Whether the story, waiting at this choice, could reach an EXIT (or a RETURN
 * with nothing to return to) without first passing a `move`. Walks every path
 * the ops allow, whatever the conditions say.
 */
function canEndNowhere(story: Story, from: Position): boolean {
  const visited = new Set<string>();
  const todo: Position[] = [];
  const reach = (node: Id, pc: number): void => {
    const key = `${node}:${pc}`;
    if (visited.has(key)) return;
    visited.add(key);
    todo.push({ node, pc });
  };
  reach(from.node, from.pc);
  for (let at = todo.pop(); at !== undefined; at = todo.pop()) {
    const { node, pc } = at;
    const op = lookup(story.nodes, node)?.ops[pc];
    // Running off a node or into one that does not exist is the script's bug, but it is not a safe ending either.
    if (!op) return true;
    switch (op.op) {
      case 'line':
        reach(node, pc + 1);
        break;
      case 'fx':
        // Once K. has been moved somewhere, whatever follows has a place to end in.
        if (op.fx.fx !== 'move' || lookup(story.locations, op.fx.location) === undefined) reach(node, pc + 1);
        break;
      case 'jf':
        reach(node, pc + 1);
        reach(node, op.to);
        break;
      case 'jmp':
        reach(node, op.to);
        break;
      case 'choice':
        reach(node, op.next);
        for (const option of op.options) {
          for (const to of [option.to, option.pass, option.fail]) if (to !== undefined) reach(node, to);
        }
        break;
      case 'roll':
        reach(node, op.pass);
        reach(node, op.fail);
        break;
      case 'goto':
        reach(op.node, 0);
        break;
      case 'exit':
      case 'return':
        return true;
      case 'end':
        break;
    }
  }
  return false;
}
