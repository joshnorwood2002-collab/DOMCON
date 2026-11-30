// Tests of the sound that need no browser: the list of named sounds agrees
// with docs/LOOK.md, every plate there has a room tone, and the engine is
// harmless where there is no Web Audio at all (as under Node).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CUE_NAMES, FAMILIES, INTERFACE_CUES, PIANO_NOTES, PLATE_AMBIENCE, SCRIPT_CUES, ambienceFor, createAudio, renderNames, seeded } from './audio.ts';
import type { AudioEngine } from '../contracts.ts';

const look = readFileSync(new URL('../../docs/LOOK.md', import.meta.url), 'utf8');
const sound = look.slice(look.indexOf('\n## Sound'));

/** The names in backticks in a stretch of LOOK.md. */
const ticked = (text: string): string[] => [...text.matchAll(/`([a-z_]+)`/g)].map((match) => match[1] as string);

test('the script cues are exactly the named sounds of LOOK.md, in its order', () => {
  const start = sound.indexOf('**Named sounds**');
  const end = sound.indexOf('and those the interface plays itself');
  assert.ok(start > 0 && end > start);
  assert.deepEqual([...SCRIPT_CUES], ticked(sound.slice(start, end)));
  assert.equal(SCRIPT_CUES.length, 23);
});

test('the interface cues are exactly those LOOK.md says the interface plays', () => {
  const start = sound.indexOf('and those the interface plays itself');
  const end = sound.indexOf('The four notes');
  assert.deepEqual([...INTERFACE_CUES], ticked(sound.slice(start, end)));
});

test('cues() answers with every name once, and the same list each time', () => {
  const audio = createAudio();
  const names = audio.cues();
  assert.deepEqual([...names], [...SCRIPT_CUES, ...INTERFACE_CUES]);
  assert.equal(new Set(names).size, names.length);
  assert.equal(names.length, 28);
  assert.equal(audio.cues(), names);
  assert.equal(names, CUE_NAMES);
});

test('without Web Audio every method is a harmless no-op', () => {
  assert.equal((globalThis as { AudioContext?: unknown }).AudioContext, undefined, 'this test is meant to run where there is no Web Audio');
  const audio = createAudio();
  const contract: AudioEngine = audio;
  assert.equal(audio.probe().state, 'locked');
  for (let round = 0; round < 3; round++) {
    assert.equal(contract.unlock(), undefined);
    assert.equal(contract.setVolume(0.5, 0.5), undefined);
    assert.equal(contract.setVolume(Number.NaN, -3), undefined);
    assert.equal(contract.setVolume(1, 1), undefined);
    assert.equal(contract.setSuspended(true), undefined);
    assert.equal(contract.setSuspended(false), undefined);
    for (const plate of [...Object.keys(PLATE_AMBIENCE), 'no_such_plate', '', null]) assert.equal(contract.setAmbience(plate), undefined);
    for (const name of [...contract.cues(), 'no_such_sound', '', '__proto__', 'constructor']) assert.equal(contract.cue(name), undefined);
    for (const value of [0, 0.5, 1, -1, 7, Number.NaN]) assert.equal(audio.setCloseness(value), undefined);
  }
  // Values of the wrong kind altogether, as a script with a mistake in it might send.
  const loose = audio as unknown as { cue(id: unknown): void; setAmbience(id: unknown): void; setCloseness(v: unknown): void };
  loose.cue(undefined);
  loose.cue(12);
  loose.setAmbience(undefined);
  loose.setAmbience({});
  loose.setCloseness('high');
  assert.deepEqual(audio.probe(), { state: 'failed', peak: 0, voices: 0, family: 'silence' });
});

test('a Web Audio that throws when it is started does not break the page, and is not tried again', () => {
  const scope = globalThis as { AudioContext?: unknown };
  let made = 0;
  scope.AudioContext = class {
    constructor() {
      made += 1;
      throw new Error('not allowed');
    }
  };
  try {
    const audio = createAudio();
    audio.unlock();
    audio.unlock();
    audio.setAmbience('office');
    audio.cue('knock');
    audio.setSuspended(true);
    audio.setVolume(0, 0);
    assert.equal(made, 1);
    assert.equal(audio.probe().state, 'failed');
  } finally {
    delete scope.AudioContext;
  }
});

test('every plate in LOOK.md has a room tone, and the list holds no plate LOOK.md does not', () => {
  const start = look.indexOf('| Plate | What is on the page | Anchors |');
  const end = look.indexOf('As Breath falls in a Court plate');
  assert.ok(start > 0 && end > start);
  const rows = look.slice(start, end).split('\n').filter((line) => /^\| `/.test(line));
  const plates = rows.map((line) => (/^\| `([a-z_]+)`/.exec(line) as RegExpExecArray)[1] as string);
  assert.equal(plates.length, 33);
  assert.deepEqual(Object.keys(PLATE_AMBIENCE).sort(), [...plates].sort());
  // What LOOK.md marks "Court." is what takes a closeness.
  const courtPlates = rows.filter((line) => /^\| `[a-z_]+` \| Court\. /.test(line)).map((line) => (/^\| `([a-z_]+)`/.exec(line) as RegExpExecArray)[1] as string);
  assert.equal(courtPlates.length, 9);
  for (const plate of plates) assert.equal(ambienceFor(plate).court, courtPlates.includes(plate), plate);
});

test('plates fall into the families LOOK.md describes', () => {
  const family = (plate: string | null): string => ambienceFor(plate).family;
  for (const plate of ['bedroom', 'bedroom_night', 'parlour', 'burstner', 'hall', 'dining_room']) assert.equal(family(plate), 'lodging', plate);
  for (const plate of ['office', 'corridor']) assert.equal(family(plate), 'bank', plate);
  for (const plate of ['street', 'stairwell', 'usher_room', 'painter_stair']) assert.equal(family(plate), 'tenement', plate);
  for (const plate of ['lumber_room', 'assembly', 'offices', 'studio']) assert.deepEqual(ambienceFor(plate), { family: 'court', court: true }, plate);
  for (const plate of ['sickroom', 'study', 'kitchen', 'maids_room']) assert.equal(family(plate), 'advocate', plate);
  for (const plate of ['nave', 'altarpiece', 'side_pulpit']) assert.deepEqual(ambienceFor(plate), { family: 'cathedral', court: true }, plate);
  for (const plate of ['square', 'bridge', 'quarry']) assert.deepEqual(ambienceFor(plate), { family: 'night', court: false }, plate);
  assert.equal(family('cover'), 'silence');
  assert.equal(family(null), 'silence');
  assert.equal(ambienceFor(undefined).family, 'silence');
  assert.equal(family('no_such_plate'), 'silence');
  assert.equal(family('toString'), 'silence');
  assert.equal(family('__proto__'), 'silence');
  // Every family is used by some plate, and no plate has a family that does not exist.
  const used = new Set(Object.values(PLATE_AMBIENCE).map((ambience) => ambience.family));
  assert.deepEqual([...used].sort(), [...FAMILIES].sort());
});

test('the four notes on the piano are fixed, plain, and above what a phone can play', () => {
  assert.deepEqual([...PIANO_NOTES], [69, 64, 65, 62]);
  for (const midi of PIANO_NOTES) assert.ok(440 * Math.pow(2, (midi - 69) / 12) > 150);
});

test('the list of what the browser check renders covers every cue and every family', () => {
  const names = renderNames();
  for (const cue of CUE_NAMES) assert.ok(names.includes(`cue:${cue}`), cue);
  for (const family of FAMILIES) assert.ok(names.includes(`ambience:${family}`), family);
  assert.equal(new Set(names).size, names.length);
});

test('the seeded generator repeats itself and stays between 0 and 1', () => {
  const a = seeded(5);
  const b = seeded(5);
  const c = seeded(6);
  const first = Array.from({ length: 200 }, () => a());
  assert.deepEqual(first, Array.from({ length: 200 }, () => b()));
  assert.notDeepEqual(first, Array.from({ length: 200 }, () => c()));
  for (const value of first) assert.ok(value >= 0 && value < 1);
});
