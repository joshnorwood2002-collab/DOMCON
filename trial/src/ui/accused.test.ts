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
  asksForSignature,
  completeLook,
  draughtsmansChoice,
  enterSomebody,
  faceCanBeRead,
  firstBuild,
  forenameEntered,
  forenameKept,
  forenameRoom,
  forgetDraft,
  headNumber,
  headWord,
  keepDraft,
  leftText,
  letterKept,
  numbersFrom,
  particularsOf,
  plainDisposition,
  readyMadeFor,
  recall,
  recallDraft,
  refusals,
  remember,
  rulesText,
  scoreText,
  seedFor,
  signatureText,
  singledOut,
  supposedLook,
  whose,
} from './accused.ts';
import type { FormDraft, Made } from './accused.ts';
import { ACCUSED_SLOT, ARCHIVE_SLOT, DRAFT_SLOT, SAVE_SLOT, SETTINGS_SLOT, addToArchive, createSaveStore, destroyEverything, loadArchive } from './store.ts';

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

test('what the office supposes and the draughtsman decides is always a head in which a face can be read', () => {
  const dark = ['blue', 'graphite'];
  const tally = { all: 0, graphite: 0, pencil: 0, hatch: 0, shadowed: 0 };
  const check = (look: Record<string, string>, what: string): void => {
    // The blue-black wash is never supposed: it is nearly the colour of the ink the face is drawn in.
    assert.notEqual(look['skin'], 'blue', what);
    if (dark.includes(look['skin'] ?? '')) {
      // Under a dark wash: never pencil, never a hatched ground, never eyes that are hollow or in shadow.
      assert.notEqual(look['medium'], 'pencil', what);
      assert.notEqual(look['ground'], 'hatch', what);
      assert.ok(!['hollow', 'shadowed'].includes(look['eyes'] ?? ''), what);
    }
    assert.equal(faceCanBeRead(look), true, what);
    tally.all++;
    if (look['skin'] === 'graphite') tally.graphite++;
    if (look['medium'] === 'pencil') tally.pencil++;
    if (look['ground'] === 'hatch') tally.hatch++;
    if (look['eyes'] === 'shadowed' || look['eyes'] === 'hollow') tally.shadowed++;
  };
  for (const pronouns of ['he', 'she', 'they'] as const) {
    for (let seed = 0; seed < 3000; seed++) {
      check(supposedLook(wardrobe, pronouns, numbersFrom(seed)), `supposed, ${pronouns}, seed ${seed}`);
      check(draughtsmansChoice(wardrobe, ['face_01'], pronouns, numbersFrom(seedFor(7 ^ 0x5bd1e995, seed))).look, `the draughtsman, ${pronouns}, press ${seed}`);
    }
  }
  for (const seed of SEEDS) check(enterSomebody(createEngine(real), wardrobe, seed).who.appearance.look, `the office's entry, seed ${seed}`);
  // Nothing but the smudge is lost: the darker wash that can be read, pencil, hatching and shadowed eyes are all still supposed.
  assert.ok(tally.graphite > tally.all / 40, `${tally.graphite} of ${tally.all} with a graphite wash`);
  assert.ok(tally.pencil > tally.all / 10 && tally.hatch > tally.all / 10 && tally.shadowed > tally.all / 10, JSON.stringify(tally));

  // The rule is about the answers and not about the order of the questions: a wardrobe that asks them the other way round is supposed as carefully.
  const backwards = [...wardrobe].reverse();
  for (let seed = 0; seed < 3000; seed++) check(supposedLook(backwards, 'they', numbersFrom(seed)), `backwards, seed ${seed}`);

  // One number is drawn for each question, whatever comes of it: what is drawn after the look (the disposition) is the same as ever.
  for (let seed = 0; seed < 200; seed++) {
    const next = numbersFrom(seed);
    let drawn = 0;
    supposedLook(wardrobe, 'he', () => {
      drawn++;
      return next();
    });
    assert.equal(drawn, wardrobe.length, `seed ${seed}`);
  }

  // What was reported: blue-black, hatched, in pencil. It is told apart from a face that can be read.
  assert.equal(faceCanBeRead({ skin: 'blue', ground: 'hatch', medium: 'pencil', eyes: 'shadowed' }), false);
  assert.equal(faceCanBeRead({ skin: 'blue', ground: 'none', medium: 'pen', eyes: 'plain' }), false);
  assert.equal(faceCanBeRead({ skin: 'graphite', ground: 'none', medium: 'pencil', eyes: 'plain' }), false);
  assert.equal(faceCanBeRead({ skin: 'graphite', ground: 'hatch', medium: 'pen', eyes: 'plain' }), false);
  assert.equal(faceCanBeRead({ skin: 'graphite', ground: 'red', medium: 'colour', eyes: 'hollow' }), false);
  assert.equal(faceCanBeRead({ skin: 'graphite', ground: 'red', medium: 'colour', eyes: 'staring' }), true);
  assert.equal(faceCanBeRead({ skin: 'violet', ground: 'hatch', medium: 'pencil', eyes: 'shadowed' }), true);
  assert.equal(faceCanBeRead({ skin: 'paper', ground: 'hatch', medium: 'pencil', eyes: 'hollow' }), true);
  assert.equal(faceCanBeRead({}), true);

  // By hand, the accused may still have any of it: the wardrobe offers every answer, and the form and the game keep them.
  const byHand = { skin: 'blue', ground: 'hatch', medium: 'pencil', eyes: 'shadowed' };
  for (const [key, value] of Object.entries(byHand)) assert.ok(wardrobe.find((choice) => choice.key === key)?.values.some((v) => v.value === value), `${key}=${value} is offered`);
  const chosen = completeLook(art, { face: '3', drawing: null, look: byHand });
  for (const [key, value] of Object.entries(byHand)) assert.equal(chosen[key], value);
  assert.deepEqual(createEngine(real).tidy({ forename: 'Marta', letter: 'M', appearance: { face: '3', drawing: null, look: byHand } }).appearance.look, byHand);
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

test('a forename typed without a capital is entered with one for its first letter, and nothing else of it is touched', () => {
  const engine = createEngine(real);
  const entered = (forename: string): string | undefined => particularsOf(engine, { forename, letter: 'x', address: 'fraulein', pronouns: 'she' })?.forename;
  assert.equal(entered('anna maria'), 'Anna maria', 'only the first letter of the whole forename');
  assert.equal(entered('  anna   maria  '), 'Anna maria');
  assert.equal(entered('marta'), 'Marta');
  assert.equal(entered('m'), 'M');
  assert.equal(entered('\u00E9lodie'), '\u00C9lodie');
  assert.equal(entered('e\u0301lodie'), '\u00C9lodie', 'a letter and its accent typed apart are one letter');
  assert.equal(entered('\u0430\u043D\u043D\u0430'), '\u0410\u043D\u043D\u0430', 'a Cyrillic forename');
  assert.equal(entered('\u03C9mega'), '\u03A9mega');
  assert.equal(entered('\u01C6emal'), '\u01C5emal', 'a letter that is two in one has only its first made a capital');
  // A forename with a capital anywhere is the accused's own business.
  for (const meant of ['Anna maria', 'anna Maria', 'ANNA', 'aNNA', 'd\u2019Arcy', 'mcKay', 'Marta']) assert.equal(entered(meant), meant, meant);
  // One that does not begin with a letter that has a capital of its own is left as typed.
  for (const none of ['\u00DFeta', '\u2019t hooft', '7 of nine', '-anna', '\u0645\u0631\u064A\u0645', '\u10D0\u10DC\u10D0', '\u5B89\u5A1C', '\u{1F600}anna']) assert.equal(entered(none), none, none);
  // Sixteen characters stay sixteen, and the game keeps exactly what was entered.
  assert.equal(entered('wilhelmine luise'), 'Wilhelmine luise');
  for (const typed of ['anna maria', 'wilhelmine luise auguste', '\u00E9lodie', '\u00DFeta', '7 of nine', 'anna Maria', 'x']) {
    const kept = forenameEntered(engine, typed);
    assert.equal(engine.tidy({ forename: kept }).forename, kept, typed);
    assert.equal(Array.from(kept).length, Array.from(forenameKept(engine, typed)).length, 'no longer and no shorter than what was typed');
  }
  assert.equal(forenameEntered(engine, ''), '');
  assert.equal(forenameEntered(engine, '{}'), '');
  assert.equal(forenameEntered(engine, 7 as never), '');
  // The field keeps what was typed; only what is entered has the capital.
  assert.equal(forenameKept(engine, 'anna maria'), 'anna maria');
  // The game begins with that same name.
  const build = firstBuild(real);
  assert.ok(build);
  const now = particularsOf(engine, { forename: 'anna maria', letter: 'x', address: 'fraulein', pronouns: 'she' });
  assert.ok(now);
  const game = createEngine(real);
  const events = game.start({ build, seed: 1, before: [], who: game.tidy({ ...now, appearance: { face: '3', drawing: null, look: {} } }) });
  assert.equal(game.state.who.forename, 'Anna maria');
  const first = events.find((event) => event.t === 'line');
  assert.match(first?.t === 'line' ? first.text : '', /^Somebody must have slandered Anna maria X\./);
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
  // (This used to expect `signature: null` back. That was the fault, not the rule: the form says "One voice
  // is singled out", and a record without one opened a game with none. It now comes back with one the form
  // allows; the test after this one says which.)
  const extra = recalled(engine, { who: MARTA.who, disposition: { scores: { bank: 2, lodging: 3, attic: 2, cellar: 40 }, signature: null } }, office);
  assert.deepEqual(extra?.disposition?.scores, { bank: 2, lodging: 3, attic: 2 });
  assert.notEqual(extra?.disposition?.signature, null);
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

test('remembering: a record with no voice singled out comes back with one the form\u2019s own rule allows', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 1);
  const build = firstBuild(real);
  assert.ok(build);
  assert.equal(asksForSignature(real), true);
  const withNone = (scores: Record<string, number>, signature?: null): Made | null => recalled(engine, { who: MARTA.who, disposition: signature === null ? { scores, signature } : { scores } }, office);
  // The first voice that can be taught of the group with the most points; among equals, the script's order.
  assert.deepEqual(withNone({ bank: 2, lodging: 3, attic: 2 }, null)?.disposition, { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nightshirt' });
  assert.deepEqual(withNone({ bank: 2, lodging: 3, attic: 2 })?.disposition, { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nightshirt' }, 'a signature left out is none');
  assert.deepEqual(withNone({ bank: 4, lodging: 2, attic: 1 }, null)?.disposition?.signature, 'procurist');
  assert.deepEqual(withNone({ bank: 1, lodging: 2, attic: 4 }, null)?.disposition?.signature, 'stair');
  assert.deepEqual(withNone({ bank: 3, lodging: 3, attic: 1 }, null)?.disposition?.signature, 'procurist');
  // Always a voice that can be taught, always within the rules, and the same every time.
  for (let bank = 1; bank <= 4; bank++) {
    for (let lodging = 1; lodging <= 4; lodging++) {
      const attic = 7 - bank - lodging;
      if (attic < 1 || attic > 4) continue;
      const made = withNone({ bank, lodging, attic }, null);
      assert.ok(made?.disposition, `${bank}/${lodging}/${attic}`);
      const signature = made.disposition.signature;
      assert.ok(signature !== null && real.voices[signature]?.locked === false, `${bank}/${lodging}/${attic}: ${String(signature)}`);
      assert.deepEqual(engine.draft(build, made.disposition).problems, []);
      assert.deepEqual(withNone({ bank, lodging, attic }, null), made);
    }
  }
  // A voice that was singled out is left alone.
  assert.deepEqual(singledOut(engine, build, { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'window' }), { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'window' });
  // Where no voice can be taught there is none to single out, and the form does not ask for one.
  const locked = createEngine(
    makeStory({
      voices: { ledger: { group: 'bank', locked: true }, manners: { group: 'lodging', locked: true } },
      builds: { clerk: { ledger: 1, manners: 1 } },
      creation: { points: 4, lowest: 1, highest: 3, reach: 2, signature: 1 },
      nodes: { 'a.begin': [exit()] },
    }),
  );
  assert.equal(asksForSignature(locked.story), false);
  assert.deepEqual(singledOut(locked, 'clerk', { scores: { bank: 2, lodging: 2 }, signature: null }), { scores: { bank: 2, lodging: 2 }, signature: null });
  assert.equal(asksForSignature(makeStory({ nodes: { 'a.begin': [exit()] } })), false, 'nor in a story without rules for making a character');
});

// ================================================================ the form half filled in

const DRAFT: FormDraft = {
  typed: { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' },
  appearance: { face: '7', drawing: null, look: { hair: 'bun', dress: 'blouse' } },
  disposition: { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nightshirt' },
  leaf: 2,
  byHand: true,
};

function drafted(engine: Engine, record: unknown, office: Made): FormDraft | null {
  return recallDraft(memory({ [DRAFT_SLOT]: typeof record === 'string' ? record : JSON.stringify(record) }), engine, office);
}

test('a draft of the form comes back as it was left, finished or not, and is gone once it is forgotten', () => {
  const engine = createEngine(real);
  const office = enterSomebody(engine, wardrobe, 1);
  const store = memory();
  assert.equal(recallDraft(store, engine, office), null, 'nothing was left unfinished');
  keepDraft(store, DRAFT);
  assert.deepEqual(recallDraft(store, engine, office), DRAFT);
  assert.deepEqual([...store.slots.keys()], [DRAFT_SLOT], 'it is kept in a slot of its own');
  assert.equal(DRAFT_SLOT, 'matter-of-k.draft');
  assert.equal(recall(store, engine, office), null, 'a draft is not somebody remembered');
  // Unlike a protagonist it need not be complete: no forename yet, no letter, points still to place, nobody singled out.
  const unfinished: FormDraft = {
    typed: { forename: '', letter: '', address: 'doktor', pronouns: 'they' },
    appearance: { face: '12', drawing: 'face_03', look: {} },
    disposition: { scores: { bank: 1, lodging: 1, attic: 1 }, signature: null },
    leaf: 0,
    byHand: false,
  };
  keepDraft(store, unfinished);
  assert.deepEqual(recallDraft(store, engine, office), unfinished);
  // What was typed in small letters is kept as it was typed: the capital belongs to what is entered, not to the field.
  keepDraft(store, { ...DRAFT, typed: { ...DRAFT.typed, forename: 'anna maria' } });
  assert.equal(recallDraft(store, engine, office)?.typed.forename, 'anna maria');
  forgetDraft(store);
  assert.equal(store.slots.size, 0);
  assert.equal(recallDraft(store, engine, office), null);
  // In a story without rules for making a character there is no disposition to keep.
  const plain = createEngine(makeStory({ addresses: { herr: ['Herr', 'sir'], fraulein: ['Fr\u00E4ulein', 'Fr\u00E4ulein'] }, nodes: { 'a.begin': [exit()] } }));
  const there = enterSomebody(plain, wardrobe, 1);
  keepDraft(store, { ...DRAFT, disposition: null });
  assert.deepEqual(recallDraft(store, plain, there), { ...DRAFT, disposition: null });
  // A store that cannot be read has no draft.
  const broken: SaveStore = { read: () => { throw new Error('no storage'); }, write: () => false, remove: () => undefined };
  assert.equal(recallDraft(broken, engine, office), null);
});

test('a draft is read as distrustfully as a record: rubbish is no draft, and a doctored one is tidied, never believed', () => {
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
    '{}',
    '{"typed":null}',
    '{"typed":"Marta M."}',
    '{"typed":[]}',
    { typed: {} },
    { typed: { forename: 'Marta' } },
    { typed: { letter: 'M' } },
    { typed: { forename: 7, letter: 'M' } },
    { typed: { forename: 'Marta', letter: ['M'] } },
    { typed: { forename: { toString: 'Marta' }, letter: 'M' } },
    { who: DRAFT.typed },
    DRAFT.typed,
    '{"typed":{"__proto__":{"forename":"Marta","letter":"M"}}}',
    `{"typed":{"forename":"Marta","letter":"M"},"pad":"${'x'.repeat(30_000)}"}`,
  ];
  for (const record of rubbish) assert.equal(drafted(engine, record, office), null, typeof record === 'string' ? record.slice(0, 60) : JSON.stringify(record));

  // What is typed comes back only as the game would keep it; what the script has not, as the form would have arrived.
  const doctored = drafted(
    engine,
    {
      typed: { forename: '  {Mar}ta\u0000 <img src=x onerror=alert(1)> and more', letter: '<b>von m', address: 'contessa', pronouns: 'it' },
      appearance: { face: '"><script>alert(1)</script>', drawing: '../../etc', look: { hair: 'bun', Hair: 'x', nested: { a: 1 } } },
      disposition: { scores: { bank: 40, lodging: -3, attic: 2 }, signature: 'accused' },
      leaf: 99,
      byHand: 'yes',
    },
    office,
  );
  assert.ok(doctored);
  assert.equal(doctored.typed.forename, 'Marta <img src=x', 'cut to the room there is, and kept as text: the form writes it as text');
  assert.equal(doctored.typed.letter, 'B');
  assert.equal(doctored.typed.address, office.who.address, 'not the script\u2019s own protagonist\u2019s: the one the form would have arrived with');
  assert.equal(doctored.typed.pronouns, office.who.pronouns);
  assert.deepEqual(doctored.appearance, office.who.appearance, 'a face that is no face');
  assert.deepEqual(doctored.disposition, office.disposition, 'a disposition outside the rules');
  assert.equal(doctored.leaf, 0);
  assert.equal(doctored.byHand, false, 'only what is plainly true');
  assert.doesNotMatch(doctored.typed.forename + doctored.typed.letter, /[{}\u0000]/);
  assert.doesNotMatch(JSON.stringify(doctored), /script|onerror=alert\(1\)>|etc/);

  // A forename or a letter of which nothing is left is an empty field, not somebody else's name.
  const emptied = drafted(engine, { ...DRAFT, typed: { ...DRAFT.typed, forename: '{}\u0000', letter: '123' } }, office);
  assert.equal(emptied?.typed.forename, '');
  assert.equal(emptied?.typed.letter, '');
  assert.notEqual(emptied?.typed.forename, real.protagonist.forename);

  // An appearance that can be used is kept, without what the engine would not keep of it.
  const kept = drafted(engine, { ...DRAFT, appearance: { face: '12', drawing: 'face_03', look: { hair: 'plait', 'bad key': 'x', dress: 'BLOUSE' } } }, office);
  assert.deepEqual(kept?.appearance, { face: '12', drawing: 'face_03', look: { hair: 'plait' } });
  for (const appearance of [null, 7, 'a face', [], { look: {} }, { face: 7 }, { face: 'NOT A FACE' }]) {
    assert.deepEqual(drafted(engine, { ...DRAFT, appearance }, office)?.appearance, office.who.appearance, JSON.stringify(appearance));
  }

  // The points need not all be placed, but each group's must be a whole number the rules allow, and the voice one that can be singled out.
  const stand: unknown[] = [
    { scores: { bank: 1, lodging: 1, attic: 1 }, signature: null },
    { scores: { bank: 4, lodging: 4, attic: 4 }, signature: 'ledger' },
    { scores: { bank: 2, lodging: 3, attic: 2 } },
    { scores: { bank: 2, lodging: 3, attic: 2, cellar: 40 }, signature: 'window' },
  ];
  for (const disposition of stand) {
    const given = disposition as { scores: Record<string, number>; signature?: string | null };
    assert.deepEqual(
      drafted(engine, { ...DRAFT, disposition }, office)?.disposition,
      { scores: { bank: given.scores['bank'], lodging: given.scores['lodging'], attic: given.scores['attic'] }, signature: given.signature ?? null },
      JSON.stringify(disposition),
    );
  }
  const bad: unknown[] = [
    { scores: { bank: 5, lodging: 1, attic: 1 }, signature: null },
    { scores: { bank: 0, lodging: 3, attic: 2 }, signature: null },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'accused' },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nobody' },
    { scores: { bank: 2, lodging: 3, attic: 2 }, signature: '__proto__' },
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
  for (const disposition of bad) assert.deepEqual(drafted(engine, { ...DRAFT, disposition }, office)?.disposition, office.disposition, JSON.stringify(disposition));

  // The leaf it was left on: one of the three, or the first.
  for (const [leaf, at] of [[0, 0], [1, 1], [2, 2], [3, 0], [-1, 0], [1.5, 0], ['2', 0], [null, 0], [Number.MAX_SAFE_INTEGER, 0]] as const) {
    assert.equal(drafted(engine, { ...DRAFT, leaf }, office)?.leaf, at, JSON.stringify(leaf));
  }
  for (const byHand of [1, 'true', {}, null, undefined, false]) assert.equal(drafted(engine, { ...DRAFT, byHand }, office)?.byHand, false, JSON.stringify(byHand));
  assert.equal(drafted(engine, { ...DRAFT, byHand: true }, office)?.byHand, true);
  // A draft with more in it than this version knows is read for what it knows.
  assert.deepEqual(drafted(engine, { format: 99, ...DRAFT, typed: { ...DRAFT.typed, title: 'Prokurist' }, notes: ['x'] }, office), DRAFT);
});

// ================================================================ the store

test('actual acquittal forgets the protagonist too, and the form half filled in', () => {
  const store = memory({ [SAVE_SLOT]: 'a', [SETTINGS_SLOT]: 'b', [ARCHIVE_SLOT]: 'c', other: 'kept' });
  remember(store, MARTA);
  keepDraft(store, DRAFT);
  assert.ok(store.slots.has(ACCUSED_SLOT));
  assert.ok(store.slots.has(DRAFT_SLOT));
  assert.equal(ACCUSED_SLOT, 'matter-of-k.accused');
  destroyEverything(store);
  assert.deepEqual([...store.slots.keys()], ['other']);
  assert.equal(recall(store, createEngine(real), enterSomebody(createEngine(real), wardrobe, 1)), null);
  assert.equal(recallDraft(store, createEngine(real), enterSomebody(createEngine(real), wardrobe, 1)), null);
});

test('the draft of the form is kept for the visit only: in the tab\u2019s own storage, never with what is kept between visits', () => {
  /** A storage of the browser's kind, in memory. */
  const fake = (): Storage & { readonly kept: Map<string, string> } => {
    const kept = new Map<string, string>();
    return {
      kept,
      get length() {
        return kept.size;
      },
      clear: () => kept.clear(),
      getItem: (key: string) => kept.get(key) ?? null,
      key: (n: number) => [...kept.keys()][n] ?? null,
      removeItem: (key: string) => void kept.delete(key),
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
  };
  const world = globalThis as { window?: unknown };
  const before = world.window;
  try {
    const forGood = fake();
    const forTheVisit = fake();
    world.window = { localStorage: forGood, sessionStorage: forTheVisit };
    const store = createSaveStore();
    keepDraft(store, DRAFT);
    remember(store, MARTA);
    store.write(SAVE_SLOT, 'a game');
    assert.deepEqual([...forTheVisit.kept.keys()], [DRAFT_SLOT], 'the draft, and nothing else, is in the tab\u2019s storage');
    assert.deepEqual([...forGood.kept.keys()].sort(), [ACCUSED_SLOT, SAVE_SLOT].sort(), 'and it is not in the storage that outlives the tab');
    const engine = createEngine(real);
    const office = enterSomebody(engine, wardrobe, 1);
    // Another store on the same page (the page loaded again in the same tab) reads it back.
    assert.deepEqual(recallDraft(createSaveStore(), engine, office), DRAFT);
    // A new tab has a storage of its own for the visit: no draft there, though what is kept between visits is.
    world.window = { localStorage: forGood, sessionStorage: fake() };
    assert.equal(recallDraft(createSaveStore(), engine, office), null);
    assert.deepEqual(recall(createSaveStore(), engine, office), MARTA);
    // Acquittal destroys it where it is.
    world.window = { localStorage: forGood, sessionStorage: forTheVisit };
    destroyEverything(createSaveStore());
    assert.equal(forTheVisit.kept.size, 0);
    assert.equal(forGood.kept.size, 0);
    // Where the tab's storage cannot be had, the draft lives as long as the page, and still never touches the other storage.
    world.window = {
      localStorage: forGood,
      get sessionStorage(): Storage {
        throw new Error('no storage');
      },
    };
    const inMemory = createSaveStore();
    keepDraft(inMemory, DRAFT);
    assert.deepEqual(recallDraft(inMemory, engine, office), DRAFT);
    assert.equal(forGood.kept.size, 0);
    forgetDraft(inMemory);
    assert.equal(recallDraft(inMemory, engine, office), null);
  } finally {
    if (before === undefined) delete world.window;
    else world.window = before;
  }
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
