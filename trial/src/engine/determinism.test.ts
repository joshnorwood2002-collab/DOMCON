// The same story, the same new game and the same calls must always give the
// same events. Tests, replays of bug reports and the bot all rest on it, and a
// saved game must go on rolling what it would have rolled.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Engine, GameEvent, NewGame } from '../contracts.ts';
import { createEngine } from './engine.ts';
import { nextRandom, seedRng } from './rng.ts';
import { loadState, serializeState } from './save.ts';
import { corridorStory } from './testkit.ts';

const story = corridorStory();

/**
 * A player made of a list of numbers: each step it does the n-th thing that
 * can be done. The numbers come from `script`, not from the game, so two
 * engines given the same script are asked for exactly the same calls.
 */
function step(engine: Engine, n: number): { call: string; events: GameEvent[] } | null {
  const view = engine.view();
  if (view.mode === 'ended' || view.mode === 'unstarted') return null;
  // Every few steps, something from the sheet as well.
  if (n % 5 === 0) {
    for (const id of Object.keys(story.ideas)) engine.takeUpIdea(id);
    engine.spendPoint(Object.keys(story.voices)[n % 3] ?? 'reason');
  }
  if (n % 23 === 0) engine.dropIdea(Object.keys(story.ideas)[n % 2] ?? '');
  if (n % 17 === 0 && (engine.state.items['apple'] ?? 0) > 0) return { call: 'useItem apple', events: engine.useItem('apple') };
  if (view.mode === 'choice') {
    const open = view.options.filter((o) => !o.check?.locked);
    const key = open[n % open.length]?.key ?? '';
    return { call: `choose ${key}`, events: engine.choose(key) };
  }
  const { spots, ways } = view.place;
  const i = n % (spots.length + ways.length);
  const spot = spots[i];
  if (spot) return { call: `interact ${spot.key}`, events: engine.interact(spot.key) };
  const key = ways[i - spots.length]?.key ?? '';
  return { call: `travel ${key}`, events: engine.travel(key) };
}

function script(seed: number, length: number): number[] {
  let state = seedRng(seed);
  return Array.from({ length }, () => {
    const r = nextRandom(state);
    state = r.state;
    return Math.floor(r.value * 1000);
  });
}

function play(engine: Engine, numbers: readonly number[]): { calls: string[]; events: GameEvent[] } {
  const calls: string[] = [];
  const events: GameEvent[] = [];
  for (const n of numbers) {
    const done = step(engine, n);
    if (!done) break;
    calls.push(done.call);
    events.push(...done.events);
  }
  return { calls, events };
}

const game = (seed: number): NewGame => ({ seed, before: ['walked_out'], build: 'thinker' });

test('two engines given the same calls produce identical events and end in identical states', () => {
  let checks = 0;
  let coincidences = 0;
  let habits = 0;
  for (const seed of [1, 2, 3, 44, 1000, 1001, 1002, 1003]) {
    const numbers = script(seed * 7, 300);
    const a = createEngine(story);
    const b = createEngine(story);
    const openingA = a.start(game(seed));
    const openingB = b.start(game(seed));
    assert.deepEqual(openingA, openingB);
    const playedA = play(a, numbers);
    const playedB = play(b, numbers);
    assert.deepEqual(playedA.calls, playedB.calls);
    assert.deepEqual(playedA.events, playedB.events);
    assert.deepEqual(a.state, b.state);
    assert.ok(playedA.calls.length >= 3, `seed ${seed} played ${playedA.calls.length} steps`);
    checks += playedA.events.filter((e) => e.t === 'check').length;
    coincidences += playedA.events.filter((e) => e.t === 'coincidence').length;
    habits += playedA.events.filter((e) => e.t === 'notice' && e.notice.kind === 'voice' && e.notice.habit).length;
    assert.equal(a.view().mode, 'ended');
  }
  // The comparison is only worth something if dice were rolled along the way, and if the
  // things that hang on the dice (a coincidence drawn, a voice grown by habit) happened too.
  assert.ok(checks >= 10, `only ${checks} checks were rolled`);
  assert.ok(coincidences >= 1, 'no coincidence was drawn');
  assert.ok(habits >= 1, 'no voice grew by habit');
});

test('the dice follow the seed: another seed rolls differently', () => {
  const rolls = (seed: number): string => {
    const engine = createEngine(story);
    engine.start(game(seed));
    const view = engine.view();
    assert.ok(view.mode === 'explore');
    const breathe = view.place.spots.find((s) => s.label === 'Stand and breathe')?.key ?? '';
    const dice: string[] = [];
    for (let i = 0; i < 6 && engine.view().mode === 'explore'; i++) {
      for (const e of engine.interact(breathe)) if (e.t === 'check') dice.push(e.result.dice.join(''));
    }
    return dice.join(' ');
  };
  assert.equal(rolls(1), rolls(1));
  const different = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(rolls));
  assert.ok(different.size >= 7, `eight seeds gave only ${different.size} different openings`);
});

test('a game saved and loaded at any step goes on to the very same events', () => {
  const numbers = script(99, 120);
  const straight = createEngine(story);
  straight.start(game(12));
  const whole = play(straight, numbers);
  assert.ok(whole.calls.length >= 20, 'the game is long enough to be cut in several places');

  for (const cut of [0, 1, 5, 12, whole.calls.length - 1]) {
    const first = createEngine(story);
    first.start(game(12));
    const before = play(first, numbers.slice(0, cut));
    const loaded = loadState(story, serializeState(first.state));
    assert.ok(loaded && !loaded.revised);
    const second = createEngine(story);
    second.load(loaded.state);
    const after = play(second, numbers.slice(cut));
    assert.deepEqual([...before.calls, ...after.calls], whole.calls, `cut at ${cut}`);
    assert.deepEqual([...before.events, ...after.events], whole.events, `cut at ${cut}`);
    assert.deepEqual(second.state, straight.state, `cut at ${cut}`);
  }
});

test('nothing reads the wall clock or Math.random', () => {
  const random = Math.random;
  const now = Date.now;
  const RealDate = Date;
  let touched = 0;
  Math.random = () => {
    touched++;
    return 0.5;
  };
  Date.now = () => {
    touched++;
    return 0;
  };
  // `new Date()` is the other way to ask what time it is.
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args: ConstructorParameters<typeof Date>[]) {
      touched++;
      return Reflect.construct(target, args) as object;
    },
  });
  try {
    const engine = createEngine(story);
    engine.start(game(3));
    play(engine, script(3, 200));
    loadState(story, serializeState(engine.state));
  } finally {
    Math.random = random;
    Date.now = now;
    globalThis.Date = RealDate;
  }
  assert.equal(touched, 0);
});

test('the events a call returns are the ones it added to the record', () => {
  const engine = createEngine(story);
  const all: GameEvent[] = [...engine.start(game(4))];
  all.push(...play(engine, script(4, 40)).events);
  const kept = all.filter((e) => e.t !== 'sound');
  // The sheet may add a quiet notice of its own (a meter cut down to a lowered maximum), so compare what the calls returned as a subsequence.
  let i = 0;
  for (const e of engine.state.record) if (i < kept.length && e === kept[i]) i++;
  assert.equal(i, kept.length);
});
