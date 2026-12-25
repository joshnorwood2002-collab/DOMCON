// Checks the art against its contract: the catalogue and the look vocabulary
// match docs/LOOK.md word for word, every drawn plate has exactly its anchors,
// and everything drawn is well-formed, filterless, within its size and stroke
// limits, quick enough, and the same every time. The protagonist's portrait
// is checked at the end: the wardrobe a player chooses from, the faces, and
// the card that is made of an appearance, whatever the appearance holds. The
// features a face word chooses are checked with it: that they keep within
// their ranges, that a sheet of the office's heads is sixteen different
// people, and that the most unlikely head still draws in any wardrobe.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Appearance, FigureOnStage, Look, SceneMood } from '../contracts.ts';
import { CATALOGUE, LOOK_DEFAULTS, LOOK_VOCABULARY, WARDROBE, anchorNames } from './catalogue.ts';
import { drawFigure } from './figure.ts';
import { FEATURE_RANGE, SETTLED, drawHead, drawHeadWith, featuresOf } from './head.ts';
import type { Features } from './head.ts';
import { createArt } from './index.ts';
import { PALETTE, Pen, makeRng } from './pen.ts';
import { PLATES } from './plates/index.ts';

const lookMd = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'LOOK.md'), 'utf8');

/** The rows of the Markdown table whose header starts with the given cell. */
function tableRows(header: string): string[][] {
  const lines = lookMd.split('\n');
  const start = lines.findIndex((l) => l.startsWith('| ' + header + ' |'));
  assert.ok(start >= 0, `no table headed ${header} in LOOK.md`);
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && (lines[i] as string).startsWith('|'); i++) {
    rows.push((lines[i] as string).slice(1, -1).split('|').map((c) => c.trim()));
  }
  return rows;
}

const ticked = (cell: string): string[] => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1] as string);

/** A strict enough reading of SVG text: every tag closes, every attribute is quoted, nothing is left open. */
function assertWellFormed(svg: string, what: string): void {
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'), `${what}: does not start with an <svg> element`);
  assert.ok(svg.endsWith('</svg>'), `${what}: does not end with </svg>`);
  const stack: string[] = [];
  const tag = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z:-]+="[^"<]*")*)\s*(\/?)>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = tag.exec(svg))) {
    consumed += m[0].length;
    assert.equal(m[6], undefined, `${what}: a stray "<" at ${m.index}: ${svg.slice(m.index, m.index + 60)}`);
    if (m[5] !== undefined) continue;
    if (m[1] === '/') assert.equal(stack.pop(), m[2], `${what}: </${m[2]}> closes the wrong element`);
    else if (m[4] !== '/') stack.push(m[2] as string);
  }
  assert.equal(consumed, svg.length, `${what}: not all of the text was understood`);
  assert.deepEqual(stack, [], `${what}: elements left open`);
  assert.ok(!svg.includes('<filter'), `${what}: uses an SVG filter`);
  assert.ok(!/NaN|Infinity|undefined/.test(svg), `${what}: contains NaN, Infinity or undefined`);
}

const viewBox = (svg: string): string => /viewBox="([^"]+)"/.exec(svg)?.[1] ?? '';
/** How many times the pen was put down: the honest count of strokes. */
const penDowns = (svg: string): number => (svg.match(/M/g) ?? []).length;

const CAST: readonly { id: string; look: Look }[] = [
  { id: 'k', look: { build: 'slight', hair: 'cropped', dress: 'suit' } },
  { id: 'willem', look: { build: 'stout', hair: 'cropped', dress: 'travelling_suit', prop: 'book' } },
  { id: 'leni', look: { build: 'slight', age: 'young', hair: 'long', dress: 'apron', prop: 'candle', ground: 'red' } },
  { id: 'magistrate', look: { build: 'stout', age: 'old', hair: 'bald', face: 'whiskers', dress: 'frock_coat', prop: 'notebook', skin: 'blue', ground: 'red' } },
];

function castAt(people: readonly string[]): FigureOnStage[] {
  return people.slice(0, 4).map((anchor, i) => ({ anchor, character: (CAST[i] as { id: string }).id, look: (CAST[i] as { look: Look }).look }));
}

const MOODS: readonly SceneMood[] = [
  { inverted: false, closeness: 0 },
  { inverted: true, closeness: 0 },
  { inverted: true, closeness: 1 },
];

const art = createArt();

test('the catalogue is the table of plates in docs/LOOK.md, exactly', () => {
  const rows = tableRows('Plate');
  assert.equal(CATALOGUE.length, rows.length, 'number of plates');
  const byId = new Map<string, { things: string[]; people: string[] }>();
  rows.forEach((row, i) => {
    const entry = CATALOGUE[i];
    assert.ok(entry);
    const [idCell, what, anchorCell] = row as [string, string, string];
    assert.equal(entry.id, ticked(idCell)[0], `plate ${i} id`);
    const court = what.startsWith('Court. ');
    assert.equal(entry.court, court, `${entry.id}: court`);
    assert.equal(entry.description, court ? what.slice('Court. '.length) : what, `${entry.id}: description`);
    let things: string[];
    let people: string[];
    if (anchorCell.startsWith('as ')) {
      const same = byId.get(ticked(anchorCell)[0] as string);
      assert.ok(same, `${entry.id}: "as" an unknown plate`);
      ({ things, people } = same);
    } else {
      const [first, second] = anchorCell.split('·');
      things = ticked(first ?? '');
      people = ticked(second ?? '');
    }
    byId.set(entry.id, { things, people });
    assert.deepEqual(entry.things, things, `${entry.id}: things`);
    assert.deepEqual(entry.people, people, `${entry.id}: people`);
  });
  assert.equal(new Set(CATALOGUE.map((e) => e.id)).size, CATALOGUE.length, 'plate ids are unique');
});

test('the look vocabulary is the table in docs/LOOK.md, exactly', () => {
  const rows = tableRows('Key');
  const fromDoc: Record<string, string[]> = {};
  for (const [key, values] of rows as [string, string][]) fromDoc[ticked(key)[0] as string] = ticked(values);
  assert.deepEqual(art.lookVocabulary(), fromDoc);
  assert.deepEqual(Object.keys(art.lookVocabulary()), Object.keys(fromDoc), 'keys in the same order');
  for (const [key, value] of Object.entries(LOOK_DEFAULTS)) assert.ok(LOOK_VOCABULARY[key]?.includes(value), `default ${key}=${value} is in the vocabulary`);
  assert.deepEqual(Object.keys(LOOK_DEFAULTS).sort(), Object.keys(fromDoc).sort(), 'every key has a default');
});

test('the colours are those of docs/LOOK.md', () => {
  const rows = tableRows('Name');
  const camel = (name: string): string => name.replace(/[ -](\w)/g, (_, c: string) => c.toUpperCase());
  const fromDoc: Record<string, string> = {};
  for (const [name, hex] of rows as [string, string][]) fromDoc[camel(name)] = ticked(hex)[0] as string;
  assert.deepEqual({ ...PALETTE }, fromDoc);
});

test('every drawn plate is in the catalogue and has exactly its anchors, inside the page', () => {
  const seen = new Set<string>();
  for (const plate of PLATES) {
    assert.ok(!seen.has(plate.id), `${plate.id} is drawn twice`);
    seen.add(plate.id);
    const entry = CATALOGUE.find((e) => e.id === plate.id);
    assert.ok(entry, `${plate.id} is not a plate in LOOK.md`);
    assert.deepEqual(Object.keys(plate.anchors).sort(), anchorNames(entry).sort(), `${plate.id}: anchors`);
    for (const [name, a] of Object.entries(plate.anchors)) {
      assert.ok(a.x >= 0 && a.x <= 1000 && a.y >= 0 && a.y <= 600, `${plate.id}.${name} is off the page`);
      assert.ok(a.scale > 20 && a.scale < 600, `${plate.id}.${name} has an unlikely scale ${a.scale}`);
    }
    for (const name of entry.people) {
      const a = plate.anchors[name];
      assert.ok(a && a.y - a.scale > -40, `${plate.id}.${name}: somebody standing there would have their head off the page`);
    }
    for (const name of Object.keys(plate.stand ?? {})) assert.ok(entry.people.includes(name), `${plate.id}: stand.${name} is not a people anchor`);
  }
  for (const id of ['cover', 'bedroom', 'offices']) assert.ok(seen.has(id), `${id} is drawn`);
});

test('every plate of the catalogue is drawn: none is left as its description on a ruled page', () => {
  const drawn = new Set(PLATES.map((p) => p.id));
  assert.deepEqual(CATALOGUE.map((e) => e.id).filter((id) => !drawn.has(id)), []);
  for (const entry of CATALOGUE) {
    const svg = art.scene(entry.id, [], { inverted: false, closeness: 0 });
    assert.ok(!svg.includes('<text'), `${entry.id}: the picture is a drawing, with nothing written across it`);
  }
});

test('sceneAnchors lists every plate with every anchor, drawn or not', () => {
  const all = art.sceneAnchors();
  assert.deepEqual(Object.keys(all), CATALOGUE.map((e) => e.id));
  for (const entry of CATALOGUE) {
    const own = all[entry.id];
    assert.ok(own);
    assert.deepEqual(Object.keys(own), anchorNames(entry), `${entry.id}: anchors in catalogue order`);
    for (const [name, a] of Object.entries(own)) assert.ok(a.x >= 0 && a.x <= 1000 && a.y >= 0 && a.y <= 600 && a.scale > 0, `${entry.id}.${name}`);
  }
  assert.equal(art.isCourt('offices'), true);
  assert.equal(art.isCourt('bedroom'), false);
  assert.equal(art.isCourt('nowhere'), false);
});

test('every plate draws in every mood: well-formed, right size, no filters, within limits, the same twice', () => {
  for (const entry of CATALOGUE) {
    for (const mood of MOODS) {
      const what = `${entry.id} ${JSON.stringify(mood)}`;
      const figures = castAt(entry.people);
      const svg = art.scene(entry.id, figures, mood);
      assertWellFormed(svg, what);
      assert.equal(viewBox(svg), '0 0 1000 600', what);
      assert.ok(svg.length < 350 * 1024, `${what}: ${Math.round(svg.length / 1024)} KB`);
      // "About 4,000 strokes": the hard stop allows for four people standing in the busiest plate at its darkest.
      assert.ok(penDowns(svg) <= 5000, `${what}: ${penDowns(svg)} strokes`);
      assert.ok((svg.match(/<path/g) ?? []).length < 260, `${what}: too many elements`);
      assert.equal(art.scene(entry.id, figures, mood), svg, `${what}: differs when drawn again`);
    }
  }
});

test('the manner follows the plate and the mood', () => {
  const dark = (svg: string): number => svg.length;
  const day = art.scene('bedroom', [], { inverted: false, closeness: 0 });
  const inverted = art.scene('bedroom', [], { inverted: true, closeness: 0 });
  assert.notEqual(day, inverted);
  assert.ok(inverted.includes(PALETTE.red), 'an inverted plate has red in it');
  // Closeness changes nothing in the day manner and a good deal in the Court's.
  assert.equal(art.scene('bedroom', [], { inverted: false, closeness: 1 }), day);
  const close = art.scene('offices', [], { inverted: false, closeness: 1 });
  const open = art.scene('offices', [], { inverted: false, closeness: 0 });
  assert.ok(dark(close) > dark(open) * 1.08, 'the hatching thickens as breath shortens');
  // A Court plate is dark whatever the mood says.
  assert.equal(art.scene('offices', [], { inverted: true, closeness: 0 }), open);
});

test('people stand at their anchors and change the picture', () => {
  const empty = art.scene('bedroom', [], { inverted: false, closeness: 0 });
  const one = art.scene('bedroom', [{ anchor: 'middle', character: 'k', look: {} }], { inverted: false, closeness: 0 });
  assert.notEqual(one, empty);
  assert.ok(one.length > empty.length);
  // An anchor the plate does not have is ignored, not an error.
  assert.equal(art.scene('bedroom', [{ anchor: 'nowhere', character: 'k', look: {} }], { inverted: false, closeness: 0 }), empty);
  // The same person twice is the same drawing.
  assert.equal(art.scene('bedroom', [{ anchor: 'middle', character: 'k', look: {} }], { inverted: false, closeness: 0 }), one);
  assert.notEqual(art.scene('bedroom', [{ anchor: 'middle', character: 'franz', look: {} }], { inverted: false, closeness: 0 }), one);
});

test('a plate nobody has drawn still gives a page, its description and its anchors', () => {
  const undrawn = CATALOGUE.filter((e) => !PLATES.some((p) => p.id === e.id));
  for (const entry of undrawn.slice(0, 4)) {
    const svg = art.scene(entry.id, castAt(entry.people), { inverted: false, closeness: 0 });
    assertWellFormed(svg, entry.id);
    assert.ok(svg.includes('<text'), `${entry.id}: the description is written on the page`);
    assert.ok(svg.includes(entry.description.split(' ')[0] as string));
  }
  const unknown = art.scene('no_such_plate', [], { inverted: false, closeness: 0 });
  assertWellFormed(unknown, 'unknown plate');
  assert.equal(viewBox(unknown), '0 0 1000 600');
});

test('drawing a plate takes under 40 ms', () => {
  for (const id of PLATES.map((p) => p.id)) {
    const entry = CATALOGUE.find((e) => e.id === id);
    assert.ok(entry);
    const figures = castAt(entry.people);
    const mood = { inverted: true, closeness: 1 };
    for (let i = 0; i < 4; i++) art.scene(id, figures, mood);
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      const t0 = performance.now();
      art.scene(id, figures, mood);
      best = Math.min(best, performance.now() - t0);
    }
    assert.ok(best < 40, `${id} took ${best.toFixed(1)} ms at its darkest with ${figures.length} people`);
  }
});

test('portraits: a card for anybody, well-formed, within limits, the same twice', () => {
  const looks: Look[] = [{}, ...CAST.map((c) => c.look), { skin: 'violet', ground: 'red', medium: 'colour', dress: 'cassock', prop: 'candle', hair: 'long' }, { nonsense: 'value', hair: 'purple' }];
  for (const look of looks) {
    const svg = art.portrait('somebody', look);
    assertWellFormed(svg, JSON.stringify(look));
    assert.equal(viewBox(svg), '0 0 300 400');
    assert.ok(svg.length < 150 * 1024, `${JSON.stringify(look)}: ${Math.round(svg.length / 1024)} KB`);
    assert.ok(penDowns(svg) <= 1700, `${JSON.stringify(look)}: ${penDowns(svg)} strokes`);
    assert.equal(art.portrait('somebody', look), svg);
    assert.equal(art.hasPortrait('somebody', look), true);
    assert.ok(!svg.includes('<image'));
  }
  // Values the vocabulary does not know are ignored.
  assert.equal(art.portrait('somebody', { nonsense: 'value', hair: 'purple' }), art.portrait('somebody', {}));
  // The person is the id: two people with the same look are not the same face.
  assert.notEqual(art.portrait('franz', {}), art.portrait('willem', {}));
});

test('every value of every look key draws a head, and a different one from the default', () => {
  const base = art.portrait('sample', {});
  for (const [key, values] of Object.entries(LOOK_VOCABULARY)) {
    const seen = new Map<string, string>();
    for (const value of values) {
      const svg = art.portrait('sample', { [key]: value });
      assertWellFormed(svg, `${key}=${value}`);
      assert.ok(svg.length < 150 * 1024, `${key}=${value}: ${Math.round(svg.length / 1024)} KB`);
      assert.ok(penDowns(svg) <= 1700, `${key}=${value}: ${penDowns(svg)} strokes`);
      if (value === LOOK_DEFAULTS[key]) assert.equal(svg, base, `${key}=${value} is the default`);
      else assert.notEqual(svg, base, `${key}=${value} draws nothing of its own`);
      for (const [other, drawn] of seen) assert.notEqual(svg, drawn, `${key}=${value} is the same drawing as ${key}=${other}`);
      seen.set(value, svg);
    }
  }
});

test('every value of every look key draws a standing figure, and a different one from the default', () => {
  const figure = (look: Look, pose?: string): string => {
    const pen = new Pen('figure-test');
    drawFigure(pen, { x: 200, y: 380, scale: 300, character: 'sample', look, pose });
    return pen.svg(400, 400);
  };
  const base = figure({}, 'standing');
  // Medium and turn show in a figure; skin, age and the rest show at least in the head or the hair.
  for (const [key, values] of Object.entries(LOOK_VOCABULARY)) {
    for (const value of values) {
      const svg = figure({ [key]: value }, key === 'pose' ? undefined : 'standing');
      assertWellFormed(svg, `figure ${key}=${value}`);
      if (key === 'pose' ? value !== 'standing' : value !== FIGURE_DEFAULTS[key]) assert.notEqual(svg, base, `figure: ${key}=${value} draws nothing of its own`);
    }
  }
});

/** What figure.ts draws for a key the look does not give (a figure is three-quarter turned unless told otherwise). */
const FIGURE_DEFAULTS: Readonly<Record<string, string>> = { ...LOOK_DEFAULTS, turn: 'three_quarter' };

test('K. has no face', () => {
  const k = art.portrait('k', { hair: 'cropped', dress: 'suit' });
  assertWellFormed(k, 'k');
  // The same look on anybody else has eyes, a nose and a mouth: many more strokes of the bold pen.
  const other = art.portrait('not_k', { hair: 'cropped', dress: 'suit' });
  assert.notEqual(k, other);
});

test('the cover and the marks', () => {
  const cover = art.cover();
  assertWellFormed(cover, 'cover');
  assert.equal(viewBox(cover), '0 0 480 880');
  assert.ok(cover.length < 150 * 1024);
  assert.equal(art.cover(), cover);
  const marks = ['bank', 'lodging', 'attic'].map((g) => art.emblem(g));
  marks.forEach((svg, i) => {
    assertWellFormed(svg, 'emblem ' + i);
    assert.equal(viewBox(svg), '0 0 100 100');
    assert.ok(svg.length < 8 * 1024);
  });
  assert.equal(new Set(marks).size, 3, 'three different marks');
  assert.equal(art.emblem('bank'), marks[0]);
});

test('with the owner\'s drawings, those are the portraits and the cover', () => {
  const url = 'data:image/jpeg;base64,AAAA';
  const withDrawings = createArt({ huld: url, k_figure: url + 'BBBB' });
  const huld = withDrawings.portrait('huld', { hair: 'bald' });
  assertWellFormed(huld, 'drawn portrait');
  assert.equal(viewBox(huld), '0 0 300 400');
  assert.ok(huld.includes(`<image href="${url}"`) && huld.includes('preserveAspectRatio="xMidYMid slice"'));
  assert.equal(withDrawings.hasPortrait('huld', {}), true);
  // Anybody without a drawing is still drawn by code.
  assert.equal(withDrawings.portrait('franz', { hair: 'cropped' }), art.portrait('franz', { hair: 'cropped' }));
  const cover = withDrawings.cover();
  assertWellFormed(cover, 'drawn cover');
  assert.equal(viewBox(cover), '0 0 480 880');
  assert.ok(cover.includes(url + 'BBBB'));
  assert.ok(!art.cover().includes('<image'));
  // The drawings do not change the plates or the anchors.
  assert.deepEqual(withDrawings.sceneAnchors(), art.sceneAnchors());
});

// ---------------------------------------------------------------- the protagonist

const made = (face: string, look: Look = {}, drawing: string | null = null): Appearance => ({ face, drawing, look });

test('the wardrobe: every question and every answer is in the vocabulary and has a name', () => {
  const wardrobe = art.wardrobe();
  assert.deepEqual(wardrobe, WARDROBE);
  const keys = wardrobe.map((choice) => choice.key);
  assert.equal(new Set(keys).size, keys.length, 'a key is asked twice');
  for (const key of ['hair', 'face', 'head', 'dress', 'age', 'turn', 'skin', 'ground', 'medium']) assert.ok(keys.includes(key), `the wardrobe does not ask about ${key}`);
  for (const key of ['prop', 'pose']) assert.ok(!keys.includes(key), `the wardrobe asks about ${key}`);
  for (const choice of wardrobe) {
    const known = LOOK_VOCABULARY[choice.key];
    assert.ok(known, `${choice.key} is not a key of the vocabulary`);
    assert.ok(choice.name.trim() !== '' && choice.name === choice.name.trim(), `${choice.key} has no name`);
    assert.ok(choice.values.length >= 2, `${choice.key} offers no choice`);
    const values = choice.values.map((v) => v.value);
    const names = choice.values.map((v) => v.name);
    assert.equal(new Set(values).size, values.length, `${choice.key}: a value is offered twice`);
    assert.equal(new Set(names).size, names.length, `${choice.key}: two values have the same name`);
    for (const { value, name } of choice.values) {
      assert.ok(known.includes(value), `${choice.key}=${value} is not in the vocabulary`);
      assert.ok(name.trim() !== '' && name === name.trim(), `${choice.key}=${value} has no name`);
      assert.ok(/^[A-Z]/.test(name) && !name.includes('_'), `${choice.key}=${value} is named "${name}", which is not plain English`);
    }
    // Whoever chooses nothing gets what is drawn by default, so the default is always on offer.
    assert.ok(values.includes(LOOK_DEFAULTS[choice.key] as string), `${choice.key}: the default is not offered`);
  }
  const turn = wardrobe.find((choice) => choice.key === 'turn');
  assert.deepEqual([...(turn?.values.map((v) => v.value) ?? [])].sort(), ['front', 'profile', 'three_quarter']);
  // The names the creation form was promised.
  const nameOf = (key: string, value: string): string | undefined => wardrobe.find((c) => c.key === key)?.values.find((v) => v.value === value)?.name;
  assert.equal(nameOf('hair', 'bun'), 'In a bun');
  assert.equal(nameOf('turn', 'three_quarter'), 'Three-quarter');
  assert.equal(nameOf('medium', 'pen'), 'Ballpoint');
  assert.equal(nameOf('face', 'clean'), 'None');
});

test('the wardrobe is the table in docs/LOOK.md, exactly', () => {
  const rows = tableRows('The form asks');
  assert.equal(rows.length, WARDROBE.length, 'number of questions');
  rows.forEach((row, i) => {
    const [name, keyCell, answers] = row as [string, string, string];
    const choice = WARDROBE[i] as (typeof WARDROBE)[number];
    assert.equal(name, choice.name);
    assert.equal(ticked(keyCell)[0], choice.key);
    assert.equal(answers, choice.values.map((v) => `${v.name} (\`${v.value}\`)`).join(' · '), `${choice.key}: answers`);
  });
});

test('every answer in the wardrobe changes the protagonist\'s card', () => {
  const base = art.self(made('somebody'));
  for (const choice of WARDROBE) {
    const seen = new Map<string, string>();
    for (const { value } of choice.values) {
      const svg = art.self(made('somebody', { [choice.key]: value }));
      assertWellFormed(svg, `self ${choice.key}=${value}`);
      if (value === LOOK_DEFAULTS[choice.key]) assert.equal(svg, base, `${choice.key}=${value} is the default`);
      else assert.notEqual(svg, base, `${choice.key}=${value} draws nothing of its own`);
      for (const [other, drawn] of seen) assert.notEqual(svg, drawn, `${choice.key}=${value} is the same drawing as ${choice.key}=${other}`);
      seen.set(value, svg);
    }
  }
});

test('self: one well-formed card for any appearance at all, within limits', () => {
  const rnd = makeRng('test/self');
  const keys = Object.keys(LOOK_VOCABULARY);
  const strange = ['', ' ', 'purple', 'HAIR', '<svg>', '"quoted"', 'a&b', '__proto__', 'constructor', '0', 'none ', 'ünïcödé', 'x'.repeat(200)];
  const appearances: Appearance[] = [made(''), made('k'), made('k', { build: 'slight', age: 'young', hair: 'cropped', dress: 'suit' }), made('somebody', {}, 'face_99'), made('somebody', {}, 'huld'), made('somebody', {}, '')];
  for (let i = 0; i < 400; i++) {
    const look: Record<string, string> = {};
    for (const key of keys) {
      if (rnd.chance(0.45)) continue;
      // Mostly words of the vocabulary; now and then a word nobody knows.
      look[key] = rnd.chance(0.06) ? rnd.pick(strange) : rnd.pick(LOOK_VOCABULARY[key] as readonly string[]);
    }
    if (rnd.chance(0.1)) look[rnd.pick(['tail', 'wings', '', 'toString', '<key>', 'hair '])] = rnd.pick(strange);
    const face = rnd.chance(0.1) ? rnd.pick(strange) : 'face ' + i;
    appearances.push(made(face, look, rnd.chance(0.1) ? rnd.pick(['face_01', 'face_99', 'k_figure', '<img>', '']) : null));
  }
  let largest = 0;
  let most = 0;
  for (const appearance of appearances) {
    const what = JSON.stringify(appearance).slice(0, 300);
    const svg = art.self(appearance);
    assertWellFormed(svg, what);
    assert.equal((svg.match(/<svg[\s>]/g) ?? []).length, 1, `${what}: not exactly one <svg>`);
    assert.equal(viewBox(svg), '0 0 300 400', what);
    // Without drawings nothing is an image, whatever drawing the appearance names.
    assert.ok(!svg.includes('<image'), what);
    assert.equal(art.self(appearance), svg, `${what}: not the same twice`);
    largest = Math.max(largest, svg.length);
    most = Math.max(most, penDowns(svg));
    assert.ok(svg.length < 220 * 1024, `${what}: ${Math.round(svg.length / 1024)} KB`);
    assert.ok(penDowns(svg) <= 4500, `${what}: ${penDowns(svg)} strokes`);
  }
  assert.ok(largest > 0 && most > 0);
  // A drawing that is not there is as good as none, and a look that is not a look as good as an empty one.
  assert.equal(art.self(made('somebody', {}, 'face_99')), art.self(made('somebody')));
  assert.equal(art.self({ face: 'somebody', drawing: null, look: null } as unknown as Appearance), art.self(made('somebody')));
  assert.equal(art.self({ face: 'somebody' } as unknown as Appearance), art.self(made('somebody')));
  assert.equal(art.self(made('somebody', { hair: 'purple', tail: 'long' })), art.self(made('somebody')));
  assert.equal(art.self(made('somebody', { hair: 7 } as unknown as Look)), art.self(made('somebody')));
});

test('self: the face word is the face, and the protagonist has one', () => {
  const look: Look = { age: 'young', hair: 'short', dress: 'shirt' };
  const words = Array.from({ length: 60 }, (_, i) => String(i + 1));
  const cards = words.map((word) => art.self(made(word, look)));
  assert.equal(new Set(cards).size, cards.length, 'two face words drew the same card');
  words.forEach((word, i) => assert.equal(art.self(made(word, { ...look })), cards[i], `face ${word} is not the same twice`));
  // The same word with the turn changed is a different card, and still that word's own.
  for (const turn of ['three_quarter', 'profile']) {
    const turned = words.slice(0, 12).map((word) => art.self(made(word, { ...look, turn })));
    assert.equal(new Set(turned).size, turned.length, `two face words drew the same card, ${turn}`);
  }
  // K. is faceless on his own card; a protagonist who takes the word "k" is not. The eyes, the nose and the mouth are a great many more strokes.
  const k: Look = { build: 'slight', hair: 'cropped', dress: 'suit' };
  const faceless = art.portrait('k', k);
  const withFace = art.self(made('k', k));
  assert.notEqual(withFace, faceless);
  assert.ok(penDowns(withFace) > penDowns(faceless) + 100, `the protagonist "k" has ${penDowns(withFace)} strokes against K.'s ${penDowns(faceless)}`);
});

const MEASURES = Object.keys(FEATURE_RANGE) as (keyof typeof FEATURE_RANGE)[];

test('self: what a face word chooses keeps within its ranges, and is the same twice', () => {
  const words = [...Array.from({ length: 192 }, (_, i) => String(i + 1)), 'k', 'e2e', 'anna', 'Josef K.', '', ' ', '0', '007', '10000', 'ünïcödé', '<svg>', 'x'.repeat(200)];
  for (const word of words) {
    const ft = featuresOf(word);
    for (const m of MEASURES) {
      const [least, most] = FEATURE_RANGE[m];
      assert.ok(Number.isFinite(ft[m]) && ft[m] >= least && ft[m] <= most, `face ${JSON.stringify(word)}: ${m} is ${ft[m]}, outside ${least} to ${most}`);
    }
    assert.equal(typeof ft.soft, 'boolean');
    assert.equal(typeof ft.browMeet, 'boolean');
    assert.deepEqual(featuresOf(word), ft, `face ${JSON.stringify(word)} is not the same twice`);
  }
  // The settled features, which are the cast's, are inside every range too: they are the middle the ranges were made round.
  for (const m of MEASURES) assert.ok(SETTLED[m] >= FEATURE_RANGE[m][0] && SETTLED[m] <= FEATURE_RANGE[m][1], `the settled ${m}`);
});

test('self: a sheet of the office\'s heads is sixteen different people', () => {
  // The measures dealt out evenly over a sheet: one head in each sixteenth of the range.
  const dealt: (keyof typeof FEATURE_RANGE)[] = ['hairline', 'eye', 'eyeGap', 'eyeTilt', 'lid', 'bags', 'socket', 'brow', 'browTilt', 'nose', 'noseLen', 'noseBend', 'lip', 'mouth', 'corners', 'ear', 'earOut', 'neck', 'neckLen', 'shade', 'reach', 'hollow', 'cant', 'jut'];
  for (let sheet = 0; sheet < 12; sheet++) {
    const heads = Array.from({ length: 16 }, (_, i) => featuresOf(String(sheet * 16 + i + 1)));
    for (const m of dealt) {
      const [least, most] = FEATURE_RANGE[m];
      const sixteenths = heads.map((ft) => Math.min(15, Math.floor(((ft[m] - least) / (most - least)) * 16))).sort((a, b) => a - b);
      assert.deepEqual(sixteenths, Array.from({ length: 16 }, (_, i) => i), `sheet ${sheet + 1}: ${m} is not dealt evenly`);
    }
    // The shapes of head: broad jaws and narrow, long faces and short, on the one sheet.
    for (const m of ['jaw', 'chin', 'long', 'forehead', 'wide'] as const) {
      const values = heads.map((ft) => ft[m]);
      const [least, most] = FEATURE_RANGE[m];
      assert.ok(Math.max(...values) - Math.min(...values) > 0.6 * (most - least), `sheet ${sheet + 1}: every head has much the same ${m}`);
    }
    // The soft manner is one way of drawing among several and not half of a division: some of each on every sheet.
    const soft = heads.filter((ft) => ft.soft).length;
    assert.ok(soft >= 5 && soft <= 9, `sheet ${sheet + 1}: ${soft} of sixteen heads are drawn softly`);
    // Any two heads of a sheet are far apart in a good many things at once.
    for (let a = 0; a < 16; a++) {
      for (let b = a + 1; b < 16; b++) {
        const far = MEASURES.filter((m) => Math.abs((heads[a] as Features)[m] - (heads[b] as Features)[m]) > 0.25 * (FEATURE_RANGE[m][1] - FEATURE_RANGE[m][0])).length;
        assert.ok(far >= 6, `sheet ${sheet + 1}: heads ${a + 1} and ${b + 1} differ widely in only ${far} measures`);
      }
    }
  }
  // Nothing leans on anything else: over all the office's heads, a broad jaw comes with full lips as often as with thin, and a heavy brow with a narrow face as often as with a broad.
  const all = Array.from({ length: 192 }, (_, i) => featuresOf(String(i + 1)));
  const middle = (m: keyof typeof FEATURE_RANGE): number => (FEATURE_RANGE[m][0] + FEATURE_RANGE[m][1]) / 2;
  for (const [x, y] of [['jaw', 'lip'], ['brow', 'wide'], ['jaw', 'eye'], ['brow', 'lip'], ['nose', 'mouth'], ['chin', 'brow']] as const) {
    const quarters = [0, 0, 0, 0];
    for (const ft of all) (quarters[(ft[x] > middle(x) ? 2 : 0) + (ft[y] > middle(y) ? 1 : 0)] as number)++;
    for (const n of quarters) assert.ok(n >= 22, `${x} with ${y}: the four kinds come up ${quarters.join(', ')} times in 192`);
  }
  for (const [m, name] of [['jaw', 'broad jaws'], ['brow', 'heavy brows'], ['lip', 'full lips']] as const) {
    const with_ = all.filter((ft) => ft[m] > middle(m));
    const soft = with_.filter((ft) => ft.soft).length;
    assert.ok(soft > with_.length * 0.28 && soft < with_.length * 0.62, `${soft} of the ${with_.length} ${name} are drawn softly`);
  }
  // And the cards are as different as the features: every sheet, in three wardrobes and three turns.
  for (const look of [{ age: 'young', hair: 'short', dress: 'shirt' }, { hair: 'bun', dress: 'blouse', turn: 'three_quarter' }, { hair: 'bald', face: 'full_beard', head: 'bowler', turn: 'profile' }] as Look[]) {
    const cards = Array.from({ length: 192 }, (_, i) => art.self(made(String(i + 1), look)));
    assert.equal(new Set(cards).size, cards.length, `two of the office's heads are the same card: ${JSON.stringify(look)}`);
  }
});

test('self: the cast keep the settled features, and a face word never touches them', () => {
  for (const { id, look } of CAST) {
    assert.equal(drawHeadWith(id, look, id === 'k', SETTLED), art.portrait(id, look), `the portrait of ${id}`);
    assert.equal(drawHead(id, look, false, false), drawHeadWith(id, look, false, SETTLED));
    assert.equal(drawHead(id, look, false, true), drawHeadWith(id, look, false, featuresOf(id)));
    assert.notEqual(drawHead(id, look, false, true), drawHead(id, look, false, false), `${id} as a protagonist's face word is the cast's ${id}`);
  }
});

test('self: the unlikeliest head still draws in any wardrobe: well-formed, within limits, no number lost', () => {
  const rnd = makeRng('test/extremes');
  const keys = Object.keys(LOOK_VOCABULARY);
  const check = (ft: Features, look: Look, what: string): void => {
    const svg = drawHeadWith('extreme', look, false, ft);
    assertWellFormed(svg, what);
    assert.equal(viewBox(svg), '0 0 300 400', what);
    assert.ok(!/NaN|Infinity|undefined/.test(svg), `${what}: a number went missing`);
    assert.ok(svg.length < 220 * 1024, `${what}: ${Math.round(svg.length / 1024)} KB`);
    assert.ok(penDowns(svg) <= 4500, `${what}: ${penDowns(svg)} strokes`);
    assert.equal(drawHeadWith('extreme', look, false, { ...ft }), svg, `${what}: not the same twice`);
  };
  // Each measure alone at its least and its most, in each turn, and a different card from the middling one.
  const middling: Features = { ...SETTLED, soft: false };
  for (const turn of LOOK_VOCABULARY['turn'] as readonly string[]) {
    const look: Look = { dress: 'shirt', turn };
    const plain = drawHeadWith('extreme', look, false, middling);
    // (The breadths of the full face are not to be seen from the side, nor the slope of the forehead from in front.)
    const unseen = turn === 'profile' ? ['wide', 'crown', 'cheek', 'chin', 'eyeGap', 'eyeTilt', 'nose', 'earOut'] : turn === 'front' ? ['noseOut', 'slope', 'jut'] : ['slope', 'jut'];
    for (const m of MEASURES) {
      let seen = false;
      for (const v of FEATURE_RANGE[m]) {
        if (v === SETTLED[m]) continue;
        const ft = { ...middling, [m]: v };
        check(ft, look, `${m} ${v}, ${turn}`);
        seen ||= drawHeadWith('extreme', look, false, ft) !== plain;
      }
      assert.ok(seen || unseen.includes(m), `${m} changes nothing, ${turn}`);
    }
  }
  // Every measure at one end or the other at once, in every hair, hat, beard and turn, and whatever else is worn.
  const wear: Look[] = [];
  for (const turn of LOOK_VOCABULARY['turn'] as readonly string[]) {
    for (const hair of LOOK_VOCABULARY['hair'] as readonly string[]) wear.push({ turn, hair });
    for (const head of LOOK_VOCABULARY['head'] as readonly string[]) wear.push({ turn, head });
    for (const face of LOOK_VOCABULARY['face'] as readonly string[]) wear.push({ turn, face });
    for (const extra of LOOK_VOCABULARY['extra'] as readonly string[]) wear.push({ turn, extra });
    for (const dress of LOOK_VOCABULARY['dress'] as readonly string[]) wear.push({ turn, dress });
  }
  for (const worn of wear) {
    const ft: Features = { ...SETTLED, soft: rnd.chance(0.5), browMeet: rnd.chance(0.5) };
    for (const m of MEASURES) ft[m] = rnd.chance(0.8) ? rnd.pick(FEATURE_RANGE[m]) : rnd.range(FEATURE_RANGE[m][0], FEATURE_RANGE[m][1]);
    const look: Record<string, string> = {};
    for (const key of keys) if (rnd.chance(0.35)) look[key] = rnd.pick(LOOK_VOCABULARY[key] as readonly string[]);
    check(ft, { ...look, ...worn }, JSON.stringify(worn));
  }
});

test('self takes under 25 ms', () => {
  const looks: Look[] = [{}, { hair: 'curls', dress: 'jumper', ground: 'red' }, { hair: 'plait', head: 'bare', dress: 'tunic', ground: 'violet', skin: 'violet', medium: 'colour' }, { head: 'hood', eyes: 'hollow', ground: 'hatch' }];
  for (const look of looks) art.self(made('warm', look));
  const t0 = performance.now();
  let n = 0;
  for (let round = 0; round < 5; round++) {
    for (const look of looks) {
      art.self(made('timed ' + round, look));
      n++;
    }
  }
  const each = (performance.now() - t0) / n;
  assert.ok(each < 25, `${each.toFixed(1)} ms for a card`);
});

test('faces: the drawings whose ids begin face_, in order, and none without drawings', () => {
  assert.deepEqual(art.faces(), []);
  const url = 'data:image/jpeg;base64,';
  const withDrawings = createArt({ face_10: url + 'TEN', huld: url + 'HULD', face_02: url + 'TWO', k_figure: url + 'K', face_01: url + 'ONE', preface_03: url + 'NO', Face_04: url + 'NO', face_05: '' });
  assert.deepEqual(withDrawings.faces(), ['face_01', 'face_02', 'face_10']);
  assert.deepEqual(withDrawings.faces(), withDrawings.faces());
  assert.deepEqual(createArt({ huld: url + 'HULD' }).faces(), []);
});

test('self with a drawn face is that drawing, and with anything else is drawn by code', () => {
  const url = 'data:image/jpeg;base64,';
  const withDrawings = createArt({ face_01: url + 'ONE', face_02: url + 'TWO', huld: url + 'HULD', k_figure: url + 'K' });
  const look: Look = { hair: 'bob', dress: 'blouse' };
  for (const [id, data] of [['face_01', 'ONE'], ['face_02', 'TWO']] as const) {
    const card = withDrawings.self(made('anna', look, id));
    assertWellFormed(card, id);
    assert.equal(viewBox(card), '0 0 300 400');
    assert.ok(card.includes(`<image href="${url}${data}"`) && card.includes('preserveAspectRatio="xMidYMid slice"'), `${id} is not shown`);
    // The drawing is the whole card: neither the face word nor the look changes it.
    assert.equal(withDrawings.self(made('otto', { hair: 'bald' }, id)), card);
  }
  // Somebody else's portrait, the cover figure and an id that is no drawing are not faces to be taken.
  const drawn = art.self(made('anna', look));
  for (const id of ['huld', 'k_figure', 'face_03', 'constructor', '']) {
    const card = withDrawings.self(made('anna', look, id));
    assert.ok(!card.includes('<image'), `${id} was shown as a face`);
    assert.equal(card, drawn);
  }
  assert.equal(withDrawings.self(made('anna', look)), drawn);
});

test('nobody already in the game is drawn differently', () => {
  // Fingerprints of drawings as they were before the protagonist could be made. If one of these fails, somebody
  // in the game has changed on the page: that is only ever done on purpose, and then the fingerprint is changed with it.
  const print = (svg: string): string => createHash('sha256').update(svg).digest('hex').slice(0, 16);
  assert.equal(print(art.cover()), 'b38af8e22de8660a', 'the cover');
  const prints: Readonly<Record<string, string>> = { k: '6d2c756798935b4d', willem: '923ffc3a1f765611', leni: 'a840235daef51331', magistrate: '3561f9a7ecfd6978' };
  for (const { id, look } of CAST) assert.equal(print(art.portrait(id, look)), prints[id], `the portrait of ${id}`);
  const people: FigureOnStage[] = CAST.map((c, i) => ({ anchor: ['by_door', 'middle', 'bed', 'desk'][i] as string, character: c.id, look: c.look }));
  assert.equal(print(art.scene('bedroom', people, { inverted: false, closeness: 0 })), '772e4071bff6462f', 'the cast standing in the bedroom');
});
