// The pure rules: odds, conditions, ratings and meter sizes. These are the
// sums everything else relies on, so they are checked against numbers worked
// out by hand rather than against the code that produces them.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Expr, GameState } from '../contracts.ts';
import { checkOdds, effectiveRating, evalExpr, evalNumber, flagIsSet, meterMax, pencilRoom, ratingParts, specialNumber, stageOf, successChance } from './rules.ts';
import { blankState } from './save.ts';
import { choice, exit, fx, makeStory, opt, say } from './testkit.ts';

// ---------------------------------------------------------------- chances

test('the chance is exact over the 36 ways the two dice can fall', () => {
  // K. passes when his die is ahead of the Court's by at least the difficulty less what he brings.
  // How many of the 36 pairs have his die ahead by at least n (n from -5 to 5):
  const aheadBy: Record<number, number> = { [-5]: 36, [-4]: 35, [-3]: 33, [-2]: 30, [-1]: 26, 0: 21, 1: 15, 2: 10, 3: 6, 4: 3, 5: 1 };
  for (const bonus of [-2, 0, 1, 3, 5, 8]) {
    for (let difficulty = -8; difficulty <= 16; difficulty++) {
      const need = difficulty - bonus;
      const wins = need <= -5 ? 36 : need >= 6 ? 0 : (aheadBy[need] ?? -1);
      assert.equal(successChance(bonus, difficulty), wins / 36, `bonus ${bonus} against ${difficulty}`);
    }
  }
});

test('the table the format prints for its writers is the table the engine plays by', () => {
  // docs/STORY-FORMAT.md, "Checks the player chooses": difficulty against a voice rated 2 to 6, in whole per cent.
  const table: Record<number, number[]> = {
    1: [72, 83, 92, 97, 100],
    3: [42, 58, 72, 83, 92],
    5: [17, 28, 42, 58, 72],
    7: [3, 8, 17, 28, 42],
    9: [0, 0, 3, 8, 17],
  };
  for (const [difficulty, row] of Object.entries(table)) {
    row.forEach((percent, i) => {
      assert.equal(Math.round(successChance(i + 2, Number(difficulty)) * 100), percent, `rated ${i + 2} against ${difficulty}`);
    });
  }
});

test('nothing is automatic: a chance can be exactly 0 and exactly 1', () => {
  assert.equal(successChance(3, 9), 0); // his best, 3 + 6, against its worst, 9 + 1
  assert.equal(successChance(4, 9), 1 / 36); // only his six against its one
  assert.equal(successChance(6, 1), 1); // his worst, 6 + 1, against its best, 1 + 6
  assert.equal(successChance(5, 1), 35 / 36); // only his one against its six fails
  assert.equal(successChance(0, 1000), 0);
  assert.equal(successChance(1000, 0), 1);
  for (let bonus = -20; bonus <= 20; bonus++) {
    for (let difficulty = -20; difficulty <= 20; difficulty++) {
      const chance = successChance(bonus, difficulty);
      assert.ok(chance >= 0 && chance <= 1 && Number.isInteger(Math.round(chance * 36 * 1e6) / 1e6), `bonus ${bonus} against ${difficulty} gave ${chance}`);
      // More rating never hurts, and more difficulty never helps.
      assert.ok(successChance(bonus + 1, difficulty) >= chance && successChance(bonus, difficulty + 1) <= chance);
    }
  }
});

// ---------------------------------------------------------------- a story to ask questions of

const story = makeStory({
  rules: { leavesPerStage: 2, pencilSlots: 2 },
  voices: {
    reason: { group: 'head' },
    pride: { group: 'head' },
    lungs: { group: 'body' },
    accused: { group: 'attic', locked: true, grows: 'leaves / 2' },
    doorkeeper: { group: 'attic', locked: true, unrolled: true, grows: 'doors_untried / 1' },
    habit: { group: 'attic', locked: true, grows: 'visits / 3' },
    scribe: { group: 'attic', locked: true, grows: 'inked / 1' },
    procurist: { group: 'bank', cap: 'standing' },
    orphan: { group: 'bank', cap: 'no_such_meter' },
  },
  meters: { breath: { base: 1, voice: 'lungs' }, nerve: { base: 3 }, standing: { base: 4 }, office: { base: 1, voice: 'procurist' } },
  counters: ['visits', 'money'],
  items: { badge: { bonus: 'pride +1, set wearing_badge' }, flask: { bonus: 'nerve +2, lungs -1' }, apple: { use: 'heal breath 1' } },
  ideas: {
    joke: { during: 'reason -1', after: 'pride +1, nerve +1, set knows_no_joke' },
    account: { endless: true, during: 'reason +1, nerve -1' },
    dread: { during: 'reason -9, nerve -9' },
    rank: { during: 'procurist +2', after: 'procurist -9' },
  },
  tasks: ['find_office'],
  endings: ['walked_out'],
  chapters: { one: 2, two: 11 },
  nodes: { 'a.start': [say('x'), choice(opt('door', [exit()], { door: true }), opt('other', [fx('set y'), exit()])), exit()] },
});

function state(change: (s: GameState) => void = () => {}): GameState {
  const s = blankState(story);
  s.ratings = { reason: 4, pride: 3, lungs: 2, accused: 0, doorkeeper: 0, habit: 0, scribe: 0, procurist: 3, orphan: 3 };
  s.meters = { breath: 3, nerve: 3, standing: 4, office: 4 };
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
    x.ideas['joke'] = { status: 'mulling' };
  });
  assert.equal(evalNumber(story, s, voice('reason')), 3); // 4, less one while the joke is in pencil
  assert.equal(evalNumber(story, s, meter('breath')), 1);
  assert.equal(evalExpr(story, s, cmp(meter('breath'), '<=', num(1))), true);
});

test('seen, has, idea, mulling, task, done', () => {
  const s = state((x) => {
    x.seen['a.start'] = true;
    x.items['apple'] = 2;
    x.ideas['joke'] = { status: 'held' };
    x.ideas['account'] = { status: 'mulling' };
    x.ideas['dread'] = { status: 'offered' };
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
    x.file = [
      { text: 'a', chapter: null },
      { text: 'b', chapter: 'one' },
      { text: 'c', chapter: 'one' },
    ];
    x.doorsSeen = { 'n#o1': true, 'n#o2': true, 'n#o3': true };
    x.doorsTried = { 'n#o2': true };
    x.ideas = { joke: { status: 'held' }, account: { status: 'mulling' }, dread: { status: 'offered' }, rank: { status: 'held' } };
  });
  assert.equal(specialNumber(story, s, 'leaves'), 3);
  assert.equal(specialNumber(story, s, 'stage'), 2); // two leaves to a stage: three leaves are in the second
  assert.equal(specialNumber(story, s, 'doors_tried'), 1);
  assert.equal(specialNumber(story, s, 'doors_untried'), 2);
  assert.equal(specialNumber(story, s, 'month'), 0); // before the first chapter
  s.chapter = 'two';
  assert.equal(specialNumber(story, s, 'month'), 11);
  assert.equal(evalExpr(story, s, cmp(special('month'), '>=', num(11))), true);
  assert.equal(specialNumber(story, s, 'inked'), 2); // in ink only: pencil and offers do not count
  assert.equal(evalExpr(story, s, cmp(special('inked'), '==', num(2))), true);
  assert.equal(specialNumber(story, s, 'no_such_number'), 0);
  // The numbers of the first draft are gone, and read as nothing.
  assert.equal(specialNumber(story, s, 'xp'), 0);
  assert.equal(specialNumber(story, s, 'week'), 0);
});

test('the stage: the first, one more for every so many leaves, and five at the most', () => {
  const leaves = (n: number): GameState =>
    state((x) => {
      x.file = Array.from({ length: n }, (_, i) => ({ text: String(i), chapter: null }));
    });
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 100].map((n) => stageOf(story, leaves(n))),
    [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5],
  );
  const twelve = makeStory({ nodes: { 'a.start': [exit()] } }); // the usual twelve leaves to a stage
  assert.deepEqual(
    [0, 11, 12, 23, 24, 47, 48, 500].map((n) => stageOf(twelve, leaves(n))),
    [1, 1, 2, 2, 3, 4, 5, 5],
  );
  // A story that gives a stage no size has only the first.
  const none = makeStory({ rules: { leavesPerStage: 0 }, nodes: { 'a.start': [exit()] } });
  assert.equal(stageOf(none, leaves(40)), 1);
});

test('room in pencil: paragraphs in pencil count, endless ones among them; ink and offers do not', () => {
  const s = state((x) => {
    x.ideas = { joke: { status: 'held' }, account: { status: 'mulling' }, dread: { status: 'offered' }, rank: { status: 'mulling' } };
  });
  assert.deepEqual(pencilRoom(story, s), { used: 2, total: 2 });
  assert.deepEqual(pencilRoom(story, state()), { used: 0, total: 2 });
});

// ---------------------------------------------------------------- ratings

test('a rating is base, plus growth, plus what ideas and items add', () => {
  const s = state();
  assert.equal(effectiveRating(story, s, 'reason'), 4);
  s.ideas['joke'] = { status: 'mulling' };
  assert.equal(effectiveRating(story, s, 'reason'), 3); // during
  assert.equal(effectiveRating(story, s, 'pride'), 3); // the after-effect does not apply yet
  s.ideas['joke'] = { status: 'held' };
  assert.equal(effectiveRating(story, s, 'reason'), 4); // in ink: what it did in pencil is over
  assert.equal(effectiveRating(story, s, 'pride'), 4); // after
  s.items['badge'] = 1;
  assert.equal(effectiveRating(story, s, 'pride'), 5);
});

test('an offered idea changes nothing, and an endless one applies for as long as it is kept', () => {
  const s = state((x) => {
    x.ideas['joke'] = { status: 'offered' };
    x.ideas['account'] = { status: 'mulling' };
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
  s.doorsSeen = { 'n#o1': true, 'n#o2': true };
  assert.equal(effectiveRating(story, s, 'doorkeeper'), 2);
  s.doorsTried = { 'n#o1': true };
  assert.equal(effectiveRating(story, s, 'doorkeeper'), 1); // a door tried is no longer untried
  s.counters['visits'] = 7;
  assert.equal(effectiveRating(story, s, 'habit'), 2);
  s.ideas['joke'] = { status: 'held' };
  assert.equal(effectiveRating(story, s, 'scribe'), 1); // one paragraph in ink
});

test("a capped voice is never rated above what its meter holds now", () => {
  const s = state();
  assert.equal(effectiveRating(story, s, 'procurist'), 3); // standing 4: the cap does not bite
  s.meters['standing'] = 3;
  assert.equal(effectiveRating(story, s, 'procurist'), 3);
  s.meters['standing'] = 1;
  assert.equal(effectiveRating(story, s, 'procurist'), 1);
  assert.equal(evalNumber(story, s, voice('procurist')), 1);
  s.meters['standing'] = 0;
  assert.equal(effectiveRating(story, s, 'procurist'), 0);
  // The cap is what the meter holds, not what it could hold.
  assert.equal(meterMax(story, s, 'standing'), 4);
  // It comes after everything else: a bonus does not lift a voice over its cap...
  s.meters['standing'] = 4;
  s.ideas['rank'] = { status: 'mulling' };
  assert.equal(effectiveRating(story, s, 'procurist'), 4); // 3 + 2, held at 4
  // ...and a voice already at nothing is not pushed below it.
  s.ideas['rank'] = { status: 'held' };
  assert.equal(effectiveRating(story, s, 'procurist'), 0);
  // A cap that names a meter the story does not have is no cap.
  assert.equal(effectiveRating(story, s, 'orphan'), 3);
});

test("a meter that fills from a capped voice can hold only what the capped rating gives it", () => {
  const s = state();
  assert.equal(meterMax(story, s, 'office'), 4); // 1 + procurist 3
  s.meters['standing'] = 1;
  assert.equal(meterMax(story, s, 'office'), 2); // 1 + procurist held at 1
});

test('the parts of a capped rating still add up, and the cap is named by its meter', () => {
  const s = state((x) => {
    x.meters['standing'] = 2;
    x.ideas['rank'] = { status: 'mulling' };
  });
  assert.deepEqual(ratingParts(story, s, 'procurist'), [
    { reason: 'Base', n: 3 },
    { reason: 'rank', n: 2 },
    { reason: 'No higher than standing', n: -3 },
  ]);
  assert.equal(effectiveRating(story, s, 'procurist'), 2);
  // Below nothing first, then the cap: with nothing left there is nothing for the cap to take.
  s.ideas['rank'] = { status: 'held' };
  const parts = ratingParts(story, s, 'procurist');
  assert.equal(parts.reduce((total, part) => total + part.n, 0), 0);
  assert.equal(parts.some((part) => part.reason.startsWith('No higher')), false);
});

test('a rating never reads below zero, and its parts still add up', () => {
  const s = state((x) => {
    x.ideas['dread'] = { status: 'mulling' };
  });
  assert.equal(effectiveRating(story, s, 'reason'), 0);
  const parts = ratingParts(story, s, 'reason');
  assert.equal(parts.reduce((total, part) => total + part.n, 0), 0);
});

test('ratingParts names where each part comes from', () => {
  const s = state((x) => {
    x.ideas['joke'] = { status: 'held' };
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
  s.ideas['dread'] = { status: 'mulling' };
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
  s.ideas['joke'] = { status: 'mulling' };
  assert.equal(flagIsSet(story, s, 'knows_no_joke'), false);
  s.ideas['joke'] = { status: 'held' };
  assert.equal(flagIsSet(story, s, 'knows_no_joke'), true);
});

// ---------------------------------------------------------------- odds of one check

test('checkOdds lists every modifier and counts only those that apply', () => {
  const s = state((x) => {
    x.flags['dressed'] = true;
  });
  const odds = checkOdds(story, s, {
    key: 'n#c1',
    voice: 'pride',
    difficulty: 5,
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
  assert.equal(odds.chance, successChance(4, 5));
  assert.equal(odds.chance, 15 / 36);
});

test('checkOdds uses the capped rating', () => {
  const s = state((x) => {
    x.meters['standing'] = 1;
  });
  const odds = checkOdds(story, s, { key: 'n#c1', voice: 'procurist', difficulty: 3, title: 'Mention the telephones', mods: [] });
  assert.equal(odds.rating, 1);
  assert.equal(odds.bonus, 1);
  assert.equal(odds.chance, successChance(1, 3));
});
