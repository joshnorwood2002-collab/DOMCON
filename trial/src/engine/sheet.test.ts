// What the player does from the character sheet rather than in the story:
// spending points on voices, taking ideas up and letting them go, buying room
// for them, and using items.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Engine, Story } from '../contracts.ts';
import { createEngine } from './engine.ts';
import { cloneState } from './save.ts';
import type { StorySpec } from './testkit.ts';
import { brief, choice, exit, fx, labels, lines, loop, makeStory, opt, pick, ret, say, use } from './testkit.ts';

function begin(story: Story): Engine {
  const engine = createEngine(story);
  engine.start({ seed: 1, before: [], build: Object.keys(story.builds)[0] ?? 'plain' });
  return engine;
}

/** Asserts that a sheet call says no and leaves everything as it was. */
function declines(engine: Engine, call: () => boolean): void {
  const before = cloneState(engine.state);
  assert.equal(call(), false);
  assert.deepEqual(engine.state, before);
}

// ================================================================ points

const school = (spec: Partial<StorySpec> = {}): Story =>
  makeStory({
    rules: { xpPerPoint: 50, maxRating: 4 },
    voices: { reason: { group: 'head' }, lungs: { group: 'body' }, accused: { group: 'attic', locked: true } },
    meters: { breath: { base: 1, voice: 'lungs' } },
    locations: { 'a.hall': { spots: ['a.learn'] } },
    ...spec,
    nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.learn': [fx('xp 50'), exit()], ...spec.nodes },
  });

test('a point raises a voice by one; no point, a locked voice, an unknown voice and the ceiling all say no', () => {
  const engine = begin(school());
  declines(engine, () => engine.spendPoint('reason')); // nothing to spend
  use(engine, 'a.learn');
  assert.equal(engine.state.points, 1);
  declines(engine, () => engine.spendPoint('accused'));
  declines(engine, () => engine.spendPoint('nobody'));
  declines(engine, () => engine.spendPoint('constructor'));
  assert.equal(engine.spendPoint('reason'), true);
  assert.equal(engine.state.points, 0);
  assert.equal(engine.state.ratings['reason'], 4);
  assert.equal(engine.rating('reason'), 4);
  use(engine, 'a.learn');
  declines(engine, () => engine.spendPoint('reason')); // 4 is the ceiling in this story
  assert.equal(engine.spendPoint('lungs'), true);
});

test("raising a meter's voice makes room in the meter without filling it", () => {
  const engine = begin(school());
  use(engine, 'a.learn');
  assert.equal(engine.meterMax('breath'), 4);
  assert.equal(engine.spendPoint('lungs'), true);
  assert.equal(engine.meterMax('breath'), 5);
  assert.equal(engine.state.meters['breath'], 4);
});

test('a door that comes on offer because of a point spent counts as seen from then', () => {
  const story = school({
    locations: { 'a.hall': { spots: ['a.learn', 'a.hub'] } },
    nodes: { 'a.hub': [choice(opt('[The door]', [loop()], { door: true, if: 'reason >= 4' }), opt('Leave', [exit()]))] },
  });
  const engine = begin(story);
  use(engine, 'a.learn');
  use(engine, 'a.hub');
  assert.deepEqual(engine.state.doorsSeen, {});
  assert.equal(engine.spendPoint('reason'), true);
  assert.deepEqual(labels(engine), ['The door', 'Leave']);
  assert.deepEqual(engine.state.doorsSeen, { 'a.hub#0': true });
});

test('a sheet change that would leave the choice in progress with nothing to pick is refused', () => {
  const story = school({
    locations: { 'a.hall': { spots: ['a.learn', 'a.hub'] } },
    nodes: { 'a.hub': [choice(opt('Say it while you are still unsure', [exit()], { if: 'reason < 4' })), say('too late'), exit()] },
  });
  const engine = begin(story);
  use(engine, 'a.learn');
  use(engine, 'a.hub');
  // Spending the point would take the only option away, and a sheet call cannot run the story on.
  declines(engine, () => engine.spendPoint('reason'));
  assert.deepEqual(labels(engine), ['Say it while you are still unsure']);
  assert.equal(engine.spendPoint('lungs'), true);
});

// ================================================================ ideas

const thinking = (spec: Partial<StorySpec> = {}): Story =>
  makeStory({
    rules: { ideaSlots: 2, maxIdeaSlots: 3, dropCost: 1, xpPerIdea: 15, xpPerPoint: 50, xpPerChapter: 0, secondsPerLine: 20 },
    meters: { nerve: { base: 3 } },
    ideas: {
      joke: { minutes: 1, during: 'reason -1', after: 'reason +1' },
      account: { endless: true, during: 'reason +1, nerve -1' },
      third: { minutes: 10 },
      fourth: { minutes: 10 },
    },
    chapters: { one: 1 },
    locations: { 'a.hall': { spots: ['a.talk', 'a.learn', 'a.turn'] } },
    ...spec,
    nodes: {
      'a.begin': [fx('move a.hall'), fx('offer joke'), fx('offer account'), fx('offer third'), exit()],
      'a.talk': [say('one'), say('two'), say('three'), say('four'), exit()],
      'a.learn': [fx('xp 50'), exit()],
      'a.turn': [fx('chapter one'), exit()],
      ...spec.nodes,
    },
  });

test('an idea taken up is turned over for its minutes of game time, then matures and is held', () => {
  const engine = begin(thinking());
  assert.deepEqual(engine.ideaSlots(), { used: 0, total: 2 });
  assert.equal(engine.takeUpIdea('joke'), true);
  assert.deepEqual(engine.state.ideas['joke'], { status: 'mulling', left: 60 });
  assert.deepEqual(engine.ideaSlots(), { used: 1, total: 2 });
  assert.equal(engine.rating('reason'), 2); // while it is turned over
  // Three lines at twenty seconds are the minute it needs.
  assert.deepEqual(brief(use(engine, 'a.talk')), ['line one', 'line two', 'line three', 'idea joke matured', 'xp 15', 'line four']);
  assert.deepEqual(engine.state.ideas['joke'], { status: 'held', left: 0 });
  assert.equal(engine.rating('reason'), 4); // from the moment it matures
  assert.deepEqual(engine.ideaSlots(), { used: 1, total: 2 });
  assert.deepEqual(engine.ratingParts('reason'), [
    { reason: 'Base', n: 3 },
    { reason: 'joke', n: 1 },
  ]);
});

test('only an idea that has been offered can be taken up, and only once', () => {
  const engine = begin(thinking());
  declines(engine, () => engine.takeUpIdea('fourth')); // exists, never offered
  declines(engine, () => engine.takeUpIdea('nonsense'));
  assert.equal(engine.takeUpIdea('joke'), true);
  declines(engine, () => engine.takeUpIdea('joke'));
});

test('an endless idea is turned over for ever: neither time nor a new chapter matures it', () => {
  const engine = begin(thinking());
  assert.equal(engine.takeUpIdea('account'), true);
  for (let i = 0; i < 20; i++) use(engine, 'a.talk');
  assert.deepEqual(brief(use(engine, 'a.turn')), ['chapter one']);
  assert.deepEqual(engine.state.ideas['account'], { status: 'mulling', left: 0 });
  assert.equal(engine.rating('reason'), 4);
});

test('there is only so much room: ideas turned over and held both take it, and a point buys more up to the limit', () => {
  const engine = begin(thinking());
  assert.equal(engine.takeUpIdea('joke'), true);
  use(engine, 'a.talk'); // joke is now held, and still takes room
  assert.equal(engine.takeUpIdea('account'), true);
  assert.deepEqual(engine.ideaSlots(), { used: 2, total: 2 });
  declines(engine, () => engine.takeUpIdea('third'));
  declines(engine, () => engine.buyIdeaSlot()); // no point to pay with
  use(engine, 'a.learn');
  assert.equal(engine.state.points, 1);
  assert.equal(engine.buyIdeaSlot(), true);
  assert.equal(engine.state.points, 0);
  assert.equal(engine.state.extraSlots, 1);
  assert.deepEqual(engine.ideaSlots(), { used: 2, total: 3 });
  assert.equal(engine.takeUpIdea('third'), true);
  use(engine, 'a.learn');
  declines(engine, () => engine.buyIdeaSlot()); // three is the most this story allows
  assert.equal(engine.state.points, 1);
});

test('an idea being turned over can be put down for nothing and taken up again from the start', () => {
  const engine = begin(thinking());
  engine.takeUpIdea('third');
  use(engine, 'a.talk');
  assert.deepEqual(engine.state.ideas['third'], { status: 'mulling', left: 600 - 80 });
  assert.equal(engine.dropIdea('third'), true);
  assert.deepEqual(engine.state.ideas['third'], { status: 'offered', left: 0 });
  assert.equal(engine.state.points, 0);
  assert.equal(engine.takeUpIdea('third'), true);
  assert.deepEqual(engine.state.ideas['third'], { status: 'mulling', left: 600 });
});

test('letting go of a matured idea costs points, is refused without them, and removes it and what it gave', () => {
  const engine = begin(thinking());
  engine.takeUpIdea('joke');
  use(engine, 'a.talk');
  assert.equal(engine.rating('reason'), 4);
  declines(engine, () => engine.dropIdea('joke')); // nothing to pay with
  use(engine, 'a.learn');
  assert.equal(engine.dropIdea('joke'), true);
  assert.equal(engine.state.points, 0);
  assert.equal(engine.state.ideas['joke'], undefined);
  assert.equal(engine.rating('reason'), 3);
  assert.deepEqual(engine.ideaSlots(), { used: 0, total: 2 });
  declines(engine, () => engine.dropIdea('joke')); // already gone
  declines(engine, () => engine.dropIdea('third')); // merely offered: there is nothing to let go of
  declines(engine, () => engine.dropIdea('nonsense'));
});

test('an idea that lowers what a meter can hold takes the excess with it; letting go gives the room back, not the contents', () => {
  const engine = begin(thinking());
  assert.equal(engine.state.meters['nerve'], 3);
  engine.takeUpIdea('account');
  assert.equal(engine.meterMax('nerve'), 2);
  assert.equal(engine.state.meters['nerve'], 2);
  engine.dropIdea('account');
  assert.equal(engine.meterMax('nerve'), 3);
  assert.equal(engine.state.meters['nerve'], 2);
});

test('ideas can be managed while a choice is waiting, and conditions on them see the change at once', () => {
  const story = thinking({
    locations: { 'a.hall': { spots: ['a.hub'] } },
    nodes: { 'a.hub': [choice(opt('Is it a joke?', [loop()], { if: 'mulling(joke)' }), opt('Leave', [exit()]))] },
  });
  const engine = begin(story);
  use(engine, 'a.hub');
  assert.deepEqual(labels(engine), ['Leave']);
  assert.equal(engine.takeUpIdea('joke'), true);
  assert.deepEqual(labels(engine), ['Is it a joke?', 'Leave']);
});

// ================================================================ items

const pockets = (spec: Partial<StorySpec> = {}): Story =>
  makeStory({
    meters: { breath: { base: 0, voice: 'lungs', zero: 'a.faint' } },
    counters: ['money'],
    items: { apple: { use: 'heal breath 1, add money -2' }, badge: { bonus: 'reason +1' }, bomb: { use: 'hurt breath 9' } },
    locations: { 'a.hall': { enter: [['a.noticed', 'fainted']], spots: ['a.hub', 'a.tired'] } },
    ...spec,
    nodes: {
      'a.begin': [fx('move a.hall'), fx('add money 5'), fx('give apple'), fx('give apple'), fx('give badge'), fx('give badge'), fx('give bomb'), fx('hurt breath 2'), exit()],
      'a.hub': [choice(opt('Wait', [loop()]), opt('Leave', [exit()]))],
      'a.tired': [fx('hurt breath 1'), exit()],
      'a.faint': [say('down'), fx('set fainted'), fx('heal breath 1'), ret()],
      'a.noticed': [say('Somebody noticed.'), exit()],
      ...spec.nodes,
    },
  });

test('using an item applies its effects in order and uses one up', () => {
  const engine = begin(pockets());
  assert.equal(engine.state.meters['breath'], 1);
  assert.deepEqual(brief(engine.useItem('apple')), ['meter breath +1', 'counter money -2', 'item apple lost']);
  assert.equal(engine.state.items['apple'], 1);
  assert.equal(engine.state.meters['breath'], 2);
  engine.useItem('apple');
  assert.equal('apple' in engine.state.items, false);
  assert.throws(() => engine.useItem('apple'), /apple/);
});

test('an item must be carried and must have a use', () => {
  const engine = begin(pockets({ items: { apple: { use: 'heal breath 1' }, badge: {}, bomb: { use: 'hurt breath 9' }, pear: { use: 'heal breath 1' } } }));
  const before = cloneState(engine.state);
  assert.throws(() => engine.useItem('badge'), /badge.*no use/);
  assert.throws(() => engine.useItem('pear'), /pear.*not carrying/);
  assert.throws(() => engine.useItem('nonsense'), /nonsense.*no such item/);
  assert.deepEqual(engine.state, before);
  const fresh = createEngine(pockets());
  assert.throws(() => fresh.useItem('apple'), /apple.*no game has been started/);
});

test("carrying several of the same item applies its bonus once, and losing the last one ends it", () => {
  const story = pockets({
    locations: { 'a.hall': { spots: ['a.lose'] } },
    nodes: { 'a.lose': [fx('take badge'), exit()] },
  });
  const engine = begin(story);
  assert.equal(engine.state.items['badge'], 2);
  assert.equal(engine.rating('reason'), 4);
  use(engine, 'a.lose');
  assert.equal(engine.rating('reason'), 4);
  use(engine, 'a.lose');
  assert.equal(engine.rating('reason'), 3);
});

test('an item can be used while a choice is waiting, and the choice goes on waiting', () => {
  const engine = begin(pockets());
  use(engine, 'a.hub');
  const at = engine.state.at;
  assert.deepEqual(brief(engine.useItem('apple')), ['meter breath +1', 'counter money -2', 'item apple lost']);
  assert.deepEqual(engine.state.at, at);
  assert.deepEqual(labels(engine), ['Wait', 'Leave']);
});

test('an item that empties a meter sets off its ZERO node, and RETURN goes back to what was going on', () => {
  const atChoice = begin(pockets());
  use(atChoice, 'a.hub');
  assert.deepEqual(brief(atChoice.useItem('bomb')), ['meter breath -1', 'item bomb lost', 'line down', 'meter breath +1']);
  assert.deepEqual(atChoice.state.at, { node: 'a.hub', pc: 0 });
  assert.deepEqual(atChoice.state.stack, []);
  assert.equal(atChoice.state.tally.collapses, 1);

  // While looking around there is nothing to go back to, so RETURN leaves K. looking around,
  // which is a moment at which the place may speak.
  const exploring = begin(pockets());
  assert.deepEqual(lines(exploring.useItem('bomb')), ['down', 'Somebody noticed.']);
  assert.equal(exploring.view().mode, 'explore');
});

test('using an item that leaves the choice in progress with nothing to pick lets the story carry on', () => {
  const story = pockets({
    items: { apple: { use: 'set ate' }, badge: {}, bomb: {} },
    nodes: { 'a.hub': [choice(opt('Offer him the apple', [loop()], { if: 'has(apple)' })), say('Your hands are empty.'), exit()] },
  });
  const engine = begin(story);
  use(engine, 'a.hub');
  engine.useItem('apple');
  assert.deepEqual(labels(engine), ['Offer him the apple']);
  assert.deepEqual(brief(engine.useItem('apple')), ['item apple lost', 'line Your hands are empty.']);
  assert.equal(engine.view().mode, 'explore');
});

test('two meters emptied by one item are dealt with one after the other', () => {
  const story = makeStory({
    meters: { breath: { base: 1, zero: 'a.no_breath' }, nerve: { base: 1, zero: 'a.no_nerve' } },
    items: { shock: { use: 'hurt breath 1, hurt nerve 1' } },
    locations: { 'a.hall': { spots: ['a.hub'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), fx('give shock'), exit()],
      'a.hub': [choice(opt('Wait', [loop()]), opt('Leave', [exit()]))],
      'a.no_breath': [say('no breath'), fx('heal breath 1'), ret()],
      'a.no_nerve': [say('no nerve'), fx('heal nerve 1'), ret()],
    },
  });
  const engine = begin(story);
  use(engine, 'a.hub');
  assert.deepEqual(lines(engine.useItem('shock')), ['no breath', 'no nerve']);
  assert.equal(engine.state.tally.collapses, 2);
  assert.deepEqual(engine.state.at, { node: 'a.hub', pc: 0 });
  assert.deepEqual(engine.state.stack, []);
  assert.deepEqual(engine.state.collapsing, {});
  assert.deepEqual(pick(engine, 'Wait').length, 1);
});
