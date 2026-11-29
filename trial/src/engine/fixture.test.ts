// The engine and the real compiler, together. Every other engine test plays
// stories built by hand; this one compiles the fixture script through
// src/story/parse.ts and plays that, so that a disagreement between what the
// compiler produces and what the engine expects shows up here.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Engine, GameEvent, Story } from '../contracts.ts';
import { parseStory } from '../story/parse.ts';
import { playThrough, sweep } from './bot.ts';
import { createEngine } from './engine.ts';
import { loadState, serializeState } from './save.ts';
import { act, brief, corridorStory, labels, lines, seedFor } from './testkit.ts';

function compileFixture(): Story {
  const file = fileURLToPath(new URL('../story/fixtures/sample.docket', import.meta.url));
  const { story, diagnostics } = parseStory([{ name: 'sample.docket', text: readFileSync(file, 'utf8') }]);
  const errors = diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.file}:${d.line} ${d.message}`);
  assert.deepEqual(errors, []);
  assert.ok(story, 'the fixture compiles');
  return story;
}

const story = compileFixture();

/**
 * The events that are not lines, in brief. Lines carry typography the compiler
 * adds and are checked separately; checks are named by their voice, because
 * how the compiler spells its keys is its own business.
 */
const happenings = (events: readonly GameEvent[]): string[] =>
  events.filter((e) => e.t !== 'line').map((e) => (e.t === 'check' ? `check ${e.result.voice} ${e.result.success ? 'pass' : 'fail'}` : (brief([e])[0] ?? '')));

function begin(seed: number, build: string, before: string[] = []): { engine: Engine; opening: ReturnType<Engine['start']> } {
  const engine = createEngine(story);
  return { engine, opening: engine.start({ seed, before, build }) };
}

test('the fixture compiles into a story the engine can start', () => {
  const { engine, opening } = begin(1, 'thinker');
  assert.deepEqual(brief(opening), [
    'chapter one',
    'xp 10',
    'place test.corridor',
    'counter money +5',
    'item apple gained',
    'task find_office opened',
    'line You have been told to come, and not told where.',
    // Reason is 4 (the gate wants 3) and Lungs is 2 (the gate wants less than 3): both speak.
    'line Then the first question is where. Ask somebody who is sitting down.',
    'line Five flights. You counted them with your chest.',
  ]);
  assert.deepEqual(engine.state.ratings, { reason: 4, pride: 3, lungs: 2, accused: 0, doorkeeper: 0 });
  assert.deepEqual(engine.state.meters, { breath: 3, nerve: 3 });
  assert.equal(engine.state.clock, 9 * 3600 + 3 * 20);
  assert.equal(engine.state.story, story.version);
  const view = engine.view();
  assert.ok(view.mode === 'explore');
  assert.equal(view.place.art, 'corridor');
  assert.deepEqual(labels(engine), ['The man on the bench', 'Something on the floor', 'Stand and breathe']);
  assert.equal(view.place.spots[0]?.character, 'clerk');

  // The walker hears neither voice (Reason 2, Lungs 5), and a returning player gets a line of his own.
  assert.equal(lines(begin(1, 'walker').opening).length, 1);
  assert.deepEqual(lines(begin(1, 'walker', ['walked_out']).opening)[1], 'You have been here before. The benches have not.');
});

test('a scripted path to the first ending: through the door nobody opened for him, and out', () => {
  const { engine } = begin(1, 'thinker');

  assert.deepEqual(brief(act(engine, 'The man on the bench')), ['line Yes?']);
  assert.deepEqual(labels(engine), [
    'Where is the office?',
    'Is this a joke?',
    'I am not accustomed to waiting in corridors.',
    'Read the notice on the wall behind him.',
    'Go through the door behind him without being asked.',
    'Should I write it all down?',
    'Leave him to his bench.',
  ]);
  // The door is on offer, so the Doorkeeper has seen it and grows by it.
  assert.equal(Object.keys(engine.state.doorsSeen).length, 1);
  assert.equal(engine.rating('doorkeeper'), 1);

  const asked = act(engine, 'Where is the office?');
  assert.deepEqual(happenings(asked), ['echo Where is the office?', 'xp 20']);
  assert.equal(lines(asked).length, 3);
  assert.ok(!labels(engine).includes('Where is the office?'), 'a ONCE option goes when picked');

  const through = act(engine, 'Go through the door behind him without being asked.');
  assert.deepEqual(brief(through), [
    'echo Go through the door behind him without being asked.',
    'line Nobody stops you. The door was never locked.',
    // The Accused has nothing to say yet: the file is empty.
    'task find_office done',
    'place test.office',
    // Leaving the conversation in a new place lets the place speak.
    'chapter two',
    'xp 10',
    'line There is a desk. Nobody is at it.',
  ]);
  assert.equal(engine.state.location, 'test.office');
  assert.equal(engine.state.chapter, 'two');
  assert.equal(Object.keys(engine.state.doorsTried).length, 1);
  assert.equal(engine.rating('doorkeeper'), 0);
  assert.equal(engine.state.tasks['find_office'], 'done');
  assert.deepEqual(labels(engine), ['The desk', 'Back to the corridor']);

  assert.deepEqual(brief(act(engine, 'The desk')), ['line A file lies open on the desk. It is yours.']);
  assert.deepEqual(lines(act(engine, 'Read it.')), ['You read it. It describes this moment, including the reading.']);
  assert.deepEqual(happenings(act(engine, 'Eat the apple.')), ['echo Eat the apple.', 'item apple lost']);
  assert.deepEqual(labels(engine), ['I am leaving.', 'Step back from the desk.']);

  const leaving = act(engine, 'I am leaving.');
  assert.deepEqual(brief(leaving), ['echo I am leaving.', 'line Nobody stops you. Nobody was ever going to.', 'ending walked_out']);
  assert.deepEqual(engine.view(), { mode: 'ended', ending: 'walked_out' });
  assert.equal(engine.state.xp, 40);
  assert.equal(engine.state.points, 0);
  assert.deepEqual(engine.state.file, []);
});

test('a scripted path to the other ending: an idea that costs him his nerve, a snub, and three bad breaths', () => {
  // Four rolls in a row that add up to 5 or less: one for the snub and three for the breathing.
  const low = (a: number, b: number): boolean => a + b <= 5 && a + b > 2;
  const { engine } = begin(seedFor(low, low, low, low), 'thinker');

  act(engine, 'The man on the bench');
  assert.deepEqual(happenings(act(engine, 'Should I write it all down?')), ['echo Should I write it all down?', 'idea whole_life offered']);
  // Taking up the endless idea lowers what Nerve can hold, and what it holds with it.
  assert.equal(engine.takeUpIdea('whole_life'), true);
  assert.equal(engine.rating('reason'), 5);
  assert.equal(engine.meterMax('nerve'), 2);
  assert.equal(engine.state.meters['nerve'], 2);

  const snubbed = act(engine, 'I am not accustomed to waiting in corridors.');
  assert.deepEqual(happenings(snubbed), ['echo I am not accustomed to waiting in corridors.', 'counter rank +1', 'check pride fail', 'xp 5', 'meter nerve -1']);
  assert.deepEqual(lines(snubbed), ['Nobody is.']);
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  const again = view.options.find((o) => o.label === 'I am not accustomed to waiting in corridors.');
  assert.equal(again?.check?.locked, true);
  assert.equal(again?.tag, 'rank');

  // He did not try the door, and the Doorkeeper, grown by one, mentions it.
  assert.deepEqual(brief(act(engine, 'Leave him to his bench.')), ['echo Leave him to his bench.', 'line You did not try the door. I only mention it.']);
  assert.equal(engine.view().mode, 'explore');

  for (const breathLeft of [2, 1]) {
    const breath = act(engine, 'Stand and breathe');
    // `visits` is a hidden counter: it goes up without a word.
    assert.deepEqual(happenings(breath), ['check lungs fail', 'xp 5', 'meter breath -1']);
    assert.equal(engine.state.counters['visits'], 3 - breathLeft);
    assert.equal(engine.state.meters['breath'], breathLeft);
  }
  const last = act(engine, 'Stand and breathe');
  assert.deepEqual(happenings(last), ['check lungs fail', 'xp 5', 'meter breath -1', 'ending carried_out']);
  assert.deepEqual(lines(last), [
    'You breathe in and there is less of you than before.',
    // Breath is empty: the ZERO node cuts in before the rest of the node, and with so little nerve left it does not return.
    'The corridor tilts. Two people you have never seen take you under the arms.',
    'They carry you to the stairs, and down them, and that is that.',
  ]);
  assert.deepEqual(engine.view(), { mode: 'ended', ending: 'carried_out' });
  assert.equal(engine.state.tally.collapses, 1);
  assert.equal(engine.state.tally.checksFailed, 4);
  assert.equal(engine.state.tally.checksPassed, 0);
});

test('the rest of the fixture: the badge, the passed check, the file, the usher, the matured idea', () => {
  const pass = (a: number, b: number): boolean => a + b >= 8 && a + b < 12;
  const { engine } = begin(seedFor(pass), 'walker');
  act(engine, 'Something on the floor');
  assert.deepEqual(happenings(act(engine, 'Pin it to your lapel.')), ['echo Pin it to your lapel.', 'item badge gained']);
  assert.equal(engine.rating('pride'), 3);
  assert.ok(!labels(engine).includes('Something on the floor'), 'a ONCE spot goes when used');

  act(engine, 'The man on the bench');
  act(engine, 'Is this a joke?');
  assert.equal(engine.takeUpIdea('all_a_joke'), true);
  assert.equal(engine.rating('reason'), 1);
  assert.ok(!labels(engine).includes('Is this a joke?'));

  const view = engine.view();
  assert.ok(view.mode === 'choice');
  const boast = view.options.find((o) => o.check?.voice === 'pride');
  assert.deepEqual(boast?.check?.mods, [
    { reason: 'You are wearing a badge', n: 1, active: true },
    { reason: 'You are short of breath', n: -1, active: false },
  ]);

  const boasted = act(engine, 'I am not accustomed to waiting in corridors.');
  assert.deepEqual(happenings(boasted), ['echo I am not accustomed to waiting in corridors.', 'counter rank +1', 'check pride pass', 'xp 5', 'counter defiance +1']);
  assert.deepEqual(engine.state.file, [{ text: 'The accused stated that he was not accustomed to waiting.', chapter: 'one' }]);
  assert.ok(!labels(engine).includes('I am not accustomed to waiting in corridors.'), 'a passed check is not offered again');

  act(engine, 'Where is the office?');
  // Leaving now lets the corridor's ENTER line fire: he has talked to the clerk.
  const left = act(engine, 'Leave him to his bench.');
  assert.deepEqual(happenings(left), ['echo Leave him to his bench.', 'task find_office done']);
  assert.equal(lines(left).length, 3); // the Doorkeeper, the usher, and the usher on what the clerk said
  assert.deepEqual(labels(engine), ['The man on the bench', 'Stand and breathe', 'The office door']);
  assert.equal(lines(act(engine, 'The man on the bench')).length, 1); // he only tells you to go in

  // Enough has been read by now for the ten-minute idea to have matured on its own.
  while (engine.state.ideas['all_a_joke']?.status === 'mulling') act(engine, 'The man on the bench');
  assert.equal(engine.state.ideas['all_a_joke']?.status, 'held');
  assert.equal(engine.rating('pride'), 4);
  assert.equal(engine.meterMax('nerve'), 4);

  const arriving = act(engine, 'The office door');
  assert.deepEqual(happenings(arriving), ['place test.office', 'chapter two', 'xp 10']);
  act(engine, 'The desk');
  // Reason is 2 again, but he knows it is no joke.
  assert.deepEqual(lines(act(engine, 'Read it.')), ['You read what you can. It is not a joke.']);
  const leaving = act(engine, 'I am leaving.');
  assert.deepEqual(lines(leaving).at(-1), 'The accused left of his own accord.');
  assert.equal(engine.state.file.length, 2);
  assert.equal(engine.state.file[1]?.chapter, 'two');
  assert.equal(engine.rating('accused'), 1); // two leaves, one rating for every two
  assert.equal(engine.state.ending, 'walked_out');
});

test('a sweep over the fixture: no run is stuck or errors, both endings are reached, nothing is dead', () => {
  const report = sweep(story, { runs: 1000 });
  assert.deepEqual(report.stuck, []);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stepLimit, []);
  assert.equal(report.finished, 1000);
  assert.ok((report.endings['walked_out'] ?? 0) > 0, 'walked_out is reached');
  assert.ok((report.endings['carried_out'] ?? 0) > 0, 'carried_out is reached');
  assert.deepEqual(report.endingsNeverReached, []);
  assert.deepEqual(report.nodesNeverEntered, []);
  assert.deepEqual(report.optionsNeverPicked, []);
  assert.deepEqual(report.locationsNeverVisited, []);
});

test('a game of the compiled fixture survives saving and loading at every step', () => {
  const engine = createEngine(story);
  engine.start({ seed: 8, before: [], build: 'thinker' });
  for (const label of ['The man on the bench', 'Is this a joke?', 'I am not accustomed to waiting in corridors.', 'Leave him to his bench.', 'Stand and breathe']) {
    act(engine, label);
    const loaded = loadState(story, serializeState(engine.state));
    assert.ok(loaded && !loaded.revised, label);
    assert.deepEqual(loaded.state, engine.state, label);
  }
});

test('the compiled fixture and the copy of it built by hand play the same games', () => {
  // src/engine/testkit.ts keeps a hand-built copy of this story for the other engine tests. If the
  // two ever play differently, either the copy has drifted or the testkit flattens a construct
  // differently from the compiler, and tests built on it prove less than they seem to.
  const hand = corridorStory();
  for (let seed = 1; seed <= 60; seed++) {
    for (const policy of ['explorer', 'random'] as const) {
      for (const build of ['thinker', 'walker']) {
        const real = playThrough(story, { seed, policy, build });
        const copy = playThrough(hand, { seed, policy, build });
        const shape = (run: typeof real): unknown => [run.stopped, run.ending, run.steps, run.lines, run.checksPassed, run.checksFailed, run.nodes, run.locations, run.options.length];
        assert.deepEqual(shape(real), shape(copy), `seed ${seed}, ${policy}, ${build}`);
      }
    }
  }
});
