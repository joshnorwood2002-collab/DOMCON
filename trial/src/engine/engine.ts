// Plays a compiled Story. The engine owns the GameState and is the only thing
// that changes it: it runs a node's ops until the player is needed, rolls the
// checks (K.'s die against the Court's), lets voices grow by habit, keeps the
// file and the Submission, and reports everything that happened as a list of
// events for the interface to show. It knows nothing about the screen, the
// clock on the wall or Math.random: the same story, the same new game and the
// same calls always produce the same events.
//
// Every call that changes the state is all-or-nothing. A call that makes no
// sense in the present mode, or that runs into a bug in the script, throws
// and leaves the state exactly as it found it.

import type {
  CheckDef,
  CheckResult,
  Disposition,
  Draft,
  Effect,
  Engine,
  GameEvent,
  GameState,
  Id,
  NewGame,
  Notice,
  Op,
  OptionView,
  Particulars,
  Position,
  Protagonist,
  Story,
  View,
} from '../contracts.ts';
import { pickIndex, rollDie, seedRng } from './rng.ts';
import {
  beginning,
  ceilingOf,
  checkOdds,
  choiceAt,
  effectiveRating,
  evalExpr,
  isSet,
  lookup,
  meterMax,
  numberIn,
  offeredOptions,
  ownProtagonist,
  pencilRoom,
  placeView,
  printLive,
  printText,
  ratingParts,
  stageOf,
  tidyProtagonist,
} from './rules.ts';
import type { Beginning, ChoiceOp, Offer } from './rules.ts';
import { RECORD_MAX, beginState, blankState, cloneState, draftOf, trimMeters } from './save.ts';

// A script that goes round in circles without ever needing the player would
// hang the page. No honest stretch of story comes near this many ops.
const MAX_OPS_PER_CALL = 100_000;
// Interrupts nest only as deep as there are meters; deeper than this is a loop.
const MAX_STACK = 32;

type LineOp = Extract<Op, { op: 'line' }>;

/**
 * The numbers a new game starts with: from the build alone (what it says for
 * every voice, and nothing for a voice it leaves out), or from the build and
 * the player's own disposition. Throws when there is no such build, or when
 * the disposition is not one the story's rules of creation allow.
 */
function startingCharacter(story: Story, choice: NewGame): Beginning {
  const build = typeof choice.build === 'string' ? lookup(story.builds, choice.build) : undefined;
  if (!build) throw new Error(`start: there is no build "${String(choice.build)}"`);
  const from = beginning(story, build.id, choice.disposition);
  if (from.problems.length > 0) throw new Error(`start: the character cannot be played as it was made. ${from.problems.join(' ')}`);
  return from;
}

export function createEngine(story: Story): Engine {
  let state: GameState = blankState(story);
  /** Events of the call in progress. */
  let out: GameEvent[] = [];
  /** Meters that reached zero during the op in progress and have a ZERO node waiting to interrupt. */
  let collapsed: Id[] = [];

  // ------------------------------------------------------------ small helpers

  function mode(): View['mode'] {
    if (state.ending !== null) return 'ended';
    if (state.at !== null) return 'choice';
    if (state.location !== null) return 'explore';
    return 'unstarted';
  }

  /** The present mode in words, for error messages. */
  function situation(): string {
    switch (mode()) {
      case 'ended':
        return `the game has ended (${state.ending})`;
      case 'choice':
        return `a choice is waiting in ${state.at?.node}`;
      case 'explore':
        return `K. is looking around ${state.location}`;
      case 'unstarted':
        return 'no game has been started';
    }
  }

  function emit(event: GameEvent): void {
    out.push(event);
    // Sounds are for the moment they happen; replaying them from a loaded record would be noise.
    if (event.t === 'sound') return;
    state.record.push(event);
    if (state.record.length > RECORD_MAX) state.record.splice(0, state.record.length - RECORD_MAX);
  }

  function notice(n: Notice): void {
    emit({ t: 'notice', notice: n });
  }

  /** Runs a change to the state so that it either happens whole or not at all. */
  function transact(change: () => void): GameEvent[] {
    const backup = cloneState(state);
    out = [];
    collapsed = [];
    try {
      change();
      return out;
    } catch (error) {
      // Put the old contents back into the same object: the interface may be holding it.
      Object.assign(state, backup);
      throw error;
    } finally {
      out = [];
      collapsed = [];
    }
  }

  // ------------------------------------------------------------ bookkeeping

  /**
   * Keeps two promises after anything that may have changed a rating or a
   * meter: no meter holds more than its maximum (a paragraph taken up, rubbed
   * out or fair-copied can lower one), and a meter stops counting as
   * collapsing once it is above zero again.
   */
  function settleMeters(): void {
    for (const cut of trimMeters(story, state)) notice({ kind: 'meter', id: cut.id, delta: cut.delta });
    for (const id of Object.keys(state.collapsing)) {
      if (numberIn(state.meters, id) > 0) delete state.collapsing[id];
    }
  }

  /** Gives the player points to place on voices, and says so once however many they are. */
  function gainPoints(n: number): void {
    const points = Math.trunc(n);
    if (!(points > 0)) return;
    state.points += points;
    notice({ kind: 'point' });
  }

  /**
   * Adds n (which may be negative) to a counter. What a counter gains, the
   * counter it feeds gains too, and so on along the chain: that is how a habit
   * is entered in an account of conduct. A loss is not passed on.
   */
  function changeCounter(id: Id, n: number): void {
    const fed = new Set<Id>();
    // The set stops a script whose counters feed each other in a ring from going round for ever.
    for (let at: Id | undefined = id; at !== undefined && !fed.has(at); at = n > 0 ? lookup(story.counters, at)?.feeds : undefined) {
      fed.add(at);
      const before = numberIn(state.counters, at);
      const after = Math.max(0, before + Math.trunc(n));
      if (after === before) continue;
      // Nothing is kept for a counter at zero, so that a state reads back from a save exactly as it was.
      if (after === 0) delete state.counters[at];
      else state.counters[at] = after;
      // A hidden counter is the script's own bookkeeping: it changes without the player being told.
      if (lookup(story.counters, at)?.kind !== 'hidden') notice({ kind: 'counter', id: at, delta: after - before });
    }
  }

  /** Appends a leaf to the file and shows it: the Court's own hand, on the sheet at once. */
  function fileNote(text: string, gate?: LineOp['gate']): void {
    emit(gate ? { t: 'line', who: { kind: 'file' }, text, gate } : { t: 'line', who: { kind: 'file' }, text });
    state.tally.lines += 1;
    state.file.push({ text, chapter: state.chapter });
  }

  /**
   * An evening at the desk: every paragraph in pencil is written out in ink,
   * in the story's order so that the order never depends on history. Endless
   * ones stay in pencil. What is inked is filed, if it has an entry.
   */
  function fairCopy(): void {
    for (const id of Object.keys(story.ideas)) {
      const def = story.ideas[id];
      const mine = lookup(state.ideas, id);
      if (!def || !mine || mine.status !== 'mulling' || def.endless) continue;
      mine.status = 'held';
      notice({ kind: 'idea', id, what: 'matured' });
      // An entry is always the same text, so it prints no number; it does name whoever is accused.
      if (def.entry !== undefined) fileNote(printText(story, state.who, def.entry));
    }
  }

  function applyEffect(fx: Effect): void {
    switch (fx.fx) {
      case 'set':
        state.flags[fx.flag] = true;
        return;
      case 'unset':
        delete state.flags[fx.flag];
        return;
      case 'add':
        changeCounter(fx.counter, fx.n);
        return;
      case 'hurt': {
        const def = lookup(story.meters, fx.meter);
        if (!def || !(fx.n > 0)) return;
        const before = numberIn(state.meters, fx.meter);
        const after = Math.max(0, before - fx.n);
        state.meters[fx.meter] = after;
        if (after !== before) notice({ kind: 'meter', id: fx.meter, delta: after - before });
        if (after === 0 && def.zero !== undefined && !isSet(state.collapsing, fx.meter) && !collapsed.includes(fx.meter)) {
          collapsed.push(fx.meter);
        }
        return;
      }
      case 'heal': {
        if (!lookup(story.meters, fx.meter) || !(fx.n > 0)) return;
        const before = numberIn(state.meters, fx.meter);
        const after = Math.max(before, Math.min(meterMax(story, state, fx.meter), before + fx.n));
        if (after === before) return;
        state.meters[fx.meter] = after;
        notice({ kind: 'meter', id: fx.meter, delta: after - before });
        return;
      }
      case 'point':
        gainPoints(fx.n);
        return;
      case 'give':
        state.items[fx.item] = numberIn(state.items, fx.item) + 1;
        notice({ kind: 'item', id: fx.item, gained: true });
        return;
      case 'take':
        loseItem(fx.item);
        return;
      case 'offer':
        // An idea that was ever offered, pencilled or inked is not offered again.
        if (lookup(state.ideas, fx.idea) || !lookup(story.ideas, fx.idea)) return;
        state.ideas[fx.idea] = { status: 'offered' };
        notice({ kind: 'idea', id: fx.idea, what: 'offered' });
        return;
      case 'task':
        if (lookup(state.tasks, fx.task) !== undefined) return;
        state.tasks[fx.task] = 'open';
        notice({ kind: 'task', id: fx.task, what: 'opened' });
        return;
      case 'done': {
        const before = lookup(state.tasks, fx.task);
        if (before === 'done') return;
        state.tasks[fx.task] = 'done';
        // A task the player never saw opened is closed quietly: there is nothing to cross off.
        if (before === 'open') notice({ kind: 'task', id: fx.task, what: 'done' });
        return;
      }
      case 'raise': {
        // The story may take a voice past Rules.maxRating: that ceiling is for points and habit.
        const before = numberIn(state.ratings, fx.voice);
        const after = Math.max(0, before + Math.trunc(fx.n));
        if (after === before) return;
        state.ratings[fx.voice] = after;
        notice({ kind: 'voice', id: fx.voice, delta: after - before, habit: false });
        return;
      }
      case 'move':
        if (!lookup(story.locations, fx.location)) throw new Error(`the script moves K. to "${fx.location}", which is not a location`);
        state.location = fx.location;
        emit({ t: 'place', id: fx.location });
        return;
      case 'chapter': {
        if (!lookup(story.chapters, fx.chapter)) throw new Error(`the script begins chapter "${fx.chapter}", which is not a chapter`);
        // The first chapter of a game brings nothing; each one after it brings points to place.
        const first = state.chapter === null;
        state.chapter = fx.chapter;
        emit({ t: 'chapter', id: fx.chapter });
        if (!first) gainPoints(story.rules.pointsPerChapter);
        return;
      }
      case 'faircopy':
        fairCopy();
        return;
      case 'sound':
        emit({ t: 'sound', cue: fx.cue });
        return;
    }
  }

  function loseItem(id: Id): void {
    const n = numberIn(state.items, id);
    if (n <= 0) return;
    if (n === 1) delete state.items[id];
    else state.items[id] = n - 1;
    notice({ kind: 'item', id, gained: false });
  }

  function readLine(op: LineOp): void {
    if (op.gate) {
      const rating = effectiveRating(story, state, op.gate.voice);
      if (op.gate.below ? rating >= op.gate.threshold : rating < op.gate.threshold) return;
    }
    // A number the line prints is the number at the moment the line is read.
    const text = printLive(story, state, op.text);
    // Every line the file speaks is also a leaf of it.
    if (op.who.kind === 'file') {
      fileNote(text, op.gate);
      return;
    }
    emit(op.gate ? { t: 'line', who: op.who, text, gate: op.gate } : { t: 'line', who: op.who, text });
    state.tally.lines += 1;
  }

  /**
   * Habit: K. becomes what he does. Every check attempted with a voice, pass
   * or fail, counts towards its next point of rating; a full set is spent at
   * once, whether or not the voice can still grow.
   */
  function practise(voice: Id): void {
    const per = Math.trunc(story.rules.attemptsPerPoint);
    const attempts = numberIn(state.attempts, voice) + 1;
    if (!(per > 0) || attempts < per) {
      state.attempts[voice] = attempts;
      return;
    }
    // Nothing is kept for a voice at zero, so that a state reads back from a save exactly as it was.
    delete state.attempts[voice];
    const base = numberIn(state.ratings, voice);
    // A locked voice has a ceiling of nothing: it changes only through the story.
    if (base >= ceilingOf(story, state, voice)) return;
    state.ratings[voice] = base + 1;
    notice({ kind: 'voice', id: voice, delta: 1, habit: true });
  }

  /**
   * The two dice showed the same number: the Court's world intrudes for a
   * sentence. One of the coincidences that has not happened yet in this game
   * and may happen now is drawn; when there is none, nothing happens (and no
   * number is drawn, so the dice that follow are the same either way).
   */
  function coincide(): void {
    const open = story.coincidences.filter((c) => !isSet(state.coincidences, c.key) && (!c.cond || evalExpr(story, state, c.cond)));
    if (open.length === 0) return;
    const drawn = pickIndex(state.rng, open.length);
    state.rng = drawn.state;
    const coincidence = open[drawn.index];
    if (!coincidence) return;
    state.coincidences[coincidence.key] = true;
    emit({ t: 'coincidence', text: printText(story, state.who, coincidence.text) });
  }

  /**
   * Rolls a check and returns the op index to carry on at. A check the player
   * chose keeps the title it was offered under (`offered`): picking it may
   * itself have moved a number the title prints (a door now tried, a habit
   * counted), and what the player read is what goes on the record.
   */
  function rollCheck(check: CheckDef, how: { forced: boolean; final: boolean; pass: number; fail: number }, offered?: string): number {
    // K.'s die first, then the Court's: the order is part of what a seed means.
    const k = rollDie(state.rng);
    const court = rollDie(k.state);
    state.rng = court.state;
    const odds = checkOdds(story, state, check);
    const total = odds.bonus + k.die;
    const against = check.difficulty + court.die;
    // Nothing is automatic: no roll passes or fails whatever the numbers say.
    const success = total >= against;
    const matched = k.die === court.die;
    const result: CheckResult = {
      key: check.key,
      voice: check.voice,
      title: offered ?? printLive(story, state, check.title),
      difficulty: check.difficulty,
      dice: [k.die, court.die],
      rating: odds.rating,
      mods: odds.mods.filter((mod) => mod.active).map((mod) => ({ reason: mod.reason, n: mod.n })),
      total,
      against,
      success,
      matched,
      final: how.final,
      forced: how.forced,
    };
    emit({ t: 'check', result });
    if (success) state.tally.checksPassed += 1;
    else state.tally.checksFailed += 1;
    practise(check.voice);
    if (matched) coincide();
    if (!how.forced) {
      // What is remembered is the total K. brought to the roll, before habit added anything:
      // a voice that grew from this very attempt has gone up since, and the check is open again.
      state.checks[check.key] = { status: success ? 'passed' : how.final ? 'failed' : 'locked', bonus: odds.bonus };
    }
    return success ? how.pass : how.fail;
  }

  // ------------------------------------------------------------ running

  /** Goes into a node from its first op, which is what counts as having seen it. */
  function enter(node: Id): Position {
    if (!lookup(story.nodes, node)) throw new Error(`the script goes to "${node}", which is not a node`);
    state.seen[node] = true;
    return { node, pc: 0 };
  }

  /**
   * The conversation is over. If the place K. is in has an ENTER line that has
   * not fired and may fire now, that conversation starts; otherwise the player
   * is left to look around (null).
   */
  function leave(from: Id | null): Position | null {
    state.at = null;
    state.stack = [];
    if (state.location === null) {
      throw new Error(`node "${from}" ends the conversation before any "> move" has said where K. is`);
    }
    const place = lookup(story.locations, state.location);
    if (!place) throw new Error(`K. is in "${state.location}", which is not a location`);
    for (const line of place.enter) {
      if (isSet(state.fired, line.key)) continue;
      if (line.cond && !evalExpr(story, state, line.cond)) continue;
      state.fired[line.key] = true;
      return enter(line.node);
    }
    return null;
  }

  /**
   * One or more meters have just reached zero. Their ZERO nodes cut in ahead of
   * `resume`, which is kept on the stack for RETURN to find.
   */
  function interrupt(resume: Position | null): Position {
    const meters = collapsed;
    collapsed = [];
    const nodes: Id[] = [];
    for (const meter of meters) {
      const zero = lookup(story.meters, meter)?.zero;
      if (zero === undefined) continue;
      state.collapsing[meter] = true;
      state.tally.collapses += 1;
      nodes.push(zero);
    }
    if (resume) state.stack.push(resume);
    // Two meters emptied by one stroke (only an item's use can do it) are dealt with in order.
    for (let i = nodes.length - 1; i >= 1; i--) state.stack.push(enter(nodes[i] as Id));
    if (state.stack.length > MAX_STACK) throw new Error('interruptions have piled up without ever returning: a ZERO node is going round in circles');
    return enter(nodes[0] as Id);
  }

  /**
   * Works out what a choice offers and notes every door among them as seen.
   * Seeing a door can itself change a number the options depend on
   * (doors_untried), so this repeats until nothing new turns up. (When the
   * story then does not wait at the choice, everything on offer was a locked
   * check, which the player has picked before: its door was seen then.)
   */
  function offer(choice: ChoiceOp): Offer[] {
    for (;;) {
      const offers = offeredOptions(story, state, choice);
      let fresh = false;
      for (const o of offers) {
        if (o.def.door && !isSet(state.doorsSeen, o.def.key)) {
          state.doorsSeen[o.def.key] = true;
          fresh = true;
        }
      }
      if (!fresh) return offers;
      settleMeters();
    }
  }

  /** Runs the story from a position (or from the end of a conversation, null) until the player is needed. */
  function run(from: Position | null, endedBy: Id | null = null): void {
    let at = from ?? leave(endedBy);
    let budget = MAX_OPS_PER_CALL;
    while (at !== null) {
      const { node, pc } = at;
      if (--budget < 0) throw new Error(`the script runs on without ever needing the player (last in node "${node}")`);
      const op = lookup(story.nodes, node)?.ops[pc];
      if (!op) throw new Error(`node "${node}" runs off its end without going anywhere (op ${pc})`);
      switch (op.op) {
        case 'line':
          readLine(op);
          settleMeters();
          at = { node, pc: pc + 1 };
          break;
        case 'fx':
          applyEffect(op.fx);
          settleMeters();
          at = collapsed.length > 0 ? interrupt({ node, pc: pc + 1 }) : { node, pc: pc + 1 };
          break;
        case 'jf':
          at = { node, pc: evalExpr(story, state, op.cond) ? pc + 1 : op.to };
          break;
        case 'jmp':
          at = { node, pc: op.to };
          break;
        case 'choice':
          if (offer(op).some((o) => !o.locked)) {
            state.at = at;
            return;
          }
          at = { node, pc: op.next };
          break;
        case 'roll':
          at = { node, pc: rollCheck(op.check, { forced: true, final: false, pass: op.pass, fail: op.fail }) };
          // Habit may have raised a voice, and with it what a meter can hold.
          settleMeters();
          break;
        case 'goto':
          at = enter(op.node);
          break;
        case 'exit':
          at = leave(node);
          break;
        case 'return':
          at = state.stack.pop() ?? leave(node);
          break;
        case 'end':
          if (!lookup(story.endings, op.ending)) throw new Error(`node "${node}" ends the game with "${op.ending}", which is not an ending`);
          state.ending = op.ending;
          state.at = null;
          state.stack = [];
          emit({ t: 'ending', id: op.ending });
          return;
      }
    }
    state.at = null;
  }

  // ------------------------------------------------------------ the sheet

  /**
   * The quiet changes made from the sheet (points, the Submission). They
   * return no events, so they must not set the story running: one that would
   * leave the choice in progress with nothing to pick is refused instead.
   */
  function adjust(change: () => boolean): boolean {
    if (mode() === 'unstarted' || mode() === 'ended') return false;
    const backup = cloneState(state);
    out = [];
    collapsed = [];
    let done = false;
    try {
      done = change();
      if (done) {
        settleMeters();
        const choice = choiceAt(story, state);
        // New options may have come on offer; doors among them count as seen from now.
        if (choice && !offer(choice).some((o) => !o.locked)) done = false;
      }
    } catch {
      done = false;
    }
    if (!done) Object.assign(state, backup);
    out = [];
    return done;
  }

  // ------------------------------------------------------------ the interface

  function optionView(o: Offer): OptionView {
    const base = {
      key: o.def.key,
      label: printLive(story, state, o.def.label),
      action: o.def.action,
      chosenBefore: isSet(state.chosen, o.def.key),
      door: o.def.door,
    };
    const tagged = o.def.tag === undefined ? base : { ...base, tag: o.def.tag };
    if (!o.def.check || !o.odds) return tagged;
    return {
      ...tagged,
      check: {
        voice: o.def.check.voice,
        difficulty: o.def.check.difficulty,
        chance: o.odds.chance,
        rating: o.odds.rating,
        mods: o.odds.mods,
        final: o.def.final === true,
        locked: o.locked,
      },
    };
  }

  return {
    story,
    get state(): GameState {
      return state;
    },

    start(choice: NewGame): GameEvent[] {
      // Everything that can be wrong with the request is found before the old game is given up.
      const character = startingCharacter(story, choice);
      const previous = state;
      const fresh = blankState(story);
      // Whoever is accused is taken as given, tidied: nothing about them can stop a game.
      fresh.who = choice.who === undefined ? ownProtagonist(story) : tidyProtagonist(story, choice.who);
      fresh.rng = seedRng(choice.seed);
      for (const id of choice.before) if (typeof id === 'string' && !fresh.before.includes(id)) fresh.before.push(id);
      beginState(story, fresh, character);
      state = fresh;
      out = [];
      collapsed = [];
      try {
        run(enter(story.start));
        return out;
      } catch (error) {
        state = previous;
        throw error;
      } finally {
        out = [];
        collapsed = [];
      }
    },

    load(loaded: GameState): void {
      // The one thing play relies on that plain data cannot promise: a waiting game waits at a choice.
      if (loaded.ending === null && loaded.at !== null && !choiceAt(story, loaded)) {
        throw new Error(`load: the state waits at ${loaded.at.node}:${loaded.at.pc}, where this story has no choice (read saves with loadState)`);
      }
      state = loaded;
    },

    view(): View {
      if (state.ending !== null) return { mode: 'ended', ending: state.ending };
      const choice = choiceAt(story, state);
      if (choice) {
        return { mode: 'choice', options: offeredOptions(story, state, choice).map(optionView), place: placeView(story, state) };
      }
      const place = placeView(story, state);
      return place ? { mode: 'explore', place } : { mode: 'unstarted' };
    },

    choose(key: string): GameEvent[] {
      const choice = choiceAt(story, state);
      if (state.ending !== null || !choice || !state.at) {
        throw new Error(`choose("${key}"): there is no choice to pick from; ${situation()}`);
      }
      const here = state.at;
      const picked = offeredOptions(story, state, choice).find((o) => o.def.key === key);
      if (!picked) throw new Error(`choose("${key}"): that option is not on offer; ${situation()}`);
      if (picked.locked) throw new Error(`choose("${key}"): that check has failed and has not reopened; ${situation()}`);
      const def = picked.def;
      return transact(() => {
        // The label as it was offered: its numbers are read before the pick changes anything.
        const label = printLive(story, state, def.label);
        emit({ t: 'echo', text: label, action: def.action });
        state.chosen[def.key] = true;
        if (def.door) {
          state.doorsSeen[def.key] = true;
          state.doorsTried[def.key] = true;
        }
        if (def.tag !== undefined) changeCounter(def.tag, 1);
        let to = def.to;
        if (def.check) {
          if (def.pass === undefined || def.fail === undefined) throw new Error(`option "${def.key}" is a check with nowhere to go on passing or failing`);
          to = rollCheck(def.check, { forced: false, final: def.final === true, pass: def.pass, fail: def.fail }, label);
        }
        if (to === undefined) throw new Error(`option "${def.key}" leads nowhere`);
        settleMeters();
        run({ node: here.node, pc: to });
      });
    },

    interact(key: string): GameEvent[] {
      const current = mode();
      if (current !== 'explore') throw new Error(`interact("${key}"): K. is not free to look around; ${situation()}`);
      const shown = placeView(story, state)?.spots.some((s) => s.key === key) === true;
      const spot = shown ? lookup(story.locations, state.location ?? '')?.spots.find((s) => s.key === key) : undefined;
      if (!spot) throw new Error(`interact("${key}"): there is no such spot to use here; ${situation()}`);
      return transact(() => {
        // Every use is remembered, not only a ONCE spot's: the interface shows which spots are old news.
        state.fired[spot.key] = true;
        run(enter(spot.node));
      });
    },

    travel(key: string): GameEvent[] {
      const current = mode();
      if (current !== 'explore') throw new Error(`travel("${key}"): K. is not free to go anywhere; ${situation()}`);
      const way = placeView(story, state)?.ways.find((w) => w.key === key);
      if (!way) throw new Error(`travel("${key}"): there is no such way out of here; ${situation()}`);
      return transact(() => {
        if (!lookup(story.locations, way.to)) throw new Error(`way "${key}" leads to "${way.to}", which is not a location`);
        state.location = way.to;
        emit({ t: 'place', id: way.to });
        // Arriving is like being left to look around: the place may have something to say.
        run(null);
      });
    },

    rating(voice: Id): number {
      return effectiveRating(story, state, voice);
    },
    ratingParts(voice: Id) {
      return ratingParts(story, state, voice);
    },
    meterMax(meter: Id): number {
      return meterMax(story, state, meter);
    },

    spendPoint(voice: Id): boolean {
      return adjust(() => {
        if (state.points < 1) return false;
        const base = numberIn(state.ratings, voice);
        // The ceiling of a locked voice, or of one the story does not have, is nothing.
        if (base >= ceilingOf(story, state, voice)) return false;
        state.points -= 1;
        state.ratings[voice] = base + 1;
        return true;
      });
    },

    ceiling(voice: Id): number {
      return ceilingOf(story, state, voice);
    },

    tell(text: string, who?: Particulars): string {
      // Somebody still being made on the form is tidied like anybody else, so that what is shown there is what a game would print.
      const whom = who === undefined ? state.who : tidyProtagonist(story, who);
      return printText(story, whom, typeof text === 'string' ? text : '');
    },

    tidy(who: unknown): Protagonist {
      return tidyProtagonist(story, who);
    },

    draft(build: Id, disposition?: Disposition): Draft {
      return draftOf(story, build, disposition);
    },

    stage(): number {
      return stageOf(story, state);
    },

    pencilSlots() {
      return pencilRoom(story, state);
    },

    takeUpIdea(idea: Id): boolean {
      return adjust(() => {
        const mine = lookup(state.ideas, idea);
        const room = pencilRoom(story, state);
        if (!lookup(story.ideas, idea) || !mine || mine.status !== 'offered' || room.used >= room.total) return false;
        mine.status = 'mulling';
        return true;
      });
    },

    dropIdea(idea: Id): boolean {
      return adjust(() => {
        const mine = lookup(state.ideas, idea);
        // Pencil can be rubbed out, and the paragraph taken up again later. Ink cannot.
        if (!mine || mine.status !== 'mulling') return false;
        mine.status = 'offered';
        return true;
      });
    },

    useItem(item: Id): GameEvent[] {
      const current = mode();
      if (current !== 'choice' && current !== 'explore') throw new Error(`useItem("${item}"): nothing can be used now; ${situation()}`);
      const def = lookup(story.items, item);
      if (!def) throw new Error(`useItem("${item}"): there is no such item; ${situation()}`);
      if (numberIn(state.items, item) <= 0) throw new Error(`useItem("${item}"): K. is not carrying one; ${situation()}`);
      const use = def.use;
      if (!use) throw new Error(`useItem("${item}"): it has no use; ${situation()}`);
      return transact(() => {
        const here = state.at;
        for (const fx of use) applyEffect(fx);
        loseItem(item);
        settleMeters();
        // A meter emptied by the use interrupts whatever was going on; otherwise the
        // choice in progress is looked at again, since what it offers may have changed.
        if (collapsed.length > 0) run(interrupt(here));
        else if (here) run(here);
      });
    },
  };
}
