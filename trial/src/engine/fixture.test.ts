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
import type { Roll } from './testkit.ts';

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

test('the fixture compiles into the tables the engine plays by', () => {
  // The things the settled rules added, as the compiler hands them over.
  assert.deepEqual(story.rules, { maxRating: 6, attemptsPerPoint: 2, pointsPerChapter: 1, pencilSlots: 2, leavesPerStage: 2 });
  assert.equal(story.voices['pride']?.cap, 'nerve');
  assert.deepEqual([story.voices['doorkeeper']?.locked, story.voices['doorkeeper']?.unrolled, story.voices['reason']?.unrolled], [true, true, false]);
  assert.deepEqual(story.voices['accused']?.grows, { kind: 'special', id: 'leaves', per: 2 });
  assert.deepEqual([story.counters['rank']?.kind, story.counters['rank']?.feeds, story.counters['use']?.kind], ['habit', 'use', 'conduct']);
  assert.equal(story.ideas['all_a_joke']?.entry, 'The accused submitted that the matter was a joke.');
  assert.equal(story.ideas['whole_life']?.endless, true);
  assert.deepEqual([story.chapters['one']?.month, story.chapters['two']?.month], [1, 2]);
  assert.deepEqual(
    story.coincidences.map((c) => [c.key, c.cond !== undefined]),
    [
      ['coincidence#1', true],
      ['coincidence#2', false],
      ['coincidence#3', false],
    ],
  );
});

test('the fixture compiles into a story the engine can start', () => {
  const { engine, opening } = begin(1, 'thinker');
  assert.deepEqual(brief(opening), [
    // The first chapter of a game brings no points.
    'chapter one',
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
  assert.equal(engine.state.points, 0);
  assert.equal(engine.state.story, story.version);
  assert.equal(engine.stage(), 1);
  assert.deepEqual(engine.pencilSlots(), { used: 0, total: 2 });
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
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  assert.deepEqual(
    view.options.map((o) => o.door),
    [false, false, false, false, true, false, false],
  );
  // Pride 3 against 3: his die need only not be behind, 21 ways in 36. Reason 4 against 6: ahead by two, 10 in 36.
  assert.deepEqual(
    view.options.flatMap((o) => (o.check ? [[o.check.voice, o.check.difficulty, Math.round(o.check.chance * 36), o.check.final]] : [])),
    [
      ['pride', 3, 21, false],
      ['reason', 6, 10, true],
    ],
  );

  const asked = act(engine, 'Where is the office?');
  assert.deepEqual(happenings(asked), ['echo Where is the office?', 'point']);
  assert.equal(lines(asked).length, 3);
  assert.ok(!labels(engine).includes('Where is the office?'), 'a ONCE option goes when picked');
  assert.equal(engine.state.points, 1);
  assert.equal(engine.spendPoint('doorkeeper'), false, 'a locked voice takes no points');
  assert.equal(engine.spendPoint('reason'), true);
  assert.equal(engine.rating('reason'), 5);

  const through = act(engine, 'Go through the door behind him without being asked.');
  assert.deepEqual(brief(through), [
    'echo Go through the door behind him without being asked.',
    'line Nobody stops you. The door was never locked.',
    // The Accused has nothing to say yet: the file is empty.
    'task find_office done',
    'place test.office',
    // Leaving the conversation in a new place lets the place speak. A chapter after the first brings a point.
    'chapter two',
    'point',
    'line There is a desk. Nobody is at it.',
  ]);
  assert.equal(engine.state.location, 'test.office');
  assert.equal(engine.state.chapter, 'two');
  assert.equal(Object.keys(engine.state.doorsTried).length, 1);
  assert.equal(engine.rating('doorkeeper'), 0);
  assert.equal(engine.state.tasks['find_office'], 'done');
  assert.deepEqual(labels(engine), ['The desk', 'Back to the corridor']);

  assert.deepEqual(brief(act(engine, 'The desk')), ['line A file lies open on the desk. It is yours.']);
  // Nothing is in pencil, so there is nothing to write out in ink.
  assert.deepEqual(labels(engine), ['Read it.', 'Eat the apple.', 'I am leaving.', 'Step back from the desk.']);
  assert.deepEqual(lines(act(engine, 'Read it.')), ['You read it. It describes this moment, including the reading.']);
  assert.deepEqual(happenings(act(engine, 'Eat the apple.')), ['echo Eat the apple.', 'item apple lost']);
  assert.deepEqual(labels(engine), ['I am leaving.', 'Step back from the desk.']);

  // The second month, but the file is empty and the proceedings are still at their first stage: the file notes nothing.
  const leaving = act(engine, 'I am leaving.');
  assert.deepEqual(brief(leaving), ['echo I am leaving.', 'line Nobody stops you. Nobody was ever going to.', 'ending walked_out']);
  assert.deepEqual(engine.view(), { mode: 'ended', ending: 'walked_out' });
  assert.equal(engine.state.points, 1);
  assert.deepEqual(engine.state.file, []);
  assert.equal(engine.stage(), 1);
});

test('a scripted path to the other ending: a paragraph that costs him his nerve, a snub, and three bad breaths', () => {
  // Four rolls in which his die is behind the Court's, the last by two or more. None is a matched
  // pair, so no coincidence is drawn and the rolls come one straight after the other.
  const behind: Roll = (k, court) => k < court;
  const wellBehind: Roll = (k, court) => k - court <= -2;
  const { engine } = begin(seedFor(behind, behind, behind, wellBehind), 'thinker');

  act(engine, 'The man on the bench');
  assert.deepEqual(happenings(act(engine, 'Should I write it all down?')), ['echo Should I write it all down?', 'idea whole_life offered']);
  // Taking up the endless paragraph lowers what Nerve can hold, and what it holds with it.
  assert.equal(engine.takeUpIdea('whole_life'), true);
  assert.equal(engine.rating('reason'), 5);
  assert.equal(engine.meterMax('nerve'), 2);
  assert.equal(engine.state.meters['nerve'], 2);
  // And Pride is never rated above his Nerve.
  assert.equal(engine.state.ratings['pride'], 3);
  assert.equal(engine.rating('pride'), 2);

  // The habit is entered in the account of conduct it feeds, and then the roll: 2 and his die against 3 and the Court's.
  const snubbed = act(engine, 'I am not accustomed to waiting in corridors.');
  assert.deepEqual(happenings(snubbed), ['echo I am not accustomed to waiting in corridors.', 'counter rank +1', 'counter use +1', 'check pride fail', 'meter nerve -1']);
  assert.deepEqual(lines(snubbed), ['Nobody is.']);
  const view = engine.view();
  assert.ok(view.mode === 'choice');
  const again = view.options.find((o) => o.label === 'I am not accustomed to waiting in corridors.');
  assert.equal(again?.check?.locked, true);
  assert.equal(again?.check?.rating, 1); // the snub cost him nerve, and with it pride
  assert.equal(again?.tag, 'rank');

  // He did not try the door, and the Doorkeeper, grown by one, mentions it.
  assert.deepEqual(brief(act(engine, 'Leave him to his bench.')), ['echo Leave him to his bench.', 'line You did not try the door. I only mention it.']);
  assert.equal(engine.view().mode, 'explore');

  // `visits` is a hidden counter: it goes up without a word.
  assert.deepEqual(happenings(act(engine, 'Stand and breathe')), ['check lungs fail', 'meter breath -1']);
  // The second attempt with Lungs is the one habit rewards, fail or not. It makes room for breath; it does not give any.
  assert.deepEqual(happenings(act(engine, 'Stand and breathe')), ['check lungs fail', 'voice lungs +1 by habit', 'meter breath -1']);
  assert.deepEqual([engine.state.counters['visits'], engine.state.meters['breath'], engine.meterMax('breath'), engine.rating('lungs')], [2, 1, 4, 3]);
  const last = act(engine, 'Stand and breathe');
  assert.deepEqual(happenings(last), ['check lungs fail', 'meter breath -1', 'ending carried_out']);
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
  assert.deepEqual(engine.state.attempts, { pride: 1, lungs: 1 });
});

test('the rest of the fixture: the badge, the passed check, the file, the usher, the evening at the desk', () => {
  const ahead: Roll = (k, court) => k > court;
  const { engine } = begin(seedFor(ahead), 'walker');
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
  assert.deepEqual(happenings(boasted), ['echo I am not accustomed to waiting in corridors.', 'counter rank +1', 'counter use +1', 'check pride pass', 'counter defiance +1']);
  assert.deepEqual(engine.state.file, [{ text: 'The accused stated that he was not accustomed to waiting.', chapter: 'one' }]);
  assert.ok(!labels(engine).includes('I am not accustomed to waiting in corridors.'), 'a passed check is not offered again');

  assert.deepEqual(happenings(act(engine, 'Where is the office?')), ['echo Where is the office?', 'point']);
  // Leaving now lets the corridor's ENTER line fire: he has talked to the clerk.
  const left = act(engine, 'Leave him to his bench.');
  assert.deepEqual(happenings(left), ['echo Leave him to his bench.', 'task find_office done']);
  assert.equal(lines(left).length, 3); // the Doorkeeper, the usher, and the usher on what the clerk said
  assert.deepEqual(labels(engine), ['The man on the bench', 'Stand and breathe', 'The office door']);
  assert.equal(lines(act(engine, 'The man on the bench')).length, 1); // he only tells you to go in

  // However long he stands about, a paragraph in pencil stays in pencil.
  for (let i = 0; i < 30; i++) act(engine, 'The man on the bench');
  assert.equal(engine.state.ideas['all_a_joke']?.status, 'mulling');

  const arriving = act(engine, 'The office door');
  assert.deepEqual(happenings(arriving), ['place test.office', 'chapter two', 'point']);
  assert.equal(engine.state.ideas['all_a_joke']?.status, 'mulling'); // nor does a new chapter ink it
  assert.equal(engine.state.points, 2);

  act(engine, 'The desk');
  assert.equal(labels(engine)[0], 'Sit down at it and write the joke out in ink.');
  const inked = act(engine, 'Sit down at it and write the joke out in ink.');
  assert.deepEqual(brief(inked), [
    'echo Sit down at it and write the joke out in ink.',
    'idea all_a_joke matured',
    // What is inked is filed: the file speaks, and has a leaf more.
    'line The accused submitted that the matter was a joke.',
    'line It takes a page. It reads worse in ink.',
  ]);
  assert.deepEqual(inked[2], { t: 'line', who: { kind: 'file' }, text: 'The accused submitted that the matter was a joke.' });
  assert.equal(engine.state.ideas['all_a_joke']?.status, 'held');
  assert.equal(engine.dropIdea('all_a_joke'), false, 'what is in ink cannot be withdrawn');
  assert.deepEqual(engine.state.file[1], { text: 'The accused submitted that the matter was a joke.', chapter: 'two' });
  // Two leaves: the second stage, and the Accused has grown by one.
  assert.equal(engine.stage(), 2);
  assert.equal(engine.rating('accused'), 1);
  // In ink it gives Pride one more and Nerve room for one more. The room is empty, and Pride
  // is never rated above the nerve he actually has: 2, the badge, the paragraph, held at 3.
  assert.equal(engine.meterMax('nerve'), 4);
  assert.equal(engine.state.meters['nerve'], 3);
  assert.equal(engine.rating('pride'), 3);
  assert.equal(engine.ratingParts('pride').reduce((sum, part) => sum + part.n, 0), 3);
  assert.equal(engine.ratingParts('pride').length, 4);
  assert.ok(!labels(engine).includes('Sit down at it and write the joke out in ink.'));

  // Reason is 2 again, but he knows it is no joke.
  assert.deepEqual(lines(act(engine, 'Read it.')), ['You read what you can. It is not a joke.']);
  // The second stage, the second month, a paragraph in ink: this time the file notes his going.
  const leaving = act(engine, 'I am leaving.');
  assert.deepEqual(lines(leaving).at(-1), 'The accused left of his own accord.');
  assert.equal(engine.state.file.length, 3);
  assert.equal(engine.state.file[2]?.chapter, 'two');
  assert.equal(engine.state.ending, 'walked_out');
});

test('a coincidence from the fixture: matched dice bring one of its sentences, and the lamp one only in the dark', () => {
  const matched: Roll = (k, court) => k === court;
  const { engine } = begin(seedFor(matched), 'thinker');
  const breath = act(engine, 'Stand and breathe');
  const said = breath.flatMap((e) => (e.t === 'coincidence' ? [e.text] : []));
  assert.equal(said.length, 1);
  // The lamps are still up, so it is one of the two that need no dark.
  assert.ok(story.coincidences.slice(1).some((c) => c.text === said[0]), said[0]);
  assert.equal(Object.keys(engine.state.coincidences).length, 1);
  assert.equal(Object.keys(engine.state.coincidences)[0]?.startsWith('coincidence#'), true);
  assert.equal(engine.state.record.some((e) => e.t === 'coincidence'), true);
});

test('a sweep over the fixture: no run is stuck or errors, both endings are reached, nothing is dead', () => {
  // The second ending wants three faints, and habit makes each breath likelier to come: about
  // one run in seven hundred is carried out. So the sweep is a long one.
  const report = sweep(story, { runs: 4000 });
  assert.deepEqual(report.stuck, []);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stepLimit, []);
  assert.equal(report.finished, 4000);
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
  const steps = [
    'The man on the bench',
    'Is this a joke?',
    'Where is the office?',
    'I am not accustomed to waiting in corridors.',
    'Leave him to his bench.',
    'Stand and breathe',
    'Stand and breathe',
    'The office door',
    'The desk',
    'Sit down at it and write the joke out in ink.',
  ];
  for (const label of steps) {
    act(engine, label);
    engine.takeUpIdea('all_a_joke');
    const loaded = loadState(story, serializeState(engine.state));
    assert.ok(loaded && !loaded.revised, label);
    assert.deepEqual(loaded.state, engine.state, label);
  }
  // The game that was saved all the way had the new things in it.
  assert.equal(engine.state.ideas['all_a_joke']?.status, 'held');
  assert.equal(engine.state.points, 2);
  assert.equal(engine.state.ratings['lungs'], 3);
});

test('the compiled fixture and the copy of it built by hand play the same games', () => {
  // src/engine/testkit.ts keeps a hand-built copy of this story for the other engine tests. If the
  // two ever play differently, either the copy has drifted or the testkit flattens a construct
  // differently from the compiler, and tests built on it prove less than they seem to.
  const hand = corridorStory();
  assert.deepEqual(story.rules, hand.rules);
  // The keys by which a save names options, checks, spots, ways, ENTER lines and coincidences are spelled the same by both.
  const keys = (s: Story): string[] => {
    const out: string[] = s.coincidences.map((c) => c.key);
    for (const node of Object.values(s.nodes)) {
      for (const op of node.ops) {
        if (op.op === 'roll') out.push(op.check.key);
        if (op.op === 'choice') for (const o of op.options) out.push(o.key, ...(o.check ? [o.check.key] : []));
      }
    }
    for (const place of Object.values(s.locations)) out.push(...place.enter.map((e) => e.key), ...place.spots.map((x) => x.key), ...place.ways.map((w) => w.key));
    return out.sort();
  };
  assert.deepEqual(keys(story), keys(hand));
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
