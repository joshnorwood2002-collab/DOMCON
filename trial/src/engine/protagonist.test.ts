// The player's own protagonist: that every text is printed for whoever is
// accused, that nothing a player types can do harm, that a character made by
// hand starts as the rules say and can be raised no further than they allow,
// and that a save carries all of it and believes none of it.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Disposition, Engine, GameEvent, Particulars, Protagonist, Pronouns, Story } from '../contracts.ts';
import { parseStory } from '../story/parse.ts';
import { braceIn, castFor, CASTS, playThrough, sweep } from './bot.ts';
import { createEngine } from './engine.ts';
import { meterMax, printText } from './rules.ts';
import { SAVE_FORMAT, loadState, serializeState } from './save.ts';
import { check, choice, end, exit, fx, loop, makeStory, opt, roll, say, says } from './testkit.ts';

// ---------------------------------------------------------------- the people

const ADDRESSES = { herr: ['Herr', 'sir'], frau: ['Frau', 'madam'], doktor: ['Doktor', 'Doktor'] } as const;

function person(pronouns: Pronouns, forename: string, letter: string, address: string): Particulars {
  return { forename, letter, address, pronouns };
}

const JOSEF = person('he', 'Josef', 'K', 'herr');
const ANNA = person('she', 'Anna', 'B', 'frau');
const ROBIN = person('they', 'Robin', 'T', 'doktor');

const plain = (): Story => makeStory({ addresses: ADDRESSES, nodes: { 'a.begin': [exit()] } });

/** The text as each of the three reads it. */
function three(text: string, story: Story = plain()): [string, string, string] {
  return [printText(story, JOSEF, text), printText(story, ANNA, text), printText(story, ROBIN, text)];
}

const linesOf = (events: readonly GameEvent[]): string[] => events.flatMap((e) => (e.t === 'line' ? [e.text] : []));

// ================================================================ printing

test('printing: the name, the letter and the form of address are the protagonist\u2019s own', () => {
  assert.deepEqual(three('{Josef} {K}. was arrested.'), ['Josef K. was arrested.', 'Anna B. was arrested.', 'Robin T. was arrested.']);
  assert.deepEqual(three('Good morning, {Herr} {K}.'), ['Good morning, Herr K.', 'Good morning, Frau B.', 'Good morning, Doktor T.']);
  assert.deepEqual(three('This is {K}.\u2019s room.'), ['This is K.\u2019s room.', 'This is B.\u2019s room.', 'This is T.\u2019s room.']);
  assert.deepEqual(three('{Josef}!'), ['Josef!', 'Anna!', 'Robin!']);
});

test('printing: {sir} is what the form of address says, and {Sir} the same with a capital', () => {
  assert.deepEqual(three('No, {sir}.'), ['No, sir.', 'No, madam.', 'No, Doktor.']);
  assert.deepEqual(three('{Sir}, the file.'), ['Sir, the file.', 'Madam, the file.', 'Doktor, the file.']);
});

test('printing: every pronoun, for he, she and they, small and with a capital', () => {
  const table: Readonly<Record<string, readonly [string, string, string]>> = {
    '{he}': ['he', 'she', 'T.'],
    '{He}': ['He', 'She', 'T.'],
    '{him}': ['him', 'her', 'them'],
    '{Him}': ['Him', 'Her', 'Them'],
    '{his}': ['his', 'her', 'their'],
    '{His}': ['His', 'Her', 'Their'],
    '{hers}': ['his', 'hers', 'theirs'],
    '{Hers}': ['His', 'Hers', 'Theirs'],
    '{himself}': ['himself', 'herself', 'themself'],
    '{Himself}': ['Himself', 'Herself', 'Themself'],
  };
  for (const [token, expected] of Object.entries(table)) {
    assert.deepEqual(three(`a ${token} b`), expected.map((word) => `a ${word} b`), token);
  }
});

test('printing: the letter that stands for "he" brings its own full stop, and only one is ever printed', () => {
  assert.deepEqual(three('{He} got up, and {he} rang.'), ['He got up, and he rang.', 'She got up, and she rang.', 'T. got up, and T. rang.']);
  // The script's own stop follows: for "they" the letter's stop and the sentence's are the same one.
  assert.deepEqual(three('Nobody had asked {him}; it was {he}.'), ['Nobody had asked him; it was he.', 'Nobody had asked her; it was she.', 'Nobody had asked them; it was T.']);
  assert.deepEqual(three('It was {he}. {He} knew.'), ['It was he. He knew.', 'It was she. She knew.', 'It was T. T. knew.']);
  // Any other mark keeps the letter's stop.
  assert.equal(printText(plain(), ROBIN, 'Was it {he}?'), 'Was it T.?');
  assert.equal(printText(plain(), ROBIN, '{he}, of course'), 'T., of course');
});

test('printing: a three-way form prints its part for he, she or they, and a part may be empty', () => {
  assert.deepEqual(three('The {man|woman|person} sat down.'), ['The man sat down.', 'The woman sat down.', 'The person sat down.']);
  assert.deepEqual(three('Yes{, my boy|, my girl|}.'), ['Yes, my boy.', 'Yes, my girl.', 'Yes.']);
  assert.deepEqual(three('{|a|}{||b}{c||}'), ['c', 'a', 'b']);
  assert.deepEqual(three('{was|was|were} late'), ['was late', 'was late', 'were late']);
  // A form with any other number of parts is not one, and stands as it was written.
  assert.deepEqual(three('{a|b} {a|b|c|d}'), ['{a|b} {a|b|c|d}', '{a|b} {a|b|c|d}', '{a|b} {a|b|c|d}']);
});

test('printing: one pass, so a name is never read as script, whatever is in it', () => {
  const story = plain();
  // These have not been through tidy: printing must be safe by itself.
  const braces = person('she', '{he}', '{', 'frau');
  assert.equal(printText(story, braces, '{Josef} {K}. said {he} would.'), '{he} {. said she would.');
  const bars = person('they', 'a|b|c', 'X', 'frau');
  assert.equal(printText(story, bars, '{Josef} met {him}. {{Josef}}'), 'a|b|c met them. {a|b|c}');
  const number = person('he', '{leaves}', 'K', 'herr');
  const engine = createEngine(makeStory({ endings: ['out'], nodes: { 'a.begin': [say('{Josef} has {leaves} leaves.'), end('out')] } }));
  const events = engine.start({ build: 'plain', seed: 1, before: [] });
  assert.deepEqual(linesOf(events), ['Josef has none leaves.']);
  assert.equal(printText(engine.story, number, '{Josef} has {leaves} leaves.', engine.state), '{leaves} has none leaves.');
});

test('printing: what is not one of the words is left as written, and a text without numbers prints none', () => {
  const story = makeStory({ counters: ['defiance'], nodes: { 'a.begin': [exit()] } });
  assert.equal(printText(story, JOSEF, '{her} {HE} {josef} { he } {} } {'), '{her} {HE} {josef} { he } {} } {');
  assert.equal(printText(story, JOSEF, '{defiance} refusals'), '{defiance} refusals');
  assert.equal(printText(story, JOSEF, 'no braces at all'), 'no braces at all');
});

test('printing: a number in a live text is still printed, and begins a sentence after the letter\u2019s stop as after any other', () => {
  const story = makeStory({
    addresses: ADDRESSES,
    counters: ['defiance'],
    endings: ['out'],
    nodes: { 'a.begin': [fx('add defiance 3'), say('{K}. had refused {defiance} times. {defiance} times! {he} counted: {defiance:figures}.'), end('out')] },
  });
  const engine = createEngine(story);
  assert.deepEqual(linesOf(engine.start({ build: 'plain', seed: 1, before: [] })), ['K. had refused three times. Three times! he counted: 3.']);
  const other = createEngine(story);
  const events = other.start({ build: 'plain', seed: 1, before: [], who: { ...ROBIN, appearance: story.protagonist.appearance } });
  assert.deepEqual(linesOf(events), ['T. had refused three times. Three times! T. counted: 3.']);
});

test('printing: somebody whose form of address the story no longer has is addressed as its own protagonist is', () => {
  const story = plain();
  assert.equal(printText(story, person('she', 'Anna', 'B', 'contessa'), '{Herr} {K}., {sir}'), 'Herr B., sir');
});

// ================================================================ every text of a game

function everywhere(): Story {
  return makeStory({
    addresses: ADDRESSES,
    voices: { reason: { group: 'head' } },
    characters: ['clerk'],
    endings: ['out'],
    chapters: { one: 1 },
    ideas: { joke: { entry: '{K}. held that {he} was the butt of it.' } },
    coincidences: ['Somebody called for {Herr} {K}. on the stairs.'],
    locations: {
      'a.hall': {
        spots: [{ node: 'a.desk', label: '{K}.\u2019s desk', anchor: 'desk' }],
        ways: [{ to: 'a.hall', label: 'Back to where {he} began', anchor: 'door' }],
      },
    },
    nodes: {
      'a.begin': [
        fx('chapter one'),
        fx('move a.hall'),
        says('clerk', '{Herr} {K}.? You are {Josef} {K}.?'),
        says('file', 'The accused gave {his} name as {Josef} {K}.'),
        says('reason', 'They know {him}.'),
        choice(
          opt('I am {he}.', [say('{He} said so.')]),
          opt('[Show them {his} papers.]', [say('{He} showed them.')]),
          check('Insist that {he} is {himself}', 'reason', 2, { mods: [[1, 'leaves >= 0', 'It is {his} own name']], pass: [say('Granted, {sir}.')], fail: [say('Refused, {sir}.')] }),
        ),
        roll('reason', 2, 'Does {he} keep {his} head?', { pass: [say('{He} does.')], fail: [say('{He} does not.')] }),
        fx('offer joke'),
        exit(),
      ],
      'a.desk': [say('The desk is {hers}.'), end('out')],
    },
  });
}

/** Plays the story above to its end, picking the option with this number, and returns everything the player was shown. */
function shown(who: Particulars | null, pick: number): { texts: string[]; engine: Engine } {
  const story = everywhere();
  const engine = createEngine(story);
  const texts: string[] = [];
  const read = (value: unknown): void => {
    if (typeof value === 'string') texts.push(value);
    else if (typeof value === 'object' && value !== null) for (const part of Object.values(value)) read(part);
  };
  read(engine.start({ build: 'plain', seed: 7, before: [], ...(who ? { who: { ...who, appearance: story.protagonist.appearance } } : {}) }));
  read(engine.view());
  const view = engine.view();
  assert.equal(view.mode, 'choice');
  const key = view.mode === 'choice' ? view.options[pick]?.key : undefined;
  assert.ok(key);
  read(engine.choose(key));
  assert.ok(engine.takeUpIdea('joke'));
  read(engine.view());
  const place = engine.view();
  assert.equal(place.mode, 'explore');
  if (place.mode === 'explore') {
    read(engine.travel(place.place.ways[0]?.key ?? ''));
    read(engine.interact(place.place.spots[0]?.key ?? ''));
  }
  read(engine.state.file);
  return { texts, engine };
}

test('every text of a game is printed for its protagonist: lines, echoes, labels, titles, reasons, places and the file', () => {
  for (const pick of [0, 1, 2]) {
    const own = shown(null, pick).texts;
    const anna = shown(ANNA, pick).texts;
    const robin = shown(ROBIN, pick).texts;
    for (const texts of [own, anna, robin]) assert.equal(braceIn(texts), null, `nothing is left in braces (option ${pick})`);
    assert.ok(own.includes('Herr K.? You are Josef K.?'));
    assert.ok(anna.includes('Frau B.? You are Anna B.?'));
    assert.ok(robin.includes('Doktor T.? You are Robin T.?'));
    assert.ok(anna.includes('The accused gave her name as Anna B.'), 'a line of the file');
    assert.ok(robin.includes('They know them.'), 'a line of a voice');
    assert.ok(anna.includes('I am she.') && robin.includes('I am T.'), 'an option, and the stop it ends with');
    assert.ok(anna.includes('Show them her papers.'));
    assert.ok(anna.includes('Insist that she is herself') && robin.includes('Insist that T. is themself'), 'the title of a check');
    assert.ok(anna.includes('It is her own name') && robin.includes('It is their own name'), 'the reason of a MOD');
    assert.ok(anna.includes('Does she keep her head?'), 'the title of a ROLL');
    assert.ok(anna.includes('B.\u2019s desk') && robin.includes('T.\u2019s desk'), 'the label of a SPOT');
    assert.ok(anna.includes('Back to where she began') && robin.includes('Back to where T. began'), 'the label of a WAY');
    assert.ok(anna.includes('The desk is hers.') && own.includes('The desk is his.'));
  }
});

test('the paragraph\u2019s entry in the file and a coincidence are printed for the protagonist too', () => {
  const story = makeStory({
    addresses: ADDRESSES,
    rules: { pencilSlots: 1 },
    ideas: { joke: { entry: '{K}. held that {he} was the butt of it.' } },
    coincidences: ['Somebody called for {Herr} {K}. on the stairs.'],
    nodes: { 'a.begin': [fx('offer joke'), choice(opt('Wait', [fx('faircopy'), loop()]), opt('Try', [roll('reason', 3, 'A try'), loop()]))] },
  });
  const engine = createEngine(story);
  engine.start({ build: 'plain', seed: 3, before: [], who: { ...ANNA, appearance: story.protagonist.appearance } });
  assert.ok(engine.takeUpIdea('joke'));
  const all: GameEvent[] = [];
  for (let i = 0; i < 40; i++) all.push(...engine.choose('a.begin#o2'));
  all.push(...engine.choose('a.begin#o1'));
  const coincidences = all.flatMap((e) => (e.t === 'coincidence' ? [e.text] : []));
  assert.ok(coincidences.length > 0, 'forty rolls match at least once');
  assert.deepEqual([...new Set(coincidences)], ['Somebody called for Frau B. on the stairs.']);
  assert.ok(engine.state.file.some((leaf) => leaf.text === 'B. held that she was the butt of it.'), JSON.stringify(engine.state.file));
});

test('tell prints a text that is always the same: for the game\u2019s protagonist, or for somebody still being made', () => {
  const story = makeStory({ addresses: ADDRESSES, counters: ['defiance'], endings: ['out'], nodes: { 'a.begin': [end('out')] } });
  const engine = createEngine(story);
  // Before any game there is the story's own protagonist.
  assert.equal(engine.tell('{Josef} {K}.\u2019s file'), 'Josef K.\u2019s file');
  engine.start({ build: 'plain', seed: 1, before: [], who: { ...ANNA, appearance: story.protagonist.appearance } });
  assert.equal(engine.tell('{Josef} {K}.\u2019s file, and {his} alone'), 'Anna B.\u2019s file, and her alone');
  assert.equal(engine.tell('{He} is {a man|a woman|somebody} of thirty.', ROBIN), 'T. is somebody of thirty.');
  // No number is printed in it, as the checker tells the writer.
  assert.equal(engine.tell('{defiance} refusals'), '{defiance} refusals');
  // Whoever is still typing their name is tidied first.
  assert.equal(engine.tell('{Josef} {K}.', { forename: '  {he}  Mar{ia  ', letter: 'von b', address: 'nowhere', pronouns: 'she' }), 'he Maria V.');
  assert.equal(engine.tell('{Josef} {K}.', null as unknown as Particulars), 'Josef K.');
  assert.equal(engine.tell(7 as unknown as string), '');
});

// ================================================================ tidy

function tidyWith(change: Record<string, unknown>, story: Story = plain()): Protagonist {
  return createEngine(story).tidy({ forename: 'Anna', letter: 'B', address: 'frau', pronouns: 'she', appearance: { face: 'anna', drawing: null, look: {} }, ...change });
}

test('tidy: a protagonist that is in order comes back as it was given, as a copy', () => {
  const given: Protagonist = { forename: 'Anna', letter: 'B', address: 'frau', pronouns: 'she', appearance: { face: 'anna-2', drawing: 'p_1a2b', look: { hair: 'long', dress: 'suit_2' } } };
  const tidy = createEngine(plain()).tidy(given);
  assert.deepEqual(tidy, given);
  assert.notEqual(tidy, given);
  assert.notEqual(tidy.appearance.look, given.appearance.look);
});

test('tidy: a forename is trimmed, loses its braces and control characters, and is cut to sixteen characters', () => {
  assert.equal(tidyWith({ forename: '   Anna   Maria  ' }).forename, 'Anna Maria');
  assert.equal(tidyWith({ forename: '{he}{{K}}' }).forename, 'heK');
  assert.equal(tidyWith({ forename: 'An\u0000na\u001B[31m\n\tB\u007F\u0085' }).forename, 'Anna[31m B');
  assert.equal(tidyWith({ forename: 'Wilhelmine Luise Auguste' }).forename, 'Wilhelmine Luise');
  assert.equal(tidyWith({ forename: 'Maximiliane Rosa Anna' }).forename, 'Maximiliane Rosa', 'cut at sixteen, and the space left at the end goes too');
  assert.equal(Array.from(tidyWith({ forename: '\u{1F600}'.repeat(40) }).forename).length, 16, 'characters, not halves of them');
  // A family of four is seven characters joined into one, and is kept whole or not at all: two of them fit, and a third would not.
  const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
  assert.equal(tidyWith({ forename: family.repeat(5) }).forename, family.repeat(2), 'never cut in the middle of what is read as one');
  assert.equal(tidyWith({ forename: `Anna Maria Lu${family}` }).forename, 'Anna Maria Lu');
  // A letter and its accent are one character however they were typed, and are kept or left together.
  assert.equal(tidyWith({ forename: 'Maximiliane Rose\u0301' }).forename, 'Maximiliane Ros\u00E9');
  assert.equal(tidyWith({ forename: 'Maximiliane Rosae\u0301' }).forename, 'Maximiliane Rosa');
  assert.equal(tidyWith({ forename: 'Maximiliane Rosx\u0301\u0302' }).forename, 'Maximiliane Ros', 'an accent that has no letter of its own to become');
  // One character piled higher than a whole name may be is nobody's name.
  assert.equal(tidyWith({ forename: `a${'\u0301'.repeat(40)}` }).forename, 'Josef');
  assert.equal(tidyWith({ forename: 'a|b|c' }).forename, 'a|b|c', 'a bar is only a bar');
  // Nothing left: the story's own.
  for (const nothing of ['', '   ', '{}', '\u0000\u0001', '}{', 7, null, undefined, {}, ['Anna'], true]) {
    assert.equal(tidyWith({ forename: nothing }).forename, 'Josef', JSON.stringify(nothing));
  }
});

test('tidy: the letter is the first letter of what is given, as a capital', () => {
  assert.equal(tidyWith({ letter: 'b' }).letter, 'B');
  assert.equal(tidyWith({ letter: 'bauer' }).letter, 'B');
  assert.equal(tidyWith({ letter: '  3. {von} Bauer' }).letter, 'V');
  assert.equal(tidyWith({ letter: '\u00F6zdemir' }).letter, '\u00D6');
  assert.equal(tidyWith({ letter: '\u00DF' }).letter, 'S', 'a sharp s has no capital of one letter');
  assert.equal(tidyWith({ letter: '\u0436' }).letter, '\u0416');
  for (const nothing of ['', '.', '123', '{}', 5, null, undefined, {}, []]) assert.equal(tidyWith({ letter: nothing }).letter, 'K', JSON.stringify(nothing));
});

test('tidy: the form of address and the pronouns are ones the story has, or the story\u2019s own', () => {
  assert.equal(tidyWith({ address: 'doktor' }).address, 'doktor');
  for (const bad of ['contessa', 'Frau', '', 'constructor', '__proto__', 'toString', 3, null, {}, ['frau']]) assert.equal(tidyWith({ address: bad }).address, 'herr', JSON.stringify(bad));
  assert.equal(tidyWith({ pronouns: 'they' }).pronouns, 'they');
  for (const bad of ['it', 'She', '', 'constructor', 0, null, {}, ['she']]) assert.equal(tidyWith({ pronouns: bad }).pronouns, 'he', JSON.stringify(bad));
});

test('tidy: a face, a drawing and a look are short plain words, or they are dropped', () => {
  const look = { hair: 'long', Dress: 'suit', dress: 'Suit', 'a b': 'c', key: 'has space', n: 3, o: null, nested: { a: 'b' }, ok_1: 'fine_2', ['x'.repeat(25)]: 'long', long: 'y'.repeat(25), '': 'empty', empty: '' };
  const tidy = tidyWith({ appearance: { face: 'anna-9', drawing: 'p_77', look } });
  assert.deepEqual(tidy.appearance, { face: 'anna-9', drawing: 'p_77', look: { hair: 'long', ok_1: 'fine_2' } });
  for (const bad of ['', 'Anna', 'a b', 'a_b', 'x'.repeat(25), '<svg>', 4, null, {}]) assert.equal(tidyWith({ appearance: { face: bad, drawing: null, look: {} } }).appearance.face, 'k', JSON.stringify(bad));
  for (const bad of ['', 'P1', 'a-b', 'a/b', '../x', 'x'.repeat(41), 'data:image/png;base64,AAAA', 4, {}, []]) {
    assert.equal(tidyWith({ appearance: { face: 'anna', drawing: bad, look: {} } }).appearance.drawing, null, JSON.stringify(bad));
  }
  assert.equal(tidyWith({ appearance: { face: 'anna', drawing: 'x'.repeat(40), look: {} } }).appearance.drawing, 'x'.repeat(40));
  // A look that is no object is no look; one with too much in it keeps the first twenty-four pairs.
  for (const bad of [null, 'hair=long', 7, ['hair', 'long']]) assert.deepEqual(tidyWith({ appearance: { face: 'anna', drawing: null, look: bad } }).appearance.look, {}, JSON.stringify(bad));
  const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, 'v']));
  assert.equal(Object.keys(tidyWith({ appearance: { face: 'anna', drawing: null, look: many } }).appearance.look).length, 24);
  // No appearance at all: the story's own protagonist's.
  for (const bad of [undefined, null, 'face', 3, []]) assert.deepEqual(tidyWith({ appearance: bad }).appearance, { face: 'k', drawing: null, look: {} }, JSON.stringify(bad));
});

test('tidy never throws, whatever it is handed, and what it returns is plain data', () => {
  const engine = createEngine(plain());
  const own = engine.story.protagonist;
  const trap = new Proxy({}, { get: () => { throw new Error('trap'); }, has: () => { throw new Error('trap'); }, ownKeys: () => { throw new Error('trap'); }, getOwnPropertyDescriptor: () => { throw new Error('trap'); } });
  const getters = { get forename(): string { throw new Error('forename'); }, letter: 'B' };
  const polluted = JSON.parse('{"__proto__":{"address":"frau"},"forename":"Anna","appearance":{"face":"anna","look":{"__proto__":{"x":"y"},"constructor":"object","hair":"long"}}}') as unknown;
  const circular: Record<string, unknown> = { forename: 'Anna' };
  circular['appearance'] = circular;
  const hostile: unknown[] = [undefined, null, 0, 1e309, NaN, '', 'Anna', true, [], [1, 2], () => 'x', Symbol('s'), new Date(0), new Map(), trap, getters, polluted, circular, { forename: { toString: () => 'x' } }, Object.create(null)];
  for (const who of hostile) {
    let tidy: Protagonist | undefined;
    assert.doesNotThrow(() => {
      tidy = engine.tidy(who);
    });
    assert.ok(tidy);
    assert.deepEqual(JSON.parse(JSON.stringify(tidy)), tidy, 'plain data');
    assert.equal(typeof tidy.forename, 'string');
    assert.ok(tidy.forename.length > 0 && Array.from(tidy.forename).length <= 16 && !/[{}]/.test(tidy.forename));
    assert.match(tidy.letter, /^\p{Lu}$/u);
    assert.ok(Object.hasOwn(engine.story.addresses, tidy.address));
    assert.ok(['he', 'she', 'they'].includes(tidy.pronouns));
    assert.deepEqual(engine.tidy(tidy), tidy, 'tidying twice changes nothing more');
  }
  assert.deepEqual(engine.tidy(null), own);
  assert.deepEqual(engine.tidy(trap), own);
  const kept = engine.tidy(polluted);
  assert.equal(kept.address, 'herr', 'only what the object itself holds is read');
  assert.deepEqual(kept.appearance.look, { constructor: 'object', hair: 'long' });
  assert.equal(({} as Record<string, unknown>)['x'], undefined, 'nothing was written where everything would inherit it');
  // The story's own protagonist is not handed out to be changed.
  assert.notEqual(engine.tidy(null), own);
  assert.notEqual(engine.tidy(null).appearance.look, own.appearance.look);
});

// ================================================================ starting a game

/** Three groups, five open voices and a locked one, a meter that holds more for a group's score, and the rules of creation. */
function made(extra: { reach?: number; signature?: number; maxRating?: number; attemptsPerPoint?: number } = {}): Story {
  return makeStory({
    rules: { maxRating: extra.maxRating ?? 6, attemptsPerPoint: extra.attemptsPerPoint ?? 2 },
    addresses: ADDRESSES,
    voices: {
      ledger: { group: 'bank' },
      procedure: { group: 'bank' },
      manners: { group: 'lodging' },
      lungs: { group: 'attic' },
      nerves: { group: 'attic' },
      accused: { group: 'attic', locked: true },
    },
    meters: { breath: { base: 4, group: 'attic' }, nerve: { base: 2, voice: 'nerves' }, purse: { base: 5 } },
    builds: { clerk: { ledger: 4, procedure: 3, manners: 2, lungs: 1, nerves: 2, accused: 1 }, bare: { ledger: 1, procedure: 1, manners: 1, lungs: 1, nerves: 1, accused: 0 } },
    scores: { clerk: { bank: 3, lodging: 2, attic: 1 } },
    creation: { points: 7, lowest: 1, highest: 4, reach: extra.reach ?? 2, signature: extra.signature ?? 1 },
    dispositions: { official: { scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'ledger' }, lodger: { bank: 2, lodging: 3, attic: 2 } },
    endings: ['out'],
    locations: { 'a.hall': {} },
    nodes: {
      'a.begin': [
        fx('move a.hall'),
        choice(
          opt('Add it up', [roll('ledger', 3, 'The sum'), loop()]),
          opt('Breathe', [roll('lungs', 3, 'A breath'), loop()]),
          opt('A point', [fx('point 1'), loop()]),
          opt('The Court raises it', [fx('raise lungs 1'), loop()]),
          opt('Out', [end('out')]),
        ),
      ],
    },
  });
}

const OFFICIAL: Disposition = { scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'ledger' };

function started(story: Story, build: string, disposition?: Disposition, who?: Protagonist): Engine {
  const engine = createEngine(story);
  engine.start({ build, seed: 1, before: [], ...(disposition ? { disposition } : {}), ...(who ? { who } : {}) });
  return engine;
}

test('start: without a disposition the build decides, and its scores are the game\u2019s', () => {
  const engine = started(made(), 'clerk');
  assert.deepEqual(engine.state.ratings, { ledger: 4, procedure: 3, manners: 2, lungs: 1, nerves: 2, accused: 1 });
  assert.deepEqual(engine.state.scores, { bank: 3, lodging: 2, attic: 1 });
  assert.equal(engine.state.signature, null);
  assert.deepEqual(engine.state.who, engine.story.protagonist);
  assert.notEqual(engine.state.who, engine.story.protagonist, 'the game has a protagonist of its own');
  assert.deepEqual(engine.state.meters, { breath: 5, nerve: 4, purse: 5 }, 'the meters begin full');
  // A build without scores gives none, and nothing is bound by them.
  const bare = started(made(), 'bare');
  assert.deepEqual(bare.state.scores, {});
  assert.equal(bare.state.meters['breath'], 4);
  assert.equal(bare.ceiling('ledger'), 6);
});

test('start: with a disposition the unlocked voices begin at their group\u2019s score, the signature higher, the locked ones from the build', () => {
  const engine = started(made(), 'clerk', OFFICIAL);
  assert.deepEqual(engine.state.ratings, { ledger: 5, procedure: 4, manners: 2, lungs: 1, nerves: 1, accused: 1 });
  assert.deepEqual(engine.state.scores, { bank: 4, lodging: 2, attic: 1 });
  assert.equal(engine.state.signature, 'ledger');
  assert.deepEqual(engine.state.meters, { breath: 5, nerve: 3, purse: 5 });
  // The disposition given is not kept as it was handed over.
  assert.notEqual(engine.state.scores, OFFICIAL.scores);
  const plainer = started(made(), 'bare', { scores: { bank: 1, lodging: 2, attic: 4 }, signature: null });
  assert.deepEqual(plainer.state.ratings, { ledger: 1, procedure: 1, manners: 2, lungs: 4, nerves: 4, accused: 0 });
  assert.equal(plainer.state.signature, null);
  assert.deepEqual(plainer.state.meters, { breath: 8, nerve: 6, purse: 5 });
});

test('start: a disposition the rules do not allow is refused, in the words draft gives', () => {
  const story = made();
  const refuses = (disposition: Disposition, message: RegExp, build = 'clerk'): void => {
    const engine = createEngine(story);
    assert.throws(() => engine.start({ build, seed: 1, before: [], disposition }), message);
    assert.equal(engine.view().mode, 'unstarted', 'nothing was started');
  };
  refuses({ scores: { bank: 5, lodging: 1, attic: 1 }, signature: null }, /the character cannot be played as it was made\. bank has 5 points: a group may be given no fewer than 1 and no more than 4\./);
  refuses({ scores: { bank: 4, lodging: 2, attic: 2 }, signature: null }, /1 point too many has been placed: there are 7 in all\./);
  refuses({ scores: { bank: 2, lodging: 2, attic: 1 }, signature: null }, /2 points are still to be placed\./);
  refuses({ scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'accused' }, /accused cannot be singled out/);
  refuses({ scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'nobody' }, /There is no voice called "nobody"\./);
  refuses({ scores: { bank: 4, lodging: 2, attic: 1, cellar: 0 }, signature: null }, /There is no group of voices called "cellar"\./);
  refuses(OFFICIAL, /there is no build "nobody"/, 'nobody');
  // A story without CREATION has no characters made by hand.
  const without = makeStory({ nodes: { 'a.begin': [exit()] } });
  assert.throws(() => createEngine(without).start({ build: 'plain', seed: 1, before: [], disposition: { scores: { head: 3, body: 3 }, signature: null } }), /does not let a character be made by hand/);
});

test('start: who is accused is tidied and never refused', () => {
  const story = made();
  const hostile = { forename: '{Josef}\u0000', letter: '9z', address: 'contessa', pronouns: 'they', appearance: { face: 'NO', drawing: 'x/y', look: { a: 'B' } } } as unknown as Protagonist;
  const engine = started(story, 'clerk', undefined, hostile);
  assert.deepEqual(engine.state.who, { forename: 'Josef', letter: 'Z', address: 'herr', pronouns: 'they', appearance: { face: 'k', drawing: null, look: {} } });
  const nobody = createEngine(story);
  assert.doesNotThrow(() => nobody.start({ build: 'clerk', seed: 1, before: [], who: 'nobody' as unknown as Protagonist }));
  assert.deepEqual(nobody.state.who, story.protagonist);
  // What the caller keeps is not what the game keeps.
  const mine: Protagonist = { forename: 'Anna', letter: 'B', address: 'frau', pronouns: 'she', appearance: { face: 'anna', drawing: null, look: { hair: 'long' } } };
  const kept = started(story, 'clerk', undefined, mine);
  assert.deepEqual(kept.state.who, mine);
  assert.notEqual(kept.state.who, mine);
  assert.notEqual(kept.state.who.appearance.look, mine.appearance.look);
  // The story is as it was compiled, whoever plays it.
  assert.deepEqual(kept.story, story);
  assert.equal(kept.story, story);
});

// ================================================================ ceilings

test('ceiling: the score of the group and the reach, the signature\u2019s extra, never above MAX_RATING, nothing for a locked voice', () => {
  const engine = started(made(), 'clerk', OFFICIAL);
  assert.equal(engine.ceiling('ledger'), 6, '4 + 2 + 1 would be 7, and MAX_RATING is 6');
  assert.equal(engine.ceiling('procedure'), 6);
  assert.equal(engine.ceiling('manners'), 4);
  assert.equal(engine.ceiling('lungs'), 3);
  assert.equal(engine.ceiling('accused'), 0);
  assert.equal(engine.ceiling('nobody'), 0);
  const wider = started(made({ maxRating: 9 }), 'clerk', OFFICIAL);
  assert.equal(wider.ceiling('ledger'), 7, 'the signature can be raised one further than its neighbour');
  assert.equal(wider.ceiling('procedure'), 6);
  // From a build with scores the same rule holds; without scores, or without CREATION, MAX_RATING alone.
  assert.equal(started(made(), 'clerk').ceiling('lungs'), 3);
  assert.equal(started(made(), 'bare').ceiling('lungs'), 6);
  const without = makeStory({ scores: { plain: { head: 1, body: 1 } }, endings: ['out'], nodes: { 'a.begin': [end('out')] } });
  assert.equal(started(without, 'plain').ceiling('reason'), 6);
});

test('ceiling: a point is refused at the ceiling and kept, and the script\u2019s own "raise" is not bound', () => {
  const engine = started(made(), 'clerk', OFFICIAL);
  for (let i = 0; i < 5; i++) engine.choose('a.begin#o3');
  assert.equal(engine.state.points, 5);
  assert.equal(engine.state.ratings['lungs'], 1);
  assert.equal(engine.spendPoint('lungs'), true);
  assert.equal(engine.spendPoint('lungs'), true);
  assert.equal(engine.state.ratings['lungs'], 3);
  assert.equal(engine.spendPoint('lungs'), false, 'the attic was given 1 and the reach is 2');
  assert.equal(engine.state.ratings['lungs'], 3);
  assert.equal(engine.state.points, 3, 'the point refused is still there to place');
  assert.equal(engine.spendPoint('accused'), false);
  assert.equal(engine.spendPoint('ledger'), true, 'the signature begins at 5 and may reach 6');
  assert.equal(engine.spendPoint('ledger'), false);
  assert.equal(engine.state.ratings['ledger'], 6);
  // The Court raises what it likes.
  engine.choose('a.begin#o4');
  engine.choose('a.begin#o4');
  assert.equal(engine.state.ratings['lungs'], 5);
  assert.equal(engine.spendPoint('lungs'), false);
});

test('ceiling: habit stops there too, though the count still starts again', () => {
  const engine = started(made({ attemptsPerPoint: 2 }), 'clerk', OFFICIAL);
  const raised = (events: readonly GameEvent[]): number => events.filter((e) => e.t === 'notice' && e.notice.kind === 'voice' && e.notice.habit).length;
  const all: GameEvent[] = [];
  for (let i = 0; i < 12; i++) all.push(...engine.choose('a.begin#o2'));
  assert.equal(engine.state.ratings['lungs'], 3, 'from 1 to its ceiling of 3, and no further');
  assert.equal(raised(all), 2);
  assert.equal(engine.state.attempts['lungs'] ?? 0, 0);
  // The signature began one below its ceiling.
  const more: GameEvent[] = [];
  for (let i = 0; i < 8; i++) more.push(...engine.choose('a.begin#o1'));
  assert.equal(engine.state.ratings['ledger'], 6);
  assert.equal(raised(more), 1);
  // The same game from the build alone, in a story without creation rules, grows to MAX_RATING as it always did.
  const old = makeStory({ rules: { attemptsPerPoint: 2 }, nodes: { 'a.begin': [choice(opt('Breathe', [roll('lungs', 3, 'A breath'), loop()]))] } });
  const free = started(old, 'plain');
  for (let i = 0; i < 12; i++) free.choose('a.begin#o1');
  assert.equal(free.state.ratings['lungs'], 6);
});

// ================================================================ meters

test('meterMax adds the score of the meter\u2019s group to its base, its voice and its modifiers', () => {
  const story = made();
  const engine = started(story, 'bare', { scores: { bank: 2, lodging: 1, attic: 4 }, signature: 'nerves' });
  assert.equal(meterMax(story, engine.state, 'breath'), 8, 'base 4 and the attic\u2019s 4');
  assert.equal(meterMax(story, engine.state, 'nerve'), 7, 'base 2 and the voice at 4 + 1');
  assert.equal(meterMax(story, engine.state, 'purse'), 5);
  assert.equal(engine.state.meters['breath'], 8);
  assert.equal(meterMax(story, started(story, 'bare').state, 'breath'), 4, 'no scores, nothing added');
  assert.equal(meterMax(story, started(story, 'clerk').state, 'breath'), 5, 'the build\u2019s own score counts the same');
  // A group the game has no score for adds nothing, and nothing is ever taken away by one.
  const both = makeStory({ meters: { wind: { base: 2, voice: 'lungs', group: 'body' } }, scores: { plain: { body: 2 } }, endings: ['out'], nodes: { 'a.begin': [end('out')] } });
  assert.equal(meterMax(both, started(both, 'plain').state, 'wind'), 7, 'base 2, the voice at 3, the group at 2');
});

// ================================================================ draft

test('draft: what a starting character would come to, before any game is started', () => {
  const engine = createEngine(made());
  const draft = engine.draft('clerk', OFFICIAL);
  assert.deepEqual(draft, {
    ratings: { ledger: 5, procedure: 4, manners: 2, lungs: 1, nerves: 1, accused: 1 },
    ceilings: { ledger: 6, procedure: 6, manners: 4, lungs: 3, nerves: 3 },
    meters: { breath: 5, nerve: 3, purse: 5 },
    left: 0,
    problems: [],
  });
  assert.equal(engine.view().mode, 'unstarted', 'nothing is started by asking');
  // From the build alone.
  assert.deepEqual(engine.draft('clerk'), {
    ratings: { ledger: 4, procedure: 3, manners: 2, lungs: 1, nerves: 2, accused: 1 },
    ceilings: { ledger: 5, procedure: 5, manners: 4, lungs: 3, nerves: 3 },
    meters: { breath: 5, nerve: 4, purse: 5 },
    left: 0,
    problems: [],
  });
  // What draft says a game would be is what start makes of it.
  const game = started(made(), 'clerk', OFFICIAL);
  assert.deepEqual(game.state.ratings, draft.ratings);
  assert.deepEqual(game.state.meters, draft.meters);
  for (const [voice, ceiling] of Object.entries(draft.ceilings)) assert.equal(game.ceiling(voice), ceiling);
});

test('draft: a form half filled in is worked out as far as it goes, with what is still wrong', () => {
  const engine = createEngine(made());
  const half = engine.draft('clerk', { scores: { bank: 3 }, signature: null });
  assert.equal(half.left, 4);
  assert.deepEqual(half.ratings, { ledger: 3, procedure: 3, manners: 0, lungs: 0, nerves: 0, accused: 1 });
  assert.deepEqual(half.problems, [
    'lodging has no points: a group may be given no fewer than 1 and no more than 4.',
    'attic has no points: a group may be given no fewer than 1 and no more than 4.',
    '4 points are still to be placed.',
  ]);
  const over = engine.draft('clerk', { scores: { bank: 4, lodging: 4, attic: 4 }, signature: 'lungs' });
  assert.equal(over.left, -5);
  assert.deepEqual(over.problems, ['5 points too many have been placed: there are 7 in all.']);
  assert.equal(over.ratings['lungs'], 5);
  assert.deepEqual(engine.draft('clerk', { scores: { bank: 4, lodging: 2, attic: 0 }, signature: null }).problems, [
    'attic has 0 points: a group may be given no fewer than 1 and no more than 4.',
    '1 point is still to be placed.',
  ]);
});

test('draft: every problem is said in words for the player, and none of them throws', () => {
  const engine = createEngine(made());
  const problems = (build: unknown, disposition?: unknown): readonly string[] => engine.draft(build as string, disposition as Disposition).problems;
  assert.deepEqual(problems('nobody'), ['There is no build called "nobody".']);
  assert.deepEqual(problems('constructor', OFFICIAL), ['There is no build called "constructor".']);
  assert.deepEqual(problems('clerk', { scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'accused' }), ['accused cannot be singled out: nobody arrives with that voice, and it is not theirs to set.']);
  assert.deepEqual(problems('clerk', { scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'toString' }), ['There is no voice called "toString".']);
  assert.deepEqual(problems('clerk', { scores: { bank: 4, lodging: 2, attic: 1, cellar: 2 }, signature: null }), ['There is no group of voices called "cellar".']);
  assert.deepEqual(problems('clerk', { scores: { bank: 2.5, lodging: 2, attic: 1 }, signature: null }).slice(0, 1), ['bank has been given something that is not a whole number of points.']);
  assert.deepEqual(problems('clerk', { scores: { bank: -3, lodging: 4, attic: 4 }, signature: null }).slice(0, 1), ['bank has -3 points: a group may be given no fewer than 1 and no more than 4.']);
  for (const hostile of [null, 7, 'official', [], { scores: null }, { scores: 'x', signature: 4 }, { scores: { bank: '4', lodging: NaN, attic: 1e400 }, signature: {} }]) {
    let said: readonly string[] = [];
    assert.doesNotThrow(() => {
      said = problems('clerk', hostile);
    }, JSON.stringify(hostile));
    if (hostile !== null) assert.ok(said.length > 0, JSON.stringify(hostile));
  }
  const without = createEngine(makeStory({ nodes: { 'a.begin': [exit()] } }));
  assert.deepEqual(without.draft('plain', { scores: { head: 1, body: 1 }, signature: null }).problems, ['This story does not let a character be made by hand: a game starts from one of its builds.']);
  assert.deepEqual(without.draft('plain').problems, []);
});

// ================================================================ saves

const WHO: Protagonist = { forename: 'Anna', letter: 'B', address: 'frau', pronouns: 'she', appearance: { face: 'anna', drawing: 'p_9', look: { hair: 'long' } } };

function saved(change?: (state: Record<string, unknown>) => void, story: Story = made()): { story: Story; text: string } {
  const engine = started(story, 'clerk', OFFICIAL, WHO);
  engine.choose('a.begin#o3');
  const doc = JSON.parse(serializeState(engine.state)) as { format: number; state: Record<string, unknown> };
  change?.(doc.state);
  return { story, text: JSON.stringify(doc) };
}

test('a save carries who is accused, the scores and the signature, and the game goes on as it was', () => {
  const { story, text } = saved();
  assert.equal((JSON.parse(text) as { format: number }).format, SAVE_FORMAT);
  assert.equal(SAVE_FORMAT, 2, 'the format did not have to change');
  const loaded = loadState(story, text);
  assert.ok(loaded);
  assert.deepEqual(loaded.state.who, WHO);
  assert.deepEqual(loaded.state.scores, { bank: 4, lodging: 2, attic: 1 });
  assert.equal(loaded.state.signature, 'ledger');
  const engine = createEngine(story);
  engine.load(loaded.state);
  assert.equal(engine.ceiling('lungs'), 3);
  assert.equal(engine.state.meters['breath'], 5);
  assert.equal(engine.tell('{Herr} {K}., {sir}'), 'Frau B., madam');
  assert.equal(serializeState(engine.state), serializeState(loaded.state));
});

test('a save from before there was a protagonist is the story\u2019s own, with the scores of its first build that has any', () => {
  const { story, text } = saved((state) => {
    delete state['who'];
    delete state['scores'];
    delete state['signature'];
  });
  const loaded = loadState(story, text);
  assert.ok(loaded);
  assert.deepEqual(loaded.state.who, story.protagonist);
  assert.notEqual(loaded.state.who, story.protagonist);
  assert.deepEqual(loaded.state.scores, { bank: 3, lodging: 2, attic: 1 }, 'the build "clerk" is the first with SCORES');
  assert.equal(loaded.state.signature, null);
  // The ratings are the ones the save had: nothing is worked out again.
  assert.equal(loaded.state.ratings['ledger'], 5);
  // In a story whose builds give no scores there are none, and nothing binds.
  const old = makeStory({ locations: { 'a.hall': {} }, nodes: { 'a.begin': [fx('move a.hall'), choice(opt('A point', [fx('point 1'), loop()]))] } });
  const engine = createEngine(old);
  engine.start({ build: 'plain', seed: 1, before: [] });
  const doc = JSON.parse(serializeState(engine.state)) as { state: Record<string, unknown> };
  for (const field of ['who', 'scores', 'signature']) delete doc.state[field];
  const read = loadState(old, JSON.stringify(doc));
  assert.ok(read);
  assert.deepEqual(read.state.scores, {});
  assert.deepEqual(read.state.who, old.protagonist);
});

test('a doctored save is not believed: who is tidied, the scores are whole numbers for groups the story has, the signature a voice that can be one', () => {
  const read = (change: (state: Record<string, unknown>) => void): ReturnType<typeof loadState> => {
    const { story, text } = saved(change);
    return loadState(story, text);
  };
  const who = read((state) => {
    state['who'] = { forename: '{he}\u0000 <b>', letter: '..x', address: '__proto__', pronouns: 'xe', appearance: { face: '../k', drawing: 'javascript:alert(1)', look: { 'on click': 'x', hair: 'long', eyes: 7 } }, admin: true };
  });
  assert.ok(who);
  assert.deepEqual(who.state.who, { forename: 'he <b>', letter: 'X', address: 'herr', pronouns: 'he', appearance: { face: 'k', drawing: null, look: { hair: 'long' } } });
  for (const junk of [null, 7, 'Anna', [], [WHO], true]) {
    const loaded = read((state) => {
      state['who'] = junk;
    });
    assert.ok(loaded, JSON.stringify(junk));
    assert.deepEqual(loaded.state.who, made().protagonist, JSON.stringify(junk));
  }
  const scores = read((state) => {
    state['scores'] = { bank: 1e9, lodging: -4, attic: 2.9, cellar: 3, constructor: 1, __proto__: { lodging: 9 } };
  });
  assert.ok(scores);
  assert.deepEqual(scores.state.scores, { bank: 99, lodging: 0, attic: 2 });
  const strings = read((state) => {
    state['scores'] = { bank: '4', lodging: null, attic: [1] };
  });
  assert.ok(strings);
  assert.deepEqual(strings.state.scores, {}, 'what is not a number is no score');
  for (const junk of [null, 7, 'bank', [], [3, 2, 1]]) {
    const loaded = read((state) => {
      state['scores'] = junk;
    });
    assert.ok(loaded, JSON.stringify(junk));
    assert.deepEqual(loaded.state.scores, { bank: 3, lodging: 2, attic: 1 }, 'no scores at all is an older save\u2019s');
  }
  for (const junk of ['accused', 'nobody', 'constructor', '', 7, {}, ['ledger'], true]) {
    const loaded = read((state) => {
      state['signature'] = junk;
    });
    assert.ok(loaded, JSON.stringify(junk));
    assert.equal(loaded.state.signature, null, JSON.stringify(junk));
  }
  const kept = read((state) => {
    state['signature'] = 'lungs';
  });
  assert.equal(kept?.state.signature, 'lungs');
  // Whatever was read, the meters fit what the scores now allow.
  const meters = read((state) => {
    state['scores'] = { bank: 4, lodging: 2, attic: 0 };
    state['meters'] = { breath: 50, nerve: 50, purse: 50 };
  });
  assert.ok(meters);
  assert.equal(meters.state.meters['breath'], 4);
});

// ================================================================ from the script to the game

const SCRIPT = `
RULES
  MAX_RATING: 6
GROUP bank "The Bank"
GROUP attic "The Attic"
VOICE ledger "The Ledger" IN bank
VOICE lungs "The Lungs" IN attic
VOICE accused "The Accused" IN attic LOCKED
METER breath "Breath" BASE 4 GROUP attic
PROTAGONIST
  FORENAME: Josef
  LETTER: K
  ADDRESS: herr
  PRONOUNS: he
  FACE: k
  LOOK: build=slight hair=cropped
ADDRESS herr "Herr"
  SIR: sir
ADDRESS fraulein "Fr\u00E4ulein"
  SIR: Fr\u00E4ulein
CREATION
  POINTS: 5
  LOWEST: 1
  HIGHEST: 4
  REACH: 1
  SIGNATURE: 1
DISPOSITION climber "The Climber"
  ABOUT: {He} takes the stairs two at a time.
  SCORES: bank 1, attic 4
  SIGNATURE: lungs
BUILD josef_k "{Josef} {K}."
  ABOUT: As {he} is written.
  RATINGS: ledger 3, lungs 2, accused 1
  SCORES: bank 2, attic 2
ENDING out "{K}. Leaves"
  ABOUT: {He} left, a free {man|woman|person}.
CHAPTER one "The Arrest"
  NUMBER: 1
  MONTH: 1
  DATE: The morning of {his} thirtieth birthday
LOCATION a.room "{K}.'s room"
  ABOUT: {His} own, until this morning.
  ART room
  SPOT door "The door {he} came in by" -> a.door
START -> a.begin
NODE a.begin
  > chapter one
  > move a.room
  NARRATOR: Somebody must have slandered {Josef} {K}., because one morning, without {his} having done anything wrong, {he} was arrested.
  FRANZ: But {Herr} {K}., it is nothing bad. Not for a {man|woman|person} like you, {sir}.
  FILE: The accused was found in {his} room. {He} gave {his} name.
  EXIT
NODE a.door
  CHOICE
    * "I am {Josef} {K}., and I am going out."
      END out
CHARACTER franz "Franz"
`;

test('a script with all of it compiles, and the game it makes is the same game for Josef K. and another person in every way but the words', () => {
  const { story, diagnostics } = parseStory([{ name: 'test.docket', text: SCRIPT }]);
  assert.deepEqual(diagnostics, []);
  assert.ok(story);
  const texts = (engine: Engine, events: readonly GameEvent[]): string[] => {
    const out = events.flatMap((e) => (e.t === 'line' || e.t === 'echo' ? [e.text] : []));
    const view = engine.view();
    if (view.mode === 'explore') out.push(view.place.name, view.place.about, ...view.place.spots.map((spot) => spot.label));
    if (view.mode === 'choice') out.push(...view.options.map((option) => option.label));
    return out;
  };
  // As written: the story's own protagonist from the story's own build.
  const own = createEngine(story);
  const opening = own.start({ build: 'josef_k', seed: 1, before: [] });
  assert.deepEqual(texts(own, opening), [
    'Somebody must have slandered Josef K., because one morning, without his having done anything wrong, he was arrested.',
    'But Herr K., it is nothing bad. Not for a man like you, sir.',
    'The accused was found in his room. He gave his name.',
    'K.\u2019s room',
    'His own, until this morning.',
    'The door he came in by',
  ]);
  assert.deepEqual(own.state.ratings, { ledger: 3, lungs: 2, accused: 1 });
  assert.equal(own.state.meters['breath'], 6);
  assert.equal(own.ceiling('lungs'), 3);
  assert.equal(own.tell(story.builds['josef_k']?.name ?? ''), 'Josef K.');
  // Somebody the player made, from the disposition the script offers ready-made.
  const climber = story.dispositions['climber'];
  assert.ok(climber);
  const made = createEngine(story);
  const who: Protagonist = { forename: 'Robin', letter: 'T', address: 'fraulein', pronouns: 'they', appearance: { face: 'robin', drawing: null, look: {} } };
  const theirs = made.start({ build: 'josef_k', seed: 1, before: [], who, disposition: climber });
  assert.deepEqual(texts(made, theirs), [
    'Somebody must have slandered Robin T., because one morning, without their having done anything wrong, T. was arrested.',
    'But Fr\u00E4ulein T., it is nothing bad. Not for a person like you, Fr\u00E4ulein.',
    'The accused was found in their room. T. gave their name.',
    'T.\u2019s room',
    'Their own, until this morning.',
    'The door T. came in by',
  ]);
  assert.deepEqual(made.state.file.map((leaf) => leaf.text), ['The accused was found in their room. T. gave their name.']);
  assert.deepEqual(made.state.ratings, { ledger: 1, lungs: 5, accused: 1 });
  assert.equal(made.state.meters['breath'], 8);
  assert.equal(made.ceiling('lungs'), 6);
  assert.equal(made.ceiling('ledger'), 2);
  made.interact('a.room#s1');
  assert.deepEqual(texts(made, []), ['I am Robin T., and I am going out.']);
  assert.deepEqual(made.choose('a.door#o1').filter((e) => e.t === 'echo'), [{ t: 'echo', text: 'I am Robin T., and I am going out.', action: false }]);
  assert.equal(made.tell(story.endings['out']?.about ?? ''), 'T. left, a free person.');
  assert.equal(made.tell(story.chapters['one']?.date ?? ''), 'The morning of their thirtieth birthday');
  assert.equal(made.tell(climber.about), 'T. takes the stairs two at a time.');
  // The script's own sweep finds nothing in braces for any of the three casts.
  const report = sweep(story, { runs: 30 });
  assert.equal(report.finished, 30);
  assert.deepEqual(report.braces, []);
});

// ================================================================ the bot

test('a play-through can be started with a protagonist and a disposition, and reports who played', () => {
  const story = made();
  const run = playThrough(story, { seed: 4, policy: 'first', who: WHO, disposition: OFFICIAL, maxSteps: 30 });
  assert.deepEqual(run.who, WHO);
  assert.deepEqual(run.disposition, OFFICIAL);
  assert.equal(run.braces, null);
  assert.notEqual(run.stopped, 'error');
  const own = playThrough(story, { seed: 4, policy: 'first', maxSteps: 30 });
  assert.deepEqual(own.who, story.protagonist);
  assert.equal(own.disposition, null);
  // A disposition the rules refuse is an error of the run, not of the bot.
  const bad = playThrough(story, { seed: 4, policy: 'first', disposition: { scores: { bank: 7 }, signature: null } });
  assert.equal(bad.stopped, 'error');
  assert.match(bad.error ?? '', /cannot be played as it was made/);
});

test('castFor: the story\u2019s own protagonist as written, or somebody else the rules allow, the same for the same seed', () => {
  const story = made();
  assert.deepEqual(castFor(story, 'own', 5), {});
  const engine = createEngine(story);
  const seen = { ready: 0, own: 0, addresses: new Set<string>(), names: new Set<string>() };
  for (const cast of ['she', 'they'] as const) {
    for (let seed = 1; seed <= 200; seed++) {
      const { who, disposition } = castFor(story, cast, seed);
      assert.ok(who && disposition);
      assert.deepEqual(castFor(story, cast, seed), { who, disposition }, 'decided by the seed');
      assert.equal(who.pronouns, cast);
      assert.deepEqual(engine.tidy(who), who, 'somebody the engine would keep as given');
      assert.notEqual(who.address, story.protagonist.address);
      assert.deepEqual(engine.draft('clerk', disposition).problems, [], JSON.stringify(disposition));
      seen.addresses.add(who.address);
      seen.names.add(who.forename);
      if (Object.values(story.dispositions).some((d) => JSON.stringify({ scores: d.scores, signature: d.signature }) === JSON.stringify(disposition))) seen.ready++;
      else seen.own++;
    }
  }
  assert.ok(seen.ready > 50 && seen.own > 50, `ready-made ${seen.ready}, of their own ${seen.own}`);
  assert.deepEqual([...seen.addresses].sort(), ['doktor', 'frau']);
  assert.ok(seen.names.size >= 10);
  // In a story with no rules of creation there is somebody else, and the build alone.
  const without = makeStory({ nodes: { 'a.begin': [exit()] } });
  const cast = castFor(without, 'she', 3);
  assert.ok(cast.who);
  assert.equal(cast.disposition, undefined);
  assert.equal(cast.who.address, 'herr', 'the one form of address there is');
});

test('a sweep is played by all three casts, and the story\u2019s own runs are the ones it always played', () => {
  const story = made();
  // Two steps are not enough to find the way out, so nearly every run is listed, with who played it.
  const report = sweep(story, { runs: 48, maxSteps: 2 });
  assert.deepEqual(report.errored, []);
  assert.deepEqual(report.braces, []);
  assert.ok(report.stepLimit.length > 24);
  const casts = new Set(report.stepLimit.map((run) => run.cast));
  assert.deepEqual([...casts].sort(), [...CASTS].sort());
  // Two policies and two builds make a round of four runs, and the rounds go to the casts in turn.
  for (const run of report.stepLimit) assert.equal(run.cast, CASTS[Math.floor((run.seed - 1) / 4) % 3]);
  for (const run of report.stepLimit) {
    const again = playThrough(story, { seed: run.seed, policy: run.policy, ...(run.build ? { build: run.build } : {}), before: run.before, maxSteps: 2, ...castFor(story, run.cast, run.seed) });
    assert.equal(again.lastAction, run.lastAction, 'a run can be played again from what the report says of it');
    assert.equal(again.steps, run.steps);
  }
});

test('a text that reaches the player with a brace in it is found, wherever it is shown, and the run says where', () => {
  assert.equal(braceIn([{ t: 'line', text: 'clean' }, { t: 'place', id: 'a.hall' }]), null);
  assert.equal(braceIn({ mode: 'choice', options: [{ key: 'a#o1', label: 'It is {her} file', check: null }] }), 'It is {her} file');
  assert.equal(braceIn([{ t: 'check', result: { mods: [{ n: 1, reason: 'a stray } here' }] } }]), 'a stray } here');
  assert.equal(braceIn(null), null);
  assert.equal(braceIn(7), null);
  const cases: readonly [string, Story, RegExp][] = [
    ['a line', makeStory({ endings: ['out'], nodes: { 'a.begin': [say('{She} rang.'), choice(opt('Go', [end('out')]))] } }), /^after "start as plain", in the node a\.begin: "\{She\} rang\."$/],
    ['an option', makeStory({ endings: ['out'], nodes: { 'a.begin': [choice(opt('Ask {her}', [end('out')]))] } }), /^on the screen in the node a\.begin: "Ask \{her\}"$/],
    ['a spot', makeStory({ endings: ['out'], locations: { 'a.hall': { spots: [{ node: 'a.desk', label: '{K}\u2019s desk{', anchor: 'desk' }] } }, nodes: { 'a.begin': [fx('move a.hall'), exit()], 'a.desk': [end('out')] } }), /^on the screen at a\.hall: "K\u2019s desk\{"$/],
    ['a leaf of the file', makeStory({ endings: ['out'], nodes: { 'a.begin': [says('file', 'Noted: {nothing}.'), end('out')] } }), /"Noted: \{nothing\}\."$/],
  ];
  for (const [what, story, where] of cases) {
    const run = playThrough(story, { seed: 1, policy: 'first' });
    assert.equal(run.stopped, 'ended', what);
    assert.match(run.braces ?? '', where, what);
    const report = sweep(story, { runs: 6 });
    assert.equal(report.braces.length, 6, what);
    assert.equal(report.finished, 6, 'the runs are played to the end all the same');
    assert.match(report.braces[0]?.error ?? '', where);
  }
  // The same slips, written as the script should write them, leave nothing behind for anybody.
  const sound = makeStory({ addresses: ADDRESSES, endings: ['out'], nodes: { 'a.begin': [say('{He} rang.'), choice(opt('Ask {him}', [end('out')]))] } });
  assert.deepEqual(sweep(sound, { runs: 12 }).braces, []);
});
