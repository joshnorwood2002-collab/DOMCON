// Tests for the typographic conversions: one table of what a writer types and
// what the player must see.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countWords, startsWithQuote, typeset } from './text.ts';

const CASES: readonly (readonly [typed: string, shown: string])[] = [
  // apostrophes
  ["it's", 'it\u2019s'],
  ["the clerks' room", 'the clerks\u2019 room'],
  ["K.'s file", 'K.\u2019s file'],
  ["don't, won't, can't", 'don\u2019t, won\u2019t, can\u2019t'],
  // quotation marks
  ['"word"', '\u201Cword\u201D'],
  ['He said "no" and left.', 'He said \u201Cno\u201D and left.'],
  ["a 'single' pair", 'a \u2018single\u2019 pair'],
  ['("quoted")', '(\u201Cquoted\u201D)'],
  ['["bracketed"]', '[\u201Cbracketed\u201D]'],
  ['"Arrested" is a strong word.', '\u201CArrested\u201D is a strong word.'],
  // nested quotes
  ['"He said \'no\' to me."', '\u201CHe said \u2018no\u2019 to me.\u201D'],
  ['"\'No,\' he said."', '\u201C\u2018No,\u2019 he said.\u201D'],
  ['\'He called it "procedure".\'', '\u2018He called it \u201Cprocedure\u201D.\u2019'],
  ['"It\'s the clerks\' door," he said.', '\u201CIt\u2019s the clerks\u2019 door,\u201D he said.'],
  // dashes
  ['wait--what', 'wait\u2014what'],
  ['wait -- what', 'wait \u2014 what'],
  ['--"word"', '\u2014\u201Cword\u201D'],
  ['he said--"now"--and left', 'he said\u2014\u201Cnow\u201D\u2014and left'],
  ['"But I--"', '\u201CBut I\u2014\u201D'],
  ['"But I--" He stopped.', '\u201CBut I\u2014\u201D He stopped.'],
  ['a well-known door', 'a well-known door'],
  ['the so-called "court"', 'the so-called \u201Ccourt\u201D'],
  // ellipses
  ['Well...', 'Well\u2026'],
  ['"Well..."', '\u201CWell\u2026\u201D'],
  ['...and then nothing.', '\u2026and then nothing.'],
  ['One. Two.', 'One. Two.'],
  // emphasis is left for the interface, and looked through
  ['It is *always* that door.', 'It is *always* that door.'],
  ['*"emphatic"*', '*\u201Cemphatic\u201D*'],
  ['"*always*"', '\u201C*always*\u201D'],
  ["*it's*", '*it\u2019s*'],
  // everything at once
  ['don\'t "do" that--it\'s \'his\'...', 'don\u2019t \u201Cdo\u201D that\u2014it\u2019s \u2018his\u2019\u2026'],
  // nothing to do
  ['', ''],
  ['Plain text, with a comma.', 'Plain text, with a comma.'],
  ['\u201Calready set\u201D \u2014 it\u2019s fine\u2026', '\u201Calready set\u201D \u2014 it\u2019s fine\u2026'],
];

test('typeset: the table of conversions', () => {
  for (const [typed, shown] of CASES) {
    assert.equal(typeset(typed), shown, `typeset(${JSON.stringify(typed)})`);
  }
});

test('typeset: converting twice changes nothing more', () => {
  for (const [typed] of CASES) {
    const once = typeset(typed);
    assert.equal(typeset(once), once, `typeset is not stable on ${JSON.stringify(typed)}`);
  }
});

test('typeset: no straight quote, double hyphen or triple dot survives', () => {
  for (const [typed] of CASES) {
    assert.doesNotMatch(typeset(typed), /["']|--|\.\.\./, `left over in ${JSON.stringify(typed)}`);
  }
});

test('startsWithQuote: straight or typographic, and through emphasis', () => {
  for (const text of ['"Yes?"', "'Yes?'", '\u201CYes?\u201D', '\u2018Yes?\u2019', '*"Yes?"*']) {
    assert.equal(startsWithQuote(text), true, text);
  }
  for (const text of ['Yes?', 'He said "yes".', '*Yes?*', '']) {
    assert.equal(startsWithQuote(text), false, text);
  }
});

test('countWords: counts as a reader would', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('One two three.'), 3);
  assert.equal(countWords('It\u2019s a well-known door \u2014 isn\u2019t it?'), 6);
  assert.equal(countWords('*always* \u201Cthat\u201D door\u2026'), 3);
  assert.equal(countWords('Room 12, at 09:30'), 5);
});
