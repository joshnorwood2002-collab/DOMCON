// Checks the pen itself: its randomness is seeded, its hatching stays inside
// its shape and out of its holes, and bare paper comes back when asked for.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pen, area, clipToRect, hull, inside, makeRng, oval, rect, smooth } from './pen.ts';
import type { Pt } from './pen.ts';

/** Every point of the path data in the SVG's stroked paths of one colour. */
function points(svg: string, colour: string): Pt[] {
  const out: Pt[] = [];
  for (const m of svg.matchAll(/<path d="([^"]+)" fill="none" stroke="(#[0-9A-F]+)"/g)) {
    if (m[2] !== colour) continue;
    const nums = (m[1] as string).match(/-?\d+(?:\.\d+)?/g) ?? [];
    for (let i = 0; i + 1 < nums.length; i += 2) out.push([Number(nums[i]), Number(nums[i + 1])]);
  }
  return out;
}

test('a seed always gives the same numbers, and different seeds different ones', () => {
  const a = makeRng('plate/bedroom');
  const b = makeRng('plate/bedroom');
  const c = makeRng('plate/offices');
  const as = Array.from({ length: 20 }, () => a.next());
  assert.deepEqual(as, Array.from({ length: 20 }, () => b.next()));
  assert.notDeepEqual(as, Array.from({ length: 20 }, () => c.next()));
  for (const v of as) assert.ok(v >= 0 && v < 1);
  const g = makeRng(7);
  for (let i = 0; i < 200; i++) {
    const n = g.int(2, 5);
    assert.ok(n >= 2 && n <= 5 && Number.isInteger(n));
    assert.ok(Math.abs(g.gauss()) < 3.6);
  }
  assert.notEqual(makeRng('x').fork('a').next(), makeRng('x').fork('b').next());
});

test('the same drawing twice is the same text', () => {
  const draw = (): string => {
    const pen = new Pen('same');
    pen.rule(40, 30, 0, 400, 300);
    pen.tone(rect(20, 20, 200, 150), 0.7, { holes: [oval(120, 90, 30, 30)] });
    pen.poly(rect(20, 20, 200, 150), true);
    pen.curve(oval(300, 200, 40, 30), true);
    pen.blot(350, 60, 10);
    pen.letters('K. 1914', 30, 260, 20);
    return pen.svg(400, 300);
  };
  assert.equal(draw(), draw());
});

test('hatching, scribble and tone stay inside the shape and out of the holes', () => {
  const shape = rect(100, 100, 300, 200);
  const hole = oval(250, 200, 60, 50, 16);
  for (const level of [0.2, 0.45, 0.65, 0.95]) {
    const pen = new Pen('holes' + level);
    pen.tone(shape, level, { holes: [hole], over: 2 });
    assert.ok(pen.strokes > 5);
    const pts = points(pen.svg(500, 400), '#16130F');
    assert.ok(pts.length > 20);
    for (const [x, y] of pts) {
      assert.ok(x > 88 && x < 412 && y > 88 && y < 312, `level ${level}: a stroke strays to ${x},${y}`);
      // Nothing well inside the hole: strokes may run a couple of units over its edge, as a hand does.
      assert.ok(!inside(oval(250, 200, 50, 40, 16), x, y), `level ${level}: a stroke ends inside the hole at ${x},${y}`);
    }
  }
});

test('a masked line is not drawn behind what stands in front of it', () => {
  const pen = new Pen('mask');
  pen.line([0, 100], [400, 100], { mask: [rect(150, 50, 100, 100)], wob: 0.2, over: 0 });
  const pts = points(pen.svg(400, 200), '#16130F');
  assert.ok(pts.length >= 4);
  for (const [x] of pts) assert.ok(x < 158 || x > 242, `the line shows at x=${x}`);
});

test('erasing brings back bare paper, and the ruling with it', () => {
  const pen = new Pen('erase');
  pen.rule(40, 30, 0, 400, 300);
  pen.tone(rect(0, 0, 400, 300), 0.9);
  pen.erase(rect(100, 50, 200, 200), 3);
  pen.line([120, 150], [280, 150]);
  const svg = pen.svg(400, 300);
  const eraseAt = svg.indexOf('fill="#E9E1CF" stroke="#E9E1CF"');
  assert.ok(eraseAt > 0, 'an erased shape with its halo');
  assert.ok(svg.indexOf('stroke="#CFC7B4"', eraseAt) > eraseAt, 'the ruling is drawn again over the erased shape');
  assert.ok(svg.lastIndexOf('stroke="#16130F"') > eraseAt, 'later strokes lie on top of it');
  assert.ok((svg.match(/<path/g) ?? []).length < 12, 'a few elements, not one for each stroke');
});

test('geometry helpers', () => {
  assert.equal(area(rect(0, 0, 10, 5)), 50);
  const h = hull([[0, 0], [10, 0], [5, 2], [10, 10], [0, 10], [4, 4]]);
  assert.equal(h.length, 4);
  // A diamond that overhangs a square on all four sides: what is left is the square less its four corners.
  const clipped = clipToRect([[-25, 50], [50, -25], [125, 50], [50, 125]], 0, 0, 100, 100);
  for (const [x, y] of clipped) assert.ok(x >= -1e-9 && x <= 100 + 1e-9 && y >= -1e-9 && y <= 100 + 1e-9);
  assert.ok(Math.abs(area(clipped) - 8750) < 1e-6);
  assert.ok(smooth([[0, 0], [10, 10], [20, 0]], 4).length > 6);
  assert.ok(inside(rect(0, 0, 10, 10), 5, 5) && !inside(rect(0, 0, 10, 10), 15, 5));
});
