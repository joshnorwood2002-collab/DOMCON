// Checks the words and small sums of the interface: the names of the
// difficulties, the stamps, what a notice says and which are kept quiet, and
// which pictures turn dark at which stage.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { CheckDef, CheckResult, Story } from '../contracts.ts';
import { successChance } from '../engine/rules.ts';
import { loadStoryDir } from '../story/load.ts';
import { parseStory } from '../story/parse.ts';
import { BEYOND_REACH, CountWord, OWN, chanceText, checkKind, checkLine, closeness, countWord, difficultyName, isInverted, modifierText, noticeText, percent, remainingText, seededRandom, stageName, stampWord, voiceName } from './words.ts';

test('a difficulty takes the name of the odd number at or below it', () => {
  assert.equal(difficultyName(0), 'A Formality');
  assert.equal(difficultyName(1), 'A Formality');
  assert.equal(difficultyName(2), 'A Formality');
  assert.equal(difficultyName(3), 'Customary');
  assert.equal(difficultyName(4), 'Customary');
  assert.equal(difficultyName(5), 'Irregular');
  assert.equal(difficultyName(6), 'Irregular');
  assert.equal(difficultyName(7), 'Unheard-of');
  assert.equal(difficultyName(8), 'Unheard-of');
  assert.equal(difficultyName(9), 'Reserved to Higher Officials');
  assert.equal(difficultyName(14), 'Reserved to Higher Officials');
  assert.equal(difficultyName(98), 'Reserved to Higher Officials');
});

test('the difficulty that cannot be reached has a name of its own', () => {
  assert.equal(BEYOND_REACH, 99, 'the number a script writes for a check that is not meant to be passable');
  assert.equal(difficultyName(99), 'Reserved to the Highest Court');
  assert.notEqual(difficultyName(99), difficultyName(9), 'it is not taken for one that luck can pass');
});

test('a chance of nothing is said in a word as well as in a figure; any other chance is a per cent', () => {
  assert.equal(chanceText(0), 'nil (0%)');
  assert.notEqual(chanceText(0), '0%', 'never "0%" alone');
  assert.equal(chanceText(1 / 36), '3%');
  assert.equal(chanceText(0.001), '1%', 'a small chance is not nil');
  assert.equal(chanceText(15 / 36), '42%');
  assert.equal(chanceText(1), '100%');
});

test('a chance is a whole per cent, and only a certain one reads 0% or 100%', () => {
  assert.equal(percent(0), '0%');
  assert.equal(percent(1), '100%');
  assert.equal(percent(15 / 36), '42%');
  assert.equal(percent(1 / 36), '3%');
  assert.equal(percent(35 / 36), '97%');
  assert.equal(percent(0.001), '1%');
  assert.equal(percent(0.999), '99%');
});

const result = (over: Partial<CheckResult>): CheckResult => ({
  key: 'n#c1',
  voice: 'ledger',
  title: 't',
  difficulty: 3,
  dice: [1, 1],
  rating: 2,
  mods: [],
  total: 3,
  against: 4,
  success: false,
  matched: true,
  final: false,
  forced: false,
  ...over,
});

test('the stamps: granted, refused for a Hearing or a roll nobody asked for, adjourned for an Application', () => {
  assert.equal(stampWord(result({ success: true })), 'GRANTED');
  assert.equal(stampWord(result({ success: true, final: true })), 'GRANTED');
  assert.equal(stampWord(result({})), 'ADJOURNED');
  assert.equal(stampWord(result({ final: true })), 'REFUSED');
  assert.equal(stampWord(result({ forced: true })), 'REFUSED');
  assert.equal(checkKind({ final: false }), 'APPLICATION');
  assert.equal(checkKind({ final: true }), 'HEARING');
  assert.equal(checkKind({ final: false, forced: true }), 'HEARING');
});

test('the five stages have their names', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(stageName), ['Arrest', 'Examination', 'In the Offices', 'Passed Upward', 'The Verdict Forming']);
  assert.equal(stageName(0), 'Arrest');
  assert.equal(stageName(9), 'The Verdict Forming');
});

const story = {
  meters: { breath: { id: 'breath', name: 'Breath', about: '', base: 6 } },
  counters: {
    protest: { id: 'protest', name: 'Protest', about: '', kind: 'conduct' },
    rank: { id: 'rank', name: 'Rank', about: '', kind: 'habit' },
    debts: { id: 'debts', name: 'Debts', about: '', kind: 'hidden' },
    crowns: { id: 'crowns', name: 'Crowns', about: '', kind: 'purse' },
  },
  items: { apple: { id: 'apple', name: 'An apple', about: '', bonus: [] } },
  ideas: { joke: { id: 'joke', name: 'It Is a Joke', prompt: '', endless: false, during: [], result: '', after: [] } },
  tasks: { bank: { id: 'bank', name: 'Go to the bank', about: '' } },
  voices: { ledger: { id: 'ledger', name: 'The Ledger', group: 'bank', about: '', locked: false, unrolled: false } },
} as unknown as Story;

test('notices say what happened, and the accounts of conduct and the bookkeeping say nothing', () => {
  assert.equal(noticeText(story, { kind: 'meter', id: 'breath', delta: -1 }), 'Breath −1');
  assert.equal(noticeText(story, { kind: 'meter', id: 'breath', delta: 2 }), 'Breath +2');
  assert.equal(noticeText(story, { kind: 'item', id: 'apple', gained: true }), 'Pocketed: An apple');
  assert.equal(noticeText(story, { kind: 'item', id: 'apple', gained: false }), 'Gone: An apple');
  assert.equal(noticeText(story, { kind: 'idea', id: 'joke', what: 'offered' }), 'For the Submission: It Is a Joke');
  assert.equal(noticeText(story, { kind: 'idea', id: 'joke', what: 'matured' }), 'Fair-copied: It Is a Joke');
  assert.equal(noticeText(story, { kind: 'point' }), 'A point to place');
  assert.equal(noticeText(story, { kind: 'voice', id: 'ledger', delta: 1, habit: true }), 'THE LEDGER grows from habit');
  assert.equal(noticeText(story, { kind: 'task', id: 'bank', what: 'opened' }), 'To see to: Go to the bank');
  assert.equal(noticeText(story, { kind: 'task', id: 'bank', what: 'done' }), 'Seen to: Go to the bank');
  assert.equal(noticeText(story, { kind: 'counter', id: 'protest', delta: 1 }), null);
  assert.equal(noticeText(story, { kind: 'counter', id: 'rank', delta: 1 }), null);
  assert.equal(noticeText(story, { kind: 'counter', id: 'debts', delta: 1 }), null);
  assert.equal(noticeText(story, { kind: 'counter', id: 'crowns', delta: 3 }), 'Crowns +3');
});

test('names read from the story are printed for the protagonist when a teller is given, and never twice', () => {
  const braced = {
    meters: { breath: { id: 'breath', name: '{His} breath', about: '', base: 6 } },
    counters: { crowns: { id: 'crowns', name: 'Crowns in {his} purse', about: '', kind: 'purse' } },
    items: { card: { id: 'card', name: "{K}.'s card", about: '', bonus: [] } },
    ideas: { joke: { id: 'joke', name: '{He} Is Joking', prompt: '', endless: false, during: [], result: '', after: [] } },
    tasks: { bank: { id: 'bank', name: 'See {his} uncle', about: '' } },
    voices: { ledger: { id: 'ledger', name: '{His} Ledger', group: 'bank', about: '', locked: false, unrolled: false } },
  } as unknown as Story;
  let calls = 0;
  const tell = (text: string): string => {
    calls++;
    return text.replace(/\{His\}/g, 'Her').replace(/\{his\}/g, 'her').replace(/\{He\}/g, 'She').replace(/\{K\}/g, 'M');
  };
  const said = [
    noticeText(braced, { kind: 'meter', id: 'breath', delta: -1 }, tell),
    noticeText(braced, { kind: 'counter', id: 'crowns', delta: 2 }, tell),
    noticeText(braced, { kind: 'item', id: 'card', gained: true }, tell),
    noticeText(braced, { kind: 'idea', id: 'joke', what: 'offered' }, tell),
    noticeText(braced, { kind: 'task', id: 'bank', what: 'opened' }, tell),
    noticeText(braced, { kind: 'voice', id: 'ledger', delta: 1, habit: true }, tell),
    noticeText(braced, { kind: 'voice', id: 'ledger', delta: -1, habit: false }, tell),
    modifierText(braced, { m: 'voice', id: 'ledger', n: -1 }, tell),
    modifierText(braced, { m: 'meter', id: 'breath', n: -1 }, tell),
    voiceName(braced, 'ledger', tell),
  ];
  assert.deepEqual(said, [
    'Her breath −1',
    'Crowns in her purse +2',
    "Pocketed: M.'s card",
    'For the Submission: She Is Joking',
    'To see to: See her uncle',
    'HER LEDGER grows from habit',
    'HER LEDGER −1',
    'Her Ledger −1',
    'Her breath at most −1',
    'HER LEDGER',
  ]);
  assert.equal(calls, said.length, 'each name goes through the teller once');
  for (const line of said) assert.doesNotMatch(line ?? '', /[{}]/);
});

test("the interface's own words for the protagonist are written as the script writes them: in braces, with the stop after the letter", () => {
  for (const [key, text] of Object.entries(OWN)) {
    assert.match(text, /\{[A-Za-z]+\}/, `${key} names the protagonist through a word in braces`);
    assert.doesNotMatch(text.replace(/\{[^{}]*\}/g, ''), /\b(K\.|Josef|Herr|he|him|his|himself|man)\b/i, `${key} says nothing of the protagonist outright`);
    assert.doesNotMatch(text, /\{K\}(?!\.)/, `${key}: the letter is followed by its stop`);
  }
});

test('one more ordinary place is drawn the Court\'s way at each stage, in the order of docs/LOOK.md', () => {
  const dark = (stage: number): string[] => ['corridor', 'hall', 'office', 'bedroom', 'bedroom_night', 'parlour'].filter((plate) => isInverted(plate, stage));
  assert.deepEqual(dark(1), []);
  assert.deepEqual(dark(2), ['corridor']);
  assert.deepEqual(dark(3), ['corridor', 'hall']);
  assert.deepEqual(dark(4), ['corridor', 'hall', 'office']);
  assert.deepEqual(dark(5), ['corridor', 'hall', 'office', 'bedroom', 'bedroom_night']);
  assert.equal(isInverted('constructor', 5), false);
});

test('the air is close only in the Court\'s plates, and closer as Breath goes', () => {
  assert.equal(closeness(false, 0), 0);
  assert.equal(closeness(true, 6), 0);
  assert.equal(closeness(true, 1), 1);
  assert.equal(closeness(true, 0), 1);
  assert.ok(Math.abs(closeness(true, 4) - 0.4) < 1e-9);
  assert.equal(closeness(true, 9), 0);
});

test('the line under a choice that is a check: kind, voice, the difficulty by name, and the chance', () => {
  const check = { voice: 'ledger', difficulty: 5, chance: 15 / 36, final: false, locked: false };
  assert.equal(checkLine(story, check), 'APPLICATION · THE LEDGER · Irregular · 42%');
  assert.equal(checkLine(story, { ...check, final: true }), 'HEARING · THE LEDGER · Irregular · 42%');
  assert.equal(checkLine(story, { ...check, locked: true }), 'APPLICATION · THE LEDGER · Irregular · adjourned');
  // One that luck cannot pass today is still offered, and says so in a word.
  assert.equal(checkLine(story, { ...check, difficulty: 9, chance: 0 }), 'APPLICATION · THE LEDGER · Reserved to Higher Officials · nil (0%)');
  // The one that is not meant to be passable at all.
  assert.equal(checkLine(story, { voice: 'ledger', difficulty: 99, chance: 0, final: true, locked: false }), 'HEARING · THE LEDGER · Reserved to the Highest Court · nil (0%)');
  // The voice's name is printed for the protagonist of the game, as everything read from the script is.
  assert.equal(checkLine(story, check, (text) => text.replace('Ledger', 'Book')), 'APPLICATION · THE BOOK · Irregular · 42%');
});

test("the script's own check that cannot be passed: named for the Highest Court, and nil whatever is brought to it", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const parsed = parseStory(await loadStoryDir(path.join(here, '..', '..', 'story')));
  assert.ok(parsed.story, 'the script compiles');
  const script = parsed.story;
  const beyond: { check: CheckDef; final: boolean }[] = [];
  for (const node of Object.values(script.nodes)) {
    for (const op of node.ops) {
      if (op.op !== 'choice') continue;
      for (const option of op.options) if (option.check && option.check.difficulty >= BEYOND_REACH) beyond.push({ check: option.check, final: option.final === true });
    }
  }
  assert.ok(beyond.length > 0, 'the script has such a check: the application for actual acquittal, at the painter\'s');
  assert.ok(beyond.some(({ check }) => /actual acquittal/.test(check.title)), beyond.map(({ check }) => check.title).join(' | '));
  for (const { check, final } of beyond) {
    // The most that could ever be added to the die: the highest rating a voice can have, and every slip the script lists for this check that helps.
    const most = script.rules.maxRating + check.mods.reduce((sum, mod) => sum + Math.max(0, mod.n), 0);
    const chance = successChance(most, check.difficulty);
    assert.equal(chance, 0, `"${check.title}" cannot be passed`);
    const line = checkLine(script, { voice: check.voice, difficulty: check.difficulty, chance, final, locked: false });
    assert.match(line, / · Reserved to the Highest Court · nil \(0%\)$/, line);
    assert.doesNotMatch(line, / · 0%$/, 'the chance is not "0%" alone');
  }
});

test('the Submission halves and never reaches nothing', () => {
  assert.equal(remainingText(0), 'All of it remains to be written.');
  assert.equal(remainingText(1), 'One half remains to be written.');
  assert.equal(remainingText(2), 'One quarter remains to be written.');
  assert.equal(remainingText(3), 'One eighth remains to be written.');
  assert.equal(remainingText(6), 'One sixty-fourth remains to be written.');
  assert.equal(remainingText(7), 'One part in 128 remains to be written.');
  assert.equal(remainingText(40), 'One part in 1,073,741,824 remains to be written.');
});

test('the interface draws with a steady hand: the same seed, the same numbers', () => {
  const a = seededRandom('die:1');
  const b = seededRandom('die:1');
  const c = seededRandom('die:2');
  const first = [a(), a(), a()];
  assert.deepEqual([b(), b(), b()], first);
  assert.notDeepEqual([c(), c(), c()], first);
  assert.ok(first.every((n) => n >= 0 && n < 1));
});

test('small counts are given in words', () => {
  assert.deepEqual([0, 1, 12, 13, 19, 20, 21, 47, 99].map(countWord), ['no', 'one', 'twelve', 'thirteen', 'nineteen', 'twenty', 'twenty-one', 'forty-seven', 'ninety-nine']);
  assert.equal(countWord(100), '100');
  assert.equal(CountWord(3), 'Three');
});
