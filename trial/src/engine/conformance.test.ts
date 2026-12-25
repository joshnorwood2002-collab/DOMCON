// Conformance tests for the engine, written from the documents alone
// (docs/STORY-FORMAT.md, src/contracts.ts, the fixture and the engine rules)
// before reading any implementation. Every story here is a small script in the
// script format, compiled with parseStory, and played only through the public
// API: createEngine, the Engine interface, the rules helpers, saves and the bot.
//
// Why a separate file: the engine's own tests were written by the people who
// wrote the engine, and share its assumptions. These share only the documents.
// Where the documents turned out to be silent and the engine's answer was
// kept, the test says so in a comment beginning "Documents silent".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { CheckResult, Engine, Expr, GameEvent, GameState, Notice, OptionView, PlaceView, Story } from '../contracts.ts';
import { parseStory } from '../story/parse.ts';
import { createEngine } from './engine.ts';
import { effectiveRating, evalExpr, evalNumber, successChance } from './rules.ts';
import { SAVE_FORMAT, loadState, serializeState } from './save.ts';
import { playThrough, sweep } from './bot.ts';

// ================================================================ building stories

interface RulesIn {
  readonly max?: number;
  readonly attempts?: number;
  readonly ppc?: number;
  readonly slots?: number;
  readonly lps?: number;
}

/** The ZERO node of the breath meter unless a test brings its own. */
const FAINT = `
NODE t.faint
  NARRATOR: Faint.
  > heal breath 1
  RETURN
`;

/**
 * Declarations every test story shares. Habit is off unless asked for, so
 * that ratings stay where the build put them while dice are being counted.
 */
function head(r: RulesIn = {}, faint: string = FAINT): string {
  return `
RULES
  MAX_RATING: ${r.max ?? 6}
  ATTEMPTS_PER_POINT: ${r.attempts ?? 0}
  POINTS_PER_CHAPTER: ${r.ppc ?? 1}
  PENCIL_SLOTS: ${r.slots ?? 2}
  LEAVES_PER_STAGE: ${r.lps ?? 2}

GROUP head "The Head"
  ABOUT: What thinks.

GROUP attic "The Attic"
  ABOUT: What grows.

VOICE reason "Reason" IN head
  ABOUT: Adds things up.

VOICE pride "Pride" IN head
  ABOUT: Knows your rank.
  CAPPED: nerve

VOICE lungs "Lungs" IN head
  ABOUT: Breathes.

VOICE accused "The Accused" IN attic LOCKED
  ABOUT: Knows the custom.
  GROWS: leaves / 2

VOICE doorkeeper "The Doorkeeper" IN attic LOCKED UNROLLED
  ABOUT: Says not now.
  GROWS: doors_untried / 1

METER breath "Breath" BASE 1 VOICE lungs
  ABOUT: Air.
  ZERO -> t.faint

METER nerve "Nerve" BASE 3
  ABOUT: Nerve.

COUNTER money "Kronen" PURSE
  ABOUT: Money.

COUNTER rank "Rank" HABIT
  ABOUT: Rank pulled.
  FEEDS: use

COUNTER use "Use" CONDUCT
  ABOUT: People used.
  FEEDS: account

COUNTER account "Account" CONDUCT
  ABOUT: What is carried forward.
  FEEDS: total

COUNTER total
  ABOUT: Bookkeeping.

ITEM apple "An apple"
  ABOUT: An apple.
  USE: heal breath 1

ITEM badge "A badge"
  ABOUT: A badge.
  BONUS: pride +1, set wearing_badge

ITEM lens "A lens"
  ABOUT: A lens.
  BONUS: reason +1

ITEM stone "A stone"
  ABOUT: A stone.
  BONUS: reason -9

ITEM flask "A flask"
  ABOUT: A flask.
  BONUS: breath +2

ITEM weight "A weight"
  ABOUT: A weight.
  BONUS: nerve -9

ITEM poison "A draught"
  ABOUT: A draught.
  USE: hurt breath 9

CHARACTER clerk "The Clerk"
  ROLE: Information

TASK find_office "Find the office"
  ABOUT: Find it.

ENDING walked_out "Walked Out"
  ABOUT: Out.

ENDING carried_out "Carried Out"
  ABOUT: Carried.

CHAPTER one "One"
  NUMBER: 1
  MONTH: 1
  DATE: A Sunday

CHAPTER two "Two"
  NUMBER: 2
  MONTH: 4
  DATE: A Monday

BUILD thinker "The Thinker"
  ABOUT: Head.
  RATINGS: reason 4, pride 3, lungs 2, accused 0, doorkeeper 0

BUILD walker "The Walker"
  ABOUT: Body.
  RATINGS: reason 2, pride 2, lungs 5, accused 0, doorkeeper 0

BUILD sure "The Sure"
  ABOUT: Certain.
  RATINGS: reason 6, pride 3, lungs 2, accused 0, doorkeeper 0

START -> t.begin

LOCATION t.room "The room"
  ART room
  ABOUT: A room.
  SPOT chair "A chair" -> t.chair

NODE t.chair
  NARRATOR: A chair.
  EXIT
${faint}`;
}

function compile(text: string): Story {
  const { story, diagnostics } = parseStory([{ name: 'conformance.docket', text }]);
  const errors = diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.message}`);
  if (!story || errors.length > 0) assert.fail(`the test script did not compile:\n${errors.join('\n')}`);
  return story;
}

const FIXTURE_TEXT = readFileSync(new URL('../story/fixtures/sample.docket', import.meta.url), 'utf8');
function fixture(): Story {
  const { story } = parseStory([{ name: 'sample.docket', text: FIXTURE_TEXT }]);
  if (!story) assert.fail('the fixture did not compile');
  return story;
}

// ================================================================ reading results

interface Game {
  readonly e: Engine;
  readonly ev: GameEvent[];
  readonly story: Story;
}

function begin(story: Story, build = 'thinker', seed = 1, before: readonly string[] = []): Game {
  const e = createEngine(story);
  const ev = e.start({ build, seed, before });
  return { e, ev, story };
}

/** Compile and start in one go. */
function play(body: string, rules: RulesIn = {}, build = 'thinker', seed = 1, faint: string = FAINT): Game {
  return begin(compile(head(rules, faint) + body), build, seed);
}

const linesOf = (evs: readonly GameEvent[]): string[] => evs.flatMap((e) => (e.t === 'line' ? [e.text] : []));
const noticesOf = (evs: readonly GameEvent[]): Notice[] => evs.flatMap((e) => (e.t === 'notice' ? [e.notice] : []));
const checksOf = (evs: readonly GameEvent[]): CheckResult[] => evs.flatMap((e) => (e.t === 'check' ? [e.result] : []));
const kindsOf = (evs: readonly GameEvent[]): string[] => evs.map((e) => e.t);

function options(e: Engine): readonly OptionView[] {
  const v = e.view();
  if (v.mode !== 'choice') assert.fail(`expected a choice, but the game is in mode ${v.mode}`);
  return v.options;
}

const keysOf = (e: Engine): string[] => options(e).map((o) => o.key);

function option(e: Engine, key: string): OptionView {
  const found = options(e).find((o) => o.key === key);
  if (!found) assert.fail(`option ${key} is not on offer (on offer: ${keysOf(e).join(', ')})`);
  return found;
}

function place(e: Engine): PlaceView {
  const v = e.view();
  if (v.mode !== 'explore') assert.fail(`expected to be exploring, but the game is in mode ${v.mode}`);
  return v.place;
}

// The rules ask that an error names the mode; they do not fix the words. Either the
// View's own word for the mode or plain words for it will do.
const UNSTARTED = /unstarted|no game has been started|not been started/;
const EXPLORING = /explor|looking around/;
const CHOOSING = /choice/;
const ENDED = /ended/;

/** The call must throw an Error (whose message matches every pattern) and leave the state exactly as it was. */
function refuses(e: Engine, call: () => unknown, ...patterns: RegExp[]): void {
  const before = serializeState(e.state);
  let thrown: unknown = null;
  try {
    call();
  } catch (err) {
    thrown = err;
  }
  if (!(thrown instanceof Error)) assert.fail('expected the call to throw an Error');
  for (const p of patterns) assert.match(thrown.message, p);
  assert.equal(serializeState(e.state), before, 'a refused call changed the state');
}

/** What the game remembers of a chosen check. The contract does not say which key state.checks uses, so either is accepted. */
function memory(e: Engine, node: string, check: number, optionNumber: number): GameState['checks'][string] | undefined {
  return e.state.checks[`${node}#c${check}`] ?? e.state.checks[`${node}#o${optionNumber}`];
}

const special = (id: string): Expr => ({ k: 'var', kind: 'special', id });
const flag = (id: string): Expr => ({ k: 'flag', id });
const num = (v: number): Expr => ({ k: 'num', v });

/** The exact fraction of the 36 rolls that pass, counted the slow way. */
function brute(bonus: number, difficulty: number): number {
  let wins = 0;
  for (let k = 1; k <= 6; k++) for (let c = 1; c <= 6; c++) if (bonus + k >= difficulty + c) wins++;
  return wins / 36;
}

/** The first seed for which the predicate holds. */
function seedWhere(story: Story, build: string, holds: (g: Game) => boolean, limit = 400): number {
  for (let seed = 1; seed <= limit; seed++) if (holds(begin(story, build, seed))) return seed;
  return assert.fail(`no seed up to ${limit} did what the test needs`);
}

// ================================================================ starting

test('before start the view is unstarted and the engine carries its story', () => {
  const story = compile(head() + `
NODE t.begin
  > move t.room
  EXIT
`);
  const e = createEngine(story);
  assert.equal(e.story, story);
  assert.deepEqual(e.view(), { mode: 'unstarted' });
});

test('start builds a fresh state: ratings from the build, meters full, everything else empty', () => {
  const g = play(`
NODE t.begin
  > move t.room
  NARRATOR: Hello.
  EXIT
`, {}, 'walker', 7);
  const s = g.e.state;
  assert.deepEqual(s.ratings, { reason: 2, pride: 2, lungs: 5, accused: 0, doorkeeper: 0 });
  // breath: base 1 + lungs 5; nerve: base 3 and no voice.
  assert.deepEqual(s.meters, { breath: 6, nerve: 3 });
  assert.equal(s.story, g.story.version);
  assert.deepEqual(s.before, []);
  assert.equal(typeof s.rng, 'number');
  assert.ok(Object.values(s.attempts).every((n) => n === 0), 'attempts start empty');
  assert.deepEqual(s.coincidences, {});
  assert.deepEqual(s.file, []);
  assert.deepEqual(s.doorsSeen, {});
  assert.deepEqual(s.doorsTried, {});
  assert.deepEqual(s.checks, {});
  assert.equal(s.points, 0);
  assert.equal(s.ending, null);
  assert.equal(s.chapter, null);
  assert.equal(s.location, 't.room');
  assert.equal(s.at, null);
  assert.deepEqual(s.stack, []);
  assert.equal(s.seen['t.begin'], true);
  assert.equal(s.tally.lines, 1);
  assert.deepEqual(linesOf(g.ev), ['Hello.']);
  assert.equal(g.e.view().mode, 'explore');
});

test('start replaces whatever game was in progress', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > add money 3
  > set marked
  FILE: A leaf.
  CHOICE
    * "Go on." IF marked
      NARRATOR: On.
  EXIT
`);
  g.e.choose('t.begin#o1');
  const again = g.e.start({ build: 'walker', seed: 2, before: [] });
  assert.equal(g.e.state.counters['money'], 3);
  assert.equal(g.e.state.file.length, 1);
  assert.deepEqual(g.e.state.chosen, {});
  assert.equal(g.e.state.ratings['lungs'], 5);
  assert.equal(g.e.state.record.length, again.length, 'the record of the old game is gone');
});

test('before: each ending reached earlier reads as the flag before_<ending>, and only those', () => {
  const story = compile(head() + `
NODE t.begin
  > move t.room
  IF before_walked_out
    NARRATOR: Walked before.
  IF before_carried_out
    NARRATOR: Carried before.
  EXIT
`);
  assert.deepEqual(linesOf(begin(story, 'thinker', 1, []).ev), []);
  const g = begin(story, 'thinker', 1, ['walked_out']);
  assert.deepEqual(linesOf(g.ev), ['Walked before.']);
  assert.deepEqual(g.e.state.before, ['walked_out']);
  assert.equal(g.e.state.flags['before_walked_out'], undefined, 'it reads as set; it is not stored');
  assert.equal(evalExpr(story, g.e.state, flag('before_walked_out')), true);
  assert.equal(evalExpr(story, g.e.state, flag('before_carried_out')), false);
});

test('start with a build the story does not have throws', () => {
  const story = compile(head() + `
NODE t.begin
  > move t.room
  EXIT
`);
  assert.throws(() => createEngine(story).start({ build: 'nobody', seed: 1, before: [] }), Error);
});

// ================================================================ lines

test('a gated line shows only when the rating meets the gate, at the boundary exactly', () => {
  const g = play(`
NODE t.begin
  > move t.room
  REASON [4]: At least four.
  REASON [5]: At least five.
  REASON [<4]: Below four.
  REASON [<5]: Below five.
  PRIDE: No gate.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['At least four.', 'Below five.', 'No gate.']);
  assert.equal(g.e.state.tally.lines, 3, 'only shown lines are counted');
  const first = g.ev.find((e) => e.t === 'line');
  assert.deepEqual(first, { t: 'line', who: { kind: 'voice', id: 'reason' }, text: 'At least four.', gate: { voice: 'reason', threshold: 4, below: false } });
});

test('a gate reads the effective rating, not the base', () => {
  const g = play(`
NODE t.begin
  > move t.room
  REASON [5]: Not yet.
  > give lens
  REASON [5]: With the lens.
  REASON [<5]: Hidden by the lens.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['With the lens.']);
  assert.equal(g.e.state.ratings['reason'], 4);
});

test('a FILE line is a line and a leaf, stamped with the chapter it was entered in', () => {
  const g = play(`
NODE t.begin
  > move t.room
  FILE: First leaf.
  > chapter one
  FILE: Second leaf.
  NARRATOR: Not a leaf.
  EXIT
`);
  assert.deepEqual(g.e.state.file, [
    { text: 'First leaf.', chapter: null },
    { text: 'Second leaf.', chapter: 'one' },
  ]);
  assert.equal(g.e.state.tally.lines, 3);
  const fileLines = g.ev.filter((e) => e.t === 'line' && e.who.kind === 'file');
  assert.equal(fileLines.length, 2);
  assert.equal(evalNumber(g.story, g.e.state, special('leaves')), 2);
});

test('the built-in speakers and characters come through on the line event', () => {
  const g = play(`
NODE t.begin
  > move t.room
  NARRATOR: One.
  K: Two.
  CLERK: Three.
  LUNGS: Four.
  EXIT
`);
  assert.deepEqual(
    g.ev.flatMap((e) => (e.t === 'line' ? [e.who] : [])),
    [{ kind: 'narrator' }, { kind: 'k' }, { kind: 'character', id: 'clerk' }, { kind: 'voice', id: 'lungs' }],
  );
});

// ================================================================ branching and nodes

test('IF, ELIF and ELSE take one branch and the story carries on after the block', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > add money 2
  IF money >= 3
    NARRATOR: Rich.
  ELIF money >= 2
    NARRATOR: Comfortable.
  ELIF money >= 1
    NARRATOR: Not reached.
  ELSE
    NARRATOR: Poor.
  NARRATOR: After.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Comfortable.', 'After.']);
});

test('entering a node marks it seen: by goto, by a spot, by an ENTER line and as a ZERO node', () => {
  const g = play(`
LOCATION t.hall "The hall"
  ART hall
  ABOUT: A hall.
  ENTER -> t.greet
  SPOT bench "A bench" -> t.bench

NODE t.begin
  > move t.hall
  -> t.second

NODE t.second
  IF seen(t.begin) and !seen(t.bench)
    NARRATOR: Begin is seen and the bench is not.
  EXIT

NODE t.greet
  NARRATOR: Greeted.
  EXIT

NODE t.bench
  > hurt breath 9
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Begin is seen and the bench is not.', 'Greeted.']);
  assert.deepEqual(Object.keys(g.e.state.seen).sort(), ['t.begin', 't.greet', 't.second']);
  g.e.interact('t.hall#s1');
  assert.deepEqual(Object.keys(g.e.state.seen).sort(), ['t.begin', 't.bench', 't.faint', 't.greet', 't.second']);
});

// ================================================================ choices

const HUB = `
NODE t.begin
  > move t.room
  NARRATOR: Before.
  CHOICE
    * "Once only." ONCE
      NARRATOR: Picked once.
      LOOP
    * [Push the hidden door.] IF open
      NARRATOR: Hidden picked.
      LOOP
    * "Open it." ONCE
      > set open
      LOOP
    * "Fall through."
      NARRATOR: Fell.
  NARRATOR: After.
  EXIT
`;

test('a choice stops with state.at on the choice op and offers only what is on offer, in order', () => {
  const g = play(HUB);
  assert.deepEqual(linesOf(g.ev), ['Before.']);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1', 't.begin#o3', 't.begin#o4']);
  const at = g.e.state.at;
  assert.ok(at);
  assert.equal(at.node, 't.begin');
  assert.equal(g.story.nodes['t.begin']?.ops[at.pc]?.op, 'choice');
  const view = g.e.view();
  assert.equal(view.mode, 'choice');
  assert.equal(view.mode === 'choice' ? view.place?.id : null, 't.room');
});

test('ONCE removes an option once picked; IF brings one in; LOOP offers the choice again', () => {
  const g = play(HUB);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['Picked once.']);
  assert.deepEqual(keysOf(g.e), ['t.begin#o3', 't.begin#o4']);
  g.e.choose('t.begin#o3');
  assert.deepEqual(keysOf(g.e), ['t.begin#o2', 't.begin#o4']);
  assert.equal(option(g.e, 't.begin#o2').chosenBefore, false);
  g.e.choose('t.begin#o2');
  g.e.choose('t.begin#o2');
  assert.equal(option(g.e, 't.begin#o2').chosenBefore, true, 'an option without ONCE stays and is marked as picked before');
  assert.equal(option(g.e, 't.begin#o2').action, true);
  assert.equal(option(g.e, 't.begin#o4').action, false);
});

test('an option whose lines go nowhere carries on after the whole CHOICE block', () => {
  const g = play(HUB);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o4')), ['Fell.', 'After.']);
  assert.equal(g.e.view().mode, 'explore');
  assert.equal(g.e.state.at, null);
});

test('choose refuses a used ONCE option, a hidden one and an unknown key, and changes nothing', () => {
  const g = play(HUB);
  g.e.choose('t.begin#o1');
  refuses(g.e, () => g.e.choose('t.begin#o1'), /t\.begin#o1/);
  refuses(g.e, () => g.e.choose('t.begin#o2'), /t\.begin#o2/);
  refuses(g.e, () => g.e.choose('t.begin#o99'), /t\.begin#o99/);
  refuses(g.e, () => g.e.choose(''));
});

test('choosing enters the label on the record first, as speech or as deed', () => {
  const g = play(HUB);
  const said = g.e.choose('t.begin#o3');
  assert.deepEqual(said[0], { t: 'echo', text: 'Open it.', action: false });
  const done = g.e.choose('t.begin#o2');
  assert.deepEqual(done[0], { t: 'echo', text: 'Push the hidden door.', action: true });
  assert.deepEqual(Object.keys(g.e.state.chosen).sort(), ['t.begin#o2', 't.begin#o3']);
});

test('when the last option of a choice is used up the story carries on at what follows', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "A." ONCE
      NARRATOR: Did a.
      LOOP
    * "B." ONCE
      NARRATOR: Did b.
      LOOP
  NARRATOR: After both.
  EXIT
`);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o2')), ['Did b.']);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1']);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['Did a.', 'After both.']);
  assert.equal(g.e.view().mode, 'explore');
});

test('a choice with nothing on offer when it is reached is passed over without stopping', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Never." IF later
      LOOP
  NARRATOR: Skipped.
  > set later
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Skipped.']);
  assert.equal(g.e.view().mode, 'explore');
});

test('a choice before any place is set has no place in its view', () => {
  const g = play(`
NODE t.begin
  CHOICE
    * "Go in."
      > move t.room
      EXIT
`);
  const v = g.e.view();
  assert.equal(v.mode, 'choice');
  assert.equal(v.mode === 'choice' ? v.place : 'x', null);
  g.e.choose('t.begin#o1');
  assert.equal(place(g.e).id, 't.room');
});

// ================================================================ doors and tags

const DOORS = `
NODE t.begin
  > move t.room
  CHOICE
    * [Try the door.] DOOR
      NARRATOR: It opens.
      LOOP
    * [Try the other door.] DOOR IF other_seen
      LOOP
    * "Wait."
      > set other_seen
      LOOP
    * "Leave."
      EXIT
`;

test('doors on offer are counted as seen when the choice stops; a hidden door is not', () => {
  const g = play(DOORS);
  assert.deepEqual(g.e.state.doorsSeen, { 't.begin#o1': true });
  assert.equal(option(g.e, 't.begin#o1').door, true);
  assert.equal(option(g.e, 't.begin#o3').door, false);
  assert.equal(evalNumber(g.story, g.e.state, special('doors_untried')), 1);
  assert.equal(evalNumber(g.story, g.e.state, special('doors_tried')), 0);
  g.e.choose('t.begin#o3');
  assert.deepEqual(Object.keys(g.e.state.doorsSeen).sort(), ['t.begin#o1', 't.begin#o2']);
  assert.equal(evalNumber(g.story, g.e.state, special('doors_untried')), 2);
});

test('a door works like any option; trying it moves it from untried to tried, once', () => {
  const g = play(DOORS);
  g.e.choose('t.begin#o3');
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['It opens.']);
  assert.deepEqual(g.e.state.doorsTried, { 't.begin#o1': true });
  assert.equal(evalNumber(g.story, g.e.state, special('doors_tried')), 1);
  assert.equal(evalNumber(g.story, g.e.state, special('doors_untried')), 1);
  g.e.choose('t.begin#o1');
  assert.equal(evalNumber(g.story, g.e.state, special('doors_tried')), 1, 'the same door tried twice is one door');
  assert.equal(evalNumber(g.story, g.e.state, special('doors_untried')), 1);
});

test('a voice that grows on doors untried rises and falls with that number', () => {
  const g = play(DOORS);
  assert.equal(g.e.rating('doorkeeper'), 1);
  g.e.choose('t.begin#o3');
  assert.equal(g.e.rating('doorkeeper'), 2);
  g.e.choose('t.begin#o2');
  g.e.choose('t.begin#o1');
  assert.equal(g.e.rating('doorkeeper'), 0);
  assert.equal(g.e.state.ratings['doorkeeper'], 0, 'growth is not written into the base');
});

const TAGS = `
NODE t.begin
  > move t.room
  CHOICE
    * "I am the senior clerk." TAG rank
      NARRATOR: Sir.
      LOOP
    * "Lose."
      > add use -1
      LOOP
    * "Gain."
      > add rank 2
      LOOP
    * "Leave."
      EXIT
`;

test('a TAG adds one to its habit, the gain feeds along the whole chain, and each counter is noticed', () => {
  const g = play(TAGS);
  assert.equal(option(g.e, 't.begin#o1').tag, 'rank');
  const ev = g.e.choose('t.begin#o1');
  assert.deepEqual(ev, [
    { t: 'echo', text: 'I am the senior clerk.', action: false },
    { t: 'notice', notice: { kind: 'counter', id: 'rank', delta: 1 } },
    { t: 'notice', notice: { kind: 'counter', id: 'use', delta: 1 } },
    { t: 'notice', notice: { kind: 'counter', id: 'account', delta: 1 } },
    { t: 'line', who: { kind: 'narrator' }, text: 'Sir.' },
  ]);
  assert.equal(g.e.state.counters['rank'], 1);
  assert.equal(g.e.state.counters['use'], 1);
  assert.equal(g.e.state.counters['account'], 1);
  // Documents silent (or at odds): the rules say "a counter notice for each counter that
  // changed", the format calls a counter with no kind "private bookkeeping". The engine
  // changes a hidden counter and tells the player nothing; that is kept.
  assert.equal(g.e.state.counters['total'], 1, 'the hidden counter at the end of the chain gained too, without a notice');
});

test('a positive add feeds like a tag; a loss does not feed; a counter never goes below zero', () => {
  const g = play(TAGS);
  g.e.choose('t.begin#o1');
  const loss = g.e.choose('t.begin#o2');
  assert.deepEqual(noticesOf(loss), [{ kind: 'counter', id: 'use', delta: -1 }]);
  // A counter at zero may be kept as 0 or not kept at all: the contract does not say.
  assert.equal(g.e.state.counters['use'] ?? 0, 0);
  assert.deepEqual([g.e.state.counters['account'], g.e.state.counters['total']], [1, 1], 'a loss is not passed on');
  const nothing = g.e.choose('t.begin#o2');
  assert.deepEqual(noticesOf(nothing), [], 'a counter that did not change is not noticed');
  assert.equal(g.e.state.counters['use'] ?? 0, 0);
  const gain = g.e.choose('t.begin#o3');
  assert.deepEqual(noticesOf(gain), [
    { kind: 'counter', id: 'rank', delta: 2 },
    { kind: 'counter', id: 'use', delta: 2 },
    { kind: 'counter', id: 'account', delta: 2 },
  ]);
  assert.deepEqual(['rank', 'use', 'account', 'total'].map((id) => g.e.state.counters[id]), [3, 2, 3, 3]);
});

test('a loss larger than the counter stops at zero and the notice says what was really lost', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > add money 5
  > add money -7
  EXIT
`);
  assert.equal(g.e.state.counters['money'] ?? 0, 0);
  assert.deepEqual(noticesOf(g.ev), [
    { kind: 'counter', id: 'money', delta: 5 },
    { kind: 'counter', id: 'money', delta: -5 },
  ]);
});

// ================================================================ checks

const LAB = `
NODE t.begin
  > move t.room
  CHOICE
    * "Roll."
      ROLL reason 5 "Try the lock"
        MOD +2 IF lit "The lamp is lit"
        MOD -1 IF dark "The lamp is out"
        PASS
          NARRATOR: Passed.
        FAIL
          NARRATOR: Failed.
      LOOP
    * "Light the lamp." ONCE
      > set lit
      LOOP
    * "Put it out." IF lit and dark
      > set dark
      LOOP
    * "Stop."
      EXIT
`;

test('every roll adds up as the contract says, and the branch taken is the result', () => {
  const g = play(LAB, {}, 'thinker', 11);
  const seen = new Set<string>();
  let passed = 0;
  let failed = 0;
  for (let i = 0; i < 1200; i++) {
    if (i === 600) g.e.choose('t.begin#o2');
    const ev = g.e.choose('t.begin#o1');
    const results = checksOf(ev);
    assert.equal(results.length, 1);
    const r = results[0];
    assert.ok(r);
    const lit = i >= 600;
    for (const die of r.dice) assert.ok(Number.isInteger(die) && die >= 1 && die <= 6, `a die showed ${die}`);
    assert.equal(r.key, 't.begin#c1');
    assert.equal(r.voice, 'reason');
    assert.equal(r.title, 'Try the lock');
    assert.equal(r.difficulty, 5);
    assert.equal(r.rating, 4);
    assert.deepEqual(r.mods, lit ? [{ reason: 'The lamp is lit', n: 2 }] : [], 'only the modifiers that applied');
    assert.equal(r.total, 4 + (lit ? 2 : 0) + r.dice[0]);
    assert.equal(r.against, 5 + r.dice[1]);
    assert.equal(r.success, r.total >= r.against);
    assert.equal(r.matched, r.dice[0] === r.dice[1]);
    assert.equal(r.forced, true);
    assert.equal(r.final, false);
    assert.deepEqual(linesOf(ev), [r.success ? 'Passed.' : 'Failed.']);
    if (r.success) passed++;
    else failed++;
    seen.add(`${r.dice[0]},${r.dice[1]}`);
  }
  assert.equal(seen.size, 36, 'every pair of dice turns up');
  assert.equal(g.e.state.tally.checksPassed, passed);
  assert.equal(g.e.state.tally.checksFailed, failed);
  assert.deepEqual(g.e.state.checks, {}, 'a ROLL is not remembered: it is rolled every time');
});

test('the dice are fair enough that the pass rate sits near the stated chance', () => {
  const g = play(LAB, {}, 'thinker', 5);
  let passed = 0;
  const n = 3000;
  for (let i = 0; i < n; i++) if (checksOf(g.e.choose('t.begin#o1'))[0]?.success) passed++;
  assert.ok(Math.abs(passed / n - successChance(4, 5)) < 0.04, `pass rate ${passed / n} against ${successChance(4, 5)}`);
});

test('nothing is automatic: a certain check passes on any dice, a hopeless one fails on any, a tie passes', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Sure."
      ROLL reason 1 "Sure thing"
        PASS
          NARRATOR: Sure passed.
        FAIL
          NARRATOR: Sure failed.
      LOOP
    * "Never."
      ROLL lungs 9 "No hope"
        PASS
          NARRATOR: Never passed.
        FAIL
          NARRATOR: Never failed.
      LOOP
    * "Edge."
      ROLL lungs 7 "Knife edge"
        PASS
          NARRATOR: Edge passed.
        FAIL
          NARRATOR: Edge failed.
      LOOP
    * "Stop."
      EXIT
`, {}, 'sure', 3);
  const pairs = { sure: new Set<string>(), never: new Set<string>() };
  let edgePasses = 0;
  for (let i = 0; i < 1500; i++) {
    const sure = checksOf(g.e.choose('t.begin#o1'))[0];
    const never = checksOf(g.e.choose('t.begin#o2'))[0];
    const edge = checksOf(g.e.choose('t.begin#o3'))[0];
    assert.ok(sure && never && edge);
    // Rating 6 against difficulty 1: the worst roll is 7 against 7.
    assert.equal(sure.success, true, `a certain check failed on ${sure.dice.join(',')}`);
    // Rating 2 against difficulty 9: the best roll is 8 against 10.
    assert.equal(never.success, false, `a hopeless check passed on ${never.dice.join(',')}`);
    // Rating 2 against difficulty 7 passes on six against one and on nothing else.
    assert.equal(edge.success, edge.dice[0] === 6 && edge.dice[1] === 1);
    if (edge.success) edgePasses++;
    pairs.sure.add(sure.dice.join(','));
    pairs.never.add(never.dice.join(','));
  }
  assert.ok(pairs.sure.has('1,1') && pairs.sure.has('1,6'), 'the worst rolls were among them');
  assert.ok(pairs.never.has('6,6') && pairs.never.has('6,1'), 'the best rolls were among them');
  assert.ok(edgePasses > 0);
  assert.deepEqual([g.e.state.checks, g.e.state.tally.checksPassed], [{}, 1500 + edgePasses]);
});

test('successChance is the exact fraction of the 36 rolls, and can be exactly 0 or exactly 1', () => {
  for (let bonus = -4; bonus <= 14; bonus++) {
    for (let difficulty = -3; difficulty <= 16; difficulty++) {
      assert.equal(successChance(bonus, difficulty), brute(bonus, difficulty), `bonus ${bonus}, difficulty ${difficulty}`);
    }
  }
  assert.equal(successChance(6, 1), 1);
  assert.equal(successChance(7, 1), 1);
  assert.equal(successChance(2, 9), 0);
  assert.equal(successChance(3, 9), 0);
  assert.equal(successChance(4, 9), 1 / 36);
  assert.equal(successChance(5, 1), 35 / 36);
});

test('successChance agrees with the table printed for the writers', () => {
  const table: Record<number, readonly number[]> = {
    1: [72, 83, 92, 97, 100],
    3: [42, 58, 72, 83, 92],
    5: [17, 28, 42, 58, 72],
    7: [3, 8, 17, 28, 42],
    9: [0, 0, 3, 8, 17],
  };
  for (const [difficulty, row] of Object.entries(table)) {
    row.forEach((percent, i) => assert.equal(Math.round(100 * successChance(i + 2, Number(difficulty))), percent, `difficulty ${difficulty}, rating ${i + 2}`));
  }
});

const NOTICE_BOARD = `
NODE t.begin
  > move t.room
  CHOICE
    * CHECK reason 5 [Read the notice.] FINAL
      MOD +2 IF lit "The lamp is lit"
      MOD -1 IF tired "He is tired"
      PASS
        NARRATOR: Read.
      FAIL
        NARRATOR: Swims.
      NARRATOR: Either way.
      LOOP
    * "Light the lamp." ONCE
      > set lit
      LOOP
    * "Yawn." ONCE
      > set tired
      LOOP
    * "Leave."
      EXIT
`;

test('a check on offer shows its rating, every modifier with whether it applies, and the exact chance', () => {
  const g = play(NOTICE_BOARD);
  assert.deepEqual(option(g.e, 't.begin#o1').check, {
    voice: 'reason',
    difficulty: 5,
    chance: brute(4, 5),
    rating: 4,
    mods: [
      { reason: 'The lamp is lit', n: 2, active: false },
      { reason: 'He is tired', n: -1, active: false },
    ],
    final: true,
    locked: false,
  });
  g.e.choose('t.begin#o2');
  assert.equal(option(g.e, 't.begin#o1').check?.chance, brute(6, 5));
  assert.deepEqual(option(g.e, 't.begin#o1').check?.mods.map((m) => m.active), [true, false]);
  g.e.choose('t.begin#o3');
  assert.equal(option(g.e, 't.begin#o1').check?.chance, brute(5, 5));
  assert.equal(option(g.e, 't.begin#o4').check, undefined, 'a plain option has no check');
});

test('a chosen check rolls with the modifiers that apply, runs its branch and then what follows both', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const g = play(NOTICE_BOARD, {}, 'thinker', seed);
    g.e.choose('t.begin#o2');
    g.e.choose('t.begin#o3');
    const ev = g.e.choose('t.begin#o1');
    assert.deepEqual(kindsOf(ev), ['echo', 'check', 'line', 'line']);
    assert.deepEqual(ev[0], { t: 'echo', text: 'Read the notice.', action: true });
    const r = checksOf(ev)[0];
    assert.ok(r);
    assert.equal(r.key, 't.begin#c1');
    assert.equal(r.title, 'Read the notice.');
    assert.equal(r.forced, false);
    assert.equal(r.final, true);
    assert.deepEqual(r.mods, [
      { reason: 'The lamp is lit', n: 2 },
      { reason: 'He is tired', n: -1 },
    ]);
    assert.equal(r.total, 4 + 2 - 1 + r.dice[0]);
    assert.deepEqual(linesOf(ev), [r.success ? 'Read.' : 'Swims.', 'Either way.']);
    // A Hearing is held once, whatever came of it.
    assert.deepEqual(keysOf(g.e), ['t.begin#o4']);
    assert.equal(memory(g.e, 't.begin', 1, 1)?.status, r.success ? 'passed' : 'failed');
    assert.equal(g.e.state.tally.checksPassed + g.e.state.tally.checksFailed, 1);
  }
});

test('a MOD with no IF is a slip that always applies: shown as applying, counted in the chance and in the roll', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK reason 5 [Read the notice.] FINAL
      MOD +2 "He is a superior here"
      MOD -1 IF tired "He is tired"
      PASS
        NARRATOR: Read.
      FAIL
        NARRATOR: Swims.
      LOOP
    * "Yawn." ONCE
      > set tired
      LOOP
    * "Leave."
      ROLL lungs 3 "Get out"
        MOD -1 "The stairs are steep"
        PASS
        FAIL
      EXIT
`);
  assert.deepEqual(option(g.e, 't.begin#o1').check?.mods, [
    { reason: 'He is a superior here', n: 2, active: true },
    { reason: 'He is tired', n: -1, active: false },
  ]);
  assert.equal(option(g.e, 't.begin#o1').check?.chance, brute(4 + 2, 5));
  g.e.choose('t.begin#o2');
  assert.equal(option(g.e, 't.begin#o1').check?.chance, brute(4 + 2 - 1, 5));
  const r = checksOf(g.e.choose('t.begin#o1'))[0];
  assert.ok(r);
  assert.deepEqual(r.mods, [
    { reason: 'He is a superior here', n: 2 },
    { reason: 'He is tired', n: -1 },
  ]);
  assert.equal(r.total, 4 + 2 - 1 + r.dice[0]);
  const forced = checksOf(g.e.choose('t.begin#o3'))[0];
  assert.ok(forced);
  assert.deepEqual(forced.mods, [{ reason: 'The stairs are steep', n: -1 }]);
  assert.equal(forced.total, 2 - 1 + forced.dice[0]);
});

const CLIMB = `
NODE t.begin
  > move t.room
  CHOICE
    * CHECK lungs 9 "Climb."
      MOD +1 IF rested "He has rested"
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Down.
      LOOP
    * "Rest." ONCE
      > set rested
      LOOP
    * "Tire."
      > unset rested
      LOOP
    * "Train."
      > raise lungs 1
      LOOP
    * "Leave."
      EXIT
`;

test('a failed Application stays on offer, locked, and cannot be picked', () => {
  const g = play(CLIMB);
  assert.equal(option(g.e, 't.begin#o1').check?.chance, 0, 'an impossible check is still offered');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, false);
  const ev = g.e.choose('t.begin#o1');
  assert.equal(checksOf(ev)[0]?.success, false);
  assert.deepEqual(memory(g.e, 't.begin', 1, 1), { status: 'locked', bonus: 2 });
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
  refuses(g.e, () => g.e.choose('t.begin#o1'), /t\.begin#o1/);
});

test('a locked check reopens only when the total is higher than at the failure: a modifier now applies', () => {
  const g = play(CLIMB);
  g.e.choose('t.begin#o1');
  g.e.choose('t.begin#o2');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, false, 'rested: 3 against the 2 recorded');
  const again = checksOf(g.e.choose('t.begin#o1'))[0];
  assert.equal(again?.success, false);
  assert.deepEqual(memory(g.e, 't.begin', 1, 1), { status: 'locked', bonus: 3 }, 'the second failure records the new total');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
});

test('a total equal to the one recorded does not reopen a locked check; one higher does', () => {
  const g = play(CLIMB);
  g.e.choose('t.begin#o2'); // rested: bonus 3
  g.e.choose('t.begin#o1'); // fails, records 3
  g.e.choose('t.begin#o3'); // not rested: 2
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
  g.e.choose('t.begin#o4'); // lungs 3: bonus 3, the same as recorded
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true, 'equal is not higher');
  g.e.choose('t.begin#o4'); // lungs 4: bonus 4
  const view = option(g.e, 't.begin#o1').check;
  assert.equal(view?.locked, false);
  assert.equal(view?.rating, 4);
  assert.equal(view?.chance, 1 / 36);
});

test('a reopened Application that then passes is granted and is not offered again', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK lungs 9 "Climb."
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Down.
      LOOP
    * "Train hard."
      > raise lungs 12
      LOOP
    * "Leave."
      EXIT
`);
  g.e.choose('t.begin#o1');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
  g.e.choose('t.begin#o2');
  const view = option(g.e, 't.begin#o1').check;
  assert.deepEqual([view?.locked, view?.rating, view?.chance], [false, 14, 1]);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['Up.']);
  assert.equal(memory(g.e, 't.begin', 1, 1)?.status, 'passed');
  assert.deepEqual(keysOf(g.e), ['t.begin#o2', 't.begin#o3']);
  assert.deepEqual([g.e.state.tally.checksFailed, g.e.state.tally.checksPassed], [1, 1]);
});

test('when the only option left is a locked check the story carries on past the choice', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK lungs 9 "Climb."
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Down.
      LOOP
  NARRATOR: Past the choice.
  EXIT
`);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1']);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['Down.', 'Past the choice.']);
  assert.equal(g.e.view().mode, 'explore');
});

test('a passed check is not offered again, and a failed Hearing never is, whatever improves', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK reason 1 "Easy."
      PASS
        NARRATOR: Yes.
      FAIL
        NARRATOR: No.
      LOOP
    * CHECK lungs 9 "Hopeless." FINAL
      PASS
        NARRATOR: Yes.
      FAIL
        NARRATOR: No.
      LOOP
    * "Train."
      > raise lungs 4
      LOOP
    * "Leave."
      EXIT
`, {}, 'sure');
  assert.equal(option(g.e, 't.begin#o1').check?.chance, 1);
  g.e.choose('t.begin#o1');
  assert.equal(memory(g.e, 't.begin', 1, 1)?.status, 'passed');
  assert.deepEqual(keysOf(g.e), ['t.begin#o2', 't.begin#o3', 't.begin#o4']);
  g.e.choose('t.begin#o2');
  assert.equal(memory(g.e, 't.begin', 2, 2)?.status, 'failed');
  assert.deepEqual(keysOf(g.e), ['t.begin#o3', 't.begin#o4']);
  g.e.choose('t.begin#o3');
  assert.deepEqual(keysOf(g.e), ['t.begin#o3', 't.begin#o4'], 'one attempt, ever');
  refuses(g.e, () => g.e.choose('t.begin#o2'), /t\.begin#o2/);
});

test('a check that is also a DOOR and a TAG marks the door tried and counts the habit before it rolls', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK lungs 9 [Force it.] DOOR TAG rank
      PASS
        NARRATOR: Open.
      FAIL
        NARRATOR: Shut.
      LOOP
    * "Leave."
      EXIT
`);
  assert.deepEqual(g.e.state.doorsSeen, { 't.begin#o1': true });
  const ev = g.e.choose('t.begin#o1');
  assert.deepEqual(kindsOf(ev), ['echo', 'notice', 'notice', 'notice', 'check', 'line']);
  assert.deepEqual(g.e.state.doorsTried, { 't.begin#o1': true });
  assert.equal(g.e.state.counters['rank'], 1);
  assert.equal(evalNumber(g.story, g.e.state, special('doors_untried')), 0, 'a door tried and failed is still a door tried');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
  assert.equal(option(g.e, 't.begin#o1').door, true);
});

// ================================================================ habit

const HABIT = `
NODE t.begin
  > move t.room
  CHOICE
    * "Think."
      ROLL reason 3 "Think"
        PASS
          NARRATOR: P.
        FAIL
          NARRATOR: F.
      LOOP
    * "Know."
      ROLL accused 3 "Know"
        PASS
          NARRATOR: P.
        FAIL
          NARRATOR: F.
      LOOP
    * "Leave."
      EXIT
`;

test('habit: every Nth check with a voice, pass or fail, raises its base by one and says so', () => {
  const g = play(HABIT, { attempts: 2 });
  const first = g.e.choose('t.begin#o1');
  assert.equal(g.e.state.attempts['reason'], 1);
  assert.deepEqual(noticesOf(first), []);
  const second = g.e.choose('t.begin#o1');
  assert.deepEqual(noticesOf(second), [{ kind: 'voice', id: 'reason', delta: 1, habit: true }]);
  assert.equal(g.e.state.attempts['reason'] ?? 0, 0, 'the count starts again');
  assert.equal(g.e.state.ratings['reason'], 5);
  assert.equal(checksOf(second)[0]?.rating, 4, 'the roll itself used the rating before it grew');
  assert.deepEqual(kindsOf(second), ['echo', 'check', 'notice', 'line'], 'the voice grows after the roll and before the branch');
});

test('habit never raises a voice above MAX_RATING, though the count still starts again', () => {
  const g = play(HABIT, { attempts: 2 });
  const all: GameEvent[] = [];
  for (let i = 0; i < 10; i++) all.push(...g.e.choose('t.begin#o1'));
  assert.equal(g.e.state.ratings['reason'], 6);
  assert.equal(noticesOf(all).filter((n) => n.kind === 'voice').length, 2);
  assert.equal(g.e.state.attempts['reason'] ?? 0, 0);
  g.e.choose('t.begin#o1');
  assert.equal(g.e.state.attempts['reason'], 1);
});

test('habit does not raise a locked voice', () => {
  const g = play(HABIT, { attempts: 2 });
  const all: GameEvent[] = [];
  for (let i = 0; i < 6; i++) all.push(...g.e.choose('t.begin#o2'));
  assert.equal(g.e.state.ratings['accused'], 0);
  assert.deepEqual(noticesOf(all), []);
  assert.equal(g.e.state.attempts['accused'] ?? 0, 0, 'the count is set back all the same');
  assert.equal(g.e.state.attempts['reason'] ?? 0, 0, 'checks with one voice do not count for another');
});

test('ATTEMPTS_PER_POINT 0 switches habit off', () => {
  const g = play(HABIT, { attempts: 0 });
  const all: GameEvent[] = [];
  for (let i = 0; i < 12; i++) all.push(...g.e.choose('t.begin#o1'));
  assert.equal(g.e.state.ratings['reason'], 4);
  assert.deepEqual(noticesOf(all), []);
});

test('a failed Application records the total it had, so growing from that very attempt reopens it', () => {
  const g = play(CLIMB, { attempts: 1 });
  const ev = g.e.choose('t.begin#o1');
  assert.equal(checksOf(ev)[0]?.rating, 2);
  assert.deepEqual(noticesOf(ev), [{ kind: 'voice', id: 'lungs', delta: 1, habit: true }]);
  assert.deepEqual(memory(g.e, 't.begin', 1, 1), { status: 'locked', bonus: 2 });
  assert.equal(option(g.e, 't.begin#o1').check?.locked, false, 'lungs is 3 now, higher than the 2 recorded');
});

// ================================================================ coincidences

const COINCIDENCES = `
COINCIDENCE IF lit
  TEXT: A lamp passed.

COINCIDENCE
  TEXT: A door opened.
`;

test('matched dice bring a coincidence whose condition holds, once; after that matched dice bring nothing', () => {
  const story = compile(head() + COINCIDENCES + LAB);
  let matchedRolls = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const g = begin(story, 'thinker', seed);
    const texts: string[] = [];
    for (let i = 0; i < 160; i++) {
      if (i === 80) g.e.choose('t.begin#o2'); // the lamp is lit from here on
      const ev = g.e.choose('t.begin#o1');
      const r = checksOf(ev)[0];
      assert.ok(r);
      if (r.matched) matchedRolls++;
      const here = ev.flatMap((e) => (e.t === 'coincidence' ? [e.text] : []));
      if (!r.matched) assert.deepEqual(here, [], 'no coincidence without matched dice');
      if (here.length > 0) {
        assert.deepEqual(kindsOf(ev), ['echo', 'check', 'coincidence', 'line'], 'it comes after the roll and before the branch');
        assert.ok(g.e.state.record.some((e) => e.t === 'coincidence' && e.text === here[0]), 'it is kept on the record');
      }
      texts.push(...here);
      if (i === 79) assert.deepEqual(texts, ['A door opened.'], 'only the one whose condition held, and only once');
    }
    assert.deepEqual(texts, ['A door opened.', 'A lamp passed.']);
    assert.deepEqual(Object.keys(g.e.state.coincidences).sort(), ['coincidence#1', 'coincidence#2']);
  }
  assert.ok(matchedRolls > 100);
});

test('which coincidence comes is drawn with the dice generator, and none comes twice', () => {
  const story = compile(head() + `
COINCIDENCE
  TEXT: First.

COINCIDENCE
  TEXT: Second.

COINCIDENCE
  TEXT: Third.
` + LAB);
  const firsts = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) {
    const g = begin(story, 'thinker', seed);
    const texts: string[] = [];
    for (let i = 0; i < 80; i++) texts.push(...g.e.choose('t.begin#o1').flatMap((e) => (e.t === 'coincidence' ? [e.text] : [])));
    assert.deepEqual([...texts].sort(), ['First.', 'Second.', 'Third.']);
    if (texts[0]) firsts.add(texts[0]);
  }
  assert.ok(firsts.size > 1, 'the first to come is not always the first declared');
});

test('the order after a roll is: check, habit, coincidence, then the branch', () => {
  const story = compile(head({ attempts: 1 }) + COINCIDENCES + LAB);
  const seed = seedWhere(story, 'thinker', (g) => checksOf(g.e.choose('t.begin#o1'))[0]?.matched === true);
  const g = begin(story, 'thinker', seed);
  const ev = g.e.choose('t.begin#o1');
  assert.deepEqual(kindsOf(ev), ['echo', 'check', 'notice', 'coincidence', 'line']);
  assert.deepEqual(ev[2], { t: 'notice', notice: { kind: 'voice', id: 'reason', delta: 1, habit: true } });
  assert.deepEqual(ev[3], { t: 'coincidence', text: 'A door opened.' });
});

test('a story with no coincidences simply has none', () => {
  const g = play(LAB);
  for (let i = 0; i < 60; i++) assert.ok(!g.e.choose('t.begin#o1').some((e) => e.t === 'coincidence'));
  assert.deepEqual(g.e.state.coincidences, {});
});

// ================================================================ exit, return, end

const HALL = `
LOCATION t.hall "The hall"
  ART hall
  ABOUT: A hall.
  ENTER -> t.first IF ready
  ENTER -> t.second
  ENTER -> t.third
  SPOT bench "A bench" -> t.bench
  WAY door "To the room" -> t.back_room

LOCATION t.back_room "The back room"
  ART back_room
  ABOUT: A back room.
  WAY door "To the hall" -> t.hall

NODE t.first
  NARRATOR: First.
  EXIT

NODE t.second
  NARRATOR: Second.
  EXIT

NODE t.third
  NARRATOR: Third.
  EXIT

NODE t.bench
  NARRATOR: Bench.
  > set ready
  EXIT
`;

test('EXIT fires the first ENTER line not yet fired whose condition holds, one per exit, each once', () => {
  const g = play(HALL + `
NODE t.begin
  > move t.hall
  NARRATOR: Begin.
  EXIT
`);
  // The first listed is not ready, so the second fires; its own EXIT then fires the third.
  assert.deepEqual(linesOf(g.ev), ['Begin.', 'Second.', 'Third.']);
  assert.deepEqual(Object.keys(g.e.state.fired).sort(), ['t.hall#e2', 't.hall#e3']);
  assert.equal(g.e.view().mode, 'explore');
  assert.deepEqual(linesOf(g.e.interact('t.hall#s1')), ['Bench.', 'First.']);
  assert.deepEqual(linesOf(g.e.interact('t.hall#s1')), ['Bench.'], 'nothing fires twice');
  assert.equal(g.e.state.fired['t.hall#e1'], true);
});

test('travel moves, says so, and then behaves as an exit: ENTER lines fire there, at most once', () => {
  const g = play(HALL + `
NODE t.begin
  > move t.back_room
  EXIT
`);
  assert.equal(place(g.e).id, 't.back_room');
  const ev = g.e.travel('t.back_room#w1');
  assert.deepEqual(ev[0], { t: 'place', id: 't.hall' });
  assert.deepEqual(linesOf(ev), ['Second.', 'Third.']);
  assert.equal(g.e.state.location, 't.hall');
  assert.equal(g.e.state.at, null);
  assert.deepEqual(g.e.travel('t.hall#w1'), [{ t: 'place', id: 't.back_room' }]);
  assert.deepEqual(g.e.travel('t.back_room#w1'), [{ t: 'place', id: 't.hall' }], 'coming back fires nothing again');
});

test('an ENTER conversation that moves K. on hands over to the ENTER lines of the place he ends in', () => {
  const g = play(HALL + `
LOCATION t.lobby "The lobby"
  ART lobby
  ABOUT: A lobby.
  ENTER -> t.shown_in
  WAY stairs "Upstairs" -> t.hall

NODE t.shown_in
  NARRATOR: Shown in.
  > move t.hall
  EXIT

NODE t.begin
  > move t.back_room
  > move t.lobby
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Shown in.', 'Second.', 'Third.']);
  assert.equal(place(g.e).id, 't.hall');
  assert.deepEqual(Object.keys(g.e.state.fired).sort(), ['t.hall#e2', 't.hall#e3', 't.lobby#e1']);
});

test('move changes the place and says so, but ENTER lines wait for the exit', () => {
  const g = play(HALL + `
NODE t.begin
  > move t.hall
  NARRATOR: Still talking.
  > move t.back_room
  NARRATOR: Moved on.
  EXIT
`);
  assert.deepEqual(g.ev, [
    { t: 'place', id: 't.hall' },
    { t: 'line', who: { kind: 'narrator' }, text: 'Still talking.' },
    { t: 'place', id: 't.back_room' },
    { t: 'line', who: { kind: 'narrator' }, text: 'Moved on.' },
  ]);
  assert.deepEqual(g.e.state.fired, {});
  assert.equal(place(g.e).id, 't.back_room');
});

test('an EXIT with no place set throws an Error that names the node', () => {
  const story = compile(head() + `
NODE t.begin
  NARRATOR: Nowhere.
  -> t.lost

NODE t.lost
  EXIT
`);
  const e = createEngine(story);
  assert.throws(() => e.start({ build: 'thinker', seed: 1, before: [] }), /t\.lost/);
  assert.deepEqual(e.view(), { mode: 'unstarted' }, 'a start that fails leaves no half-started game behind');
});

test('RETURN with nothing to resume behaves as EXIT', () => {
  const g = play(HALL + `
NODE t.begin
  > move t.hall
  -> t.faint
`);
  assert.deepEqual(linesOf(g.ev), ['Faint.', 'Second.', 'Third.']);
  assert.equal(g.e.view().mode, 'explore');
  assert.deepEqual(g.e.state.stack, []);
});

test('END sets the ending, says so last, and stops the game for good', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > give apple
  NARRATOR: Last.
  END walked_out
`);
  assert.deepEqual(g.ev[g.ev.length - 1], { t: 'ending', id: 'walked_out' });
  assert.equal(g.e.state.ending, 'walked_out');
  assert.equal(g.e.state.at, null);
  assert.deepEqual(g.e.view(), { mode: 'ended', ending: 'walked_out' });
  assert.deepEqual(g.e.state.record[g.e.state.record.length - 1], { t: 'ending', id: 'walked_out' });
  refuses(g.e, () => g.e.interact('t.room#s1'), /t\.room#s1/, ENDED);
  refuses(g.e, () => g.e.travel('t.room#w1'), /t\.room#w1/, ENDED);
  refuses(g.e, () => g.e.choose('t.begin#o1'), /t\.begin#o1/, ENDED);
  refuses(g.e, () => g.e.useItem('apple'), /apple/, ENDED);
});

// ================================================================ effects

test('set and unset, give and take, task and done, each with its notice', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > set lit
  > give apple
  > give apple
  > take apple
  > task find_office
  IF lit and has(apple) and task(find_office) and !done(find_office)
    NARRATOR: All true.
  > unset lit
  > take apple
  > done find_office
  IF !lit and !has(apple) and !task(find_office) and done(find_office)
    NARRATOR: All changed.
  > take apple
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['All true.', 'All changed.']);
  assert.deepEqual(g.e.state.flags, {});
  assert.equal(g.e.state.items['apple'] ?? 0, 0, 'taking what is not carried leaves nothing, not less than nothing');
  assert.deepEqual(g.e.state.tasks, { find_office: 'done' });
  assert.deepEqual(noticesOf(g.ev).slice(0, 4), [
    { kind: 'item', id: 'apple', gained: true },
    { kind: 'item', id: 'apple', gained: true },
    { kind: 'item', id: 'apple', gained: false },
    { kind: 'task', id: 'find_office', what: 'opened' },
  ]);
  assert.deepEqual(noticesOf(g.ev).slice(4, 6), [
    { kind: 'item', id: 'apple', gained: false },
    { kind: 'task', id: 'find_office', what: 'done' },
  ]);
});

test('heal never goes above the maximum and hurt never below zero', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > hurt breath 2
  > heal breath 1
  > heal breath 9
  > hurt nerve 9
  EXIT
`);
  assert.equal(g.e.meterMax('breath'), 3);
  assert.equal(g.e.state.meters['breath'], 3);
  assert.equal(g.e.state.meters['nerve'], 0);
  const breath = noticesOf(g.ev).flatMap((n) => (n.kind === 'meter' && n.id === 'breath' ? [n.delta] : []));
  assert.deepEqual(breath.slice(0, 2), [-2, 1]);
  assert.equal(breath.reduce((a, b) => a + b, 0), 0, 'the notices add up to what really changed');
});

const CHAPTERS = `
NODE t.begin
  > move t.room
  CHOICE
    * "Chapter one." ONCE
      > chapter one
      LOOP
    * "Chapter two." ONCE
      > chapter two
      LOOP
    * "Leave."
      EXIT
`;

test('the first chapter of a game brings no point; every chapter after it brings POINTS_PER_CHAPTER', () => {
  const g = play(CHAPTERS, { ppc: 2 });
  assert.equal(evalNumber(g.story, g.e.state, special('month')), 0, 'no month before the first chapter');
  const one = g.e.choose('t.begin#o1');
  assert.deepEqual(one.slice(1), [{ t: 'chapter', id: 'one' }]);
  assert.equal(g.e.state.points, 0);
  assert.equal(g.e.state.chapter, 'one');
  assert.equal(evalNumber(g.story, g.e.state, special('month')), 1);
  const two = g.e.choose('t.begin#o2');
  assert.ok(two.some((e) => e.t === 'chapter' && e.id === 'two'));
  assert.deepEqual(noticesOf(two), [{ kind: 'point' }]);
  assert.equal(g.e.state.points, 2);
  assert.equal(evalNumber(g.story, g.e.state, special('month')), 4);
});

test('"first" means the first one begun, whatever its number', () => {
  const g = play(CHAPTERS, { ppc: 1 });
  assert.deepEqual(noticesOf(g.e.choose('t.begin#o2')), []);
  assert.equal(g.e.state.points, 0);
  assert.deepEqual(noticesOf(g.e.choose('t.begin#o1')), [{ kind: 'point' }]);
  assert.equal(g.e.state.points, 1);
});

test('POINTS_PER_CHAPTER 0 brings nothing and says nothing', () => {
  const g = play(CHAPTERS, { ppc: 0 });
  g.e.choose('t.begin#o1');
  const two = g.e.choose('t.begin#o2');
  assert.deepEqual(noticesOf(two), []);
  assert.equal(g.e.state.points, 0);
});

test('point n gives n points and one notice', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > point 2
  EXIT
`);
  assert.equal(g.e.state.points, 2);
  assert.deepEqual(noticesOf(g.ev), [{ kind: 'point' }]);
});

test('raise changes the base for good: never below zero, above MAX_RATING if the script says so, locked voices too', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > raise reason 5
  > raise lungs -9
  > raise accused 1
  EXIT
`);
  assert.equal(g.e.state.ratings['reason'], 9, 'MAX_RATING limits points and habit, not the script');
  assert.equal(g.e.state.ratings['lungs'], 0);
  assert.equal(g.e.state.ratings['accused'], 1);
  const voices = noticesOf(g.ev).filter((n) => n.kind === 'voice');
  assert.deepEqual(voices[0], { kind: 'voice', id: 'reason', delta: 5, habit: false });
  assert.deepEqual(voices[2], { kind: 'voice', id: 'accused', delta: 1, habit: false });
  assert.equal(g.e.rating('reason'), 9);
});

test('a sound is returned to the caller and is not kept on the record', () => {
  const g = play(`
NODE t.begin
  > move t.room
  NARRATOR: Before.
  > sound lamp
  NARRATOR: After.
  EXIT
`);
  assert.deepEqual(kindsOf(g.ev), ['place', 'line', 'sound', 'line']);
  assert.deepEqual(g.ev[2], { t: 'sound', cue: 'lamp' });
  assert.deepEqual(kindsOf(g.e.state.record), ['place', 'line', 'line']);
});

// ================================================================ meters at zero

const FALL = `
NODE t.begin
  > move t.room
  NARRATOR: One.
  > hurt breath 9
  NARRATOR: Two.
  EXIT
`;

test('a meter brought to zero interrupts after the current op, and RETURN carries on where the story was', () => {
  const g = play(FALL);
  assert.deepEqual(linesOf(g.ev), ['One.', 'Faint.', 'Two.']);
  assert.equal(g.e.state.tally.collapses, 1);
  assert.equal(g.e.state.meters['breath'], 1);
  assert.deepEqual(g.e.state.collapsing, {}, 'above zero again, so no longer collapsing');
  assert.deepEqual(g.e.state.stack, []);
  assert.equal(g.e.state.seen['t.faint'], true);
  assert.equal(g.e.view().mode, 'explore');
});

const SLOW_FAINT = `
NODE t.faint
  NARRATOR: Faint.
  > hurt breath 1
  CHOICE
    * "Get up."
      > heal breath 2
  RETURN
`;

test('while its ZERO node runs a meter is collapsing and cannot interrupt itself; the stack holds the way back', () => {
  const g = play(FALL, {}, 'thinker', 1, SLOW_FAINT);
  assert.deepEqual(linesOf(g.ev), ['One.', 'Faint.']);
  assert.deepEqual(g.e.state.collapsing, { breath: true });
  assert.equal(g.e.state.tally.collapses, 1, 'the hurt inside the ZERO node did not count again');
  assert.equal(g.e.state.at?.node, 't.faint');
  assert.equal(g.e.state.stack.length, 1);
  const back = g.e.state.stack[0];
  assert.ok(back);
  assert.equal(back.node, 't.begin');
  const resumeAt = g.story.nodes['t.begin']?.ops[back.pc];
  assert.deepEqual(resumeAt && resumeAt.op === 'line' ? resumeAt.text : null, 'Two.', 'the position that would have run next');
  assert.deepEqual(linesOf(g.e.choose('t.faint#o1')), ['Two.']);
  assert.deepEqual(g.e.state.collapsing, {});
  assert.deepEqual(g.e.state.stack, []);
});

test('a meter that has recovered can collapse again', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > hurt breath 9
  NARRATOR: Between.
  > hurt breath 9
  NARRATOR: After.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Faint.', 'Between.', 'Faint.', 'After.']);
  assert.equal(g.e.state.tally.collapses, 2);
});

test('a meter left at zero stays collapsing and does not interrupt a second time', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > hurt breath 9
  NARRATOR: Two.
  > hurt breath 1
  NARRATOR: Three.
  EXIT
`, {}, 'thinker', 1, `
NODE t.faint
  NARRATOR: Faint.
  RETURN
`);
  assert.deepEqual(linesOf(g.ev), ['Faint.', 'Two.', 'Three.']);
  assert.equal(g.e.state.tally.collapses, 1);
  assert.deepEqual(g.e.state.collapsing, { breath: true });
  assert.equal(g.e.state.meters['breath'], 0);
});

test('a collapse on the last op before a goto resumes into that goto', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > hurt breath 9
  -> t.next

NODE t.next
  NARRATOR: Next.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['Faint.', 'Next.']);
});

test('a collapse inside the FAIL branch of a chosen check comes back to finish the branch', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK lungs 9 "Climb." FINAL
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Slipping.
        > hurt breath 9
        NARRATOR: Down.
      NARRATOR: Either way.
  NARRATOR: After the choice.
  EXIT
`);
  assert.deepEqual(linesOf(g.e.choose('t.begin#o1')), ['Slipping.', 'Faint.', 'Down.', 'Either way.', 'After the choice.']);
  assert.equal(g.e.state.tally.collapses, 1);
});

test('a ZERO node that goes elsewhere abandons what it interrupted; one that ends in END ends the game', () => {
  const left = play(FALL, {}, 'thinker', 1, `
NODE t.faint
  NARRATOR: Carried off.
  -> t.outside

NODE t.outside
  EXIT
`);
  assert.deepEqual(linesOf(left.ev), ['One.', 'Carried off.']);
  assert.deepEqual(left.e.state.stack, [], 'an exit empties the stack');
  assert.equal(left.e.view().mode, 'explore');

  const over = play(FALL, {}, 'thinker', 1, `
NODE t.faint
  NARRATOR: Carried out.
  END carried_out
`);
  assert.deepEqual(linesOf(over.ev), ['One.', 'Carried out.']);
  assert.deepEqual(over.e.view(), { mode: 'ended', ending: 'carried_out' });
});

test('one collapse inside another: each RETURN goes back to what its own meter interrupted', () => {
  const g = play(`
METER grit "Grit" BASE 2
  ABOUT: Grit.
  ZERO -> t.sink

NODE t.sink
  NARRATOR: Sinking.
  > heal grit 1
  RETURN

NODE t.begin
  > move t.room
  NARRATOR: One.
  > hurt breath 9
  NARRATOR: Two.
  EXIT
`, {}, 'thinker', 1, `
NODE t.faint
  NARRATOR: Fainting.
  > hurt grit 9
  NARRATOR: Coming round.
  > heal breath 1
  RETURN
`);
  assert.deepEqual(linesOf(g.ev), ['One.', 'Fainting.', 'Sinking.', 'Coming round.', 'Two.']);
  assert.equal(g.e.state.tally.collapses, 2);
  assert.deepEqual(g.e.state.collapsing, {});
  assert.deepEqual(g.e.state.stack, []);
});

test('a meter with no ZERO node reaches zero without interrupting anything', () => {
  const g = play(`
NODE t.begin
  > move t.room
  NARRATOR: One.
  > hurt nerve 9
  NARRATOR: Two.
  EXIT
`);
  assert.deepEqual(linesOf(g.ev), ['One.', 'Two.']);
  assert.equal(g.e.state.meters['nerve'], 0);
  assert.deepEqual(g.e.state.stack, []);
});

test('an item whose use empties a meter interrupts a choice and comes back to it', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > give poison
  > give poison
  CHOICE
    * "Leave."
      EXIT
`);
  const ev = g.e.useItem('poison');
  assert.deepEqual(linesOf(ev), ['Faint.']);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1'], 'back at the choice that was open');
  assert.equal(g.e.state.at?.node, 't.begin');
  assert.equal(g.e.state.tally.collapses, 1);
  g.e.choose('t.begin#o1');
  // While looking around there is nothing to come back to: RETURN then behaves as EXIT.
  assert.deepEqual(linesOf(g.e.useItem('poison')), ['Faint.']);
  assert.equal(g.e.view().mode, 'explore');
});

// ================================================================ exploring

const YARD = `
LOCATION t.yard "The yard"
  ART yard_night IF night
  ART yard_fog IF fog
  ART yard
  ABOUT: A yard.
  SPOT gate "The watchman" AS clerk -> t.watch IF night
  SPOT gate "The gate, once" -> t.once ONCE
  SPOT gate "The gate" -> t.gate
  SPOT pump "The pump" -> t.pump
  SPOT lamp "The lamp" -> t.lamp ONCE IF !night
  WAY out "Out" -> t.room
  WAY cellar "The cellar" -> t.room IF fog

NODE t.begin
  > move t.yard
  EXIT

NODE t.watch
  NARRATOR: Watchman.
  EXIT

NODE t.once
  NARRATOR: Once.
  EXIT

NODE t.gate
  NARRATOR: Gate.
  EXIT

NODE t.pump
  NARRATOR: Pump.
  CHOICE
    * "Stay at the pump."
      EXIT
    * "Raise a fog."
      > set fog
      EXIT

NODE t.lamp
  NARRATOR: Lamp.
  > set night
  EXIT
`;

test('looking around: the first art that holds, one spot to an anchor, and only the ways that are open', () => {
  const g = play(YARD);
  const p = place(g.e);
  assert.deepEqual([p.id, p.name, p.about, p.art], ['t.yard', 'The yard', 'A yard.', 'yard']);
  assert.deepEqual(p.spots.map((s) => [s.key, s.anchor, s.label, s.usedBefore]), [
    ['t.yard#s2', 'gate', 'The gate, once', false],
    ['t.yard#s4', 'pump', 'The pump', false],
    ['t.yard#s5', 'lamp', 'The lamp', false],
  ]);
  assert.deepEqual(p.ways, [{ key: 't.yard#w1', anchor: 'out', label: 'Out', to: 't.room' }]);
});

test('a used ONCE spot gives its anchor up to the next; other spots stay and are marked used', () => {
  const g = play(YARD);
  assert.deepEqual(linesOf(g.e.interact('t.yard#s2')), ['Once.']);
  assert.deepEqual(place(g.e).spots.map((s) => s.key), ['t.yard#s3', 't.yard#s4', 't.yard#s5']);
  assert.equal(place(g.e).spots[0]?.usedBefore, false);
  g.e.interact('t.yard#s3');
  assert.equal(place(g.e).spots[0]?.usedBefore, true);
  assert.equal(g.e.state.fired['t.yard#s3'], true, 'every spot used is recorded, not only ONCE ones');
  assert.equal(g.e.state.fired['t.yard#s2'], true);
  refuses(g.e, () => g.e.interact('t.yard#s2'), /t\.yard#s2/);
});

test('conditions decide the art and the anchor: the first listed that holds wins both', () => {
  const g = play(YARD);
  g.e.interact('t.yard#s4');
  g.e.choose('t.pump#o2');
  assert.equal(place(g.e).art, 'yard_fog');
  assert.deepEqual(place(g.e).ways.map((w) => w.key), ['t.yard#w1', 't.yard#w2']);
  g.e.interact('t.yard#s5');
  const p = place(g.e);
  assert.equal(p.art, 'yard_night', 'night and fog both hold; night is listed first');
  assert.deepEqual(p.spots.map((s) => s.key), ['t.yard#s1', 't.yard#s4']);
  assert.equal(p.spots[0]?.character, 'clerk');
  assert.equal(p.spots[1]?.character, undefined);
});

test('interact and travel refuse what is not shown, and anything at all during a choice', () => {
  const g = play(YARD);
  refuses(g.e, () => g.e.interact('t.yard#s1'), /t\.yard#s1/); // its condition is false
  refuses(g.e, () => g.e.interact('t.yard#s3'), /t\.yard#s3/); // shadowed at its anchor
  refuses(g.e, () => g.e.interact('t.yard#s9'), /t\.yard#s9/);
  refuses(g.e, () => g.e.travel('t.yard#w2'), /t\.yard#w2/);
  refuses(g.e, () => g.e.interact('t.yard#w1'), /t\.yard#w1/); // a way is not a spot
  refuses(g.e, () => g.e.choose('t.pump#o1'), /t\.pump#o1/, EXPLORING);
  g.e.interact('t.yard#s4');
  refuses(g.e, () => g.e.interact('t.yard#s4'), /t\.yard#s4/, CHOOSING);
  refuses(g.e, () => g.e.travel('t.yard#w1'), /t\.yard#w1/, CHOOSING);
});

test('before a game is started every play call throws and names the mode', () => {
  const story = compile(head() + YARD);
  const e = createEngine(story);
  refuses(e, () => e.choose('t.pump#o1'), /t\.pump#o1/, UNSTARTED);
  refuses(e, () => e.interact('t.yard#s4'), /t\.yard#s4/, UNSTARTED);
  refuses(e, () => e.travel('t.yard#w1'), /t\.yard#w1/, UNSTARTED);
  refuses(e, () => e.useItem('apple'), /apple/, UNSTARTED);
});

// ================================================================ ratings and meters

test('effective rating: base, plus what is carried (the same thing twice counts once), never below zero', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Lens."
      > give lens
      LOOP
    * "Stone."
      > give stone
      LOOP
    * "Drop the stone."
      > take stone
      LOOP
    * "Leave."
      EXIT
`);
  assert.equal(g.e.rating('reason'), 4);
  g.e.choose('t.begin#o1');
  g.e.choose('t.begin#o1');
  assert.equal(g.e.state.items['lens'], 2);
  assert.equal(g.e.rating('reason'), 5, 'two lenses are one bonus');
  assert.equal(effectiveRating(g.story, g.e.state, 'reason'), 5);
  assert.equal(evalNumber(g.story, g.e.state, { k: 'var', kind: 'voice', id: 'reason' }), 5);
  assert.equal(g.e.ratingParts('reason').reduce((sum, part) => sum + part.n, 0), 5, 'the parts add up to the rating');
  assert.ok(g.e.ratingParts('reason').some((part) => part.n === 4), 'the base is one of the parts');
  g.e.choose('t.begin#o2');
  assert.equal(g.e.rating('reason'), 0, '4 + 1 - 9 stops at zero');
  g.e.choose('t.begin#o3');
  assert.equal(g.e.rating('reason'), 5);
  assert.equal(g.e.state.ratings['reason'], 4, 'none of this touches the base');
});

test('a capped voice is never rated above the current value of its meter', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Badge."
      > give badge
      LOOP
    * "Shaken."
      > hurt nerve 2
      LOOP
    * "Steady."
      > heal nerve 1
      LOOP
    * "Leave."
      EXIT
`);
  assert.equal(g.e.rating('pride'), 3);
  g.e.choose('t.begin#o1');
  assert.equal(g.e.rating('pride'), 3, '3 + 1 from the badge, capped by nerve 3');
  g.e.choose('t.begin#o2');
  assert.equal(g.e.rating('pride'), 1);
  g.e.choose('t.begin#o3');
  assert.equal(g.e.rating('pride'), 2);
  g.e.choose('t.begin#o3');
  g.e.choose('t.begin#o3');
  assert.equal(g.e.state.meters['nerve'], 3);
  assert.equal(g.e.rating('pride'), 3);
  assert.equal(g.e.state.ratings['pride'], 3);
});

test('a flag an item carries reads as set while it is carried and is never stored', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Badge."
      > give badge
      LOOP
    * "No badge."
      > take badge
      LOOP
    * "Seen wearing it." IF wearing_badge
      NARRATOR: Noticed.
      LOOP
    * "Leave."
      EXIT
`);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1', 't.begin#o2', 't.begin#o4']);
  g.e.choose('t.begin#o1');
  assert.ok(keysOf(g.e).includes('t.begin#o3'));
  assert.equal(evalExpr(g.story, g.e.state, flag('wearing_badge')), true);
  assert.deepEqual(g.e.state.flags, {});
  g.e.choose('t.begin#o2');
  assert.ok(!keysOf(g.e).includes('t.begin#o3'));
});

test('a meter maximum is base + its voice + modifiers, never below 1, and the value is clamped when it drops', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Flask."
      > give flask
      > heal breath 9
      LOOP
    * "No flask."
      > take flask
      LOOP
    * "Weight."
      > give weight
      LOOP
    * "Wind him."
      > raise lungs -9
      LOOP
    * "Leave."
      EXIT
`);
  assert.equal(g.e.meterMax('breath'), 3);
  g.e.choose('t.begin#o1');
  assert.equal(g.e.meterMax('breath'), 5);
  assert.equal(g.e.state.meters['breath'], 5);
  g.e.choose('t.begin#o2');
  assert.equal(g.e.meterMax('breath'), 3);
  assert.equal(g.e.state.meters['breath'], 3, 'clamped when the maximum dropped');
  g.e.choose('t.begin#o3');
  assert.equal(g.e.meterMax('nerve'), 1, '3 - 9 is never below 1');
  assert.equal(g.e.state.meters['nerve'], 1);
  assert.equal(g.e.rating('pride'), 1, 'and the voice capped by that meter follows it down');
  g.e.choose('t.begin#o4');
  assert.equal(g.e.meterMax('breath'), 1);
  assert.equal(g.e.state.meters['breath'], 1);
  assert.equal(g.e.state.tally.collapses, 0, 'a clamp is not a collapse');
});

test('a voice that grows gains one for every `per` of its number, and the stage is 1 to 5', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Note it."
      FILE: Noted.
      LOOP
    * "Leave."
      EXIT
`);
  for (let leaves = 0; leaves <= 11; leaves++) {
    const stage = 1 + Math.min(4, Math.floor(leaves / 2));
    assert.equal(g.e.state.file.length, leaves);
    assert.equal(g.e.stage(), stage, `${leaves} leaves`);
    assert.equal(evalNumber(g.story, g.e.state, special('stage')), stage);
    assert.equal(evalNumber(g.story, g.e.state, special('leaves')), leaves);
    assert.equal(g.e.rating('accused'), Math.floor(leaves / 2), 'growth is not held to MAX_RATING or to the stage');
    g.e.choose('t.begin#o1');
  }
  assert.equal(g.e.state.ratings['accused'], 0);
});

// ================================================================ conditions

test('conditions: numbers are true above zero, comparisons at their boundaries, and, or, not', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > add money 3
  > set lit
  EXIT
`);
  const money: Expr = { k: 'var', kind: 'counter', id: 'money' };
  const rank: Expr = { k: 'var', kind: 'counter', id: 'rank' };
  const ev = (e: Expr): boolean => evalExpr(g.story, g.e.state, e);
  assert.equal(ev(num(0)), false);
  assert.equal(ev(num(2)), true);
  assert.equal(ev(money), true);
  assert.equal(ev(rank), false);
  assert.equal(evalNumber(g.story, g.e.state, money), 3);
  assert.equal(evalNumber(g.story, g.e.state, { k: 'var', kind: 'meter', id: 'breath' }), 3);
  const cmp = (op: '<' | '<=' | '>' | '>=' | '==' | '!=', v: number): boolean => ev({ k: 'cmp', op, a: money, b: num(v) });
  assert.deepEqual([cmp('<', 3), cmp('<', 4), cmp('<=', 3), cmp('<=', 2)], [false, true, true, false]);
  assert.deepEqual([cmp('>', 3), cmp('>', 2), cmp('>=', 3), cmp('>=', 4)], [false, true, true, false]);
  assert.deepEqual([cmp('==', 3), cmp('==', 2), cmp('!=', 3), cmp('!=', 2)], [true, false, false, true]);
  assert.equal(ev({ k: 'and', a: flag('lit'), b: rank }), false);
  assert.equal(ev({ k: 'or', a: flag('lit'), b: rank }), true);
  assert.equal(ev({ k: 'not', e: flag('lit') }), false);
  assert.equal(ev({ k: 'not', e: flag('never_set') }), true);
  assert.equal(ev({ k: 'call', fn: 'seen', arg: 't.begin' }), true);
  assert.equal(ev({ k: 'call', fn: 'seen', arg: 't.chair' }), false);
  assert.equal(ev({ k: 'call', fn: 'has', arg: 'apple' }), false);
});

// ================================================================ ideas

const IDEAS = `
IDEA joke "A Joke"
  PROMPT: Suppose it is a joke.
  WHILE: reason -1
  RESULT: It is not a joke.
  AFTER: lungs +1, set knows
  ENTRY: The accused submitted a joke.

IDEA life "My Whole Life"
  PROMPT: Write everything down.
  ENDLESS: yes
  WHILE: reason +1

IDEA plain "A Plain Thought"
  PROMPT: A thought.
  RESULT: Thought through.

IDEA early "An Early Thought"
  PROMPT: A thought taken up first.
  RESULT: Thought through.
  ENTRY: The accused submitted early.

NODE t.begin
  > move t.room
  > offer joke
  > offer life
  > offer plain
  > offer early
  CHOICE
    * "Copy."
      > faircopy
      LOOP
    * "Offer again."
      > offer joke
      > offer life
      > offer plain
      LOOP
    * "New chapters." ONCE
      > chapter one
      > chapter two
      LOOP
    * "Known." IF knows
      LOOP
    * "Leave."
      EXIT
`;

const ideaIs = (g: Game, id: string): string | undefined => g.e.state.ideas[id]?.status;

test('offer makes an idea available and says so; it is then taken up in pencil by the player only', () => {
  const g = play(IDEAS, { slots: 4 });
  assert.deepEqual(noticesOf(g.ev), [
    { kind: 'idea', id: 'joke', what: 'offered' },
    { kind: 'idea', id: 'life', what: 'offered' },
    { kind: 'idea', id: 'plain', what: 'offered' },
    { kind: 'idea', id: 'early', what: 'offered' },
  ]);
  assert.deepEqual(['joke', 'life', 'plain', 'early'].map((id) => ideaIs(g, id)), ['offered', 'offered', 'offered', 'offered']);
  assert.deepEqual(g.e.pencilSlots(), { used: 0, total: 4 });
  assert.equal(g.e.takeUpIdea('joke'), true);
  assert.equal(ideaIs(g, 'joke'), 'mulling');
  assert.equal(g.e.takeUpIdea('joke'), false, 'it is not on offer any more');
  assert.equal(g.e.takeUpIdea('nothing'), false);
  assert.deepEqual(g.e.pencilSlots(), { used: 1, total: 4 });
  assert.equal(g.e.rating('reason'), 3, 'the cost of a paragraph in pencil');
  assert.equal(evalExpr(g.story, g.e.state, { k: 'call', fn: 'mulling', arg: 'joke' }), true);
  assert.equal(evalExpr(g.story, g.e.state, { k: 'call', fn: 'idea', arg: 'joke' }), false);
});

test('pencil slots: endless paragraphs count, a full desk refuses, rubbing one out is free and makes room', () => {
  const g = play(IDEAS, { slots: 2 });
  assert.equal(g.e.takeUpIdea('life'), true);
  assert.equal(g.e.takeUpIdea('plain'), true);
  assert.deepEqual(g.e.pencilSlots(), { used: 2, total: 2 });
  assert.equal(g.e.takeUpIdea('joke'), false);
  assert.equal(ideaIs(g, 'joke'), 'offered');
  assert.equal(g.e.dropIdea('life'), true);
  assert.equal(ideaIs(g, 'life'), 'offered');
  assert.equal(g.e.state.points, 0);
  assert.equal(g.e.dropIdea('life'), false, 'it is not in pencil any more');
  assert.equal(g.e.dropIdea('nothing'), false);
  assert.equal(g.e.takeUpIdea('joke'), true);
  assert.deepEqual(g.e.pencilSlots(), { used: 2, total: 2 });
});

test('a paragraph is fair-copied only by faircopy: never by a chapter, never by waiting', () => {
  const g = play(IDEAS, { slots: 4 });
  g.e.takeUpIdea('joke');
  g.e.choose('t.begin#o3');
  for (let i = 0; i < 30; i++) g.e.choose('t.begin#o2');
  assert.equal(ideaIs(g, 'joke'), 'mulling');
  assert.equal(evalNumber(g.story, g.e.state, special('inked')), 0);
});

test('faircopy inks every pencilled paragraph in order of declaration, files its entry, and leaves endless ones in pencil', () => {
  const g = play(IDEAS, { slots: 4 });
  g.e.takeUpIdea('early');
  g.e.takeUpIdea('life');
  g.e.takeUpIdea('joke');
  g.e.choose('t.begin#o3');
  assert.equal(g.e.rating('reason'), 4, '4 - 1 for the joke + 1 for the life');
  const ev = g.e.choose('t.begin#o1');
  assert.deepEqual(ev.slice(1), [
    { t: 'notice', notice: { kind: 'idea', id: 'joke', what: 'matured' } },
    { t: 'line', who: { kind: 'file' }, text: 'The accused submitted a joke.' },
    { t: 'notice', notice: { kind: 'idea', id: 'early', what: 'matured' } },
    { t: 'line', who: { kind: 'file' }, text: 'The accused submitted early.' },
  ]);
  assert.deepEqual(['joke', 'life', 'plain', 'early'].map((id) => ideaIs(g, id)), ['held', 'mulling', 'offered', 'held']);
  assert.deepEqual(g.e.state.file, [
    { text: 'The accused submitted a joke.', chapter: 'two' },
    { text: 'The accused submitted early.', chapter: 'two' },
  ]);
  assert.equal(evalNumber(g.story, g.e.state, special('inked')), 2);
  assert.deepEqual(g.e.pencilSlots(), { used: 1, total: 4 });
  // In ink: the pencil cost has gone, the lasting effect has come.
  assert.equal(g.e.rating('reason'), 5);
  assert.equal(g.e.rating('lungs'), 3);
  assert.equal(g.e.meterMax('breath'), 4);
  assert.ok(keysOf(g.e).includes('t.begin#o4'), 'the flag an inked paragraph carries reads as set');
  assert.equal(g.e.state.flags['knows'], undefined);
  assert.equal(evalExpr(g.story, g.e.state, { k: 'call', fn: 'idea', arg: 'joke' }), true);
  assert.equal(evalExpr(g.story, g.e.state, { k: 'call', fn: 'mulling', arg: 'joke' }), false);
});

test('ink cannot be withdrawn; an idea with a state is not offered again; a second evening copies nothing new', () => {
  const g = play(IDEAS, { slots: 4 });
  g.e.takeUpIdea('joke');
  g.e.takeUpIdea('life');
  g.e.takeUpIdea('plain');
  const first = g.e.choose('t.begin#o1');
  assert.deepEqual(noticesOf(first), [
    { kind: 'idea', id: 'joke', what: 'matured' },
    { kind: 'idea', id: 'plain', what: 'matured' },
  ]);
  assert.equal(g.e.state.file.length, 1, 'a paragraph with no ENTRY is no leaf');
  assert.equal(g.e.dropIdea('joke'), false);
  assert.equal(ideaIs(g, 'joke'), 'held');
  assert.equal(g.e.dropIdea('early'), false, 'an idea merely on offer is not in pencil');
  const again = g.e.choose('t.begin#o2');
  assert.deepEqual(noticesOf(again), [], 'offered, pencilled and inked alike: offering again does nothing');
  assert.deepEqual(['joke', 'life', 'plain', 'early'].map((id) => ideaIs(g, id)), ['held', 'mulling', 'held', 'offered']);
  const second = g.e.choose('t.begin#o1');
  assert.deepEqual(second.slice(1), []);
  assert.equal(g.e.state.file.length, 1);
  assert.equal(g.e.dropIdea('life'), true);
  assert.equal(g.e.rating('reason'), 4);
});

// ================================================================ points

const POINTS = `
NODE t.begin
  > move t.room
  > point 3
  CHOICE
    * "Beyond."
      > raise lungs 5
      > point 1
      LOOP
    * "Leave."
      EXIT
`;

test('spendPoint needs a point, an unlocked voice and a base below MAX_RATING', () => {
  const g = play(POINTS);
  assert.equal(g.e.spendPoint('accused'), false, 'locked');
  assert.equal(g.e.spendPoint('nobody'), false);
  assert.equal(g.e.state.points, 3);
  assert.equal(g.e.spendPoint('reason'), true);
  assert.equal(g.e.spendPoint('reason'), true);
  assert.deepEqual([g.e.state.ratings['reason'], g.e.state.points], [6, 1]);
  assert.equal(g.e.spendPoint('reason'), false, 'at the ceiling');
  assert.equal(g.e.state.points, 1);
  assert.equal(g.e.spendPoint('pride'), true, 'the cap on a rating is not a ceiling on its base');
  assert.equal(g.e.state.ratings['pride'], 4);
  assert.equal(g.e.rating('pride'), 3);
  assert.equal(g.e.spendPoint('lungs'), false, 'no point left');
  assert.equal(g.e.state.ratings['lungs'], 2);
});

test('a base the script has raised beyond MAX_RATING takes no more points', () => {
  const g = play(POINTS);
  g.e.choose('t.begin#o1');
  assert.equal(g.e.state.ratings['lungs'], 7);
  assert.equal(g.e.spendPoint('lungs'), false);
  assert.equal(g.e.state.points, 4);
});

// ================================================================ the sheet must not strand the player

test('taking up an idea is refused when it would leave the open choice with nothing to pick', () => {
  const g = play(`
IDEA joke "A Joke"
  PROMPT: Suppose.
  RESULT: No.

NODE t.begin
  > move t.room
  > offer joke
  CHOICE
    * "Only while it is not pencilled." IF !mulling(joke)
      NARRATOR: Said.
  EXIT
`);
  const before = serializeState(g.e.state);
  assert.equal(g.e.takeUpIdea('joke'), false);
  assert.equal(serializeState(g.e.state), before);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1']);
  g.e.choose('t.begin#o1');
  assert.equal(g.e.takeUpIdea('joke'), true, 'looking around, nothing is stranded');
});

test('rubbing an idea out is refused when the open choice depends on it', () => {
  const g = play(`
IDEA joke "A Joke"
  PROMPT: Suppose.
  RESULT: No.

NODE t.begin
  > move t.room
  > offer joke
  CHOICE
    * "Go on."
      NARRATOR: On.
  CHOICE
    * "Only while it is pencilled." IF mulling(joke)
      NARRATOR: Said.
    * "Or with the lamp lit." IF mulling(joke) and lit
      > set lit
  EXIT
`);
  assert.equal(g.e.takeUpIdea('joke'), true, 'another option remains, so this is allowed');
  assert.equal(g.e.dropIdea('joke'), true);
  assert.equal(g.e.takeUpIdea('joke'), true);
  g.e.choose('t.begin#o1');
  const before = serializeState(g.e.state);
  assert.equal(g.e.dropIdea('joke'), false);
  assert.equal(serializeState(g.e.state), before);
  assert.equal(g.e.state.ideas['joke']?.status, 'mulling');
});

test('a point is refused when spending it would strand the choice, and allowed when it reopens a locked check', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > point 3
  CHOICE
    * CHECK lungs 9 "Climb."
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Down.
      LOOP
    * "Go on."
      NARRATOR: On.
  CHOICE
    * "Only for the unsure." IF reason < 5
      NARRATOR: Said.
  EXIT
`);
  g.e.choose('t.begin#o1');
  assert.equal(option(g.e, 't.begin#o1').check?.locked, true);
  assert.equal(g.e.spendPoint('lungs'), true);
  assert.equal(option(g.e, 't.begin#o1').check?.locked, false);
  g.e.choose('t.begin#o2');
  const before = serializeState(g.e.state);
  assert.equal(g.e.spendPoint('reason'), false, 'reason 5 would close the only option');
  assert.equal(serializeState(g.e.state), before);
  assert.equal(g.e.spendPoint('pride'), true, 'a point elsewhere strands nobody');
  assert.equal(g.e.state.points, 1);
});

// ================================================================ items

test('useItem does what the item says and uses one up; it refuses what cannot be used', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > give apple
  > give apple
  > give badge
  > hurt breath 2
  CHOICE
    * "Leave."
      EXIT
`);
  const ev = g.e.useItem('apple');
  assert.equal(g.e.state.meters['breath'], 2);
  assert.equal(g.e.state.items['apple'], 1);
  assert.ok(noticesOf(ev).some((n) => n.kind === 'meter' && n.id === 'breath' && n.delta === 1));
  assert.ok(noticesOf(ev).some((n) => n.kind === 'item' && n.id === 'apple' && !n.gained));
  assert.deepEqual(keysOf(g.e), ['t.begin#o1'], 'the choice is still open');
  g.e.choose('t.begin#o1');
  g.e.useItem('apple');
  assert.equal(g.e.state.meters['breath'], 3);
  assert.equal(g.e.state.items['apple'] ?? 0, 0);
  refuses(g.e, () => g.e.useItem('apple'), /apple/); // none left
  refuses(g.e, () => g.e.useItem('badge'), /badge/); // carried, but it has no use
  refuses(g.e, () => g.e.useItem('flask'), /flask/); // not carried
  refuses(g.e, () => g.e.useItem('nothing'), /nothing/);
});

// ================================================================ the record

test('the record keeps every event but sounds, and only the last 400', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * "Again."
      NARRATOR: Again.
      > sound lamp
      > add money 1
      LOOP
    * "Leave."
      EXIT
`);
  const all: GameEvent[] = [...g.ev];
  for (let i = 0; i < 50; i++) all.push(...g.e.choose('t.begin#o1'));
  const kept = all.filter((e) => e.t !== 'sound');
  assert.equal(kept.length, 151);
  assert.deepEqual(g.e.state.record, kept, 'under the limit the record is everything, in order');
  for (let i = 0; i < 150; i++) all.push(...g.e.choose('t.begin#o1'));
  const tail = all.filter((e) => e.t !== 'sound').slice(-400);
  assert.equal(g.e.state.record.length, 400);
  assert.deepEqual(g.e.state.record, tail);
});

// ================================================================ saves

test('a save comes back the same, and the game then plays on exactly as it would have', () => {
  const story = compile(head({ attempts: 3 }) + COINCIDENCES + LAB);
  const a = begin(story, 'thinker', 9);
  for (let i = 0; i < 7; i++) a.e.choose('t.begin#o1');
  const text = serializeState(a.e.state);
  const loaded = loadState(story, text);
  assert.ok(loaded);
  assert.equal(loaded.revised, false);
  assert.deepEqual(loaded.state, a.e.state);
  const b = createEngine(story);
  b.load(loaded.state);
  assert.deepEqual(b.view(), a.e.view(), 'nothing runs on load; the same choice is open');
  for (let i = 0; i < 40; i++) assert.deepEqual(b.choose('t.begin#o1'), a.e.choose('t.begin#o1'));
  assert.deepEqual(b.state, a.e.state);
});

test('a save is plain JSON carrying the format number and the present state shape', () => {
  const g = play(LAB);
  g.e.choose('t.begin#o1');
  const doc = JSON.parse(serializeState(g.e.state)) as Record<string, unknown>;
  assert.ok(Number.isInteger(SAVE_FORMAT) && SAVE_FORMAT >= 2, 'the format was bumped from the first one');
  assert.ok(Object.values(doc).includes(SAVE_FORMAT));
  const state = (typeof doc['state'] === 'object' && doc['state'] !== null ? doc['state'] : doc) as Record<string, unknown>;
  assert.ok('attempts' in state && 'coincidences' in state);
  for (const gone of ['xp', 'clock', 'extraSlots']) assert.ok(!(gone in state), `${gone} is not part of a state any more`);
});

/** A valid save with one thing about its state changed. */
function doctored(text: string, change: (state: Record<string, unknown>, doc: Record<string, unknown>) => void): string {
  const doc = JSON.parse(text) as Record<string, unknown>;
  const state = (typeof doc['state'] === 'object' && doc['state'] !== null ? doc['state'] : doc) as Record<string, unknown>;
  change(state, doc);
  return JSON.stringify(doc);
}

test('loadState gives null for anything that is not a save, and never throws', () => {
  const story = compile(head() + LAB);
  for (const junk of ['', ' ', 'not json', 'null', 'true', '42', '"text"', '[]', '{}', '{"format":1}', `{"format":${SAVE_FORMAT}}`, `{"format":${SAVE_FORMAT},"state":null}`, `{"format":${SAVE_FORMAT},"state":[]}`, `{"format":${SAVE_FORMAT},"state":7}`, `{"format":${SAVE_FORMAT},"state":{}}`, '{"state":{}}']) {
    assert.equal(loadState(story, junk), null, `input ${JSON.stringify(junk)}`);
  }
});

test('a save from another format is refused', () => {
  const story = compile(head() + LAB);
  const g = begin(story);
  const text = serializeState(g.e.state);
  const withFormat = (n: unknown): string =>
    doctored(text, (_state, doc) => {
      for (const key of Object.keys(doc)) if (doc[key] === SAVE_FORMAT) doc[key] = n;
    });
  assert.ok(loadState(story, withFormat(SAVE_FORMAT)), 'the helper leaves a good save good');
  assert.equal(loadState(story, withFormat(SAVE_FORMAT - 1)), null);
  assert.equal(loadState(story, withFormat(SAVE_FORMAT + 1)), null);
  assert.equal(loadState(story, withFormat(String(SAVE_FORMAT))), null);
  // The old shape: experience, a clock, bought slots, and no habit counts.
  const old = doctored(text, (state, doc) => {
    for (const key of Object.keys(doc)) if (doc[key] === SAVE_FORMAT) doc[key] = SAVE_FORMAT - 1;
    delete state['attempts'];
    delete state['coincidences'];
    state['xp'] = 40;
    state['clock'] = 600;
    state['extraSlots'] = 1;
  });
  assert.equal(loadState(story, old), null);
});

test('a doctored save is refused or made safe: whatever loads can be viewed, played and saved', () => {
  const story = compile(head() + COINCIDENCES + LAB);
  const g = begin(story);
  g.e.choose('t.begin#o1');
  const text = serializeState(g.e.state);
  const changes: Record<string, (s: Record<string, unknown>) => void> = {
    'a position past the end of the node': (s) => void (s['at'] = { node: 't.begin', pc: 9999 }),
    'a position in a node that does not exist': (s) => void (s['at'] = { node: 'no.such', pc: 0 }),
    'a position that is not a choice': (s) => void (s['at'] = { node: 't.begin', pc: 0 }),
    'a negative position': (s) => void (s['at'] = { node: 't.begin', pc: -1 }),
    'a position that is text': (s) => void (s['at'] = 'here'),
    'a rating that is text': (s) => void (s['ratings'] = { reason: 'six', pride: 3, lungs: 2, accused: 0, doorkeeper: 0 }),
    'an enormous rating': (s) => void (s['ratings'] = { reason: 1e308, pride: 3, lungs: 2, accused: 0, doorkeeper: 0 }),
    'a negative rating': (s) => void (s['ratings'] = { reason: -4, pride: 3, lungs: 2, accused: 0, doorkeeper: 0 }),
    'no ratings': (s) => void (s['ratings'] = {}),
    'a negative meter': (s) => void (s['meters'] = { breath: -5, nerve: 3 }),
    'a meter above its maximum': (s) => void (s['meters'] = { breath: 500, nerve: 3 }),
    'a negative counter': (s) => void (s['counters'] = { money: -9 }),
    'a generator that is text': (s) => void (s['rng'] = 'x'),
    'flags that are null': (s) => void (s['flags'] = null),
    'a record that is text': (s) => void (s['record'] = 'x'),
    'a record of nonsense': (s) => void (s['record'] = [1, null, { t: 'bogus' }]),
    'a leaf that is not a leaf': (s) => void (s['file'] = [{ text: 5 }, 7]),
    'a place that does not exist': (s) => void (s['location'] = 'no.where'),
    'an idea in an unknown state': (s) => void (s['ideas'] = { joke: { status: 'bogus' } }),
    'a stack of nonsense': (s) => void (s['stack'] = [{ node: 'x', pc: -1 }, 3]),
    'negative points': (s) => void (s['points'] = -3),
    'points that are not a number': (s) => void (s['points'] = null),
    'an ending that does not exist': (s) => void (s['ending'] = 'no_such_ending'),
    'a tally of text': (s) => void (s['tally'] = { lines: 'many' }),
    'attempts that are text': (s) => void (s['attempts'] = 'often'),
    'coincidences as a list': (s) => void (s['coincidences'] = [1, 2]),
    'checks of nonsense': (s) => void (s['checks'] = { 't.begin#c1': { status: 'won', bonus: 'lots' } }),
    'an extra unknown field': (s) => void (s['xp'] = 12),
  };
  for (const [what, change] of Object.entries(changes)) {
    let result: ReturnType<typeof loadState> = null;
    assert.doesNotThrow(() => void (result = loadState(story, doctored(text, change))), what);
    const loaded = result as ReturnType<typeof loadState>;
    if (loaded === null) continue;
    const s = loaded.state;
    for (const voice of Object.keys(story.voices)) {
      const n = s.ratings[voice];
      assert.ok(typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e6, `${what}: rating of ${voice} is ${String(n)}`);
    }
    for (const meter of Object.keys(story.meters)) {
      const n = s.meters[meter];
      assert.ok(typeof n === 'number' && n >= 0, `${what}: meter ${meter} is ${String(n)}`);
    }
    assert.ok(typeof s.points === 'number' && s.points >= 0, `${what}: points are ${String(s.points)}`);
    assert.ok(typeof s.rng === 'number' && Number.isFinite(s.rng), `${what}: the generator`);
    assert.ok(s.location === null || s.location in story.locations, `${what}: the place`);
    assert.ok(s.ending === null || s.ending in story.endings, `${what}: the ending`);
    const e = createEngine(story);
    assert.doesNotThrow(() => {
      e.load(s);
      const v = e.view();
      for (const voice of Object.keys(story.voices)) e.rating(voice);
      for (const meter of Object.keys(story.meters)) assert.ok((s.meters[meter] ?? 0) <= e.meterMax(meter), `${what}: meter ${meter} above its maximum`);
      if (v.mode === 'choice') {
        const first = v.options.find((o) => !o.check?.locked);
        assert.ok(first, `${what}: a choice with nothing to pick`);
        e.choose(first.key);
      } else if (v.mode === 'explore') {
        const spot = v.place.spots[0];
        if (spot) e.interact(spot.key);
      }
      assert.ok(loadState(story, serializeState(e.state)), `${what}: what was loaded cannot be saved again`);
    }, what);
  }
});

const REVISION = `
NODE t.begin
  > move t.room
  > add money 4
  > set lit
  NARRATOR: Talking.
  CHOICE
    * "Go on." IF lit
      NARRATOR: On.
  EXIT
`;

test('a save from a rewritten script drops the conversation and leaves the player looking around', () => {
  const a = compile(head() + REVISION);
  const b = compile(head() + REVISION.replace('Talking.', 'Talking, revised.'));
  assert.notEqual(a.version, b.version);
  const g = begin(a);
  assert.equal(g.e.view().mode, 'choice');
  const text = serializeState(g.e.state);
  assert.equal(loadState(a, text)?.revised, false);
  const loaded = loadState(b, text);
  assert.ok(loaded);
  assert.equal(loaded.revised, true);
  assert.equal(loaded.state.at, null);
  assert.deepEqual(loaded.state.stack, []);
  assert.equal(loaded.state.location, 't.room');
  assert.equal(loaded.state.counters['money'], 4, 'what K. has is kept');
  assert.equal(loaded.state.flags['lit'], true);
  const e = createEngine(b);
  e.load(loaded.state);
  assert.equal(place(e).id, 't.room');
  assert.deepEqual(linesOf(e.interact('t.room#s1')), ['A chair.']);
  // Saved again it belongs to the new script: it is not "revised" a second time.
  assert.equal(loadState(b, serializeState(e.state))?.revised, false);
});

test('a save from a rewritten script whose place is gone, or that had no place yet, cannot be resumed', () => {
  const body = `
LOCATION t.attic "The attic"
  ART attic
  ABOUT: An attic.
  SPOT beam "A beam" -> t.chair

NODE t.begin
  CHOICE
    * "Go up."
      > move t.attic
      EXIT
`;
  const a = compile(head() + body);
  const gone = compile(head() + `
NODE t.begin
  CHOICE
    * "Go up."
      > move t.room
      EXIT
`);
  const g = begin(a);
  const nowhere = serializeState(g.e.state);
  assert.equal(g.e.state.location, null);
  assert.equal(loadState(gone, nowhere), null, 'mid-conversation with no place to look around');
  g.e.choose('t.begin#o1');
  const inAttic = serializeState(g.e.state);
  assert.ok(loadState(a, inAttic));
  assert.equal(loadState(gone, inAttic), null, 'the attic is not in the new script');
});

test('load replaces the state and runs nothing', () => {
  const story = compile(head() + HUB);
  const a = begin(story);
  a.e.choose('t.begin#o3');
  const saved = loadState(story, serializeState(a.e.state));
  assert.ok(saved);
  const b = begin(story, 'walker', 5);
  b.e.load(saved.state);
  assert.deepEqual(b.e.state, a.e.state);
  assert.deepEqual(keysOf(b.e), ['t.begin#o1', 't.begin#o2', 't.begin#o4']);
  assert.equal(b.e.state.tally.lines, a.e.state.tally.lines);
});

// ================================================================ determinism

/** Plays a story by its own lights: a little generator of the test's picks what to do. */
function wander(story: Story, build: string, seed: number, steps: number): GameEvent[][] {
  const e = createEngine(story);
  const log: GameEvent[][] = [e.start({ build, seed, before: [] })];
  let r = 12345;
  const pick = (n: number): number => {
    r = (Math.imul(r, 1103515245) + 12345) >>> 0;
    return (r >>> 8) % n;
  };
  for (let i = 0; i < steps; i++) {
    const v = e.view();
    if (v.mode === 'choice') {
      const open = v.options.filter((o) => !o.check?.locked);
      const o = open[pick(open.length)];
      if (!o) assert.fail('a choice was open with nothing to pick');
      log.push(e.choose(o.key));
    } else if (v.mode === 'explore') {
      const acts = [...v.place.spots.map((s) => () => e.interact(s.key)), ...v.place.ways.map((w) => () => e.travel(w.key))];
      const act = acts[pick(acts.length)];
      if (!act) assert.fail(`nothing to do in ${v.place.id}`);
      log.push(act());
    } else break;
  }
  return log;
}

test('the same story, the same new game and the same calls give the same events', () => {
  const story = fixture();
  for (const seed of [1, 2, 3]) {
    assert.deepEqual(wander(story, 'thinker', seed, 120), wander(story, 'thinker', seed, 120));
  }
});

test('a different seed rolls different dice', () => {
  const story = compile(head() + LAB);
  const dice = (seed: number): string => {
    const g = begin(story, 'thinker', seed);
    let out = '';
    for (let i = 0; i < 30; i++) out += checksOf(g.e.choose('t.begin#o1'))[0]?.dice.join('') ?? '';
    return out;
  };
  assert.equal(dice(4), dice(4));
  assert.equal(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(dice)).size, 8);
});

test('nothing in a game reads the wall clock or Math.random', () => {
  const story = fixture();
  const expected = wander(story, 'walker', 6, 150);
  const random = Math.random;
  const now = Date.now;
  let touched = 0;
  Math.random = () => {
    touched++;
    return random();
  };
  Date.now = () => {
    touched++;
    return now();
  };
  try {
    assert.deepEqual(wander(story, 'walker', 6, 150), expected);
    playThrough(story, { seed: 3, policy: 'random' });
  } finally {
    Math.random = random;
    Date.now = now;
  }
  assert.equal(touched, 0);
});

// ================================================================ the fixture, walked by hand

test('the fixture opens as written: chapter, place, purse, apple, task, then the lines its gates allow', () => {
  const story = fixture();
  const thinker = begin(story, 'thinker');
  assert.deepEqual(kindsOf(thinker.ev), ['chapter', 'place', 'notice', 'notice', 'notice', 'line', 'line', 'line']);
  assert.deepEqual(thinker.e.state.counters['money'], 5);
  const p = place(thinker.e);
  assert.deepEqual([p.id, p.art], ['test.corridor', 'corridor']);
  assert.deepEqual(p.spots.map((s) => [s.key, s.character]), [
    ['test.corridor#s1', 'clerk'],
    ['test.corridor#s2', undefined],
    ['test.corridor#s3', undefined],
  ]);
  assert.deepEqual(p.ways, []);
  // The walker has less reason and more lungs: neither voice speaks.
  assert.equal(linesOf(begin(story, 'walker').ev).length, 1);
  // A returning player gets the extra line.
  assert.equal(linesOf(begin(story, 'thinker', 1, ['walked_out']).ev).length, 4);
  assert.equal(linesOf(begin(story, 'thinker', 1, ['carried_out']).ev).length, 3);
});

test('the fixture: a door left untried raises the Doorkeeper, who then speaks', () => {
  const g = begin(fixture(), 'thinker');
  const hello = g.e.interact('test.corridor#s1');
  assert.equal(linesOf(hello).length, 1);
  assert.deepEqual(keysOf(g.e), [1, 2, 3, 4, 5, 6, 7].map((n) => `test.clerk#o${n}`));
  assert.deepEqual(g.e.state.doorsSeen, { 'test.clerk#o5': true });
  assert.equal(g.e.rating('doorkeeper'), 1);
  const leave = g.e.choose('test.clerk#o7');
  assert.equal(linesOf(leave).length, 1, 'the Doorkeeper line, gated at 1');
  assert.equal(place(g.e).spots[0]?.usedBefore, true);
});

test('the fixture: through the door, into chapter two with a point, and out by the first ending', () => {
  const g = begin(fixture(), 'thinker');
  g.e.interact('test.corridor#s1');
  const through = g.e.choose('test.clerk#o5');
  // The Accused is rated 0 with an empty file, so its line at [1] stays unsaid.
  assert.deepEqual(kindsOf(through), ['echo', 'line', 'notice', 'place', 'chapter', 'notice', 'line']);
  assert.deepEqual(g.e.state.doorsTried, { 'test.clerk#o5': true });
  assert.equal(g.e.rating('doorkeeper'), 0);
  assert.equal(g.e.state.tasks['find_office'], 'done');
  assert.equal(g.e.state.points, 1);
  assert.equal(g.e.state.chapter, 'two');
  assert.equal(g.e.state.fired['test.office#e1'], true);
  assert.deepEqual(place(g.e).ways.map((w) => w.to), ['test.corridor']);
  g.e.interact('test.office#s1');
  assert.deepEqual(keysOf(g.e), ['test.desk#o2', 'test.desk#o3', 'test.desk#o4', 'test.desk#o5']);
  const out = g.e.choose('test.desk#o4');
  assert.deepEqual(out[out.length - 1], { t: 'ending', id: 'walked_out' });
  assert.equal(g.e.state.file.length, 0, 'stage 1 still: the file notes nothing');
  assert.deepEqual(g.e.view(), { mode: 'ended', ending: 'walked_out' });
});

test('the fixture: an idea pencilled in the corridor is inked at the desk and filed', () => {
  const g = begin(fixture(), 'thinker');
  g.e.interact('test.corridor#s1');
  g.e.choose('test.clerk#o2');
  assert.equal(g.e.takeUpIdea('all_a_joke'), true);
  assert.equal(g.e.rating('reason'), 3);
  assert.ok(!keysOf(g.e).includes('test.clerk#o2'));
  g.e.choose('test.clerk#o5');
  g.e.interact('test.office#s1');
  assert.ok(keysOf(g.e).includes('test.desk#o1'));
  const ev = g.e.choose('test.desk#o1');
  assert.deepEqual(noticesOf(ev), [{ kind: 'idea', id: 'all_a_joke', what: 'matured' }]);
  assert.equal(g.e.state.file.length, 1);
  assert.equal(g.e.rating('reason'), 4);
  assert.equal(g.e.meterMax('nerve'), 4);
  assert.equal(g.e.rating('pride'), 3, '3 + 1 in ink, but nerve stands at 3');
  assert.equal(g.e.rating('accused'), 0, 'one leaf is not yet two');
});

// ================================================================ the bot

test('the bot plays the fixture to an ending, the same way every time for the same seed', () => {
  const story = fixture();
  for (const policy of ['explorer', 'random'] as const) {
    const run = playThrough(story, { seed: 4, policy });
    assert.equal(run.stopped, 'ended', run.error ?? '');
    assert.ok(run.ending !== null && run.ending in story.endings);
    assert.equal(run.error, null);
    assert.ok(run.steps > 0 && run.lines > 0);
    assert.deepEqual(playThrough(story, { seed: 4, policy }), run);
  }
  assert.equal(playThrough(story, { seed: 1, policy: 'random', build: 'walker' }).build, 'walker');
});

test('a run stopped by the step limit says so', () => {
  const run = playThrough(fixture(), { seed: 2, policy: 'random', maxSteps: 1 });
  assert.equal(run.stopped, 'step-limit');
  assert.equal(run.ending, null);
});

test('a sweep accounts for every run and reaches both endings of the fixture', () => {
  const story = fixture();
  const report = sweep(story, { runs: 200 });
  assert.equal(report.runs, 200);
  assert.equal(report.finished + report.stuck.length + report.errored.length + report.stepLimit.length, 200);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stuck, []);
  assert.deepEqual(Object.keys(report.endings).sort(), ['carried_out', 'walked_out']);
  assert.equal(Object.values(report.endings).reduce((a, b) => a + b, 0), report.finished);
  assert.ok((report.endings['walked_out'] ?? 0) > 0);
  // Under habit the fixture's second ending is rare for a bot (lungs grow with every second
  // breath), so a sweep this short need not see it; whichever it is, the list must agree with the counts.
  assert.deepEqual(report.endingsNeverReached, Object.keys(report.endings).filter((id) => report.endings[id] === 0));
  assert.deepEqual(report.nodesNeverEntered.filter((id) => id !== 'test.faint'), []);
  assert.deepEqual(report.locationsNeverVisited, []);
});

test('the fixture can be played to its second ending by a player who only stands and breathes', () => {
  const story = fixture();
  let reached = 0;
  for (let seed = 1; seed <= 3000 && reached === 0; seed++) {
    const g = begin(story, 'thinker', seed);
    for (let i = 0; i < 60 && g.e.view().mode === 'explore'; i++) g.e.interact('test.corridor#s3');
    const v = g.e.view();
    if (v.mode !== 'ended') continue;
    assert.equal(v.ending, 'carried_out');
    assert.ok(g.e.state.tally.collapses >= 3, 'three faints: nerve 3, 2 and then 1');
    reached = seed;
  }
  assert.ok(reached > 0, 'no seed up to 3000 was carried out');
});

test('the bot places the points it is given, so a path that needs a higher rating is reached', () => {
  const story = compile(head() + `
NODE t.begin
  > move t.room
  CHOICE
    * "Through." IF reason >= 5 or lungs >= 3
      END walked_out
    * "Wait."
      > point 1
      LOOP
`);
  for (const policy of ['explorer', 'random'] as const) {
    const run = playThrough(story, { seed: 2, policy, maxSteps: 2000 });
    assert.equal(run.stopped, 'ended', `${policy}: ${run.error ?? run.stopped}`);
  }
});

test('the bot takes up ideas when it has a free pencil slot, so a path that needs one in pencil is reached', () => {
  const story = compile(head() + `
IDEA joke "A Joke"
  PROMPT: Suppose.
  RESULT: No.

NODE t.begin
  > move t.room
  > offer joke
  CHOICE
    * "Through." IF mulling(joke)
      END walked_out
    * "Wait."
      NARRATOR: Waiting.
      LOOP
`);
  for (const policy of ['explorer', 'random'] as const) {
    const run = playThrough(story, { seed: 2, policy, maxSteps: 2000 });
    assert.equal(run.stopped, 'ended', `${policy}: ${run.error ?? run.stopped}`);
  }
});

// ================================================================ further meetings of two rules

test('an item used at a choice that it closes sends the story on to what follows the choice', () => {
  // Documents silent: only the sheet calls are forbidden to close a choice. An item's use
  // returns events, so the engine lets the story run on; that is kept.
  const g = play(`
ITEM key "A key"
  ABOUT: A key.
  USE: add money 1

NODE t.begin
  > move t.room
  > give key
  CHOICE
    * "Only for the penniless." IF money < 1
      NARRATOR: Said.
  NARRATOR: After the choice.
  EXIT
`);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1']);
  assert.deepEqual(linesOf(g.e.useItem('key')), ['After the choice.']);
  assert.equal(g.e.view().mode, 'explore');
});

test('a save made in the middle of a collapse keeps the way back', () => {
  const story = compile(head({}, SLOW_FAINT) + FALL);
  const a = begin(story);
  assert.equal(a.e.state.stack.length, 1);
  const loaded = loadState(story, serializeState(a.e.state));
  assert.ok(loaded);
  assert.deepEqual(loaded.state, a.e.state);
  const b = createEngine(story);
  b.load(loaded.state);
  assert.deepEqual(linesOf(b.choose('t.faint#o1')), ['Two.']);
  assert.equal(b.view().mode, 'explore');
});

test('a save from a rewritten script made in the middle of a collapse drops the way back too', () => {
  const a = compile(head({}, SLOW_FAINT) + FALL);
  const b = compile(head({}, SLOW_FAINT) + FALL.replace('Two.', 'Two, revised.'));
  const g = begin(a);
  const loaded = loadState(b, serializeState(g.e.state));
  assert.ok(loaded);
  assert.deepEqual([loaded.revised, loaded.state.at, loaded.state.stack], [true, null, []]);
  const e = createEngine(b);
  e.load(loaded.state);
  assert.equal(place(e).id, 't.room');
});

test('a finished game loads as finished, whatever has happened to the script since', () => {
  const body = `
NODE t.begin
  > move t.room
  NARRATOR: Last.
  END walked_out
`;
  const a = compile(head() + body);
  const b = compile(head() + body.replace('Last.', 'Last, revised.'));
  const text = serializeState(begin(a).e.state);
  for (const story of [a, b]) {
    const loaded = loadState(story, text);
    assert.ok(loaded);
    const e = createEngine(story);
    e.load(loaded.state);
    assert.deepEqual(e.view(), { mode: 'ended', ending: 'walked_out' });
  }
});

test('the cap applies wherever a rating is read: gates, checks, conditions and the parts shown', () => {
  const g = play(`
NODE t.begin
  > move t.room
  > give badge
  > hurt nerve 1
  PRIDE [3]: Not said.
  PRIDE [<3]: Said under the cap.
  IF pride >= 3
    NARRATOR: Not reached.
  CHOICE
    * CHECK pride 3 "Stand on rank."
      MOD +1 IF wearing_badge "He wears a badge"
      PASS
        NARRATOR: Sir.
      FAIL
        NARRATOR: No.
    * "Leave."
      NARRATOR: Left.
  EXIT
`);
  // Base 3, +1 for the badge, but nerve holds 2.
  assert.deepEqual(linesOf(g.ev), ['Said under the cap.']);
  assert.equal(g.e.rating('pride'), 2);
  assert.equal(g.e.ratingParts('pride').reduce((sum, part) => sum + part.n, 0), 2, 'the parts still add up');
  const view = option(g.e, 't.begin#o1').check;
  assert.deepEqual([view?.rating, view?.chance], [2, brute(3, 3)]);
  const r = checksOf(g.e.choose('t.begin#o1'))[0];
  assert.ok(r);
  assert.deepEqual([r.rating, r.total], [2, 2 + 1 + r.dice[0]]);
});

test('with one pencil slot the second paragraph waits, even behind an endless one', () => {
  // (The parser refuses PENCIL_SLOTS 0, so one is the least there can be.)
  const g = play(IDEAS, { slots: 1 });
  assert.equal(g.e.takeUpIdea('life'), true);
  assert.deepEqual(g.e.pencilSlots(), { used: 1, total: 1 });
  assert.equal(g.e.takeUpIdea('plain'), false);
  assert.equal(ideaIs(g, 'plain'), 'offered');
  g.e.choose('t.begin#o1');
  assert.equal(ideaIs(g, 'life'), 'mulling', 'an evening at the desk does not finish an endless paragraph');
  assert.equal(g.e.takeUpIdea('plain'), false, 'and so it still fills the only slot');
});

test('checks rolled and checks chosen with the same voice count towards the same habit', () => {
  const g = play(`
NODE t.begin
  > move t.room
  CHOICE
    * CHECK reason 9 "Work it out."
      PASS
        NARRATOR: Yes.
      FAIL
        NARRATOR: No.
      LOOP
    * "Think."
      ROLL reason 3 "Think"
        PASS
          NARRATOR: P.
        FAIL
          NARRATOR: F.
      LOOP
    * "Leave."
      EXIT
`, { attempts: 2 });
  g.e.choose('t.begin#o2');
  const ev = g.e.choose('t.begin#o1');
  assert.deepEqual(noticesOf(ev), [{ kind: 'voice', id: 'reason', delta: 1, habit: true }]);
  assert.equal(g.e.state.ratings['reason'], 5);
});

test('the sheet is closed before a game starts and after it ends', () => {
  const story = compile(head() + `
NODE t.begin
  > move t.room
  > point 1
  CHOICE
    * "End it."
      END walked_out
`);
  const e = createEngine(story);
  assert.equal(e.spendPoint('reason'), false);
  e.start({ build: 'thinker', seed: 1, before: [] });
  e.choose('t.begin#o1');
  const before = serializeState(e.state);
  assert.equal(e.spendPoint('reason'), false);
  assert.equal(e.takeUpIdea('nothing'), false);
  assert.equal(serializeState(e.state), before);
});

test('an item that empties two meters at once runs both ZERO nodes, in the order the meters fell, and comes back', () => {
  // Documents silent on the order; the engine takes them in the order of the effects, which is kept.
  const g = play(`
METER grit "Grit" BASE 2
  ABOUT: Grit.
  ZERO -> t.sink

ITEM blow "A blow"
  ABOUT: A blow.
  USE: hurt breath 9, hurt grit 9

NODE t.sink
  NARRATOR: Sinking.
  > heal grit 1
  RETURN

NODE t.begin
  > move t.room
  > give blow
  CHOICE
    * "Leave."
      EXIT
`);
  assert.deepEqual(linesOf(g.e.useItem('blow')), ['Faint.', 'Sinking.']);
  assert.equal(g.e.state.tally.collapses, 2);
  assert.deepEqual(g.e.state.collapsing, {});
  assert.deepEqual(g.e.state.stack, []);
  assert.deepEqual(keysOf(g.e), ['t.begin#o1']);
});
