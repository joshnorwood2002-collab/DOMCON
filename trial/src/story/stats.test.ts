// Tests for the statistics: a script small enough to count by hand, and the
// fixture for the totals.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Story } from '../contracts.ts';
import { parseStory } from './parse.ts';
import { formatStats, storyStats } from './stats.ts';

function compile(text: string): Story {
  const { story, diagnostics } = parseStory([{ name: 'counted.docket', text }]);
  assert.deepEqual(diagnostics, []);
  assert.ok(story);
  return story;
}

// The number after each line is the words on it that the player can read.
const COUNTED = `
GROUP head "The Head"
  ABOUT: What thinks.
VOICE reason "Reason" IN head
  ABOUT: Adds things up.
VOICE pride "Pride" IN head
COUNTER defiance "Defiance" CONDUCT
  ABOUT: Saying no.
COUNTER visits
  ABOUT: Bookkeeping only, and never shown.
METER nerve "Nerve" BASE 3
ITEM apple "An apple"
  ABOUT: Bought yesterday.
IDEA joke "A Joke"
  PROMPT: Suppose it is.
  MINUTES: 10
  RESULT: It is not.
CHARACTER clerk "The Clerk"
  ROLE: Information
TASK find "Find it"
ENDING out "Out"
  ABOUT: You left.
CHAPTER two "The Second"
  NUMBER: 2
  WEEK: 2
CHAPTER one "The First"
  NUMBER: 1
  WEEK: 1
  DATE: A Sunday morning
BUILD plain "Plain"
  ABOUT: Nothing special.
  RATINGS: reason 2, pride 1
LOCATION one.room "A room"
  ART room
  ABOUT: Four walls.
  SPOT desk "The desk" -> a.elsewhere
  WAY door "Out again" -> one.room
START -> one.begin
NODE one.begin
  NARRATOR: One two three.
  REASON [3]: Four five.
  FILE: The accused came in.
  CHOICE
    * "Six seven." ONCE
      LOOP
    * CHECK reason 9 [Eight nine ten.] DOOR TAG defiance
      MOD +1 IF has(apple) "Eleven twelve"
      PASS
      FAIL
    * "Go."
      NARRATOR: Thirteen.
  ROLL reason 11 "Stay up"
    MOD -1 IF defiance > 1 "Too loud"
    PASS
    FAIL
  -> a.elsewhere
NODE a.elsewhere
  NARRATOR: Outside every chapter.
  > set told
  IF told
    NARRATOR: Yes.
  EXIT
`;

test('stats: a script counted by hand', () => {
  const stats = storyStats(compile(COUNTED));
  // In nodes: 3 + 2 + 4 lines, 2 + 3 + 1 labels, 2 for the modifier, 1 line, 2 for the roll's title, 2 for its modifier; then 3 + 1 outside the chapters.
  // Elsewhere: group 4, reason 4, pride 1, defiance 3, nerve 1, apple 4, joke 8, clerk 3, find 2, out 3, chapters 2 + 5, build 3, the room 8. The hidden counter is not read by anyone.
  assert.deepEqual(stats.words, { total: 77, inNodes: 26, elsewhere: 51 });
  // Chapters come in the order of their NUMBER, whatever order they were declared in; "other" is last.
  assert.deepEqual(stats.chapters, [
    { id: 'one', name: 'The First', number: 1, nodes: 1, words: 22, lines: 4, options: 3, checks: 2 },
    { id: 'two', name: 'The Second', number: 2, nodes: 0, words: 0, lines: 0, options: 0, checks: 0 },
    { id: 'other', name: 'Outside the chapters', number: null, nodes: 1, words: 4, lines: 2, options: 0, checks: 0 },
  ]);
  assert.deepEqual(stats.counts, {
    nodes: 2,
    locations: 1,
    spots: 1,
    ways: 1,
    lines: 6,
    options: 3,
    doors: 1,
    tagged: 1,
    checks: 2,
    chosenChecks: 1,
    rolls: 1,
    gatedLines: 1,
    fileLines: 1,
    flags: 1,
    characters: 1,
    voices: 2,
    ideas: 1,
    items: 1,
    tasks: 1,
    endings: 1,
  });
  assert.deepEqual(stats.voices, [
    { id: 'reason', name: 'Reason', lines: 1, gatedLines: 1, checks: 2, chosenChecks: 1, rolls: 1, difficulties: [9, 11], easiest: 9, hardest: 11, median: 10 },
    { id: 'pride', name: 'Pride', lines: 0, gatedLines: 0, checks: 0, chosenChecks: 0, rolls: 0, difficulties: [], easiest: null, hardest: null, median: null },
  ]);
  assert.deepEqual(stats.flags, [{ id: 'told', sets: 1, unsets: 0, reads: 1 }]);
  assert.deepEqual(
    stats.longestLines.map((line) => [line.length, line.node, line.speaker, line.text]),
    [
      [22, 'a.elsewhere', 'NARRATOR', 'Outside every chapter.'],
      [20, 'one.begin', 'FILE', 'The accused came in.'],
      [14, 'one.begin', 'NARRATOR', 'One two three.'],
      [10, 'one.begin', 'REASON', 'Four five.'],
      [9, 'one.begin', 'NARRATOR', 'Thirteen.'],
      [4, 'a.elsewhere', 'NARRATOR', 'Yes.'],
    ],
  );
});

test('stats: the fixture', () => {
  const stats = storyStats(compile(readFileSync(new URL('./fixtures/sample.docket', import.meta.url), 'utf8')));
  assert.equal(stats.counts.nodes, 8);
  assert.equal(stats.counts.locations, 2);
  assert.equal(stats.counts.spots, 4);
  assert.equal(stats.counts.ways, 2);
  assert.equal(stats.counts.options, 13);
  assert.equal(stats.counts.doors, 1);
  assert.equal(stats.counts.tagged, 1);
  assert.equal(stats.counts.checks, 3);
  assert.equal(stats.counts.chosenChecks, 2);
  assert.equal(stats.counts.rolls, 1);
  assert.equal(stats.counts.fileLines, 2);
  assert.equal(stats.counts.gatedLines, 4);
  assert.deepEqual(stats.flags.map((flag) => flag.id).sort(), ['before_walked_out', 'clerk_impressed', 'dark', 'door_open', 'knows_no_joke', 'talked_clerk', 'wearing_badge']);
  assert.deepEqual(stats.flags.find((flag) => flag.id === 'dark'), { id: 'dark', sets: 1, unsets: 1, reads: 3 });
  // Its nodes are all "test.something", and "test" is not a chapter.
  assert.deepEqual(stats.chapters.map((chapter) => [chapter.id, chapter.nodes]), [['one', 0], ['two', 0], ['other', 8]]);
  assert.equal(stats.words.inNodes, stats.chapters.reduce((total, chapter) => total + chapter.words, 0));
  assert.equal(stats.words.total, stats.words.inNodes + stats.words.elsewhere);
  assert.deepEqual(stats.voices.map((voice) => [voice.id, voice.lines, voice.gatedLines, voice.difficulties]), [
    ['reason', 1, 1, [12]],
    ['pride', 1, 0, [9]],
    ['lungs', 1, 1, [8]],
    ['accused', 1, 1, []],
    ['doorkeeper', 1, 1, []],
  ]);
  assert.equal(stats.longestLines.length, 10);
  assert.ok(stats.longestLines.every((line, index, all) => index === 0 || (all[index - 1]?.length ?? 0) >= line.length));
});

test('stats: the table is readable', () => {
  const text = formatStats(storyStats(compile(COUNTED)));
  for (const heading of ['WORDS', 'CHAPTERS', 'COUNTS', 'VOICES', 'FLAGS', 'LONGEST LINES']) assert.match(text, new RegExp(`^${heading}$`, 'm'));
  assert.match(text, /^ {2}77 in all: 26 in nodes, 51 in names, descriptions and places$/m);
  assert.match(text, /^ {2}1 {2}one +The First +1 +22 +4 +3 +2$/m);
  assert.match(text, /^ {2}- {2}other +Outside the chapters +1 +4 +2 +0 +0$/m);
  assert.match(text, /^ {2}reason +1 +1 +2 +1 +1 +9 +10 +11 {2}9 11$/m);
  assert.match(text, /^ {2}pride +0 +0 +0 +0 +0 +- +- +- {2}-$/m);
  assert.match(text, /^ {2}told +1 +0 +1$/m);
  assert.match(text, /^ {2}checks 2: 1 chosen, 1 rolled$/m);
  assert.match(text, /^ {5}22 {2}a\.elsewhere {2}NARRATOR {2}Outside every chapter\.$/m);
  // No line of it ends in spaces.
  assert.doesNotMatch(text, / $/m);
});
