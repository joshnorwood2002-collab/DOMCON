// Tests for the whole-story checks: each one with the smallest script that
// trips it, asserting the line it is reported on.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Diagnostic, Story } from '../contracts.ts';
import { BORROWED_TERMS, borrowedTerm, normaliseTerm } from './originality.ts';
import { parseStory } from './parse.ts';
import { flagUses, LONG_LABEL, LONG_LINE, validateStory } from './validate.ts';
import type { ValidateEnv } from './validate.ts';

const FIXTURE = readFileSync(new URL('./fixtures/sample.docket', import.meta.url), 'utf8');

/** What the art and the sound would have to offer for the fixture to be drawn and heard. */
const FIXTURE_ENV: ValidateEnv = {
  anchors: {
    corridor: { bench: {}, floor: {}, self: {}, door: {} },
    corridor_dim: { bench: {}, floor: {}, self: {}, door: {} },
    office: { desk: {}, door: {} },
  },
  looks: { build: ['slight', 'stout'], head: ['bare', 'cap'], dress: ['suit', 'uniform'] },
  cues: ['lamp', 'door_slam'],
};

// The script under test goes first, so that its line numbers are its own; the
// world it lives in follows. The world by itself is clean: everything it
// declares is used, and everything in it can be reached.
const WORLD = `
RULES
  PENCIL_SLOTS: 3
GROUP head "The Head"
VOICE reason "Reason" IN head
METER nerve "Nerve" BASE 3
COUNTER defiance "Defiance" CONDUCT
ITEM apple "An apple"
IDEA joke "A Joke"
  PROMPT: Suppose it is a joke.
  RESULT: It is not.
  ENTRY: The accused submitted that it was a joke.
CHARACTER clerk "The Clerk"
  LOOK: build=slight
TASK find "Find the office"
ENDING out "Out"
CHAPTER one "One"
  NUMBER: 1
  MONTH: 1
BUILD plain "Plain"
  RATINGS: reason 2
LOCATION a.room "Room"
  ART room
  SPOT desk "Desk" AS clerk -> a.desk
START -> a.start
NODE a.start
  > chapter one
  > move a.room
  > give apple
  > offer joke
  > task find
  -> a.begin
NODE a.desk
  CLERK: Yes?
  CHOICE
    * "Go."
      END out
    * "Stay."
      EXIT
`;

const ENV: ValidateEnv = {
  anchors: { room: { desk: {}, door: {} }, room_dark: { desk: {} } },
  looks: { build: ['slight', 'stout'], head: ['bare', 'cap'] },
  cues: ['lamp', 'bell'],
};

function world(script: string): string {
  const text = script === '' || script.endsWith('\n') ? script : `${script}\n`;
  const voices = [...text.matchAll(/^VOICE ([a-z0-9_]+)/gm)].map((match) => `, ${match[1] ?? ''} 0`).join('');
  const rest = WORLD.replace('RATINGS: reason 2', `RATINGS: reason 2${voices}`);
  return /^NODE a\.begin$/m.test(text) ? text + rest : `${text}${rest}NODE a.begin\n  EXIT\n`;
}

function inNode(...body: string[]): string {
  return ['NODE a.begin', ...body.map((line) => `  ${line}`)].join('\n');
}

function compile(script: string): Story {
  const { story, diagnostics } = parseStory([{ name: 'test.docket', text: world(script) }]);
  assert.deepEqual(diagnostics, [], 'the script under test must get past the parser');
  assert.ok(story);
  return story;
}

function lint(script: string, env: ValidateEnv = ENV, options: { strict?: boolean } = {}): Diagnostic[] {
  return validateStory(compile(script), env, options);
}

function show(diagnostics: readonly Diagnostic[]): string {
  return diagnostics.map((d) => `  ${d.line} ${d.severity} ${d.message}`).join('\n');
}

/** Asserts exactly one finding: its severity, its line, and what it says. */
function only(found: readonly Diagnostic[], severity: 'error' | 'warning', line: number, message: RegExp): void {
  assert.equal(found.length, 1, `expected one finding, got:\n${show(found)}`);
  const [d] = found;
  assert.ok(d);
  assert.equal(d.severity, severity, d.message);
  assert.equal(d.file, 'test.docket');
  assert.equal(d.line, line, d.message);
  assert.match(d.message, message);
}

// ================================================================ clean stories

test('fixture: validates with no errors and no warnings', () => {
  const { story, diagnostics } = parseStory([{ name: 'sample.docket', text: FIXTURE }]);
  assert.deepEqual(diagnostics, []);
  assert.ok(story);
  assert.deepEqual(validateStory(story, FIXTURE_ENV), []);
  assert.deepEqual(validateStory(story, FIXTURE_ENV, { strict: true }), []);
  // With no registries the checks that need them are skipped, not failed.
  assert.deepEqual(validateStory(story), []);
  assert.deepEqual(validateStory(story, {}), []);
});

test('the test world is clean by itself', () => {
  assert.deepEqual(lint(''), []);
  assert.deepEqual(lint('', ENV, { strict: true }), []);
});

// ================================================================ reachability

test('reachability: a node nothing leads to is a warning, and an error with strict', () => {
  const script = 'NODE a.island\n  EXIT';
  only(lint(script), 'warning', 1, /The node "a\.island" can never be reached from START/);
  only(lint(script, ENV, { strict: true }), 'error', 1, /The node "a\.island" can never be reached from START/);
});

test('reachability: a location nothing leads to, and what hangs from it', () => {
  const script = ['LOCATION a.cellar "Cellar"', '  ART room', '  ENTER -> a.arrive', '  SPOT desk "A crate" -> a.crate', 'NODE a.arrive', '  EXIT', 'NODE a.crate', '  EXIT'].join('\n');
  const found = lint(script);
  assert.deepEqual(
    found.map((d) => [d.severity, d.line, /"([a-z.]+)" can never be reached/.exec(d.message)?.[1]]),
    [
      ['warning', 1, 'a.cellar'],
      ['warning', 5, 'a.arrive'],
      ['warning', 7, 'a.crate'],
    ],
  );
  assert.ok(lint(script, ENV, { strict: true }).every((d) => d.severity === 'error'));
});

test('reachability: follows ->, move, ENTER, SPOT, WAY, option and roll bodies, and ZERO', () => {
  const script = [
    'NODE a.begin', // START -> a.start -> a.begin
    '  CHOICE',
    '    * "Down."',
    '      ROLL reason 9 "Find the stairs"',
    '        PASS',
    '          > move a.cellar', // a move inside a roll inside an option
    '        FAIL',
    '          -> a.lost', // a goto in the other outcome
    '    * "Stay."',
    '      EXIT',
    '  EXIT',
    'NODE a.lost',
    '  EXIT',
    'LOCATION a.cellar "Cellar"',
    '  ART room',
    '  ENTER -> a.arrive',
    '  SPOT desk "A crate" -> a.crate ONCE IF defiance > 1',
    '  WAY door "Further down" -> a.vault',
    'LOCATION a.vault "Vault"',
    '  ART room',
    '  WAY door "Back up" -> a.cellar',
    'NODE a.arrive',
    '  EXIT',
    'NODE a.crate',
    '  EXIT',
    'METER breath "Breath" BASE 1',
    '  ZERO -> a.faint',
    'NODE a.faint',
    '  -> a.carried',
    'NODE a.carried',
    '  RETURN',
  ].join('\n');
  assert.deepEqual(lint(script, ENV, { strict: true }), []);
});

test('reachability: an item that moves K. when used makes the place reachable', () => {
  const script = ['ITEM ticket "A ticket"', '  USE: move a.cellar', 'LOCATION a.cellar "Cellar"', '  ART room', '  WAY door "Up" -> a.room', inNode('> give ticket', 'EXIT')].join('\n');
  assert.deepEqual(lint(script), []);
});

// ================================================================ flags

test('flags: read but never set is an error, on the line that reads it', () => {
  only(lint(inNode('NARRATOR: Before.', 'IF talked', '  NARRATOR: x', 'EXIT')), 'error', 3, /The flag "talked" is read here, but nothing ever sets it, so it can never be true\.$/);
  // In every place a condition can stand.
  only(lint(inNode('CHOICE', '  * "A" ONCE IF talked', '    LOOP', 'EXIT')), 'error', 3, /"talked" is read here/);
  only(lint(inNode('ROLL reason 9 "Try"', '  MOD +1 IF has(apple) "An apple"', '  MOD -1 IF talked "You talked"', '  PASS', '  FAIL', 'EXIT')), 'error', 4, /"talked" is read here/);
  only(lint(inNode('CHOICE', '  * CHECK reason 9 "Try"', '    MOD -1 IF !talked "You said nothing"', '    PASS', '    FAIL', 'EXIT')), 'error', 4, /"talked" is read here/);
  only(lint(inNode('IF defiance > 1', '  NARRATOR: x', 'ELIF has(apple) or (talked and defiance > 0)', '  NARRATOR: y', 'EXIT')), 'error', 4, /"talked" is read here/);
  const place = (line: string): string => ['LOCATION a.hall "Hall"', '  ART room', '  WAY desk "Back" -> a.room', `  ${line}`, inNode('> move a.hall', 'EXIT')].join('\n');
  only(lint(place('ART room_dark IF talked').replace('  ART room\n', '').replace('  ART room_dark IF talked', '  ART room_dark IF talked\n  ART room')), 'error', 3, /"talked" is read here/);
  only(lint(place('ENTER -> a.desk IF talked')), 'error', 4, /"talked" is read here/);
  only(lint(place('SPOT desk "Desk" -> a.desk IF talked')), 'error', 4, /"talked" is read here/);
  only(lint(place('WAY desk "Across" -> a.room IF talked')), 'error', 4, /"talked" is read here/);
});

test('flags: the message counts the other places and suggests a flag that is set', () => {
  const found = lint(inNode('> set talked_clerk', 'IF talked_clark', '  NARRATOR: x', 'IF talked_clark and talked_clerk', '  NARRATOR: y', 'EXIT'));
  only(found, 'error', 3, /The flag "talked_clark" is read here, but nothing ever sets it, so it can never be true\. Did you mean "talked_clerk"\? \(It is read in 1 other place too\.\)/);
  const three = lint(inNode('IF nope', '  NARRATOR: x', 'IF nope', '  NARRATOR: y', 'IF !nope', '  NARRATOR: z', 'EXIT'));
  only(three, 'error', 2, /\(It is read in 2 other places too\.\)/);
});

test('flags: a flag named like an item, an idea or a task gets the test it wanted', () => {
  only(lint(inNode('IF apple', '  NARRATOR: x', 'EXIT')), 'error', 2, /"apple" is an item: to test whether it is carried write has\(apple\)/);
  only(lint(inNode('IF joke', '  NARRATOR: x', 'EXIT')), 'error', 2, /"joke" is an idea: to test whether it has been fair-copied write idea\(joke\), or mulling\(joke\) while it is in pencil/);
  only(lint(inNode('IF find', '  NARRATOR: x', 'EXIT')), 'error', 2, /"find" is a task: to test it write task\(find\) while it is open or done\(find\)/);
});

test('flags: set but never read is a warning, on the line that sets it', () => {
  only(lint(inNode('NARRATOR: Before.', '> set talked', 'EXIT')), 'warning', 3, /The flag "talked" is set here, but nothing ever reads it\.$/);
  only(lint('ITEM badge "A badge"\n  BONUS: set wearing_badge\n' + inNode('> give badge', 'EXIT')), 'warning', 2, /"wearing_badge" is set here, but nothing ever reads it/);
  only(lint(inNode('> set talked_clark', '> set talked_clerk', 'IF talked_clerk', '  NARRATOR: x', 'EXIT')), 'warning', 2, /"talked_clark" is set here, but nothing ever reads it\. Did you mean "talked_clerk"\?/);
  only(lint(inNode('> unset talked', 'EXIT')), 'warning', 2, /The flag "talked" is unset here, but nothing ever sets it/);
});

test('flags: every way of setting counts, and "before_" flags are the game\'s own', () => {
  const script = [
    'ITEM badge "A badge"',
    '  BONUS: set wearing_badge',
    '  USE: set used_badge',
    'IDEA plan "A Plan"',
    '  PROMPT: p',
    '  WHILE: set planning',
    '  RESULT: r',
    '  AFTER: set planned',
    '  ENTRY: The accused made a plan.',
    inNode('> give badge', '> offer plan', '> set told', 'IF wearing_badge and used_badge and planning and planned and told and before_out', '  NARRATOR: x', 'EXIT'),
  ].join('\n');
  assert.deepEqual(lint(script), []);
  const flags = flagUses(compile(script));
  // Nodes are read first, then places, items and ideas.
  assert.deepEqual([...flags.keys()], ['told', 'wearing_badge', 'used_badge', 'planning', 'planned', 'before_out']);
  assert.deepEqual(flags.get('told')?.sets, [{ file: 'test.docket', line: 13 }]);
  assert.deepEqual(flags.get('told')?.reads, [{ file: 'test.docket', line: 14 }]);
  assert.deepEqual(flags.get('wearing_badge')?.sets, [{ file: 'test.docket', line: 2 }]);
  assert.deepEqual(flags.get('planned')?.sets, [{ file: 'test.docket', line: 8 }]);
  assert.deepEqual(flags.get('before_out'), { id: 'before_out', sets: [], unsets: [], reads: [{ file: 'test.docket', line: 14 }] });
});

test('flags: the IF of a COINCIDENCE reads its flags like any other condition', () => {
  const coincidence = (condition: string): string => [`COINCIDENCE IF ${condition}`, '  TEXT: A washerwoman crossed the room with a tub.'].join('\n');
  // Read there and set nowhere: the usual error, on the COINCIDENCE line.
  only(lint([inNode('> set in_court', 'IF in_court', '  NARRATOR: x', 'EXIT'), coincidence('in_cuort')].join('\n')), 'error', 6, /The flag "in_cuort" is read here, but nothing ever sets it, so it can never be true\. Did you mean "in_court"\?/);
  // Set in a node and read only there: that is a read, so nothing is said.
  const script = [inNode('> set in_court', 'EXIT'), coincidence('in_court and !before_out and stage >= 2')].join('\n');
  assert.deepEqual(lint(script), []);
  const flags = flagUses(compile(script));
  assert.deepEqual(flags.get('in_court'), { id: 'in_court', sets: [{ file: 'test.docket', line: 2 }], unsets: [], reads: [{ file: 'test.docket', line: 4 }] });
  // Without the coincidence the same flag is set and never read.
  only(lint(inNode('> set in_court', 'EXIT')), 'warning', 2, /The flag "in_court" is set here, but nothing ever reads it/);
  // A coincidence with no IF reads nothing.
  assert.deepEqual(lint('COINCIDENCE\n  TEXT: Somewhere below, a gramophone began the same record again.'), []);
});

// ================================================================ places

test('places: every location needs a SPOT or WAY that is always there', () => {
  const hall = (...lines: string[]): string => ['LOCATION a.hall "Hall"', '  ART room', ...lines.map((line) => `  ${line}`), inNode('> move a.hall', '> set lit', 'IF lit', '  NARRATOR: x', 'EXIT')].join('\n');
  only(lint(hall('SPOT desk "Desk" -> a.desk ONCE')), 'error', 1, /The location "a\.hall" has no SPOT or WAY that is always there.*at least one SPOT or WAY with no IF and no ONCE/);
  only(lint(hall('SPOT desk "Desk" -> a.desk IF lit')), 'error', 1, /no SPOT or WAY that is always there/);
  only(lint(hall('WAY door "Out" -> a.room IF lit', 'SPOT desk "Desk" -> a.desk ONCE IF lit')), 'error', 1, /no SPOT or WAY that is always there/);
  only(lint(hall('ENTER -> a.desk')), 'error', 1, /no SPOT or WAY that is always there/);
  assert.deepEqual(lint(hall('WAY door "Out" -> a.room', 'SPOT desk "Desk" -> a.desk ONCE IF lit')), []);
  assert.deepEqual(lint(hall('SPOT desk "Desk" -> a.desk', 'WAY door "Out" -> a.room IF lit')), []);
});

test('places: every ART must exist, and every anchor must exist in every picture of the place', () => {
  const hall = (...lines: string[]): string => ['LOCATION a.hall "Hall"', ...lines.map((line) => `  ${line}`), inNode('> move a.hall', 'EXIT')].join('\n');
  only(lint(hall('ART rom', 'WAY door "Out" -> a.room')), 'error', 2, /There is no picture called "rom"\. Did you mean "room"\? Run "npm run lint-story -- --anchors" for the list\./);
  only(lint(hall('ART room', 'SPOT bench "Bench" -> a.desk')), 'error', 3, /The picture "room" has no anchor called "bench", and "Bench" needs it in every picture of "a\.hall"\. Its anchors are desk, door\./);
  only(lint(hall('ART room', 'SPOT desk "Desk" -> a.desk', 'WAY dor "Out" -> a.room')), 'error', 4, /The picture "room" has no anchor called "dor".*Did you mean "door"\?/);
  // The anchor exists in the plain picture and is missing from the conditional one.
  only(lint(hall('ART room_dark IF defiance > 1', 'ART room', 'SPOT desk "Desk" -> a.desk', 'WAY door "Out" -> a.room')), 'error', 5, /The picture "room_dark" has no anchor called "door"/);
  // Missing from both: one finding for each picture.
  assert.deepEqual(
    lint(hall('ART room_dark IF defiance > 1', 'ART room', 'SPOT desk "Desk" -> a.desk', 'WAY window "Out" -> a.room')).map((d) => [d.severity, d.line, /picture "([a-z_]+)"/.exec(d.message)?.[1]]),
    [
      ['error', 5, 'room_dark'],
      ['error', 5, 'room'],
    ],
  );
  // Without the art's list of anchors none of this is checked.
  assert.deepEqual(lint(hall('ART nowhere', 'SPOT nothing "Nothing" -> a.desk'), { looks: ENV.looks ?? {}, cues: ENV.cues ?? [] }), []);
});

// ================================================================ looks and sounds

test('looks: a key or a value the art does not know is a warning', () => {
  const usher = (look: string): string => ['CHARACTER usher "The Usher"', `  LOOK: ${look}`, inNode('USHER: This way.', 'EXIT')].join('\n');
  only(lint(usher('biuld=stout')), 'warning', 2, /The art does not know the LOOK key "biuld" \(on usher\), so it will be ignored\. Did you mean "build"\?/);
  only(lint(usher('build=stoat')), 'warning', 2, /The art does not know "stoat" for the LOOK key "build" \(on usher\), so it will be ignored\. Did you mean "stout"\? It knows slight, stout\./);
  assert.deepEqual(lint(usher('build=stout head=cap')), []);
  assert.deepEqual(lint(usher('anything=goes'), { anchors: ENV.anchors ?? {} }), []);
});

test('looks: the PROTAGONIST\u2019s LOOK is checked like a character\u2019s, on its own line', () => {
  const who = (look: string): string => ['PROTAGONIST', '  FORENAME: Josef', `  LOOK: ${look}`].join('\n');
  only(lint(who('biuld=slight')), 'warning', 3, /The art does not know the LOOK key "biuld" \(on the PROTAGONIST\), so it will be ignored\. Did you mean "build"\?/);
  only(lint(who('build=slihgt')), 'warning', 3, /The art does not know "slihgt" for the LOOK key "build" \(on the PROTAGONIST\), so it will be ignored\. Did you mean "slight"\? It knows slight, stout\./);
  assert.deepEqual(lint(who('build=slight head=bare')), []);
  // Without the art there is nothing to check it against, and a script with no PROTAGONIST has no look to check.
  assert.deepEqual(lint(who('anything=goes'), { anchors: ENV.anchors ?? {} }), []);
  assert.deepEqual(lint(''), []);
});

test('sounds: a name the sound does not know is a warning, in a node or in an item', () => {
  only(lint(inNode('NARRATOR: x', '> sound lmap', 'EXIT')), 'warning', 3, /There is no sound called "lmap", so nothing will be heard\. Did you mean "lamp"\?/);
  only(lint('ITEM whistle "A whistle"\n  USE: sound shriek\n' + inNode('> give whistle', 'EXIT')), 'warning', 2, /There is no sound called "shriek"/);
  assert.deepEqual(lint(inNode('> sound bell', 'EXIT')), []);
  assert.deepEqual(lint(inNode('> sound anything', 'EXIT'), {}), []);
});

// ================================================================ the text itself

test('text: a line over 600 characters, or a label over 160, is a warning', () => {
  const words = (length: number): string => 'x'.repeat(length);
  assert.equal(LONG_LINE, 600);
  assert.equal(LONG_LABEL, 160);
  assert.deepEqual(lint(inNode(`NARRATOR: ${words(600)}`, 'EXIT')), []);
  only(lint(inNode('NARRATOR: Short.', `NARRATOR: ${words(601)}`, 'EXIT')), 'warning', 3, /This line is 601 characters long \(in "a\.begin"\)\. Over 600 it fills the screen/);
  assert.deepEqual(lint(inNode('CHOICE', `  * "${words(160)}"`, '    EXIT')), []);
  only(lint(inNode('CHOICE', '  * "Short."', '    EXIT', `  * [${words(161)}]`, '    EXIT')), 'warning', 5, /This option's label is 161 characters long \(in "a\.begin"\)\. Over 160 it no longer reads as a choice/);
  only(lint(inNode('CHOICE', `  * CHECK reason 9 "${words(161)}"`, '    PASS', '    FAIL', 'EXIT')), 'warning', 3, /label is 161 characters long/);
});

test('text: speech needs no quotation marks', () => {
  only(lint(inNode('NARRATOR: x', 'CLERK: "Yes?"', 'EXIT')), 'warning', 3, /Speech needs no quotation marks: the interface sets it off by itself\. This line begins with one \(in "a\.begin": \u201CYes\?\u201D\)/);
  only(lint(inNode('K: \'No.\'', 'EXIT')), 'warning', 2, /Speech needs no quotation marks/);
  only(lint(inNode('K: "Arrested" is a strong word.', 'EXIT')), 'warning', 2, /Speech needs no quotation marks/);
  // Narration, the file and the inner voices may quote; and a quotation inside speech is fine.
  assert.deepEqual(lint(inNode('NARRATOR: "Quoted" is fine here.', 'FILE: "Quoted" in the file.', 'REASON: "Quoted" by a voice.', 'CLERK: He said "yes" to me.', 'K: It\'s nothing.', 'EXIT')), []);
});

// ================================================================ the game stays its own

function asId(term: string): string {
  return term.toLowerCase().replace(/[^a-z0-9]+/g, '_');
}

test('originality: the list is the one agreed, and comparison ignores case, spaces and punctuation', () => {
  assert.deepEqual(
    [...BORROWED_TERMS],
    [
      'Logic',
      'Encyclopedia',
      'Rhetoric',
      'Drama',
      'Conceptualization',
      'Visual Calculus',
      'Volition',
      'Inland Empire',
      'Empathy',
      'Authority',
      'Esprit de Corps',
      'Suggestion',
      'Endurance',
      'Pain Threshold',
      'Physical Instrument',
      'Electrochemistry',
      'Shivers',
      'Half Light',
      'Hand/Eye Coordination',
      'Perception',
      'Reaction Speed',
      'Savoir Faire',
      'Interfacing',
      'Composure',
      'Thought Cabinet',
      'Intellect',
      'Psyche',
      'Physique',
      'Motorics',
      'Morale',
    ],
  );
  assert.equal(normaliseTerm('Hand/Eye Coordination'), 'handeyecoordination');
  for (const spelling of ['Half Light', 'half light', 'HALF-LIGHT', 'half_light', 'Half  Light!', 'halflight']) assert.equal(borrowedTerm(spelling), 'Half Light', spelling);
  assert.equal(borrowedTerm('hand_eye_coordination'), 'Hand/Eye Coordination');
  assert.equal(borrowedTerm('Esprit-de-Corps'), 'Esprit de Corps');
  for (const ours of ['Procedure', 'The Accused', 'The Doorkeeper', 'Standing', 'Lungs', 'The Logic of It', 'Half a Light', 'Authorities', '']) assert.equal(borrowedTerm(ours), null, ours);
});

test('originality: no voice may take a name or an id from the list', () => {
  for (const term of BORROWED_TERMS) {
    only(lint(`VOICE mine "${term}" IN head`), 'error', 1, new RegExp(`The voice with the name "${term.replace('/', '\\/')}" takes "${term.replace('/', '\\/')}" from another game`));
    only(lint(`VOICE ${asId(term)} "Our Own Name" IN head`), 'error', 1, /^The voice with the id "[a-z_]+" takes ".+" from another game\. This game has its own voices/);
  }
});

test('originality: nor may a group, an idea, a meter or a counter, by name or by id', () => {
  const idea = (id: string, name: string): string => [`IDEA ${id} "${name}"`, '  PROMPT: p', '  RESULT: r', inNode(`> offer ${id}`, 'EXIT')].join('\n');
  only(lint('GROUP mind "INTELLECT"\nVOICE wit "Wit" IN mind'), 'error', 1, /The group with the name "INTELLECT" takes "Intellect" from another game/);
  only(lint('GROUP psyche "The Attic"\nVOICE wit "Wit" IN psyche'), 'error', 1, /The group with the id "psyche" takes "Psyche"/);
  only(lint(idea('cabinet', 'Thought-Cabinet')), 'error', 1, /The idea with the name "Thought-Cabinet" takes "Thought Cabinet"/);
  only(lint(idea('inland_empire', 'A Country Within')), 'error', 1, /The idea with the id "inland_empire" takes "Inland Empire"/);
  only(lint('METER spirits "Morale" BASE 2'), 'error', 1, /The meter with the name "Morale" takes "Morale"/);
  only(lint('METER composure "Calm" BASE 2'), 'error', 1, /The meter with the id "composure" takes "Composure"/);
  only(lint('COUNTER standing "Authority" CONDUCT'), 'error', 1, /The counter with the name "Authority" takes "Authority"/);
  only(lint('COUNTER drama'), 'error', 1, /The counter with the id "drama" takes "Drama"/);
  // The guard is about the game's systems. A person, a thing or a chapter may be called what the story needs.
  assert.deepEqual(lint(['CHARACTER usher "The Authority"', 'ITEM book "Encyclopedia"', 'CHAPTER drama "Drama"', '  NUMBER: 2', '  MONTH: 2', inNode('> chapter drama', '> give book', 'USHER: Yes.', 'EXIT')].join('\n')), []);
});

// ================================================================ interruptions

test('interruptions: RETURN belongs to nodes a ZERO line leads to, and EXIT does not belong in a ZERO node', () => {
  only(lint(inNode('NARRATOR: x', 'RETURN')), 'warning', 3, /RETURN carries on with whatever a meter running out interrupted, and "a\.begin" is not a node that any meter's ZERO line leads to/);
  const faint = (...body: string[]): string => ['METER breath "Breath" BASE 1', '  ZERO -> a.faint', 'NODE a.faint', ...body.map((line) => `  ${line}`)].join('\n');
  only(lint(faint('NARRATOR: The floor.', 'EXIT')), 'warning', 5, /"a\.faint" is the ZERO node of the meter "breath".*EXIT here abandons what was interrupted; finish with RETURN/);
  assert.deepEqual(lint(faint('NARRATOR: The floor.', 'RETURN')), []);
  assert.deepEqual(lint(faint('IF nerve <= 1', '  END out', 'IF defiance > 3', '  -> a.carried', 'RETURN') + '\nNODE a.carried\n  NARRATOR: Out you go.\n  RETURN'), []);
  // A menu that can never be passed is compiled with a guard after it; the guard is not the writer's and is not questioned.
  assert.deepEqual(lint(faint('CHOICE', '  * "Get up."', '    RETURN', '  * "Stay down."', '    END out')), []);
  assert.deepEqual(lint(inNode('CHOICE', '  * "Go."', '    EXIT', '  * "Again." ONCE', '    LOOP')), []);
});

// ================================================================ declared and never used

test('unused: things declared and never brought into the story are warnings', () => {
  only(lint('ENDING like_a_dog "Like a Dog"'), 'warning', 1, /The ending "like_a_dog" is declared, but no node ever finishes with END and its id/);
  only(lint('IDEA plan "A Plan"\n  PROMPT: p\n  RESULT: r'), 'warning', 1, /The idea "plan" is declared, but nothing ever offers it/);
  only(lint('ITEM pear "A pear"'), 'warning', 1, /The item "pear" is declared, but nothing ever gives it to K\./);
  only(lint('TASK wait "Wait"'), 'warning', 1, /The task "wait" is declared, but nothing ever opens it/);
  only(lint('CHAPTER two "Two"\n  NUMBER: 2\n  MONTH: 2'), 'warning', 1, /The chapter "two" is declared, but nothing ever begins it/);
  only(lint('CHARACTER usher "The Usher"'), 'warning', 1, /The character "usher" is declared, but never speaks a line and never stands at a SPOT/);
  only(lint('GROUP attic "The Attic"'), 'warning', 1, /The group "attic" has no voices in it/);
});

// ================================================================ a story from elsewhere

test('a story that did not come from the parser is still checked, at the node or location', () => {
  const script = [
    'LOCATION a.hall "Hall"', // 1
    '  ART room', // 2
    '  SPOT bench "Bench" -> a.desk', // 3: no such anchor
    inNode('> move a.hall', 'NARRATOR: Before.', 'IF talked', '  NARRATOR: x', 'CLERK: "Yes?"', 'EXIT'), // NODE at 4; the IF at 7; the speech at 9
  ].join('\n');
  const story = compile(script);
  const precise = validateStory(story, ENV).map((d) => [d.line, d.message.slice(0, 24)]);
  assert.deepEqual(precise, [
    [3, 'The picture "room" has n'],
    [7, 'The flag "talked" is rea'],
    [9, 'Speech needs no quotatio'],
  ]);
  const copy = JSON.parse(JSON.stringify(story)) as Story;
  const coarse = validateStory(copy, ENV).map((d) => [d.file, d.line, d.message.slice(0, 24)]);
  assert.deepEqual(coarse, [
    ['test.docket', 1, 'The picture "room" has n'],
    ['test.docket', 4, 'The flag "talked" is rea'],
    ['test.docket', 4, 'Speech needs no quotatio'],
  ]);
});

test('findings come back in file and line order', () => {
  const found = lint(['NODE a.island', '  > set lonely', '  EXIT', 'ITEM pear "A pear"', inNode('IF talked', '  NARRATOR: x', '> sound nothing', 'EXIT')].join('\n'));
  assert.deepEqual(found.map((d) => [d.line, d.severity]), [
    [1, 'warning'],
    [2, 'warning'],
    [4, 'warning'],
    [6, 'error'],
    [8, 'warning'],
  ]);
});

// ================================================================ K. must be somewhere

test('nowhere: an EXIT that can be reached from START before any move is a warning', () => {
  const opening = (...body: string[]): Diagnostic[] => {
    const text = world('').replace('NODE a.start\n  > chapter one\n  > move a.room\n', `NODE a.start\n  > chapter one\n${body.map((line) => `  ${line}\n`).join('')}`);
    const { story, diagnostics } = parseStory([{ name: 'test.docket', text }]);
    assert.deepEqual(diagnostics, []);
    assert.ok(story);
    return validateStory(story, ENV).filter((d) => !/can never be reached from START/.test(d.message));
  };
  // The world's START node is at line 26, and a.begin (NODE, then EXIT) is the last thing in the file.
  assert.deepEqual(opening('> move a.room'), []);
  // No move at all: the first EXIT the story comes to is in a.begin, the last node of the file.
  only(opening(), 'warning', 40, /The story can get from START to this EXIT \(in "a\.begin"\) without any "> move" having said where K\. is.*Put a "> move" and a location before it/);
  // A move on one branch only.
  only(opening('IF defiance > 1', '  > move a.room'), 'warning', 42, /this EXIT \(in "a\.begin"\)/);
  // A move in every branch, and in every option, is enough.
  assert.deepEqual(opening('IF defiance > 1', '  > move a.room', 'ELSE', '  > move a.room'), []);
  assert.deepEqual(opening('CHOICE', '  * "Here."', '    > move a.room', '  * "There."', '    > move a.room'), []);
  only(opening('CHOICE', '  * "Here."', '    > move a.room', '  * "Nowhere."', '    NARRATOR: Nowhere it is.'), 'warning', 45, /this EXIT/);
});
