// Plays a compiled Story. The engine owns the GameState and is the only thing
// that changes it: it runs a node's ops until the player is needed, rolls the
// checks, matures ideas as game time passes, and reports everything that
// happened as a list of events for the interface to show. It knows nothing
// about the screen, the clock on the wall or Math.random: the same story, the
// same new game and the same calls always produce the same events.
//
// Every call that changes the state is all-or-nothing. A call that makes no
// sense in the present mode, or that runs into a bug in the script, throws
// and leaves the state exactly as it found it.

import type {
  CheckDef,
  CheckResult,
  Effect,
  Engine,
  GameEvent,
  GameState,
  Id,
  NewGame,
  Notice,
  Op,
  OptionView,
  Position,
  Story,
  View,
} from '../contracts.ts';
import { rollDie, seedRng } from './rng.ts';
import {
  checkOdds,
  choiceAt,
  effectiveRating,
  evalExpr,
  ideaRoom,
  isSet,
  lookup,
  meterMax,
  numberIn,
  offeredOptions,
  placeView,
  ratingParts,
} from './rules.ts';
import type { ChoiceOp, Offer } from './rules.ts';
import { RECORD_MAX, blankState, cloneState } from './save.ts';

// A script that goes round in circles without ever needing the player would
// hang the page. No honest stretch of story comes near this many ops.
const MAX_OPS_PER_CALL = 100_000;
// Interrupts nest only as deep as there are meters; deeper than this is a loop.
const MAX_STACK = 32;
const DAY = 24 * 60 * 60;

type LineOp = Extract<Op, { op: 'line' }>;

/** Checks a hand-made character against the rules and returns the base rating of every voice. Throws when it breaks them. */
function startingRatings(story: Story, choice: NewGame): Record<Id, number> {
  const ratings: Record<Id, number> = {};
  const voices = Object.keys(story.voices);
  if ('build' in choice) {
    const build = lookup(story.builds, choice.build);
    if (!build) throw new Error(`start: there is no build "${choice.build}"`);
    for (const id of voices) ratings[id] = Math.max(0, Math.trunc(numberIn(build.ratings, id)));
    return ratings;
  }
  const { customPoints, customMin, customMax } = story.rules;
  const open = new Set<Id>();
  for (const id of voices) {
    const voice = story.voices[id];
    if (voice && !voice.locked) open.add(voice.group);
  }
  for (const group of Object.keys(choice.groups)) {
    if (!lookup(story.groups, group)) throw new Error(`start: there is no group "${group}"`);
    if (!open.has(group)) throw new Error(`start: group "${group}" has no voice that can be chosen, so it cannot be given points`);
  }
  let total = 0;
  for (const group of open) {
    const n = lookup(choice.groups, group);
    if (typeof n !== 'number' || !Number.isInteger(n)) throw new Error(`start: group "${group}" has not been given a whole number`);
    if (n < customMin || n > customMax) throw new Error(`start: group "${group}" is given ${n}; it must be from ${customMin} to ${customMax}`);
    total += n;
  }
  if (total !== customPoints) throw new Error(`start: the groups are given ${total} points in all; it must be exactly ${customPoints}`);
  const signature = lookup(story.voices, choice.signature);
  if (!signature) throw new Error(`start: there is no voice "${choice.signature}" to be the signature`);
  if (signature.locked) throw new Error(`start: "${choice.signature}" is a locked voice and cannot be the signature`);
  for (const id of voices) {
    const voice = story.voices[id];
    if (!voice) continue;
    ratings[id] = voice.locked ? 0 : numberIn(choice.groups, voice.group) + (id === choice.signature ? 1 : 0);
  }
  return ratings;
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
   * meter: no meter holds more than its maximum (an idea let go or matured
   * can lower one), and a meter stops counting as collapsing once it is above
   * zero again.
   */
  function settleMeters(): void {
    for (const id of Object.keys(story.meters)) {
      const now = numberIn(state.meters, id);
      const max = meterMax(story, state, id);
      if (now > max) {
        state.meters[id] = max;
        notice({ kind: 'meter', id, delta: max - now });
      }
    }
    for (const id of Object.keys(state.collapsing)) {
      if (numberIn(state.meters, id) > 0) delete state.collapsing[id];
    }
  }

  function gainXp(n: number): void {
    if (!(n > 0)) return;
    const before = state.xp;
    state.xp = before + n;
    notice({ kind: 'xp', n });
    const per = story.rules.xpPerPoint;
    if (!(per > 0)) return;
    for (let i = Math.floor(before / per); i < Math.floor(state.xp / per); i++) {
      state.points += 1;
      notice({ kind: 'point' });
    }
  }

  function changeCounter(id: Id, n: number): void {
    const before = numberIn(state.counters, id);
    const after = Math.max(0, before + n);
    if (after === before) return;
    state.counters[id] = after;
    // A hidden counter is the script's own bookkeeping: it changes without the player being told.
    if (lookup(story.counters, id)?.kind !== 'hidden') notice({ kind: 'counter', id, delta: after - before });
  }

  function mature(id: Id): void {
    const idea = lookup(state.ideas, id);
    if (!idea) return;
    idea.status = 'held';
    idea.left = 0;
    notice({ kind: 'idea', id, what: 'matured' });
    gainXp(story.rules.xpPerIdea);
  }

  /** The ideas being turned over that can mature, in the story's order so that the order never depends on history. */
  function ripening(): Id[] {
    return Object.keys(story.ideas).filter((id) => lookup(state.ideas, id)?.status === 'mulling' && story.ideas[id]?.endless === false);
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
      case 'xp':
        gainXp(fx.n);
        return;
      case 'give':
        state.items[fx.item] = numberIn(state.items, fx.item) + 1;
        notice({ kind: 'item', id: fx.item, gained: true });
        return;
      case 'take':
        loseItem(fx.item);
        return;
      case 'offer':
        // An idea that was ever offered, taken up or held is not offered again.
        if (lookup(state.ideas, fx.idea) || !lookup(story.ideas, fx.idea)) return;
        state.ideas[fx.idea] = { status: 'offered', left: 0 };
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
        const before = numberIn(state.ratings, fx.voice);
        const after = Math.max(0, before + fx.n);
        if (after === before) return;
        state.ratings[fx.voice] = after;
        notice({ kind: 'voice', id: fx.voice, delta: after - before });
        return;
      }
      case 'move':
        if (!lookup(story.locations, fx.location)) throw new Error(`the script moves K. to "${fx.location}", which is not a location`);
        state.location = fx.location;
        emit({ t: 'place', id: fx.location });
        return;
      case 'chapter': {
        if (!lookup(story.chapters, fx.chapter)) throw new Error(`the script begins chapter "${fx.chapter}", which is not a chapter`);
        state.chapter = fx.chapter;
        emit({ t: 'chapter', id: fx.chapter });
        for (const id of ripening()) mature(id);
        gainXp(story.rules.xpPerChapter);
        return;
      }
      case 'clock':
        state.clock = (((Math.trunc(fx.minutes) * 60) % DAY) + DAY) % DAY;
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
    emit(op.gate ? { t: 'line', who: op.who, text: op.text, gate: op.gate } : { t: 'line', who: op.who, text: op.text });
    state.tally.lines += 1;
    if (op.who.kind === 'file') state.file.push({ text: op.text, chapter: state.chapter });
    // Reading takes game time, and time is what turns an idea over.
    const seconds = Math.max(0, story.rules.secondsPerLine);
    state.clock = (state.clock + seconds) % DAY;
    for (const id of ripening()) {
      const idea = lookup(state.ideas, id);
      if (!idea) continue;
      idea.left -= seconds;
      if (idea.left <= 0) mature(id);
    }
  }

  /** Rolls a check and returns the op index to carry on at. */
  function rollCheck(check: CheckDef, how: { forced: boolean; final: boolean; pass: number; fail: number }): number {
    const first = rollDie(state.rng);
    const second = rollDie(first.state);
    state.rng = second.state;
    const odds = checkOdds(story, state, check);
    const total = first.die + second.die + odds.bonus;
    const critical = first.die === 1 && second.die === 1 ? 'ones' : first.die === 6 && second.die === 6 ? 'sixes' : 'none';
    const success = critical === 'sixes' || (critical === 'none' && total >= check.difficulty);
    const result: CheckResult = {
      key: check.key,
      voice: check.voice,
      title: check.title,
      difficulty: check.difficulty,
      dice: [first.die, second.die],
      rating: odds.rating,
      mods: odds.mods.filter((mod) => mod.active).map((mod) => ({ reason: mod.reason, n: mod.n })),
      total,
      success,
      critical,
      final: how.final,
      forced: how.forced,
    };
    emit({ t: 'check', result });
    if (success) state.tally.checksPassed += 1;
    else state.tally.checksFailed += 1;
    if (!how.forced) {
      state.checks[check.key] = { status: success ? 'passed' : how.final ? 'failed' : 'locked', bonus: odds.bonus };
    }
    gainXp(story.rules.xpPerCheck);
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
   * (doors_untried), so this repeats until nothing new turns up.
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
   * The quiet changes made from the character sheet (points, ideas). They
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
      label: o.def.label,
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
      const ratings = startingRatings(story, choice);
      const previous = state;
      const fresh = blankState(story);
      fresh.ratings = ratings;
      fresh.rng = seedRng(choice.seed);
      for (const id of choice.before) if (typeof id === 'string' && !fresh.before.includes(id)) fresh.before.push(id);
      for (const id of Object.keys(story.meters)) fresh.meters[id] = meterMax(story, fresh, id);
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
        emit({ t: 'echo', text: def.label, action: def.action });
        state.chosen[def.key] = true;
        if (def.door) {
          state.doorsSeen[def.key] = true;
          state.doorsTried[def.key] = true;
        }
        if (def.tag !== undefined) changeCounter(def.tag, 1);
        let to = def.to;
        if (def.check) {
          if (def.pass === undefined || def.fail === undefined) throw new Error(`option "${def.key}" is a check with nowhere to go on passing or failing`);
          to = rollCheck(def.check, { forced: false, final: def.final === true, pass: def.pass, fail: def.fail });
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
        const def = lookup(story.voices, voice);
        if (!def || def.locked || state.points < 1) return false;
        const base = numberIn(state.ratings, voice);
        if (base >= story.rules.maxRating) return false;
        state.points -= 1;
        state.ratings[voice] = base + 1;
        return true;
      });
    },

    ideaSlots() {
      return ideaRoom(story, state);
    },

    takeUpIdea(idea: Id): boolean {
      return adjust(() => {
        const def = lookup(story.ideas, idea);
        const mine = lookup(state.ideas, idea);
        const room = ideaRoom(story, state);
        if (!def || !mine || mine.status !== 'offered' || room.used >= room.total) return false;
        mine.status = 'mulling';
        mine.left = def.endless ? 0 : Math.max(0, def.minutes) * 60;
        return true;
      });
    },

    dropIdea(idea: Id): boolean {
      return adjust(() => {
        const mine = lookup(state.ideas, idea);
        if (!mine) return false;
        if (mine.status === 'mulling') {
          // Not yet his own: it can be put down and picked up again.
          mine.status = 'offered';
          mine.left = 0;
          return true;
        }
        if (mine.status !== 'held') return false;
        const cost = Math.max(0, story.rules.dropCost);
        if (state.points < cost) return false;
        state.points -= cost;
        delete state.ideas[idea];
        return true;
      });
    },

    buyIdeaSlot(): boolean {
      return adjust(() => {
        if (state.points < 1 || ideaRoom(story, state).total >= story.rules.maxIdeaSlots) return false;
        state.points -= 1;
        state.extraSlots += 1;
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
