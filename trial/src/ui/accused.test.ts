// The accused before there is a game: whom the office enters on the form (the
// same for the same seed, nobody of the cast, always somebody the engine
// takes as they stand), what the form accepts and what it refuses, the words
// of the third leaf, and the protagonist remembered from the last time, read
// back as a save is read: believing none of it.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createArt } from '../art/index.ts';
import type { Engine, SaveStore, Story } from '../contracts.ts';
import { createEngine } from '../engine/engine.ts';
import { exit, makeStory } from '../engine/testkit.ts';
import { loadStoryDir } from '../story/load.ts';
import { parseStory } from '../story/parse.ts';
import {
  CLERKS_LIST,
  FIRST_SENTENCE,
  HEADS_PER_SHEET,
  completeLook,
  draughtsmansChoice,
  enterSomebody,
  firstBuild,
  forenameKept,
  forenameRoom,
  headNumber,
  headWord,
  leftText,
  letterKept,
  numbersFrom,
  particularsOf,
  plainDisposition,
  readyMadeFor,
  recall,
  refusals,
  remember,
  rulesText,
  scoreText,
  seedFor,
  signatureText,
  supposedLook,
  whose,
} from './accused.ts';
import type { Made } from './accused.ts';
import { ACCUSED_SLOT, ARCHIVE_SLOT, SAVE_SLOT, SETTINGS_SLOT, addToArchive, destroyEverything, loadArchive } from './store.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const parsed = parseStory(await loadStoryDir(path.join(here, '..', '..', 'story')));
assert.ok(parsed.story, 'the script compiles');
/** The game's own script. */
const real: Story = parsed.story;
const art = createArt();
const wardrobe = art.wardrobe();

/** A store that lives in memory. */
function memory(initial: Record<string, string> = {}): SaveStore & { readonly slots: Map<string, string> } {
  const slots = new Map(Object.entries(initial));
  return {
    slots,
    read: (slot) => slots.get(slot) ?? null,
    write(slot, text) {
      slots.set(slot, text);
      return true;
    },
    remove(slot) {
      slots.delete(slot);
    },
  };
}

/** Everybody the script names, by the first word of their name, and those the style sheet names besides. */
function cast(story: Story): Set<string> {
  const names = new Set(['Josef', 'Franz', 'Willem', 'Anna', 'Elsa', 'Leni', 'Karl', 'Albert', 'Erna', 'Rudi', 'Bertold', 'Berthold', 'Helene', 'Hans', 'Max']);
  for (const character of Object.values(story.characters)) for (const word of character.name.split(/[^\p{L}]+/u)) if (/^\p{Lu}/u.test(word)) names.add(word);
  names.add(story.protagonist.forename);
  return names;
}

const SEEDS = Array.from({ length: 400 }, (_, i) => (i < 200 ? i : Math.imul(i, 2654435761) >>> 0));

// ================================================================ the clerk's list

test('the clerk\u2019s list: about thirty forenames, each once, none of them anybody\u2019s in the cast, some entered as "they"', () => {
  assert.ok(CLERKS_LIST.length >= 28 && CLERKS_LIST.length <= 34, `${CLERKS_LIST.length} names`);
  const forenames = CLERKS_LIST.map((name) => name.forename);
  assert.equal(new Set(forenames).size, forenames.length, 'a forename is listed twice');
  const taken = cast(real);
  for (const name of CLERKS_LIST) {
    assert.ok(!taken.has(name.forename), `${name.forename} is somebody in the script`);
    assert.match(name.forename, /^\p{Lu}\p{Ll}+$/u);
    assert.ok(Object.hasOwn(real.addresses, name.address), `${name.forename}: the script has no form of address "${name.address}"`);
    assert.ok(['he', 'she', 'they'].includes(name.pronouns));
  }
  const they = CLERKS_LIST.filter((name) => name.pronouns === 'they');
  assert.ok(they.length >= 2 && they.length <= 6, 'a few are entered as "they"');
  // A form of address goes with the pronouns: nobody who is "he" is Frau or Fräulein, nobody who is "she" is Herr.
  for (const name of CLERKS_LIST) {
    if (name.pronouns === 'he') assert.ok(['herr', 'doktor'].includes(name.address), name.forename);
    if (name.pronouns === 'she') assert.ok(['frau', 'fraulein', 'doktor'].includes(name.address), name.forename);
  }
});

// ================================================================ the office's entry

test('the office\u2019s entry is the same for the same seed, and different seeds give different people', () => {
  const engine = createEngine(real);
  for (const seed of [0, 1, 2, 77, 0xffffffff, -5, 3.7, Number.NaN]) {
    assert.deepEqual(enterSomebody(engine, wardrobe, seed), enterSomebody(createEngine(real), wardrobe, seed), `seed ${seed}`);
  }
  const people = new Set(SEEDS.map((seed) => JSON.stringify(enterSomebody(engine, wardrobe, seed))));
  assert.ok(people.size > 300, `${people.size} different people from ${SEEDS.length} seeds`);
  const forenames = new Set(SEEDS.map((seed) => enterSomebody(engine, wardrobe, seed).who.forename));
  assert.equal(forenames.size, CLERKS_LIST.length, 'every name of the list is entered sooner or later');
  // Making somebody changes nothing in the engine: no game is begun by it.
  assert.equal(engine.view().mode, 'unstarted');
});

test('the office never enters anybody of the cast, and never the script\u2019s own protagonist\u2019s letter', () => {
  const engine = createEngine(real);
  const taken = cast(real);
  for (const seed of SEEDS) {
    const { who } = enterSomebody(engine, wardrobe, seed);
    assert.ok(!taken.has(who.forename), `seed ${seed}: ${who.forename}`);
    assert.notEqual(who.letter, real.protagonist.letter, `seed ${seed}`);
    assert.notEqual(whose(engine, who), 'Josef K.');
    const listed = CLERKS_LIST.find((name) => name.forename === who.forename);
    assert.ok(listed, `${who.forename} is on the list`);
    assert.equal(who.address, listed.address, 'the form of address that goes with the name');
    assert.equal(who.pronouns, listed.pronouns, 'and the pronouns');
  }
});

test('whoever the office enters is somebody the engine takes exactly as they stand: tidy changes nothing, draft finds no problem, and a game starts', () => {
  const engine = createEngine(real);
  const build = firstBuild(real);
  assert.ok(build);
  assert.ok(real.creation, 'the script lets a character be made');
  for (const seed of SEEDS) {
    const made = enterSomebody(engine, wardrobe, seed);
    assert.deepEqual(engine.tidy(made.who), made.who, `seed ${seed}: tidy changes them`);
    assert.ok(made.disposition, `seed ${seed}: no disposition`);
    const draft = engine.draft(build, made.disposition);
    assert.deepEqual(draft.problems, [], `seed ${seed}`);
    assert.equal(draft.left, 0);
    assert.ok(made.disposition.signature !== null && real.voices[made.disposition.signature]?.locked === false, 'a voice that can be taught is singled out');
    // The head is one of the first sheet's, drawn by the office; the look answers every question of the wardrobe with one of its answers.
    const n = headNumber(made.who.appearance.face);
    assert.ok(n !== null && n >= 1 && n <= HEADS_PER_SHEET, `seed ${seed}: head ${made.who.appearance.face}`);
    assert.equal(made.who.appearance.drawing, null);
    assert.deepEqual(Object.keys(made.who.appearance.look), wardrobe.map((choice) => choice.key));
    for (const choice of wardrobe) assert.ok(choice.values.some((v) => v.value === made.who.appearance.look[choice.key]), `${choice.key}=${made.who.appearance.look[choice.key]}`);
    assert.deepEqual(completeLook(art, made.who.appearance), made.who.appearance.look, 'nothing is left for the form to fill in');
  }
  for (const seed of [1, 2, 3, 4, 5]) {
    const made = enterSomebody(engine, wardrobe, seed);
    const game = createEngine(real);
    const events = game.start({ build, seed, before: [], who: made.who, ...(made.disposition ? { disposition: made.disposition } : {}) });
    const first = events.find((event) => event.t === 'line');
    assert.equal(first?.t === 'line' ? first.text : '', game.tell(FIRST_SENTENCE, made.who), 'the first line of the game names them');
    assert.deepEqual(game.state.who, made.who);
    assert.deepEqual(game.state.scores, made.disposition?.scores);
  }
});

test('the office\u2019s entry in other stories: one without rules has no disposition, one without ready-made dispositions has the points placed, one without the list\u2019s addresses has its own', () => {
  const plain = createEngine(makeStory({ nodes: { 'a.begin': [exit()] } }));
  for (const seed of [1, 2, 3]) {
    const made = enterSomebody(plain, wardrobe, seed);
    assert.equal(made.disposition, null);
    assert.equal(made.who.address, 'herr');
    assert.deepEqual(plain.tidy(made.who), made.who);
  }
  const bare = createEngine(
    makeStory({
      addresses: { citizen: ['Citizen', 'citizen'] },
      voices: { ledger: { group: 'bank' }, manners: { group: 'lodging' }, lungs: { group: 'attic' }, accused: { group: 'attic', locked: true } },
      builds: { clerk: { ledger: 1, manners: 1, lungs: 1, accused: 0 } },
      creation: { points: 7, lowest: 1, highest: 4, reach: 2, signature: 1 },
      nodes: { 'a.begin': [exit()] },
    }),
  );
  for (const seed of SEEDS.slice(0, 60)) {
    const made = enterSomebody(bare, wardrobe, seed);
    assert.equal(made.who.address, 'citizen');
    assert.ok(made.disposition);
    assert.deepEqual(bare.draft('clerk', made.disposition).problems, [], `seed ${seed}: ${JSON.stringify(made.disposition)}`);
    assert.notEqual(made.disposition.signature, 'accused');
  }
  // A ready-made disposition the rules do not allow is not offered by the office either.
  const wrong = createEngine(
    makeStory({
      voices: { ledger: { group: 'bank' }, manners: { group: 'lodging' } },
      builds: { clerk: { ledger: 1, manners: 1 } },
      creation: { points: 4, lowest: 1, highest: 3, reach: 2, signature: 1 },
      dispositions: { greedy: { bank: 9, lodging: 9 } },
      nodes: { 'a.begin': [exit()] },
    }),
  );
  for (const seed of [1, 2, 3, 4]) assert.deepEqual(wrong.draft('clerk', enterSomebody(wrong, wardrobe, seed).disposition ?? undefined).problems, []);
});

test('numbers from a seed: the same run every time, between 0 and 1, and a seed of its own for each thing drawn', () => {
  const a = numbersFrom(42);
  const b = numbersFrom(42);
  const run = Array.from({ length: 50 }, () => a());
  assert.deepEqual(run, Array.from({ length: 50 }, () => b()));
  for (const n of run) assert.ok(n >= 0 && n < 1);
  assert.notDeepEqual(run.slice(0, 5), Array.from({ length: 5 }, numbersFrom(43)));
  const seeds = new Set(Array.from({ length: 200 }, (_, n) => seedFor(1, n)));
  assert.equal(seeds.size, 200);
  assert.equal(seedFor(1, 3), seedFor(1, 3));
});

// ================================================================ how somebody is drawn

test('a supposed look answers every question of the wardrobe, with the answers that go with the pronouns', () => {
  for (const pronouns of ['he', 'she', 'they'] as const) {
    const beards = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const look = supposedLook(wardrobe, pronouns, numbersFrom(seed));
      assert.deepEqual(Object.keys(look), wardrobe.map((choice) => choice.key));
      for (const choice of wardrobe) assert.ok(choice.values.some((v) => v.value === look[choice.key]));
      beards.add(look['face'] ?? '');
    }
    if (pronouns === 'he') assert.ok(beards.size > 3, 'some of the men are bearded');
    else assert.deepEqual([...beards], ['clean']);
  }
  // A wardrobe the office has never heard of is still answered, from what it offers.
  const odd = [{ key: 'gloves', name: 'Gloves', values: [{ value: 'kid', name: 'Kid' }, { value: 'none', name: 'None' }] }, { key: 'hair', name: 'Hair', values: [{ value: 'green', name: 'Green' }] }];
  assert.deepEqual(Object.keys(supposedLook(odd, 'she', numbersFrom(1))), ['gloves', 'hair']);
  assert.equal(supposedLook(odd, 'she', numbersFrom(1))['hair'], 'green');
  assert.deepEqual(supposedLook([], 'he', numbersFrom(1)), {});
});

test('heads: the office\u2019s are numbered from 1, and any other word is not one of its own', () => {
  assert.equal(headWord(1), '1');
  assert.equal(headWord(16), '16');
  assert.equal(headWord(0), '1');
  assert.equal(headNumber('7'), 7);
  assert.equal(headNumber('160'), 160);
  for (const word of ['k', '0', '07', '-3', '1.5', '', 'e2e', '12345']) assert.equal(headNumber(word), null, word);
});

test('the draughtsman decides a head and a whole look, and takes a sketchbook head only where there is one', () => {
  for (let seed = 0; seed < 120; seed++) {
    const appearance = draughtsmansChoice(wardrobe, [], 'she', numbersFrom(seed));
    assert.equal(appearance.drawing, null);
    const n = headNumber(appearance.face);
    assert.ok(n !== null && n >= 1 && n <= HEADS_PER_SHEET * 3);
    assert.deepEqual(Object.keys(appearance.look), wardrobe.map((choice) => choice.key));
  }
  const faces = ['face_01', 'face_02', 'face_03'];
  const drawn = Array.from({ length: 300 }, (_, seed) => draughtsmansChoice(wardrobe, faces, 'he', numbersFrom(seed)).drawing);
  const taken = drawn.filter((id) => id !== null);
  assert.ok(taken.length > 50 && taken.length < 160, `${taken.length} of 300 from the sketchbook`);
  for (const id of taken) assert.ok(faces.includes(id));
});

test('completing a look: answers the wardrobe does not offer are put aside, and a question left open gets what the art draws without it', () => {
  const full = completeLook(art, { face: '3', drawing: null, look: {} });
  assert.deepEqual(Object.keys(full), wardrobe.map((choice) => choice.key));
  // The card with every answer filled in is the card with none: the answers are the art's own defaults.
  assert.equal(art.self({ face: '3', drawing: null, look: full }), art.self({ face: '3', drawing: null, look: {} }));
  const some = completeLook(art, { face: '3', drawing: null, look: { hair: 'bun', dress: 'robe', tail: 'long', age: 'ancient' } });
  assert.equal(some['hair'], 'bun');
  assert.equal(some['dress'], full['dress'], 'the robe is not in the wardrobe');
  assert.equal(some['age'], full['age']);
  assert.equal(some['tail'], undefined);
  // Whatever is handed over, an answer to every question comes back.
  for (const bad of [null, 7, 'hair=bun', ['hair', 'bun']]) {
    assert.deepEqual(completeLook(art, { face: '3', drawing: null, look: bad } as never), full, JSON.stringify(bad));
  }
  const throwing = { wardrobe: () => wardrobe, self: () => { throw new Error('no pen'); } };
  assert.deepEqual(Object.keys(completeLook(throwing, { face: '3', drawing: null, look: {} })), wardrobe.map((choice) => choice.key));
});

// ================================================================ what the form accepts

test('a forename is shown as the game will keep it, and one of which nothing is left is empty, not somebody else\u2019s', () => {
  const engine = createEngine(real);
  assert.equal(forenameKept(engine, 'Marta'), 'Marta');
  assert.equal(forenameKept(engine, '  Anna   Maria  '), 'Anna Maria');
  assert.equal(forenameKept(engine, '{he}<b>Marta</b>'), 'he<b>Marta</b>');
  assert.equal(forenameKept(engine, 'Mar\u0000ta\u001B'), 'Marta');
  assert.equal(forenameKept(engine, 'Wilhelmine Luise Auguste'), 'Wilhelmine Luise');
  assert.equal(forenameKept(engine, 'x'), 'x');
  assert.equal(forenameKept(engine, 'Josef'), 'Josef', 'a player may type the name themselves');
  for (const nothing of ['', '   ', '{}', '}{', '\u0000\u0001', '\t\n']) assert.equal(forenameKept(engine, nothing), '', JSON.stringify(nothing));
  for (const nothing of [null, undefined, 7, {}, ['Marta']]) assert.equal(forenameKept(engine, nothing as never), '');
  assert.equal(forenameRoom(engine), 16);
  // What is shown is what a game keeps.
  for (const typed of ['Marta', '  Anna   Maria  ', '{he}<b>Marta</b>', 'Wilhelmine Luise Auguste', '\u{1F600}'.repeat(30)]) {
    assert.equal(forenameKept(engine, typed), engine.tidy({ forename: typed }).forename, typed);
    assert.doesNotMatch(forenameKept(engine, typed), /[{}]/);
  }
});

test('a surname is reduced to its first letter, as a capital, and one without a letter is empty', () => {
  const engine = createEngine(real);
  assert.equal(letterKept(engine, 'm'), 'M');
  assert.equal(letterKept(engine, 'M'), 'M');
  assert.equal(letterKept(engine, 'bauer'), 'B');
  assert.equal(letterKept(engine, '  3. {von} Bauer'), 'V');
  assert.equal(letterKept(engine, '\u00F6'), '\u00D6');
  assert.equal(letterKept(engine, 'a'), 'A');
  assert.equal(letterKept(engine, 'b'), 'B');
  assert.equal(letterKept(engine, 'k'), 'K', 'the letter may be typed');
  for (const nothing of ['', ' ', '.', '123', '{}', '<>']) assert.equal(letterKept(engine, nothing), '', JSON.stringify(nothing));
  for (const nothing of [null, undefined, 5, {}]) assert.equal(letterKept(engine, nothing as never), '');
});

test('validation: an empty forename and a missing letter are refused in words, in the order of the form; the rest is taken', () => {
  const engine = createEngine(real);
  const typed = { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' as const };
  assert.deepEqual(refusals(engine, typed), []);
  assert.deepEqual(refusals(engine, { ...typed, forename: '   ' }), [{ field: 'forename', message: 'A forename is required.' }]);
  assert.deepEqual(refusals(engine, { ...typed, forename: '{}' }), [{ field: 'forename', message: 'A forename is required.' }]);
  assert.deepEqual(refusals(engine, { ...typed, letter: '7' }), [{ field: 'letter', message: 'A letter is required.' }]);
  assert.deepEqual(
    refusals(engine, { ...typed, forename: '', letter: '' }).map((refusal) => refusal.field),
    ['forename', 'letter'],
  );
  assert.equal(particularsOf(engine, { ...typed, forename: '' }), null);
  assert.equal(particularsOf(engine, { ...typed, letter: '?' }), null);
  assert.deepEqual(particularsOf(engine, typed), { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' });
  assert.deepEqual(particularsOf(engine, { forename: ' {Robin} ', letter: 'tannert', address: 'doktor', pronouns: 'they' }), { forename: 'Robin', letter: 'T', address: 'doktor', pronouns: 'they' });
  // What the form shows is what is printed.
  assert.equal(engine.tell(FIRST_SENTENCE, typed), 'Somebody must have slandered Marta M., because one morning, without her having done anything wrong, she was arrested.');
  assert.equal(engine.tell(FIRST_SENTENCE, { forename: 'Robin', letter: 'T', address: 'doktor', pronouns: 'they' }), 'Somebody must have slandered Robin T., because one morning, without their having done anything wrong, T. was arrested.');
  assert.equal(whose(engine, typed), 'Marta M.');
  assert.equal(real.nodes[real.start]?.ops.some((op) => op.op === 'line' && op.text === FIRST_SENTENCE), true, 'the sentence is the script\u2019s own first');
});

// ================================================================ the words of the third leaf

test('the rules of the third leaf are read from the script and said in words', () => {
  assert.deepEqual(rulesText(real), [
    'Seven points are to be placed on the three groups of voices: no fewer than one and no more than four on each.',
    'A voice that can be taught begins at the score of its group, and can be taught two further, never beyond six.',
  ]);
  assert.equal(signatureText(real), 'One voice is singled out. It begins one higher and can be taught one further.');
  const other = makeStory({ rules: { maxRating: 9 }, creation: { points: 1, lowest: 0, highest: 12, reach: 0, signature: 2 }, nodes: { 'a.begin': [exit()] } });
  assert.deepEqual(rulesText(other), [
    'One point is to be placed on the two groups of voices: no more than twelve on each.',
    'A voice that can be taught begins at the score of its group, and can be taught no further, never beyond nine.',
  ]);
  assert.equal(signatureText(other), 'One voice is singled out. It begins two higher and can be taught two further.');
  assert.equal(signatureText(makeStory({ creation: { points: 2, lowest: 1, highest: 1, reach: 1, signature: 0 }, nodes: { 'a.begin': [exit()] } })), 'One voice is singled out.');
  assert.deepEqual(rulesText(makeStory({ nodes: { 'a.begin': [exit()] } })), []);
  assert.equal(leftText(real, 0), 'Points left to place: none.');
  assert.equal(leftText(real, 1), 'Points left to place: one.');
  assert.equal(leftText(real, 4), 'Points left to place: four.');
  assert.equal(leftText(real, -2), 'Points placed beyond the seven: two.');
  assert.equal(scoreText('The Bank', 1), 'The Bank: one point.');
  assert.equal(scoreText('The Bank', 3), 'The Bank: three points.');
});

test('a disposition is known for the ready-made one it is, or for the accused\u2019s own', () => {
  for (const ready of Object.values(real.dispositions)) {
    assert.equal(readyMadeFor(real, ready), ready.id);
    assert.equal(readyMadeFor(real, plainDisposition(real, ready)), ready.id);
    assert.equal(readyMadeFor(real, { scores: ready.scores, signature: null }), null, 'another voice singled out makes it their own');
  }
  assert.equal(readyMadeFor(real, { scores: { bank: 3, lodging: 2, attic: 2 }, signature: 'ledger' }), null);
  assert.deepEqual(plainDisposition(real, { scores: { bank: 3, cellar: 9 }, signature: 'ledger' }), { scores: { bank: 3, lodging: 0, attic: 0 }, signature: 'ledger' });
});

// ================================================================ remembering

const MARTA: Made = {
  who: { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she', appearance: { face: '7', drawing: null, look: { hair: 'bun', dress: 'blouse' } } },
  disposition: { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nightshirt' },
};

function recalled(engine: Engine, record: unknown, office: Made): Made | null {
  return recall(memory({ [ACCUSED_SLOT]: typeof record === 'string' ? record : JSON.stringify(record) }), engine, office);
}

test('remembering: what was made comes back as it was made', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 1);
  const store = memory();
  assert.equal(recall(store, engine, office), null, 'nobody has been made on this device');
  remember(store, MARTA);
  assert.deepEqual(recall(store, engine, office), MARTA);
  // And the office's own entries too, whatever they are.
  for (const seed of [2, 3, 4]) {
    const made = enterSomebody(engine, wardrobe, seed);
    remember(store, made);
    assert.deepEqual(recall(store, engine, office), made);
  }
  // A store that cannot be read remembers nobody.
  const broken: SaveStore = { read: () => { throw new Error('no storage'); }, write: () => false, remove: () => undefined };
  assert.equal(recall(broken, engine, office), null);
});

test('remembering: rubbish is nobody, and nobody is ever the script\u2019s own protagonist', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 1);
  const rubbish: unknown[] = [
    '',
    'not json',
    '{',
    'null',
    '7',
    '"Marta"',
    '[]',
    '[{"who":{"forename":"Marta","letter":"M"}}]',
    '{}',
    '{"who":null}',
    '{"who":"Marta M."}',
    '{"who":[]}',
    { who: {} },
    { who: { forename: 'Marta' } },
    { who: { letter: 'M' } },
    { who: { forename: '', letter: 'M' } },
    { who: { forename: '   ', letter: 'M' } },
    { who: { forename: '{}', letter: 'M' } },
    { who: { forename: 'Marta', letter: '' } },
    { who: { forename: 'Marta', letter: '9' } },
    { who: { forename: 7, letter: 'M' } },
    { who: { forename: ['Marta'], letter: 'M' } },
    { who: { forename: { toString: 'Marta' }, letter: 'M' } },
    { forename: 'Marta', letter: 'M' },
    '{"who":{"__proto__":{"forename":"Marta","letter":"M"}}}',
    `{"who":{"forename":"Marta","letter":"M"},"pad":"${'x'.repeat(30_000)}"}`,
  ];
  for (const record of rubbish) {
    assert.equal(recalled(engine, record, office), null, typeof record === 'string' ? record.slice(0, 60) : JSON.stringify(record));
  }
});

test('remembering: a doctored record is tidied, and what cannot be used in it is the office\u2019s instead', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 1);
  // The name is cleaned as the game would clean it; a form of address and pronouns the script has not are its own.
  const doctored = recalled(
    engine,
    { who: { forename: '  {Mar}ta\u0000  von  Wilhelmine Luise', letter: 'von m', address: 'contessa', pronouns: 'it', appearance: { face: 'NOT A FACE', drawing: '../../etc', look: { hair: 'bun', Hair: 'x', nested: { a: 1 } } } }, disposition: MARTA.disposition },
    office,
  );
  assert.ok(doctored);
  assert.equal(doctored.who.forename, 'Marta von Wilhel');
  assert.equal(doctored.who.letter, 'V');
  assert.equal(doctored.who.address, real.protagonist.address);
  assert.equal(doctored.who.pronouns, real.protagonist.pronouns);
  assert.deepEqual(doctored.who.appearance, office.who.appearance, 'a face that is no face: the office\u2019s head, not the script\u2019s own protagonist\u2019s');
  assert.deepEqual(doctored.disposition, MARTA.disposition);
  assert.deepEqual(engine.tidy(doctored.who), doctored.who);
  assert.doesNotMatch(doctored.who.forename + doctored.who.letter, /[{}\u0000]/);

  // An appearance that can be used is kept, without what the engine would not keep of it.
  const kept = recalled(engine, { who: { ...MARTA.who, appearance: { face: '12', drawing: 'face_03', look: { hair: 'plait', 'bad key': 'x', dress: 'BLOUSE' } } }, disposition: MARTA.disposition }, office);
  assert.deepEqual(kept?.who.appearance, { face: '12', drawing: 'face_03', look: { hair: 'plait' } });

  // A disposition the rules do not allow, or that is no disposition, is the office's.
  const bad: unknown[] = [
    { scores: { bank: 4, lodging: 4, attic: 4 }, signature: 'ledger' },
    { scores: { bank: 1, lodging: 1, attic: 1 }, signature: 'ledger' },
    { scores: { bank: 5, lodging: 1, attic: 1 }, signature: null },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'accused' },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nobody' },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 7 },
    { scores: { bank: 2.5, lodging: 2.5, attic: 2 }, signature: 'ledger' },
    { scores: { bank: '2', lodging: 3, attic: 2 }, signature: 'ledger' },
    { scores: { bank: 2, lodging: 3 }, signature: 'ledger' },
    { scores: [2, 3, 2], signature: 'ledger' },
    { scores: null },
    { signature: 'ledger' },
    'the official',
    null,
    7,
    [],
  ];
  for (const disposition of bad) {
    const made = recalled(engine, { who: MARTA.who, disposition }, office);
    assert.ok(made, JSON.stringify(disposition));
    assert.deepEqual(made.who, MARTA.who);
    assert.deepEqual(made.disposition, office.disposition, JSON.stringify(disposition));
  }
  // Scores for groups the script has not are left out, and the rest stands if the rules allow it.
  const extra = recalled(engine, { who: MARTA.who, disposition: { scores: { bank: 2, lodging: 3, attic: 2, cellar: 40 }, signature: null } }, office);
  assert.deepEqual(extra?.disposition, { scores: { bank: 2, lodging: 3, attic: 2 }, signature: null });
  // Whatever comes back can be played.
  const build = firstBuild(real);
  assert.ok(build);
  for (const made of [doctored, kept, extra]) {
    assert.ok(made?.disposition);
    assert.deepEqual(engine.draft(build, made.disposition).problems, []);
  }
});

test('remembering: an old record, from before there was an appearance or a disposition to keep, gives the name and the office\u2019s rest', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 9);
  const old = recalled(engine, { who: { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' } }, office);
  assert.deepEqual(old, { who: { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she', appearance: office.who.appearance }, disposition: office.disposition });
  // A record with more in it than this version knows is read for what it knows.
  const newer = recalled(engine, { format: 99, who: { ...MARTA.who, title: 'Prokurist', height: 170 }, disposition: { ...MARTA.disposition, temper: 'even' }, notes: ['x'] }, office);
  assert.deepEqual(newer, MARTA);
  // In a story without rules for making a character nothing of a disposition is kept.
  const plain = createEngine(makeStory({ addresses: { herr: ['Herr', 'sir'], fraulein: ['Fr\u00E4ulein', 'Fr\u00E4ulein'] }, nodes: { 'a.begin': [exit()] } }));
  const there = recalled(plain, MARTA, enterSomebody(plain, wardrobe, 1));
  assert.deepEqual(there, { who: MARTA.who, disposition: null });
});

// ================================================================ the store

test('actual acquittal forgets the protagonist too', () => {
  const store = memory({ [SAVE_SLOT]: 'a', [SETTINGS_SLOT]: 'b', [ARCHIVE_SLOT]: 'c', other: 'kept' });
  remember(store, MARTA);
  assert.ok(store.slots.has(ACCUSED_SLOT));
  assert.equal(ACCUSED_SLOT, 'matter-of-k.accused');
  destroyEverything(store);
  assert.deepEqual([...store.slots.keys()], ['other']);
  assert.equal(recall(store, createEngine(real), enterSomebody(createEngine(real), wardrobe, 1)), null);
});

test('the archive records whose file a closed file was, and reads the name as it reads the rest: distrustfully', () => {
  const store = memory();
  addToArchive(store, { id: 'like_a_dog', date: '2026-12-25', leaves: 14, who: 'Marta M.' });
  addToArchive(store, { id: 'protraction', date: '2026-12-26', leaves: 3 });
  assert.deepEqual(loadArchive(store), [
    { id: 'like_a_dog', date: '2026-12-25', leaves: 14, who: 'Marta M.' },
    { id: 'protraction', date: '2026-12-26', leaves: 3 },
  ]);
  // Entries from before the accused had a name have none, and show none.
  store.write(ARCHIVE_SLOT, JSON.stringify([{ id: 'like_a_dog', date: '2026-11-30', leaves: 9 }]));
  assert.equal(loadArchive(store)[0]?.who, undefined);
  assert.equal(Object.hasOwn(loadArchive(store)[0] ?? {}, 'who'), false);
  const read = (who: unknown): string | undefined => {
    store.write(ARCHIVE_SLOT, JSON.stringify([{ id: 'like_a_dog', date: '2026-11-30', leaves: 9, who }]));
    return loadArchive(store)[0]?.who;
  };
  assert.equal(read('Robin T.'), 'Robin T.');
  assert.equal(read('  Marta \n\t M.  '), 'Marta M.');
  assert.equal(read('{Josef} {K}.'), 'Josef K .', 'no brace is kept');
  assert.equal(read('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>', 'kept as text: the page writes it as text');
  assert.equal(Array.from(read('M'.repeat(500)) ?? '').length, 40);
  for (const nothing of ['', '   ', '{}', 7, null, {}, ['Marta M.'], true]) assert.equal(read(nothing), undefined, JSON.stringify(nothing));
});
