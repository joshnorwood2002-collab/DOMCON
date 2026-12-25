// Saves. A game written out and read back must be the same game, and a save
// that has been damaged, doctored or made for another version of the script
// must either load into something safe to play or be refused: never throw,
// never leave the engine in a state it cannot run from.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Engine, GameState, Story } from '../contracts.ts';
import { createEngine } from './engine.ts';
import { nextRandom, rollDie, seedRng } from './rng.ts';
import { choiceAt, lookup, meterMax, offeredOptions, pencilRoom } from './rules.ts';
import { RECORD_MAX, SAVE_FORMAT, loadState, serializeState } from './save.ts';
import { act, choice, corridorStory, exit, fx, go, makeStory, opt, pick, ret, roll, say, use } from './testkit.ts';

const story = corridorStory();

/**
 * A seed whose first roll (the breath) is a matched pair, so that a
 * coincidence is used, and whose second (the boast, at 4 against 3) fails, so
 * that a check is left waiting to reopen. The coincidence is drawn with the
 * same dice, between the two rolls, which is why this is looked for by hand.
 */
function midSeed(): number {
  for (let seed = 1; seed < 100_000; seed++) {
    const k1 = rollDie(seedRng(seed));
    const court1 = rollDie(k1.state);
    if (k1.die !== court1.die) continue;
    const k2 = rollDie(nextRandom(court1.state).state);
    const court2 = rollDie(k2.state);
    if (k2.die - court2.die <= -2) return seed;
  }
  throw new Error('no seed rolls a matched pair and then a failure');
}
const MID_SEED = midSeed();

/** A game stopped in the middle of the clerk's conversation, with a little of everything in its state. */
function midGame(): Engine {
  const engine = createEngine(story);
  engine.start({ seed: MID_SEED, before: ['walked_out'], build: 'thinker' });
  use(engine, 'Something on the floor');
  pick(engine, 'Pin it to your lapel.');
  use(engine, 'Stand and breathe');
  use(engine, 'The man on the bench');
  pick(engine, 'Where is the office?');
  pick(engine, 'Is this a joke?');
  assert.equal(engine.takeUpIdea('all_a_joke'), true);
  pick(engine, 'Should I write it all down?');
  pick(engine, 'I am not accustomed to waiting in corridors.');
  assert.equal(engine.view().mode, 'choice');
  return engine;
}

/** Everything a loaded state must be for the engine to run from it. */
function assertSane(s: Story, state: GameState): void {
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state, 'the state is plain data');
  assert.ok(Number.isInteger(state.rng) && state.rng >= 0 && state.rng <= 0xffffffff, 'rng');
  for (const id of Object.keys(s.voices)) {
    const n = state.ratings[id];
    assert.ok(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 99, `rating of ${id}: ${n}`);
  }
  assert.deepEqual(Object.keys(state.ratings), Object.keys(s.voices));
  for (const id of Object.keys(s.meters)) {
    const n = state.meters[id];
    assert.ok(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= meterMax(s, state, id), `meter ${id}: ${n}`);
  }
  assert.deepEqual(Object.keys(state.meters), Object.keys(s.meters));
  for (const [id, n] of Object.entries(state.counters)) assert.ok(lookup(s.counters, id) && Number.isInteger(n) && n > 0, `counter ${id}: ${n}`);
  for (const [id, n] of Object.entries(state.items)) assert.ok(lookup(s.items, id) && Number.isInteger(n) && n > 0 && n <= 999, `item ${id}: ${n}`);
  for (const [id, idea] of Object.entries(state.ideas)) {
    assert.ok(lookup(s.ideas, id), `idea ${id}`);
    assert.ok(['offered', 'mulling', 'held'].includes(idea.status));
    assert.deepEqual(Object.keys(idea), ['status']);
    assert.ok(!(idea.status === 'held' && lookup(s.ideas, id)?.endless), 'an endless paragraph is never in ink');
  }
  const room = pencilRoom(s, state);
  assert.ok(room.used <= room.total && room.total === s.rules.pencilSlots, 'room in pencil');
  for (const [id, n] of Object.entries(state.attempts)) {
    assert.ok(lookup(s.voices, id) && Number.isInteger(n) && n > 0, `attempts with ${id}: ${n}`);
    if (s.rules.attemptsPerPoint > 0) assert.ok(n < s.rules.attemptsPerPoint, `attempts with ${id}: ${n} is a full set`);
  }
  for (const [key, value] of Object.entries(state.coincidences)) {
    assert.ok(s.coincidences.some((c) => c.key === key) && value === true, `coincidence ${key}`);
  }
  for (const [id, status] of Object.entries(state.tasks)) assert.ok(lookup(s.tasks, id) && (status === 'open' || status === 'done'));
  for (const id of Object.keys(state.seen)) assert.ok(lookup(s.nodes, id), `seen ${id}`);
  for (const id of state.before) assert.ok(lookup(s.endings, id), `before ${id}`);
  for (const value of [...Object.values(state.flags), ...Object.values(state.seen), ...Object.values(state.chosen), ...Object.values(state.fired)]) {
    assert.equal(value, true);
  }
  for (const id of Object.keys(state.collapsing)) assert.equal(state.meters[id], 0, 'only an empty meter is collapsing');
  assert.ok(state.chapter === null || lookup(s.chapters, state.chapter));
  assert.ok(state.location === null || lookup(s.locations, state.location));
  assert.ok(state.ending === null || lookup(s.endings, state.ending));
  assert.ok(Number.isInteger(state.points) && state.points >= 0);
  for (const gone of ['xp', 'clock', 'extraSlots']) assert.equal(gone in state, false, `${gone} is a thing of the first draft`);
  assert.ok(state.record.length <= RECORD_MAX);
  for (const n of Object.values(state.tally)) assert.ok(Number.isInteger(n) && n >= 0);
  if (state.at !== null) {
    const waiting = choiceAt(s, state);
    assert.ok(waiting, 'a waiting game waits at a choice');
    assert.ok(offeredOptions(s, state, waiting).some((o) => !o.locked), 'with something to pick');
  } else {
    assert.deepEqual(state.stack, []);
    assert.ok(state.location !== null || state.ending !== null, 'K. is somewhere, or the game is over');
  }
  for (const position of state.stack) assert.ok(lookup(s.nodes, position.node)?.ops[position.pc], 'the stack points at ops that exist');
}

/** Loads a save that may be anything. If it loads, the result must be sane, stable and playable. Returns whether it loaded. */
function survives(s: Story, text: string): boolean {
  const loaded = loadState(s, text);
  if (loaded === null) return false;
  assertSane(s, loaded.state);
  // Reading what was just read changes nothing more.
  const again = loadState(s, serializeState(loaded.state));
  assert.deepEqual(again?.state, loaded.state);
  // And the game can be played on from it without the engine tripping over anything.
  const engine = createEngine(s);
  engine.load(loaded.state);
  let dice = seedRng(text.length);
  const draw = (n: number): number => {
    const r = nextRandom(dice);
    dice = r.state;
    return Math.floor(r.value * n);
  };
  for (let step = 0; step < 40; step++) {
    const view = engine.view();
    if (view.mode === 'ended') break;
    assert.notEqual(view.mode, 'unstarted');
    if (view.mode === 'choice') {
      const open = view.options.filter((o) => !o.check?.locked);
      engine.choose(open[draw(open.length)]?.key ?? '');
    } else if (view.mode === 'explore') {
      const { spots, ways } = view.place;
      const n = draw(spots.length + ways.length);
      const spot = spots[n];
      if (spot) engine.interact(spot.key);
      else engine.travel(ways[n - spots.length]?.key ?? '');
    }
    for (const id of Object.keys(s.voices)) engine.spendPoint(id);
    for (const id of Object.keys(s.ideas)) engine.takeUpIdea(id);
    if (step % 7 === 3) for (const id of Object.keys(s.ideas)) engine.dropIdea(id);
  }
  return true;
}

interface Doc {
  format: unknown;
  state: Record<string, unknown>;
}

function doc(engine: Engine = midGame()): Doc {
  return JSON.parse(serializeState(engine.state)) as Doc;
}

/** Loads a save after changing its state, and expects it to load. */
function loadWith(change: (state: Record<string, unknown>) => void, s: Story = story): GameState {
  const d = doc();
  change(d.state);
  const text = JSON.stringify(d);
  const loaded = loadState(s, text);
  assert.ok(loaded, 'the save should load');
  assert.equal(survives(s, text), true);
  return loaded.state;
}

// ================================================================ round trip

test('a save is text, and reading it back gives the same state', () => {
  const engine = midGame();
  const text = serializeState(engine.state);
  assert.equal(typeof text, 'string');
  assert.equal((JSON.parse(text) as Doc).format, SAVE_FORMAT);
  const loaded = loadState(story, text);
  assert.ok(loaded);
  assert.equal(loaded.revised, false);
  assert.notEqual(loaded.state, engine.state);
  assert.deepEqual(loaded.state, engine.state);
  // The state in hand has all the interesting parts in it, so the comparison above means something.
  const s = engine.state;
  assert.ok(s.at && s.record.length > 10);
  assert.ok(Object.keys(s.flags).length > 0 && Object.keys(s.ideas).length === 2 && Object.keys(s.items).length === 2);
  // The new things a state carries are all in it: a count towards habit, a coincidence used,
  // a point waiting, a check waiting to reopen, and a counter fed by another.
  assert.deepEqual(s.attempts, { lungs: 1, pride: 1 });
  assert.equal(Object.keys(s.coincidences).length, 1);
  assert.equal(s.points, 1);
  assert.deepEqual(s.checks, { 'test.clerk#c1': { status: 'locked', bonus: 4 } }); // pride 3 and the badge
  assert.deepEqual([s.counters['rank'], s.counters['use']], [1, 1]);
  assert.equal(s.record.some((e) => e.t === 'coincidence'), true);
  assert.deepEqual(s.ideas, { all_a_joke: { status: 'mulling' }, whole_life: { status: 'offered' } });
  assertSane(story, loaded.state);
});

test('a loaded game goes on exactly as the original would have: same options, same dice', () => {
  const original = midGame();
  const loaded = loadState(story, serializeState(original.state));
  assert.ok(loaded);
  const resumed = createEngine(story);
  resumed.load(loaded.state);
  assert.deepEqual(resumed.view(), original.view());
  for (const label of ['Leave him to his bench.', 'Stand and breathe', 'Stand and breathe', 'Stand and breathe', 'The office door', 'The desk', 'Sit down at it and write the joke out in ink.', 'Read it.']) {
    assert.deepEqual(act(resumed, label), act(original, label), label);
  }
  assert.deepEqual(resumed.state, original.state);
  assert.ok(original.state.tally.checksPassed + original.state.tally.checksFailed >= 5, 'dice were rolled after the load');
  assert.equal(original.state.ideas['all_a_joke']?.status, 'held');
  assert.equal(original.state.ratings['lungs'], 4, 'habit carried on from the count the save held');
});

test('every stage of a game survives being saved and loaded', () => {
  const engine = createEngine(story);
  engine.start({ seed: 9, before: [], build: 'walker' });
  const steps: ((e: Engine) => unknown)[] = [
    (e) => use(e, 'The man on the bench'),
    (e) => pick(e, 'Go through the door behind him without being asked.'),
    (e) => use(e, 'The desk'),
    (e) => pick(e, 'Eat the apple.'),
    (e) => pick(e, 'I am leaving.'),
  ];
  for (const step of steps) {
    const text = serializeState(engine.state);
    assert.deepEqual(loadState(story, text)?.state, engine.state);
    assert.equal(survives(story, text), true);
    step(engine);
  }
  // An ended game loads as an ended game.
  const ended = loadState(story, serializeState(engine.state));
  assert.equal(ended?.state.ending, 'walked_out');
  const viewer = createEngine(story);
  viewer.load(ended?.state as GameState);
  assert.deepEqual(viewer.view(), { mode: 'ended', ending: 'walked_out' });
});

test('every state reached in a hundred random games is sound and reads back exactly as it was written', () => {
  let states = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const engine = createEngine(story);
    engine.start({ seed, before: seed % 3 === 0 ? ['walked_out'] : [], build: seed % 2 === 0 ? 'walker' : 'thinker' });
    let dice = seedRng(seed + 1000);
    const draw = (n: number): number => {
      const r = nextRandom(dice);
      dice = r.state;
      return Math.floor(r.value * n);
    };
    for (let step = 0; step < 120; step++) {
      assertSane(story, engine.state);
      const loaded = loadState(story, serializeState(engine.state));
      assert.deepEqual(loaded?.state, engine.state, `seed ${seed}, step ${step}`);
      states++;
      const view = engine.view();
      if (view.mode === 'ended') break;
      // A little of everything a player can do, in no particular order.
      if (draw(4) === 0) for (const id of Object.keys(story.ideas)) engine.takeUpIdea(id);
      if (draw(4) === 0) engine.spendPoint(Object.keys(story.voices)[draw(3)] ?? '');
      if (draw(10) === 0) engine.dropIdea(Object.keys(story.ideas)[draw(2)] ?? '');
      if (draw(15) === 0 && (engine.state.items['apple'] ?? 0) > 0) engine.useItem('apple');
      const now = engine.view();
      if (now.mode === 'choice') {
        const open = now.options.filter((o) => !o.check?.locked);
        engine.choose(open[draw(open.length)]?.key ?? '');
      } else if (now.mode === 'explore') {
        const { spots, ways } = now.place;
        const n = draw(spots.length + ways.length);
        const spot = spots[n];
        if (spot) engine.interact(spot.key);
        else engine.travel(ways[n - spots.length]?.key ?? '');
      }
    }
  }
  assert.ok(states > 1500, `${states} states were checked`);
});

// ================================================================ a revised script

test('a save from another version of the script abandons the conversation and leaves K. looking around', () => {
  const engine = midGame();
  const revised: Story = { ...story, version: 'corridor-2' };
  const loaded = loadState(revised, serializeState(engine.state));
  assert.ok(loaded);
  assert.equal(loaded.revised, true);
  assert.equal(loaded.state.at, null);
  assert.deepEqual(loaded.state.stack, []);
  assert.equal(loaded.state.location, 'test.corridor');
  assert.equal(loaded.state.story, 'corridor-2');
  // Everything that is not a position inside a node is kept.
  assert.deepEqual(loaded.state.flags, engine.state.flags);
  assert.deepEqual(loaded.state.ideas, engine.state.ideas);
  assert.deepEqual(loaded.state.chosen, engine.state.chosen);
  const resumed = createEngine(revised);
  resumed.load(loaded.state);
  assert.equal(resumed.view().mode, 'explore');
  assert.equal(survives(revised, serializeState(engine.state)), true);
});

test('a revised script also drops what an interruption had put aside', () => {
  const faint = makeStory({
    version: 'v1',
    meters: { breath: { base: 1, zero: 'a.faint' } },
    locations: { 'a.hall': { spots: ['a.stairs'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.stairs': [fx('hurt breath 1'), say('resumed'), exit()],
      'a.faint': [say('down'), choice(opt('Get up', [fx('heal breath 1')])), ret()],
    },
  });
  const engine = createEngine(faint);
  engine.start({ seed: 1, before: [], build: 'plain' });
  use(engine, 'a.stairs');
  assert.equal(engine.state.stack.length, 1);
  const text = serializeState(engine.state);
  // The same version: the interruption is resumed where it was.
  const same = loadState(faint, text);
  assert.deepEqual(same?.state.stack, [{ node: 'a.stairs', pc: 1 }]);
  assert.deepEqual(same?.state.collapsing, { breath: true });
  const revised = loadState({ ...faint, version: 'v2' }, text);
  assert.ok(revised?.revised);
  assert.equal(revised.state.at, null);
  assert.deepEqual(revised.state.stack, []);
  assert.equal(survives({ ...faint, version: 'v2' }, text), true);
});

test('a save whose place no longer exists in the revised script cannot be resumed', () => {
  const engine = midGame();
  const { 'test.corridor': _gone, ...rest } = story.locations;
  const revised: Story = { ...story, version: 'corridor-3', locations: rest };
  assert.equal(loadState(revised, serializeState(engine.state)), null);
});

test('things the revised script no longer has are dropped from the save', () => {
  const engine = midGame();
  const { all_a_joke: _idea, ...ideas } = story.ideas;
  const { badge: _item, ...items } = story.items;
  const { visits: _counter, ...counters } = story.counters;
  const { 'test.badge': _node, ...nodes } = story.nodes;
  const revised: Story = { ...story, version: 'corridor-4', ideas, items, counters, nodes };
  const loaded = loadState(revised, serializeState(engine.state));
  assert.ok(loaded);
  assert.deepEqual(Object.keys(loaded.state.ideas), ['whole_life']);
  assert.deepEqual(Object.keys(loaded.state.items), ['apple']);
  assert.equal('visits' in loaded.state.counters, false);
  assert.equal('test.badge' in loaded.state.seen, false);
  assert.equal(Object.keys(loaded.state.chosen).some((key) => key.startsWith('test.badge#')), false);
  assertSane(revised, loaded.state);
});

// ================================================================ unreadable saves

test('anything that is not a save is refused without throwing', () => {
  const good = serializeState(midGame().state);
  const rubbish: unknown[] = [
    '',
    ' ',
    'not json',
    '{',
    'null',
    'true',
    '42',
    '"a string"',
    '[]',
    '[1,2,3]',
    '{}',
    `{"format":${SAVE_FORMAT}}`,
    `{"format":${SAVE_FORMAT},"state":null}`,
    `{"format":${SAVE_FORMAT},"state":[]}`,
    `{"format":${SAVE_FORMAT},"state":"x"}`,
    `{"format":${SAVE_FORMAT},"state":{}}`,
    `{"format":${SAVE_FORMAT + 1},"state":${JSON.stringify(midGame().state)}}`,
    `{"format":${SAVE_FORMAT - 1},"state":${JSON.stringify(midGame().state)}}`,
    `{"format":"${SAVE_FORMAT}","state":${JSON.stringify(midGame().state)}}`,
    good.slice(0, good.length / 2),
    good + good,
    '[' + '['.repeat(5000) + ']'.repeat(5000) + ']',
    `{"format":${SAVE_FORMAT},"state":` + '{"a":'.repeat(3000) + '1' + '}'.repeat(3000) + '}',
    'x'.repeat(5_000_000),
    undefined,
    null,
    42,
    {},
  ];
  for (const text of rubbish) {
    assert.equal(loadState(story, text as string), null, String(text).slice(0, 40));
  }
});

test('a state in which no game has been started is not something to resume', () => {
  const engine = createEngine(story);
  assert.equal(loadState(story, serializeState(engine.state)), null);
});

test('a save made under the first draft of the rules is refused, not converted', () => {
  assert.equal(SAVE_FORMAT, 2);
  // What format 1 looked like: experience, a clock, bought room for ideas, ideas with time left, checks with a `critical`.
  const old = {
    format: 1,
    state: {
      ...(JSON.parse(serializeState(midGame().state)) as Doc).state,
      xp: 40,
      clock: 32460,
      extraSlots: 1,
      ideas: { all_a_joke: { status: 'mulling', left: 540 } },
    },
  };
  delete (old.state as Record<string, unknown>)['attempts'];
  delete (old.state as Record<string, unknown>)['coincidences'];
  assert.equal(loadState(story, JSON.stringify(old)), null);
  // The very same contents under the present format number would be read (and the old fields ignored): it is the number that refuses it.
  const relabelled = loadState(story, JSON.stringify({ ...old, format: SAVE_FORMAT }));
  assert.ok(relabelled);
  assert.deepEqual([relabelled.state.attempts, relabelled.state.coincidences], [{}, {}]);
  assert.deepEqual(relabelled.state.ideas, { all_a_joke: { status: 'mulling' } });
  assertSane(story, relabelled.state);
});

// ================================================================ damaged and hostile saves

test('every field replaced by every kind of junk: the save loads safely or is refused', () => {
  const junk: unknown[] = [
    null,
    true,
    false,
    'x',
    '',
    'constructor',
    -1,
    0,
    0.5,
    1e308,
    -1e308,
    4294967296,
    [],
    {},
    [null],
    [[]],
    ['constructor', '__proto__', 'test.clerk'],
    [{ node: 'test.clerk', pc: -1 }],
    { a: 1 },
    { constructor: true, toString: true, hasOwnProperty: true },
    { node: 'test.clerk', pc: 1e9 },
    { node: 'test.clerk', pc: 0 },
    { node: 'test.clerk', pc: 3.5 },
    { node: 'constructor', pc: 0 },
    { status: 'held', left: -5 },
    { reason: 1e9, pride: -3, lungs: 1.5, stranger: 2, doorkeeper: 'often' },
    { 'coincidence#1': true, 'coincidence#2': 1, 'coincidence#99': true, constructor: true },
    { lines: 'many', checksPassed: -3, checksFailed: 1e400, collapses: null },
    { reason: 1e9, pride: -1e9, lungs: 'three', accused: null, doorkeeper: 2.7, stranger: 5 },
    { breath: 1e9, nerve: -4, nonsense: 3 },
    { all_a_joke: { status: 'held', left: 1e99 }, whole_life: { status: 'held', left: -1 }, nonsense: { status: 'mulling', left: 1 } },
    { all_a_joke: 'held', whole_life: null },
  ];
  const fields = Object.keys(doc().state);
  assert.equal(fields.length, 31, 'every field of GameState is covered');
  for (const field of ['attempts', 'coincidences', 'who', 'scores', 'signature']) assert.ok(fields.includes(field), field);
  let loaded = 0;
  let refused = 0;
  for (const field of fields) {
    for (const value of junk) {
      const d = doc();
      d.state[field] = value;
      // JSON has no way to write an infinite number, which is exactly what a hand-edited file might hold.
      const text = JSON.stringify(d).replace(/1e\+?308/g, '1e999');
      if (survives(story, text)) loaded++;
      else refused++;
    }
    const d = doc();
    delete d.state[field];
    if (survives(story, JSON.stringify(d))) loaded++;
    else refused++;
  }
  // Losing one field never makes the rest unreadable: the game is still somewhere.
  assert.ok(loaded > refused * 10, `${loaded} loaded, ${refused} refused`);
});

test('ratings, meters, counters and items are forced into range and unknown ones dropped', () => {
  const state = loadWith((s) => {
    s['ratings'] = { reason: 1e9, pride: -5, lungs: 2.9, stranger: 4 };
    s['meters'] = { breath: 999, nerve: -3, stranger: 1 };
    s['counters'] = { money: -20, defiance: 3.7, visits: 1e300, stranger: 1 };
    s['items'] = { apple: 5000, badge: -1, stranger: 1 };
    s['ideas'] = {};
    s['points'] = 1e12;
    s['rng'] = -7.5;
  });
  assert.deepEqual(state.ratings, { reason: 99, pride: 0, lungs: 2, accused: 0, doorkeeper: 0 });
  assert.equal(state.meters['breath'], meterMax(story, state, 'breath'));
  assert.equal(state.meters['breath'], 3);
  assert.equal(state.meters['nerve'], 0);
  assert.deepEqual(Object.keys(state.meters), ['breath', 'nerve']);
  assert.deepEqual(state.counters, { defiance: 3, visits: 1_000_000_000 });
  assert.deepEqual(state.items, { apple: 999 });
  assert.equal(state.points, 1000);
  assert.equal(state.rng, 0);
});

test('attempts towards habit are kept per voice, short of a full set, and only for voices the story has', () => {
  const state = loadWith((s) => {
    // The corridor grows a voice on every second attempt, so one is the most that can be waiting.
    s['attempts'] = { reason: 1, pride: 7, lungs: -2, accused: 1.9, doorkeeper: 'x', stranger: 1, constructor: 1 };
  });
  assert.deepEqual(state.attempts, { reason: 1, pride: 1, accused: 1 });

  // Where habit is switched off the count is only a count, and is kept as it is.
  const off = makeStory({
    rules: { attemptsPerPoint: 0 },
    locations: { 'a.hall': { spots: ['a.try'] } },
    nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.try': [roll('reason', 5, 'Think', { pass: [], fail: [] }), exit()] },
  });
  const engine = createEngine(off);
  engine.start({ seed: 1, before: [], build: 'plain' });
  for (let i = 0; i < 9; i++) use(engine, 'a.try');
  const loaded = loadState(off, serializeState(engine.state));
  assert.deepEqual(loaded?.state.attempts, { reason: 9 });
  assert.deepEqual(loaded?.state, engine.state);
});

test('coincidences used: only the ones this story has, and only when really marked', () => {
  const state = loadWith((s) => {
    s['coincidences'] = { 'coincidence#1': true, 'coincidence#2': 'yes', 'coincidence#3': true, 'coincidence#4': true, nonsense: true, constructor: true };
  });
  assert.deepEqual(state.coincidences, { 'coincidence#1': true, 'coincidence#3': true });
});

test("a meter saved above what a capped voice now lets it hold is cut down, whatever order the meters come in", () => {
  // `face` holds 1 + pride and pride is capped by nerve; `face` is declared before the meter its size hangs on.
  const capped = makeStory({
    voices: { reason: {}, pride: { cap: 'nerve' } },
    builds: { plain: { reason: 3, pride: 4 } },
    meters: { face: { base: 1, voice: 'pride' }, nerve: { base: 5 } },
    locations: { 'a.hall': { spots: ['a.idle'] } },
    nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.idle': [exit()] },
  });
  const engine = createEngine(capped);
  engine.start({ seed: 1, before: [], build: 'plain' });
  assert.deepEqual(engine.state.meters, { face: 5, nerve: 5 });
  assert.deepEqual(loadState(capped, serializeState(engine.state))?.state, engine.state);
  const d = JSON.parse(serializeState(engine.state)) as Doc;
  d.state['meters'] = { face: 5, nerve: 2 };
  assert.deepEqual(loadState(capped, JSON.stringify(d))?.state.meters, { face: 3, nerve: 2 });
  // Both missing: both full, which with a cap means the most they can hold together.
  d.state['meters'] = {};
  assert.deepEqual(loadState(capped, JSON.stringify(d))?.state.meters, { face: 5, nerve: 5 });
  assert.equal(survives(capped, JSON.stringify(d)), true);
});

test('a missing rating reads as none and a missing meter as full', () => {
  const state = loadWith((s) => {
    s['ratings'] = { reason: 4 };
    s['meters'] = {};
    s['ideas'] = {};
    s['items'] = {};
  });
  assert.deepEqual(state.ratings, { reason: 4, pride: 0, lungs: 0, accused: 0, doorkeeper: 0 });
  assert.deepEqual(state.meters, { breath: 1, nerve: 3 });
});

test('sets keep only keys the story knows, and only when they are really set', () => {
  const state = loadWith((s) => {
    s['flags'] = { dark: true, talked_clerk: 1, 'Not An Id': true, '': true, ['x'.repeat(200)]: true, clerk_impressed: 'yes', ok_flag: true };
    s['seen'] = { 'test.clerk': true, 'test.nowhere': true, constructor: true, 'test.desk': false };
    s['chosen'] = { 'test.clerk#o1': true, 'test.clerk#o99': true, 'test.clerk#c1': true, 'test.corridor#s1': true };
    s['fired'] = { 'test.corridor#s1': true, 'test.corridor#e1': true, 'test.corridor#w1': true, 'test.clerk#o1': true, nonsense: true };
    s['doorsSeen'] = { 'test.clerk#o1': true, nonsense: true };
    s['doorsTried'] = { 'test.clerk#o5': true, 'test.clerk#o2': true };
    s['tasks'] = { find_office: 'done', stranger: 'open' };
    s['before'] = ['walked_out', 'walked_out', 'stranger', 5, null, 'carried_out'];
    s['collapsing'] = { breath: true, nerve: true, stranger: true };
  });
  assert.deepEqual(state.flags, { dark: true, ok_flag: true });
  assert.deepEqual(state.seen, { 'test.clerk': true });
  assert.deepEqual(state.chosen, { 'test.clerk#o1': true });
  // Spots and ENTER lines fire; ways and options do not.
  assert.deepEqual(state.fired, { 'test.corridor#s1': true, 'test.corridor#e1': true });
  // Only the door option is a door; a door that was tried was seen.
  assert.deepEqual(state.doorsTried, { 'test.clerk#o5': true });
  assert.deepEqual(state.doorsSeen, { 'test.clerk#o5': true });
  assert.deepEqual(state.tasks, { find_office: 'done' });
  assert.deepEqual(state.before, ['walked_out', 'carried_out']);
  // breath is not empty and nerve has no ZERO node: neither can be collapsing.
  assert.deepEqual(state.collapsing, {});
});

test('the Submission: impossible states are put right, nothing but the status is kept, and there is never more in pencil than there is room for', () => {
  const state = loadWith((s) => {
    s['ideas'] = { all_a_joke: { status: 'mulling', left: 1e9, extra: true }, whole_life: { status: 'held', left: 77 }, stranger: { status: 'held', left: 0 } };
  });
  // An endless paragraph cannot be in ink: it is put back in pencil.
  assert.deepEqual(state.ideas, { all_a_joke: { status: 'mulling' }, whole_life: { status: 'mulling' } });

  const crowded = makeStory({
    rules: { pencilSlots: 1 },
    ideas: { a: {}, b: {}, c: {}, d: {}, e: { endless: true } },
    locations: { 'a.hall': { spots: ['a.idle'] } },
    nodes: { 'a.begin': [fx('move a.hall'), fx('offer a'), exit()], 'a.idle': [exit()] },
  });
  const engine = createEngine(crowded);
  engine.start({ seed: 1, before: [], build: 'plain' });
  const d = JSON.parse(serializeState(engine.state)) as Doc;
  d.state['ideas'] = { a: { status: 'held' }, b: { status: 'mulling' }, c: { status: 'held' }, d: { status: 'mulling' }, e: { status: 'held' } };
  const loaded = loadState(crowded, JSON.stringify(d));
  // Ink is for good and takes no room: both inked paragraphs stay. One pencil, one paragraph in it; the rest go back on offer.
  assert.deepEqual(loaded?.state.ideas, { a: { status: 'held' }, b: { status: 'mulling' }, c: { status: 'held' }, d: { status: 'offered' }, e: { status: 'offered' } });
});

test('what is remembered about checks follows the script, not the save', () => {
  const state = loadWith((s) => {
    s['checks'] = {
      'test.clerk#c1': { status: 'failed', bonus: 1e9 }, // a retryable check cannot have failed for good
      'test.clerk#c2': { status: 'locked', bonus: 'lots' }, // a final check cannot be waiting to reopen
      'test.clerk#c7': { status: 'passed', bonus: 1 },
      'test.clerk#o3': { status: 'passed', bonus: 1 }, // an option's key is not its check's
      'test.breathe#c1': { status: 'passed', bonus: 1 }, // a ROLL is never remembered
      nonsense: { status: 'passed', bonus: 1 },
    };
  });
  assert.deepEqual(state.checks, { 'test.clerk#c1': { status: 'locked', bonus: 1000 }, 'test.clerk#c2': { status: 'failed', bonus: 0 } });
});

test('a position that is not a choice, or not in the story, abandons the conversation; with nowhere to stand the save is refused', () => {
  for (const at of [{ node: 'test.clerk', pc: 0 }, { node: 'test.clerk', pc: 9999 }, { node: 'test.nowhere', pc: 0 }, { node: 'test.clerk' }, 'test.clerk', 7]) {
    const state = loadWith((s) => {
      s['at'] = at;
      s['stack'] = [{ node: 'test.clerk', pc: 1 }];
    });
    assert.equal(state.at, null, JSON.stringify(at));
    assert.deepEqual(state.stack, []);
    assert.equal(state.location, 'test.corridor');
  }
  const d = doc();
  d.state['at'] = { node: 'test.clerk', pc: 0 };
  d.state['location'] = 'test.nowhere';
  assert.equal(loadState(story, JSON.stringify(d)), null);
  d.state['location'] = null;
  assert.equal(loadState(story, JSON.stringify(d)), null);
});

test('a conversation may be waiting before K. is anywhere, but only where the script is bound to place him before it ends', () => {
  const early = makeStory({
    locations: { 'a.hall': { spots: ['a.hub'] } },
    nodes: {
      // The game opens on a choice; both ways on from it move K. before the conversation ends.
      'a.begin': [say('You wake.'), choice(opt('Get up', [fx('move a.hall'), exit()]), opt('Lie still', [go('a.later')])), fx('move a.hall'), exit()],
      'a.later': [say('Later.'), fx('move a.hall'), exit()],
      'a.hub': [choice(opt('Stay', [exit()]), opt('Brood', [go('a.later')]))],
    },
  });
  const engine = createEngine(early);
  engine.start({ seed: 1, before: [], build: 'plain' });
  assert.equal(engine.state.location, null);
  const opening = serializeState(engine.state);
  assert.deepEqual(loadState(early, opening)?.state, engine.state);
  assert.equal(survives(early, opening), true);

  // Later, at a choice that can simply EXIT, a save that has lost its place cannot be played on:
  // the first EXIT would have nowhere to go. It is refused rather than left to fail then.
  pick(engine, 'Get up');
  use(engine, 'a.hub');
  const d = JSON.parse(serializeState(engine.state)) as Doc;
  assert.ok(loadState(early, JSON.stringify(d)));
  d.state['location'] = null;
  assert.equal(loadState(early, JSON.stringify(d)), null);
  d.state['location'] = 'a.nowhere';
  assert.equal(loadState(early, JSON.stringify(d)), null);
});

test('a position at a choice where nothing can be picked is not waited at', () => {
  // The badge conversation's choice sits at op 1; both its options are always on offer, so first make a story where they are not.
  const narrow = makeStory({
    locations: { 'a.hall': { spots: ['a.hub'] } },
    nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.hub': [choice(opt('Only while it is light', [exit()], { if: '!dark' })), exit()] },
  });
  const engine = createEngine(narrow);
  engine.start({ seed: 1, before: [], build: 'plain' });
  use(engine, 'a.hub');
  const d = JSON.parse(serializeState(engine.state)) as Doc;
  assert.deepEqual(loadState(narrow, JSON.stringify(d))?.state.at, { node: 'a.hub', pc: 0 });
  d.state['flags'] = { dark: true };
  const loaded = loadState(narrow, JSON.stringify(d));
  assert.equal(loaded?.state.at, null);
  assert.equal(survives(narrow, JSON.stringify(d)), true);
});

test('the stack keeps only positions that exist, and not many of them', () => {
  const state = loadWith((s) => {
    s['stack'] = [{ node: 'test.breathe', pc: 2 }, { node: 'test.breathe', pc: 999 }, null, 'x', { node: 'nowhere', pc: 0 }, ...Array.from({ length: 500 }, () => ({ node: 'test.clerk', pc: 1 }))];
  });
  assert.ok(state.stack.length <= 32);
  assert.deepEqual(state.stack[0], { node: 'test.breathe', pc: 2 });
  assert.deepEqual(state.stack[1], { node: 'test.clerk', pc: 1 });
});

test('the record and the file keep only well-formed entries, and the record only its tail', () => {
  const state = loadWith((s) => {
    s['record'] = [
      { t: 'line', who: { kind: 'narrator' }, text: 'kept' },
      { t: 'line', who: { kind: 'voice', id: 'stranger' }, text: 'dropped: no such voice' },
      { t: 'line', who: { kind: 'narrator' }, text: 5 },
      { t: 'line', who: { kind: 'voice', id: 'reason' }, text: 'kept, gate and all', gate: { voice: 'reason', threshold: 3, below: false } },
      { t: 'line', who: { kind: 'voice', id: 'reason' }, text: 'kept without its broken gate', gate: { voice: 'stranger', threshold: 'x' } },
      { t: 'echo', text: 'kept', action: true },
      { t: 'echo', text: 'dropped' },
      { t: 'sound', cue: 'dropped: sounds are not kept' },
      { t: 'notice', notice: { kind: 'meter', id: 'breath', delta: -1 } },
      { t: 'notice', notice: { kind: 'meter', id: 'stranger', delta: -1 } },
      { t: 'notice', notice: { kind: 'point' } },
      { t: 'notice', notice: { kind: 'xp', n: 5 } },
      { t: 'notice', notice: { kind: 'voice', id: 'lungs', delta: 1, habit: true } },
      { t: 'notice', notice: { kind: 'voice', id: 'lungs', delta: 1 } },
      { t: 'coincidence', text: 'kept' },
      { t: 'coincidence', text: 9 },
      { t: 'notice', notice: { kind: 'idea', id: 'all_a_joke', what: 'stolen' } },
      { t: 'chapter', id: 'one' },
      { t: 'chapter', id: 'ninety' },
      { t: 'place', id: 'test.office' },
      { t: 'ending', id: 'stranger' },
      { t: 'check', result: { key: 'test.clerk#c1', voice: 'pride', title: 'kept', difficulty: 3, dice: [4, 4], rating: 3, mods: [{ reason: 'r', n: 1 }, 'junk'], total: 8, against: 7, success: true, matched: false, final: false, forced: false } },
      { t: 'check', result: { key: 'test.clerk#c1', voice: 'pride', title: 'dropped: loaded dice', difficulty: 3, dice: [7, 0], rating: 3, mods: [], total: 11, against: 3, success: true, matched: false, final: false, forced: false } },
      { t: 'check', result: { key: 'test.clerk#c1', voice: 'pride', title: 'dropped: nothing says how it came out', difficulty: 3, dice: [3, 4], rating: 3, mods: [], total: 6, against: 7, matched: false, final: false, forced: false } },
      { t: 'explosion' },
      null,
      'line',
      [],
    ];
    s['file'] = [{ text: 'kept', chapter: 'one' }, { text: 'kept, chapter forgotten', chapter: 'ninety' }, { text: 7 }, null, 'leaf', { text: 'x'.repeat(10_000), chapter: null }];
  });
  assert.deepEqual(
    state.record.map((e) => (e.t === 'line' || e.t === 'echo' ? `${e.t} ${e.text}` : e.t === 'notice' ? `notice ${e.notice.kind}` : e.t === 'check' ? `check ${e.result.title}` : e.t)),
    ['line kept', 'line kept, gate and all', 'line kept without its broken gate', 'echo kept', 'notice meter', 'notice point', 'notice voice', 'coincidence', 'chapter', 'place', 'check kept'],
  );
  assert.equal(state.record[2]?.t === 'line' && 'gate' in state.record[2], false);
  assert.deepEqual(state.record[6], { t: 'notice', notice: { kind: 'voice', id: 'lungs', delta: 1, habit: true } });
  assert.deepEqual(state.record[7], { t: 'coincidence', text: 'kept' });
  const kept = state.record[10];
  assert.ok(kept?.t === 'check');
  assert.deepEqual(kept.result.mods, [{ reason: 'r', n: 1 }]);
  // Whether the dice matched is read off the dice, not believed: the save said they did not.
  assert.deepEqual([kept.result.dice, kept.result.matched, kept.result.total, kept.result.against], [[4, 4], true, 8, 7]);
  assert.equal('critical' in kept.result, false);
  assert.deepEqual(state.file, [
    { text: 'kept', chapter: 'one' },
    { text: 'kept, chapter forgotten', chapter: null },
  ]);

  const long = loadWith((s) => {
    s['record'] = Array.from({ length: 5000 }, (_, i) => ({ t: 'echo', text: `echo ${i}`, action: false }));
  });
  assert.equal(long.record.length, RECORD_MAX);
  assert.deepEqual(long.record[RECORD_MAX - 1], { t: 'echo', text: 'echo 4999', action: false });
});

test('an ending the story does not have is no ending; one it has ends the game whatever else the save says', () => {
  const unknown = loadWith((s) => {
    s['ending'] = 'stranger';
  });
  assert.equal(unknown.ending, null);
  assert.notEqual(unknown.at, null);
  const ended = loadWith((s) => {
    s['ending'] = 'carried_out';
  });
  assert.equal(ended.ending, 'carried_out');
  assert.equal(ended.at, null);
  assert.deepEqual(ended.stack, []);
});

test('a save cannot reach past its own data into the language underneath', () => {
  const text = serializeState(midGame().state).replace('"flags":{', '"flags":{"__proto__":{"polluted":true},"constructor":true,').replace('"seen":{', '"seen":{"__proto__":true,"constructor":true,"toString":true,');
  assert.ok(text.includes('__proto__'));
  const loaded = loadState(story, text);
  assert.ok(loaded);
  assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
  assert.equal(Object.getPrototypeOf(loaded.state.flags), Object.prototype);
  assert.equal(Object.prototype.hasOwnProperty.call(loaded.state.seen, 'constructor'), false);
  // `constructor` is a legal flag name, so as a flag it is kept, and it is only a flag.
  assert.equal(loaded.state.flags['constructor'], true);
  assert.equal(survives(story, text), true);
});

test('random damage: characters flipped anywhere in a save never make loading throw', () => {
  const good = serializeState(midGame().state);
  let dice = seedRng(77);
  const draw = (n: number): number => {
    const r = nextRandom(dice);
    dice = r.state;
    return Math.floor(r.value * n);
  };
  const alphabet = '{}[]":,0123456789-.eE truefalsn\\u';
  let loaded = 0;
  for (let round = 0; round < 400; round++) {
    const chars = good.split('');
    for (let hit = 0; hit <= round % 4; hit++) {
      const at = draw(chars.length);
      const kind = draw(3);
      if (kind === 0) chars[at] = alphabet[draw(alphabet.length)] ?? '';
      else if (kind === 1) chars.splice(at, 1 + draw(8));
      else chars.splice(at, 0, alphabet[draw(alphabet.length)] ?? '');
    }
    if (survives(story, chars.join(''))) loaded++;
  }
  // Most flips break the JSON; some land inside a number or a word and still parse. Both must be handled.
  assert.ok(loaded > 0 && loaded < 400, `${loaded} of 400 damaged saves still loaded`);
});
