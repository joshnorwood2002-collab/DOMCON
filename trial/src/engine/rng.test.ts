// The dice must be fair enough to play with and exactly repeatable: a saved
// game has to go on rolling what it would have rolled.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRandom, pickIndex, rollDie, seedRng } from './rng.ts';

test('the same seed gives the same state and the same sequence', () => {
  const run = (seed: number): number[] => {
    let state = seedRng(seed);
    const dice: number[] = [];
    for (let i = 0; i < 50; i++) {
      const r = rollDie(state);
      state = r.state;
      dice.push(r.die);
    }
    return dice;
  };
  assert.deepEqual(run(7), run(7));
  assert.notDeepEqual(run(7), run(8));
});

test('the state is always a whole number that fits in 32 bits, whatever the seed', () => {
  for (const seed of [0, 1, -1, 2 ** 40, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    let state = seedRng(seed);
    for (let i = 0; i < 20; i++) {
      assert.ok(Number.isInteger(state) && state >= 0 && state <= 0xffffffff, `seed ${seed} gave state ${state}`);
      const r = nextRandom(state);
      assert.ok(r.value >= 0 && r.value < 1);
      state = r.state;
    }
  }
});

test('a sequence carries on from a stored state exactly as if it had never stopped', () => {
  let state = seedRng(99);
  for (let i = 0; i < 10; i++) state = nextRandom(state).state;
  const stored = JSON.parse(JSON.stringify(state)) as number;
  assert.equal(nextRandom(stored).value, nextRandom(state).value);
});

test('dice land on 1 to 6 and on each face about as often as the others', () => {
  const faces = [0, 0, 0, 0, 0, 0, 0];
  let state = seedRng(2024);
  const rolls = 60_000;
  for (let i = 0; i < rolls; i++) {
    const r = rollDie(state);
    state = r.state;
    assert.ok(r.die >= 1 && r.die <= 6);
    faces[r.die] = (faces[r.die] ?? 0) + 1;
  }
  for (let face = 1; face <= 6; face++) {
    const share = (faces[face] ?? 0) / rolls;
    assert.ok(Math.abs(share - 1 / 6) < 0.01, `face ${face} came up ${share}`);
  }
});

test('neighbouring seeds do not open with the same rolls', () => {
  const openings = new Set<string>();
  for (let seed = 1; seed <= 200; seed++) {
    const a = rollDie(seedRng(seed));
    const b = rollDie(a.state);
    const c = rollDie(b.state);
    openings.add(`${a.die}${b.die}${c.die}`);
  }
  // 216 possible openings; 200 seeds that were all alike would find very few of them.
  assert.ok(openings.size > 100, `only ${openings.size} different openings`);
});

test('pickIndex stays inside the list', () => {
  let state = seedRng(5);
  for (let i = 0; i < 1000; i++) {
    const r = pickIndex(state, 3);
    state = r.state;
    assert.ok(r.index >= 0 && r.index < 3);
  }
  assert.equal(pickIndex(state, 1).index, 0);
});
