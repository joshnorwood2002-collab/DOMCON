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

// Under the settled rules the corridor's second ending is rare for a bot: K. has to faint three
// times, and every second breath he takes makes his lungs better at it (habit). About one run in
// seven hundred is carried out, so a sweep that is to see both endings has to be a long one.
const LONG_SWEEP = 4000;

test('a healthy story: every run finishes, both endings are reached and nothing is dead', () => {
  const story = corridorStory();
  const report = sweep(story, { runs: LONG_SWEEP });
  assert.equal(report.runs, LONG_SWEEP);
  assert.equal(report.finished, LONG_SWEEP);
  assert.deepEqual(report.stuck, []);
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.stepLimit, []);
  assert.ok((report.endings['walked_out'] ?? 0) > 0 && (report.endings['carried_out'] ?? 0) > 0, JSON.stringify(report.endings));
  assert.equal((report.endings['walked_out'] ?? 0) + (report.endings['carried_out'] ?? 0), LONG_SWEEP);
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
  // It took the joke up in pencil on the way, so the desk's first option (write it out in ink) was there to take.
  assert.deepEqual(run.options, ['test.clerk#o1', 'test.clerk#o2', 'test.clerk#o3', 'test.clerk#o4', 'test.clerk#o5', 'test.desk#o1', 'test.desk#o2', 'test.desk#o3', 'test.desk#o4']);
  assert.equal(run.checksPassed + run.checksFailed, 2);
  assert.equal(run.steps, 11);
  assert.ok(run.lines > 10);
  assert.equal(run.error, null);
  assert.match(run.lastAction ?? '', /^choose test\.desk#o4/);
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
  assert.deepEqual(run.options, ['a.hub#o6']);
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
  const room = (rules: Partial<Story['rules']>): Story =>
    makeStory({
      rules,
      coincidences: ['A door opened and closed again.', 'A child began to count aloud.'],
      locations: { 'a.room': { spots: ['a.try'] } },
      nodes: { 'a.begin': [fx('move a.room'), exit()], 'a.try': [roll('reason', 5, 'Think', { pass: [say('yes')], fail: [say('no')] }), exit()] },
    });
  // With habit off, nothing but the dice, the count of attempts and a coincidence or two ever moves.
  const off = playThrough(room({ attemptsPerPoint: 0 }), { seed: 1, policy: 'random' });
  assert.equal(off.stopped, 'stuck');
  assert.ok(off.steps >= STUCK_AFTER && off.steps < STUCK_AFTER + 20, `steps: ${off.steps}`);
  // With habit on, the voice grows for a while, which is a change; at the ceiling it stops, and then the room is seen for what it is.
  const on = playThrough(room({ attemptsPerPoint: 4, maxRating: 6 }), { seed: 1, policy: 'random' });
  assert.equal(on.stopped, 'stuck');
  assert.ok(on.steps >= STUCK_AFTER + 12 && on.steps < STUCK_AFTER + 40, `steps: ${on.steps}`);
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
  assert.deepEqual(report.optionsNeverPicked, [{ key: 'a.desk#o2', node: 'a.desk', label: 'Produce the acquittal' }]);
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

test('the bot uses the sheet: points are placed, paragraphs taken up in pencil, items sometimes used', () => {
  const story = makeStory({
    rules: { maxRating: 6, pencilSlots: 1 },
    endings: ['wiser'],
    counters: ['turns'],
    items: { tonic: { use: 'set drank' } },
    ideas: { notion: {} },
    locations: { 'a.hall': { spots: ['a.study', 'a.write', 'a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), fx('offer notion'), fx('give tonic'), exit()],
      'a.study': [fx('add turns 1'), fx('point 1'), say('You study.'), exit()],
      'a.write': [fx('add turns 1'), fx('faircopy'), exit()],
      // Only a K. who has placed points on Reason, taken the notion up (so that an evening could ink it) and drunk the tonic can leave.
      'a.desk': [choice(opt('Leave', [end('wiser')], { if: 'reason >= 5 and idea(notion) and drank' }), opt('Not yet', [exit()]))],
    },
  });
  for (const policy of ['explorer', 'random'] as const) {
    const heard: string[] = [];
    const run = playThrough(story, { seed: 2, policy, maxSteps: 3000, trace: (action) => heard.push(action) });
    assert.equal(run.ending, 'wiser', `${policy}: ${run.stopped} after ${run.steps} steps`);
    assert.ok(heard.includes('take up the paragraph notion'), policy);
    assert.ok(heard.some((action) => action.startsWith('place a point on ')), policy);
    assert.ok(heard.includes('use the item tonic'), policy);
  }
});

test('the bot places its points on voices that can take them: never a locked one, and each run on voices of its own choosing', () => {
  const story = makeStory({
    rules: { maxRating: 6, attemptsPerPoint: 0 },
    endings: ['out'],
    voices: { reason: {}, lungs: {}, pride: {}, accused: { locked: true } },
    locations: { 'a.hall': { spots: ['a.study', 'a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), fx('point 3'), exit()],
      'a.study': [say('You study.'), exit()],
      'a.desk': [choice(opt('Leave', [end('out')]))],
    },
  });
  const spreads = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const placed: string[] = [];
    const run = playThrough(story, { seed, policy: 'explorer', trace: (action) => (action.startsWith('place a point on ') ? placed.push(action.slice('place a point on '.length)) : 0) });
    assert.equal(run.ending, 'out');
    assert.equal(placed.length, 3, `seed ${seed}: ${placed.join(', ')}`);
    assert.ok(!placed.includes('accused'));
    spreads.add(placed.join(','));
  }
  assert.ok(spreads.size > 3, `only ${spreads.size} different ways of placing three points`);
});

test('the bot takes up a paragraph only when there is room in pencil, and now and then rubs one out to make some', () => {
  const story = makeStory({
    rules: { pencilSlots: 1 },
    endings: ['out'],
    counters: ['turns'],
    ideas: { account: { endless: true }, notion: {} },
    locations: { 'a.hall': { spots: ['a.wait', 'a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), fx('offer account'), fx('offer notion'), exit()],
      'a.wait': [fx('add turns 1'), exit()],
      // The endless account is declared first and is taken up first; the notion can be pencilled only once it has been rubbed out.
      'a.desk': [choice(opt('Leave', [end('out')], { if: 'mulling(notion)' }), opt('Not yet', [exit()]))],
    },
  });
  const heard: string[] = [];
  const run = playThrough(story, { seed: 4, policy: 'explorer', maxSteps: 3000, trace: (action) => heard.push(action) });
  assert.equal(run.ending, 'out', `${run.stopped} after ${run.steps} steps`);
  const sheet = heard.filter((action) => /paragraph/.test(action));
  assert.deepEqual(sheet.slice(0, 3), ['take up the paragraph account', 'rub out the paragraph account', 'take up the paragraph notion']);
  // The plain policies leave the pencil alone once it is full, so for them the option stays out of reach.
  const plain = playThrough(story, { seed: 4, policy: 'last', maxSteps: 300 });
  assert.equal(plain.ending, null);
});

test('a route reaches an ending that wandering does not, and its ending then counts as reached', () => {
  // Twelve doors in a row. Only somebody who stays at every one of them is kept: no wandering run does that.
  const nodes: Record<string, ReturnType<typeof say>[]> = { 'a.begin': [fx('move a.hall'), go('a.door1')], 'a.kept': [say('Nobody came.'), end('kept')] };
  for (let i = 1; i <= 12; i++) nodes[`a.door${i}`] = [choice(opt('Leave', [end('out')]), opt('Stay', [go(i === 12 ? 'a.kept' : `a.door${i + 1}`)]))];
  const story = makeStory({ endings: ['out', 'kept'], locations: { 'a.hall': {} }, nodes });

  const wandering = sweep(story, { runs: 6 });
  assert.equal(wandering.endings['kept'], 0);
  assert.deepEqual(wandering.endingsNeverReached, ['kept']);
  assert.deepEqual(wandering.routes, {});
  assert.equal(wandering.nodesNeverEntered.includes('a.kept'), true);

  const guided = sweep(story, { runs: 6, routes: { kept: { prefer: [/Stay/] } } });
  assert.equal(guided.routes['kept']?.tries, 1);
  assert.equal(guided.routes['kept']?.run?.route, 'kept');
  assert.equal(guided.endings['kept'], 0, 'the count is of wandering runs, and no wandering run was kept');
  assert.deepEqual(guided.endingsNeverReached, []);
  assert.deepEqual(guided.nodesNeverEntered, []);
  assert.equal(guided.optionsNeverPicked.some((o) => o.label === 'Stay'), false, 'every Stay was picked by the route');
  assert.equal(guided.runs, 6, 'the runs of a route are not counted among the runs asked for');

  // The run a route reports can be played again from what it says.
  const again = playThrough(story, { seed: guided.routes['kept']?.run?.seed ?? 0, policy: guided.routes['kept']?.run?.policy ?? 'random', guide: { prefer: [/Stay/] } });
  assert.equal(again.ending, 'kept');

  // A route that does not lead there is tried as often as it is allowed, and the ending stays unreached.
  const wrong = sweep(story, { runs: 2, routes: { kept: { prefer: [/Leave/] } }, routeTries: 3 });
  assert.deepEqual(wrong.routes['kept'], { run: null, tries: 3 });
  assert.deepEqual(wrong.endingsNeverReached, ['kept']);

  // A route to an ending the story does not have is nobody's route.
  assert.deepEqual(sweep(story, { runs: 2, routes: { nowhere: { prefer: [/Stay/] } } }).routes, {});
});

test('an ending a route reached is remembered by the later games of the sweep', () => {
  const nodes: Record<string, ReturnType<typeof say>[]> = {
    'a.begin': [fx('move a.hall'), go('a.door1')],
    'a.kept': [say('Nobody came.'), end('kept')],
    'a.again': [say('You have been kept before.'), end('out')],
  };
  nodes['a.door1'] = [choice(opt('Leave', [end('out')]), opt('Stay', [go('a.door2')]), opt('You again', [go('a.again')], { if: 'before_kept' }))];
  for (let i = 2; i <= 12; i++) nodes[`a.door${i}`] = [choice(opt('Leave', [end('out')]), opt('Stay', [go(i === 12 ? 'a.kept' : `a.door${i + 1}`)]))];
  const story = makeStory({ endings: ['out', 'kept'], locations: { 'a.hall': {} }, nodes });
  assert.equal(sweep(story, { runs: 24 }).nodesNeverEntered.includes('a.again'), true);
  assert.deepEqual(sweep(story, { runs: 24, routes: { kept: { prefer: [/Stay/] } } }).nodesNeverEntered, []);
});

test('a tour sees what a wanderer seldom sees, is after no ending, and can be played again', () => {
  // Five nights, four places to spend them. The back room of the inn opens only to somebody who has spent all five there.
  const place = (id: string, inn: boolean) => [
    fx('add nights 1'),
    ...(inn ? [fx('add inn 1')] : []),
    choice(...(inn ? [opt('The back room', [go('a.back')], { if: 'inn >= 5' })] : []), opt(`Home from ${id}`, [go('a.home')])),
  ];
  const story = makeStory({
    endings: ['out'],
    counters: ['nights', 'inn'],
    locations: { 'a.hall': { spots: ['a.inn', 'a.fair', 'a.quay', 'a.house'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.inn': place('the inn', true),
      'a.fair': place('the fair', false),
      'a.quay': place('the quay', false),
      'a.house': place('the house', false),
      'a.back': [say('Somebody was sitting in the back room.'), go('a.home')],
      'a.home': [choice(opt('Sleep', [exit()], { if: 'nights < 5' }), opt('The year is over', [end('out')], { if: 'nights >= 5' }))],
    },
  });

  const wandering = sweep(story, { runs: 24 });
  assert.equal(wandering.finished, 24);
  assert.deepEqual(wandering.tours, {});
  assert.equal(wandering.nodesNeverEntered.includes('a.back'), true, 'no wanderer spends five nights of five at the inn');

  const inn = { prefer: [/ a\.inn SPOT/] };
  const toured = sweep(story, { runs: 24, tours: { inn }, tourRuns: 2 });
  assert.deepEqual(toured.tours, { inn: 2 });
  assert.deepEqual(toured.nodesNeverEntered, []);
  assert.equal(toured.optionsNeverPicked.some((o) => o.label === 'The back room'), false);
  assert.equal(toured.runs, 24, 'the games of a tour are not counted among the runs asked for');
  assert.equal(toured.finished, 24);
  assert.deepEqual(toured.endings, wandering.endings, 'and the endings they reach are not counted among the endings');
  assert.deepEqual(toured.stuck, []);
  assert.deepEqual(toured.errored, []);

  // A tour is played with the seeds 1, 2, ... and the sweep's own alternation of policies, so any of its games can be had again.
  const again = playThrough(story, { seed: 1, policy: 'random', guide: inn });
  assert.equal(again.nodes.includes('a.back'), true);
  assert.equal(again.ending, 'out');

  // No games, no tour: but the report still says that it was asked for one.
  const none = sweep(story, { runs: 24, tours: { inn }, tourRuns: 0 });
  assert.deepEqual(none.tours, { inn: 0 });
  assert.equal(none.nodesNeverEntered.includes('a.back'), true);
});

test('a tour that gets stuck is reported under its own name', () => {
  const story = makeStory({
    endings: ['out'],
    locations: { 'a.hall': { spots: ['a.door', 'a.cellar'] }, 'a.pit': {} },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.door': [end('out')],
      'a.cellar': [fx('move a.pit'), exit()],
    },
  });
  const report = sweep(story, { runs: 0, tours: { cellar: { prefer: [/ a\.cellar SPOT/] } }, tourRuns: 1 });
  assert.equal(report.stuck.length, 1);
  assert.equal(report.stuck[0]?.route, 'cellar');
  assert.equal(report.stuck[0]?.where.location, 'a.pit');
});

test('a guide can want something only once the game has come to it', () => {
  // The desk is worth an evening only once a notion is in pencil; before that the guide leaves it alone.
  const story = makeStory({
    endings: ['copied', 'out'],
    counters: ['turns'],
    ideas: { notion: {} },
    locations: { 'a.hall': { spots: ['a.walk', 'a.desk'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.walk': [fx('add turns 1'), choice(opt('Think of something', [fx('offer notion'), exit()], { if: 'turns >= 3' }), opt('Walk on', [exit()]))],
      'a.desk': [choice(opt('Copy it fair', [end('copied')], { if: 'mulling(notion)' }), opt('Nothing to copy', [end('out')]))],
    },
  });
  const seen: string[] = [];
  const guide = {
    prefer: [/Think of something/],
    avoid: [/ a\.desk SPOT/],
    ideas: ['notion'],
    now: (state: { ideas: Record<string, { status: string } | undefined> }) => {
      const status = state.ideas['notion']?.status ?? 'none';
      if (seen[seen.length - 1] !== status) seen.push(status);
      return status === 'mulling' ? [/ a\.desk SPOT/, /Copy it fair/] : [];
    },
  };
  for (const policy of ['random', 'explorer'] as const) {
    seen.length = 0;
    const run = playThrough(story, { seed: 3, policy, guide, maxSteps: 400 });
    assert.equal(run.ending, 'copied', `${policy}: ${run.stopped} at ${run.where.node ?? run.where.location}`);
    assert.deepEqual(seen.filter((s) => s === 'mulling' || s === 'none'), ['none', 'mulling'].filter((s) => seen.includes(s)), policy);
  }
  // Without it the same guide never sits down: the desk is avoided while there is anything else to do.
  const without = playThrough(story, { seed: 3, policy: 'explorer', guide: { prefer: guide.prefer, avoid: guide.avoid, ideas: guide.ideas }, maxSteps: 400 });
  assert.equal(without.ending, null);
});
