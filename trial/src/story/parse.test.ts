// Tests for the parser: that the fixture compiles to exactly the ops the
// engine expects, that compiled nodes can never run off their end, and that
// every mistake a writer can make is reported once, on the right line, in
// words that say what to do.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Diagnostic, NodeDef, Op, OptionDef, Story } from '../contracts.ts';
import { closest, fnv1a, originsOf, parseStory } from './parse.ts';

const FIXTURE = readFileSync(new URL('./fixtures/sample.docket', import.meta.url), 'utf8');

function fixture(): Story {
  const { story, diagnostics } = parseStory([{ name: 'sample.docket', text: FIXTURE }]);
  assert.deepEqual(diagnostics, []);
  assert.ok(story);
  return story;
}

function node(story: Story, id: string): NodeDef {
  const found = story.nodes[id];
  assert.ok(found, `no node ${id}`);
  return found;
}

function opAt(ops: readonly Op[], pc: number): Op {
  const op = ops[pc];
  assert.ok(op, `no op at ${pc}`);
  return op;
}

function choiceAt(ops: readonly Op[], pc: number): Extract<Op, { op: 'choice' }> {
  const op = opAt(ops, pc);
  assert.equal(op.op, 'choice');
  return op as Extract<Op, { op: 'choice' }>;
}

function option(options: readonly OptionDef[], index: number): OptionDef {
  const found = options[index];
  assert.ok(found, `no option ${index}`);
  return found;
}

// ---------------------------------------------------------------- a small world for the error tests
//
// The script under test goes FIRST, so that the line numbers a test asserts
// are the line numbers of its own few lines. Everything it may refer to is
// declared after it, which the format allows.

const WORLD = `
RULES
  PENCIL_SLOTS: 3
GROUP head "The Head"
VOICE reason "Reason" IN head
METER nerve "Nerve" BASE 3
COUNTER defiance "Defiance" CONDUCT
COUNTER rank "Rank" HABIT
ITEM apple "An apple"
IDEA joke "A Joke"
  PROMPT: Suppose it is a joke.
  RESULT: It is not.
CHARACTER clerk "The Clerk"
TASK find "Find the office"
ENDING out "Out"
CHAPTER one "One"
  NUMBER: 1
  MONTH: 1
BUILD plain "Plain"
  RATINGS: reason 2
LOCATION a.room "Room"
  ART room
  SPOT desk "Desk" -> a.desk
START -> a.start
NODE a.start
  > chapter one
  > move a.room
  -> a.begin
NODE a.desk
  EXIT
`;

/** The script, then the world; a NODE a.begin is supplied when the script does not write one. */
function world(script: string): string {
  const text = script.endsWith('\n') ? script : `${script}\n`;
  // A build must rate every voice, so the world's build also rates (at 0) any voice the script declares.
  const voices = [...text.matchAll(/^VOICE ([a-z0-9_]+)/gm)].map((match) => `, ${match[1] ?? ''} 0`).join('');
  const rest = WORLD.replace('RATINGS: reason 2', `RATINGS: reason 2${voices}`);
  return /^NODE a\.begin$/m.test(text) ? text + rest : `${text}${rest}NODE a.begin\n  EXIT\n`;
}

/** The lines of a node's body, indented beneath NODE a.begin (which is line 1; the body starts at line 2). */
function inNode(...body: string[]): string {
  return ['NODE a.begin', ...body.map((line) => `  ${line}`)].join('\n');
}

function check(script: string): { story: Story | null; diagnostics: Diagnostic[] } {
  return parseStory([{ name: 'test.docket', text: world(script) }]);
}

function compiled(script: string): Story {
  const { story, diagnostics } = check(script);
  assert.deepEqual(diagnostics, []);
  assert.ok(story);
  return story;
}

/** Asserts that the script has exactly one problem: its severity, line, and what the message says. */
function only(script: string, severity: 'error' | 'warning', line: number, message: RegExp): void {
  const { story, diagnostics } = check(script);
  assert.equal(diagnostics.length, 1, `expected one problem, got:\n${diagnostics.map((d) => `  ${d.line} ${d.severity} ${d.message}`).join('\n')}\nfor:\n${script}`);
  const [problem] = diagnostics;
  assert.ok(problem);
  assert.equal(problem.severity, severity);
  assert.equal(problem.file, 'test.docket');
  assert.equal(problem.line, line, problem.message);
  assert.match(problem.message, message);
  if (severity === 'error') assert.equal(story, null, 'a story with an error must not compile');
  else assert.ok(story, 'a warning must not stop the story compiling');
}

function onlyError(script: string, line: number, message: RegExp): void {
  only(script, 'error', line, message);
}

// ================================================================ the fixture

test('fixture: parses with no errors and no warnings', () => {
  const story = fixture();
  assert.equal(story.start, 'test.begin');
  assert.match(story.version, /^[0-9a-f]{8}$/);
});

test('fixture: tables keep the order of declaration', () => {
  const story = fixture();
  assert.deepEqual(Object.keys(story.groups), ['head', 'body', 'attic']);
  assert.deepEqual(Object.keys(story.voices), ['reason', 'pride', 'lungs', 'accused', 'doorkeeper']);
  assert.deepEqual(Object.keys(story.meters), ['breath', 'nerve']);
  assert.deepEqual(Object.keys(story.counters), ['defiance', 'money', 'visits', 'rank', 'use']);
  assert.deepEqual(Object.keys(story.items), ['apple', 'badge']);
  assert.deepEqual(Object.keys(story.ideas), ['all_a_joke', 'whole_life']);
  assert.deepEqual(Object.keys(story.characters), ['clerk', 'usher']);
  assert.deepEqual(Object.keys(story.tasks), ['find_office']);
  assert.deepEqual(Object.keys(story.endings), ['walked_out', 'carried_out']);
  assert.deepEqual(Object.keys(story.chapters), ['one', 'two']);
  assert.deepEqual(Object.keys(story.builds), ['thinker', 'walker']);
  assert.deepEqual(story.coincidences.map((coincidence) => coincidence.key), ['coincidence#1', 'coincidence#2', 'coincidence#3']);
  assert.deepEqual(Object.keys(story.locations), ['test.corridor', 'test.office']);
  assert.deepEqual(Object.keys(story.nodes), ['test.begin', 'test.clerk', 'test.badge', 'test.breathe', 'test.faint', 'test.usher_calls', 'test.office_arrive', 'test.desk']);
});

test('fixture: every declaration compiles to its definition', () => {
  const story = fixture();
  assert.deepEqual(story.rules, { maxRating: 6, attemptsPerPoint: 2, pointsPerChapter: 1, pencilSlots: 2, leavesPerStage: 2 });
  assert.deepEqual(story.groups['attic'], { id: 'attic', name: 'The Attic', about: 'What the proceedings grow in you.' });
  assert.deepEqual(story.voices['reason'], { id: 'reason', name: 'Reason', group: 'head', about: 'Adds things up.', locked: false, unrolled: false });
  // CAPPED names the meter the voice can never be rated above.
  assert.deepEqual(story.voices['pride'], { id: 'pride', name: 'Pride', group: 'head', about: 'Knows your rank.', locked: false, unrolled: false, cap: 'nerve' });
  assert.deepEqual(story.voices['accused'], {
    id: 'accused',
    name: 'The Accused',
    group: 'attic',
    about: 'Knows how things are done up here. Nobody taught it.',
    locked: true,
    unrolled: false,
    grows: { kind: 'special', id: 'leaves', per: 2 },
  });
  assert.deepEqual(story.voices['doorkeeper'], {
    id: 'doorkeeper',
    name: 'The Doorkeeper',
    group: 'attic',
    about: 'Never says no. Says not now.',
    locked: true,
    unrolled: true,
    grows: { kind: 'special', id: 'doors_untried', per: 1 },
  });
  assert.deepEqual(story.meters['breath'], { id: 'breath', name: 'Breath', about: 'How much air you have left.', base: 1, voice: 'lungs', zero: 'test.faint' });
  assert.deepEqual(story.meters['nerve'], { id: 'nerve', name: 'Nerve', about: 'How much more of this you can take.', base: 3 });
  assert.equal(story.counters['defiance']?.kind, 'conduct');
  assert.equal(story.counters['money']?.kind, 'purse');
  assert.equal(story.counters['money']?.name, 'Kronen');
  // A habit is entered in an account of conduct by FEEDS; a counter that feeds nothing has no `feeds` key at all.
  assert.deepEqual(story.counters['rank'], { id: 'rank', name: 'Rank', about: 'Times you have reminded somebody who you are.', kind: 'habit', feeds: 'use' });
  assert.deepEqual(story.counters['use'], { id: 'use', name: 'Use', about: 'People treated as staff.', kind: 'conduct' });
  // A counter written without a name is private bookkeeping; it is still given one, made from its id.
  assert.deepEqual(story.counters['visits'], { id: 'visits', name: 'Visits', about: 'Times you have stopped to breathe. Bookkeeping only.', kind: 'hidden' });
  assert.deepEqual(story.items['apple'], { id: 'apple', name: 'An apple', about: 'Bought yesterday. Yesterday was a different kind of day.', bonus: [], use: [{ fx: 'heal', meter: 'breath', n: 1 }] });
  assert.deepEqual(story.items['badge'], {
    id: 'badge',
    name: 'A clerk\u2019s badge',
    about: 'It was on the floor. It makes you look as if you belong.',
    bonus: [
      { m: 'voice', id: 'pride', n: 1 },
      { m: 'flag', id: 'wearing_badge' },
    ],
  });
  assert.deepEqual(story.ideas['all_a_joke'], {
    id: 'all_a_joke',
    name: 'It Is All a Joke',
    prompt: 'Suppose the whole thing is a joke your colleagues are playing.',
    endless: false,
    during: [{ m: 'voice', id: 'reason', n: -1 }],
    result: 'It is not a joke. Jokes end.',
    after: [
      { m: 'voice', id: 'pride', n: 1 },
      { m: 'meter', id: 'nerve', n: 1 },
      { m: 'flag', id: 'knows_no_joke' },
    ],
    entry: 'The accused submitted that the matter was a joke.',
  });
  // An endless idea is never fair-copied: no result, nothing after, and no `entry` key.
  assert.deepEqual(story.ideas['whole_life'], {
    id: 'whole_life',
    name: 'An Account of My Whole Life',
    prompt: 'Write everything down, from the beginning, and hand it in.',
    endless: true,
    during: [
      { m: 'voice', id: 'reason', n: 1 },
      { m: 'meter', id: 'nerve', n: -1 },
    ],
    result: '',
    after: [],
  });
  assert.deepEqual(story.characters['clerk'], { id: 'clerk', name: 'The Clerk', role: 'Information', look: { build: 'slight', head: 'bare', dress: 'suit' } });
  assert.deepEqual(story.tasks['find_office'], { id: 'find_office', name: 'Find the office', about: 'Somebody must know where it is.' });
  assert.deepEqual(story.endings['carried_out'], { id: 'carried_out', name: 'Carried Out', about: 'You left, but not on your own feet.' });
  assert.deepEqual(story.chapters['two'], { id: 'two', name: 'The Office', number: 2, date: 'The same Sunday, later', month: 2 });
  assert.deepEqual(story.coincidences, [
    { key: 'coincidence#1', text: 'Somebody carried a lamp past the far end of the corridor and did not stop.', cond: { k: 'flag', id: 'dark' } },
    { key: 'coincidence#2', text: 'A door opened, a clerk looked out, and the door closed again.' },
    { key: 'coincidence#3', text: 'Below in the yard a child began to count aloud and lost its place.' },
  ]);
  assert.deepEqual(story.builds['walker'], { id: 'walker', name: 'The Walker', about: 'More body than head.', ratings: { reason: 2, pride: 2, lungs: 5, accused: 0, doorkeeper: 0 } });
});

test('fixture: a location compiles with keyed ART, ENTER, SPOT and WAY lines', () => {
  const story = fixture();
  assert.deepEqual(story.locations['test.corridor'], {
    id: 'test.corridor',
    name: 'The corridor',
    about: 'A long corridor with benches down one side.',
    art: [{ id: 'corridor_dim', cond: { k: 'flag', id: 'dark' } }, { id: 'corridor' }],
    enter: [{ key: 'test.corridor#e1', node: 'test.usher_calls', cond: { k: 'flag', id: 'talked_clerk' } }],
    spots: [
      { key: 'test.corridor#s1', anchor: 'bench', label: 'The man on the bench', character: 'clerk', node: 'test.clerk', once: false },
      { key: 'test.corridor#s2', anchor: 'floor', label: 'Something on the floor', node: 'test.badge', cond: { k: 'not', e: { k: 'call', fn: 'has', arg: 'badge' } }, once: true },
      { key: 'test.corridor#s3', anchor: 'self', label: 'Stand and breathe', node: 'test.breathe', once: false },
    ],
    ways: [{ key: 'test.corridor#w1', anchor: 'door', label: 'The office door', to: 'test.office', cond: { k: 'flag', id: 'door_open' } }],
    source: { file: 'sample.docket', line: 127 },
  });
  assert.deepEqual(story.locations['test.office']?.enter, [{ key: 'test.office#e1', node: 'test.office_arrive' }]);
  assert.deepEqual(story.locations['test.office']?.ways, [{ key: 'test.office#w1', anchor: 'door', label: 'Back to the corridor', to: 'test.corridor' }]);
});

test('fixture: test.begin is effects, lines, an IF and gated voice lines', () => {
  const { ops, source } = node(fixture(), 'test.begin');
  assert.deepEqual(source, { file: 'sample.docket', line: 144 });
  assert.deepEqual(ops, [
    { op: 'fx', fx: { fx: 'chapter', chapter: 'one' } },
    { op: 'fx', fx: { fx: 'move', location: 'test.corridor' } },
    { op: 'fx', fx: { fx: 'add', counter: 'money', n: 5 } },
    { op: 'fx', fx: { fx: 'give', item: 'apple' } },
    { op: 'fx', fx: { fx: 'task', task: 'find_office' } },
    { op: 'line', who: { kind: 'narrator' }, text: 'You have been told to come, and not told where.' },
    { op: 'jf', cond: { k: 'flag', id: 'before_walked_out' }, to: 8 },
    { op: 'line', who: { kind: 'narrator' }, text: 'You have been here before. The benches have not.' },
    { op: 'line', who: { kind: 'voice', id: 'reason' }, text: 'Then the first question is where. Ask somebody who is sitting down.', gate: { voice: 'reason', threshold: 3, below: false } },
    { op: 'line', who: { kind: 'voice', id: 'lungs' }, text: 'Five flights. You counted them with your chest.', gate: { voice: 'lungs', threshold: 3, below: true } },
    { op: 'exit' },
  ]);
});

test('fixture: test.clerk is an IF, a line and one choice of seven options', () => {
  const { ops } = node(fixture(), 'test.clerk');
  assert.equal(ops.length, 42);
  // IF seen(test.usher_calls): the jf skips the branch, which ends in EXIT and so needs no jump out.
  assert.deepEqual(opAt(ops, 0), { op: 'jf', cond: { k: 'call', fn: 'seen', arg: 'test.usher_calls' }, to: 3 });
  assert.deepEqual(opAt(ops, 2), { op: 'exit' });
  assert.deepEqual(opAt(ops, 3), { op: 'line', who: { kind: 'character', id: 'clerk' }, text: 'Yes?' });

  const choice = choiceAt(ops, 4);
  assert.deepEqual(
    choice.options.map((o) => o.key),
    ['test.clerk#o1', 'test.clerk#o2', 'test.clerk#o3', 'test.clerk#o4', 'test.clerk#o5', 'test.clerk#o6', 'test.clerk#o7'],
  );
  assert.deepEqual(
    choice.options.map((o) => o.label),
    [
      'Where is the office?',
      'Is this a joke?',
      'I am not accustomed to waiting in corridors.',
      'Read the notice on the wall behind him.',
      'Go through the door behind him without being asked.',
      'Should I write it all down?',
      'Leave him to his bench.',
    ],
  );
  // Quotation marks mean K. says it; square brackets mean he does it.
  assert.deepEqual(choice.options.map((o) => o.action), [false, false, false, true, true, false, true]);
  assert.deepEqual(choice.options.map((o) => o.once), [true, true, false, false, true, true, false]);
  assert.deepEqual(choice.options.map((o) => o.door), [false, false, false, false, true, false, false]);
  assert.deepEqual(choice.options.map((o) => o.tag), [undefined, undefined, 'rank', undefined, undefined, undefined, undefined]);
  assert.deepEqual(choice.options.map((o) => o.to), [5, 11, undefined, undefined, 29, 35, 38]);
  assert.deepEqual(choice.options.map((o) => o.final), [undefined, undefined, false, true, undefined, undefined, undefined]);
  assert.deepEqual(option(choice.options, 1).cond, {
    k: 'and',
    a: { k: 'not', e: { k: 'call', fn: 'idea', arg: 'all_a_joke' } },
    b: { k: 'not', e: { k: 'call', fn: 'mulling', arg: 'all_a_joke' } },
  });
  assert.deepEqual(option(choice.options, 4).cond, { k: 'not', e: { k: 'flag', id: 'door_open' } });
  // An option with no condition has no `cond` key at all, and a plain option no check keys.
  assert.deepEqual(option(choice.options, 0), { key: 'test.clerk#o1', label: 'Where is the office?', action: false, once: true, door: false, to: 5 });

  // Option 1 gives the player a point to place.
  assert.deepEqual(opAt(ops, 9), { op: 'fx', fx: { fx: 'point', n: 1 } });

  // Options 1, 2 and 6 end in LOOP: a jump back to the choice op.
  for (const pc of [10, 13, 37]) assert.deepEqual(opAt(ops, pc), { op: 'jmp', to: 4 }, `LOOP at ${pc}`);

  // Option 3 is a check whose outcomes both LOOP, so there is no tail and nothing between them.
  const pride = option(choice.options, 2);
  assert.deepEqual(pride.check, {
    key: 'test.clerk#c1',
    voice: 'pride',
    difficulty: 3,
    title: 'I am not accustomed to waiting in corridors.',
    mods: [
      { n: 1, cond: { k: 'flag', id: 'wearing_badge' }, reason: 'You are wearing a badge' },
      { n: -1, cond: { k: 'cmp', op: '<=', a: { k: 'var', kind: 'meter', id: 'breath' }, b: { k: 'num', v: 1 } }, reason: 'You are short of breath' },
    ],
  });
  assert.equal(pride.pass, 14);
  assert.equal(pride.fail, 19);
  assert.deepEqual(opAt(ops, 14), { op: 'line', who: { kind: 'character', id: 'clerk' }, text: 'No. I can see that.' });
  assert.deepEqual(opAt(ops, 15), { op: 'line', who: { kind: 'file' }, text: 'The accused stated that he was not accustomed to waiting.' });
  assert.deepEqual(opAt(ops, 18), { op: 'jmp', to: 4 });
  assert.deepEqual(opAt(ops, 19), { op: 'line', who: { kind: 'character', id: 'clerk' }, text: 'Nobody is.' });
  assert.deepEqual(opAt(ops, 21), { op: 'jmp', to: 4 });

  // Option 4 is a FINAL check whose outcomes both carry on: each jumps to the
  // tail (the line after PASS and FAIL), and the tail ends in LOOP.
  const reason = option(choice.options, 3);
  assert.deepEqual(reason.check, { key: 'test.clerk#c2', voice: 'reason', difficulty: 6, title: 'Read the notice on the wall behind him.', mods: [] });
  assert.equal(reason.pass, 22);
  assert.equal(reason.fail, 25);
  assert.deepEqual(opAt(ops, 23), { op: 'fx', fx: { fx: 'raise', voice: 'reason', n: 1 } });
  assert.deepEqual(opAt(ops, 24), { op: 'jmp', to: 27 });
  assert.deepEqual(opAt(ops, 25), { op: 'line', who: { kind: 'narrator' }, text: 'The print swims. You are sure it said something.' });
  assert.deepEqual(opAt(ops, 26), { op: 'jmp', to: 27 });
  assert.deepEqual(opAt(ops, 27), { op: 'line', who: { kind: 'character', id: 'clerk' }, text: 'Was there anything else?' });
  assert.deepEqual(opAt(ops, 28), { op: 'jmp', to: 4 });

  // Option 5, the door, moves K. and leaves.
  assert.deepEqual(opAt(ops, 30), { op: 'line', who: { kind: 'voice', id: 'accused' }, text: 'You see. One simply goes in. The others are still sitting.', gate: { voice: 'accused', threshold: 1, below: false } });
  assert.deepEqual(opAt(ops, 33), { op: 'fx', fx: { fx: 'move', location: 'test.office' } });
  assert.deepEqual(opAt(ops, 34), { op: 'exit' });

  // Option 7: an IF with no ELSE inside an option, then EXIT.
  assert.deepEqual(opAt(ops, 38), { op: 'jf', cond: { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'doors_untried' }, b: { k: 'num', v: 1 } }, to: 40 });
  assert.deepEqual(opAt(ops, 39), { op: 'line', who: { kind: 'voice', id: 'doorkeeper' }, text: 'You did not try the door. I only mention it.', gate: { voice: 'doorkeeper', threshold: 1, below: false } });
  assert.deepEqual(opAt(ops, 40), { op: 'exit' });

  // The last option is always available and no option carries on, so the menu
  // can never be passed: `next` points at the guard placed after the block.
  assert.equal(choice.next, 41);
  assert.deepEqual(opAt(ops, 41), { op: 'return' });
});

test('fixture: test.breathe is a roll, then the IF that follows either outcome', () => {
  const { ops } = node(fixture(), 'test.breathe');
  assert.deepEqual(ops, [
    { op: 'fx', fx: { fx: 'add', counter: 'visits', n: 1 } },
    {
      op: 'roll',
      check: {
        key: 'test.breathe#c1',
        voice: 'lungs',
        difficulty: 2,
        title: 'Get your breath back',
        mods: [{ n: -2, cond: { k: 'flag', id: 'dark' }, reason: 'The lamps have been turned down' }],
      },
      pass: 2,
      fail: 5,
    },
    { op: 'line', who: { kind: 'narrator' }, text: 'The air goes in. It is not good air, but it goes in.' },
    { op: 'fx', fx: { fx: 'heal', meter: 'breath', n: 1 } },
    { op: 'jmp', to: 8 },
    { op: 'line', who: { kind: 'narrator' }, text: 'You breathe in and there is less of you than before.' },
    { op: 'fx', fx: { fx: 'hurt', meter: 'breath', n: 1 } },
    { op: 'jmp', to: 8 },
    {
      op: 'jf',
      cond: { k: 'and', a: { k: 'cmp', op: '>=', a: { k: 'var', kind: 'counter', id: 'visits' }, b: { k: 'num', v: 3 } }, b: { k: 'not', e: { k: 'flag', id: 'dark' } } },
      to: 12,
    },
    { op: 'line', who: { kind: 'narrator' }, text: 'Somebody turns the lamps down. Office hours, apparently.' },
    { op: 'fx', fx: { fx: 'set', flag: 'dark' } },
    { op: 'fx', fx: { fx: 'sound', cue: 'lamp' } },
    { op: 'exit' },
  ]);
});

test('fixture: test.desk has a faircopy, IF / ELIF / ELSE inside an option, and the engine\'s numbers in a condition', () => {
  const { ops } = node(fixture(), 'test.desk');
  const choice = choiceAt(ops, 1);
  assert.deepEqual(choice.options.map((o) => [o.key, o.to]), [
    ['test.desk#o1', 2],
    ['test.desk#o2', 5],
    ['test.desk#o3', 13],
    ['test.desk#o4', 17],
    ['test.desk#o5', 21],
  ]);
  assert.deepEqual(option(choice.options, 0).cond, { k: 'call', fn: 'mulling', arg: 'all_a_joke' });
  assert.deepEqual(option(choice.options, 2).cond, { k: 'call', fn: 'has', arg: 'apple' });
  // The evening at the desk: "> faircopy" names nothing, so the effect carries nothing.
  assert.deepEqual(ops.slice(2, 5), [
    { op: 'fx', fx: { fx: 'faircopy' } },
    { op: 'line', who: { kind: 'narrator' }, text: 'It takes a page. It reads worse in ink.' },
    { op: 'jmp', to: 1 },
  ]);
  assert.deepEqual(ops.slice(5, 13), [
    // IF reason >= 4: its branch ends by jumping over the others
    { op: 'jf', cond: { k: 'cmp', op: '>=', a: { k: 'var', kind: 'voice', id: 'reason' }, b: { k: 'num', v: 4 } }, to: 8 },
    { op: 'line', who: { kind: 'narrator' }, text: 'You read it. It describes this moment, including the reading.' },
    { op: 'jmp', to: 12 },
    // ELIF knows_no_joke
    { op: 'jf', cond: { k: 'flag', id: 'knows_no_joke' }, to: 11 },
    { op: 'line', who: { kind: 'narrator' }, text: 'You read what you can. It is not a joke.' },
    { op: 'jmp', to: 12 },
    // ELSE: no test, and it runs straight on into what follows the block
    { op: 'line', who: { kind: 'narrator' }, text: 'The handwriting defeats you.' },
    // LOOP
    { op: 'jmp', to: 1 },
  ]);
  const special = (id: string, v: number) => ({ k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id }, b: { k: 'num', v } });
  assert.deepEqual(ops.slice(17, 23), [
    { op: 'line', who: { kind: 'narrator' }, text: 'Nobody stops you. Nobody was ever going to.' },
    { op: 'jf', cond: { k: 'and', a: { k: 'and', a: special('stage', 2), b: special('month', 2) }, b: special('inked', 0) }, to: 20 },
    { op: 'line', who: { kind: 'file' }, text: 'The accused left of his own accord.' },
    { op: 'end', ending: 'walked_out' },
    { op: 'exit' },
    { op: 'return' },
  ]);
  assert.equal(choice.next, 22);
  assert.equal(ops.length, 23);
});

test('fixture: test.badge options that do not finish carry on after the CHOICE', () => {
  const { ops } = node(fixture(), 'test.badge');
  assert.deepEqual(ops, [
    { op: 'line', who: { kind: 'narrator' }, text: 'A small enamel badge. Somebody will be missing it.' },
    {
      op: 'choice',
      options: [
        { key: 'test.badge#o1', label: 'Pin it to your lapel.', action: true, once: false, door: false, to: 2 },
        { key: 'test.badge#o2', label: 'Leave it where it is.', action: true, once: false, door: false, to: 5 },
      ],
      next: 7,
    },
    { op: 'fx', fx: { fx: 'give', item: 'badge' } },
    { op: 'line', who: { kind: 'voice', id: 'pride' }, text: 'Better. Now you are somebody\u2019s colleague.' },
    { op: 'jmp', to: 7 },
    { op: 'line', who: { kind: 'narrator' }, text: 'It stays on the floor, looking up.' },
    { op: 'jmp', to: 7 },
    { op: 'exit' },
  ]);
});

test('fixture: test.faint ends one branch with END and the node with RETURN', () => {
  const { ops } = node(fixture(), 'test.faint');
  assert.deepEqual(ops.map((op) => op.op), ['line', 'fx', 'jf', 'line', 'end', 'fx', 'fx', 'line', 'return']);
  assert.deepEqual(opAt(ops, 1), { op: 'fx', fx: { fx: 'add', counter: 'defiance', n: -1 } });
  assert.deepEqual(opAt(ops, 2), { op: 'jf', cond: { k: 'cmp', op: '<=', a: { k: 'var', kind: 'meter', id: 'nerve' }, b: { k: 'num', v: 1 } }, to: 5 });
  assert.deepEqual(opAt(ops, 4), { op: 'end', ending: 'carried_out' });
});

test('fixture: the parser remembers where every op and every keyed line was written', () => {
  const story = fixture();
  const origins = originsOf(story);
  assert.ok(origins);
  for (const def of Object.values(story.nodes)) assert.equal(origins.ops[def.id]?.length, def.ops.length, def.id);
  assert.deepEqual(origins.ops['test.breathe'], [222, 223, 226, 227, 225, 229, 230, 228, 231, 232, 233, 234, 235]);
  assert.deepEqual(origins.at['test.clerk#o3'], { file: 'sample.docket', line: 174 });
  assert.deepEqual(origins.at['test.clerk#c1'], { file: 'sample.docket', line: 174 });
  assert.deepEqual(origins.at['test.clerk#c1#m2'], { file: 'sample.docket', line: 176 });
  assert.deepEqual(origins.at['test.corridor#s2'], { file: 'sample.docket', line: 133 });
  assert.deepEqual(origins.at['test.corridor#a1'], { file: 'sample.docket', line: 128 });
  assert.deepEqual(origins.at['item:badge.bonus'], { file: 'sample.docket', line: 67 });
  assert.deepEqual(origins.at['voice:pride'], { file: 'sample.docket', line: 23 });
  assert.deepEqual(origins.at['idea:all_a_joke.entry'], { file: 'sample.docket', line: 74 });
  // Coincidences have no ids, so they are found by their keys.
  assert.deepEqual(origins.at['coincidence#1'], { file: 'sample.docket', line: 108 });
  assert.deepEqual(origins.at['coincidence#3'], { file: 'sample.docket', line: 114 });
  // A story that did not come from the parser has no notes.
  assert.equal(originsOf(JSON.parse(JSON.stringify(story)) as Story), undefined);
});

// ================================================================ compiled nodes are closed

/**
 * The property the engine relies on: every index stored in an op is a real
 * op, every op that carries on to the next one has a next one, and so no path
 * of play can run off the end of a node.
 */
function assertClosed(def: NodeDef): void {
  const { ops, id } = def;
  const valid = (pc: number | undefined, what: string): void => {
    assert.ok(pc !== undefined && Number.isInteger(pc) && pc >= 0 && pc < ops.length, `${id}: ${what} points at ${pc}, and there are ${ops.length} ops`);
  };
  assert.ok(ops.length > 0, `${id} has no ops`);
  const reached = new Set<number>();
  const todo = [0];
  while (todo.length > 0) {
    const pc = todo.pop() ?? 0;
    if (reached.has(pc)) continue;
    valid(pc, 'a path');
    reached.add(pc);
    const op = opAt(ops, pc);
    switch (op.op) {
      case 'line':
      case 'fx':
        todo.push(pc + 1);
        break;
      case 'jf':
        valid(op.to, `jf at ${pc}`);
        todo.push(pc + 1, op.to);
        break;
      case 'jmp':
        valid(op.to, `jmp at ${pc}`);
        todo.push(op.to);
        break;
      case 'roll':
        valid(op.pass, `roll.pass at ${pc}`);
        valid(op.fail, `roll.fail at ${pc}`);
        todo.push(op.pass, op.fail);
        break;
      case 'choice':
        valid(op.next, `choice.next at ${pc}`);
        todo.push(op.next);
        assert.ok(op.options.length > 0, `${id}: choice at ${pc} has no options`);
        for (const o of op.options) {
          if (o.check) {
            valid(o.pass, `${o.key}.pass`);
            valid(o.fail, `${o.key}.fail`);
            assert.equal(o.to, undefined, `${o.key} is a check and has no "to"`);
            assert.equal(typeof o.final, 'boolean', `${o.key}.final`);
            todo.push(o.pass ?? -1, o.fail ?? -1);
          } else {
            valid(o.to, `${o.key}.to`);
            assert.equal(o.pass, undefined);
            assert.equal(o.fail, undefined);
            assert.equal(o.final, undefined);
            todo.push(o.to ?? -1);
          }
        }
        break;
      default:
        // goto, exit, return, end: the path stops here
        break;
    }
  }
  // Nothing is left dangling either: every op written can be arrived at.
  assert.equal(reached.size, ops.length, `${id}: ops ${ops.map((_, pc) => pc).filter((pc) => !reached.has(pc)).join(', ')} can never be arrived at`);
}

function assertStoryClosed(story: Story): void {
  for (const def of Object.values(story.nodes)) assertClosed(def);
}

test('property: no node of the fixture can run off its end, and every stored index is a real op', () => {
  const story = fixture();
  assertStoryClosed(story);
  // LOOP always lands on a choice op.
  for (const def of Object.values(story.nodes)) {
    def.ops.forEach((op, pc) => {
      if (op.op === 'jmp' && op.to < pc) assert.equal(opAt(def.ops, op.to).op, 'choice', `${def.id}: backward jump at ${pc}`);
    });
  }
});

test('property: awkward shapes compile closed too', () => {
  const shapes: string[][] = [
    // nested choices; the inner LOOP returns to the inner choice, the outer to the outer
    ['CHOICE', '  * "Outer one"', '    CHOICE', '      * "Inner" ONCE', '        NARRATOR: In.', '        LOOP', '      * "Back out"', '        NARRATOR: Out.', '    LOOP', '  * "Leave"', '    EXIT'],
    // a choice whose every option can vanish: play carries on after it
    ['CHOICE', '  * "Once" ONCE', '    LOOP', '  * "If" IF defiance > 1', '    LOOP', 'EXIT'],
    // a ROLL inside an option, both outcomes leaving
    ['CHOICE', '  * "Try"', '    ROLL reason 9 "Try it"', '      PASS', '        EXIT', '      FAIL', '        LOOP', '  * "Go"', '    EXIT'],
    // empty PASS and FAIL
    ['ROLL reason 9 "Nothing much"', '  PASS', '  FAIL', 'EXIT'],
    // a check with an empty tail whose outcomes carry on
    ['CHOICE', '  * CHECK reason 9 "Think"', '    PASS', '      NARRATOR: Yes.', '    FAIL', '      NARRATOR: No.', '  * "Go"', '    NARRATOR: Going.', 'EXIT'],
    // a check whose PASS leaves and FAIL carries on into the tail
    ['CHOICE', '  * CHECK reason 9 [Push.]', '    PASS', '      END out', '    FAIL', '      > hurt nerve 1', '    NARRATOR: It holds.', '    LOOP', '  * "Go"', '    EXIT'],
    // an option with nothing beneath it carries on after the block
    ['CHOICE', '  * "Yes."', '  * "No."', 'EXIT'],
    // IF / ELSE where every branch leaves, as the last thing in the node
    ['IF defiance >= 3', '  EXIT', 'ELIF defiance >= 1', '  -> a.desk', 'ELSE', '  END out'],
    // an IF with no ELSE as the last thing in an option
    ['CHOICE', '  * "Go"', '    IF defiance >= 3', '      NARRATOR: Loud.', 'EXIT'],
    // a choice inside an IF inside a roll outcome
    ['ROLL reason 9 "Deep"', '  PASS', '    IF defiance >= 3', '      CHOICE', '        * "A"', '          EXIT', '        * "B" ONCE', '          LOOP', '  FAIL', '    NARRATOR: No.', 'EXIT'],
  ];
  for (const shape of shapes) {
    const story = compiled(inNode(...shape));
    assertStoryClosed(story);
  }
});

test('compile: LOOP goes to the nearest enclosing choice', () => {
  const story = compiled(inNode('CHOICE', '  * "Outer one"', '    CHOICE', '      * "Inner" ONCE', '        LOOP', '      * "Back out"', '        NARRATOR: Out.', '    LOOP', '  * "Leave"', '    EXIT'));
  const { ops } = node(story, 'a.begin');
  assert.deepEqual(ops.map((op) => op.op), ['choice', 'choice', 'jmp', 'line', 'jmp', 'jmp', 'exit', 'return']);
  const outer = choiceAt(ops, 0);
  const inner = choiceAt(ops, 1);
  // Keys are numbered in the order the options are written, the nested ones included.
  assert.deepEqual(outer.options.map((o) => o.key), ['a.begin#o1', 'a.begin#o4']);
  assert.deepEqual(inner.options.map((o) => o.key), ['a.begin#o2', 'a.begin#o3']);
  assert.deepEqual(opAt(ops, 2), { op: 'jmp', to: 1 }); // the inner LOOP
  assert.deepEqual(opAt(ops, 4), { op: 'jmp', to: 5 }); // "Back out" carries on after the inner choice
  assert.equal(inner.next, 5);
  assert.deepEqual(opAt(ops, 5), { op: 'jmp', to: 0 }); // the outer LOOP
  assert.equal(outer.next, 7);
});

test('compile: checks are numbered together, CHECK options and ROLLs, in the order written', () => {
  const story = compiled(
    inNode(
      'ROLL reason 9 "First"',
      '  PASS',
      '  FAIL',
      'CHOICE',
      '  * CHECK reason 10 "Second"',
      '    PASS',
      '      ROLL reason 11 "Third"',
      '        PASS',
      '        FAIL',
      '    FAIL',
      '  * CHECK reason 0 [Fourth] FINAL DOOR TAG rank IF defiance < 3',
      '    PASS',
      '    FAIL',
      '  * "Leave"',
      '    EXIT',
      'EXIT',
    ),
  );
  const { ops } = node(story, 'a.begin');
  const keys: string[] = [];
  for (const op of ops) {
    if (op.op === 'roll') keys.push(`${op.check.key}=${op.check.title}`);
    if (op.op === 'choice') for (const o of op.options) if (o.check) keys.push(`${o.check.key}=${o.check.title}`);
  }
  assert.deepEqual(keys.sort(), ['a.begin#c1=First', 'a.begin#c2=Second', 'a.begin#c3=Third', 'a.begin#c4=Fourth']);
  const choice = ops.find((op) => op.op === 'choice');
  assert.ok(choice && choice.op === 'choice');
  const fourth = option(choice.options, 1);
  assert.equal(fourth.key, 'a.begin#o2');
  assert.equal(fourth.action, true);
  assert.equal(fourth.final, true);
  assert.equal(fourth.door, true);
  assert.equal(fourth.once, false);
  assert.equal(fourth.tag, 'rank');
  assert.equal(fourth.check?.difficulty, 0);
  assert.deepEqual(fourth.cond, { k: 'cmp', op: '<', a: { k: 'var', kind: 'counter', id: 'defiance' }, b: { k: 'num', v: 3 } });
  assertStoryClosed(story);
});

test('compile: a check whose outcomes both leave has no tail and no jumps', () => {
  const story = compiled(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    PASS', '      EXIT', '    FAIL', '      END out', '  * "Go"', '    EXIT'));
  const { ops } = node(story, 'a.begin');
  assert.deepEqual(ops.map((op) => op.op), ['choice', 'exit', 'end', 'exit', 'return']);
  const choice = choiceAt(ops, 0);
  assert.equal(option(choice.options, 0).pass, 1);
  assert.equal(option(choice.options, 0).fail, 2);
  assert.equal(option(choice.options, 1).to, 3);
});

// ================================================================ text and labels

test('text: lines, labels, titles, reasons and names are typeset; emphasis is left alone', () => {
  const story = compiled(
    [
      'NODE a.begin',
      '  NARRATOR: It\'s "always" that door -- *always*...',
      '  CHOICE',
      '    * "It\'s a \\"joke\\", isn\'t it?"',
      '      EXIT',
      '    * [Don\'t wait -- go in.]',
      '      EXIT',
      '    * CHECK reason 9 "I\'m not waiting."',
      '      MOD +1 IF has(apple) "You\'ve an apple"',
      '      PASS',
      '      FAIL',
      '  ROLL reason 9 "Don\'t fall"',
      '    PASS',
      '    FAIL',
      '  EXIT',
      'ITEM pear "{K}.\'s pear"',
      '  ABOUT: It\'s "ripe"...',
      'CHARACTER usher "The \\"Usher\\""',
      '  ROLE: Door -- and stairs',
    ].join('\n'),
  );
  const { ops } = node(story, 'a.begin');
  assert.deepEqual(opAt(ops, 0), { op: 'line', who: { kind: 'narrator' }, text: 'It\u2019s \u201Calways\u201D that door \u2014 *always*\u2026' });
  const choice = choiceAt(ops, 1);
  assert.deepEqual(choice.options.map((o) => [o.label, o.action]), [
    ['It\u2019s a \u201Cjoke\u201D, isn\u2019t it?', false],
    ['Don\u2019t wait \u2014 go in.', true],
    ['I\u2019m not waiting.', false],
  ]);
  assert.equal(option(choice.options, 2).check?.title, 'I\u2019m not waiting.');
  assert.equal(option(choice.options, 2).check?.mods[0]?.reason, 'You\u2019ve an apple');
  const roll = ops.find((op) => op.op === 'roll');
  assert.ok(roll && roll.op === 'roll');
  assert.equal(roll.check.title, 'Don\u2019t fall');
  // The protagonist's letter stays in its braces in the story (the engine prints it); the apostrophe after its stop is still one.
  assert.equal(story.items['pear']?.name, '{K}.\u2019s pear');
  assert.equal(story.items['pear']?.about, 'It\u2019s \u201Cripe\u201D\u2026');
  assert.equal(story.characters['usher']?.name, 'The \u201CUsher\u201D');
  assert.equal(story.characters['usher']?.role, 'Door \u2014 and stairs');
});

test('text: a label keeps square brackets that are part of it, and words like IF inside quotes are text', () => {
  const story = compiled(inNode('CHOICE', '  * [Read the notice [again].] ONCE IF defiance < 2', '    LOOP', '  * "IF only. ONCE more -> never."', '    EXIT'));
  const choice = choiceAt(node(story, 'a.begin').ops, 0);
  assert.equal(option(choice.options, 0).label, 'Read the notice [again].');
  assert.equal(option(choice.options, 0).once, true);
  assert.ok(option(choice.options, 0).cond);
  assert.equal(option(choice.options, 1).label, 'IF only. ONCE more -> never.');
  assert.equal(option(choice.options, 1).cond, undefined);
});

// ---------------------------------------------------------------- numbers in text

test('numbers in text: {name} may stand in a line, a label, a title and a reason, and is compiled as it is written', () => {
  const story = compiled(
    [
      'NODE a.begin',
      '  NARRATOR: Tried {doors_tried}, left {doors_untried:figures}; {reason}, {nerve}, {defiance}, {leaves}, {stage}, {month}, {inked}.',
      '  CHOICE',
      '    * "I have said no {defiance} times."',
      '      EXIT',
      '    * CHECK reason 3 [Count the {rank:figures} salutes.]',
      '      MOD +1 "He has {nerve} left"',
      '      PASS',
      '      FAIL',
      '  ROLL reason 3 "Count to {defiance}"',
      '    PASS',
      '    FAIL',
      '  EXIT',
      'LOCATION b.hall "Hall"',
      '  ART hall',
      '  SPOT desk "The {defiance} desks" -> a.desk',
      '  WAY door "Door number {rank:figures}" -> a.room',
    ].join('\n'),
  );
  const { ops } = node(story, 'a.begin');
  // The engine fills the numbers in when the text is shown; until then the braces are part of the text.
  assert.deepEqual(opAt(ops, 0), {
    op: 'line',
    who: { kind: 'narrator' },
    text: 'Tried {doors_tried}, left {doors_untried:figures}; {reason}, {nerve}, {defiance}, {leaves}, {stage}, {month}, {inked}.',
  });
  const choice = choiceAt(ops, 1);
  assert.deepEqual(choice.options.map((o) => o.label), ['I have said no {defiance} times.', 'Count the {rank:figures} salutes.']);
  assert.equal(option(choice.options, 1).check?.title, 'Count the {rank:figures} salutes.');
  assert.equal(option(choice.options, 1).check?.mods[0]?.reason, 'He has {nerve} left');
  const roll = ops.find((op) => op.op === 'roll');
  assert.ok(roll && roll.op === 'roll');
  assert.equal(roll.check.title, 'Count to {defiance}');
  assert.equal(story.locations['b.hall']?.spots[0]?.label, 'The {defiance} desks');
  assert.equal(story.locations['b.hall']?.ways[0]?.label, 'Door number {rank:figures}');
});

test('numbers in text: a name that is not a number is an error on its own line', () => {
  onlyError(inNode('NARRATOR: Fine.', 'NARRATOR: He tried {doors_tryed} doors.', 'EXIT'), 3, /\{doors_tryed\} cannot be printed\. Nothing that is counted is called "doors_tryed", and only a number can be printed in a text: a voice, a meter, a counter, or one of leaves, stage, doors_tried, doors_untried, month and inked\. Did you mean "doors_tried"\?/);
  onlyError(inNode('NARRATOR: He ate {apple:figures} apples.', 'EXIT'), 2, /\{apple:figures\} cannot be printed\. "apple" is an item, and only a number can be printed/);
  onlyError(inNode('CLERK: I am {clerk}.', 'EXIT'), 2, /"clerk" is a character, and only a number/);
  // A flag is not declared anywhere, so all that can be said of one is that nothing counted has its name.
  onlyError(inNode('> set talked', 'IF talked', '  NARRATOR: He talked {talked} times.', 'EXIT'), 4, /Nothing that is counted is called "talked"/);
  onlyError(inNode('CHOICE', '  * "No, {nope} times."', '    EXIT'), 3, /\{nope\} cannot be printed/);
  onlyError(inNode('CHOICE', '  * CHECK reason 3 [Count {nope}.]', '    PASS', '    FAIL', 'EXIT'), 3, /\{nope\} cannot be printed/);
  onlyError(inNode('ROLL reason 3 "Count to {nope}"', '  PASS', '  FAIL', 'EXIT'), 2, /\{nope\} cannot be printed/);
  onlyError(inNode('ROLL reason 3 "Count"', '  MOD -1 IF defiance > 1 "He has said no {nope} times"', '  PASS', '  FAIL', 'EXIT'), 3, /\{nope\} cannot be printed/);
  onlyError('LOCATION b.hall "Hall"\n  ART hall\n  SPOT desk "The {nope} desks" -> a.desk', 3, /\{nope\} cannot be printed/);
  onlyError('LOCATION b.hall "Hall"\n  ART hall\n  SPOT desk "Desks" -> a.desk\n  WAY door "Door {nope}" -> a.room', 4, /\{nope\} cannot be printed/);
});

test('numbers in text: a name that is declared nowhere costs one message, which lists its other lines', () => {
  const { diagnostics } = check(inNode('NARRATOR: {nope} here.', 'NARRATOR: Fine.', 'K: And {nope:figures} there, and {nope} again.', 'CHOICE', '  * "{nope}"', '    EXIT'));
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]?.line, 2);
  assert.match(diagnostics[0]?.message ?? '', /\{nope\} cannot be printed.*\(It is also used at lines 4, 6\.\)/);
});

test('numbers in text: the only other form is {name:figures}', () => {
  onlyError(inNode('NARRATOR: {defiance:roman} times.', 'EXIT'), 2, /\{defiance:roman\} cannot be printed: there is no form called "roman"\. \{defiance\} prints the number in words up to twelve and in figures above; \{defiance:figures\} prints it in figures always\./);
  onlyError(inNode('NARRATOR: {defiance:figure} times.', 'EXIT'), 2, /there is no form called "figure"\. Did you mean "figures"\?/);
});

test('numbers in text: a brace that is part of no number is kept, with a warning that says what was probably meant', () => {
  const kept = (line: string, message: RegExp, text: string): void => {
    only(inNode(line, 'EXIT'), 'warning', 2, message);
    assert.deepEqual(opAt(node(check(inNode(line, 'EXIT')).story as Story, 'a.begin').ops, 0), { op: 'line', who: { kind: 'narrator' }, text });
  };
  kept('NARRATOR: A stray { brace.', /This text has a brace that is not part of a number, so it will be printed as it stands\. A number is printed by \{name\} or \{name:figures\}/, 'A stray { brace.');
  kept('NARRATOR: Closed } only.', /brace that is not part of a number/, 'Closed } only.');
  kept('NARRATOR: {} and {two words}.', /brace that is not part of a number/, '{} and {two words}.');
  kept('NARRATOR: {Defiance} times.', /printed as it stands\. Did you mean \{defiance\}\?/, '{Defiance} times.');
  kept('NARRATOR: { defiance:figures } times.', /Did you mean \{defiance:figures\}\?/, '{ defiance:figures } times.');
  // One warning for a text, however many braces are wrong in it; a number beside them is still checked.
  only(inNode('NARRATOR: { one } and { two } and {defiance}.', 'EXIT'), 'warning', 2, /brace that is not part of a number/);
  const { diagnostics } = check(inNode('NARRATOR: { one } and {nope}.', 'EXIT'));
  assert.deepEqual(diagnostics.map((d) => d.severity).sort(), ['error', 'warning']);
});

test('numbers in text: a description that is always the same cannot print one, and says so', () => {
  only('ENDING gone "Gone"\n  ABOUT: After {defiance} refusals.', 'warning', 2, /\{defiance\} will be printed as it stands, braces and all: a number can be printed only in what a node says and offers/);
  only('TASK count "Count to {defiance:figures}"\n  ABOUT: Count.', 'warning', 1, /\{defiance:figures\} will be printed as it stands/);
  only('IDEA tally "A Tally"\n  PROMPT: Count.\n  RESULT: Counted.\n  ENTRY: The accused counted {leaves} leaves.', 'warning', 4, /\{leaves\} will be printed as it stands/);
  only('COINCIDENCE\n  TEXT: A clerk counted to {defiance}.', 'warning', 2, /will be printed as it stands/);
  // Braces of any other kind are printed as they stand in a description too, and now that the protagonist's
  // words may be written there, the writer is told (once for each text).
  const { story, diagnostics } = check('ENDING gone "Gone {really}"\n  ABOUT: After { some } refusals.'.replace('{really}', '{Really}'));
  assert.ok(story, 'a stray brace does not stop the story compiling');
  assert.deepEqual(
    diagnostics.map((d) => [d.severity, d.line]),
    [
      ['warning', 1],
      ['warning', 2],
    ],
  );
  for (const d of diagnostics) assert.match(d.message, /This text has a brace that is not part of one of the protagonist's words, so it will be printed as it stands\./);
  assert.equal(story.endings['gone']?.name, 'Gone {Really}');
});

test('layout: comments, blank lines, a byte-order mark and Windows line ends mean nothing', () => {
  const plain = compiled(inNode('NARRATOR: One.', 'EXIT'));
  const dressed = parseStory([{ name: 'test.docket', text: `\uFEFF// a comment\r\n\r\n${world(inNode('NARRATOR: One.', '', '// another', '    // an indented comment', 'EXIT')).replace(/\n/g, '\r\n')}` }]);
  assert.deepEqual(dressed.diagnostics, []);
  assert.deepEqual(dressed.story?.nodes['a.begin']?.ops, plain.nodes['a.begin']?.ops);
  assert.equal(dressed.story?.version, plain.version);
});

// ================================================================ conditions

test('conditions: precedence, brackets, every comparison and every test', () => {
  const story = compiled(
    inNode(
      '> set a_flag',
      '> set b_flag',
      'IF a_flag or b_flag and !a_flag',
      '  NARRATOR: One.',
      'IF (a_flag or b_flag) and !(a_flag and b_flag)',
      '  NARRATOR: Two.',
      'IF reason < 3 or nerve <= 1 or defiance > 2 or stage >= 3 or leaves == 0 or month != 12 or inked < 2 or doors_tried > doors_untried',
      '  NARRATOR: Three.',
      'IF seen(a.desk) and has(apple) and idea(joke) and mulling(joke) and task(find) and done(find)',
      '  NARRATOR: Four.',
      'IF defiance',
      '  NARRATOR: Five.',
      'IF !defiance > 2 and reason >= -1',
      '  NARRATOR: Six.',
      'IF before_out',
      '  NARRATOR: Seven.',
      'EXIT',
    ),
  );
  const conds = node(story, 'a.begin').ops.flatMap((op) => (op.op === 'jf' ? [op.cond] : []));
  const flag = (id: string) => ({ k: 'flag', id });
  const num = (v: number) => ({ k: 'num', v });
  const v = (kind: string, id: string) => ({ k: 'var', kind, id });
  // "and" binds tighter than "or"; "!" tighter than both.
  assert.deepEqual(conds[0], { k: 'or', a: flag('a_flag'), b: { k: 'and', a: flag('b_flag'), b: { k: 'not', e: flag('a_flag') } } });
  assert.deepEqual(conds[1], { k: 'and', a: { k: 'or', a: flag('a_flag'), b: flag('b_flag') }, b: { k: 'not', e: { k: 'and', a: flag('a_flag'), b: flag('b_flag') } } });
  const cmp = (op: string, a: unknown, b: unknown) => ({ k: 'cmp', op, a, b });
  const or = (a: unknown, b: unknown) => ({ k: 'or', a, b });
  // A voice, a meter, a counter and each of the engine's six numbers; "or" groups from the left.
  const terms: unknown[] = [
    cmp('<', v('voice', 'reason'), num(3)),
    cmp('<=', v('meter', 'nerve'), num(1)),
    cmp('>', v('counter', 'defiance'), num(2)),
    cmp('>=', v('special', 'stage'), num(3)),
    cmp('==', v('special', 'leaves'), num(0)),
    cmp('!=', v('special', 'month'), num(12)),
    cmp('<', v('special', 'inked'), num(2)),
    cmp('>', v('special', 'doors_tried'), v('special', 'doors_untried')),
  ];
  assert.deepEqual(conds[2], terms.reduce((a, b) => or(a, b)));
  const call = (fn: string, arg: string) => ({ k: 'call', fn, arg });
  const and = (a: unknown, b: unknown) => ({ k: 'and', a, b });
  assert.deepEqual(conds[3], and(and(and(and(and(call('seen', 'a.desk'), call('has', 'apple')), call('idea', 'joke')), call('mulling', 'joke')), call('task', 'find')), call('done', 'find')));
  // A number standing alone is true when above zero: it compiles to the number itself.
  assert.deepEqual(conds[4], v('counter', 'defiance'));
  // "!" in front of a comparison negates the comparison.
  assert.deepEqual(conds[5], and({ k: 'not', e: cmp('>', v('counter', 'defiance'), num(2)) }, cmp('>=', v('voice', 'reason'), num(-1))));
  assert.deepEqual(conds[6], flag('before_out'));
});

const BAD_CONDITIONS: readonly (readonly [condition: string, message: RegExp])[] = [
  // The engine's numbers of the first draft are numbers no longer.
  ['xp >= 100', /"xp" is a flag, not a number, so it cannot be compared with >=\. Only numbers can be compared: a number, a voice, a meter, a counter, or one of leaves, stage, doors_tried, doors_untried, month and inked\./],
  ['week != 30', /"week" is a flag, not a number/],
  ['defiance = 2', /write ==/],
  ['(defiance > 1', /bracket is opened .* never closed/],
  ['defiance > 1)', /bracket is closed .* never opened/],
  ['defiance >', /stops short/],
  ['1 < defiance < 3', /cannot be chained/],
  ['defiance > 1 AND reason > 1', /"and" in lowercase/],
  ['defiance > 1 && reason > 1', /the word "and"/],
  ['defiance > 1 || reason > 1', /the word "or"/],
  ['not defiance', /exclamation mark/],
  ['and defiance', /"and" needs a condition on both sides/],
  ['defiance reason', /"reason" is not expected/],
  ['has(pear)', /There is no item called "pear"/],
  ['has(joke)', /There is no item called "joke"\. "joke" is an idea\./],
  ['seen(desk)', /"desk" has one part/],
  ['seen(a.dask)', /There is no node called "a\.dask"\. Did you mean "a\.desk"\?/],
  ['idea(apple)', /There is no idea called "apple"\. "apple" is an item\./],
  ['task(finding)', /There is no task called "finding"/],
  ['has apple', /has needs an item in brackets/],
  ['seen', /seen needs a node in brackets after it: seen\(arrest\.wake\)/],
  ['carries(apple)', /There is no test called carries\(\.\.\.\)/],
  ['has()', /needs the id of an item/],
  ['has(apple, joke)', /takes one id/],
  ['a.desk', /looks like a node.*seen\(a\.desk\)/],
  ['Defiance > 1', /lowercase: "defiance"/],
  ['narrator', /built into the game/],
  ['before_nothing', /There is no ending called "nothing"/],
  ['before_oot', /There is no ending called "oot"\. Did you mean "out"\?/],
  ['(defiance > 1) > 0', /Only numbers can be compared/],
  ['has(apple) == 1', /Only numbers can be compared/],
  ['defiance > 1 ONCE', /always come last on a line: move ONCE in front of the IF/],
  ['defiance > 1 $', /"\$" is not expected/],
  ['$', /"\$" does not belong in a condition/],
];

test('conditions: each kind of mistake is explained, on its line', () => {
  for (const [condition, message] of BAD_CONDITIONS) {
    onlyError(inNode('NARRATOR: Before.', `IF ${condition}`, '  NARRATOR: Then.', 'EXIT'), 3, message);
  }
});

test('conditions: a bare flag cannot be compared, and the nearest number is suggested', () => {
  onlyError(inNode('> set seen_it', 'IF seen_it > 2', '  NARRATOR: x', 'EXIT'), 3, /"seen_it" is a flag, not a number, so it cannot be compared with >\. Only numbers can be compared/);
  onlyError(inNode('IF 2 <= defience', '  NARRATOR: x', 'EXIT'), 2, /"defience" is a flag, not a number.*Did you mean "defiance"\?/);
});

test('conditions: an IF with nothing after it, and an IF at the end of other lines', () => {
  onlyError(inNode('IF', '  NARRATOR: x', 'EXIT'), 2, /IF needs a condition after it/);
  onlyError(inNode('CHOICE', '  * "A" IF', '    EXIT', 'EXIT'), 3, /IF needs a condition after it/);
  onlyError(['LOCATION a.hall "Hall"', '  ART room IF', '  ART room', '  SPOT desk "Desk" -> a.desk'].join('\n'), 2, /IF needs a condition after it/);
});

// ================================================================ flow

test('flow: a node that falls off the end', () => {
  onlyError(inNode('NARRATOR: Hello.'), 2, /NODE a\.begin falls off the end: after this line the story has nowhere to go\. Finish the path with -> and a node, EXIT, RETURN or END\./);
  onlyError(inNode('NARRATOR: Hello.', '> add defiance 1'), 3, /falls off the end/);
  onlyError('NODE a.begin', 1, /NODE a\.begin is empty/);
  // An IF with no ELSE can always be skipped.
  onlyError(inNode('IF defiance > 1', '  EXIT'), 2, /falls off the end: when no branch of this IF is taken/);
  onlyError(inNode('IF defiance > 1', '  EXIT', 'ELIF defiance > 0', '  EXIT'), 2, /when no branch of this IF is taken/);
  // With an ELSE, the branch that carries on is the one named.
  onlyError(inNode('IF defiance > 1', '  EXIT', 'ELSE', '  NARRATOR: Quiet.'), 5, /falls off the end: after this line/);
  // A ROLL carries on after itself unless both outcomes leave.
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '    EXIT', '  FAIL', '    NARRATOR: No.'), 6, /falls off the end: after this line/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '  FAIL', '    EXIT'), 3, /falls off the end: nothing is written beneath this line/);
});

test('flow: a CHOICE falls through when an option carries on, or when the menu can be empty', () => {
  onlyError(inNode('CHOICE', '  * "A"', '    NARRATOR: x', '  * "B"', '    EXIT'), 4, /falls off the end: after this line/);
  onlyError(inNode('CHOICE', '  * "A"', '  * "B"', '    EXIT'), 3, /nothing is written beneath this line/);
  // Every option here can disappear: ONCE, IF, and a CHECK (which can lock).
  onlyError(inNode('CHOICE', '  * "A" ONCE', '    EXIT'), 2, /when none of this CHOICE's options is available/);
  onlyError(inNode('CHOICE', '  * "A" IF defiance > 1', '    EXIT'), 2, /when none of this CHOICE's options is available/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "A"', '    PASS', '      EXIT', '    FAIL', '      EXIT'), 2, /when none of this CHOICE's options is available/);
  // A check option carries on through its tail, or through an outcome when there is no tail.
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "A"', '    PASS', '      NARRATOR: x', '    FAIL', '      EXIT', '    NARRATOR: Tail.', '  * "B"', '    EXIT'), 8, /falls off the end: after this line/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "A"', '    PASS', '      EXIT', '    FAIL', '      NARRATOR: y', '  * "B"', '    EXIT'), 7, /falls off the end: after this line/);
  // The same shapes are fine once something follows the block.
  compiled(inNode('CHOICE', '  * "A"', '    NARRATOR: x', '  * "B" ONCE', '    LOOP', 'EXIT'));
});

test('flow: lines that can never be reached', () => {
  onlyError(inNode('EXIT', 'NARRATOR: never'), 3, /This line can never be reached/);
  onlyError(inNode('-> a.desk', '> add defiance 1', 'EXIT'), 3, /can never be reached/);
  onlyError(inNode('END out', 'EXIT'), 3, /can never be reached/);
  onlyError(inNode('IF defiance > 1', '  EXIT', 'ELSE', '  END out', 'NARRATOR: never', 'EXIT'), 6, /can never be reached/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '    EXIT', '  FAIL', '    -> a.desk', 'NARRATOR: never', 'EXIT'), 7, /can never be reached/);
  onlyError(inNode('CHOICE', '  * "A"', '    LOOP', '    NARRATOR: never', '  * "B"', '    EXIT'), 5, /can never be reached/);
  onlyError(inNode('CHOICE', '  * "A"', '    EXIT', '  * "B"', '    EXIT', 'NARRATOR: never', 'EXIT'), 7, /can never be reached/);
  // After a check both of whose outcomes leave, the lines that "follow either" follow neither.
  onlyError(
    inNode('CHOICE', '  * CHECK reason 9 "Try"', '    PASS', '      EXIT', '    FAIL', '      LOOP', '    NARRATOR: never', '  * "B"', '    EXIT'),
    8,
    /can never be reached: both PASS and FAIL above it go somewhere else/,
  );
  // Only the first such line of a run is reported.
  onlyError(inNode('EXIT', 'NARRATOR: never', 'NARRATOR: nor this', 'EXIT'), 3, /can never be reached/);
});

test('flow: LOOP outside a CHOICE option', () => {
  onlyError(inNode('NARRATOR: x', 'LOOP'), 3, /LOOP is only allowed inside a CHOICE option/);
  onlyError(inNode('IF defiance > 1', '  LOOP', 'EXIT'), 3, /LOOP is only allowed inside a CHOICE option/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '    LOOP', '  FAIL', 'EXIT'), 4, /LOOP is only allowed inside a CHOICE option/);
  // Inside an option it is allowed at any depth.
  compiled(inNode('CHOICE', '  * "A" ONCE', '    IF defiance > 1', '      ROLL reason 9 "Try"', '        PASS', '          LOOP', '        FAIL', '          LOOP', '    LOOP', 'EXIT'));
});

test('flow: PASS or FAIL missing', () => {
  onlyError(inNode('ROLL reason 9 "Try"', '  FAIL', '    NARRATOR: x', 'EXIT'), 2, /This ROLL has no PASS\. PASS and FAIL must both be present/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '    NARRATOR: x', 'EXIT'), 2, /This ROLL has no FAIL/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    PASS', '      NARRATOR: x', '  * "B"', '    EXIT'), 3, /This CHECK has no FAIL/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    FAIL', '      NARRATOR: x', '  * "B"', '    EXIT'), 3, /This CHECK has no PASS/);
  onlyError(inNode('ROLL reason 9 "Try"', 'EXIT'), 2, /This ROLL has neither PASS nor FAIL/);
});

test('flow: MOD after PASS or FAIL, and other lines out of place under a check', () => {
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '    NARRATOR: x', '  MOD +1 IF has(apple) "An apple"', '  FAIL', '    NARRATOR: y', 'EXIT'), 5, /MOD lines come first, before PASS and FAIL/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    PASS', '    FAIL', '    MOD -1 IF defiance > 2 "Too loud"', '  * "B"', '    EXIT', 'EXIT'), 6, /MOD lines come first, before PASS and FAIL/);
  onlyError(inNode('ROLL reason 9 "Try"', '  NARRATOR: Early.', '  PASS', '  FAIL', 'EXIT'), 3, /Only MOD lines may stand between a ROLL line and its PASS and FAIL/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '  FAIL', '  NARRATOR: Late.', 'EXIT'), 5, /Nothing follows PASS and FAIL inside a ROLL/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '  PASS', '  FAIL', 'EXIT'), 4, /already has a PASS/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS -> a.desk', '  FAIL', 'EXIT'), 3, /PASS stands alone on its line/);
  onlyError(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    PASS', '    NARRATOR: Between.', '    FAIL', '  * "B"', '    EXIT'), 6, /FAIL must come before the lines that follow either outcome/);
  onlyError(inNode('PASS', '  NARRATOR: x', 'EXIT'), 2, /PASS belongs directly beneath a ROLL line or a CHECK option/);
  onlyError(inNode('MOD +1 IF has(apple) "An apple"', 'EXIT'), 2, /MOD belongs directly beneath a ROLL line or a CHECK option/);
});

test('flow: a malformed MOD', () => {
  const mod = (line: string): string => inNode('ROLL reason 9 "Try"', `  ${line}`, '  PASS', '  FAIL', 'EXIT');
  onlyError(mod('MOD +1'), 3, /A modifier is written MOD \+1 IF condition "reason", or MOD \+1 "reason" for one that always applies/);
  onlyError(mod('MOD "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +0 "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 has(apple) "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 IF "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 "An apple" "Another"'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 "An apple" IF has(apple)'), 3, /Here the IF comes after the reason: the reason is always last/);
  onlyError(mod('MOD +1 ""'), 3, /empty reason/);
  onlyError(mod('MOD IF has(apple) "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +0 IF has(apple) "An apple"'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 IF has(apple)'), 3, /A modifier is written/);
  onlyError(mod('MOD +1 IF has(pear) "A pear"'), 3, /There is no item called "pear"/);
  onlyError(mod('MOD +1 IF has(apple) ""'), 3, /empty reason/);
  const story = compiled(mod('MOD -2 IF (has(apple) or defiance > 1) and !seen(a.desk) "It is complicated"'));
  const roll = node(story, 'a.begin').ops[0];
  assert.ok(roll && roll.op === 'roll');
  assert.equal(roll.check.mods[0]?.n, -2);
  assert.equal(roll.check.mods[0]?.reason, 'It is complicated');
  assert.equal(roll.check.mods[0]?.cond.k, 'and');
});

test('flow: a MOD with no IF is a slip that always applies', () => {
  const story = compiled(
    inNode(
      'ROLL reason 9 "Try"',
      '  MOD +2 "He is a superior here"',
      '  MOD -1 IF has(apple) "An apple"',
      '  PASS',
      '  FAIL',
      'CHOICE',
      '  * CHECK reason 3 "Ask" FINAL',
      '    MOD -2 "It is \\"late\\" -- very"',
      '    PASS',
      '    FAIL',
      'EXIT',
    ),
  );
  const ops = node(story, 'a.begin').ops;
  const roll = ops[0];
  assert.ok(roll && roll.op === 'roll');
  // The condition of a slip that has none is one that always holds, so nothing that reads a CheckMod needs to know the difference.
  assert.deepEqual(roll.check.mods[0], { n: 2, cond: { k: 'num', v: 1 }, reason: 'He is a superior here' });
  assert.equal(roll.check.mods[1]?.cond.k, 'call');
  const asked = ops.find((op) => op.op === 'choice');
  assert.ok(asked && asked.op === 'choice');
  assert.deepEqual(asked.options[0]?.check?.mods, [{ n: -2, cond: { k: 'num', v: 1 }, reason: 'It is \u201Clate\u201D \u2014 very' }]);
  // Each MOD line is still found by its own key, whichever form it has.
  const at = originsOf(story)?.at ?? {};
  assert.equal(at['a.begin#c1#m1']?.line, 3);
  assert.equal(at['a.begin#c1#m2']?.line, 4);
  assert.equal(at['a.begin#c2#m1']?.line, 9);
});

test('flow: a CHOICE with no options', () => {
  onlyError(inNode('CHOICE', 'EXIT'), 2, /This CHOICE has no options/);
});

test('flow: a CHOICE that can never be left', () => {
  onlyError(inNode('CHOICE', '  * "A"', '    LOOP', '  * "B" ONCE', '    LOOP'), 2, /This CHOICE can never be left: the option "A" is always available, and every option comes back to the choice with LOOP/);
  onlyError(inNode('CHOICE', '  * "A"', '    NARRATOR: Round again.', '    LOOP'), 2, /This CHOICE can never be left/);
  onlyError(inNode('CHOICE', '  * "A"', '    LOOP', '  * CHECK reason 9 "B"', '    PASS', '      LOOP', '    FAIL', '      LOOP'), 2, /This CHOICE can never be left/);
  // It can be left as soon as one option goes somewhere, even deep inside it...
  compiled(inNode('CHOICE', '  * "A"', '    LOOP', '  * "B" ONCE', '    IF defiance > 1', '      EXIT', '    LOOP'));
  compiled(inNode('CHOICE', '  * "A"', '    LOOP', '  * CHECK reason 9 "B"', '    PASS', '      END out', '    FAIL', '      LOOP'));
  // ...and a menu that empties itself is left that way.
  compiled(inNode('CHOICE', '  * "A" ONCE', '    LOOP', '  * "B" ONCE', '    LOOP', 'EXIT'));
});

// ================================================================ names and references

test('names: reserved ids cannot be declared', () => {
  for (const id of ['narrator', 'k', 'file']) onlyError(`COUNTER ${id}`, 1, new RegExp(`"${id}" cannot be used as an id`));
  for (const id of ['loop', 'if', 'node', 'choice', 'once', 'pass', 'end', 'and', 'seen', 'set', 'coincidence', 'habit', 'unrolled']) {
    onlyError(`ITEM ${id} "A thing"`, 1, new RegExp(`"${id}" cannot be used as an id`));
  }
  // The engine's own numbers.
  for (const id of ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked']) {
    onlyError(`ITEM ${id} "A thing"`, 1, new RegExp(`"${id}" cannot be used as an id`));
    onlyError(`COUNTER ${id}`, 1, new RegExp(`"${id}" cannot be used as an id`));
  }
  onlyError('CHARACTER exit "The Way Out"', 1, /"exit" cannot be used as an id/);
  // The numbers of the first draft are the engine's no longer, and are free again.
  const story = compiled('COUNTER xp\nCOUNTER week\nCOUNTER clock');
  assert.deepEqual(Object.keys(story.counters), ['xp', 'week', 'clock', 'defiance', 'rank']);
});

test('names: an id declared twice, in the same file or another', () => {
  onlyError('ITEM apple "Another apple"', 10, /The item "apple" is declared twice: it is already declared at test\.docket:1/);
  onlyError('NODE a.desk\n  EXIT', 31, /The node "a\.desk" is declared twice/);
  const twoFiles = parseStory([
    { name: 'one.docket', text: world('ENDING out "Out again"') },
    { name: 'two.docket', text: 'TASK find "Find it again"\n' },
  ]);
  assert.deepEqual(
    twoFiles.diagnostics.map((d) => [d.file, d.line, d.message.slice(0, 40)]),
    [
      ['one.docket', 16, 'The ending "out" is declared twice: it i'],
      ['two.docket', 1, 'The task "find" is declared twice: it is'],
    ],
  );
});

test('names: voices, groups, meters, counters and characters share one set of names', () => {
  onlyError('CHARACTER reason "Reason"', 6, /"reason" is already the id of a character \(test\.docket:1\)\. Voices, groups, meters, counters and characters share one set of names/);
  onlyError('COUNTER nerve', 7, /"nerve" is already the id of a counter/);
  onlyError('METER head "Head" BASE 1', 5, /"head" is already the id of a meter/);
  // Other kinds may reuse an id: a chapter and the person it is named for, say.
  const story = compiled(['CHAPTER clerk "The Clerk"', '  NUMBER: 2', '  MONTH: 2', 'ITEM find "A finding"', 'ENDING apple "Apple"'].join('\n'));
  assert.ok(story.chapters['clerk'] && story.characters['clerk']);
});

test('names: the shape of ids', () => {
  onlyError('NODE lonely\n  EXIT', 1, /"lonely" has one part, and the id of a node has two, joined by a dot: arrest\.wake/);
  onlyError('LOCATION hall "Hall"\n  ART room\n  SPOT desk "Desk" -> a.desk', 1, /"hall" has one part, and the id of a location has two/);
  onlyError('NODE a.b.c\n  EXIT', 1, /"a\.b\.c" is not the id of a node/);
  onlyError('ITEM a.pear "A pear"', 1, /"a\.pear" has two parts, and the id of an item has one/);
  onlyError('ITEM Pear "A pear"', 1, /Ids are written in lowercase: "pear"/);
  onlyError('ITEM 2pears "Two pears"', 1, /"2pears" is not an id/);
  onlyError('ITEM frau-grubach "Frau Grubach"', 1, /is not an id/);
  onlyError(inNode('-> begin'), 2, /"begin" has one part, and the id of a node has two/);
  onlyError(inNode('> give a.apple', 'EXIT'), 2, /"a\.apple" has two parts, and the id of an item has one/);
});

test('names: a speaker must be NARRATOR, K, FILE, a character or a voice', () => {
  compiled(inNode('NARRATOR: One.', 'K: Two.', 'FILE: Three.', 'CLERK: Four.', 'REASON: Five.', 'REASON [5]: Six.', 'REASON [<3]: Seven.', 'REASON [ < 12 ]: Eight.', 'EXIT'));
  onlyError(inNode('CLERC: Hello.', 'EXIT'), 2, /Nobody called CLERC can speak: there is no CHARACTER or VOICE with the id "clerc"\. Did you mean CLERK\?/);
  onlyError(inNode('APPLE: Hello.', 'EXIT'), 2, /Nobody called APPLE can speak.*"apple" is an item, and only characters and voices speak/);
  onlyError(inNode('Clerk: Hello.', 'EXIT'), 2, /A speaker is written in capitals: CLERK:/);
  onlyError(inNode('CLERK:', 'EXIT'), 2, /CLERK: has no text after the colon/);
  onlyError(inNode('The cook did not come.', 'EXIT'), 2, /This line is not something a node can contain\. A line of text begins with who says it and a colon/);
  onlyError(inNode('exit'), 2, /not something a node can contain\. \(EXIT is written in capitals\.\)/);
});

test('names: gates are for voices only, from 1 to 12', () => {
  onlyError(inNode('CLERK [3]: Hello.', 'EXIT'), 2, /Only a voice's line can be gated by a rating, and CLERK is not a voice/);
  onlyError(inNode('NARRATOR [3]: Hello.', 'EXIT'), 2, /NARRATOR is not a voice/);
  onlyError(inNode('K [<3]: Hello.', 'EXIT'), 2, /K is not a voice/);
  onlyError(inNode('REASON [13]: Hello.', 'EXIT'), 2, /A gate's rating must be from 1 to 12; 13 is outside that/);
  onlyError(inNode('REASON [0]: Hello.', 'EXIT'), 2, /from 1 to 12; 0 is outside that/);
  onlyError(inNode('REASON [<0]: Hello.', 'EXIT'), 2, /from 1 to 12/);
  onlyError(inNode('REASON [>=5]: Hello.', 'EXIT'), 2, /\[>=5\] is not a gate\. A gate is a rating in square brackets: \[5\] shows the line at 5 or more, \[<3\] shows it below 3/);
  const story = compiled(inNode('REASON [1]: Low.', 'REASON [<12]: High.', 'EXIT'));
  assert.deepEqual(node(story, 'a.begin').ops.map((op) => (op.op === 'line' ? op.gate : null)), [{ voice: 'reason', threshold: 1, below: false }, { voice: 'reason', threshold: 12, below: true }, null]);
});

test('names: a check difficulty is a whole number from 0 to 99, and is questioned when no voice could reach it', () => {
  const roll = (difficulty: string): string => inNode(`ROLL reason ${difficulty} "Try"`, '  PASS', '  FAIL', 'EXIT');
  const chosen = (difficulty: string): string => inNode('CHOICE', `  * CHECK reason ${difficulty} "Try"`, '    PASS', '    FAIL', 'EXIT');
  onlyError(roll('100'), 2, /A difficulty must be from 0 to 99; 100 is outside that/);
  onlyError(chosen('250'), 3, /from 0 to 99; 250 is outside that/);
  onlyError(roll('hard'), 2, /A ROLL needs a difficulty after the voice, and "hard" is not a whole number/);
  onlyError(chosen('-1'), 3, /A CHECK needs a difficulty after the voice, and "-1" is not a whole number/);
  onlyError(roll('3.5'), 2, /"3\.5" is not a whole number/);
  // With MAX_RATING 6 the best a voice can bring unaided is 6 and a six: 12, against the difficulty and at least a one.
  only(roll('12'), 'warning', 2, /A difficulty of 12 is far outside the usual range of 1 to 9: even a voice rated 6 cannot pass it unless something adds 1 or more/);
  only(chosen('98'), 'warning', 3, /A difficulty of 98 is far outside the usual range.*unless something adds 87 or more.*write 99/);
  // 99 is the script's way of saying that a check is not meant to be passable, and is not questioned.
  compiled(chosen('99'));
  compiled(roll('99'));
  for (const fine of ['0', '1', '5', '9', '11']) {
    assert.equal(node(compiled(roll(fine)), 'a.begin').ops.flatMap((op) => (op.op === 'roll' ? [op.check.difficulty] : []))[0], Number(fine));
    compiled(chosen(fine));
  }
  // The line that is questioned moves with MAX_RATING.
  const raised = parseStory([{ name: 'test.docket', text: world(roll('13')).replace('PENCIL_SLOTS: 3', 'MAX_RATING: 8') }]);
  assert.deepEqual(raised.diagnostics, []);
});

test('names: no CHECK and no ROLL may use an UNROLLED voice, though it speaks like any other', () => {
  const window = 'VOICE window "The Window" IN head UNROLLED';
  onlyError([inNode('ROLL window 3 "Look out"', '  PASS', '  FAIL', 'EXIT'), window].join('\n'), 2, /The voice "window" is UNROLLED: it only ever speaks, and no ROLL may use it\. The voices that can be rolled are reason\./);
  onlyError([inNode('CHOICE', '  * CHECK window 3 "Look out"', '    PASS', '    FAIL', 'EXIT'), window].join('\n'), 3, /The voice "window" is UNROLLED: it only ever speaks, and no CHECK may use it/);
  // The same when the voice is declared before the node, and when it is also LOCKED.
  onlyError(['VOICE doorkeeper "The Doorkeeper" IN head LOCKED UNROLLED', inNode('ROLL doorkeeper 3 "Wait"', '  PASS', '  FAIL', 'EXIT')].join('\n'), 3, /The voice "doorkeeper" is UNROLLED/);
  const story = compiled([inNode('WINDOW: Somebody is watching.', 'WINDOW [3]: Two of them now.', 'IF window >= 2', '  NARRATOR: x', '> raise window 1', 'EXIT'), window, 'METER glass "Glass" BASE 1 VOICE window'].join('\n'));
  assert.deepEqual(story.voices['window'], { id: 'window', name: 'The Window', group: 'head', about: '', locked: false, unrolled: true });
  assert.equal(story.voices['reason']?.unrolled, false);
});

const UNKNOWN: readonly (readonly [name: string, script: string, line: number, message: RegExp])[] = [
  ['-> node', inNode('-> a.begim'), 2, /There is no node called "a\.begim"\. Did you mean "a\.begin"\?/],
  ['-> with nothing', inNode('->'), 2, /-> needs the id of the node to go on to/],
  ['END ending', inNode('END oot'), 2, /There is no ending called "oot"\. Did you mean "out"\?/],
  ['END with nothing', inNode('END'), 2, /END needs the id of an ending/],
  ['give item', inNode('> give appel', 'EXIT'), 2, /There is no item called "appel"\. Did you mean "apple"\?/],
  ['take item', inNode('> take pear', 'EXIT'), 2, /There is no item called "pear"/],
  ['give an idea', inNode('> give joke', 'EXIT'), 2, /There is no item called "joke"\. "joke" is an idea\./],
  ['offer idea', inNode('> offer jok', 'EXIT'), 2, /There is no idea called "jok"\. Did you mean "joke"\?/],
  ['task', inNode('> task fnid', 'EXIT'), 2, /There is no task called "fnid"\. Did you mean "find"\?/],
  ['done', inNode('> done found', 'EXIT'), 2, /There is no task called "found"/],
  ['raise voice', inNode('> raise raeson 1', 'EXIT'), 2, /There is no voice called "raeson"\. Did you mean "reason"\?/],
  ['raise a meter', inNode('> raise nerve 1', 'EXIT'), 2, /There is no voice called "nerve"\. "nerve" is a meter\./],
  ['hurt meter', inNode('> hurt nerv 1', 'EXIT'), 2, /There is no meter called "nerv"\. Did you mean "nerve"\?/],
  ['heal meter', inNode('> heal reason 1', 'EXIT'), 2, /There is no meter called "reason"\. "reason" is a voice\./],
  ['add counter', inNode('> add defience 1', 'EXIT'), 2, /There is no counter called "defience"\. Did you mean "defiance"\?/],
  ['move location', inNode('> move a.rom', 'EXIT'), 2, /There is no location called "a\.rom"\. Did you mean "a\.room"\?/],
  ['move to a node', inNode('> move a.desk', 'EXIT'), 2, /There is no location called "a\.desk"\. "a\.desk" is a node\./],
  ['chapter', inNode('> chapter two', 'EXIT'), 2, /There is no chapter called "two"\.$/],
  ['ROLL voice', inNode('ROLL resaon 9 "Try"', '  PASS', '  FAIL', 'EXIT'), 2, /There is no voice called "resaon"\. Did you mean "reason"\?/],
  ['CHECK voice', inNode('CHOICE', '  * CHECK clerk 9 "Try"', '    PASS', '    FAIL', 'EXIT'), 3, /There is no voice called "clerk"\. "clerk" is a character\./],
  ['TAG counter', inNode('CHOICE', '  * "A" TAG nerve', '    EXIT'), 3, /There is no counter called "nerve"\. "nerve" is a meter\./],
  ['TAG misspelled', inNode('CHOICE', '  * "A" TAG rnak', '    EXIT'), 3, /There is no counter called "rnak"\. Did you mean "rank"\?/],
  ['CAPPED meter', 'VOICE pride "Pride" IN head\n  CAPPED: nerv', 2, /There is no meter called "nerv"\. Did you mean "nerve"\?/],
  ['CAPPED by a counter', 'VOICE pride "Pride" IN head\n  CAPPED: defiance', 2, /There is no meter called "defiance"\. "defiance" is a counter\./],
  ['FEEDS counter', 'COUNTER visits\n  FEEDS: defience', 2, /There is no counter called "defience"\. Did you mean "defiance"\?/],
  ['FEEDS a meter', 'COUNTER visits\n  FEEDS: nerve', 2, /There is no counter called "nerve"\. "nerve" is a meter\./],
  ['COINCIDENCE IF', 'COINCIDENCE IF has(pear)\n  TEXT: A door opened.', 1, /There is no item called "pear"/],
  ['VOICE IN group', 'VOICE pride "Pride" IN haed', 1, /There is no group called "haed"\. Did you mean "head"\?/],
  ['METER VOICE', 'METER breath "Breath" BASE 1 VOICE lungs', 1, /There is no voice called "lungs"/],
  ['METER ZERO', 'METER breath "Breath" BASE 1\n  ZERO -> a.faint', 2, /There is no node called "a\.faint"/],
  ['GROWS', 'COUNTER visits\nVOICE accused "The Accused" IN head LOCKED\n  GROWS: visit / 2', 3, /A voice can grow with a counter or with one of the game's own numbers.*"visit" is neither\. Did you mean "visits"\?/],
  ['BONUS voice', 'ITEM badge "A badge"\n  BONUS: pride +1', 2, /There is no voice or meter called "pride"/],
  ['BONUS of a counter', 'ITEM badge "A badge"\n  BONUS: defiance +1', 2, /There is no voice or meter called "defiance"\. "defiance" is a counter\./],
  ['USE', 'ITEM pill "A pill"\n  USE: heal breath 1', 2, /There is no meter called "breath"/],
  ['WHILE', 'IDEA plan "A Plan"\n  PROMPT: p\n  ENDLESS: yes\n  WHILE: raeson -1', 4, /There is no voice or meter called "raeson"\. Did you mean "reason"\?/],
  ['RATINGS voice', 'BUILD other "Other"\n  RATINGS: reason 1, pride 2', 2, /There is no voice called "pride"/],
  ['ENTER node', 'LOCATION a.hall "Hall"\n  ART room\n  ENTER -> a.arrive\n  SPOT desk "Desk" -> a.desk', 3, /There is no node called "a\.arrive"/],
  ['SPOT node', 'LOCATION a.hall "Hall"\n  ART room\n  SPOT desk "Desk" -> a.dask', 3, /There is no node called "a\.dask"\. Did you mean "a\.desk"\?/],
  ['SPOT AS character', 'LOCATION a.hall "Hall"\n  ART room\n  SPOT desk "Desk" AS reason -> a.desk', 3, /There is no character called "reason"\. "reason" is a voice\./],
  ['WAY location', 'LOCATION a.hall "Hall"\n  ART room\n  WAY door "Out" -> a.rooms', 3, /There is no location called "a\.rooms"\. Did you mean "a\.room"\?/],
];

test('references: every id referred to must exist, with the right kind, and the nearest one is suggested', () => {
  for (const [name, script, line, message] of UNKNOWN) {
    try {
      onlyError(script, line, message);
    } catch (problem) {
      throw new Error(`[${name}] ${problem instanceof Error ? problem.message : String(problem)}`);
    }
  }
});

test('references: START must name a node that exists', () => {
  const { story, diagnostics } = parseStory([{ name: 'test.docket', text: world('').replace('START -> a.start', 'START -> a.strat') }]);
  assert.equal(story, null);
  assert.deepEqual(diagnostics.map((d) => [d.line, d.message]), [[25, 'There is no node called "a.strat". Did you mean "a.start"?']]);
});

test('references: a build must rate every voice, each from 0 to MAX_RATING', () => {
  onlyError('VOICE pride "Pride" IN head\nBUILD other "Other"\n  RATINGS: reason 1', 3, /The build "other" must give a rating to every voice, and it leaves out pride/);
  onlyError('VOICE pride "Pride" IN head\nVOICE lungs "Lungs" IN head\nBUILD other "Other"\n  RATINGS: lungs 1', 4, /it leaves out pride and reason/);
  onlyError('BUILD strong "Strong"\n  RATINGS: reason 9', 2, /The rating 9 for "reason" is above MAX_RATING \(6\)\. A build's ratings run from 0 to 6/);
  onlyError('BUILD odd "Odd"\n  RATINGS: reason -1', 2, /"reason -1" cannot be read/);
  onlyError('BUILD odd "Odd"\n  RATINGS: reason 1, reason 2', 2, /rates the voice "reason" twice/);
  onlyError('BUILD odd "Odd"\n  RATINGS: reason', 2, /"reason" cannot be read\. RATINGS is a list separated by commas/);
  onlyError('BUILD odd "Odd"\n  ABOUT: Nothing else.', 1, /The build "odd" has no RATINGS line/);
  // MAX_RATING is read from RULES wherever RULES is written.
  const story = compiled('BUILD weak "Weak"\n  RATINGS: reason 0\nBUILD strong "Strong"\n  RATINGS: reason 6');
  assert.deepEqual(story.builds['weak']?.ratings, { reason: 0 });
  assert.deepEqual(story.builds['strong']?.ratings, { reason: 6 });
  const lowered = parseStory([{ name: 'test.docket', text: world('BUILD strong "Strong"\n  RATINGS: reason 5').replace('PENCIL_SLOTS: 3', 'PENCIL_SLOTS: 3\n  MAX_RATING: 4') }]);
  assert.deepEqual(lowered.diagnostics.map((d) => [d.line, /above MAX_RATING \(4\)/.test(d.message)]), [[2, true]]);
});

test('references: a chapter needs NUMBER and MONTH, and WEEK is gone', () => {
  onlyError('CHAPTER two "Two"\n  NUMBER: 2', 1, /The chapter "two" has no MONTH: the month of the year-long trial the chapter falls in, from 1 to 12/);
  onlyError('CHAPTER two "Two"\n  MONTH: 2', 1, /The chapter "two" has no NUMBER/);
  onlyError('CHAPTER two "Two"\n  NUMBER: 2\n  MONTH: 13', 3, /MONTH is the month of the year-long trial the chapter falls in, from 1 to 12; "13" will not do/);
  onlyError('CHAPTER two "Two"\n  NUMBER: 2\n  MONTH: 0', 3, /from 1 to 12; "0" will not do/);
  onlyError('CHAPTER two "Two"\n  NUMBER: 2\n  MONTH: May', 3, /"May" will not do/);
  onlyError('CHAPTER two "Two"\n  NUMBER: 0\n  MONTH: 2', 2, /NUMBER is the position of the chapter in the story/);
  onlyError('CHAPTER two "Two"\n  NUMBER: second\n  MONTH: 2', 2, /"second" will not do/);
  // One message for a chapter still written the old way, and it says what to write instead.
  onlyError('CHAPTER two "Two"\n  NUMBER: 2\n  WEEK: 30', 3, /WEEK no longer exists: the trial is counted in months\. Write MONTH/);
  onlyError('CHAPTER two "Two"\n  NUMBER: 2\n  WEEK: 30\n  MONTH: 7', 3, /WEEK no longer exists/);
  // Reported at the later of the two.
  onlyError('CHAPTER two "Two"\n  NUMBER: 1\n  MONTH: 2', 19, /The chapters "two" and "one" both have NUMBER 1/);
  const story = compiled('CHAPTER two "Two"\n  NUMBER: 2\n  MONTH: 12\nCHAPTER three "Three"\n  NUMBER: 3\n  MONTH: 12\n  DATE: The eve of "it"');
  assert.deepEqual(story.chapters['two'], { id: 'two', name: 'Two', number: 2, date: '', month: 12 });
  // Two chapters may fall in the same month.
  assert.deepEqual(story.chapters['three'], { id: 'three', name: 'Three', number: 3, date: 'The eve of \u201Cit\u201D', month: 12 });
});

test('flags: a flag cannot share a name with a voice, a meter, a counter, one of the game\'s numbers or a built-in', () => {
  onlyError(inNode('> set reason', 'EXIT'), 2, /"reason" is a voice, not a flag.*> raise reason 1/);
  onlyError(inNode('> set nerve', 'EXIT'), 2, /"nerve" is a meter, not a flag.*> hurt nerve 1 or > heal nerve 1/);
  onlyError(inNode('> unset defiance', 'EXIT'), 2, /"defiance" is a counter, not a flag.*> add defiance 1/);
  for (const special of ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked']) {
    onlyError(inNode(`> set ${special}`, 'EXIT'), 2, new RegExp(`"${special}" is one of the game's own numbers`));
  }
  for (const builtIn of ['narrator', 'k', 'file']) onlyError(inNode(`> set ${builtIn}`, 'EXIT'), 2, new RegExp(`"${builtIn}" is built into the game and cannot be a flag`));
  onlyError('ITEM badge "A badge"\n  BONUS: set reason', 2, /"reason" is a voice, not a flag/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  RESULT: r\n  AFTER: set inked', 4, /"inked" is one of the game's own numbers/);
  onlyError(inNode('> set Talked', 'EXIT'), 2, /"Talked" is not a flag name/);
  for (const word of ['and', 'or', 'not', 'seen', 'has', 'idea', 'mulling', 'task', 'done']) {
    onlyError(inNode(`> set ${word}`, 'EXIT'), 2, new RegExp(`"${word}" is a word that conditions use for themselves`));
  }
  // A flag may share a name with things that are never numbers or speakers.
  compiled(inNode('> set apple', 'IF apple', '  NARRATOR: x', 'EXIT'));
});

test('flags: "before_" flags belong to the game', () => {
  onlyError(inNode('> set before_out', 'EXIT'), 2, /Flags that begin "before_" are set by the game itself.*cannot set or unset them/);
  onlyError(inNode('> unset before_out', 'EXIT'), 2, /cannot set or unset them/);
  onlyError('ITEM badge "A badge"\n  BONUS: set before_out', 2, /cannot set or unset them/);
  onlyError(inNode('IF before_nothing', '  NARRATOR: x', 'EXIT'), 2, /one for each ending, "before_" followed by the ending's id\. There is no ending called "nothing"/);
  compiled(inNode('IF before_out and !before_out', '  NARRATOR: x', 'EXIT'));
});

// ================================================================ effects, modifiers, declarations

test('effects: every kind compiles', () => {
  const story = compiled(
    inNode(
      '> set told',
      '> unset told',
      '> add defiance 2',
      '> add defiance -1',
      '> add defiance +3',
      '> hurt nerve 1',
      '> heal nerve 2',
      '> point 1',
      '> point 3',
      '> give apple',
      '> take apple',
      '> offer joke',
      '> task find',
      '> done find',
      '> raise reason 1',
      '> raise reason -2',
      '> move a.room',
      '> chapter one',
      '> faircopy',
      '>faircopy',
      '>sound door_slam',
      'IF told',
      '  NARRATOR: x',
      'EXIT',
    ),
  );
  assert.deepEqual(
    node(story, 'a.begin').ops.flatMap((op) => (op.op === 'fx' ? [op.fx] : [])),
    [
      { fx: 'set', flag: 'told' },
      { fx: 'unset', flag: 'told' },
      { fx: 'add', counter: 'defiance', n: 2 },
      { fx: 'add', counter: 'defiance', n: -1 },
      { fx: 'add', counter: 'defiance', n: 3 },
      { fx: 'hurt', meter: 'nerve', n: 1 },
      { fx: 'heal', meter: 'nerve', n: 2 },
      { fx: 'point', n: 1 },
      { fx: 'point', n: 3 },
      { fx: 'give', item: 'apple' },
      { fx: 'take', item: 'apple' },
      { fx: 'offer', idea: 'joke' },
      { fx: 'task', task: 'find' },
      { fx: 'done', task: 'find' },
      { fx: 'raise', voice: 'reason', n: 1 },
      { fx: 'raise', voice: 'reason', n: -2 },
      { fx: 'move', location: 'a.room' },
      { fx: 'chapter', chapter: 'one' },
      { fx: 'faircopy' },
      { fx: 'faircopy' },
      { fx: 'sound', cue: 'door_slam' },
    ],
  );
});

const BAD_EFFECTS: readonly (readonly [effect: string, message: RegExp])[] = [
  ['> sett told', /"sett" is not something that can happen\. Did you mean "set"\? The effects are set, unset, add/],
  ['> Set told', /Write it in lowercase: "set"/],
  ['>', /Something is missing here/],
  ['> add defiance', /"add" is missing something\. Write it like this: "> add counter 2"/],
  ['> add defiance two', /"two" is not a whole number/],
  ['> add defiance 1 2', /too much on this line after "add"/],
  ['> hurt nerve 0', /"0" is not a whole number above zero \(to give some back, use heal\)/],
  ['> hurt nerve -1', /to give some back, use heal/],
  ['> heal nerve', /"heal" is missing something\. Write it like this: "> heal meter 1"/],
  ['> point 0', /"0" is not a whole number above zero: "point" says how many points the player is given to place\. Write it like this: "> point 1"/],
  ['> point', /"point" is missing something\. Write it like this: "> point 1"/],
  ['> point -1', /"-1" is not a whole number above zero/],
  ['> point reason', /"reason" is not a whole number above zero/],
  ['> point 1 reason', /too much on this line after "point"/],
  ['> faircopy joke', /"faircopy" takes nothing after it \(it fair-copies every paragraph that is in pencil\), and "joke" follows it\. Write it like this: "> faircopy"/],
  ['> Faircopy', /Write it in lowercase: "faircopy"/],
  ['> fair_copy', /"fair_copy" is not something that can happen\. Did you mean "faircopy"\?/],
  // What the first draft had and the game no longer has: said so, with what to write now.
  ['> xp 20', /"xp" no longer exists: the game has no experience points\. To give the player a point to place on a voice write "> point 1"/],
  ['> xp', /"xp" no longer exists/],
  ['> clock 09:30', /"clock" no longer exists: no clock runs inside a scene\..*MONTH.*"> faircopy"/],
  // A word every object inherits is not something that can happen either.
  ['> constructor x', /"constructor" is not something that can happen/],
  ['> raise reason 0', /not a whole number other than zero/],
  ['> give', /"give" is missing something/],
  ['> sound Door-Slam', /is not the name of a sound/],
  ['> set told again', /too much on this line after "set"/],
];

test('effects: each kind of mistake is explained, on its line', () => {
  for (const [effect, message] of BAD_EFFECTS) onlyError(inNode('NARRATOR: Before.', effect, 'EXIT'), 3, message);
  // The list of what can happen is the new one.
  const { diagnostics } = check(inNode('> sett told', 'EXIT'));
  assert.match(diagnostics[0]?.message ?? '', /The effects are set, unset, add, hurt, heal, point, give, take, offer, faircopy, task, done, raise, move, chapter and sound\.$/);
});

test('effects: an item\'s USE list takes the same words, the new ones and the removed ones alike', () => {
  const story = compiled('ITEM pen "A pen"\n  USE: faircopy, point 2');
  assert.deepEqual(story.items['pen']?.use, [{ fx: 'faircopy' }, { fx: 'point', n: 2 }]);
  onlyError('ITEM watch "A watch"\n  USE: clock 09:30', 2, /"clock" no longer exists.*fair-copied by "faircopy"/);
  onlyError('ITEM primer "A primer"\n  USE: xp 5', 2, /"xp" no longer exists.*write "point 1"/);
  onlyError('ITEM pen "A pen"\n  USE: faircopy joke', 2, /"faircopy" takes nothing after it.*Write it like this: "faircopy"/);
});

test('declarations: RULES has five keys, and the defaults apply to every one that is missing', () => {
  const defaults = { maxRating: 6, attemptsPerPoint: 4, pointsPerChapter: 1, pencilSlots: 3, leavesPerStage: 12 };
  const none = parseStory([{ name: 'test.docket', text: world('').replace('RULES\n  PENCIL_SLOTS: 3\n', '') }]);
  assert.deepEqual(none.diagnostics, []);
  assert.deepEqual(none.story?.rules, defaults);
  const empty = parseStory([{ name: 'test.docket', text: world('').replace('RULES\n  PENCIL_SLOTS: 3\n', 'RULES\n') }]);
  assert.deepEqual(empty.diagnostics, []);
  assert.deepEqual(empty.story?.rules, defaults);
  const some = parseStory([{ name: 'test.docket', text: world('').replace('  PENCIL_SLOTS: 3\n', '  ATTEMPTS_PER_POINT: 0\n  LEAVES_PER_STAGE: 20\n') }]);
  assert.deepEqual(some.diagnostics, []);
  assert.deepEqual(some.story?.rules, { ...defaults, attemptsPerPoint: 0, leavesPerStage: 20 });
  const every = parseStory([{ name: 'test.docket', text: world('').replace('  PENCIL_SLOTS: 3\n', '  MAX_RATING: 5\n  ATTEMPTS_PER_POINT: 3\n  POINTS_PER_CHAPTER: 0\n  PENCIL_SLOTS: 1\n  LEAVES_PER_STAGE: 1\n') }]);
  assert.deepEqual(every.diagnostics, []);
  assert.deepEqual(every.story?.rules, { maxRating: 5, attemptsPerPoint: 3, pointsPerChapter: 0, pencilSlots: 1, leavesPerStage: 1 });
});

test('declarations: mistakes in RULES', () => {
  const rules = (...lines: string[]): string => world('').replace('  PENCIL_SLOTS: 3\n', lines.map((line) => `  ${line}\n`).join(''));
  const problems = (...lines: string[]): [number, string][] => parseStory([{ name: 'test.docket', text: rules(...lines) }]).diagnostics.map((d) => [d.line, d.message]);
  const one = (line: string, message: RegExp): void => {
    const found = problems(line);
    assert.equal(found.length, 1, JSON.stringify(found));
    assert.equal(found[0]?.[0], 4);
    assert.match(found[0]?.[1] ?? '', message);
  };
  one('MAX_RATINGS: 6', /There is no rule called MAX_RATINGS\. Did you mean "MAX_RATING"\? The rules are MAX_RATING, ATTEMPTS_PER_POINT, POINTS_PER_CHAPTER, PENCIL_SLOTS and LEAVES_PER_STAGE\.$/);
  one('max_rating: 6', /Write it in capitals: MAX_RATING/);
  one('MAX_RATING: six', /MAX_RATING needs a whole number, and nothing else on the line/);
  one('MAX_RATING: 6 the ceiling', /needs a whole number, and nothing else on the line/);
  one('MAX_RATING 6', /A rule is a key, a colon and a number/);
  one('MAX_RATING: 0', /MAX_RATING must be at least 1/);
  one('PENCIL_SLOTS: 0', /PENCIL_SLOTS must be at least 1/);
  one('LEAVES_PER_STAGE: 0', /LEAVES_PER_STAGE must be at least 1/);
  one('LEAVES_PER_STAGE: -12', /LEAVES_PER_STAGE needs a whole number/);
  one('constructor: 1', /There is no rule called constructor/);
  assert.match(problems('PENCIL_SLOTS: 1', 'PENCIL_SLOTS: 2')[0]?.[1] ?? '', /PENCIL_SLOTS is given twice/);
  onlyError('RULES\n  PENCIL_SLOTS: 2', 4, /RULES may appear only once, and it is already at test\.docket:1/);
});

test('declarations: a rule of the first draft is reported as removed, not as a misspelling', () => {
  const removed = ['XP_PER_POINT', 'XP_PER_CHECK', 'XP_PER_CHAPTER', 'XP_PER_IDEA', 'IDEA_SLOTS', 'MAX_IDEA_SLOTS', 'DROP_COST', 'SECONDS_PER_LINE', 'CUSTOM_POINTS', 'CUSTOM_MIN', 'CUSTOM_MAX'];
  for (const key of removed) {
    const { story, diagnostics } = parseStory([{ name: 'test.docket', text: world('').replace('  PENCIL_SLOTS: 3\n', `  ${key}: 3\n`) }]);
    assert.equal(story, null, key);
    assert.deepEqual(diagnostics.map((d) => [d.severity, d.line]), [['error', 4]], key);
    assert.match(diagnostics[0]?.message ?? '', new RegExp(`^The rule ${key} has been removed\\. .* The rules are now MAX_RATING, ATTEMPTS_PER_POINT, POINTS_PER_CHAPTER, PENCIL_SLOTS and LEAVES_PER_STAGE\\.$`), key);
    assert.doesNotMatch(diagnostics[0]?.message ?? '', /Did you mean/, key);
  }
  // The one whose work another key now does says which.
  const slots = parseStory([{ name: 'test.docket', text: world('').replace('  PENCIL_SLOTS: 3\n', '  IDEA_SLOTS: 2\n') }]);
  assert.match(slots.diagnostics[0]?.message ?? '', /is now PENCIL_SLOTS/);
});

test('declarations: the first line of each kind', () => {
  onlyError('NOED a.x\n  EXIT', 1, /A line at the left margin starts a declaration, and "NOED" does not begin one\. Did you mean "NODE"\?/);
  onlyError('node a.x\n  EXIT', 1, /NODE is written in capitals/);
  onlyError('NARRATOR: Out in the open.', 1, /This line is at the left margin, so it belongs to nothing/);
  onlyError('> set loose', 1, /at the left margin, so it belongs to nothing/);
  onlyError('GROUP', 1, /GROUP needs an id and then a name in quotation marks: GROUP bureau "The Bureau"/);
  onlyError('GROUP bureau', 1, /GROUP needs an id and then a name/);
  onlyError('GROUP bureau The Bureau', 1, /GROUP needs an id and then a name/);
  onlyError('GROUP bureau ""', 1, /empty name/);
  onlyError('GROUP bureau "The Bureau', 1, /A quotation mark is opened on this line and never closed/);
  onlyError('GROUP bureau "The Bureau" extra', 1, /extra is not expected on this line\. A group is declared like this/);
  onlyError('NODE', 1, /NODE needs an id: NODE arrest\.wake/);
  onlyError('NODE a.x "A name"\n  EXIT', 1, /Nothing follows the id of a NODE/);
  onlyError('VOICE pride "Pride"', 1, /A voice says which group it is in: VOICE procedure "Procedure" IN bureau/);
  onlyError('VOICE pride "Pride" IN head OPEN', 1, /OPEN is not expected on this line\. A voice is declared like this: VOICE procedure "Procedure" IN bureau, and after the group may come LOCKED, then UNROLLED/);
  onlyError('VOICE pride "Pride" IN head LOCKED UNROLLED OPEN', 1, /OPEN is not expected on this line/);
  onlyError('VOICE pride "Pride" IN head LOCKED LOCKED', 1, /LOCKED is not expected on this line/);
  onlyError('VOICE pride "Pride" IN head UNROLLED LOCKED', 1, /When a voice is both, LOCKED comes before UNROLLED/);
  onlyError('VOICE pride "Pride" IN head unrolled', 1, /unrolled is not expected on this line/);
  onlyError('METER breath "Breath"', 1, /A meter says what its maximum starts from: METER breath "Breath" BASE 2 VOICE lungs/);
  onlyError('METER breath "Breath" BASE two', 1, /A meter says what its maximum starts from/);
  onlyError('METER breath "Breath" BASE 2 OF reason', 1, /OF is not expected on this line/);
  onlyError('COUNTER haste "Haste" PUBLIC', 1, /PUBLIC is not expected here\. After a counter's name comes CONDUCT.*HABIT.*PURSE.*or nothing/);
  onlyError('COUNTER haste CONDUCT', 1, /A CONDUCT counter is shown to the player, so it needs a name/);
  // Only a bookkeeping counter may go without a name.
  onlyError('COUNTER haste HABIT', 1, /A HABIT counter is shown to the player, so it needs a name/);
  onlyError('COUNTER haste PURSE', 1, /A PURSE counter is shown to the player, so it needs a name/);
  onlyError('COUNTER haste "Haste" HABIT CONDUCT', 1, /CONDUCT is not expected on this line/);
  onlyError('START a.begin', 1, /The start of the game is written START -> and the id of a node/);
  onlyError('START -> a.begin', 25, /START may appear only once, and it is already at test\.docket:1/);
});

test('declarations: a voice may be LOCKED, UNROLLED, both or neither, and may be CAPPED by a meter', () => {
  const story = compiled(
    [
      'VOICE plain "Plain" IN head',
      'VOICE shut "Shut" IN head LOCKED',
      'VOICE mute "Mute" IN head UNROLLED',
      'VOICE both "Both" IN head LOCKED UNROLLED',
      '  ABOUT: Never says no.',
      '  GROWS: doors_untried / 2',
      'VOICE proud "Proud" IN head',
      '  CAPPED: nerve',
      '  GROWS: rank / 3',
    ].join('\n'),
  );
  assert.deepEqual(
    Object.values(story.voices).map((voice) => [voice.id, voice.locked, voice.unrolled]),
    [['plain', false, false], ['shut', true, false], ['mute', false, true], ['both', true, true], ['proud', false, false], ['reason', false, false]],
  );
  assert.deepEqual(story.voices['both'], { id: 'both', name: 'Both', group: 'head', about: 'Never says no.', locked: true, unrolled: true, grows: { kind: 'special', id: 'doors_untried', per: 2 } });
  assert.deepEqual(story.voices['proud'], { id: 'proud', name: 'Proud', group: 'head', about: '', locked: false, unrolled: false, cap: 'nerve', grows: { kind: 'counter', id: 'rank', per: 3 } });
  // A voice with no cap has no `cap` key at all.
  assert.equal('cap' in (story.voices['plain'] ?? {}), false);
  onlyError('VOICE proud "Proud" IN head\n  CAPPED: nerve and more', 2, /CAPPED names one meter, the one this voice can never be rated above: CAPPED: standing/);
  onlyError('VOICE proud "Proud" IN head\n  CAPPED: nerve\n  CAPPED: nerve', 3, /CAPPED is given twice/);
  onlyError('VOICE proud "Proud" IN head\n  CAPPED:', 2, /CAPPED: has nothing after the colon/);
});

test('declarations: a voice can grow with a counter or with any of the engine\'s numbers', () => {
  for (const special of ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked']) {
    const story = compiled(`VOICE accused "The Accused" IN head LOCKED\n  GROWS: ${special} / 1`);
    assert.deepEqual(story.voices['accused']?.grows, { kind: 'special', id: special, per: 1 });
  }
  for (const gone of ['xp', 'week']) {
    onlyError(`VOICE accused "The Accused" IN head LOCKED\n  GROWS: ${gone} / 1`, 2, /A voice can grow with a counter or with one of the game's own numbers \(leaves, stage, doors_tried, doors_untried, month and inked\), and "\w+" is neither/);
  }
});

test('declarations: a COUNTER is CONDUCT, HABIT, PURSE or bookkeeping, and may feed another', () => {
  const story = compiled(
    [
      'COUNTER use "Use" CONDUCT',
      '  ABOUT: People treated as a means.',
      'COUNTER helper "Helper" HABIT',
      '  ABOUT: Times he found somebody to do it for him.',
      '  FEEDS: use',
      'COUNTER debts',
      '  FEEDS: helper',
      'COUNTER money "Kronen" PURSE',
    ].join('\n'),
  );
  assert.deepEqual(story.counters['use'], { id: 'use', name: 'Use', about: 'People treated as a means.', kind: 'conduct' });
  assert.deepEqual(story.counters['helper'], { id: 'helper', name: 'Helper', about: 'Times he found somebody to do it for him.', kind: 'habit', feeds: 'use' });
  // Feeding may go on down a line (debts to helper to use), so long as it comes to an end.
  assert.deepEqual(story.counters['debts'], { id: 'debts', name: 'Debts', about: '', kind: 'hidden', feeds: 'helper' });
  assert.deepEqual(story.counters['money'], { id: 'money', name: 'Kronen', about: '', kind: 'purse' });
  // The counter fed may be declared after the one that feeds it, or in another file.
  const later = parseStory([
    { name: 'one.docket', text: world('COUNTER haste "Haste" HABIT\n  FEEDS: protest') },
    { name: 'two.docket', text: 'COUNTER protest "Protest" CONDUCT\n' },
  ]);
  assert.deepEqual(later.diagnostics, []);
  assert.equal(later.story?.counters['haste']?.feeds, 'protest');
});

test('declarations: a counter may not feed itself, and feeding may not go round in a circle', () => {
  onlyError('COUNTER haste "Haste" HABIT\n  FEEDS: haste', 2, /The counter "haste" cannot feed itself\. FEEDS names another counter/);
  onlyError('COUNTER haste "Haste" HABIT\n  FEEDS: use and protest', 2, /FEEDS names one other counter, which gains whatever this one gains: FEEDS: use/);
  onlyError('COUNTER haste "Haste" HABIT\n  FEEDS: defiance\n  FEEDS: rank', 3, /FEEDS is given twice/);
  // A circle is one mistake: reported once, at the FEEDS line of its first counter.
  onlyError('COUNTER one_way\n  FEEDS: other_way\nCOUNTER other_way\n  FEEDS: one_way', 2, /Feeding goes round in a circle: one_way feeds other_way, which feeds one_way\. One "> add" would never come to an end/);
  onlyError(
    'COUNTER first\n  FEEDS: second\nCOUNTER second\n  FEEDS: third\nCOUNTER third\n  FEEDS: first',
    2,
    /Feeding goes round in a circle: first feeds second, which feeds third, which feeds first\./,
  );
  // A counter that only leads into a circle is not itself reported: the circle is, where it begins.
  onlyError('COUNTER outside\n  FEEDS: second\nCOUNTER second\n  FEEDS: third\nCOUNTER third\n  FEEDS: second', 4, /Feeding goes round in a circle: second feeds third, which feeds second\./);
});

test('declarations: a COINCIDENCE is one TEXT line, with an optional IF on its first line', () => {
  const story = compiled(
    [
      inNode('> set in_court', 'EXIT'),
      'COINCIDENCE IF in_court and stage >= 2',
      '  TEXT: A washerwoman crossed the room with a tub -- and did not look at "anybody"...',
      'COINCIDENCE',
      '  TEXT: Somewhere below, a gramophone began the same record again.',
    ].join('\n'),
  );
  assert.deepEqual(story.coincidences, [
    {
      key: 'coincidence#1',
      // Its text is typeset like every other the player reads.
      text: 'A washerwoman crossed the room with a tub \u2014 and did not look at \u201Canybody\u201D\u2026',
      cond: { k: 'and', a: { k: 'flag', id: 'in_court' }, b: { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'stage' }, b: { k: 'num', v: 2 } } },
    },
    { key: 'coincidence#2', text: 'Somewhere below, a gramophone began the same record again.' },
  ]);
  // A script with none has an empty list, not a missing one.
  assert.deepEqual(compiled('').coincidences, []);
});

test('declarations: coincidences are numbered in order of declaration across all the files', () => {
  const { story, diagnostics } = parseStory([
    { name: 'one.docket', text: 'COINCIDENCE\n  TEXT: First.\n' },
    { name: 'two.docket', text: world('COINCIDENCE\n  TEXT: Second.\nNODE a.between\n  EXIT\nCOINCIDENCE IF seen(a.between)\n  TEXT: Third.') },
    { name: 'three.docket', text: 'COINCIDENCE\n  TEXT: Fourth.\n' },
  ]);
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(story?.coincidences.map((coincidence) => [coincidence.key, coincidence.text]), [['coincidence#1', 'First.'], ['coincidence#2', 'Second.'], ['coincidence#3', 'Third.'], ['coincidence#4', 'Fourth.']]);
  assert.deepEqual(originsOf(story as Story)?.at['coincidence#3'], { file: 'two.docket', line: 5 });
});

test('declarations: mistakes in a COINCIDENCE', () => {
  onlyError('COINCIDENCE', 1, /This COINCIDENCE has no TEXT line\. Its one sentence goes beneath it, indented two spaces: TEXT:/);
  onlyError('COINCIDENCE\n  TEXT: One.\n  TEXT: Two.', 3, /TEXT is given twice for this COINCIDENCE/);
  onlyError('COINCIDENCE\n  TEXT:', 2, /TEXT: has nothing after the colon/);
  onlyError('COINCIDENCE\n  ABOUT: A door opened.', 2, /This line does not belong to a COINCIDENCE\. Beneath a COINCIDENCE there can be TEXT:\./);
  onlyError('COINCIDENCE\n  text: A door opened.', 2, /TEXT is written in capitals/);
  onlyError('COINCIDENCE door "A door"\n  TEXT: A door opened.', 1, /door is not expected on this line\. A coincidence is the word COINCIDENCE alone, or COINCIDENCE IF and a condition/);
  onlyError('COINCIDENCE IF\n  TEXT: A door opened.', 1, /IF needs a condition after it/);
  onlyError('COINCIDENCE IF defiance >\n  TEXT: A door opened.', 1, /In the condition "defiance >": The condition stops short/);
  onlyError('COINCIDENCE IF defiance > 1 ONCE\n  TEXT: A door opened.', 1, /IF and its condition always come last on a line: move ONCE in front of the IF/);
  onlyError('  COINCIDENCE\n  TEXT: A door opened.', 1, /This line is indented, but there is nothing above it/);
  onlyError('coincidence\n  TEXT: A door opened.', 1, /COINCIDENCE is written in capitals/);
  // Indented, the word is a declaration that has slipped, as any other would be.
  onlyError(['COINCIDENCE', '  TEXT: One.', '  COINCIDENCE IF defiance > 1', '  TEXT: Two.', inNode('EXIT')].join('\n'), 3, /COINCIDENCE starts a declaration, and a declaration starts at the left margin/);
});

test('declarations: the detail lines beneath each kind', () => {
  onlyError('GROUP bureau "The Bureau"\n  ABOUT:', 2, /ABOUT: has nothing after the colon/);
  onlyError('GROUP bureau "The Bureau"\n  ABUOT: Desks.', 2, /This line does not belong to a GROUP\. Did you mean "ABOUT"\? Beneath a GROUP there can be ABOUT:\./);
  onlyError('GROUP bureau "The Bureau"\n  about: Desks.', 2, /ABOUT is written in capitals/);
  onlyError('GROUP bureau "The Bureau"\n  ABOUT Desks.', 2, /Put a colon after ABOUT/);
  onlyError('GROUP bureau "The Bureau"\n  ABOUT: Desks.\n  ABOUT: More desks.', 3, /ABOUT is given twice/);
  onlyError('GROUP bureau "The Bureau"\n  ABOUT: Desks.\n    And more desks.', 3, /indented beneath a line that cannot have anything under it/);
  onlyError('TASK wait "Wait"\n  ROLE: Waiting', 2, /does not belong to a TASK/);
  onlyError('COUNTER visits\nVOICE accused "The Accused" IN head LOCKED\n  GROWS: visits per 2', 3, /GROWS is written as a number, a slash and how many of it make one rating \(at least 1\): GROWS: leaves \/ 12/);
  onlyError('COUNTER visits\nVOICE accused "The Accused" IN head LOCKED\n  GROWS: visits / 0', 3, /GROWS is written as/);
  onlyError('METER breath "Breath" BASE 1\n  ZERO a.desk', 2, /ZERO is written with an arrow and the node/);
  onlyError('METER breath "Breath" BASE 1\n  ZERO -> a.desk\n  ZERO -> a.begin', 3, /ZERO is given twice/);
  onlyError('ITEM pill "A pill"\n  USE: > heal nerve 1', 2, /In a USE list the effects are written without the >/);
  onlyError('ITEM pill "A pill"\n  USE: heal nerve 1,', 2, /empty entry in this USE list/);
  onlyError('ITEM pill "A pill"\n  USE: heal nerve', 2, /"heal" is missing something\. Write it like this: "heal meter 1"/);
  onlyError('ITEM badge "A badge"\n  BONUS: reason', 2, /"reason" cannot be read\. BONUS is a list separated by commas, each entry "voice \+1", "meter -1" or "set flag_name"/);
  onlyError('ITEM badge "A badge"\n  BONUS: reason one', 2, /"one" should be a whole number with a sign/);
  onlyError('ITEM badge "A badge"\n  BONUS: reason +1,, nerve +1', 2, /empty entry in this list/);
  onlyError('IDEA plan "A Plan"\n  RESULT: r', 1, /The idea "plan" has no PROMPT\./);
  onlyError('IDEA plan "A Plan"', 1, /The idea "plan" has no PROMPT and RESULT\..*ENDLESS: yes/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p', 1, /The idea "plan" has no RESULT\. An idea needs a PROMPT .* and a RESULT \(what it turns out to mean, shown when it is fair-copied\)/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  ENDLESS: no', 1, /The idea "plan" has no RESULT/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  ENDLESS: maybe', 3, /ENDLESS is yes or no/);
  // Ideas no longer mature with time: a MINUTES line is one error, which says what fair-copies them now.
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  MINUTES: 5\n  RESULT: r', 3, /MINUTES no longer exists: ideas do not mature with time\. They are now fair-copied by "> faircopy" \(an evening at the desk\), every paragraph that is in pencil at once\. Remove this line\./);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  ENDLESS: yes\n  MINUTES: soon', 4, /MINUTES no longer exists/);
  // An endless idea is never fair-copied, so what belongs to the fair copy can never be shown: a warning, once for the idea.
  only('IDEA plan "A Plan"\n  PROMPT: p\n  ENDLESS: yes\n  AFTER: reason +1', 'warning', 4, /The idea "plan" is ENDLESS: it stays in pencil and is never fair-copied, so its AFTER can never be shown or applied\. Remove this line, or remove ENDLESS: yes\./);
  only('IDEA plan "A Plan"\n  PROMPT: p\n  WHILE: reason -1\n  ENTRY: e\n  RESULT: r\n  ENDLESS: yes', 'warning', 5, /so its RESULT and ENTRY can never be shown or applied\. Remove these lines/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  RESULT: r\n  ENTRY:', 4, /ENTRY: has nothing after the colon/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  RESULT: r\n  ENTRY: One.\n  ENTRY: Two.', 5, /ENTRY is given twice/);
  onlyError('IDEA plan "A Plan"\n  PROMPT: p\n  RESULT: r\n  ENTREE: One.', 4, /This line does not belong to an IDEA\. Did you mean "ENTRY"\? Beneath an IDEA there can be PROMPT:, WHILE:, RESULT:, AFTER:, ENTRY: and ENDLESS:\./);
  onlyError('CHARACTER usher "The Usher"\n  LOOK: build = stout', 2, /"build" cannot be read\. A LOOK is pairs of key=value separated by spaces/);
  onlyError('CHARACTER usher "The Usher"\n  LOOK: build=stout build=slight', 2, /gives "build" twice/);
});

test('declarations: items, ideas and counters in all their forms', () => {
  const story = compiled(
    [
      'COUNTER money "Kronen" PURSE',
      'COUNTER times_asked',
      'ITEM pill "A pill"',
      '  ABOUT: Small and white.',
      '  BONUS: reason +1, nerve -1, set dosed',
      '  USE: heal nerve 1, add money -2, set swallowed',
      'IDEA plan "A Plan"',
      '  PROMPT: Make one.',
      '  ENDLESS: no',
      '  RESULT: It was not a plan.',
      '  ENTRY: The accused submitted a "plan" -- of sorts...',
      'IDEA scheme "A Scheme"',
      '  PROMPT: Make another.',
      '  RESULT: Nor was that.',
      'IDEA life "My Whole Life"',
      '  PROMPT: Write it all down.',
      '  ENDLESS: yes',
    ].join('\n'),
  );
  assert.deepEqual(story.counters['money'], { id: 'money', name: 'Kronen', about: '', kind: 'purse' });
  assert.deepEqual(story.counters['times_asked'], { id: 'times_asked', name: 'Times asked', about: '', kind: 'hidden' });
  assert.deepEqual(story.items['pill'], {
    id: 'pill',
    name: 'A pill',
    about: 'Small and white.',
    bonus: [
      { m: 'voice', id: 'reason', n: 1 },
      { m: 'meter', id: 'nerve', n: -1 },
      { m: 'flag', id: 'dosed' },
    ],
    use: [
      { fx: 'heal', meter: 'nerve', n: 1 },
      { fx: 'add', counter: 'money', n: -2 },
      { fx: 'set', flag: 'swallowed' },
    ],
  });
  // ENTRY is what the file notes when the paragraph is fair-copied, typeset like every other text; without one there is no `entry` key.
  assert.deepEqual(story.ideas['plan'], {
    id: 'plan',
    name: 'A Plan',
    prompt: 'Make one.',
    endless: false,
    during: [],
    result: 'It was not a plan.',
    after: [],
    entry: 'The accused submitted a \u201Cplan\u201D \u2014 of sorts\u2026',
  });
  assert.deepEqual(story.ideas['scheme'], { id: 'scheme', name: 'A Scheme', prompt: 'Make another.', endless: false, during: [], result: 'Nor was that.', after: [] });
  assert.deepEqual(story.ideas['life'], { id: 'life', name: 'My Whole Life', prompt: 'Write it all down.', endless: true, during: [], result: '', after: [] });
});

test('declarations: the lines of a location', () => {
  const location = (...lines: string[]): string => ['LOCATION a.hall "Hall"', ...lines.map((line) => `  ${line}`)].join('\n');
  onlyError(location('SPOT desk "Desk" -> a.desk'), 1, /The location "a\.hall" has no ART line/);
  onlyError(location('ART room IF defiance > 1', 'SPOT desk "Desk" -> a.desk'), 1, /Every ART line of the location "a\.hall" has an IF.*End the list with a plain ART line/);
  only(location('ART room', 'ART room IF defiance > 1', 'SPOT desk "Desk" -> a.desk'), 'warning', 3, /This ART line can never be used: the one at line 2 has no IF/);
  onlyError(location('ART', 'ART room', 'SPOT desk "Desk" -> a.desk'), 2, /A picture is named by one id/);
  onlyError(location('ART room', 'ENTER a.desk', 'SPOT desk "Desk" -> a.desk'), 3, /ENTER is written with an arrow and a node/);
  onlyError(location('ART room', 'SPOT desk -> a.desk'), 3, /A spot is written in this order: SPOT anchor "Label" AS character -> node ONCE IF condition/);
  onlyError(location('ART room', 'SPOT desk "Desk" a.desk'), 3, /A spot is written in this order/);
  onlyError(location('ART room', 'SPOT desk "Desk" ONCE -> a.desk'), 3, /A spot is written in this order/);
  onlyError(location('ART room', 'SPOT desk "Desk" -> a.desk AS clerk'), 3, /A spot is written in this order/);
  onlyError(location('ART room', 'SPOT The-Desk "Desk" -> a.desk'), 3, /"The-Desk" is not an anchor name/);
  onlyError(location('ART room', 'SPOT desk "" -> a.desk'), 3, /empty label/);
  onlyError(location('ART room', 'SPOT desk "Desk" -> a.desk', 'WAY door "Out" a.room'), 4, /A way out is written WAY anchor "Label" -> location/);
  onlyError(location('ART room', 'SPOT desk "Desk" -> a.desk', 'WAY door "Out" -> a.room ONCE'), 4, /A way out is written.*\(A way out cannot be ONCE\.\)/);
  onlyError(location('ART room', 'SPOT desk "Desk" -> a.desk', 'DOOR door "Out" -> a.room'), 4, /This line does not belong to a LOCATION.*Beneath a LOCATION there can be ABOUT:, ART, ENTER, SPOT and WAY/);
  const story = compiled(location('ART room_dark IF defiance > 1 and !has(apple)', 'ART room', 'ABOUT: A hall.', 'ENTER -> a.desk', 'ENTER -> a.begin IF defiance > 5', 'SPOT desk "The \\"desk\\"" AS clerk -> a.desk ONCE IF !seen(a.desk)', 'WAY door "Out" -> a.room IF defiance >= 1', 'WAY window "The window" -> a.hall'));
  const hall = story.locations['a.hall'];
  assert.ok(hall);
  assert.deepEqual(hall.art.map((a) => [a.id, a.cond !== undefined]), [['room_dark', true], ['room', false]]);
  assert.deepEqual(hall.enter.map((e) => [e.key, e.node, e.cond !== undefined]), [['a.hall#e1', 'a.desk', false], ['a.hall#e2', 'a.begin', true]]);
  assert.deepEqual(hall.spots, [{ key: 'a.hall#s1', anchor: 'desk', label: 'The \u201Cdesk\u201D', character: 'clerk', node: 'a.desk', cond: { k: 'not', e: { k: 'call', fn: 'seen', arg: 'a.desk' } }, once: true }]);
  assert.deepEqual(hall.ways.map((w) => [w.key, w.anchor, w.to, w.cond !== undefined]), [['a.hall#w1', 'door', 'a.room', true], ['a.hall#w2', 'window', 'a.hall', false]]);
});

test('options: the words after a label, and their order', () => {
  // The option's body carries on, so the node is sound whether or not the option under test is always available.
  const opt = (line: string, ...body: string[]): string => inNode('CHOICE', `  ${line}`, ...(body.length > 0 ? body : ['    NARRATOR: Picked.']), 'EXIT');
  onlyError(opt('* "A" DOOR ONCE'), 3, /ONCE is out of place or repeated\. After the label of an option these may follow, in this order: ONCE, DOOR, TAG habit, IF condition/);
  onlyError(opt('* "A" ONCE ONCE'), 3, /ONCE is out of place or repeated/);
  onlyError(opt('* "A" TAG rank DOOR'), 3, /DOOR is out of place or repeated/);
  onlyError(opt('* "A" FINAL'), 3, /FINAL belongs to a CHECK option/);
  onlyError(opt('* "A" TAG'), 3, /TAG needs the id of a HABIT counter after it: TAG rank/);
  onlyError(opt('* "A" TAG IF defiance > 1'), 3, /TAG needs the id of a HABIT counter after it/);
  onlyError(opt('* "A" SOMETIMES'), 3, /SOMETIMES does not belong here\. After the label of an option these may follow/);
  onlyError(opt('* "He said "no" to me"'), 3, /Leave a space after the label\. \(If the label itself contains a quotation mark, write it as \\"\.\)/);
  onlyError(opt('* unlabelled'), 3, /An option needs a label: "in quotation marks" when K\. says it, \[in square brackets\] when he does it\. "unlabelled" is neither/);
  onlyError(opt('*'), 3, /An option needs a label/);
  onlyError(opt('* ""'), 3, /empty label/);
  onlyError(opt('* "Unclosed'), 3, /A quotation mark is opened on this line and never closed/);
  onlyError(opt('* [Unclosed'), 3, /This label opens with \[ and is never closed with \]/);
  onlyError(opt('* "A" IF defiance > 1 ONCE'), 3, /IF and its condition always come last on a line: move ONCE in front of the IF/);
  onlyError(opt('* CHECK reason 9 "A" ONCE', '    PASS', '    FAIL'), 3, /ONCE cannot be used on a CHECK.*use FINAL/);
  onlyError(opt('* CHECK reason 9 "A" DOOR FINAL', '    PASS', '    FAIL'), 3, /FINAL is out of place or repeated\. After the label of a CHECK these may follow, in this order: FINAL, DOOR, TAG habit, IF condition/);
  onlyError(opt('* CHECK reason "A"', '    PASS', '    FAIL'), 3, /A check is written \* CHECK voice difficulty "label"/);
  onlyError(opt('* CHECK "A"', '    PASS', '    FAIL'), 3, /A check is written/);
  onlyError(inNode('* "A"', '  EXIT', 'EXIT'), 2, /An option \(a line starting with \*\) must be inside a CHOICE block/);
  onlyError(inNode('CHOICE', '  NARRATOR: Loose.', '  * "A"', '    EXIT', 'EXIT'), 3, /Directly inside a CHOICE every line is an option, and an option starts with \*/);
  onlyError(inNode('CHOICE now', '  * "A"', '    EXIT'), 2, /CHOICE stands alone on its line, and "now" follows it/);
  onlyError(inNode('CHECK reason 9 "Try"', 'EXIT'), 2, /A CHECK is an option of a CHOICE.*use ROLL/);
});

test('options: a TAG must name a HABIT counter', () => {
  const opt = (line: string, ...body: string[]): string => inNode('CHOICE', `  ${line}`, ...(body.length > 0 ? body : ['    NARRATOR: Picked.']), 'EXIT');
  const tagOf = (story: Story): string | undefined => choiceAt(node(story, 'a.begin').ops, 0).options[0]?.tag;
  assert.equal(tagOf(compiled(opt('* "I am the senior clerk of a bank." TAG rank'))), 'rank');
  assert.equal(tagOf(compiled(opt('* CHECK reason 3 [Stand on it.] FINAL DOOR TAG rank IF defiance < 3', '    PASS', '    FAIL'))), 'rank');
  assert.equal(tagOf(compiled(opt('* "Plainly."'))), undefined);
  // A habit declared after the node that uses it, as the format allows.
  assert.equal(tagOf(compiled([opt('* "At once." ONCE DOOR TAG haste'), 'COUNTER haste "Haste" HABIT', '  FEEDS: defiance'].join('\n'))), 'haste');
  // Every other kind of counter is refused, and the message names the habits there are.
  onlyError(opt('* "No." TAG defiance'), 3, /TAG marks an option as one of K\.'s habits, and the counter "defiance" is not a HABIT\. The habits are rank\. \(To count something else when the option is picked, write "> add defiance 1" beneath it\.\)/);
  onlyError([opt('* "Pay." TAG money'), 'COUNTER money "Kronen" PURSE'].join('\n'), 3, /the counter "money" is not a HABIT/);
  onlyError([opt('* "Again." TAG visits'), 'COUNTER visits'].join('\n'), 3, /the counter "visits" is not a HABIT/);
  onlyError(opt('* CHECK reason 3 "No." TAG defiance', '    PASS', '    FAIL'), 3, /the counter "defiance" is not a HABIT/);
  // With no habit declared at all, the message shows how one is.
  const { diagnostics } = parseStory([{ name: 'test.docket', text: world(opt('* "No." TAG defiance')).replace('COUNTER rank "Rank" HABIT\n', '') }]);
  assert.deepEqual(diagnostics.map((d) => d.line), [3]);
  assert.match(diagnostics[0]?.message ?? '', /No counter is declared as one yet: COUNTER rank "Rank" HABIT\./);
});

test('statements: IF, ELIF, ELSE and ROLL written wrongly', () => {
  onlyError(inNode('ELIF defiance > 1', '  NARRATOR: x', 'EXIT'), 2, /ELIF must come straight after an IF block at the same depth/);
  onlyError(inNode('ELSE', '  NARRATOR: x', 'EXIT'), 2, /ELSE must come straight after an IF block/);
  onlyError(inNode('IF defiance > 1', '  NARRATOR: x', 'ELSE', '  NARRATOR: y', 'ELIF defiance > 0', '  NARRATOR: z', 'EXIT'), 6, /ELIF cannot follow ELSE/);
  onlyError(inNode('IF defiance > 1', '  NARRATOR: x', 'ELSE defiance > 0', '  NARRATOR: y', 'EXIT'), 4, /ELSE stands alone on its line\. For a second condition use ELIF/);
  onlyError(inNode('IF defiance > 1', '  NARRATOR: x', 'ELIF', '  NARRATOR: y', 'EXIT'), 4, /ELIF needs a condition after it/);
  onlyError(inNode('IF defiance > 1', 'EXIT'), 2, /IF has nothing indented beneath it/);
  onlyError(inNode('IF defiance > 1', '  NARRATOR: x', 'ELSE', 'EXIT'), 4, /ELSE has nothing indented beneath it/);
  onlyError(inNode('ROLL reason "Try"', '  PASS', '  FAIL', 'EXIT'), 2, /A roll is written ROLL voice difficulty "what is being attempted"/);
  onlyError(inNode('ROLL reason 9 [Try]', '  PASS', '  FAIL', 'EXIT'), 2, /A roll is written/);
  onlyError(inNode('ROLL reason 9 "Try" IF defiance > 1', '  PASS', '  FAIL', 'EXIT'), 2, /A ROLL takes no IF of its own/);
  onlyError(inNode('ROLL reason 9 "Try" FINAL', '  PASS', '  FAIL', 'EXIT'), 2, /Nothing follows the title of a ROLL, and FINAL does/);
  onlyError(inNode('EXIT now'), 2, /EXIT stands alone on its line, and "now" follows it/);
});

// ================================================================ layout

test('layout: tabs, odd indentation, and lines indented too far', () => {
  onlyError('NODE a.begin\n\tEXIT', 2, /This line contains a tab character\. Indent with spaces, two for each level/);
  onlyError('NODE a.begin\n  NARRATOR: A\ttab.\n  EXIT', 2, /contains a tab character/);
  onlyError('NODE a.begin\n   EXIT', 2, /Indentation is exactly two spaces for each level; this line begins with 3 spaces/);
  onlyError('NODE a.begin\n EXIT', 2, /this line begins with 1 space\./);
  onlyError('NODE a.begin\n      EXIT', 2, /This line is indented too far: 3 levels deeper than the line above it/);
  onlyError('NODE a.begin\n  NARRATOR: One.\n      NARRATOR: Two.\n  EXIT', 3, /indented too far: 2 levels deeper/);
  const first = parseStory([{ name: 'test.docket', text: `  NARRATOR: Nothing above me.\n${world('')}` }]);
  assert.deepEqual(first.diagnostics.map((d) => [d.line, /nothing above it for it to belong to/.test(d.message)]), [[1, true]]);
});

test('layout: text broken over two lines is reported once, as an indentation problem', () => {
  onlyError(inNode('NARRATOR: The cook, who brought your breakfast', '  at eight every morning, did not come.', 'EXIT'), 3, /indented beneath a line that cannot have anything under it.*written on one line, however long/);
  onlyError(inNode('> set told', '  EXIT'), 3, /indented beneath a line that cannot have anything under it/);
});

// ================================================================ the whole story

test('whole story: START is required, and so is some script', () => {
  const noStart = parseStory([{ name: 'test.docket', text: world('').replace('START -> a.start\n', '') }]);
  assert.equal(noStart.story, null);
  assert.deepEqual(noStart.diagnostics.map((d) => [d.file, d.line, d.severity]), [['test.docket', 1, 'error']]);
  assert.match(noStart.diagnostics[0]?.message ?? '', /The script has no START line.*START -> arrest\.wake/);
  const nothing = parseStory([]);
  assert.equal(nothing.story, null);
  assert.match(nothing.diagnostics[0]?.message ?? '', /no \.docket files were given/);
  const blank = parseStory([{ name: 'empty.docket', text: '\n// nothing yet\n' }]);
  assert.equal(blank.story, null);
  assert.equal(blank.diagnostics.length, 1);
});

test('whole story: files are one script, read in the order given, and may refer to each other freely', () => {
  const text = world(inNode('CLERK: Yes?', 'EXIT'));
  const cut = text.indexOf('LOCATION');
  const split = parseStory([
    { name: 'b.docket', text: text.slice(cut) },
    { name: 'a.docket', text: text.slice(0, cut) },
  ]);
  assert.deepEqual(split.diagnostics, []);
  assert.ok(split.story);
  assert.deepEqual(Object.keys(split.story.nodes), ['a.start', 'a.desk', 'a.begin']);
  assert.equal(split.story.nodes['a.begin']?.source.file, 'a.docket');
  assert.equal(split.story.locations['a.room']?.source.file, 'b.docket');
  // The same script in one file plays the same, but tables keep the order of declaration, so it is a different story.
  const whole = parseStory([{ name: 'whole.docket', text }]);
  assert.deepEqual(whole.story?.nodes['a.begin']?.ops, split.story.nodes['a.begin']?.ops);
});

test('whole story: every problem is reported in one run, in file and line order', () => {
  const { story, diagnostics } = parseStory([
    {
      name: 'one.docket',
      text: world(
        [
          'NODE a.begin', // 1
          '  CLERC: Hello.', // 2 unknown speaker
          '  > give pear', // 3 unknown item
          '  IF defiance = 2', // 4 bad condition
          '    NARRATOR: x', // 5
          '  ROLL reason 100 "Try"', // 6 difficulty
          '    PASS', // 7
          '    FAIL', // 8
          '  NARRATOR: End.', // 9 falls off the end
          'ITEM loop "A loop"', // 10 reserved
          'GROUP head "Another head"', // 11 duplicate
        ].join('\n'),
      ),
    },
    { name: 'two.docket', text: 'NODE b.x\n\tEXIT\nNODE b.y\n  -> b.z\n' },
  ]);
  assert.equal(story, null);
  assert.deepEqual(
    diagnostics.map((d) => `${d.file}:${d.line}`),
    ['one.docket:2', 'one.docket:3', 'one.docket:4', 'one.docket:6', 'one.docket:9', 'one.docket:10', 'one.docket:15', 'two.docket:2', 'two.docket:4'],
  );
  assert.ok(diagnostics.every((d) => d.severity === 'error'));
});

test('whole story: one mistake is one message, wherever that can be managed', () => {
  // A declaration whose first line is misspelled: that, and one message listing every place that uses the id.
  const misspelled = check(['VOCE pride "Pride" IN head', inNode('PRIDE: One.', 'PRIDE [3]: Two.', '> raise pride 1', 'ROLL pride 9 "Try"', '  PASS', '  FAIL', 'EXIT'), 'ITEM badge "A badge"', '  BONUS: pride +1'].join('\n'));
  assert.deepEqual(
    misspelled.diagnostics.map((d) => [d.line, d.message.replace(/ The declarations are .*$/, '')]),
    [
      [1, 'A line at the left margin starts a declaration, and "VOCE" does not begin one. Did you mean "VOICE"?'],
      [3, 'Nobody called PRIDE can speak: there is no CHARACTER or VOICE with the id "pride". (It is also used at lines 4, 5, 6, 11.)'],
    ],
  );
  // The same when the declaration is missing altogether, and for every kind of thing.
  const missing = check([inNode('PRIDE: One.', 'PRIDE [3]: Two.', '> raise pride 1', 'ROLL pride 9 "Try"', '  PASS', '  FAIL', 'IF has(pear) and !has(pear)', '  > give pear', 'EXIT'), 'ITEM badge "A badge"', '  BONUS: pride +1'].join('\n'));
  assert.deepEqual(
    missing.diagnostics.map((d) => [d.line, d.message]),
    [
      [2, 'Nobody called PRIDE can speak: there is no CHARACTER or VOICE with the id "pride". (It is also used at lines 3, 4, 5, 12.)'],
      [8, 'In the condition "has(pear) and !has(pear)": There is no item called "pear". (It is also used at line 9.)'],
    ],
  );
  // An id that exists, but as the wrong kind of thing, is a different mistake at each place.
  assert.deepEqual(check(inNode('> give joke', '> take joke', 'EXIT')).diagnostics.map((d) => d.line), [2, 3]);
  // The other places may be in other files.
  const files = parseStory([
    { name: 'one.docket', text: world(inNode('-> a.gone')) },
    { name: 'two.docket', text: 'NODE b.x\n  -> a.gone\n' },
  ]);
  assert.deepEqual(files.diagnostics.map((d) => [d.file, d.line, d.message]), [['one.docket', 2, 'There is no node called "a.gone". (It is also used at line two.docket:2.)']]);

  // A declaration that has been indented is still read as a declaration.
  onlyError(['ITEM pear "A pear"', '  ABOUT: Green.', '  ITEM plum "A plum"', '  ABOUT: Purple.', inNode('> give pear', '> give plum', 'EXIT')].join('\n'), 3, /ITEM starts a declaration, and a declaration starts at the left margin/);
  // The first line of a declaration has gone: the lines that were beneath it are counted, not listed.
  onlyError(['ITEM pear "A pear"', '  PROMPT: p', '  RESULT: r', '  ENTRY: e'].join('\n'), 2, /This line does not belong to an ITEM\. Beneath an ITEM there can be ABOUT:, BONUS: and USE:\. \(Nor do 2 more lines beneath it\. Is the first line of another declaration missing\?\)/);
  // A CHOICE line has gone: its options are reported once.
  onlyError(inNode('NARRATOR: Well?', '* "Yes."', '  EXIT', '* "No."', '  EXIT', '* "Perhaps."', '  EXIT'), 3, /An option \(a line starting with \*\) must be inside a CHOICE block/);
  onlyError(inNode('NARRATOR: Well?', '  * "Yes."', '    EXIT', '  * "No."', '    EXIT'), 3, /An option \(a line starting with \*\) must be inside a CHOICE block/);
  // A CHECK line has gone: so are its MOD, PASS and FAIL.
  onlyError(inNode('MOD +1 IF has(apple) "An apple"', 'PASS', '  NARRATOR: Yes.', 'FAIL', '  NARRATOR: No.', 'EXIT'), 2, /MOD belongs directly beneath a ROLL line or a CHECK option/);
  // A whole block indented too far.
  onlyError(inNode('NARRATOR: One.', '    NARRATOR: Two.', '    NARRATOR: Three.', '    EXIT'), 3, /indented too far/);
  onlyError(inNode('ROLL reason 9 "Try"', '  PASS', '  FAIL', '  NARRATOR: After.', '  > add defiance 1', '  EXIT'), 5, /Nothing follows PASS and FAIL inside a ROLL/);
  // An odd number of spaces is taken to mean the depth of the line above.
  onlyError(inNode('NARRATOR: One.', ' NARRATOR: Two.', 'EXIT'), 3, /this line begins with 3 spaces/);
});

test('whole story: a mistake in one node does not make the next ones look wrong', () => {
  // An unreadable line makes the flow of its own node uncertain, so that node gets one error, not two.
  onlyError(inNode('NARRATOR: Fine.', 'nonsense here', 'EXIT'), 3, /not something a node can contain/);
  onlyError(inNode('NARRATOR: Fine.', 'nonsense here'), 3, /not something a node can contain/);
});

// ================================================================ the version

test('version: an 8-digit FNV-1a hash that follows the script and ignores comments and blank lines', () => {
  // Known answers for FNV-1a (32 bits) over UTF-8.
  assert.equal(fnv1a(''), '811c9dc5');
  assert.equal(fnv1a('a'), 'e40c292c');
  assert.equal(fnv1a('foobar'), 'bf9cf968');
  assert.equal(fnv1a('\u00E9'), fnv1a('\u00E9'));
  assert.notEqual(fnv1a('\u00E9'), fnv1a('e'));

  const base = fixture();
  const parse = (text: string): Story => {
    const result = parseStory([{ name: 'sample.docket', text }]);
    assert.deepEqual(result.diagnostics, []);
    assert.ok(result.story);
    return result.story;
  };
  assert.equal(parse(FIXTURE).version, base.version, 'the same script must give the same version');

  // One word of one line.
  const reworded = parse(FIXTURE.replace('CLERK: Yes?', 'CLERK: Well?'));
  assert.notEqual(reworded.version, base.version);
  // One number, one flag name, one option word.
  const changed = (from: string, to: string): void => {
    assert.ok(FIXTURE.includes(from), `the fixture no longer contains "${from}"`);
    assert.notEqual(parse(FIXTURE.replace(from, to)).version, base.version, `${from} -> ${to}`);
  };
  changed('ROLL lungs 2', 'ROLL lungs 3');
  changed('* "Where is the office?" ONCE', '* "Where is the office?"');
  changed('PENCIL_SLOTS: 2', 'PENCIL_SLOTS: 3');
  // Everything the final rules added is part of what is played, and so of the hash.
  changed('> point 1', '> point 2');
  changed('IN attic LOCKED UNROLLED', 'IN attic LOCKED');
  changed('  CAPPED: nerve\n', '');
  changed('  FEEDS: use\n', '');
  changed('MONTH: 2', 'MONTH: 3');
  changed('ENTRY: The accused submitted that the matter was a joke.', 'ENTRY: The accused submitted that the matter was no joke.');
  changed('TEXT: A door opened, a clerk looked out, and the door closed again.', 'TEXT: A door opened.');
  changed('COINCIDENCE IF dark', 'COINCIDENCE');

  // Comments and blank lines, anywhere, change every line number and nothing else.
  const padded = parse(`// a new comment at the top\n\n\n${FIXTURE.replace(/\nNODE /g, '\n\n// about to begin a node\n\nNODE ').replace('  CLERK: Yes?', '  // he looks up\n\n  CLERK: Yes?')}`);
  assert.equal(padded.version, base.version);
  assert.notEqual(padded.nodes['test.clerk']?.source.line, base.nodes['test.clerk']?.source.line);
  assert.deepEqual(padded.nodes['test.clerk']?.ops, base.nodes['test.clerk']?.ops);
  // Nor does the name of the file.
  const renamed = parseStory([{ name: 'other.docket', text: FIXTURE }]);
  assert.equal(renamed.story?.version, base.version);
});

test('version: only where things were written is left out, not things that happen to be called "source"', () => {
  const versionOf = (script: string): string => compiled(script).version;
  // An item whose id is "source" is part of the story like any other.
  assert.notEqual(versionOf('ITEM source "A source"\n  ABOUT: One.'), versionOf('ITEM source "A source"\n  ABOUT: Two.'));
  assert.notEqual(versionOf('CHARACTER usher "The Usher"\n  LOOK: source=pencil'), versionOf('CHARACTER usher "The Usher"\n  LOOK: source=ink'));
  // While the line a node is written on still changes nothing.
  assert.equal(versionOf(inNode('NARRATOR: One.', 'EXIT')), versionOf(`// a comment\n${inNode('NARRATOR: One.', 'EXIT')}`));
});

// ================================================================ the parser never gives up

test('robustness: a damaged script is always answered with diagnostics, never with an exception', () => {
  // A small seeded generator, so that a failure can be reproduced.
  let seed = 20261129;
  const random = (n: number): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % n;
  };
  const lines = FIXTURE.split('\n');
  const junk = ['IF', 'ELSE', 'CHOICE', '* "x"', '* CHECK reason 9 "x"', 'PASS', 'FAIL', 'LOOP', 'EXIT', 'MOD +1 IF x "y"', '> set', '-> nowhere', 'ROLL', 'NODE', 'NODE a.b', 'X [: y', '"', '[', '* [', 'IF ((', 'IF a >', 'END', 'RETURN', '\t', 'START ->'];
  let compiledCount = 0;
  for (let round = 0; round < 400; round++) {
    const damaged = [...lines];
    const edits = 1 + random(4);
    for (let e = 0; e < edits; e++) {
      const at = random(damaged.length);
      const line = damaged[at] ?? '';
      switch (random(7)) {
        case 0:
          damaged.splice(at, 1);
          break;
        case 1:
          damaged[at] = `  ${line}`;
          break;
        case 2:
          damaged[at] = line.replace(/^ {1,2}/, '');
          break;
        case 3:
          damaged.splice(at, 0, `${' '.repeat(2 * random(5))}${junk[random(junk.length)] ?? ''}`);
          break;
        case 4:
          damaged[at] = line.slice(0, random(line.length + 1));
          break;
        case 5:
          damaged.splice(at, 0, damaged[random(damaged.length)] ?? '');
          break;
        default:
          damaged[at] = line.replace(/[a-z_]+/, (word) => word.split('').reverse().join(''));
          break;
      }
    }
    const text = damaged.join('\n');
    const result = parseStory([{ name: 'damaged.docket', text }]);
    const errors = result.diagnostics.filter((d) => d.severity === 'error');
    assert.equal(result.story === null, errors.length > 0, `round ${round}: a story exists exactly when there are no errors`);
    for (const d of result.diagnostics) {
      assert.ok(d.line >= 1 && d.line <= damaged.length, `round ${round}: line ${d.line} is outside the file`);
      assert.ok(d.message.length > 10, `round ${round}: an empty message`);
    }
    if (result.story) {
      compiledCount++;
      assertStoryClosed(result.story);
    }
  }
  // Some edits are harmless (a duplicated blank line, a deleted comment), so some rounds must still compile.
  assert.ok(compiledCount > 0 && compiledCount < 400, `${compiledCount} of 400 damaged scripts compiled`);
});

test('closest: suggests a near miss and nothing far away', () => {
  assert.equal(closest('clerc', ['clerk', 'usher']), 'clerk');
  assert.equal(closest('NOED', ['NODE', 'ITEM']), 'NODE');
  assert.equal(closest('defience', ['defiance', 'money']), 'defiance');
  assert.equal(closest('pear', ['apple', 'badge']), null);
  assert.equal(closest('apple', ['apple']), null);
  assert.equal(closest('x', []), null);
});
