// Where the marks of a picture go: a mark with room stays where it points,
// marks that would lie on each other are parted by the shorter way and share
// the move, none leaves the plate, and no place of the game's own script has
// two marks on each other at any width a plate is shown at.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createArt } from '../art/index.ts';
import { loadStoryDir } from '../story/load.ts';
import { parseStory } from '../story/parse.ts';
import { marksApart, placeMarks } from './marklayout.ts';
import type { Point } from './marklayout.ts';

/** A mark's square, as the stylesheet has it. */
const MARK = 44;
/** A phone's plate: 360 wide, 5 to 3. */
const W = 360;
const H = 216;

const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

function assertInside(at: readonly Point[], width: number, height: number, where: string): void {
  for (const p of at) {
    assert.ok(p.x >= MARK / 2 - 0.001 && p.x <= width - MARK / 2 + 0.001 && p.y >= MARK / 2 - 0.001 && p.y <= height - MARK / 2 + 0.001, `${where}: a mark at ${p.x.toFixed(1)}, ${p.y.toFixed(1)} is wholly on a plate ${width} by ${height}`);
  }
}

test('marks with room between them stay exactly where they point', () => {
  const wanted = [
    { x: 60, y: 60 },
    { x: 150, y: 60 },
    { x: 60, y: 150 },
    { x: 300, y: 180 },
  ];
  assert.deepEqual(placeMarks(wanted, W, H, MARK), wanted);
  assert.deepEqual(placeMarks([], W, H, MARK), []);
  // Squares that touch along an edge are not on each other.
  const touching = [
    { x: 100, y: 100 },
    { x: 144, y: 100 },
    { x: 100, y: 144 },
  ];
  assert.deepEqual(placeMarks(touching, W, H, MARK), touching);
  assert.equal(marksApart(touching, MARK), true);
});

test('two marks close together are parted by the shorter way, each giving way by half', () => {
  // As in Fräulein Bürstner's room on a phone: the Inspector, and the three young men a little above and to the right.
  const wanted = [
    { x: 194.4, y: 172.1 },
    { x: 208.8, y: 153.4 },
  ];
  assert.equal(marksApart(wanted, MARK), false, 'where they point, the two squares lie on each other');
  const at = placeMarks(wanted, W, H, MARK);
  assert.equal(marksApart(at, MARK), true, 'placed, they do not');
  assertInside(at, W, H, 'two marks');
  const [inspector, men] = at as [Point, Point];
  // Up and down is the shorter way: the squares overlap by 25.3 that way and by 29.6 across.
  assert.equal(inspector.x, 194.4);
  assert.equal(men.x, 208.8);
  assert.ok(Math.abs(inspector.y - men.y - MARK) < 0.001, 'they end exactly a square apart, and no further');
  assert.ok(Math.abs(far(inspector, wanted[0] as Point) - far(men, wanted[1] as Point)) < 0.001, 'each has moved as far as the other');
  assert.ok(far(inspector, wanted[0] as Point) < 13, 'and neither by as much as its own dot is across');
  assert.ok(inspector.y > men.y, 'the lower one went down and the upper one up');
});

test('a mark against the edge of the plate cannot give way: the other makes the whole move', () => {
  const wanted = [
    { x: 100, y: 205 },
    { x: 104, y: 180 },
  ];
  const at = placeMarks(wanted, W, H, MARK);
  assert.equal(marksApart(at, MARK), true);
  assertInside(at, W, H, 'at the foot of the plate');
  // The first is brought wholly onto the plate (its square cannot hang over the foot), and stays there.
  assert.deepEqual(at[0], { x: 100, y: H - MARK / 2 });
  assert.deepEqual(at[1], { x: 104, y: H - MARK / 2 - MARK });
});

test('marks that point at the very same place, or outside the plate, are still set apart and on it', () => {
  const same = placeMarks(
    [
      { x: 180, y: 108 },
      { x: 180, y: 108 },
      { x: 180, y: 108 },
    ],
    W,
    H,
    MARK,
  );
  assert.equal(marksApart(same, MARK), true);
  assertInside(same, W, H, 'three at one place');
  for (const p of same) assert.ok(far(p, { x: 180, y: 108 }) <= MARK * Math.SQRT2 + 0.001, 'none goes further than the next square');

  const corner = placeMarks(
    [
      { x: -40, y: -40 },
      { x: 2, y: 3 },
      { x: 900, y: 900 },
    ],
    W,
    H,
    MARK,
  );
  assert.equal(marksApart(corner, MARK), true);
  assertInside(corner, W, H, 'pointing off the plate');
  assert.deepEqual(corner[2], { x: W - MARK / 2, y: H - MARK / 2 });
});

test('a crowd in a corner: every mark has a place of its own, and the crowd is kept together round what it points at', () => {
  // Twelve marks that all point into the top left corner, where the edges leave nowhere to give way to.
  const wanted: Point[] = [];
  for (let i = 0; i < 12; i++) wanted.push({ x: 24 + (i % 4) * 3, y: 24 + Math.floor(i / 4) * 3 });
  const at = placeMarks(wanted, W, H, MARK);
  assert.equal(at.length, 12);
  assert.equal(marksApart(at, MARK), true);
  assertInside(at, W, H, 'a crowd in a corner');
  // Eased apart pair by pair, such a crowd is strung out along the top of the plate, the last of it 260 pixels from
  // the corner. Each taking the nearest free place in turn, they make a block of four rows there instead.
  at.forEach((p, i) => assert.ok(far(p, wanted[i] as Point) <= MARK * 3.5, `mark ${i + 1} is ${far(p, wanted[i] as Point).toFixed(0)} pixels from where it points: no further than the block is across`));
  assert.deepEqual(at[0], wanted[0], 'the first of them has the place it points at');
  // The same every time.
  assert.deepEqual(placeMarks(wanted, W, H, MARK), at);
});

test('while the plate has as many whole squares as there are marks, none is left on another', () => {
  // The narrowest plate there is, the right-hand column of a wide page at its least: six squares across and three down.
  const width = 272;
  const height = 163;
  for (const count of [9, 14, 18]) {
    // All pointing at one place in the middle; and strung along one line, as people are along a corridor.
    const heap: Point[] = [];
    const line: Point[] = [];
    for (let i = 0; i < count; i++) {
      heap.push({ x: 140, y: 80 });
      line.push({ x: 20 + (i * 232) / (count - 1), y: 96 + (i % 2) * 6 });
    }
    for (const [name, wanted] of [['a heap', heap], ['a line', line]] as const) {
      const at = placeMarks(wanted, width, height, MARK);
      assert.equal(at.length, count);
      assert.equal(marksApart(at, MARK), true, `${count} marks in ${name}: none lies on another`);
      assertInside(at, width, height, `${count} marks in ${name}`);
    }
  }
});

test('the plate cannot hold more squares than it has room for: then nothing is lost and nothing leaves the plate', () => {
  const wanted: Point[] = [];
  for (let i = 0; i < 40; i++) wanted.push({ x: 90, y: 60 });
  const at = placeMarks(wanted, 132, 88, MARK);
  assert.equal(at.length, 40);
  assertInside(at, 132, 88, 'too many');
  // A plate smaller than one mark puts it in the middle.
  assert.deepEqual(placeMarks([{ x: 5, y: 5 }], 30, 18, MARK), [{ x: 15, y: 9 }]);
});

// ---------------------------------------------------------------- the game's own places

const here = path.dirname(fileURLToPath(import.meta.url));
const parsed = parseStory(await loadStoryDir(path.join(here, '..', '..', 'story')));
assert.ok(parsed.story, 'the script compiles');
const story = parsed.story;
const anchors = createArt().sceneAnchors();

/** The narrowest and the widest a plate is shown, and sizes between: the right-hand column of a wide page is 272 to 380 across, a phone's page 320 to 560. */
const WIDTHS = [272, 300, 320, 360, 380, 390, 414, 430, 480, 560];

interface Marked {
  readonly where: string;
  readonly labels: readonly string[];
  /** In the picture's own units, 1000 by 600. */
  readonly points: readonly Point[];
}

/** Every place of the script on each of its plates, with one mark for each anchor it uses: more than are ever shown together. */
function places(): Marked[] {
  const out: Marked[] = [];
  for (const location of Object.values(story.locations)) {
    for (const plate of location.art) {
      const table = anchors[plate.id];
      if (!table) continue;
      const seen = new Set<string>();
      const labels: string[] = [];
      const points: Point[] = [];
      for (const entry of [...location.spots, ...location.ways]) {
        const at = table[entry.anchor];
        // Two things at one anchor are one thing at different times (a door, and the way through it once it has been opened).
        if (!at || seen.has(entry.anchor)) continue;
        seen.add(entry.anchor);
        labels.push(entry.label);
        points.push({ x: at.x, y: at.y });
      }
      if (points.length > 0) out.push({ where: `${location.id} on the plate "${plate.id}"`, labels, points });
    }
  }
  return out;
}

test('in every place of the script, at every width a plate is shown at, no mark lies on another and each stays by what it points at', () => {
  const all = places();
  assert.ok(all.length > 20, `the script has places with marks (${all.length})`);
  assert.ok(
    all.some((place) => WIDTHS.some((width) => !marksApart(place.points.map((p) => ({ x: (p.x / 1000) * width, y: (p.y / 600) * width * 0.6 })), MARK))),
    'some of them have things too close together for their marks, so that this test has something to find',
  );
  for (const place of all) {
    for (const width of WIDTHS) {
      const height = width * 0.6;
      const wanted = place.points.map((p) => ({ x: (p.x / 1000) * width, y: (p.y / 600) * height }));
      const at = placeMarks(wanted, width, height, MARK);
      const where = `${place.where}, ${width} wide`;
      assert.equal(at.length, wanted.length);
      assert.equal(marksApart(at, MARK), true, `${where}: no mark lies on another (${place.labels.join(' | ')})`);
      assertInside(at, width, height, where);
      at.forEach((p, i) => {
        // Measured from where the mark would stand by itself: on the plate, as near to its anchor as its square allows.
        const alone = placeMarks([wanted[i] as Point], width, height, MARK)[0] as Point;
        assert.ok(far(p, alone) <= MARK, `${where}: "${place.labels[i]}" is moved ${far(p, alone).toFixed(1)} pixels, no further than one mark's width`);
      });
    }
  }
});
