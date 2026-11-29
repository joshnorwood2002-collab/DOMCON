// The pure rules: odds, conditions, ratings and meter sizes. These are the
// sums everything else relies on, so they are checked against numbers worked
// out by hand rather than against the code that produces them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Expr, GameState } from '../contracts.ts';
import { checkOdds, effectiveRating, evalExpr, evalNumber, flagIsSet, meterMax, ratingParts, specialNumber, successChance } from './rules.ts';
import { blankState } from './save.ts';
import { choice, exit, fx, makeStory, opt, say } from './testkit.ts';

// ---------------------------------------------------------------- chances

test('the chance table is exact over the 36 rolls', () => {
  // Needing n or more on two dice: how many of the 36 rolls give it.
  const atLeast: Record<number, number> = { 2: 36, 3: 35, 4: 33, 5: 30, 6: 26, 7: 21, 8: 15, 9: 10, 10: 6, 11: 3, 12: 1 };
  for (const bonus of [0, 1, 3, 5, 8]) {
    for (let difficulty = 2; difficulty <= 22; difficulty++) {
      const need = difficulty - bonus;
      // Two ones never pass and two sixes always do, so the count never leaves 1..35.
      const wins = need <= 3 ? 35 : need >= 12 ? 1 : (atLeast[need] ?? 0);
      assert.equal(successChance(bonus, difficulty), wins / 36, `bonus ${bonus} against ${difficulty}`);
    }
  }
});

test('a few chances a writer would look up', () => {
  assert.equal(successChance(3, 10), 21 / 36); // needs 7
  assert.equal(successChance(3, 7), 33 / 36); // needs 4
  assert.equal(successChance(2, 9), 21 / 36); // needs 7
  assert.equal(successChance(0, 12), 1 / 36); // needs 12: only two sixes
  assert.equal(successChance(4, 6), 35 / 36); // needs 2: only two ones fail
  assert.equal(successChance(-2, 6), 15 / 36); // a penalty: needs 8
});

test('the chance is never 0 and never 1: 1/36 and 35/36 are the limits', () => {
  for (let bonus = -50; bonus <= 50; bonus++) {
    for (let difficulty = -20; difficulty <= 60; difficulty++) {
      const chance = successChance(bonus, difficulty);
      assert.ok(chance >= 1 / 36 && chance <= 35 / 36, `bonus ${bonus} against ${difficulty} gave ${chance}`);
    }
  }
  assert.equal(successChance(0, 1000), 1 / 36);
  assert.equal(successChance(1000, 0), 35 / 36);
});

// ---------------------------------------------------------------- a story to ask questions of

const story = makeStory({
  voices: {
    reason: { group: 'head' },
    pride: { group: 'head' },
    lungs: { group: 'body' },
    accused: { group: 'attic', locked: true, grows: 'leaves / 2' },
    doorkeeper: { group: 'attic', locked: true, grows: 'doors_untried / 1' },
    habit: { group: 'attic', locked: true, grows: 'visits / 3' },
  },
  meters: { breath: { base: 1, voice: 'lungs' }, nerve: { base: 3 } },
  counters: ['visits', 'money'],
  items: { badge: { bonus: 'pride +1, set wearing_badge' }, flask: { bonus: 'nerve +2, lungs -1' }, apple: { use: 'heal breath 1' } },
  ideas: {
    joke: { minutes: 10, during: 'reason -1', after: 'pride +1, nerve +1, set knows_no_joke' },
    account: { endless: true, during: 'reason +1, nerve -1' },
    dread: { during: 'reason -9, nerve -9' },
  },
  tasks: ['find_office'],
  endings: ['walked_out'],
  chapters: { one: 2, two: 30 },
  nodes: { 'a.start': [say('x'), choice(opt('door', [exit()], { door: true }), opt('other', [fx('set y'), exit()])), exit()] },
});

function state(change: (s: GameState) => void = () => {}): GameState {
  const s = blankState(story);
  s.ratings = { reason: 4, pride: 3, lungs: 2, accused: 0, doorkeeper: 0, habit: 0 };
  change(s);
  return s;
}

// A terse way to write conditions in these tests without going through the testkit's parser.
const flag = (id: string): Expr => ({ k: 'flag', id });
const num = (v: number): Expr => ({ k: 'num', v });
const voice = (id: string): Expr => ({ k: 'var', kind: 'voice', id });
const meter = (id: string): Expr => ({ k: 'var', kind: 'meter', id });
const counter = (id: string): Expr => ({ k: 'var', kind: 'counter', id });
const special = (id: string): Expr => ({ k: 'var', kind: 'special', id });
const cmp = (a: Expr, op: '<' | '<=' | '>' | '>=' | '==' | '!=', b: Expr): Expr => ({ k: 'cmp', op, a, b });
const fn = (name: 'seen' | 'has' | 'idea' | 'mulling' | 'task' | 'done', arg: string): Expr => ({ k: 'call', fn: name, arg });

// ---------------------------------------------------------------- conditions

test('flags, not, and, or', () => {
  const s = state((x) => {
    x.flags['dark'] = true;
  });
  assert.equal(evalExpr(story, s, flag('dark')), true);
  assert.equal(evalExpr(story, s, flag('light')), false);
  assert.equal(evalExpr(story, s, { k: 'not', e: flag('light') }), true);
  assert.equal(evalExpr(story, s, { k: 'and', a: flag('dark'), b: flag('light') }), false);
  assert.equal(evalExpr(story, s, { k: 'or', a: flag('dark'), b: flag('light') }), true);
});

test('every comparison, on both sides of the line', () => {
  const s = state((x) => {
    x.counters['visits'] = 3;
  });
  const v = counter('visits');
  const cases: [Expr, boolean][] = [
    [cmp(v, '<', num(4)), true],
    [cmp(v, '<', num(3)), false],
    [cmp(v, '<=', num(3)), true],
    [cmp(v, '<=', num(2)), false],
    [cmp(v, '>', num(2)), true],
    [cmp(v, '>', num(3)), false],
    [cmp(v, '>=', num(3)), true],
    [cmp(v, '>=', num(4)), false],
    [cmp(v, '==', num(3)), true],
    [cmp(v, '==', num(2)), false],
    [cmp(v, '!=', num(2)), true],
    [cmp(v, '!=', num(3)), false],
  ];
  for (const [expr, expected] of cases) assert.equal(evalExpr(story, s, expr), expected, JSON.stringify(expr));
});

test('a number on its own holds when it is above zero, and a condition counts as 1 or 0', () => {
  const s = state((x) => {
    x.counters['money'] = 5;
    x.flags['dark'] = true;
  });
  assert.equal(evalExpr(story, s, counter('money')), true);
  assert.equal(evalExpr(story, s, counter('visits')), false);
  assert.equal(evalExpr(story, s, num(0)), false);
  assert.equal(evalExpr(story, s, num(-1)), false);
  assert.equal(evalNumber(story, s, counter('money')), 5);
  assert.equal(evalNumber(story, s, flag('dark')), 1);
  assert.equal(evalNumber(story, s, flag('light')), 0);
  assert.equal(evalNumber(story, s, cmp(counter('money'), '>', num(1))), 1);
});

test('voices read as their effective rating and meters as what they hold now', () => {
  const s = state((x) => {
    x.meters['breath'] = 1;
    x.ideas['joke'] = { status: 'mulling', left: 60 };
  });
  assert.equal(evalNumber(story, s, voice('reason')), 3); // 4, less one while the joke is turned over
  assert.equal(evalNumber(story, s, meter('breath')), 1);
  assert.equal(evalExpr(story, s, cmp(meter('breath'), '<=', num(1))), true);
});

test('seen, has, idea, mulling, task, done', () => {
  const s = state((x) => {
    x.seen['a.start'] = true;
    x.items['apple'] = 2;
    x.ideas['joke'] = { status: 'held', left: 0 };
    x.ideas['account'] = { status: 'mulling', left: 0 };
    x.ideas['dread'] = { status: 'offered', left: 0 };
    x.tasks['find_office'] = 'open';
  });
  assert.equal(evalExpr(story, s, fn('seen', 'a.start')), true);
  assert.equal(evalExpr(story, s, fn('seen', 'a.other')), false);
  assert.equal(evalExpr(story, s, fn('has', 'apple')), true);
  assert.equal(evalExpr(story, s, fn('has', 'badge')), false);
  assert.equal(evalExpr(story, s, fn('idea', 'joke')), true);
  assert.equal(evalExpr(story, s, fn('mulling', 'joke')), false);
  assert.equal(evalExpr(story, s, fn('mulling', 'account')), true);
  assert.equal(evalExpr(story, s, fn('idea', 'account')), false);
  assert.equal(evalExpr(story, s, fn('idea', 'dread')), false);
  assert.equal(evalExpr(story, s, fn('mulling', 'dread')), false);
  assert.equal(evalExpr(story, s, fn('task', 'find_office')), true);
  assert.equal(evalExpr(story, s, fn('done', 'find_office')), false);
  s.tasks['find_office'] = 'done';
  assert.equal(evalExpr(story, s, fn('task', 'find_office')), false);
  assert.equal(evalExpr(story, s, fn('done', 'find_office')), true);
});

test('before_ flags come from the endings of earlier games', () => {
  const s = state((x) => {
    x.before = ['walked_out'];
  });
  assert.equal(flagIsSet(story, s, 'before_walked_out'), true);
  assert.equal(flagIsSet(story, s, 'before_carried_out'), false);
});

test('a name that happens to be a word of the language underneath is still just a name', () => {
  // `constructor` is a legal id. Nothing may read as set, seen or carried because of it.
  const s = state();
  assert.equal(evalExpr(story, s, flag('constructor')), false);
  assert.equal(evalExpr(story, s, fn('seen', 'constructor')), false);
  assert.equal(evalExpr(story, s, fn('has', 'constructor')), false);
  assert.equal(evalExpr(story, s, fn('idea', 'constructor')), false);
  assert.equal(evalNumber(story, s, counter('constructor')), 0);
  assert.equal(effectiveRating(story, s, 'constructor'), 0);
  assert.equal(meterMax(story, s, 'constructor'), 1);
});

// ---------------------------------------------------------------- specials

test('the numbers the engine keeps by itself', () => {
  const s = state((x) => {
    x.xp = 135;
    x.file = [
      { text: 'a', chapter: null },
      { text: 'b', chapter: 'one' },
      { text: 'c', chapter: 'one' },
    ];
    x.doorsSeen = { 'n#0': true, 'n#1': true, 'n#2': true };
    x.doorsTried = { 'n#1': true };
  });
  assert.equal(specialNumber(story, s, 'xp'), 135);
  assert.equal(specialNumber(story, s, 'leaves'), 3);
  assert.equal(specialNumber(story, s, 'doors_tried'), 1);
  assert.equal(specialNumber(story, s, 'doors_untried'), 2);
  assert.equal(specialNumber(story, s, 'week'), 0); // before the first chapter
  s.chapter = 'two';
  assert.equal(specialNumber(story, s, 'week'), 30);
  assert.equal(evalExpr(story, s, cmp(special('week'), '>=', num(30))), true);
  assert.equal(specialNumber(story, s, 'no_such_number'), 0);
});

// ---------------------------------------------------------------- ratings

test('a rating is base, plus growth, plus what ideas and items add', () => {
  const s = state();
  assert.equal(effectiveRating(story, s, 'reason'), 4);
  s.ideas['joke'] = { status: 'mulling', left: 600 };
  assert.equal(effectiveRating(story, s, 'reason'), 3); // during
  assert.equal(effectiveRating(story, s, 'pride'), 3); // the after-effect does not apply yet
  s.ideas['joke'] = { status: 'held', left: 0 };
  assert.equal(effectiveRating(story, s, 'reason'), 4); // during is over
  assert.equal(effectiveRating(story, s, 'pride'), 4); // after
  s.items['badge'] = 1;
  assert.equal(effectiveRating(story, s, 'pride'), 5);
});

test('an offered idea changes nothing, and an endless one applies for as long as it is kept', () => {
  const s = state((x) => {
    x.ideas['joke'] = { status: 'offered', left: 0 };
    x.ideas['account'] = { status: 'mulling', left: 0 };
  });
  assert.equal(effectiveRating(story, s, 'reason'), 5);
  assert.equal(meterMax(story, s, 'nerve'), 2);
});

test('carrying several of the same item applies its bonus once', () => {
  const s = state((x) => {
    x.items['badge'] = 3;
  });
  assert.equal(effectiveRating(story, s, 'pride'), 4);
});

test('voices that grow: one for every so many of a counter or a special', () => {
  const s = state();
  assert.equal(effectiveRating(story, s, 'accused'), 0);
  s.file = [1, 2, 3, 4, 5].map((n) => ({ text: String(n), chapter: null }));
  assert.equal(effectiveRating(story, s, 'accused'), 2); // five leaves, one per two
  s.doorsSeen = { 'n#0': true, 'n#1': true };
  assert.equal(effectiveRating(story, s, 'doorkeeper'), 2);
  s.doorsTried = { 'n#0': true };
  assert.equal(effectiveRating(story, s, 'doorkeeper'), 1); // a door tried is no longer untried
  s.counters['visits'] = 7;
  assert.equal(effectiveRating(story, s, 'habit'), 2);
});

test('a rating never reads below zero, and its parts still add up', () => {
  const s = state((x) => {
    x.ideas['dread'] = { status: 'mulling', left: 60 };
  });
  assert.equal(effectiveRating(story, s, 'reason'), 0);
  const parts = ratingParts(story, s, 'reason');
  assert.equal(parts.reduce((total, part) => total + part.n, 0), 0);
});

test('ratingParts names where each part comes from', () => {
  const s = state((x) => {
    x.ideas['joke'] = { status: 'held', left: 0 };
    x.items['badge'] = 1;
    x.file = [1, 2, 3, 4].map((n) => ({ text: String(n), chapter: null }));
  });
  assert.deepEqual(ratingParts(story, s, 'pride'), [
    { reason: 'Base', n: 3 },
    { reason: 'joke', n: 1 },
    { reason: 'badge', n: 1 },
  ]);
  assert.deepEqual(ratingParts(story, s, 'accused'), [
    { reason: 'Base', n: 0 },
    { reason: 'Leaves in the file', n: 2 },
  ]);
  assert.deepEqual(ratingParts(story, s, 'nobody'), []);
});

// ---------------------------------------------------------------- meters

test("a meter's maximum is its base, its voice's rating and its modifiers, and never below 1", () => {
  const s = state();
  assert.equal(meterMax(story, s, 'breath'), 3); // 1 + lungs 2
  assert.equal(meterMax(story, s, 'nerve'), 3); // no voice
  s.items['flask'] = 1;
  assert.equal(meterMax(story, s, 'nerve'), 5); // nerve +2
  assert.equal(meterMax(story, s, 'breath'), 2); // lungs -1 reaches the meter through the voice
  s.ideas['dread'] = { status: 'mulling', left: 60 };
  assert.equal(meterMax(story, s, 'nerve'), 1); // 3 + 2 - 9, held at 1
});

test('a flag an idea or an item sets reads as set only while it applies, and is never stored', () => {
  const s = state();
  assert.equal(flagIsSet(story, s, 'wearing_badge'), false);
  s.items['badge'] = 1;
  assert.equal(flagIsSet(story, s, 'wearing_badge'), true);
  assert.deepEqual(s.flags, {});
  delete s.items['badge'];
  assert.equal(flagIsSet(story, s, 'wearing_badge'), false);
  s.ideas['joke'] = { status: 'mulling', left: 60 };
  assert.equal(flagIsSet(story, s, 'knows_no_joke'), false);
  s.ideas['joke'] = { status: 'held', left: 0 };
  assert.equal(flagIsSet(story, s, 'knows_no_joke'), true);
});

// ---------------------------------------------------------------- odds of one check

test('checkOdds lists every modifier and counts only those that apply', () => {
  const s = state((x) => {
    x.flags['dressed'] = true;
  });
  const odds = checkOdds(story, s, {
    key: 'n#0',
    voice: 'pride',
    difficulty: 10,
    title: 'Stand up',
    mods: [
      { n: 1, cond: flag('dressed'), reason: 'You are properly dressed' },
      { n: -2, cond: flag('hungry'), reason: 'They have eaten your breakfast' },
    ],
  });
  assert.equal(odds.rating, 3);
  assert.equal(odds.bonus, 4);
  assert.deepEqual(odds.mods, [
    { reason: 'You are properly dressed', n: 1, active: true },
    { reason: 'They have eaten your breakfast', n: -2, active: false },
  ]);
  assert.equal(odds.chance, successChance(4, 10));
});
