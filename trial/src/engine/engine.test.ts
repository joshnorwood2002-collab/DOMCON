// The engine, rule by rule: how a game starts, how a node runs, what each
// effect does, what happens when a meter empties, how checks are rolled and
// remembered, how choosing and looking around work, what the record keeps,
// and what happens to calls that make no sense. Each test builds the few
// lines of story it needs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Engine, GameEvent, Story } from '../contracts.ts';
import { createEngine } from './engine.ts';
import { rollDie, seedRng } from './rng.ts';
import { successChance } from './rules.ts';
import { cloneState } from './save.ts';
import type { Stmt, StorySpec } from './testkit.ts';
import { adding, brief, check, choice, dice, end, exit, fx, go, labels, lines, loop, makeStory, opt, pick, ret, roll, say, says, seedFor, use, walk, when } from './testkit.ts';

/** Starts a game with the default build. */
function begin(story: Story, seed = 1): { engine: Engine; events: GameEvent[] } {
  const engine = createEngine(story);
  const events = engine.start({ seed, before: [], build: Object.keys(story.builds)[0] ?? 'plain' });
  return { engine, events };
}

/** A story whose opening runs the given statements in a hall with one idle spot, and then leaves K. looking around. */
function opening(stmts: readonly Stmt[], spec: Partial<StorySpec> = {}): Story {
  return makeStory({
    ...spec,
    locations: { 'a.hall': { spots: ['a.idle'] }, ...spec.locations },
    nodes: { 'a.begin': [fx('move a.hall'), ...stmts, exit()], 'a.idle': [say('Nothing happens.'), exit()], ...spec.nodes },
  });
}

/** Asserts that the call throws with a message matching every pattern, and that it leaves the state exactly as it was. */
function refuses(engine: Engine, call: () => unknown, ...patterns: RegExp[]): void {
  const before = cloneState(engine.state);
  const same = engine.state;
  assert.throws(call, (error: unknown) => {
    assert.ok(error instanceof Error);
    for (const pattern of patterns) assert.match(error.message, pattern);
    return true;
  });
  assert.equal(engine.state, same);
  assert.deepEqual(engine.state, before);
}

// ================================================================ starting

const cast = makeStory({
  rules: { customPoints: 6, customMin: 1, customMax: 5 },
  // `habit` is a locked voice in a group that can be chosen; `accused` is in a group that cannot.
  voices: { reason: { group: 'head' }, pride: { group: 'head' }, lungs: { group: 'body' }, habit: { group: 'body', locked: true }, accused: { group: 'attic', locked: true } },
  meters: { breath: { base: 1, voice: 'lungs' }, nerve: { base: 3 } },
  builds: { thinker: { reason: 4, pride: 3, lungs: 2, habit: 1, accused: 0 } },
  locations: { 'a.hall': { spots: ['a.idle'] } },
  nodes: { 'a.begin': [fx('move a.hall'), say('It begins.'), exit()], 'a.idle': [say('Nothing.'), exit()] },
});

test('before a game is started there is nothing to see or do', () => {
  const engine = createEngine(cast);
  assert.deepEqual(engine.view(), { mode: 'unstarted' });
  assert.equal(engine.story, cast);
  refuses(engine, () => engine.choose('a.begin#0'), /a\.begin#0/, /no game has been started/);
  assert.equal(engine.spendPoint('reason'), false);
});

test('start with a build: ratings from the build, meters full, dice seeded, and the opening run', () => {
  const engine = createEngine(cast);
  const events = engine.start({ seed: 11, before: ['walked_out'], build: 'thinker' });
  assert.deepEqual(brief(events), ['place a.hall', 'line It begins.']);
  const s = engine.state;
  assert.deepEqual(s.ratings, { reason: 4, pride: 3, lungs: 2, habit: 1, accused: 0 });
  assert.deepEqual(s.meters, { breath: 3, nerve: 3 });
  assert.equal(s.rng, seedRng(11));
  assert.deepEqual(s.before, ['walked_out']);
  assert.equal(s.story, cast.version);
  assert.deepEqual(s.seen, { 'a.begin': true });
  assert.equal(s.location, 'a.hall');
  assert.equal(s.at, null);
  assert.equal(engine.view().mode, 'explore');
});

test('start with a hand-made character: each voice gets its group, locked voices nothing, the signature one more', () => {
  const engine = createEngine(cast);
  engine.start({ seed: 1, before: [], groups: { head: 2, body: 4 }, signature: 'pride' });
  // habit sits in the body group, which is given 4, and still starts at nothing.
  assert.deepEqual(engine.state.ratings, { reason: 2, pride: 3, lungs: 4, habit: 0, accused: 0 });
  assert.deepEqual(engine.state.meters, { breath: 5, nerve: 3 });
});

test('a hand-made character that breaks the rules is refused, and nothing changes', () => {
  const engine = createEngine(cast);
  const custom = (groups: Record<string, number>, signature: string) => () => engine.start({ seed: 1, before: [], groups, signature });
  refuses(engine, custom({ head: 0, body: 6 }, 'pride'), /head/, /from 1 to 5/);
  refuses(engine, custom({ head: 1, body: 6 }, 'pride'), /body/, /from 1 to 5/);
  refuses(engine, custom({ head: 2, body: 3 }, 'pride'), /5 points/, /exactly 6/);
  refuses(engine, custom({ head: 3, body: 4 }, 'pride'), /7 points/);
  refuses(engine, custom({ head: 2, body: 4 }, 'accused'), /accused/, /locked/);
  refuses(engine, custom({ head: 2, body: 4 }, 'habit'), /habit/, /locked/);
  refuses(engine, custom({ head: 2, body: 4 }, 'nobody'), /nobody/);
  refuses(engine, custom({ head: 5 }, 'pride'), /body/);
  refuses(engine, custom({ head: 2.5, body: 3.5 }, 'pride'), /whole number/);
  refuses(engine, custom({ head: 2, body: 3, attic: 1 }, 'pride'), /attic/);
  refuses(engine, custom({ head: 2, body: 4, cellar: 1 }, 'pride'), /cellar/);
  refuses(engine, () => engine.start({ seed: 1, before: [], build: 'nobody' }), /nobody/);
  assert.deepEqual(engine.view(), { mode: 'unstarted' });
});

test('a start that is refused leaves the game in progress alone; one that is accepted replaces it', () => {
  const engine = createEngine(cast);
  engine.start({ seed: 1, before: [], build: 'thinker' });
  use(engine, 'a.idle');
  refuses(engine, () => engine.start({ seed: 2, before: [], build: 'nobody' }), /nobody/);
  assert.equal(engine.state.tally.lines, 2);
  engine.start({ seed: 2, before: [], build: 'thinker' });
  assert.equal(engine.state.tally.lines, 1);
  assert.equal(engine.state.rng, seedRng(2));
});

// ================================================================ running: lines

test('lines: gates, speakers, the tally, the clock and the file', () => {
  const story = opening(
    [
      fx('clock 09:00'),
      says('reason', 'Three is enough.', { min: 3 }),
      says('reason', 'Four is wanted.', { min: 4 }),
      says('lungs', 'Below four.', { below: 4 }),
      says('lungs', 'Below three.', { below: 3 }),
      says('reason', 'A voice with no gate.'),
      says('clerk', 'Yes?'),
      says('k', 'So it would seem.'),
      fx('chapter one'),
      says('file', 'The accused was present.'),
    ],
    { characters: ['clerk'], chapters: { one: 1 }, rules: { secondsPerLine: 20 } },
  );
  const { engine, events } = begin(story);
  assert.deepEqual(lines(events), ['Three is enough.', 'Below four.', 'A voice with no gate.', 'Yes?', 'So it would seem.', 'The accused was present.']);
  const shown = events.filter((e) => e.t === 'line');
  assert.deepEqual(shown[0], { t: 'line', who: { kind: 'voice', id: 'reason' }, text: 'Three is enough.', gate: { voice: 'reason', threshold: 3, below: false } });
  assert.deepEqual(shown[1], { t: 'line', who: { kind: 'voice', id: 'lungs' }, text: 'Below four.', gate: { voice: 'lungs', threshold: 4, below: true } });
  assert.deepEqual(shown[2], { t: 'line', who: { kind: 'voice', id: 'reason' }, text: 'A voice with no gate.' });
  assert.deepEqual(shown[3]?.who, { kind: 'character', id: 'clerk' });
  assert.deepEqual(shown[4]?.who, { kind: 'k' });
  assert.deepEqual(shown[5]?.who, { kind: 'file' });
  // Only the lines that were shown count, and only they take time.
  assert.equal(engine.state.tally.lines, 6);
  assert.equal(engine.state.clock, 9 * 3600 + 6 * 20);
  assert.deepEqual(engine.state.file, [{ text: 'The accused was present.', chapter: 'one' }]);
});

test('a gate uses the effective rating, not the base', () => {
  const story = opening([fx('give badge'), says('reason', 'With the badge.', { min: 4 }), says('reason', 'Not below four any more.', { below: 4 })], {
    items: { badge: { bonus: 'reason +1' } },
  });
  assert.deepEqual(lines(begin(story).events), ['With the badge.']);
});

test('the clock goes round at midnight', () => {
  const { engine } = begin(opening([fx('clock 23:59'), say('one'), say('two'), say('three'), say('four')]));
  assert.equal(engine.state.clock, 20);
});

// ================================================================ running: branches and jumps

test('IF and ELSE take the right branch, and going to a node marks it seen', () => {
  const story = opening([fx('set dark'), when('dark', [say('dark')], [say('light')]), when('nothing', [say('wrong')], [say('else')]), when('nothing', [say('wrong')]), go('a.next')], {
    nodes: { 'a.next': [say('next'), exit()], 'a.never': [say('never'), exit()] },
  });
  const { engine, events } = begin(story);
  assert.deepEqual(lines(events), ['dark', 'else', 'next']);
  assert.deepEqual(engine.state.seen, { 'a.begin': true, 'a.next': true });
});

test('a script that never needs the player is stopped rather than left to hang', () => {
  const story = makeStory({ nodes: { 'a.begin': [go('a.other')], 'a.other': [go('a.begin')] } });
  const engine = createEngine(story);
  refuses(engine, () => engine.start({ seed: 1, before: [], build: 'plain' }), /without ever needing the player/);
});

test('a node that runs off its end, or goes nowhere, is reported by name', () => {
  const off = createEngine(makeStory({ nodes: { 'a.begin': [say('and then')] } }));
  refuses(off, () => off.start({ seed: 1, before: [], build: 'plain' }), /a\.begin/, /runs off its end/);
  const lost = createEngine(makeStory({ nodes: { 'a.begin': [go('a.nowhere')] } }));
  refuses(lost, () => lost.start({ seed: 1, before: [], build: 'plain' }), /a\.nowhere/);
});

// ================================================================ running: choices

test('a choice offers what its conditions allow, and ONCE options go when picked', () => {
  const story = opening([go('a.hub')], {
    nodes: {
      'a.hub': [
        choice(
          opt('Once', [say('once'), loop()], { once: true }),
          opt('Hidden', [say('found'), loop()], { if: 'secret' }),
          opt('Reveal', [fx('set secret'), loop()], { if: '!secret' }),
          opt('[Leave]', [exit()]),
        ),
      ],
    },
  });
  const { engine } = begin(story);
  assert.equal(engine.view().mode, 'choice');
  assert.deepEqual(engine.state.at, { node: 'a.hub', pc: 0 });
  assert.deepEqual(labels(engine), ['Once', 'Reveal', 'Leave']);
  assert.deepEqual(brief(pick(engine, 'Once')), ['echo Once', 'line once']);
  assert.deepEqual(labels(engine), ['Reveal', 'Leave']);
  pick(engine, 'Reveal');
  assert.deepEqual(labels(engine), ['Hidden', 'Leave']);
  // An option that is not ONCE stays, and says it has been picked before.
  pick(engine, 'Hidden');
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.deepEqual(
    view.options.map((o) => [o.label, o.chosenBefore, o.action]),
    [
      ['Hidden', true, false],
      ['Leave', false, true],
    ],
  );
  assert.equal(view.place?.id, 'a.hall');
});

test('an option that goes nowhere, and a choice with nothing left, both carry on after the choice', () => {
  const story = opening([go('a.hub')], {
    nodes: { 'a.hub': [choice(opt('Yes', [say('good')]), opt('Only once', [say('picked'), loop()], { once: true })), say('after the choice'), exit()] },
  });
  const one = begin(story).engine;
  assert.deepEqual(lines(pick(one, 'Yes')), ['good', 'after the choice']);
  assert.equal(one.view().mode, 'explore');

  const spent = opening([go('a.hub')], {
    nodes: { 'a.hub': [choice(opt('Only once', [say('picked'), loop()], { once: true })), say('after the choice'), exit()] },
  });
  const two = begin(spent).engine;
  // Looping back finds nothing on offer, so the story does not wait there.
  assert.deepEqual(lines(pick(two, 'Only once')), ['picked', 'after the choice']);
  assert.equal(two.view().mode, 'explore');
  assert.equal(two.state.at, null);
});

test('a choice with nothing on offer at all is passed straight through', () => {
  const story = opening([choice(opt('Never', [say('wrong')], { if: 'nothing' })), say('straight through')]);
  assert.deepEqual(lines(begin(story).events), ['straight through']);
});

test('doors on offer are noted as seen; a door picked is tried; a door not on offer is neither', () => {
  const story = opening([go('a.hub')], {
    nodes: {
      'a.hub': [
        choice(
          opt('[The door]', [say('it opens'), loop()], { door: true }),
          opt('[The other door]', [loop()], { door: true, if: 'nothing' }),
          opt('[Wait]', [loop()]),
          opt('[Leave]', [exit()]),
        ),
      ],
    },
  });
  const { engine } = begin(story);
  assert.deepEqual(engine.state.doorsSeen, { 'a.hub#0': true });
  assert.deepEqual(engine.state.doorsTried, {});
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.deepEqual(
    view.options.map((o) => o.door),
    [true, false, false],
  );
  pick(engine, 'Wait');
  assert.deepEqual(engine.state.doorsTried, {});
  pick(engine, 'The door');
  assert.deepEqual(engine.state.doorsTried, { 'a.hub#0': true });
  assert.deepEqual(engine.state.doorsSeen, { 'a.hub#0': true });
});

test('doors_untried and doors_tried count, and a voice can grow on them', () => {
  const story = opening([go('a.hub')], {
    voices: { reason: {}, doorkeeper: { locked: true, grows: 'doors_untried / 1' } },
    builds: { plain: { reason: 3, doorkeeper: 0 } },
    nodes: {
      'a.hub': [
        choice(
          opt('[A]', [loop()], { door: true, once: true }),
          opt('[B]', [loop()], { door: true, once: true }),
          opt('Count', [when('doors_untried >= 2', [say('two untried')]), when('doors_tried >= 1', [say('one tried')]), loop()]),
          opt('[Leave]', [exit()]),
        ),
      ],
    },
  });
  const { engine } = begin(story);
  assert.equal(engine.rating('doorkeeper'), 2);
  assert.deepEqual(lines(pick(engine, 'Count')), ['two untried']);
  pick(engine, 'A');
  assert.equal(engine.rating('doorkeeper'), 1);
  assert.deepEqual(lines(pick(engine, 'Count')), ['one tried']);
});

// ================================================================ running: leaving, ENTER lines, endings

test('EXIT: the first ENTER line that has not fired and may fire does; each fires once', () => {
  const story = makeStory({
    locations: { 'a.hall': { enter: ['a.first', ['a.second', 'ready'], 'a.third'], spots: ['a.idle', 'a.ready'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), say('begin'), exit()],
      'a.first': [say('first'), exit()],
      'a.second': [say('second'), exit()],
      'a.third': [say('third'), exit()],
      'a.idle': [say('idle'), exit()],
      'a.ready': [fx('set ready'), exit()],
    },
  });
  const { engine, events } = begin(story);
  // Each conversation ends with EXIT, which looks at the ENTER lines again.
  assert.deepEqual(lines(events), ['begin', 'first', 'third']);
  assert.deepEqual(engine.state.fired, { 'a.hall#0': true, 'a.hall#2': true });
  assert.deepEqual(engine.state.seen, { 'a.begin': true, 'a.first': true, 'a.third': true });
  assert.deepEqual(lines(use(engine, 'a.idle')), ['idle']);
  assert.deepEqual(lines(use(engine, 'a.ready')), ['second']);
  assert.deepEqual(lines(use(engine, 'a.idle')), ['idle']);
  assert.equal(engine.state.at, null);
  assert.deepEqual(engine.state.stack, []);
});

test('a move in the middle of a conversation changes the place without firing its ENTER lines', () => {
  const story = makeStory({
    locations: { 'a.hall': { enter: ['a.hall_enter'], spots: ['a.idle'] }, 'b.room': { enter: ['b.room_enter'], spots: ['a.idle'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), say('in the hall'), fx('move b.room'), say('in the room'), exit()],
      'a.hall_enter': [say('the hall speaks'), exit()],
      'b.room_enter': [say('the room speaks'), exit()],
      'a.idle': [exit()],
    },
  });
  const { engine, events } = begin(story);
  assert.deepEqual(brief(events), ['place a.hall', 'line in the hall', 'place b.room', 'line in the room', 'line the room speaks']);
  assert.equal(engine.state.location, 'b.room');
});

test('an EXIT before K. is anywhere is a script bug, reported with the node that did it', () => {
  const engine = createEngine(makeStory({ nodes: { 'a.begin': [say('too soon'), exit()] } }));
  refuses(engine, () => engine.start({ seed: 1, before: [], build: 'plain' }), /a\.begin/, /move/);
  assert.deepEqual(engine.view(), { mode: 'unstarted' });
});

test('RETURN with nothing to return to behaves as EXIT', () => {
  const story = makeStory({
    locations: { 'a.hall': { enter: ['a.greeting'], spots: ['a.idle'] } },
    nodes: { 'a.begin': [fx('move a.hall'), ret()], 'a.greeting': [say('greeting'), exit()], 'a.idle': [exit()] },
  });
  const { engine, events } = begin(story);
  assert.deepEqual(lines(events), ['greeting']);
  assert.equal(engine.view().mode, 'explore');
});

test('END sets the ending, says so, and stops for good', () => {
  const story = opening([go('a.hub')], {
    endings: ['like_a_dog'],
    items: { apple: { use: 'set ate' } },
    nodes: { 'a.hub': [fx('give apple'), choice(opt('Finish', [say('last line'), end('like_a_dog'), say('never')])), exit()] },
  });
  const { engine } = begin(story);
  const events = pick(engine, 'Finish');
  assert.deepEqual(brief(events), ['echo Finish', 'line last line', 'ending like_a_dog']);
  assert.equal(engine.state.ending, 'like_a_dog');
  assert.equal(engine.state.at, null);
  assert.deepEqual(engine.view(), { mode: 'ended', ending: 'like_a_dog' });
  refuses(engine, () => engine.choose('a.hub#0'), /a\.hub#0/, /ended/);
  refuses(engine, () => engine.interact('a.hall#0'), /a\.hall#0/, /ended/);
  refuses(engine, () => engine.travel('a.hall#1'), /a\.hall#1/, /ended/);
  refuses(engine, () => engine.useItem('apple'), /apple/, /ended/);
  assert.equal(engine.spendPoint('reason'), false);
  assert.equal(engine.takeUpIdea('anything'), false);
});

// ================================================================ effects

test('set and unset', () => {
  const { engine } = begin(opening([fx('set a'), fx('set b'), fx('unset a'), fx('unset never_set')]));
  assert.deepEqual(engine.state.flags, { b: true });
});

test('counters go up and down and never below zero', () => {
  const { engine, events } = begin(opening([fx('add money 5'), fx('add money -8'), fx('add money -1'), fx('add money 2')], { counters: ['money'] }));
  // The notices say what actually changed: -8 from 5 is -5, and -1 from 0 is nothing.
  assert.deepEqual(brief(events).slice(1), ['counter money +5', 'counter money -5', 'counter money +2']);
  assert.equal(engine.state.counters['money'], 2);
});

test('a hidden counter is counted without the player being told', () => {
  const { engine, events } = begin(
    opening([fx('add visits 2'), fx('add money 2'), fx('add defiance 1'), go('a.hub')], {
      counters: { visits: 'hidden', money: 'purse', defiance: 'conduct' },
      nodes: { 'a.hub': [choice(opt('Again', [exit()], { tag: 'visits' }))] },
    }),
  );
  assert.deepEqual(brief(events).slice(1), ['counter money +2', 'counter defiance +1']);
  assert.deepEqual(brief(pick(engine, 'Again')), ['echo Again']);
  assert.deepEqual(engine.state.counters, { visits: 3, money: 2, defiance: 1 });
});

test('hurt and heal: never below zero, never above the maximum', () => {
  const { engine, events } = begin(
    opening([fx('heal breath 1'), fx('hurt breath 2'), fx('heal breath 9'), fx('hurt nerve 9'), fx('hurt nerve 1')], {
      meters: { breath: { base: 1, voice: 'lungs' }, nerve: { base: 2 } },
    }),
  );
  assert.deepEqual(brief(events).slice(1), ['meter breath -2', 'meter breath +2', 'meter nerve -2']);
  assert.deepEqual(engine.state.meters, { breath: 4, nerve: 0 });
  assert.equal(engine.meterMax('breath'), 4);
  // A meter with no ZERO node just sits at zero.
  assert.equal(engine.state.tally.collapses, 0);
});

test('xp: a point each time a multiple of xpPerPoint is crossed', () => {
  const { engine, events } = begin(opening([fx('xp 30'), fx('xp 90'), fx('xp 30'), fx('xp 0')], { rules: { xpPerPoint: 50 } }));
  // 30, then 120 (crossing 50 and 100), then 150 (crossing 150).
  assert.deepEqual(brief(events).slice(1), ['xp 30', 'xp 90', 'point', 'point', 'xp 30', 'point']);
  assert.equal(engine.state.xp, 150);
  assert.equal(engine.state.points, 3);
});

test('give and take', () => {
  const { engine, events } = begin(opening([fx('give apple'), fx('give apple'), fx('take apple'), fx('take apple'), fx('take apple'), fx('give badge')], { items: { apple: {}, badge: {} } }));
  assert.deepEqual(brief(events).slice(1), ['item apple gained', 'item apple gained', 'item apple lost', 'item apple lost', 'item badge gained']);
  assert.deepEqual(engine.state.items, { badge: 1 });
});

test('offer makes an idea available once; offering one that already has a state does nothing', () => {
  const story = opening([fx('offer joke'), fx('offer joke'), go('a.hub')], {
    ideas: { joke: { minutes: 10 } },
    nodes: { 'a.hub': [choice(opt('Again', [fx('offer joke'), loop()]), opt('Leave', [exit()]))] },
  });
  const { engine, events } = begin(story);
  assert.deepEqual(brief(events).slice(1), ['idea joke offered']);
  assert.deepEqual(engine.state.ideas, { joke: { status: 'offered', left: 0 } });
  assert.equal(engine.takeUpIdea('joke'), true);
  assert.deepEqual(brief(pick(engine, 'Again')), ['echo Again']);
  assert.equal(engine.state.ideas['joke']?.status, 'mulling');
});

test('task and done', () => {
  const { engine, events } = begin(
    opening([fx('task find'), fx('task find'), fx('done find'), fx('done find'), fx('task find'), fx('done other')], { tasks: ['find', 'other'] }),
  );
  // Opening twice, closing twice and reopening a closed task do nothing; a task closed unopened is closed quietly.
  assert.deepEqual(brief(events).slice(1), ['task find opened', 'task find done']);
  assert.deepEqual(engine.state.tasks, { find: 'done', other: 'done' });
});

test('raise changes the base rating for good, never below zero, and says so', () => {
  const { engine, events } = begin(opening([fx('raise reason 2'), fx('raise lungs -9'), fx('raise lungs -1')]));
  assert.deepEqual(brief(events).slice(1), ['voice reason +2', 'voice lungs -3']);
  assert.deepEqual(engine.state.ratings, { reason: 5, lungs: 0 });
});

test('a raise may go past the ceiling that applies to points', () => {
  const { engine } = begin(opening([fx('raise reason 9')], { rules: { maxRating: 8 } }));
  assert.equal(engine.state.ratings['reason'], 12);
});

test('clock sets the time of day in seconds', () => {
  const { engine } = begin(opening([fx('clock 09:30')]));
  assert.equal(engine.state.clock, 9 * 3600 + 30 * 60);
});

test('a sound is reported when it happens and is not kept in the record', () => {
  const { engine, events } = begin(opening([say('before'), fx('sound door_slam'), say('after')]));
  assert.deepEqual(brief(events), ['place a.hall', 'line before', 'sound door_slam', 'line after']);
  assert.deepEqual(brief(engine.state.record), ['place a.hall', 'line before', 'line after']);
});

test('chapter: the title card, ideas being turned over mature, endless ones do not, and familiarity is awarded', () => {
  const story = opening([fx('offer joke'), fx('offer account'), fx('offer later')], {
    rules: { xpPerChapter: 10, xpPerIdea: 15, xpPerPoint: 1000 },
    ideas: { joke: { minutes: 600 }, account: { endless: true }, later: { minutes: 600 } },
    chapters: { one: 1, two: 7 },
    locations: { 'a.hall': { spots: ['a.turn'] } },
    nodes: { 'a.turn': [fx('chapter two'), exit()] },
  });
  const { engine } = begin(story);
  assert.equal(engine.takeUpIdea('joke'), true);
  assert.equal(engine.takeUpIdea('account'), true);
  const events = use(engine, 'a.turn');
  assert.deepEqual(brief(events), ['chapter two', 'idea joke matured', 'xp 15', 'xp 10']);
  assert.equal(engine.state.chapter, 'two');
  assert.deepEqual(engine.state.ideas, {
    joke: { status: 'held', left: 0 },
    account: { status: 'mulling', left: 0 },
    later: { status: 'offered', left: 0 },
  });
  assert.equal(engine.state.xp, 25);
});

// ================================================================ meters at zero

const stairs = (extra: Partial<StorySpec> = {}): Story =>
  makeStory({
    meters: { breath: { base: 0, voice: 'lungs', zero: 'a.faint' } },
    locations: { 'a.hall': { spots: ['a.stairs', 'a.hub', 'a.rest'] } },
    ...extra,
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.stairs': [say('up'), fx('hurt breath 3'), say('resumed'), exit()],
      'a.hub': [choice(opt('Run', [fx('hurt breath 9'), say('after the run'), loop()]), opt('Leave', [exit()]))],
      'a.rest': [fx('heal breath 9'), exit()],
      'a.faint': [say('down'), fx('hurt breath 1'), choice(opt('[Get up]', [fx('heal breath 1')]), opt('[Stay down]', [])), ret()],
      ...extra.nodes,
    },
  });

test('a meter emptied interrupts with its ZERO node, and RETURN carries on where the story was', () => {
  const { engine } = begin(stairs());
  const events = use(engine, 'a.stairs');
  // The hurt inside the ZERO node finds the meter already collapsing and does not interrupt again.
  assert.deepEqual(brief(events), ['line up', 'meter breath -3', 'line down']);
  assert.deepEqual(engine.state.collapsing, { breath: true });
  assert.deepEqual(engine.state.stack, [{ node: 'a.stairs', pc: 2 }]);
  assert.equal(engine.state.tally.collapses, 1);
  assert.equal(engine.state.seen['a.faint'], true);
  assert.equal(engine.state.at?.node, 'a.faint');

  assert.deepEqual(brief(pick(engine, 'Get up')), ['echo Get up', 'meter breath +1', 'line resumed']);
  // Above zero again: it can collapse another time.
  assert.deepEqual(engine.state.collapsing, {});
  assert.deepEqual(engine.state.stack, []);
  assert.equal(engine.view().mode, 'explore');
});

test('a meter left at zero stays collapsing and does not interrupt again until it has been above zero', () => {
  const { engine } = begin(stairs());
  use(engine, 'a.stairs');
  assert.deepEqual(lines(pick(engine, 'Stay down')), ['resumed']);
  assert.deepEqual(engine.state.collapsing, { breath: true });
  // Still at zero: more hurt changes nothing and interrupts nothing.
  assert.deepEqual(lines(use(engine, 'a.stairs')), ['up', 'resumed']);
  assert.equal(engine.state.tally.collapses, 1);
  use(engine, 'a.rest');
  assert.deepEqual(engine.state.collapsing, {});
  assert.deepEqual(lines(use(engine, 'a.stairs')), ['up', 'down']);
  assert.equal(engine.state.tally.collapses, 2);
});

test('inside an option the interrupted position is simply the next op: the option carries on afterwards', () => {
  const { engine } = begin(stairs());
  use(engine, 'a.hub');
  assert.deepEqual(brief(pick(engine, 'Run')), ['echo Run', 'meter breath -3', 'line down']);
  // RETURN finishes the option's body and its LOOP offers the hub again.
  assert.deepEqual(lines(pick(engine, 'Get up')), ['after the run']);
  assert.deepEqual(engine.state.at, { node: 'a.hub', pc: 0 });
  assert.deepEqual(labels(engine), ['Run', 'Leave']);
});

test('inside a roll outcome too', () => {
  const story = stairs({
    nodes: {
      'a.stairs': [roll('lungs', 30, 'Climb', { pass: [say('made it')], fail: [say('slipping'), fx('hurt breath 3'), say('after the fall')] }), say('either way'), exit()],
    },
  });
  const { engine } = begin(story, seedFor(adding(7)));
  assert.deepEqual(lines(use(engine, 'a.stairs')), ['slipping', 'down']);
  assert.deepEqual(lines(pick(engine, 'Get up')), ['after the fall', 'either way']);
});

test('a ZERO node may end the game or go elsewhere instead of returning', () => {
  const story = stairs({ endings: ['carried_out'], nodes: { 'a.faint': [say('down'), end('carried_out')] } });
  const { engine } = begin(story);
  assert.deepEqual(brief(use(engine, 'a.stairs')), ['line up', 'meter breath -3', 'line down', 'ending carried_out']);
  assert.deepEqual(engine.state.stack, []);

  const elsewhere = stairs({ nodes: { 'a.faint': [say('down'), go('a.rest')] } });
  const other = begin(elsewhere).engine;
  // The conversation ends in a.rest; what was interrupted is forgotten with it.
  assert.deepEqual(lines(use(other, 'a.stairs')), ['up', 'down']);
  assert.deepEqual(other.state.stack, []);
  assert.equal(other.view().mode, 'explore');
});

test('a ZERO node that keeps collapsing other meters in a circle is stopped', () => {
  const story = makeStory({
    meters: { a: { base: 1, zero: 'a.a_zero' }, b: { base: 1, zero: 'a.b_zero' } },
    locations: { 'a.hall': { spots: ['a.go'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.go': [fx('hurt a 1'), exit()],
      // Each heals itself and empties the other, for ever.
      'a.a_zero': [fx('heal a 1'), fx('hurt b 1'), ret()],
      'a.b_zero': [fx('heal b 1'), fx('hurt a 1'), ret()],
    },
  });
  const { engine } = begin(story);
  refuses(engine, () => use(engine, 'a.go'), /round in circles|without ever needing/);
});

// ================================================================ checks

const desk = (difficulty: number, extra: Parameters<typeof check>[3] = {}): Story =>
  opening([go('a.hub')], {
    rules: { xpPerCheck: 5, xpPerPoint: 1000 },
    counters: ['rank'],
    nodes: {
      'a.hub': [
        choice(
          check('Stand up when you speak to me.', 'reason', difficulty, {
            mods: [
              [1, 'dressed', 'You are properly dressed'],
              [-2, 'hungry', 'They have eaten your breakfast'],
            ],
            pass: [say('passed')],
            fail: [say('failed')],
            after: [say('either way'), loop()],
            ...extra,
          }),
          opt('Dress', [fx('set dressed'), loop()]),
          opt('Starve', [fx('set hungry'), loop()]),
          opt('Study', [fx('raise reason 1'), loop()]),
          opt('[Leave]', [exit()]),
        ),
      ],
    },
  });

const STAND = 'Stand up when you speak to me.';

test('a check: two dice from the state, plus the rating, plus the modifiers that apply, against the difficulty', () => {
  const seed = seedFor(dice(3, 4));
  const { engine } = begin(desk(10), seed);
  pick(engine, 'Dress');
  const events = pick(engine, STAND);
  assert.deepEqual(brief(events), ['echo Stand up when you speak to me.', 'check a.hub#0 pass', 'xp 5', 'line passed', 'line either way']);
  const event = events[1];
  assert.ok(event?.t === 'check');
  assert.deepEqual(event.result, {
    key: 'a.hub#0',
    voice: 'reason',
    title: STAND,
    difficulty: 10,
    dice: [3, 4],
    rating: 3,
    mods: [{ reason: 'You are properly dressed', n: 1 }],
    total: 11,
    success: true,
    critical: 'none',
    final: false,
    forced: false,
  });
  assert.equal(engine.state.tally.checksPassed, 1);
  assert.equal(engine.state.tally.checksFailed, 0);
  assert.equal(engine.state.xp, 5);
  assert.deepEqual(engine.state.checks, { 'a.hub#0': { status: 'passed', bonus: 4 } });
  // The generator's state moved on by exactly two dice and is kept in the state.
  const first = rollDie(seedRng(seed));
  assert.equal(engine.state.rng, rollDie(first.state).state);
});

test('a total that just reaches the difficulty passes; one short fails', () => {
  const reaches = begin(desk(10), seedFor(adding(7))).engine; // 7 + 3 = 10
  assert.deepEqual(lines(pick(reaches, STAND)), ['passed', 'either way']);
  const short = begin(desk(10), seedFor(adding(6))).engine; // 6 + 3 = 9
  assert.deepEqual(lines(pick(short, STAND)), ['failed', 'either way']);
  assert.equal(short.state.tally.checksFailed, 1);
  assert.equal(short.state.xp, 5); // familiarity for the attempt, pass or fail
});

test('a penalty that applies counts against the roll', () => {
  const { engine } = begin(desk(10), seedFor(adding(8))); // 8 + 3 - 2 = 9
  pick(engine, 'Starve');
  const events = pick(engine, STAND);
  const event = events[1];
  assert.ok(event?.t === 'check');
  assert.equal(event.result.total, 9);
  assert.equal(event.result.success, false);
  assert.deepEqual(event.result.mods, [{ reason: 'They have eaten your breakfast', n: -2 }]);
});

test('two ones always fail and two sixes always succeed, whatever the numbers say', () => {
  const ones = begin(desk(2), seedFor(dice(1, 1))).engine; // 2 + 3 = 5, well over 2
  const failed = pick(ones, STAND)[1];
  assert.ok(failed?.t === 'check');
  assert.equal(failed.result.total, 5);
  assert.equal(failed.result.success, false);
  assert.equal(failed.result.critical, 'ones');

  const sixes = begin(desk(40), seedFor(dice(6, 6))).engine; // 12 + 3 = 15, nowhere near 40
  const passed = pick(sixes, STAND)[1];
  assert.ok(passed?.t === 'check');
  assert.equal(passed.result.total, 15);
  assert.equal(passed.result.success, true);
  assert.equal(passed.result.critical, 'sixes');
});

test('the view shows the odds before the roll: every modifier, which apply, and the exact chance', () => {
  const { engine } = begin(desk(10));
  pick(engine, 'Dress');
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.deepEqual(view.options[0]?.check, {
    voice: 'reason',
    difficulty: 10,
    chance: successChance(4, 10),
    rating: 3,
    mods: [
      { reason: 'You are properly dressed', n: 1, active: true },
      { reason: 'They have eaten your breakfast', n: -2, active: false },
    ],
    final: false,
    locked: false,
  });
});

test('a passed check is not offered again', () => {
  const { engine } = begin(desk(10), seedFor(adding(9)));
  pick(engine, STAND);
  assert.deepEqual(labels(engine), ['Dress', 'Starve', 'Study', 'Leave']);
});

test('a failed check locks, and reopens by itself when a modifier now applies', () => {
  const { engine } = begin(desk(10), seedFor(adding(4), adding(9)));
  pick(engine, STAND);
  assert.deepEqual(engine.state.checks, { 'a.hub#0': { status: 'locked', bonus: 3 } });
  let view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.label, STAND);
  assert.equal(view.options[0]?.check?.locked, true);
  refuses(engine, () => pick(engine, STAND), /a\.hub#0/, /has not reopened/);

  // A penalty makes the total worse, not better: still locked.
  pick(engine, 'Starve');
  view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.check?.locked, true);

  // +1 for being dressed brings it back to what it was: still locked. The total must be higher.
  pick(engine, 'Dress');
  pick(engine, 'Study');
  view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.check?.locked, true); // 4 + 1 - 2 = 3, the same as before
  pick(engine, 'Study');
  view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.check?.locked, false); // 5 + 1 - 2 = 4

  assert.deepEqual(lines(pick(engine, STAND)), ['passed', 'either way']); // 9 + 4 = 13
  assert.deepEqual(engine.state.checks, { 'a.hub#0': { status: 'passed', bonus: 4 } });
});

test('a failed check reopens when the rating has gone up', () => {
  const { engine } = begin(desk(10), seedFor(adding(4), adding(4)));
  pick(engine, STAND);
  pick(engine, 'Study');
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.check?.locked, false);
  // Failing again locks it again, at the new total.
  pick(engine, STAND);
  assert.deepEqual(engine.state.checks, { 'a.hub#0': { status: 'locked', bonus: 4 } });
});

test('a FINAL check that fails is gone for good', () => {
  const { engine } = begin(desk(10, { final: true }), seedFor(adding(4)));
  const event = pick(engine, STAND)[1];
  assert.ok(event?.t === 'check');
  assert.equal(event.result.final, true);
  assert.deepEqual(engine.state.checks, { 'a.hub#0': { status: 'failed', bonus: 3 } });
  pick(engine, 'Study');
  pick(engine, 'Dress');
  assert.deepEqual(labels(engine), ['Dress', 'Starve', 'Study', 'Leave']);
  refuses(engine, () => engine.choose('a.hub#0'), /a\.hub#0/, /not on offer/);
});

test('when the only thing on offer is a locked check the story does not wait there', () => {
  const story = opening([go('a.hub')], {
    nodes: { 'a.hub': [choice(check('Try', 'reason', 10, { pass: [say('yes')], fail: [say('no'), loop()] })), say('moved on'), exit()] },
  });
  const { engine } = begin(story, seedFor(adding(4)));
  assert.deepEqual(lines(pick(engine, 'Try')), ['no', 'moved on']);
  assert.equal(engine.view().mode, 'explore');
});

test('a ROLL is rolled as soon as it is reached, every time, and is not remembered', () => {
  const story = makeStory({
    rules: { xpPerCheck: 5, xpPerPoint: 1000 },
    locations: { 'a.hall': { spots: ['a.breathe'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.breathe': [roll('lungs', 10, 'Get your breath back', { mods: [[-2, 'dark', 'Dark']], pass: [say('in')], fail: [say('out')] }), say('after'), exit()],
    },
  });
  const { engine } = begin(story, seedFor(adding(7), adding(6), adding(7)));
  const first = use(engine, 'a.breathe');
  assert.deepEqual(brief(first), ['check a.breathe#0 pass', 'xp 5', 'line in', 'line after']);
  const event = first[0];
  assert.ok(event?.t === 'check');
  assert.equal(event.result.forced, true);
  assert.equal(event.result.final, false);
  assert.equal(event.result.title, 'Get your breath back');
  assert.deepEqual(lines(use(engine, 'a.breathe')), ['out', 'after']);
  assert.deepEqual(lines(use(engine, 'a.breathe')), ['in', 'after']);
  assert.deepEqual(engine.state.checks, {});
  assert.deepEqual([engine.state.tally.checksPassed, engine.state.tally.checksFailed], [2, 1]);
  assert.equal(engine.state.xp, 15);
});

// ================================================================ choosing

test('choosing: the label goes on the record, the option is marked, and a TAG counts', () => {
  const story = opening([go('a.hub')], {
    counters: ['rank'],
    nodes: { 'a.hub': [choice(opt('I am the chief clerk of a bank.', [say('Sir.'), loop()], { tag: 'rank' }), opt('[Look away.]', [say('You look away.'), loop()]), opt('Leave', [exit()]))] },
  });
  const { engine } = begin(story);
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.options[0]?.tag, 'rank');
  assert.equal('tag' in (view.options[1] ?? {}), false);

  const said = pick(engine, 'I am the chief clerk of a bank.');
  assert.deepEqual(said[0], { t: 'echo', text: 'I am the chief clerk of a bank.', action: false });
  assert.deepEqual(brief(said), ['echo I am the chief clerk of a bank.', 'counter rank +1', 'line Sir.']);
  assert.deepEqual(engine.state.chosen, { 'a.hub#0': true });
  assert.equal(engine.state.counters['rank'], 1);

  const did = pick(engine, 'Look away.');
  assert.deepEqual(did[0], { t: 'echo', text: 'Look away.', action: true });
  pick(engine, 'I am the chief clerk of a bank.');
  assert.equal(engine.state.counters['rank'], 2);
});

test('a check option with a TAG counts the attempt before the roll', () => {
  const { engine } = begin(desk(10, { tag: 'rank' }), seedFor(adding(4)));
  assert.deepEqual(brief(pick(engine, STAND)).slice(0, 3), ['echo Stand up when you speak to me.', 'counter rank +1', 'check a.hub#0 fail']);
});

// ================================================================ exploring

const rooms = makeStory({
  characters: ['clerk'],
  locations: {
    'a.hall': {
      art: [['hall_dark', 'dark'], 'hall'],
      spots: [
        { node: 'a.man', label: 'The man', anchor: 'bench', as: 'clerk', if: '!gone' },
        { node: 'a.bench', label: 'The empty bench', anchor: 'bench' },
        { node: 'a.box', label: 'A box', once: true },
        { node: 'a.lamp', label: 'The lamp' },
        { node: 'a.first', label: 'First of two', anchor: 'corner', once: true },
        { node: 'a.second', label: 'Second of two', anchor: 'corner' },
      ],
      ways: [
        { to: 'b.room', label: 'A door', if: 'open' },
        { to: 'c.yard', label: 'The yard' },
      ],
    },
    'b.room': { enter: ['b.arrive'], ways: [{ to: 'a.hall', label: 'Back' }] },
    'c.yard': { ways: [{ to: 'a.hall', label: 'Back' }] },
  },
  nodes: {
    'a.begin': [fx('move a.hall'), exit()],
    'a.man': [fx('set gone'), exit()],
    'a.bench': [say('bench'), exit()],
    'a.box': [fx('set open'), exit()],
    'a.lamp': [fx('set dark'), exit()],
    'a.first': [say('first'), exit()],
    'a.second': [say('second'), exit()],
    'b.arrive': [say('You arrive.'), choice(opt('Sit', [say('You sit.')])), exit()],
  },
});

test('looking around: the first picture whose condition holds, one spot to an anchor, and only the ways that are open', () => {
  const { engine } = begin(rooms);
  const view = engine.view();
  assert.ok(view.mode === 'explore');
  assert.equal(view.place.id, 'a.hall');
  assert.equal(view.place.name, 'a hall');
  assert.equal(view.place.art, 'hall');
  assert.deepEqual(
    view.place.spots.map((s) => [s.label, s.anchor, s.character, s.usedBefore]),
    [
      ['The man', 'bench', 'clerk', false],
      ['A box', 'A box', undefined, false],
      ['The lamp', 'The lamp', undefined, false],
      ['First of two', 'corner', undefined, false],
    ],
  );
  assert.deepEqual(
    view.place.ways.map((w) => [w.label, w.to]),
    [['The yard', 'c.yard']],
  );
});

test('using spots: the picture changes, a ONCE spot goes, the next spot on an anchor takes its place', () => {
  const { engine } = begin(rooms);
  use(engine, 'The lamp');
  use(engine, 'The man');
  assert.deepEqual(lines(use(engine, 'First of two')), ['first']);
  use(engine, 'A box');
  const view = engine.view();
  assert.ok(view.mode === 'explore');
  assert.equal(view.place.art, 'hall_dark');
  assert.deepEqual(
    view.place.spots.map((s) => [s.label, s.usedBefore]),
    [
      ['The empty bench', false],
      ['The lamp', true],
      ['Second of two', false],
    ],
  );
  assert.deepEqual(
    view.place.ways.map((w) => w.label),
    ['A door', 'The yard'],
  );
  // Every spot used is remembered by its key, the ONCE ones among them.
  assert.deepEqual(Object.keys(engine.state.fired).sort(), ['a.hall#0', 'a.hall#2', 'a.hall#3', 'a.hall#4']);
});

test('travel moves K., says so, and lets the new place speak once', () => {
  const { engine } = begin(rooms);
  use(engine, 'A box');
  const arriving = walk(engine, 'A door');
  assert.deepEqual(brief(arriving), ['place b.room', 'line You arrive.']);
  assert.equal(engine.state.location, 'b.room');
  // Arriving started a conversation: the choice shows the new place behind it.
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.equal(view.place?.id, 'b.room');
  pick(engine, 'Sit');
  assert.deepEqual(brief(walk(engine, 'Back')), ['place a.hall']);
  assert.deepEqual(brief(walk(engine, 'A door')), ['place b.room']);
  assert.equal(engine.view().mode, 'explore');
});

// ================================================================ the record

test('the record keeps every event but sounds, and only the last 400', () => {
  const chatter = Array.from({ length: 30 }, (_, i) => say(`line ${i}`));
  const story = makeStory({
    locations: { 'a.hall': { spots: ['a.talk'] } },
    nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.talk': [...chatter, fx('sound bell'), exit()] },
  });
  const { engine } = begin(story);
  const all: GameEvent[] = [];
  for (let i = 0; i < 10; i++) all.push(...use(engine, 'a.talk'));
  // 301 events so far: all of them are there.
  assert.equal(engine.state.record.length, 301);
  for (let i = 0; i < 10; i++) all.push(...use(engine, 'a.talk'));
  assert.equal(engine.state.record.length, 400);
  assert.deepEqual(
    engine.state.record,
    all.filter((e) => e.t !== 'sound').slice(-400),
  );
  assert.equal(engine.state.tally.lines, 600);
});

// ================================================================ calls that make no sense

test('calls that make no sense in the present mode throw, name the key and the mode, and change nothing', () => {
  const story = opening([], {
    items: { apple: { use: 'set ate' }, badge: {} },
    locations: { 'a.hall': { spots: ['a.idle', 'a.hub'], ways: [{ to: 'b.room', label: 'Out' }] }, 'b.room': { spots: ['a.idle'] } },
    nodes: { 'a.hub': [fx('give badge'), choice(opt('Stay', [loop()]), opt('Hidden', [loop()], { if: 'nothing' }), opt('Leave', [exit()]))] },
  });
  const { engine } = begin(story);

  // Looking around: there is no choice.
  refuses(engine, () => engine.choose('a.hub#0'), /a\.hub#0/, /looking around a\.hall/);
  refuses(engine, () => engine.interact('a.hall#99'), /a\.hall#99/, /looking around a\.hall/);
  refuses(engine, () => engine.travel('nowhere'), /nowhere/, /looking around a\.hall/);
  refuses(engine, () => engine.interact('a.hall#2'), /a\.hall#2/); // that key is a way, not a spot
  refuses(engine, () => engine.travel('a.hall#0'), /a\.hall#0/); // and that one a spot, not a way
  refuses(engine, () => engine.useItem('apple'), /apple/, /not carrying/);
  refuses(engine, () => engine.useItem('pear'), /pear/, /no such item/);

  use(engine, 'a.hub');
  // At a choice: K. is not free to wander.
  refuses(engine, () => engine.travel('a.hall#2'), /a\.hall#2/, /choice is waiting in a\.hub/);
  refuses(engine, () => engine.interact('a.hall#0'), /a\.hall#0/, /choice is waiting in a\.hub/);
  refuses(engine, () => engine.choose('a.hub#9'), /a\.hub#9/, /choice is waiting in a\.hub/);
  refuses(engine, () => engine.choose('a.hub#1'), /a\.hub#1/, /not on offer/); // exists, but its condition fails
  refuses(engine, () => engine.choose('constructor'), /constructor/);
  refuses(engine, () => engine.useItem('badge'), /badge/, /no use/);
});

test('a script bug met in the middle of a call undoes the whole call', () => {
  const story = opening([], {
    counters: ['steps'],
    locations: { 'a.hall': { spots: ['a.broken'] } },
    nodes: { 'a.broken': [say('so far so good'), fx('add steps 1'), fx('set halfway'), go('a.nowhere')] },
  });
  const { engine } = begin(story);
  refuses(engine, () => use(engine, 'a.broken'), /a\.nowhere/);
  assert.equal(engine.view().mode, 'explore');
});

test('load refuses a state that waits where this story has no choice', () => {
  const story = opening([go('a.hub')], { nodes: { 'a.hub': [say('x'), choice(opt('Leave', [exit()]))] } });
  const { engine } = begin(story);
  const good = cloneState(engine.state);
  const other = createEngine(story);
  other.load(good);
  assert.deepEqual(other.view(), engine.view());
  const bad = cloneState(good);
  bad.at = { node: 'a.hub', pc: 0 }; // a line, not a choice
  assert.throws(() => other.load(bad), /a\.hub:0/);
  assert.equal(other.state, good);
});
