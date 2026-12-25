// Where the numbered marks of a picture go. Each mark points at a thing or a
// person in the plate and is a square to put a thumb on, so two things that
// stand close together in the drawing would have their marks on top of each
// other. Here they are moved apart: no further than is needed, both sharing
// the move, and never out of the plate. Pure sums, so that they can be
// tested without a browser.

export interface Point {
  readonly x: number;
  readonly y: number;
}

interface Placed {
  x: number;
  y: number;
}

type Way = 'x' | 'y';

/** Less than this is not counted as lying on another: it is lost in the rounding of a position anyway. */
const SLACK = 0.01;
/** How often the marks are gone through while they are eased apart. */
const PASSES = 120;
/** Where each mark takes a place in turn, a free one is looked for on a lattice this fine, in pixels. */
const STEP = 2;

/** How far two squares reach into each other, across and down. They lie on each other when both are more than nothing. */
function overlap(a: Point, b: Point, size: number): { x: number; y: number } {
  return { x: size - Math.abs(b.x - a.x), y: size - Math.abs(b.y - a.y) };
}

function onAnother(a: Point, b: Point, size: number): boolean {
  const over = overlap(a, b, size);
  return over.x > SLACK && over.y > SLACK;
}

/** True when no two of the squares lie on each other. `at` holds their centres; squares that only touch are apart. */
export function marksApart(at: readonly Point[], size: number): boolean {
  for (let i = 0; i < at.length; i++) {
    for (let k = i + 1; k < at.length; k++) {
      const a = at[i];
      const b = at[k];
      if (a && b && onAnother(a, b, size)) return false;
    }
  }
  return true;
}

/**
 * The centres of the marks' squares, one for each point in `wanted` and in
 * the same order. `wanted` is where each mark points, in pixels of a plate
 * `width` by `height`; `size` is the side of a mark's square.
 *
 * A mark that has room stays exactly where it points (or, pointing at the
 * very edge, as near to it as its square can be while wholly on the plate).
 * Marks that would lie on each other are eased apart: each pair is parted
 * along whichever of the two directions needs the smaller move, both giving
 * way by half; one that is against the edge of the plate cannot, and the
 * other then makes the whole move.
 *
 * In a crowd, easing apart can carry a mark a long way from what it points
 * at, or fail to settle. So when any mark has been moved by more than its own
 * width, or marks are still on each other, a second arrangement is made, in
 * which each mark in turn takes the free place nearest to where it points;
 * of the arrangements that have every mark clear of the others, the one that
 * moves its furthest mark least is used. Should neither be clear, the marks
 * are set out in rows and columns, each in the free square nearest to where
 * it points: that cannot fail while the plate has as many whole squares as
 * there are marks. Only a plate too small for them leaves marks on each
 * other, and then they stay as the easing left them.
 */
export function placeMarks(wanted: readonly Point[], width: number, height: number, size: number): Point[] {
  const half = size / 2;
  // A plate smaller than a mark has one place for it: the middle.
  const low = { x: Math.min(half, width / 2), y: Math.min(half, height / 2) };
  const high = { x: Math.max(width - half, width / 2), y: Math.max(height - half, height / 2) };
  const aims: Point[] = wanted.map((p) => ({ x: Math.min(high.x, Math.max(low.x, p.x)), y: Math.min(high.y, Math.max(low.y, p.y)) }));

  /** How far the mark that was moved furthest is from where it points. */
  const furthest = (at: readonly Point[]): number => at.reduce((most, p, i) => Math.max(most, Math.hypot(p.x - (aims[i]?.x ?? p.x), p.y - (aims[i]?.y ?? p.y))), 0);

  /** Moves two marks `need` further apart along one direction, as evenly as the edges allow. Returns how much of it was done. */
  const part = (a: Placed, b: Placed, along: Way, need: number): number => {
    // The one nearer the top or the left goes that way; two at the very same place go their ways in the order they were given.
    const [first, second] = a[along] <= b[along] ? [a, b] : [b, a];
    const roomFirst = first[along] - low[along];
    const roomSecond = high[along] - second[along];
    let moveFirst = Math.min(need / 2, roomFirst);
    const moveSecond = Math.min(need - moveFirst, roomSecond);
    moveFirst = Math.min(need - moveSecond, roomFirst);
    first[along] -= moveFirst;
    second[along] += moveSecond;
    return moveFirst + moveSecond;
  };

  /** Every pair that lies on each other is parted, again and again until none does (or the passes run out). */
  const easedApart = (): Point[] => {
    const at: Placed[] = aims.map((p) => ({ x: p.x, y: p.y }));
    for (let pass = 0; pass < PASSES; pass++) {
      let moved = false;
      for (let i = 0; i < at.length; i++) {
        for (let k = i + 1; k < at.length; k++) {
          const a = at[i];
          const b = at[k];
          if (!a || !b) continue;
          const over = overlap(a, b, size);
          if (over.x <= SLACK || over.y <= SLACK) continue;
          moved = true;
          // The shorter way apart first; if the edges did not allow all of it, the other way.
          const [near, far]: [Way, Way] = over.x <= over.y ? ['x', 'y'] : ['y', 'x'];
          if (part(a, b, near, over[near]) < over[near] - SLACK) part(a, b, far, over[far]);
        }
      }
      if (!moved) break;
    }
    return at;
  };

  /**
   * In the order given, each mark takes the free place nearest to where it
   * points. The places tried are `step` apart, counted from the top left; with
   * `own` set, the very place the mark points at is tried as well.
   */
  const eachInTurn = (step: number, own: boolean): Point[] => {
    const at: Point[] = [];
    for (const aim of aims) {
      // With no free place at all the plate cannot hold them, and the mark stays where it points.
      let best: Point = aim;
      let bestDistance = Infinity;
      const consider = (x: number, y: number): void => {
        const distance = (x - aim.x) ** 2 + (y - aim.y) ** 2;
        if (distance >= bestDistance) return;
        const here = { x, y };
        if (at.some((other) => onAnother(here, other, size))) return;
        best = here;
        bestDistance = distance;
      };
      if (own) consider(aim.x, aim.y);
      for (let y = low.y; y <= high.y + SLACK; y += step) {
        for (let x = low.x; x <= high.x + SLACK; x += step) consider(x, y);
      }
      at.push(best);
    }
    return at;
  };

  const eased = easedApart();
  if (marksApart(eased, size) && furthest(eased) <= size) return eased;
  let clear = [eased, eachInTurn(STEP, true)].filter((at) => marksApart(at, size));
  if (clear.length === 0) clear = [eachInTurn(size, false)].filter((at) => marksApart(at, size));
  // Not even in rows and columns: the plate cannot hold them.
  return clear.reduce((best, at) => (furthest(at) < furthest(best) ? at : best), clear[0] ?? eased);
}
