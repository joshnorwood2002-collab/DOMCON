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

// A script small enough to count by hand. It has two habits that options carry
// and one that none does, two DOOR options, FILE lines in two chapters, an
// UNROLLED voice that only speaks, an idea with an ENTRY and two coincidences.
const COUNTED = `
GROUP head "The Head"
  ABOUT: What thinks.
VOICE reason "Reason" IN head
  ABOUT: Adds things up.
VOICE pride "Pride" IN head
VOICE window "The Window" IN head UNROLLED
COUNTER defiance "Defiance" CONDUCT
  ABOUT: Saying no.
COUNTER rank "Rank" HABIT
  ABOUT: Pulling it.
  FEEDS: defiance
COUNTER haste "Haste" HABIT
COUNTER helper "Helper" HABIT
COUNTER visits
  ABOUT: Bookkeeping only, and never shown.
METER nerve "Nerve" BASE 3
ITEM apple "An apple"
  ABOUT: Bought yesterday.
IDEA joke "A Joke"
  PROMPT: Suppose it is.
  RESULT: It is not.
  ENTRY: The accused joked.
CHARACTER clerk "The Clerk"
  ROLE: Information
TASK find "Find it"
ENDING out "Out"
  ABOUT: You left.
CHAPTER two "The Second"
  NUMBER: 2
  MONTH: 2
CHAPTER one "The First"
  NUMBER: 1
  MONTH: 1
  DATE: A Sunday morning
COINCIDENCE IF told
  TEXT: A door opened.
COINCIDENCE
  TEXT: Somebody coughed.
BUILD plain "Plain"
  ABOUT: Nothing special.
  RATINGS: reason 2, pride 1, window 0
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
    * "Six seven." ONCE TAG haste
      LOOP
    * CHECK reason 3 [Eight nine ten.] DOOR TAG rank
      MOD +1 IF has(apple) "Eleven twelve"
      PASS
        FILE: The accused pulled rank.
      FAIL
    * "Go." DOOR TAG rank
      NARRATOR: Thirteen.
  ROLL reason 5 "Stay up"
    MOD -1 IF defiance > 1 "Too loud"
    PASS
    FAIL
  -> two.next
NODE two.next
  FILE: The accused went on.
  WINDOW: Somebody is watching.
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
  // In nodes, chapter one: 3 + 2 + 4 for the first three lines, 2 + 3 + 1 for the labels, 2 for the check's modifier,
  // 4 for the FILE line under PASS, 1 for "Thirteen.", 2 for the roll's title and 2 for its modifier: 26.
  // Chapter two: 4 + 3. Outside the chapters: 3 + 1.
  // Elsewhere: group 4, reason 4, pride 1, window 2, defiance 3, rank 3, haste 1, helper 1, nerve 1, apple 4,
  // joke 11 (its ENTRY is 3 of them), clerk 3, find 2, out 3, chapters 2 + 5, coincidences 3 + 2, build 3,
  // the room 8. The hidden counter is not read by anyone.
  assert.deepEqual(stats.words, { total: 103, inNodes: 37, elsewhere: 66 });
  // Chapters come in the order of their NUMBER, whatever order they were declared in; "other" is last.
  assert.deepEqual(stats.chapters, [
    { id: 'one', name: 'The First', number: 1, nodes: 1, words: 26, lines: 5, options: 3, checks: 2, fileLines: 2 },
    { id: 'two', name: 'The Second', number: 2, nodes: 1, words: 7, lines: 2, options: 0, checks: 0, fileLines: 1 },
    { id: 'other', name: 'Outside the chapters', number: null, nodes: 1, words: 4, lines: 2, options: 0, checks: 0, fileLines: 0 },
  ]);
  assert.deepEqual(stats.counts, {
    nodes: 3,
    locations: 1,
    spots: 1,
    ways: 1,
    lines: 9,
    options: 3,
    doors: 2,
    tagged: 3,
    checks: 2,
    chosenChecks: 1,
    rolls: 1,
    gatedLines: 1,
    fileLines: 3,
    flags: 1,
    characters: 1,
    voices: 3,
    ideas: 1,
    items: 1,
    tasks: 1,
    endings: 1,
    coincidences: 2,
  });
  assert.deepEqual(stats.voices, [
    { id: 'reason', name: 'Reason', lines: 1, gatedLines: 1, checks: 2, chosenChecks: 1, rolls: 1, difficulties: [3, 5], easiest: 3, hardest: 5, median: 4 },
    { id: 'pride', name: 'Pride', lines: 0, gatedLines: 0, checks: 0, chosenChecks: 0, rolls: 0, difficulties: [], easiest: null, hardest: null, median: null },
    // An UNROLLED voice speaks and is never rolled.
    { id: 'window', name: 'The Window', lines: 1, gatedLines: 0, checks: 0, chosenChecks: 0, rolls: 0, difficulties: [], easiest: null, hardest: null, median: null },
  ]);
  // Every habit, in the order declared: how many options carry it, and a habit no option carries is listed with 0.
  assert.deepEqual(stats.habits, [
    { id: 'rank', name: 'Rank', options: 2 },
    { id: 'haste', name: 'Haste', options: 1 },
    { id: 'helper', name: 'Helper', options: 0 },
  ]);
  // The flag is read by the IF in the node and by the IF of the first coincidence.
  assert.deepEqual(stats.flags, [{ id: 'told', sets: 1, unsets: 0, reads: 2 }]);
  assert.deepEqual(
    stats.longestLines.map((line) => [line.length, line.node, line.speaker, line.text]),
    [
      [24, 'one.begin', 'FILE', 'The accused pulled rank.'],
      [22, 'a.elsewhere', 'NARRATOR', 'Outside every chapter.'],
      [21, 'two.next', 'WINDOW', 'Somebody is watching.'],
      [20, 'one.begin', 'FILE', 'The accused came in.'],
      [20, 'two.next', 'FILE', 'The accused went on.'],
      [14, 'one.begin', 'NARRATOR', 'One two three.'],
      [10, 'one.begin', 'REASON', 'Four five.'],
      [9, 'one.begin', 'NARRATOR', 'Thirteen.'],
      [4, 'a.elsewhere', 'NARRATOR', 'Yes.'],
    ],
  );
});

test('stats: a script with no habits and no coincidences says so with empty lists and zeroes', () => {
  const bare = COUNTED.replace(/^COUNTER \w+ "\w+" HABIT\n(  \w+: .*\n)*/gm, '')
    .replace(/^COINCIDENCE.*\n  TEXT: .*\n/gm, '')
    .replace(/ TAG \w+/g, '');
  const stats = storyStats(compile(bare));
  assert.deepEqual(stats.habits, []);
  assert.equal(stats.counts.coincidences, 0);
  assert.equal(stats.counts.tagged, 0);
  assert.equal(stats.counts.doors, 2);
  // 5 words of habit names and descriptions and 5 of coincidences are gone; nothing in a node has changed.
  assert.deepEqual(stats.words, { total: 93, inNodes: 37, elsewhere: 56 });
  assert.match(formatStats(stats), /^HABITS\n {2}\(none\)$/m);
});

test('stats: the fixture', () => {
  const stats = storyStats(compile(readFileSync(new URL('./fixtures/sample.docket', import.meta.url), 'utf8')));
  assert.equal(stats.counts.nodes, 8);
  assert.equal(stats.counts.locations, 2);
  assert.equal(stats.counts.spots, 4);
  assert.equal(stats.counts.ways, 2);
  assert.equal(stats.counts.options, 14);
  assert.equal(stats.counts.doors, 1);
  assert.equal(stats.counts.tagged, 1);
  assert.equal(stats.counts.checks, 3);
  assert.equal(stats.counts.chosenChecks, 2);
  assert.equal(stats.counts.rolls, 1);
  assert.equal(stats.counts.fileLines, 2);
  assert.equal(stats.counts.gatedLines, 4);
  assert.equal(stats.counts.coincidences, 3);
  // One habit, carried by the one tagged option; the conduct account it feeds is not a habit.
  assert.deepEqual(stats.habits, [{ id: 'rank', name: 'Rank', options: 1 }]);
  assert.deepEqual(stats.flags.map((flag) => flag.id).sort(), ['before_walked_out', 'clerk_impressed', 'dark', 'door_open', 'knows_no_joke', 'talked_clerk', 'wearing_badge']);
  assert.deepEqual(stats.flags.find((flag) => flag.id === 'dark'), { id: 'dark', sets: 1, unsets: 1, reads: 4 });
  // Its nodes are all "test.something", and "test" is not a chapter.
  assert.deepEqual(stats.chapters.map((chapter) => [chapter.id, chapter.nodes, chapter.fileLines]), [['one', 0, 0], ['two', 0, 0], ['other', 8, 2]]);
  assert.equal(stats.words.inNodes, stats.chapters.reduce((total, chapter) => total + chapter.words, 0));
  assert.equal(stats.words.total, stats.words.inNodes + stats.words.elsewhere);
  assert.deepEqual(stats.voices.map((voice) => [voice.id, voice.lines, voice.gatedLines, voice.difficulties]), [
    ['reason', 1, 1, [6]],
    ['pride', 1, 0, [3]],
    ['lungs', 1, 1, [2]],
    ['accused', 1, 1, []],
    ['doorkeeper', 1, 1, []],
  ]);
  assert.equal(stats.longestLines.length, 10);
  assert.ok(stats.longestLines.every((line, index, all) => index === 0 || (all[index - 1]?.length ?? 0) >= line.length));
});

test('stats: the table is readable', () => {
  const text = formatStats(storyStats(compile(COUNTED)));
  for (const heading of ['WORDS', 'CHAPTERS', 'COUNTS', 'VOICES', 'HABITS', 'FLAGS', 'LONGEST LINES']) assert.match(text, new RegExp(`^${heading}$`, 'm'));
  assert.match(text, /^ {2}103 in all: 37 in nodes, 66 in names, descriptions, places and coincidences$/m);
  // The last column of a chapter is its FILE lines.
  assert.match(text, /^ {2}# {2}chapter +name +nodes +words +lines +options +checks +FILE lines$/m);
  assert.match(text, /^ {2}1 {2}one +The First +1 +26 +5 +3 +2 +2$/m);
  assert.match(text, /^ {2}2 {2}two +The Second +1 +7 +2 +0 +0 +1$/m);
  assert.match(text, /^ {2}- {2}other +Outside the chapters +1 +4 +2 +0 +0 +0$/m);
  assert.match(text, /^ {2}lines 9 {3}gated voice lines 1 {3}FILE lines 3$/m);
  assert.match(text, /^ {2}options 3 {3}DOOR options 2 {3}tagged with a habit 3$/m);
  assert.match(text, /^ {2}checks 2: 1 chosen, 1 rolled$/m);
  assert.match(text, / {3}coincidences 2 {3}flags 1$/m);
  assert.match(text, /^ {2}reason +1 +1 +2 +1 +1 +3 +4 +5 {2}3 5$/m);
  assert.match(text, /^ {2}pride +0 +0 +0 +0 +0 +- +- +- {2}-$/m);
  assert.match(text, /^ {2}rank +Rank +2$/m);
  assert.match(text, /^ {2}haste +Haste +1$/m);
  assert.match(text, /^ {2}helper +Helper +0$/m);
  assert.match(text, /^ {2}told +1 +0 +2$/m);
  assert.match(text, /^ {5}24 {2}one\.begin +FILE +The accused pulled rank\.$/m);
  // No line of it ends in spaces.
  assert.doesNotMatch(text, / $/m);
});
