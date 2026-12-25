// A player that is not a person. It plays a story through the same Engine
// interface the screen uses, picking by a policy, so that the tests and the
// command line can ask the questions a writer cannot answer by reading: can
// every ending be reached, is any node or option dead, and is there anywhere
// a player can end up with nothing left to do that changes anything.
//
// Every run is decided by its seed, policy, build, the endings it is told
// came before and who plays it, so any run a sweep reports can be played
// again exactly.
//
// The bot also reads what it is shown, in one respect: a text that reaches
// the player with a brace still in it was not printed properly (a word of
// the protagonist's misspelt, a number that is not one), and the run says so.

import type { Disposition, Engine, GameEvent, GameState, Id, Pronouns, Protagonist, Story, View } from '../contracts.ts';
import { createEngine } from './engine.ts';
import { nextRandom, seedRng } from './rng.ts';

/**
 * 'first' and 'last' always take the first or last thing on offer: predictable
 * paths for tests. 'random' picks evenly. 'explorer' prefers options and spots
 * it has not used and ways it has not taken, and otherwise picks at random: it
 * is the policy that finds dead content.
 */
export type BotPolicy = 'random' | 'first' | 'last' | 'explorer';

/**
 * A hand on the bot's shoulder, for the endings that no wandering reaches: a
 * player who wants something plays towards it, and a route says how. Whatever
 * the guide does not decide is left to the policy.
 *
 * Every pattern is tested against one line of text per thing on offer: its
 * key, its label, and then what a player can see about it, for example
 *
 *   block.decision#o2 You are dismissed. The papers may be sent to my office at the bank. CHECK:procurist:5:final:42%
 *   evening.attics#o9 Go up to the Court's offices, unsummoned, at the cost of breath. DOOR
 *   arrest.papers#o1 ... TAG:helper
 *   friend.hall#s3 Fräulein Bürstner's door SPOT
 *   arrest.bedroom#w1 The next room WAY
 */
export interface BotGuide {
  /** Tried in order: the first pattern that matches anything on offer decides, and one of the things it matches is taken. */
  readonly prefer?: readonly RegExp[];
  /** Left alone while anything else is on offer. `prefer` wins over `avoid`. */
  readonly avoid?: readonly RegExp[];
  /**
   * More to prefer, as the game stands at this moment: tried before `prefer`,
   * in the same way. For what a route wants only once something else has
   * happened (an evening at the desk, once the paragraph it is after is in
   * pencil).
   */
  readonly now?: (state: GameState) => readonly RegExp[];
  /** The only paragraphs this run takes up, as they are offered. Without this the policy takes up whatever comes. */
  readonly ideas?: readonly Id[];
  /** Voices on which this run places its points, in this order and round again. Without this the policy scatters them. */
  readonly points?: readonly Id[];
}

/** How often one preferred thing is taken before the guide lets go of it, so that a preference cannot become a circle. */
const PREFER_AT_MOST = 6;

/** Steps with nothing new and nothing changed after which a run is called stuck. */
export const STUCK_AFTER = 400;
const DEFAULT_MAX_STEPS = 20_000;

export interface BotOptions {
  readonly seed: number;
  readonly policy: BotPolicy;
  /** Defaults to the story's first build. */
  readonly build?: Id;
  readonly maxSteps?: number;
  /** Endings to pretend earlier games reached, for the script's `before_...` conditions. */
  readonly before?: readonly Id[];
  /** Who is accused. Left out, the story's own protagonist. */
  readonly who?: Protagonist;
  /** The character made by hand that the game starts from. Left out, the build alone decides. */
  readonly disposition?: Disposition;
  /** What this run plays towards. */
  readonly guide?: BotGuide;
  /** Called after every step with what the bot did, what came of it and the state it left, for a verbose replay. */
  readonly trace?: (action: string, events: readonly GameEvent[], state: GameState) => void;
}

export interface BotRun {
  readonly seed: number;
  readonly policy: BotPolicy;
  readonly build: Id | null;
  readonly before: readonly Id[];
  /** Who was accused, as the engine tidied them: the story's own protagonist when none was given. */
  readonly who: Protagonist;
  readonly disposition: Disposition | null;
  /** The ending reached, or null when the run stopped for another reason. */
  readonly ending: Id | null;
  /** Calls made that advanced the game: options picked, spots used, ways taken, items used. */
  readonly steps: number;
  /** Lines read. */
  readonly lines: number;
  readonly stopped: 'ended' | 'stuck' | 'step-limit' | 'error';
  /** The error's message when `stopped` is 'error'; what was wrong when 'stuck'; otherwise null. */
  readonly error: string | null;
  /** Where the run was when it stopped. `node` is null while K. was looking around. */
  readonly where: { readonly chapter: Id | null; readonly location: Id | null; readonly node: Id | null };
  /** The last thing the bot did or tried to do. */
  readonly lastAction: string | null;
  /** Ids of the nodes entered. */
  readonly nodes: readonly Id[];
  /** Keys of the options picked. */
  readonly options: readonly string[];
  /** Ids of the locations K. was in. */
  readonly locations: readonly Id[];
  readonly checksPassed: number;
  readonly checksFailed: number;
  /**
   * The first text shown to the player that still had a brace in it, with
   * where it was shown; null when every text was printed clean. The run goes
   * on all the same: this is a fault in the script, not in the game.
   */
  readonly braces: string | null;
}

/**
 * The first piece of text anywhere in what the player is shown (the events of
 * a step, a view, the leaves of the file) that has a brace in it, or null.
 * Everything that reaches the player has been printed for their protagonist
 * by then, so no brace should be left.
 */
export function braceIn(shown: unknown): string | null {
  if (typeof shown === 'string') return shown.includes('{') || shown.includes('}') ? shown : null;
  if (typeof shown !== 'object' || shown === null) return null;
  for (const part of Array.isArray(shown) ? shown : Object.values(shown)) {
    const found = braceIn(part);
    if (found !== null) return found;
  }
  return null;
}

/**
 * Everything about the state that counts as "something changed": a run in
 * which this stays the same for hundreds of steps is going round in circles.
 * The dice, the count of attempts towards a habit, the coincidences used and
 * the record are left out on purpose: they move even when nothing is
 * happening. (A voice that grows from habit does count, and does stop: no
 * voice grows past Rules.maxRating.)
 */
function fingerprint(s: GameState): string {
  const ideas = Object.keys(s.ideas).map((id) => `${id}:${s.ideas[id]?.status}`);
  const checks = Object.keys(s.checks).map((key) => `${key}:${s.checks[key]?.status}`);
  return JSON.stringify([
    s.flags,
    s.counters,
    s.meters,
    s.items,
    s.ratings,
    s.tasks,
    ideas,
    checks,
    s.location,
    s.chapter,
    s.ending,
    s.points,
    Object.keys(s.seen).length,
    Object.keys(s.chosen).length,
    Object.keys(s.fired).length,
    Object.keys(s.doorsSeen).length,
    Object.keys(s.doorsTried).length,
    s.file.length,
  ]);
}

/** True when the events alone show that something changed, which saves taking a fingerprint. A check or a coincidence alone does not. */
function eventful(events: readonly GameEvent[]): boolean {
  return events.some((e) => e.t === 'place' || e.t === 'chapter' || e.t === 'ending' || e.t === 'notice');
}

/** Plays one game from the start until it ends, gets stuck, errors or runs out of steps. */
export function playThrough(story: Story, options: BotOptions): BotRun {
  const { seed, policy } = options;
  const maxSteps = options.maxSteps ?? DEFAULT_MAX_STEPS;
  const before = options.before ?? [];
  const build = options.build ?? Object.keys(story.builds)[0] ?? null;
  const engine: Engine = createEngine(story);
  const locations = new Set<Id>();
  const waysTaken = new Set<string>();
  // The bot's own dice, kept apart from the game's so that what it picks does not disturb what it rolls.
  let dice = seedRng(seed ^ 0x5bd1e995);
  let steps = 0;
  let lastAction: string | null = null;
  let braces: string | null = null;
  /** Reads what the player has just been shown, and keeps the first text with a brace in it. */
  const read = (shown: unknown, where: () => string): void => {
    if (braces !== null) return;
    const found = braceIn(shown);
    if (found !== null) braces = `${where()}: "${found}"`;
  };
  const whereabouts = (): string => {
    const s = engine.state;
    return s.at ? `in the node ${s.at.node}` : `at ${s.location ?? 'no location'}`;
  };

  const random = (): number => {
    const r = nextRandom(dice);
    dice = r.state;
    return r.value;
  };
  const any = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))] as T;
  const guide = options.guide;
  const preferred = new Map<string, number>();
  /**
   * One of the list: by the guide when it has a view, otherwise by the policy.
   * `fresh` says which of them the explorer has not tried; `text` is the line
   * the guide's patterns are tested against, and its first word is the key.
   */
  const choose = <T>(offered: readonly T[], fresh: (item: T) => boolean, text?: (item: T) => string): T => {
    let list = offered;
    if (guide && text) {
      for (const pattern of [...(guide.now?.(engine.state) ?? []), ...(guide.prefer ?? [])]) {
        const wanted = list.filter((item) => pattern.test(text(item)) && (preferred.get(text(item)) ?? 0) < PREFER_AT_MOST);
        if (wanted.length === 0) continue;
        const pick = any(wanted);
        preferred.set(text(pick), (preferred.get(text(pick)) ?? 0) + 1);
        return pick;
      }
      const avoid = guide.avoid ?? [];
      const rest = list.filter((item) => !avoid.some((pattern) => pattern.test(text(item))));
      if (rest.length > 0) list = rest;
    }
    if (policy === 'first') return list[0] as T;
    if (policy === 'last') return list[list.length - 1] as T;
    if (policy === 'explorer') {
      const untried = list.filter(fresh);
      if (untried.length > 0) return any(untried);
    }
    return any(list);
  };

  const finish = (stopped: BotRun['stopped'], error: string | null): BotRun => {
    const s = engine.state;
    read(s.file, () => 'on a leaf of the file');
    return {
      seed,
      policy,
      build,
      before,
      who: s.who,
      disposition: options.disposition ?? null,
      ending: s.ending,
      steps,
      lines: s.tally.lines,
      stopped,
      error,
      where: { chapter: s.chapter, location: s.location, node: s.at?.node ?? null },
      lastAction,
      nodes: Object.keys(s.seen),
      options: Object.keys(s.chosen),
      locations: [...locations],
      checksPassed: s.tally.checksPassed,
      checksFailed: s.tally.checksFailed,
      braces,
    };
  };

  /** Makes one call to the engine and notes what it did. Returns null when the call threw. */
  const act = (action: string, call: () => GameEvent[]): GameEvent[] | string => {
    lastAction = action;
    let events: GameEvent[];
    try {
      events = call();
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    for (const e of events) if (e.t === 'place') locations.add(e.id);
    read(events, () => `after "${action}", ${whereabouts()}`);
    options.trace?.(action, events, engine.state);
    return events;
  };

  let pointsPlaced = 0;
  /** Paragraphs the bot has rubbed out once already. It does so once each, so that swapping them about is never mistaken for progress. */
  const rubbedOut = new Set<Id>();

  /**
   * The things a player does from the sheet between moves: take up the
   * paragraphs on offer while there is room in pencil, and place points. The
   * random policy does them only some of the time, so that different runs do
   * them at different moments.
   */
  const housekeeping = (): void => {
    if (policy === 'random' && random() < 0.5) return;
    const s = engine.state;
    for (const id of Object.keys(story.ideas)) {
      if (s.ideas[id]?.status !== 'offered') continue;
      if (guide?.ideas) {
        // A guided run takes up the paragraphs it was told to, and makes room for them at the cost of any other.
        if (!guide.ideas.includes(id)) continue;
        const room = engine.pencilSlots();
        if (room.used >= room.total) {
          const out = Object.keys(story.ideas).find((other) => s.ideas[other]?.status === 'mulling' && !guide.ideas?.includes(other));
          if (out === undefined || !engine.dropIdea(out)) continue;
          options.trace?.(`rub out the paragraph ${out}`, [], engine.state);
        }
        if (engine.takeUpIdea(id)) options.trace?.(`take up the paragraph ${id}`, [], engine.state);
        continue;
      }
      const room = engine.pencilSlots();
      if (room.used >= room.total) {
        // No room. Now and then the wandering policies rub a paragraph out to make some, as a player
        // would: endless paragraphs never leave the pencil by themselves, and what waits behind
        // the one on offer would otherwise never be reached.
        if ((policy !== 'random' && policy !== 'explorer') || random() >= 0.1) continue;
        const pencilled = Object.keys(story.ideas).filter((other) => s.ideas[other]?.status === 'mulling' && !rubbedOut.has(other));
        if (pencilled.length === 0) continue;
        const out = any(pencilled);
        if (!engine.dropIdea(out)) continue;
        rubbedOut.add(out);
        options.trace?.(`rub out the paragraph ${out}`, [], engine.state);
      }
      if (engine.takeUpIdea(id)) options.trace?.(`take up the paragraph ${id}`, [], engine.state);
    }
    const open = Object.keys(story.voices).filter((id) => story.voices[id]?.locked === false);
    // Each point is tried once: a voice at its ceiling refuses it, and the point is then kept for later.
    for (let tries = s.points; tries > 0 && s.points > 0 && open.length > 0; tries--) {
      const wanted = (guide?.points ?? []).filter((id) => open.includes(id));
      const voice = wanted.length > 0 ? (wanted[pointsPlaced % wanted.length] as Id) : choose(open, () => false);
      if (engine.spendPoint(voice)) {
        pointsPlaced++;
        options.trace?.(`place a point on ${voice}`, [], engine.state);
      } else if (wanted.length > 0) pointsPlaced++;
    }
  };

  if (build === null) return finish('error', 'the story has no BUILD to play with');
  const opening = act(`start as ${build}`, () =>
    engine.start({ seed, before, build, ...(options.who === undefined ? {} : { who: options.who }), ...(options.disposition === undefined ? {} : { disposition: options.disposition }) }),
  );
  if (typeof opening === 'string') return finish('error', opening);
  if (engine.state.location !== null) locations.add(engine.state.location);

  let idle = 0;
  let last = fingerprint(engine.state);
  for (;;) {
    const view: View = engine.view();
    if (view.mode === 'ended') return finish('ended', null);
    if (view.mode === 'unstarted') return finish('error', 'the game is in no state to be played: nothing started');
    if (steps >= maxSteps) return finish('step-limit', null);
    if (idle >= STUCK_AFTER) return finish('stuck', `${STUCK_AFTER} steps in which nothing new was seen and nothing changed`);
    read(view, () => `on the screen ${whereabouts()}`);
    housekeeping();

    let result: GameEvent[] | string;
    const usable = Object.keys(story.items).filter((id) => story.items[id]?.use !== undefined && (engine.state.items[id] ?? 0) > 0);
    if ((policy === 'random' || policy === 'explorer') && usable.length > 0 && random() < 0.03) {
      // Now and then, and never always: some content wants the item kept and some wants it used.
      const item = any(usable);
      result = act(`use the item ${item}`, () => engine.useItem(item));
    } else if (view.mode === 'choice') {
      const open = view.options.filter((o) => !o.check?.locked);
      if (open.length === 0) return finish('error', `a choice in ${engine.state.at?.node} is waiting with nothing that can be picked`);
      const option = choose(
        open,
        (o) => !o.chosenBefore,
        (o) =>
          `${o.key} ${o.label}${o.door ? ' DOOR' : ''}${o.tag ? ` TAG:${o.tag}` : ''}${o.check ? ` CHECK:${o.check.voice}:${o.check.difficulty}:${o.check.final ? 'final' : 'retry'}:${Math.round(o.check.chance * 100)}%` : ''}`,
      );
      result = act(`choose ${option.key} "${option.label}"`, () => engine.choose(option.key));
    } else {
      const { spots, ways } = view.place;
      if (spots.length === 0 && ways.length === 0) return finish('stuck', `nothing to look at and no way out of ${view.place.id}`);
      const things = [...spots.map((spot) => ({ spot, way: null })), ...ways.map((way) => ({ spot: null, way }))];
      // 'last' prefers the last way out to the last spot, so that it moves about instead of standing still.
      const thing =
        policy === 'last' && ways.length > 0
          ? { spot: null, way: ways[ways.length - 1] ?? null }
          : choose(
              things,
              (t) => (t.spot ? !t.spot.usedBefore : t.way ? !waysTaken.has(t.way.key) : false),
              (t) => (t.spot ? `${t.spot.key} ${t.spot.label} SPOT${t.spot.usedBefore ? ' USED' : ''}` : t.way ? `${t.way.key} ${t.way.label} WAY${waysTaken.has(t.way.key) ? ' TAKEN' : ''}` : ''),
            );
      if (thing.spot) {
        const spot = thing.spot;
        result = act(`use ${spot.key} "${spot.label}"`, () => engine.interact(spot.key));
      } else if (thing.way) {
        const way = thing.way;
        waysTaken.add(way.key);
        result = act(`go ${way.key} "${way.label}"`, () => engine.travel(way.key));
      } else {
        return finish('error', 'the bot found nothing to do where there was something');
      }
    }
    steps++;
    if (typeof result === 'string') return finish('error', result);

    if (eventful(result)) {
      idle = 0;
      continue;
    }
    // A quiet step: only now is it worth the cost of comparing everything.
    const now = fingerprint(engine.state);
    if (now === last) idle++;
    else {
      idle = 0;
      last = now;
    }
  }
}

// ---------------------------------------------------------------- sweeps

/**
 * Who plays a run of a sweep. 'own' is the story's own protagonist with the
 * build alone, as the story was written. 'she' and 'they' are somebody else:
 * another name and letter, another form of address, and (where the story
 * lets a character be made by hand) a disposition, by turns one of the
 * ready-made ones and one placed at random.
 */
export type BotCast = 'own' | 'she' | 'they';

export const CASTS: readonly BotCast[] = ['own', 'she', 'they'];

/** Forenames for the protagonists a sweep makes up. Some are as long as a name may be, and some bring their own punctuation. */
const FORENAMES: Readonly<Record<Exclude<BotCast, 'own'>, readonly string[]>> = {
  she: ['Anna', 'Ottla', 'Felice', 'Marie-Therese', 'Wilhelmine Luise', "D'Arcy", 'Zo\u00EB'],
  they: ['Robin', 'Alex', 'Sascha', 'Maximiliane Rosa', 'Jo', 'Ren\u00E9', 'Kim'],
};

const LETTERS: readonly string[] = Array.from('ABCDEFGHILMNOPRSTUVWZ\u00D6');

function oneOf<T>(list: readonly T[], random: () => number): T | undefined {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/**
 * A character made by hand at random, within the story's rules: every group
 * is given the least, the remaining points are placed one at a time on
 * groups that have room, and (more often than not) a voice is singled out.
 */
function randomDisposition(story: Story, random: () => number): Disposition | null {
  const rules = story.creation;
  if (!rules) return null;
  const groups = Object.keys(story.groups);
  const scores: Record<Id, number> = {};
  for (const group of groups) scores[group] = rules.lowest;
  for (let left = rules.points - groups.length * rules.lowest; left > 0; left--) {
    const room = groups.filter((group) => (scores[group] ?? 0) < rules.highest);
    const group = oneOf(room, random);
    if (group === undefined) break;
    scores[group] = (scores[group] ?? 0) + 1;
  }
  const open = Object.keys(story.voices).filter((id) => story.voices[id]?.locked === false);
  const pick = Math.floor(random() * (open.length + 1));
  return { scores, signature: open[pick] ?? null };
}

/**
 * Who plays the run with this seed in this cast, and from what disposition.
 * Decided by the seed alone, so a run a sweep reports can be played again:
 * pass the result to playThrough.
 */
export function castFor(story: Story, cast: BotCast, seed: number): { who?: Protagonist; disposition?: Disposition } {
  if (cast === 'own') return {};
  // Dice of its own, so that who plays disturbs neither the game's dice nor the bot's.
  let dice = seedRng(seed ^ 0x2545f491);
  const random = (): number => {
    const r = nextRandom(dice);
    dice = r.state;
    return r.value;
  };
  const pronouns: Pronouns = cast;
  const own = story.protagonist;
  const addresses = Object.keys(story.addresses);
  // Somebody else's form of address where the story has another to give.
  const others = addresses.filter((id) => id !== own.address);
  const who: Protagonist = {
    forename: oneOf(FORENAMES[cast], random) ?? own.forename,
    letter: oneOf(LETTERS, random) ?? own.letter,
    address: oneOf(others.length > 0 ? others : addresses, random) ?? own.address,
    pronouns,
    appearance: { face: `${cast}-${seed % 1000}`, drawing: null, look: own.appearance.look },
  };
  const ready = Object.values(story.dispositions);
  const readyMade = ready.length > 0 && random() < 0.5 ? oneOf(ready, random) : undefined;
  const disposition = readyMade ? { scores: readyMade.scores, signature: readyMade.signature } : randomDisposition(story, random);
  return disposition ? { who, disposition } : { who };
}

/** Enough about a run to play it again: pass these to playThrough (and `cast`, with the seed, to castFor). */
export interface RunRef {
  readonly seed: number;
  readonly policy: BotPolicy;
  readonly build: Id | null;
  readonly before: readonly Id[];
  readonly cast: BotCast;
  readonly steps: number;
  readonly where: BotRun['where'];
  readonly lastAction: string | null;
  readonly error: string | null;
  /** The ending this run was guided towards, when it was the run of a route, or the name of its tour; left out of a wandering run. */
  readonly route?: Id;
}

/** How often a route is tried, with one seed after another, before its ending is called unreachable. */
export const ROUTE_TRIES = 60;

/** How many games a sweep plays on each tour it is given, unless told otherwise. */
export const TOUR_RUNS = 6;

export interface SweepReport {
  readonly runs: number;
  /** Runs that reached an ending. */
  readonly finished: number;
  /** Every ending of the story with the number of wandering runs that reached it (0 when none did). */
  readonly endings: Readonly<Record<Id, number>>;
  /**
   * For every ending the sweep was given a route to: the first guided run
   * that reached it and how many were tried, or null and the number tried
   * when none did. Empty for a sweep without routes.
   */
  readonly routes: Readonly<Record<Id, { readonly run: RunRef | null; readonly tries: number }>>;
  /** For every tour the sweep was given: how many guided games were played on it. Empty for a sweep without tours. */
  readonly tours: Readonly<Record<string, number>>;
  /** Endings that neither a wandering run nor a route reached. */
  readonly endingsNeverReached: readonly Id[];
  /** Runs that went round in circles, threw, or were still going at the step limit. */
  readonly stuck: readonly RunRef[];
  readonly errored: readonly RunRef[];
  readonly stepLimit: readonly RunRef[];
  /**
   * Runs in which a text reached the player with a brace still in it, however
   * they stopped (so a run may be here and in a list above). `error` is the
   * text and where it was shown.
   */
  readonly braces: readonly RunRef[];
  readonly nodesNeverEntered: readonly Id[];
  readonly optionsNeverPicked: readonly { readonly key: string; readonly node: Id; readonly label: string }[];
  readonly locationsNeverVisited: readonly Id[];
  /** Lines read per finished run: the mean, the least, the most and the standard deviation. All 0 when no run finished. */
  readonly lines: { readonly average: number; readonly min: number; readonly max: number; readonly spread: number };
}

function ref(run: BotRun, cast: BotCast, route?: Id): RunRef {
  return {
    seed: run.seed,
    policy: run.policy,
    build: run.build,
    before: run.before,
    cast,
    steps: run.steps,
    where: run.where,
    lastAction: run.lastAction,
    error: run.error,
    ...(route === undefined ? {} : { route }),
  };
}

/**
 * Plays many games and reports what they did and did not reach. Runs take
 * the seeds 1, 2, 3..., alternate between the explorer and the random policy
 * and use every build in turn. Every other round of the builds is played as a
 * later game: it is told that the endings reached so far in the sweep came
 * before, so that content only a returning player sees is reached too. The
 * rounds are also played by the three casts in turn: the first by the
 * story's own protagonist, the second by a "she" and the third by a "they"
 * (see BotCast), so that every text is printed for all three.
 *
 * With `routes` (a guide for an ending, by the ending's id), each route is
 * played first, with one seed after another until its ending is reached or
 * `routeTries` (ROUTE_TRIES when not given) have been spent: wandering proves that nothing is broken, and
 * a route proves that an ending which takes a year of deliberate play can
 * be had at all. What the routes' runs entered, picked and visited counts
 * as reached; an ending they reached counts as reached before, for the
 * later games of the sweep; and a route's run that errors, gets stuck or
 * shows a brace is reported like any other.
 *
 * With `tours` (a guide under a name of its own), each tour is played
 * `tourRuns` times (TOUR_RUNS when not given) after the routes. A tour is
 * after no ending: it is for the parts of a story that a wanderer seldom
 * sees, such as the fourth evening spent in one place. What its games
 * entered, picked and visited counts as reached, and a game of a tour that
 * errors, gets stuck or shows a brace is reported with the tour's name where
 * a route's has the ending's.
 */
export function sweep(
  story: Story,
  options: { runs: number; maxSteps?: number; routes?: Readonly<Record<Id, BotGuide>>; routeTries?: number; tours?: Readonly<Record<string, BotGuide>>; tourRuns?: number },
): SweepReport {
  const builds = Object.keys(story.builds);
  const policies: readonly BotPolicy[] = ['explorer', 'random'];
  const endingIds = Object.keys(story.endings);
  const endings: Record<Id, number> = {};
  for (const id of endingIds) endings[id] = 0;
  const nodes = new Set<Id>();
  const picked = new Set<string>();
  const visited = new Set<Id>();
  const stuck: RunRef[] = [];
  const errored: RunRef[] = [];
  const stepLimit: RunRef[] = [];
  const braces: RunRef[] = [];
  const lineCounts: number[] = [];

  const routes: Record<Id, { run: RunRef | null; tries: number }> = {};
  for (const ending of Object.keys(options.routes ?? {})) {
    const guide = options.routes?.[ending];
    if (guide === undefined || !endingIds.includes(ending)) continue;
    let reached: RunRef | null = null;
    let tries = 0;
    while (reached === null && tries < (options.routeTries ?? ROUTE_TRIES)) {
      const seed = ++tries;
      const cast = CASTS[seed % CASTS.length] ?? 'own';
      const run = playThrough(story, {
        seed,
        ...castFor(story, cast, seed),
        policy: policies[seed % policies.length] ?? 'random',
        guide,
        ...(builds[0] === undefined ? {} : { build: builds[0] }),
        ...(options.maxSteps === undefined ? {} : { maxSteps: options.maxSteps }),
      });
      for (const id of run.nodes) nodes.add(id);
      for (const key of run.options) picked.add(key);
      for (const id of run.locations) visited.add(id);
      if (run.stopped === 'stuck') stuck.push(ref(run, cast, ending));
      else if (run.stopped === 'error') errored.push(ref(run, cast, ending));
      if (run.braces !== null) braces.push({ ...ref(run, cast, ending), error: run.braces });
      if (run.stopped === 'ended' && run.ending === ending) reached = ref(run, cast, ending);
    }
    routes[ending] = { run: reached, tries };
  }
  const reachedSoFar = (id: Id): boolean => (endings[id] ?? 0) > 0 || (routes[id]?.run ?? null) !== null;

  const tours: Record<string, number> = {};
  for (const [name, guide] of Object.entries(options.tours ?? {})) {
    const games = Math.max(0, options.tourRuns ?? TOUR_RUNS);
    for (let seed = 1; seed <= games; seed++) {
      const cast = CASTS[seed % CASTS.length] ?? 'own';
      const run = playThrough(story, {
        seed,
        ...castFor(story, cast, seed),
        policy: policies[seed % policies.length] ?? 'random',
        guide,
        ...(builds[0] === undefined ? {} : { build: builds[0] }),
        ...(options.maxSteps === undefined ? {} : { maxSteps: options.maxSteps }),
      });
      for (const id of run.nodes) nodes.add(id);
      for (const key of run.options) picked.add(key);
      for (const id of run.locations) visited.add(id);
      if (run.stopped === 'stuck') stuck.push(ref(run, cast, name));
      else if (run.stopped === 'error') errored.push(ref(run, cast, name));
      else if (run.stopped === 'step-limit') stepLimit.push(ref(run, cast, name));
      if (run.braces !== null) braces.push({ ...ref(run, cast, name), error: run.braces });
    }
    tours[name] = games;
  }

  for (let i = 0; i < options.runs; i++) {
    const round = Math.floor(i / (policies.length * Math.max(1, builds.length)));
    const build = builds[Math.floor(i / policies.length) % Math.max(1, builds.length)];
    const cast = CASTS[round % CASTS.length] ?? 'own';
    const run = playThrough(story, {
      seed: i + 1,
      ...castFor(story, cast, i + 1),
      policy: policies[i % policies.length] ?? 'random',
      ...(build === undefined ? {} : { build }),
      ...(options.maxSteps === undefined ? {} : { maxSteps: options.maxSteps }),
      before: round % 2 === 1 ? endingIds.filter(reachedSoFar) : [],
    });
    for (const id of run.nodes) nodes.add(id);
    for (const key of run.options) picked.add(key);
    for (const id of run.locations) visited.add(id);
    if (run.stopped === 'ended' && run.ending !== null) {
      endings[run.ending] = (endings[run.ending] ?? 0) + 1;
      lineCounts.push(run.lines);
    } else if (run.stopped === 'stuck') stuck.push(ref(run, cast));
    else if (run.stopped === 'step-limit') stepLimit.push(ref(run, cast));
    else errored.push(ref(run, cast));
    if (run.braces !== null) braces.push({ ...ref(run, cast), error: run.braces });
  }

  const optionsNeverPicked: { key: string; node: Id; label: string }[] = [];
  for (const id of Object.keys(story.nodes)) {
    for (const op of story.nodes[id]?.ops ?? []) {
      if (op.op !== 'choice') continue;
      for (const option of op.options) if (!picked.has(option.key)) optionsNeverPicked.push({ key: option.key, node: id, label: option.label });
    }
  }
  const n = lineCounts.length;
  const average = n === 0 ? 0 : lineCounts.reduce((a, b) => a + b, 0) / n;
  const spread = n === 0 ? 0 : Math.sqrt(lineCounts.reduce((a, b) => a + (b - average) ** 2, 0) / n);

  return {
    runs: options.runs,
    finished: n,
    endings,
    routes,
    tours,
    endingsNeverReached: endingIds.filter((id) => !reachedSoFar(id)),
    stuck,
    errored,
    stepLimit,
    braces,
    nodesNeverEntered: Object.keys(story.nodes).filter((id) => !nodes.has(id)),
    optionsNeverPicked,
    locationsNeverVisited: Object.keys(story.locations).filter((id) => !visited.has(id)),
    lines: { average, min: n === 0 ? 0 : Math.min(...lineCounts), max: n === 0 ? 0 : Math.max(...lineCounts), spread },
  };
}
