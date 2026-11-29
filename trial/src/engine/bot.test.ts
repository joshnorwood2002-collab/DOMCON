// The bot is itself a test instrument, so it gets tested: that its runs can
// be replayed, that each policy does what it says, and above all that a sweep
// notices the things it exists to notice: a dead end, a crash in the script,
// and content nobody ever reaches.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Story } from '../contracts.ts';
import { STUCK_AFTER, playThrough, sweep } from './bot.ts';
import type { BotPolicy } from './bot.ts';
import { check, choice, corridorStory, end, exit, fx, go, loop, makeStory, opt, roll, say } from './testkit.ts';

test('a healthy story: every run finishes, both endings are reached and nothing is dead', () => {
  const story = corridorStory();
  const report = sweep(story, { runs: 300 });
  assert.equal(report.runs, 300);
  assert.equal(report.finished, 300);
  assert.deepEqual(report.stuck, []);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stepLimit, []);
  assert.ok((report.endings['walked_out'] ?? 0) > 0 && (report.endings['carried_out'] ?? 0) > 0, JSON.stringify(report.endings));
  assert.equal((report.endings['walked_out'] ?? 0) + (report.endings['carried_out'] ?? 0), 300);
  assert.deepEqual(report.endingsNeverReached, []);
  assert.deepEqual(report.nodesNeverEntered, []);
  assert.deepEqual(report.optionsNeverPicked, []);
  assert.deepEqual(report.locationsNeverVisited, []);
  assert.ok(report.lines.min >= 4 && report.lines.min <= report.lines.average && report.lines.average <= report.lines.max);
  assert.ok(report.lines.spread > 0);
});

test('a run is decided by its seed, policy and build: playing it again gives the same run', () => {
  const story = corridorStory();
  for (const policy of ['random', 'explorer', 'first', 'last'] as const) {
    const a = playThrough(story, { seed: 21, policy, build: 'walker', maxSteps: 300 });
    const b = playThrough(story, { seed: 21, policy, build: 'walker', maxSteps: 300 });
    assert.deepEqual(a, b, policy);
    assert.equal(a.build, 'walker');
  }
  const seeds = new Set([1, 2, 3, 4, 5, 6].map((seed) => JSON.stringify(playThrough(story, { seed, policy: 'random' }).options)));
  assert.ok(seeds.size > 1, 'different seeds take different paths');
});

test("'first' takes the first thing every time, and reports what it saw on the way", () => {
  const story = corridorStory();
  const run = playThrough(story, { seed: 1, policy: 'first' });
  // First spot (the clerk), then every option from the top until the door, then the desk, down to "I am leaving."
  assert.equal(run.stopped, 'ended');
  assert.equal(run.ending, 'walked_out');
  assert.equal(run.build, 'thinker');
  assert.deepEqual(run.locations, ['test.corridor', 'test.office']);
  assert.ok(run.nodes.includes('test.clerk') && run.nodes.includes('test.desk') && !run.nodes.includes('test.breathe'));
  assert.ok(run.options.includes('test.clerk#0') && run.options.includes('test.desk#2'));
  assert.equal(run.checksPassed + run.checksFailed, 2);
  assert.ok(run.steps >= 8 && run.steps <= 12, `steps: ${run.steps}`);
  assert.ok(run.lines > 10);
  assert.equal(run.error, null);
  assert.match(run.lastAction ?? '', /^choose test\.desk#2/);
});

const hub = (): Story =>
  makeStory({
    endings: ['out'],
    locations: { 'a.hall': { spots: ['a.hub'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.hub': [choice(opt('A', [loop()]), opt('B', [loop()]), opt('C', [loop()]), opt('D', [loop()]), opt('E', [loop()]), opt('Out', [end('out')]))],
    },
  });

test("'explorer' tries everything it has not tried before repeating itself", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const picks: string[] = [];
    const run = playThrough(hub(), { seed, policy: 'explorer', trace: (action) => (action.startsWith('choose') ? picks.push(action) : 0) });
    // Six options, none tried twice: it ends the moment it gets round to "Out", having repeated nothing.
    assert.equal(run.stopped, 'ended');
    assert.equal(new Set(picks).size, picks.length, picks.join(', '));
  }
  // The random policy, by contrast, repeats itself sooner or later.
  const repeats = [1, 2, 3, 4, 5, 6, 7, 8].some((seed) => {
    const picks: string[] = [];
    playThrough(hub(), { seed, policy: 'random', trace: (action) => (action.startsWith('choose') ? picks.push(action) : 0) });
    return new Set(picks).size < picks.length;
  });
  assert.equal(repeats, true);
});

test("'last' takes the last thing every time", () => {
  const run = playThrough(hub(), { seed: 1, policy: 'last' });
  assert.equal(run.ending, 'out');
  assert.equal(run.steps, 2);
  assert.deepEqual(run.options, ['a.hub#5']);
});

test('the trace hears every step with its events, in order', () => {
  const heard: string[] = [];
  let lines = 0;
  const run = playThrough(corridorStory(), {
    seed: 3,
    policy: 'explorer',
    trace: (action, events) => {
      heard.push(action);
      lines += events.filter((e) => e.t === 'line').length;
    },
  });
  assert.match(heard[0] ?? '', /^start as thinker/);
  assert.equal(lines, run.lines);
  assert.equal(heard.filter((a) => /^(choose|use|go) /.test(a)).length, run.steps);
});

// ---------------------------------------------------------------- what a sweep is for

/** A story with a way to finish and, behind one door, a room there is no way out of and nothing to do in. */
const trap = (): Story =>
  makeStory({
    endings: ['out'],
    locations: {
      'a.hall': { spots: ['a.desk'], ways: [{ to: 'b.cell', label: 'A side door' }] },
      'b.cell': { spots: [{ node: 'b.wall', label: 'The wall' }] },
    },
    nodes: {
      'a.begin': [fx('move a.hall'), say('You may go, or look around.'), exit()],
      'a.desk': [choice(opt('Sign out', [end('out')]), opt('Not yet', [exit()]))],
      'b.wall': [say('It is a wall.'), exit()],
    },
  });

test('a deliberate dead end is reported as stuck, with a seed that plays it again', () => {
  const story = trap();
  const report = sweep(story, { runs: 40 });
  assert.ok(report.stuck.length > 0, 'some runs walk into the cell');
  assert.ok(report.finished > 0, 'and some sign out');
  assert.equal(report.finished + report.stuck.length, 40);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stepLimit, []);

  for (const stuck of report.stuck) {
    assert.deepEqual(stuck.where, { chapter: null, location: 'b.cell', node: null });
    assert.match(stuck.error ?? '', /nothing new was seen and nothing changed/);
    assert.match(stuck.lastAction ?? '', /The wall/);
  }
  // The report carries everything needed to see it happen again.
  const one = report.stuck[0];
  assert.ok(one);
  const again = playThrough(story, { seed: one.seed, policy: one.policy, ...(one.build === null ? {} : { build: one.build }), before: one.before });
  assert.equal(again.stopped, 'stuck');
  assert.equal(again.ending, null);
  assert.equal(again.steps, one.steps);
  assert.deepEqual(again.where, one.where);
  // It gave the wall a fair number of tries before giving up.
  assert.ok(again.steps >= STUCK_AFTER && again.steps < STUCK_AFTER + 20, `steps: ${again.steps}`);
});

test('a place with nothing in it at all is a dead end at once', () => {
  const story = makeStory({ locations: { 'a.void': {} }, nodes: { 'a.begin': [fx('move a.void'), exit()] } });
  const run = playThrough(story, { seed: 1, policy: 'random' });
  assert.equal(run.stopped, 'stuck');
  assert.equal(run.steps, 0);
  assert.match(run.error ?? '', /a\.void/);
});

test('going round and round while something still changes is not stuck: it runs to the step limit', () => {
  const story = makeStory({
    counters: ['laps'],
    locations: { 'a.track': { spots: ['a.lap'] } },
    nodes: { 'a.begin': [fx('move a.track'), exit()], 'a.lap': [fx('add laps 1'), exit()] },
  });
  const run = playThrough(story, { seed: 1, policy: 'random', maxSteps: 900 });
  assert.equal(run.stopped, 'step-limit');
  assert.equal(run.steps, 900);
  const report = sweep(story, { runs: 4, maxSteps: 500 });
  assert.equal(report.stepLimit.length, 4);
  assert.deepEqual(report.stuck, []);
  assert.equal(report.finished, 0);
  assert.deepEqual(report.lines, { average: 0, min: 0, max: 0, spread: 0 });
});

test('dice alone are not progress: a room where only a roll happens is a dead end', () => {
  const story = makeStory({
    locations: { 'a.room': { spots: ['a.try'] } },
    nodes: { 'a.begin': [fx('move a.room'), exit()], 'a.try': [roll('reason', 9, 'Think', { pass: [say('yes')], fail: [say('no')] }), exit()] },
  });
  assert.equal(playThrough(story, { seed: 1, policy: 'random' }).stopped, 'stuck');
});

test('a bug in the script is reported as an error, with where it happened and how to get there', () => {
  const story = makeStory({
    endings: ['out'],
    locations: { 'a.hall': { spots: ['a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.desk': [choice(opt('Sign out', [end('out')]), opt('Open the trapdoor', [go('a.cellar')]))],
    },
  });
  const report = sweep(story, { runs: 30 });
  assert.ok(report.errored.length > 0 && report.finished > 0);
  assert.equal(report.errored.length + report.finished, 30);
  const one = report.errored[0];
  assert.ok(one);
  assert.match(one.error ?? '', /a\.cellar/);
  assert.match(one.lastAction ?? '', /Open the trapdoor/);
  assert.deepEqual(one.where, { chapter: null, location: 'a.hall', node: 'a.desk' });
  const again = playThrough(story, { seed: one.seed, policy: one.policy });
  assert.equal(again.stopped, 'error');
  assert.equal(again.error, one.error);

  // A story that cannot even begin.
  const broken = playThrough(makeStory({ nodes: { 'a.begin': [exit()] } }), { seed: 1, policy: 'first' });
  assert.equal(broken.stopped, 'error');
  assert.match(broken.error ?? '', /a\.begin/);
  assert.equal(broken.steps, 0);
});

test('content nobody reaches is listed: nodes, options, locations and endings', () => {
  const story = makeStory({
    endings: ['out', 'acquitted'],
    locations: { 'a.hall': { spots: ['a.desk'] }, 'b.attic': { spots: ['a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.desk': [
        choice(
          opt('Sign out', [end('out')]),
          opt('Produce the acquittal', [go('a.acquittal')], { if: 'acquitted' }),
          check('Demand to see the judge', 'reason', 10, { pass: [say('No.')], fail: [say('No.')], after: [loop()] }),
        ),
      ],
      'a.acquittal': [end('acquitted')],
      'a.orphan': [say('Nothing leads here.'), exit()],
    },
  });
  const report = sweep(story, { runs: 30 });
  assert.equal(report.finished, 30);
  assert.deepEqual(report.endings, { out: 30, acquitted: 0 });
  assert.deepEqual(report.endingsNeverReached, ['acquitted']);
  assert.deepEqual(report.nodesNeverEntered, ['a.acquittal', 'a.orphan']);
  assert.deepEqual(report.optionsNeverPicked, [{ key: 'a.desk#1', node: 'a.desk', label: 'Produce the acquittal' }]);
  assert.deepEqual(report.locationsNeverVisited, ['b.attic']);
});

test('a sweep uses every build in turn and both exploring policies, with seeds counting up from 1', () => {
  // A story in which the build decides the ending, so that the endings show which builds were played.
  const story = makeStory({
    endings: ['thought', 'walked'],
    builds: { thinker: { reason: 5, lungs: 1 }, walker: { reason: 1, lungs: 5 } },
    locations: { 'a.hall': { spots: ['a.idle'] } },
    nodes: { 'a.begin': [fx('move a.hall'), go('a.fork')], 'a.fork': [choice(opt('Think', [end('thought')], { if: 'reason >= 5' }), opt('Walk', [end('walked')], { if: 'lungs >= 5' }))], 'a.idle': [exit()] },
  });
  assert.deepEqual(sweep(story, { runs: 8 }).endings, { thought: 4, walked: 4 });
  assert.deepEqual(sweep(story, { runs: 2 }).endings, { thought: 2, walked: 0 });
  assert.equal(playThrough(story, { seed: 1, policy: 'random' }).build, 'thinker');

  const noBuilds: Story = { ...story, builds: {} };
  const run = playThrough(noBuilds, { seed: 1, policy: 'random' });
  assert.equal(run.stopped, 'error');
  assert.match(run.error ?? '', /no BUILD/);
});

test('later rounds of a sweep are played as later games, so content for a returning player is reached', () => {
  const story = makeStory({
    endings: ['out'],
    locations: { 'a.hall': {} },
    nodes: {
      'a.begin': [fx('move a.hall'), go('a.door')],
      'a.door': [choice(opt('Leave', [end('out')]), opt('You again', [go('a.again')], { if: 'before_out' }))],
      'a.again': [say('You have been here before.'), end('out')],
    },
  });
  // The first round (two runs: one build, two policies) is a first game; the second round remembers it.
  assert.deepEqual(sweep(story, { runs: 2 }).nodesNeverEntered, ['a.again']);
  assert.deepEqual(sweep(story, { runs: 12 }).nodesNeverEntered, []);
  const policy: BotPolicy = 'last';
  assert.equal(playThrough(story, { seed: 1, policy, before: ['out'] }).nodes.includes('a.again'), true);
  assert.equal(playThrough(story, { seed: 1, policy }).nodes.includes('a.again'), false);
});

test('the bot uses the character sheet: points are spent, ideas taken up, items sometimes used', () => {
  const story = makeStory({
    rules: { xpPerPoint: 10, maxRating: 6 },
    endings: ['wiser'],
    counters: ['turns'],
    items: { tonic: { use: 'set drank' } },
    ideas: { notion: { minutes: 1 } },
    locations: { 'a.hall': { spots: ['a.study', 'a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), fx('offer notion'), fx('give tonic'), exit()],
      'a.study': [fx('add turns 1'), fx('xp 10'), say('You study.'), say('And study.'), say('And study.'), exit()],
      // Only a K. who has spent points, matured the idea and drunk the tonic can leave.
      'a.desk': [choice(opt('Leave', [end('wiser')], { if: 'reason >= 5 and idea(notion) and drank' }), opt('Not yet', [exit()]))],
    },
  });
  for (const policy of ['explorer', 'random'] as const) {
    const run = playThrough(story, { seed: 2, policy, maxSteps: 3000 });
    assert.equal(run.ending, 'wiser', `${policy}: ${run.stopped} after ${run.steps} steps`);
  }
});
