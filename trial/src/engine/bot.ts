// A player that is not a person. It plays a story through the same Engine
// interface the screen uses, picking by a policy, so that the tests and the
// command line can ask the questions a writer cannot answer by reading: can
// every ending be reached, is any node or option dead, and is there anywhere
// a player can end up with nothing left to do that changes anything.
//
// Every run is decided by its seed, policy, build and the endings it is told
// came before, so any run a sweep reports can be played again exactly.

import type { Engine, GameEvent, GameState, Id, Story, View } from '../contracts.ts';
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
      for (const pattern of guide.prefer ?? []) {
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
    return {
      seed,
      policy,
      build,
      before,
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
  const opening = act(`start as ${build}`, () => engine.start({ seed, before, build }));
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

/** Enough about a run to play it again: pass these to playThrough. */
export interface RunRef {
  readonly seed: number;
  readonly policy: BotPolicy;
  readonly build: Id | null;
  readonly before: readonly Id[];
  readonly steps: number;
  readonly where: BotRun['where'];
  readonly lastAction: string | null;
  readonly error: string | null;
}

export interface SweepReport {
  readonly runs: number;
  /** Runs that reached an ending. */
  readonly finished: number;
  /** Every ending of the story with the number of runs that reached it (0 when none did). */
  readonly endings: Readonly<Record<Id, number>>;
  readonly endingsNeverReached: readonly Id[];
  /** Runs that went round in circles, threw, or were still going at the step limit. */
  readonly stuck: readonly RunRef[];
  readonly errored: readonly RunRef[];
  readonly stepLimit: readonly RunRef[];
  readonly nodesNeverEntered: readonly Id[];
  readonly optionsNeverPicked: readonly { readonly key: string; readonly node: Id; readonly label: string }[];
  readonly locationsNeverVisited: readonly Id[];
  /** Lines read per finished run: the mean, the least, the most and the standard deviation. All 0 when no run finished. */
  readonly lines: { readonly average: number; readonly min: number; readonly max: number; readonly spread: number };
}

function ref(run: BotRun): RunRef {
  return {
    seed: run.seed,
    policy: run.policy,
    build: run.build,
    before: run.before,
    steps: run.steps,
    where: run.where,
    lastAction: run.lastAction,
    error: run.error,
  };
}

/**
 * Plays many games and reports what they did and did not reach. Runs take
 * the seeds 1, 2, 3..., alternate between the explorer and the random policy
 * and use every build in turn. Every other round of the builds is played as a
 * later game: it is told that the endings reached so far in the sweep came
 * before, so that content only a returning player sees is reached too.
 */
export function sweep(story: Story, options: { runs: number; maxSteps?: number }): SweepReport {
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
  const lineCounts: number[] = [];

  for (let i = 0; i < options.runs; i++) {
    const round = Math.floor(i / (policies.length * Math.max(1, builds.length)));
    const build = builds[Math.floor(i / policies.length) % Math.max(1, builds.length)];
    const run = playThrough(story, {
      seed: i + 1,
      policy: policies[i % policies.length] ?? 'random',
      ...(build === undefined ? {} : { build }),
      ...(options.maxSteps === undefined ? {} : { maxSteps: options.maxSteps }),
      before: round % 2 === 1 ? endingIds.filter((id) => (endings[id] ?? 0) > 0) : [],
    });
    for (const id of run.nodes) nodes.add(id);
    for (const key of run.options) picked.add(key);
    for (const id of run.locations) visited.add(id);
    if (run.stopped === 'ended' && run.ending !== null) {
      endings[run.ending] = (endings[run.ending] ?? 0) + 1;
      lineCounts.push(run.lines);
    } else if (run.stopped === 'stuck') stuck.push(ref(run));
    else if (run.stopped === 'step-limit') stepLimit.push(ref(run));
    else errored.push(ref(run));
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
    endingsNeverReached: endingIds.filter((id) => endings[id] === 0),
    stuck,
    errored,
    stepLimit,
    nodesNeverEntered: Object.keys(story.nodes).filter((id) => !nodes.has(id)),
    optionsNeverPicked,
    locationsNeverVisited: Object.keys(story.locations).filter((id) => !visited.has(id)),
    lines: { average, min: n === 0 ? 0 : Math.min(...lineCounts), max: n === 0 ? 0 : Math.max(...lineCounts), spread },
  };
}
