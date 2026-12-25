// The last night, in the order of the walk: the empty square, the bridge and
// the quarry. Three night pictures out of doors and one evening: the same
// moon stands in each sky, and the sky is the darkest broad thing on each
// page, darkest overhead. What the moon shines on (paving, water, cut stone,
// roofs) is nearly bare paper, and what stands up throws its shadow toward us
// (shorter than so low a moon would throw it: a true one would cross the
// whole page). Houses a long way off are paler than the sky behind them,
// though the moon is behind them too: on a small screen a town has to stand
// out from the night. Nobody is in the pictures but the people the game puts
// there.
//
// None of the three is a room, so each is set out by hand: a camera (the
// vanishing point and the depth, as st.view() takes them), places given in
// eye-heights and projected with see(), and the surfaces of ./town-kit.ts. The
// anchors are worked out from the same places, beside the things they belong
// to.

import type { HatchStyle, LineStyle, Pt } from '../pen.ts';
import { WIDTH, clipToRect, hull, lerp, mix, oval, strip } from '../pen.ts';
import type { Anchor, Plate, Stage } from '../plate.ts';
import { ADULT, PLATE_H, PLATE_W, lamp, spot } from '../plate.ts';
import { band, cobbles, ghosts, moon, onPage, surface } from './town-kit.ts';

// ================================================================ what the three share

interface Cam {
  /** The vanishing point: vx across the page, hy the height of the eye. */
  readonly vx: number;
  readonly hy: number;
  /** Plate units to one eye-height at distance 1. */
  readonly depth: number;
}

/** A place in the picture: X eye-heights to our right, Y above the ground we stand on, Z away from us. */
function see(c: Cam, X: number, Y: number, Z: number): Pt {
  const z = Math.max(Z, 0.05);
  return [c.vx + (c.depth * X) / z, c.hy + (c.depth * (1 - Y)) / z];
}

/** Where somebody stands on the ground, and how tall an adult is there. */
function feet(c: Cam, X: number, Z: number): Anchor {
  const p = see(c, X, 0, Z);
  return { x: Math.round(p[0]), y: Math.round(p[1]), scale: Math.round((ADULT * c.depth) / Z) };
}

/** A mark on a thing. */
function on(p: Pt): Anchor {
  return spot(Math.round(p[0]), Math.round(p[1]));
}

/** The moon of that night is the same size in all three skies. */
const MOON_R = 23;

/** The part of a line that is on the page, if any of it is. */
function kept(st: Stage, a: Pt, b: Pt): [Pt, Pt] | null {
  const m = st.court ? 12 : 24;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let t0 = 0;
  let t1 = 1;
  const side = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  if (!side(-dx, a[0] - m) || !side(dx, PLATE_W - m - a[0]) || !side(-dy, a[1] - m * 0.8) || !side(dy, PLATE_H - m * 0.8 - a[1])) return null;
  return [t0 === 0 ? a : [a[0] + dx * t0, a[1] + dy * t0], t1 === 1 ? b : [a[0] + dx * t1, a[1] + dy * t1]];
}

/** A line through several points, cut where it leaves the page: the pieces left. */
function pieces(st: Stage, pts: readonly Pt[]): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = kept(st, pts[i] as Pt, pts[i + 1] as Pt);
    if (seg && run.length > 0 && run[run.length - 1] === seg[0]) {
      run.push(seg[1]);
      continue;
    }
    if (run.length > 1) out.push(run);
    run = seg ? [seg[0], seg[1]] : [];
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** Ink along a line, as much of it as is on the page. */
function ink(st: Stage, pts: readonly Pt[], style: LineStyle = {}): void {
  for (const piece of pieces(st, pts)) st.pen.poly(piece, false, style);
}

/** Tone straight from the pen, kept on the page and out of the lights: for what is as dark in one manner as in the other. */
function dark(st: Stage, poly: readonly Pt[], level: number, style: HatchStyle = {}): void {
  const p = onPage(st, poly);
  if (p.length >= 3) st.pen.tone(p, level, { holes: st.lights, ...style });
}

/** A shape with its tone and its outline, both kept on the page. */
function solid(st: Stage, poly: readonly Pt[], level: number, style: HatchStyle & { passes?: number; lw?: number } = {}): void {
  const { passes = 2, lw = WIDTH.line, ...hatch } = style;
  const p = onPage(st, poly);
  if (p.length >= 3 && level > 0.03) st.pen.tone(p, level, hatch);
  ink(st, [...poly, poly[0] as Pt], { passes, w: lw });
}

/** Lines that are ink on the light page and bare paper on the dark one. */
function edges(st: Stage, lines: readonly (readonly Pt[])[], w: number = WIDTH.line, passes = 2): void {
  if (st.court) ghosts(st, lines.flatMap((l) => pieces(st, l)), Math.max(1.3, w * 0.8));
  else for (const l of lines) ink(st, l, { passes, w });
}

/**
 * Small marks (joints, cracks, blades of grass): thin ink on the light page,
 * the paper's own colour on the dark one. The pen keeps strokes of one kind
 * together, where the first of them was drawn; `over` says that these lie on
 * a tone laid since the last marks, and must be kept apart to stay on top.
 */
function marks(st: Stage, lines: readonly (readonly Pt[])[], o = 0.7, over = false): void {
  for (const l of lines) ink(st, l, st.court ? { passes: 1, w: WIDTH.line, ink: 'paper', o: over ? 0.88 : 0.9 } : { passes: 1, w: WIDTH.fine, o });
}

/** A shadow on moonlit ground: level strokes. The dark page has none, its ground is dark already. */
function shadow(st: Stage, poly: readonly Pt[], gap = 4.2, angle = 3): void {
  if (st.court) return;
  const p = onPage(st, poly);
  if (p.length >= 3) st.pen.hatch(p, { angle, gap, w: WIDTH.fine, holes: st.lights, skip: 0.05, over: 1, len: 130 });
}

/** A long thin shadow, as a post throws: a few strokes laid along it. */
function rake(st: Stage, a: Pt, b: Pt, w0: number, w1: number, o = 0.85): void {
  if (st.court) return;
  const n = Math.max(1, Math.round(Math.max(w0, w1) / 2.6));
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / len;
  const ny = (b[0] - a[0]) / len;
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1) - 0.5;
    ink(st, [[a[0] + nx * w0 * t, a[1] + ny * w0 * t], [b[0] + nx * w1 * t, b[1] + ny * w1 * t]], { passes: 1, w: WIDTH.fine, o });
  }
}

/** A line given by a few of its points: how high (the second number) at each place along it (the first). */
type Profile = readonly (readonly [number, number])[];

/** The height of a profile at x: the line through its points, level beyond its ends. */
function heightAt(line: Profile, x: number): number {
  const first = line[0] as readonly [number, number];
  if (x <= first[0]) return first[1];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i] as readonly [number, number];
    const b = line[i + 1] as readonly [number, number];
    if (x <= b[0]) return b[0] === a[0] ? b[1] : lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
  }
  return (line[line.length - 1] as readonly [number, number])[1];
}

/**
 * The sky of that night: darkest overhead and paler down toward the roofs,
 * where the moon's light is in the air. `to` is how far down the page it
 * comes, `holes` what stands against it, `lights` the lights it keeps out of.
 */
function nightSky(st: Stage, to: number, holes: readonly (readonly Pt[])[], lights: readonly (readonly Pt[])[] = st.lights): void {
  const all: Pt[] = [[-20, -20], [PLATE_W + 20, -20], [PLATE_W + 20, to], [-20, to]];
  const bare = [...lights, ...holes];
  if (st.court) {
    surface(st, all, { day: 0.6, dark: 0.94, angle: -52, holes: bare, ignoreLights: true });
    return;
  }
  surface(st, all, { day: 0.58, angle: -52, holes: bare, ignoreLights: true });
  st.pen.hatch(onPage(st, all), { angle: -18, gap: 3.2, w: WIDTH.fine, holes: bare, len: 90, over: 3, skip: 0.05, fade: [[500, 16], [500, Math.max(120, to * 0.62)]] });
}

/**
 * Thin things against the night sky (twigs, a cross on a roof): on the light
 * page ink, with a little paper kept clear along it so that it shows on the
 * dark; on the dark page only the paper.
 */
function thin(st: Stage, lines: readonly (readonly Pt[])[], w: number = WIDTH.fine, passes = 2): void {
  const drawn = lines.flatMap((l) => pieces(st, l));
  const strips: Pt[][] = [];
  for (const l of drawn) for (let i = 0; i + 1 < l.length; i++) strips.push(strip(l[i] as Pt, l[i + 1] as Pt, st.court ? 1.5 : 3.4));
  st.pen.eraseAll(strips);
  if (!st.court) for (const l of drawn) st.pen.poly(l, false, { passes, w });
}

// ================================================================ the square

const SQ: Cam = { vx: 380, hy: 250, depth: 640 };
const SQ_MOON: Pt = [455, 70];
/**
 * The lane lies lower than the square and runs away from us, under where we
 * stand, to the flight at its end: the wall of the house along its left side,
 * the wall that holds the square up along its right, the distance at which
 * the first step stands, and the corner where the house ends.
 */
const LANE = { wall: -1.4, edge: 0.9, foot: 4.9, corner: 6.9, steps: 5, rise: 0.13, tread: 0.3 } as const;
/** How far below the square the lane lies, and how far off the last of the steps is. */
const LANE_DEEP = LANE.steps * LANE.rise;
const LANE_TOP = LANE.foot + (LANE.steps - 1) * LANE.tread;
/** How far off the houses at the back of the square are. */
const SQ_BACK = 24;
const SQ_LAMP = { X: 8, Z: 11.5, size: 28 } as const;
const SQ_LAMP_FOOT = see(SQ, SQ_LAMP.X, 0, SQ_LAMP.Z);

interface Front {
  readonly x0: number;
  readonly x1: number;
  readonly eaves: number;
  /** A gable to the square, a roof whose ridge runs along it, or the way out of the square between two houses. */
  readonly roof: 'gable' | 'ridge' | 'street';
  readonly rise: number;
  /** How high one floor is. */
  readonly floor: number;
}

const SQ_ROW: readonly Front[] = [
  { x0: -5.4, x1: -1.6, eaves: 4.3, roof: 'ridge', rise: 1.1, floor: 1.5 },
  { x0: -1.6, x1: 1.9, eaves: 4.7, roof: 'gable', rise: 1.5, floor: 1.4 },
  { x0: 1.9, x1: 5.2, eaves: 3.6, roof: 'ridge', rise: 1.0, floor: 1.55 },
  { x0: 5.2, x1: 6.5, eaves: 2.1, roof: 'street', rise: 0.5, floor: 1.5 },
  { x0: 6.5, x1: 11.4, eaves: 5.5, roof: 'ridge', rise: 1.3, floor: 1.42 },
  { x0: 11.4, x1: 14.6, eaves: 4.3, roof: 'gable', rise: 1.6, floor: 1.5 },
  { x0: 14.6, x1: 19.7, eaves: 5.0, roof: 'ridge', rise: 1.2, floor: 1.62 },
  { x0: 19.7, x1: 24.4, eaves: 4.4, roof: 'gable', rise: 1.5, floor: 1.45 },
];

const square: Plate = {
  id: 'square',
  anchors: {
    steps: on(see(SQ, (LANE.wall + LANE.edge) / 2, -LANE_DEEP / 2, LANE.foot + 0.7)),
    lamp: on([SQ_LAMP_FOOT[0], SQ_LAMP_FOOT[1] - SQ_LAMP.size * 2.3]),
    middle: feet(SQ, 1.95, 4.2),
    far: feet(SQ, 3.2, 13),
  },
  draw(st) {
    const c = SQ;
    const L = LANE;
    st.view({ vp: [c.vx, c.hy], depth: c.depth });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('square');
    const P = (X: number, Y: number, Z: number): Pt => see(c, X, Y, Z);
    const deep = LANE_DEEP;
    /** Where the riser of each step stands, and how high its foot is. */
    const stepZ = (k: number): number => L.foot + k * L.tread;
    const stepY = (k: number): number => -deep + k * L.rise;

    moon(st, SQ_MOON, MOON_R);
    const foot = SQ_LAMP_FOOT;
    lamp(st, foot, { kind: 'street', size: SQ_LAMP.size, halo: 46, y: foot[1] });
    // The pool the lamp throws on the paving.
    const pool = { x: foot[0] + 3, y: foot[1] + 3, rx: 112, ry: 13 } as const;
    st.light(oval(pool.x, pool.y, pool.rx, pool.ry, 14));
    const inPool = (p: Pt): boolean => ((p[0] - pool.x) / (pool.rx + 8)) ** 2 + ((p[1] - pool.y) / (pool.ry + 4)) ** 2 < 1;

    // The back of the square, flat on: house fronts a long way off, and between two of them the street that leaves it.
    const yG = P(0, 0, SQ_BACK)[1];
    const k = c.depth / SQ_BACK;
    const bx = (X: number): number => c.vx + k * X;
    const by = (Y: number): number => c.hy + k * (1 - Y);
    const box = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[bx(x0), by(y1)], [bx(x1), by(y1)], [bx(x1), by(y0)], [bx(x0), by(y0)]];
    const xc = P(L.wall, 0, L.corner)[0];
    const cut = (poly: readonly Pt[]): Pt[] => clipToRect(poly, xc, -200, PLATE_W + 60, PLATE_H + 60);
    const fronts = SQ_ROW.map((h) => {
      const x0 = bx(h.x0);
      const x1 = bx(h.x1);
      const yE = by(h.eaves);
      const yT = by(h.eaves + h.rise);
      const wall: Pt[] = h.roof === 'gable' ? [[x0, yE], [(x0 + x1) / 2, yT], [x1, yE], [x1, yG], [x0, yG]] : [[x0, yE], [x1, yE], [x1, yG], [x0, yG]];
      const roof: Pt[] = h.roof === 'gable' ? [] : [[x0 + (h.roof === 'street' ? 4 : 0), yT], [x1 - (h.roof === 'street' ? 4 : 0), yT], [x1, yE], [x0, yE]];
      const outline: Pt[] = h.roof === 'gable' ? wall : [roof[0] as Pt, roof[1] as Pt, [x1, yE], [x1, yG], [x0, yG], [x0, yE]];
      return { h, x0, x1, yE, yT, wall: cut(wall), roof: cut(roof), outline: cut(outline) };
    });
    const stacks: Pt[][] = [];
    for (const f of fronts) {
      if (f.h.roof !== 'ridge') continue;
      for (const t of [0.22, 0.71]) {
        const x = lerp(f.x0, f.x1, t);
        if (x < xc + 12) continue;
        stacks.push([[x, f.yT - 15], [x + 10, f.yT - 15], [x + 10, f.yT + 1], [x, f.yT + 1]]);
      }
    }

    // The house on the lane: its wall runs away from us to the corner where the square begins, and goes down with the steps.
    const side = (z0: number, z1: number, y0: number, y1: number): Pt[] => [P(L.wall, y1, z0), P(L.wall, y1, z1), P(L.wall, y0, z1), P(L.wall, y0, z0)];
    const house: Pt[] = [P(L.wall, 9, 1.5), P(L.wall, 9, L.corner), P(L.wall, 0, L.corner), P(L.wall, 0, LANE_TOP)];
    for (let i = L.steps - 1; i >= 0; i--) {
      house.push(P(L.wall, stepY(i), stepZ(i)));
      if (i > 0) house.push(P(L.wall, stepY(i), stepZ(i - 1)));
    }
    house.push(P(L.wall, -deep, 1.5));
    const shutters = [side(3.6, 4.4, 0.95, 2.15), side(5.2, 5.9, 0.95, 2.15)];
    const sills = [side(3.52, 4.48, 0.83, 0.95), side(5.14, 5.96, 0.83, 0.95)];
    // A door on the lane, and the stone before it.
    const doorway = side(2.55, 3.15, -deep, 0.85);
    const lintel = side(2.47, 3.23, 0.85, 0.97);
    // The courses of the wall catch the light: one at the height of the square, one under the windows above, and the big stones below.
    const courses = [side(1.5, L.corner, 0.3, 0.345), side(1.5, L.corner, 2.6, 2.66), side(1.5, stepZ(3), -0.22, -0.196), side(1.5, stepZ(1) - 0.1, -0.44, -0.416)];
    // A rail on the house wall that goes down with the steps: the moon is on its upper side.
    const fall = L.rise / L.tread;
    const railY = (Z: number): number => 0.8 - Math.max(0, LANE_TOP + L.tread - Z) * fall;
    const railZ = [LANE_TOP + 0.6, LANE_TOP + L.tread, L.foot - 0.2];
    const rail: Pt[] = [...railZ.map((Z) => P(L.wall + 0.05, railY(Z) + 0.075, Z)), ...[...railZ].reverse().map((Z) => P(L.wall + 0.05, railY(Z), Z))];

    // The flight: five steps up out of the lane, from wall to wall.
    const risers: Pt[][] = [];
    const treads: Pt[][] = [];
    for (let i = 0; i < L.steps; i++) {
      risers.push([P(L.wall, stepY(i + 1), stepZ(i)), P(L.edge, stepY(i + 1), stepZ(i)), P(L.edge, stepY(i), stepZ(i)), P(L.wall, stepY(i), stepZ(i))]);
      if (i + 1 < L.steps) treads.push([P(L.wall, stepY(i + 1), stepZ(i + 1)), P(L.edge, stepY(i + 1), stepZ(i + 1)), P(L.edge, stepY(i + 1), stepZ(i)), P(L.wall, stepY(i + 1), stepZ(i))]);
    }
    const near = 1.7;
    const laneFloor: Pt[] = [P(L.wall, -deep, L.foot), P(L.edge, -deep, L.foot), P(L.edge, -deep, near), P(L.wall, -deep, near)];
    // The wall that holds the square up, along the right of the lane and of the flight.
    const bank: Pt[] = [P(L.edge, 0, LANE_TOP), P(L.edge, 0, near), P(L.edge, -deep, near)];
    for (let i = 0; i < L.steps; i++) bank.push(P(L.edge, stepY(i), stepZ(i)), P(L.edge, stepY(i + 1), stepZ(i)));
    const kerb = 0.2;

    const ground: Pt[] = [[xc, yG], [PLATE_W + 20, yG], [PLATE_W + 20, PLATE_H + 20], P(L.edge, 0, near), P(L.edge, 0, LANE_TOP), P(L.wall, 0, LANE_TOP), P(L.wall, 0, L.corner)];
    /** The left end of the paving at page height y. */
    const leftOf = (y: number): number => (y > P(0, 0, LANE_TOP)[1] ? c.vx + L.edge * (y - c.hy) : y > P(0, 0, L.corner)[1] ? c.vx + L.wall * (y - c.hy) : xc);
    // The houses stand between the moon and the square: their shadow lies on the far part of it, roofs and all.
    const cast: Pt[] = [[xc, yG], [PLATE_W + 20, yG], [PLATE_W + 20, 322], [948, 320], [926, 337], [846, 321], [704, 320], [682, 338], [596, 322], [540, 310], [470, 322], [404, 334], [340, 322], [xc, 326]];
    const post = { X: L.edge + 0.03, Z: LANE_TOP + 0.02, w: 0.2, h: 0.55 } as const;

    st.wall(() => {
      // ---- the sky, and the far side of the square under it
      nightSky(st, yG, [...fronts.map((f) => f.outline), ...stacks, house]);
      const wins: Pt[][] = [];
      const shut: Pt[][] = [];
      fronts.forEach((f, i) => {
        const h = f.h;
        const street = h.roof === 'street';
        surface(st, f.wall, { day: street ? 0.3 : 0.44 + (i % 2) * 0.07, dark: 0.86, red: true, angle: -62 - (i % 3) * 9 });
        // The roofs have the moon on them.
        if (f.roof.length > 0) surface(st, f.roof, { day: 0.16, dark: 0.92, angle: -12, len: 60 });
        // Windows with nobody behind them, some shuttered, and a door to each house.
        const n = Math.max(1, Math.round((h.x1 - h.x0) / 1.25));
        const door = street ? -1 : Math.floor(r.range(0.25, 0.75) * n);
        for (let row = 0; ; row++) {
          const y0 = row === 0 ? 0.62 : 0.5 + row * h.floor;
          if (y0 + 0.95 > h.eaves) break;
          for (let j = 0; j < n; j++) {
            const X = lerp(h.x0, h.x1, (j + 0.5) / n);
            if (bx(X - 0.4) < xc + 6) continue;
            if (row === 0 && j === door) wins.push(box(X - 0.36, X + 0.36, 0, 1.5));
            else if (row === 0 && r.chance(0.25)) continue;
            else (r.chance(row === 0 ? 0.5 : 0.28) ? shut : wins).push(box(X - 0.26, X + 0.26, y0, y0 + 0.9));
          }
        }
        if (h.roof === 'gable') {
          const X = (h.x0 + h.x1) / 2;
          if (bx(X - 0.2) > xc + 6) wins.push(box(X - 0.2, X + 0.2, h.eaves + 0.15, h.eaves + 0.75));
        }
      });
      for (const s of stacks) surface(st, s, { day: 0.7, dark: 0.9, angle: -80 });
      if (st.court) ghosts(st, [...wins, ...shut].flatMap((w) => pieces(st, [...w, w[0] as Pt])), 1);
      else {
        for (const w of wins) {
          const p = onPage(st, w);
          if (p.length < 3) continue;
          pen.scribble(p, { gap: 2.2, angle: -72, w: WIDTH.line, holes: st.lights });
          ink(st, [...w, w[0] as Pt], { passes: 1, w: WIDTH.fine });
        }
        for (const w of shut) {
          ink(st, [...w, w[0] as Pt], { passes: 2, w: WIDTH.fine });
          ink(st, [mix(w[0] as Pt, w[1] as Pt, 0.5), mix(w[3] as Pt, w[2] as Pt, 0.5)], { passes: 1, w: WIDTH.fine });
          const p = onPage(st, w);
          if (p.length >= 3) pen.hatch(p, { gap: 3.2, angle: 4, w: WIDTH.hair, holes: st.lights, over: 0 });
        }
        for (const f of fronts) {
          if (f.outline.length < 3) continue;
          ink(st, [...f.outline, f.outline[0] as Pt], { passes: 2, w: WIDTH.line });
          if (f.h.roof !== 'gable') ink(st, [[Math.max(f.x0, xc), f.yE], [f.x1, f.yE]], { passes: 2, w: WIDTH.line });
        }
        for (const s of stacks) pen.poly(s, true, { passes: 2, w: WIDTH.fine });
      }

      // ---- the house on the lane
      surface(st, house, { day: 0.68, dark: 0.9, angle: -72, holes: [...shutters, ...sills, doorway, lintel, rail, ...(st.court ? [] : courses)] });
      if (st.court) ghosts(st, courses.flatMap((q) => pieces(st, [q[3] as Pt, q[2] as Pt])), 1.3);
      for (const s of shutters) surface(st, s, { day: 0.88, dark: 0.95, angle: -86 });
      surface(st, doorway, { day: 0.9, dark: 0.96, angle: -84 });
      if (!st.court) {
        for (const s of shutters) {
          ink(st, [...s, s[0] as Pt], { passes: 2, w: WIDTH.line });
          ink(st, [mix(s[0] as Pt, s[1] as Pt, 0.5), mix(s[3] as Pt, s[2] as Pt, 0.5)], { passes: 1, w: WIDTH.fine });
        }
        for (const s of sills) ink(st, [s[3] as Pt, s[2] as Pt], { passes: 2, w: WIDTH.fine });
        ink(st, [doorway[3] as Pt, doorway[0] as Pt, doorway[1] as Pt, doorway[2] as Pt], { passes: 2, w: WIDTH.line });
        ink(st, [P(L.wall, 0, L.corner), P(L.wall, 9, L.corner)], { passes: 3, w: WIDTH.bold });
        ink(st, [P(L.wall, 0, LANE_TOP), P(L.wall, 0, L.corner)], { passes: 2, w: WIDTH.line });
        ink(st, railZ.map((Z) => P(L.wall + 0.05, railY(Z) - 0.01, Z)), { passes: 3, w: WIDTH.line });
        ink(st, railZ.map((Z) => P(L.wall + 0.05, railY(Z) + 0.085, Z)), { passes: 1, w: WIDTH.fine });
        for (const Z of [LANE_TOP + 0.5, LANE_TOP - 0.35, L.foot + 0.1]) ink(st, [P(L.wall + 0.05, railY(Z), Z), P(L.wall, railY(Z) - 0.14, Z)], { passes: 3, w: WIDTH.line });
      }

      // ---- the paving of the square
      surface(st, ground, { day: 0.13, dark: 0.8, angle: 2, len: 170, fade: [[700, yG + 40], [700, PLATE_H + 40]] });
      shadow(st, cast, 3, 2);
      shadow(st, cast, 6.5, -7);
      // The house throws its own on the head of the flight.
      shadow(st, [P(L.wall, 0, L.corner), P(L.wall + 1.5, 0, L.corner - 0.2), P(L.edge + 0.5, 0, LANE_TOP), P(L.wall, 0, LANE_TOP)], 3, 3);
      rake(st, P(post.X + post.w / 2, 0, post.Z), P(post.X + post.w / 2 + 0.3, 0, post.Z - 0.9), 16, 24);
      // Joints of the flags: some run away from us, some lie across.
      const joints: Pt[][] = [];
      for (const X of [1.75, 2.9, 4.4, 6.5, 9.4, 13.5]) joints.push([P(X, 0, r.range(1.75, 2.1)), P(X, 0, r.range(5.6, 7.4))]);
      for (const Z of [2.25, 2.8, 3.5, 4.4, 5.6, 7.3, 12.5, 16]) {
        const y = c.hy + c.depth / Z;
        let x = leftOf(y) + (Z < LANE_TOP ? kerb * (y - c.hy) : 0) + r.range(6, 30);
        while (x < PLATE_W - 60) {
          const run = r.range(90, 260);
          joints.push([[x, y + r.range(-1, 1)], [Math.min(x + run, PLATE_W - 16), y + r.range(-1, 1)]]);
          x += run + r.range(30, 110);
        }
      }
      marks(st, joints, 0.7);
      cobbles(
        st,
        110,
        (q) => {
          // Not in the light under the lamp: try again a little nearer.
          for (let tries = 0; ; tries++) {
            const y = lerp(yG + 5, PLATE_H - 24, q.next() ** 1.6);
            const p: Pt = [q.range(leftOf(y) + 22 + (y - c.hy) * kerb, PLATE_W - 40), y];
            if (tries > 3 || !inPool(p)) return p;
          }
        },
        (p) => lerp(2.5, 13, (p[1] - yG) / (PLATE_H - yG)),
      );

      // ---- the lane, down in the shadow of the house
      dark(st, laneFloor, st.court ? 0.92 : 0.56, { angle: 3 });
      // Its setts, in rows across it, and the gutter down its middle.
      const setts: Pt[][] = [];
      for (let Z = L.foot - 0.22; Z > 3.25; Z -= 0.3 + (L.foot - Z) * 0.08) {
        let X = L.wall + r.range(0.05, 0.3);
        while (X < L.edge - 0.2) {
          const run = r.range(0.25, 0.6);
          setts.push([P(X, -deep, Z), P(Math.min(X + run, L.edge - 0.05), -deep, Z)]);
          X += run + r.range(0.08, 0.3);
        }
      }
      const mid = (L.wall + L.edge) / 2;
      setts.push([P(mid - 0.07, -deep, L.foot - 0.1), P(mid - 0.07, -deep, near)], [P(mid + 0.07, -deep, L.foot - 0.1), P(mid + 0.07, -deep, near)]);
      marks(st, setts, 0.85, true);

      // ---- the wall that holds the square up
      surface(st, bank, { day: 0.4, dark: 0.86, angle: -78 });
      const stones: Pt[][] = [];
      for (const Y of [-0.21, -0.43]) stones.push([P(L.edge, Y, stepZ(Y > -0.3 ? 3 : 1)), P(L.edge, Y, near)]);
      for (let Z = L.foot + 0.2; Z > 2.2; Z -= 0.55) {
        stones.push([P(L.edge, 0, Z), P(L.edge, -0.21, Z)], [P(L.edge, -0.43, Z - 0.1), P(L.edge, -deep, Z - 0.1)]);
        if (Z < L.foot) stones.push([P(L.edge, -0.21, Z - 0.3), P(L.edge, -0.43, Z - 0.3)]);
      }
      marks(st, stones, 0.8, true);

      // ---- the flight
      risers.forEach((q, i) => {
        dark(st, q, st.court ? 0.93 : 0.84, { angle: -84 });
        if (st.court) return;
        const t = treads[i];
        if (t) {
          // The house keeps the moon off the left of every step, and off more of the lower ones.
          dark(st, t, 0.1 + (3 - i) * 0.05, { angle: 2, w: WIDTH.hair });
          const reach = 0.5 + (3 - i) * 0.22;
          dark(st, [t[0] as Pt, P(L.wall + reach, stepY(i + 1), stepZ(i + 1)), P(L.wall + reach + 0.12, stepY(i + 1), stepZ(i)), t[3] as Pt], 0.5, { angle: -30, w: WIDTH.hair });
        }
        ink(st, [q[0] as Pt, q[1] as Pt], { passes: 3, w: i === L.steps - 1 ? WIDTH.bold : WIDTH.line, over: 2 });
        ink(st, [q[3] as Pt, q[2] as Pt], { passes: 1, w: WIDTH.fine });
      });
      if (!st.court) {
        ink(st, [P(L.wall, -deep, L.foot), P(L.wall, -deep, near)], { passes: 2, w: WIDTH.line });
        ink(st, [P(L.edge, -deep, L.foot), P(L.edge, -deep, near)], { passes: 2, w: WIDTH.line });
      }
      // The edge of the square above the lane: a kerb of long stones.
      edges(st, [[P(L.edge, 0, LANE_TOP), P(L.edge, 0, near)]], WIDTH.bold, 3);
      const coping: Pt[][] = [[P(L.edge + kerb, 0, LANE_TOP), P(L.edge + kerb, 0, near)]];
      for (let Z = LANE_TOP - 0.5; Z > 1.9; Z -= 0.62) coping.push([P(L.edge, 0, Z), P(L.edge + kerb, 0, Z)]);
      marks(st, coping, 0.85);
    });

    // A stone post at the head of the flight.
    st.item(P(0, 0, post.Z)[1], () => {
      const b = st.boxAt(post.X, 0, post.Z, post.w, post.h, post.w);
      pen.eraseAll([b.hull], band(st));
      if (b.faces.top) st.face(b.faces.top, 0.05, { angle: -12 });
      if (b.faces.left) st.face(b.faces.left, 0.3, { angle: -78 });
      if (b.faces.front) st.face(b.faces.front, 0.66, { angle: -66 });
    });
  },
};

// ================================================================ the bridge

const BR: Cam = { vx: 440, hy: 215, depth: 640 };
const BR_MOON: Pt = [232, 74];
/** The way the bridge runs, seen from above: mostly away from us, and to the right. */
const BR_ALONG: Pt = [0.511, 0.86];
/**
 * The bridge: how far to our left its railing is, where the kerb of its
 * footway runs, how high the railing stands, how far off the other bank is,
 * and how far below us the river.
 */
const DECK = { rail: 0.9, kerb: -0.1, far: -4.1, top: 0.64, end: 30, water: -2.6 } as const;
/** How thick a post of its railing is. */
const POST = 0.07;

/** A place by the bridge: u along it from where we stand, v to its left (which is down the river), Y above its roadway. */
function span(u: number, v: number, Y = 0): Pt {
  return see(BR, u * BR_ALONG[0] - v * BR_ALONG[1], Y, u * BR_ALONG[1] + v * BR_ALONG[0]);
}

/** How far off a place on the bridge is. */
function spanZ(u: number, v: number): number {
  return u * BR_ALONG[1] + v * BR_ALONG[0];
}

/** Somebody on the bridge. */
function onSpan(u: number, v: number): Anchor {
  const p = span(u, v);
  return { x: Math.round(p[0]), y: Math.round(p[1]), scale: Math.round((ADULT * BR.depth) / spanZ(u, v)) };
}

/** The island: its middle line lies down the river, from `v0` to `v1`, `u` out from our bank; `half` is half its breadth. */
const ISLE = { u: 14.1, v0: 10.6, v1: 18.4, half: 1.5 } as const;

const bridge: Plate = {
  id: 'bridge',
  anchors: {
    railing: on(span(1.9, DECK.rail, 0.36)),
    island: on(span(ISLE.u, 14.3, DECK.water + 1.4)),
    middle: onSpan(3.8, 0.3),
    far_end: onSpan(11.5, -0.9),
  },
  draw(st) {
    const c = BR;
    st.view({ vp: [c.vx, c.hy], depth: c.depth });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('bridge');
    const D = DECK;

    moon(st, BR_MOON, MOON_R);
    /** The light round the moon: the only light the sky has to keep out of. */
    const glow = [...st.lights];
    // The moon lies on the water: a broken path of bare paper under it, wider toward us.
    const gl = st.rnd.fork('glitter');
    const rungs: [Pt, Pt][] = [];
    for (let y = 286; y < 588; ) {
      const t = (y - 286) / 302;
      const high = lerp(3.4, 9.5, t);
      const wide = lerp(8, 60, t);
      const n = t < 0.15 ? 1 : gl.chance(0.45) ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const half = lerp(10, 33, t) * gl.range(0.6, 1.25);
        const x = BR_MOON[0] + gl.range(-1, 1) * Math.max(2, wide - half * 0.6);
        st.light(oval(x, y + gl.range(-1.5, 1.5), half, high * gl.range(0.8, 1.15), 8));
      }
      y += high * 2 + 3.5;
      // Between one row of glints and the next the water is darker than anywhere else.
      const x = BR_MOON[0] + gl.range(-0.5, 0.5) * wide;
      rungs.push([[x - wide * gl.range(0.3, 0.6), y - high - 1.5], [x + wide * gl.range(0.3, 0.6), y - high - 1.5 + gl.range(-0.6, 0.6)]]);
    }

    // The outer edge of the bridge on our side, the kerb, and the far railing: everything this side of the edge is bridge.
    const edge = (u: number): Pt => span(u, D.rail + 0.1);
    const us = [0.3, 0.45, 0.7, 1, 1.5, 2, 3, 4, 6, 8, 11, 15, 20, D.end];
    const deck: Pt[] = [...us.map(edge), span(D.end, D.far - 0.1), span(24, D.far - 0.1), span(12, D.far - 0.1), span(5, D.far - 0.1), [PLATE_W + 400, PLATE_H + 400], [-200, PLATE_H + 500]];
    const footway: Pt[] = [...us.map(edge), ...[D.end, 20, 12, 8, 5, 3, 2, 1.2].map((u) => span(u, D.kerb))];
    const roadway: Pt[] = [...[1.2, 2, 3, 5, 8, 12, 20, D.end].map((u) => span(u, D.kerb)), span(60, -2), span(D.end, D.far), span(24, D.far), span(12, D.far), span(5, D.far), [PLATE_W + 400, PLATE_H + 400]];

    // The other bank: a quay wall out of the water, and the town on it, smaller the further down the river it is.
    const bankAt = D.end + 1.5;
    const vs = [70, 60, 50, 40, 32, 25, 19, 14, 10, 6, 3, 1.2];
    const waterline: Pt[] = vs.map((v) => span(D.end, v, D.water));
    const quayTop: Pt[] = vs.map((v) => span(D.end, v, 0));
    const hr = st.rnd.fork('town');
    const town: { v0: number; v1: number; eaves: number; rise: number; gable: boolean }[] = [];
    for (let v = 74; v > 1.6; ) {
      const v1 = Math.max(v - hr.range(3.4, 6.2) * (v > 40 ? 1.6 : 1), 1.5);
      // The houses nearest the bridge stand a little higher than the rest.
      town.push({ v0: v, v1, eaves: hr.range(2.4, 3.9) + (v < 12 ? 0.5 : 0), rise: hr.range(0.8, 1.2), gable: hr.chance(0.35) });
      v = v1;
    }
    const skyline: Pt[] = town.flatMap((h) => (h.gable ? [span(bankAt, h.v0, h.eaves), span(bankAt, (h.v0 + h.v1) / 2, h.eaves + h.rise + 0.4), span(bankAt, h.v1, h.eaves)] : [span(bankAt, h.v0, h.eaves + h.rise), span(bankAt, h.v1, h.eaves + h.rise)]));
    // Roofs whose ridge runs along the river have the moon on them.
    const roofs: Pt[][] = town.filter((h) => !h.gable).map((h) => [span(bankAt, h.v0, h.eaves + h.rise), span(bankAt, h.v1, h.eaves + h.rise), span(bankAt, h.v1, h.eaves), span(bankAt, h.v0, h.eaves)]);
    const panes: Pt[][] = [];
    for (const h of town) {
      const n = Math.round((h.v0 - h.v1) / 1.5);
      if (span(bankAt, h.v1, 0)[0] - span(bankAt, h.v0, 0)[0] < 26 || n < 1) continue;
      for (const y0 of h.eaves > 3.3 ? [0.9, 2.2] : [1.1]) {
        for (let j = 0; j < n; j++) {
          if (hr.chance(0.3)) continue;
          const v = lerp(h.v0, h.v1, (j + 0.5) / n);
          panes.push([span(bankAt, v + 0.28, y0 + 0.8), span(bankAt, v - 0.28, y0 + 0.8), span(bankAt, v - 0.28, y0), span(bankAt, v + 0.28, y0)]);
        }
      }
    }
    // The street the bridge runs into: its houses close in on the point everything on the bridge runs to.
    const away: Pt = [c.vx + (c.depth * BR_ALONG[0]) / BR_ALONG[1], c.hy];
    const right: Pt[] = [span(bankAt, D.far - 0.6, 4.6), span(bankAt, D.far - 4.5, 4.6), span(bankAt, D.far - 4.5, 5.6), span(bankAt, D.far - 9, 5.6), span(bankAt, D.far - 16, 4)];
    const bank: Pt[] = [...skyline, away, ...right, span(D.end, D.far - 16, 0), span(D.end, D.far - 0.6, 0), away, ...[...quayTop].reverse()];
    // Of the two sides of that street the right one faces the moon, and the left one has its back to it.
    const corner = D.far - 0.6;
    const lit: Pt[] = [away, right[0] as Pt, span(bankAt, corner, 0)];
    const unlit: Pt[] = [skyline[skyline.length - 1] as Pt, away, span(bankAt, 1.5, 0)];
    const doors: Pt[][] = [];
    for (const [u, wide] of [[1.1, 0.75], [3.1, 0.9], [5.6, 1.2], [9.2, 1.7], [14.5, 2.6]] as const) {
      for (const y0 of [1.0, 2.75]) doors.push([span(bankAt + u, corner, y0 + 0.95), span(bankAt + u + wide, corner, y0 + 0.95), span(bankAt + u + wide, corner, y0), span(bankAt + u, corner, y0)]);
    }
    const quay: Pt[] = [...quayTop, ...[...waterline].reverse()];
    const water: Pt[] = [...waterline, [PLATE_W + 60, (waterline[waterline.length - 1] as Pt)[1] + 8], [PLATE_W + 60, PLATE_H + 60], [-60, PLATE_H + 60], [-60, (waterline[0] as Pt)[1]]];
    // A church on the far bank: a square tower, and a short spire with the moon on it.
    const T = (v: number, Y: number): Pt => span(bankAt + 2, v, Y);
    const tower: Pt[] = [T(9.5, 2.6), T(9.5, 5.3), T(7.7, 5.3), T(7.7, 2.6)];
    const spire: Pt[] = [T(9.75, 5.3), T(8.6, 7.6), T(7.45, 5.3)];

    // The island, heaped with trees: a long bank with a point at each end, and the river on both sides of it.
    const shore = (s: number, sideways: number, Y: number): Pt => span(ISLE.u + sideways * ISLE.half * Math.sin(Math.PI * Math.min(1, Math.max(0, s))) ** 0.7, lerp(ISLE.v0, ISLE.v1, s), Y);
    const lens: Pt[] = [];
    for (let i = 0; i <= 10; i++) lens.push(shore(i / 10, -1, D.water + 0.12));
    for (let i = 9; i >= 1; i--) lens.push(shore(i / 10, 1, D.water + 0.12));
    const tr = st.rnd.fork('island');
    const crowns: Pt[][] = [];
    const trunks: [Pt, Pt][] = [];
    const heights = [1.5, 2.3, 3.0, 3.5, 3.1, 2.6, 1.9, 1.3];
    heights.forEach((h, i) => {
      const s = (i + 0.75) / (heights.length + 0.5);
      const u = ISLE.u + tr.range(-0.5, 0.5);
      const vv = lerp(ISLE.v0, ISLE.v1, s);
      const px = c.depth / spanZ(u, vv);
      const base = span(u, vv, D.water + 0.15);
      const mid = span(u, vv, D.water + 0.15 + h * 0.6);
      const rx = px * lerp(0.75, 1.1, tr.next());
      const ry = px * h * 0.44;
      const crown: Pt[] = [];
      for (let j = 0; j < 11; j++) {
        const a = (j / 11) * Math.PI * 2;
        crown.push([mid[0] + Math.cos(a) * rx * tr.range(0.78, 1.14), mid[1] + Math.sin(a) * ry * tr.range(0.82, 1.1)]);
      }
      crowns.push(crown);
      trunks.push([base, [mid[0] + tr.range(-3, 3), mid[1]]]);
    });
    // The river parts at its upper end and closes again below the lower one: the moon shows the lines the water takes.
    const flow: Pt[][] = [];
    for (const sideways of [-1, 1] as const) {
      for (let i = 1; i <= 2; i++) {
        const e = 0.16 * i;
        const line: Pt[] = [];
        for (let j = 0; j <= 18; j++) {
          const s = lerp(-e, 1 + e, j / 18);
          const swell = Math.sin(Math.PI * Math.min(1, Math.max(0, (s + e) / (1 + 2 * e)))) ** 0.8;
          line.push(span(ISLE.u + sideways * ISLE.half * (1 + i * 0.55) * swell, lerp(ISLE.v0, ISLE.v1, s), D.water));
        }
        flow.push(line);
      }
    }
    const streaks: Pt[][] = [];
    for (const line of flow) {
      for (let j = 0; j + 1 < line.length; j++) {
        // Broken, as ripples are.
        if (tr.chance(0.22)) continue;
        streaks.push(strip(line[j] as Pt, line[j + 1] as Pt, 3.2));
      }
    }
    for (const q of streaks) st.light(q);

    // The railing: posts, and bars between them.
    const postAt: number[] = [];
    for (let u = 1.25; u < D.end; u += u < 13 ? 1.25 : 2.5) postAt.push(u);
    const barAt: number[] = [];
    for (let u = 0.42; u < 12.5; u += 0.208) barAt.push(u);
    /** Where the shadow of something `h` high on the railing at `u` ends on the footway: away from the moon, which is toward us and to the right. */
    const thrown = (u: number, h: number): Pt => {
      const reach = 1.24 * h;
      return see(c, u * BR_ALONG[0] - D.rail * BR_ALONG[1] + 0.503 * reach, 0, spanZ(u, D.rail) - reach);
    };

    st.wall(() => {
      // ---- sky, the far bank, the river
      nightSky(st, c.hy + 30, [bank, tower, spire, deck], glow);
      if (st.court) surface(st, bank, { day: 0.5, dark: 0.88, red: true, angle: -64, holes: [deck, ...roofs], ignoreLights: true });
      else {
        dark(st, bank, 0.44, { angle: -64, holes: [deck, ...roofs, lit, unlit] });
        dark(st, unlit, 0.7, { angle: -80, holes: [deck] });
        surface(st, lit, { day: 0.08, angle: -84, len: 40, holes: [deck], ignoreLights: true });
      }
      for (const q of roofs) surface(st, q, { day: 0.14, dark: 0.92, angle: -10, len: 50, holes: [deck], ignoreLights: true });
      surface(st, tower, { day: 0.62, dark: 0.9, angle: -80, ignoreLights: true });
      surface(st, spire, { day: 0.14, dark: 0.92, angle: -70, len: 40, ignoreLights: true });
      surface(st, quay, { day: 0.12, dark: 0.8, angle: -86, holes: [deck], len: 40, ignoreLights: true });
      if (st.court) {
        surface(st, water, { day: 0.4, dark: 0.9, angle: 1, holes: [deck, lens] });
        ghosts(st, [...roofs.map((q) => [q[3] as Pt, q[0] as Pt, q[1] as Pt, q[2] as Pt]), [...spire, spire[0] as Pt]].flatMap((l) => pieces(st, l)), 1);
      } else {
        const all = onPage(st, water);
        const near = onPage(st, clipToRect(water, -80, 298, PLATE_W + 80, PLATE_H + 80));
        const holes = [...st.lights, deck, lens];
        // The river is pale under the far bank and dark under us, and the moon lies on it.
        pen.hatch(all, { angle: 0.6, gap: 3.6, len: 110, w: WIDTH.hair, holes, skip: 0.06, over: 1 });
        pen.hatch(near, { angle: 0.4, gap: 3.1, len: 130, w: WIDTH.fine, holes, skip: 0.05, over: 1, fade: [[300, 500], [300, 300]] });
        pen.hatch(all, { angle: -2.4, gap: 9.5, len: 150, w: WIDTH.fine, holes, skip: 0.15, over: 1 });
        for (const [a, b] of rungs) ink(st, [a, b], { passes: 1, w: WIDTH.line, over: 0 });
        for (const w of panes) if ((w[0] as Pt)[0] > 30) pen.scribble(w, { gap: 2, angle: -72, w: WIDTH.fine, over: 0 });
        ink(st, skyline, { passes: 2, w: WIDTH.line });
        // Where one house ends and the next begins.
        for (const h of town) ink(st, [span(bankAt, h.v1, h.eaves + (h.gable ? 0 : h.rise)), span(bankAt, h.v1, 0.1)], { passes: 1, w: WIDTH.fine });
        for (const q of roofs) ink(st, [q[3] as Pt, q[2] as Pt], { passes: 1, w: WIDTH.fine });
        ink(st, [tower[0] as Pt, tower[1] as Pt, tower[2] as Pt, tower[3] as Pt], { passes: 2, w: WIDTH.line });
        ink(st, [...spire, spire[0] as Pt], { passes: 2, w: WIDTH.line });
        pen.scribble([T(8.9, 4.1), T(8.9, 4.9), T(8.3, 4.9), T(8.3, 4.1)], { gap: 1.8, angle: -70, w: WIDTH.fine, over: 0 });
        ink(st, quayTop, { passes: 1, w: WIDTH.fine });
        ink(st, waterline, { passes: 2, w: WIDTH.line });
        // The street beyond the bridge: the eaves and the foot of each side run to one point, and the windows of the lit side get smaller.
        ink(st, [span(bankAt, corner, 0), right[0] as Pt, mix(right[0] as Pt, away, 0.9)], { passes: 2, w: WIDTH.line });
        ink(st, [right[0] as Pt, right[1] as Pt, right[2] as Pt, right[3] as Pt], { passes: 2, w: WIDTH.line });
        ink(st, [unlit[0] as Pt, mix(unlit[0] as Pt, away, 0.9)], { passes: 2, w: WIDTH.line });
        for (const q of doors) pen.scribble(q, { gap: 1.7, angle: -76, w: WIDTH.fine, over: 0 });
      }

      // ---- the island
      // Each line the water takes round it has its dark side.
      marks(st, flow.map((line) => line.map((p): Pt => [p[0], p[1] + 2.4])), 0.6);
      pen.eraseAll([...crowns, lens].map((q) => onPage(st, q)), band(st));
      if (st.court) {
        // On the dark page the trees are what the moon picks out: their tops, and a shadow under each.
        pen.tone(lens, 0.5, { angle: 2 });
        for (const [a, b] of trunks) pen.line(a, b, { passes: 2, w: WIDTH.line });
        crowns.forEach((crown, i) => {
          pen.scribble(crown.map((p): Pt => [p[0], Math.max(p[1], (crown[0] as Pt)[1] - 2)]), { gap: 2.6, angle: -38 + (i % 3) * 9, w: WIDTH.fine, over: 2, wob: 2 });
          pen.scribble(crown, { gap: 5.4, angle: 30 - (i % 2) * 14, w: WIDTH.fine, over: 3, wob: 2.5 });
          pen.curve(crown, true, { passes: 2, w: WIDTH.line, wob: 3 });
        });
      } else {
        pen.tone(lens, 0.8, { angle: 2 });
        // Its darkness lies on the water in front of it.
        const under = lens.slice(0, 11).map((p): Pt => [p[0], p[1] + 2]);
        const refl: Pt[] = [...under, ...[...under].reverse().map((p, i): Pt => [p[0] - 3, p[1] + 8 + 10 * Math.sin((Math.PI * i) / 10)])];
        pen.hatch(onPage(st, refl), { angle: 0.5, gap: 2.2, w: WIDTH.fine, len: 40, skip: 0.12, holes: glow });
        for (const [a, b] of trunks) pen.line(a, b, { passes: 2, w: WIDTH.line });
        crowns.forEach((crown, i) => {
          pen.scribble(crown, { gap: 3.1, angle: -38 + (i % 3) * 9, w: WIDTH.fine, over: 5, wob: 2 });
          pen.scribble(crown, { gap: 5.2, angle: 28 - (i % 2) * 12, w: WIDTH.fine, over: 5, wob: 2 });
          pen.curve(crown, true, { passes: 1, w: WIDTH.fine, wob: 3 });
        });
      }

      // ---- the bridge under our feet
      surface(st, footway, { day: 0.1, dark: 0.78, angle: 4, len: 150, fade: [away, [640, PLATE_H + 60]], ignoreLights: true });
      surface(st, roadway, { day: 0.22, dark: 0.84, angle: -3, len: 120, fade: [away, [980, PLATE_H + 80]], ignoreLights: true });
      // The railing's shadow lies across the footway: post by post, and the bars between.
      for (const u of postAt) {
        if (u > 11 || spanZ(u, D.rail) < 2) continue;
        const w = (POST * c.depth) / spanZ(u, D.rail);
        rake(st, span(u, D.rail), thrown(u, D.top + 0.07), w * 1.5, w * 2.1);
      }
      barAt.forEach((u, i) => {
        if (i % 2 === 0 && u > 1.7 && u < 9) rake(st, span(u, D.rail), thrown(u, D.top - 0.05), 1, 1, 0.5);
      });
      // Flags across the footway, the kerb, and the setts of the roadway.
      const flags: Pt[][] = [];
      for (const u of [1.7, 2.3, 3.0, 3.9, 5.0, 6.4, 8.2, 10.6, 14, 19]) flags.push([span(u, D.rail - 0.06), span(u + r.range(-0.03, 0.03), D.kerb + 0.02)]);
      marks(st, flags, 0.6);
      edges(st, [[span(1.4, D.kerb), span(4.6, D.kerb)]], WIDTH.bold, 2);
      edges(st, [[span(4.6, D.kerb), span(D.end, D.kerb)]], WIDTH.line, 2);
      marks(st, [[span(1.4, D.kerb - 0.14, -0.1), span(D.end, D.kerb - 0.14, -0.1)]], 0.9);
      cobbles(
        st,
        70,
        (q) => {
          const y = lerp(232, PLATE_H - 26, q.next() ** 1.5);
          const kerb = away[0] + ((y - c.hy) * (span(1.4, D.kerb)[0] - away[0])) / (span(1.4, D.kerb)[1] - c.hy);
          return [q.range(kerb + 12, PLATE_W - 40), y];
        },
        (p) => lerp(2.5, 12, (p[1] - c.hy) / (PLATE_H - c.hy)),
      );

      // ---- the far end: two stone piers, and the railing of the other side
      const piers = [D.rail, D.far].map((vv) => strip(span(D.end, vv, 0), span(D.end, vv, 3.1), 13, 11));
      pen.eraseAll(piers, band(st));
      for (const p of piers) st.face(p, 0.72, { angle: -80, passes: 2 });
      edges(st, [[span(D.end, D.far, D.top), span(22.6, D.far, D.top)], [span(D.end, D.far, 0), span(22.6, D.far, 0)]], WIDTH.line, 2);

      // ---- the railing on our side
      const post = (u: number): Pt[] => {
        const w = (POST * c.depth) / spanZ(u, D.rail);
        return strip(span(u, D.rail, 0), span(u, D.rail, D.top + 0.07), w, w);
      };
      const topRail: Pt[] = [...us.map((u) => span(u, D.rail, D.top)), ...[...us].reverse().map((u) => span(u, D.rail, D.top - 0.055))];
      const lowRail: Pt[] = [...us.map((u) => span(u, D.rail, 0.12)), ...[...us].reverse().map((u) => span(u, D.rail, 0.085))];
      const bars = barAt.map((u): [Pt, Pt, number] => [span(u, D.rail, 0.1), span(u, D.rail, D.top - 0.05), (0.02 * c.depth) / spanZ(u, D.rail)]);
      if (st.court) {
        pen.eraseAll([topRail, lowRail, ...postAt.map(post), ...bars.map(([a, b, w]) => strip(a, b, w + 1.6, w + 1.6))].map((q) => onPage(st, q)).filter((q) => q.length >= 3));
        for (const [a, b] of bars) ink(st, [a, b], { passes: 1, w: WIDTH.fine });
        for (const u of postAt) ink(st, [...post(u), post(u)[0] as Pt], { passes: 1, w: WIDTH.fine });
        ink(st, [...topRail, topRail[0] as Pt], { passes: 1, w: WIDTH.fine });
      } else {
        for (const [a, b, w] of bars) {
          if (w > 2.6) solid(st, strip(a, b, w, w), 0.85, { angle: -86, passes: 1, lw: WIDTH.fine });
          else ink(st, [a, b], { passes: 2, w: w > 1.4 ? WIDTH.line : WIDTH.fine, over: 0 });
        }
        // Beyond where the bars can be told apart they are a tone.
        const tail: Pt[] = [span(12.5, D.rail, D.top), span(D.end, D.rail, D.top), span(D.end, D.rail, 0.1), span(12.5, D.rail, 0.1)];
        pen.hatch(tail, { angle: -88, gap: 2.2, w: WIDTH.fine, over: 0 });
        dark(st, lowRail, 0.8, { angle: -30, holes: [] });
        for (const u of postAt) solid(st, post(u), 0.8, { angle: -84, passes: 2 });
        dark(st, topRail, 0.85, { angle: -24, holes: [] });
        ink(st, [...topRail, topRail[0] as Pt], { passes: 2, w: WIDTH.line });
      }
    });
  },
};

// ================================================================ the quarry

const QU: Cam = { vx: 430, hy: 332, depth: 700 };
const QU_MOON: Pt = [428, 64];
/**
 * The cut. Its long face runs away from us to the right, from the corner it
 * makes with a short face on the left (x0, z0) to where the hill has come
 * down to the field (x1, z1); the short face comes toward us from the corner.
 */
const CUT = { x0: -3.5, z0: 7.3, x1: 3.5, z1: 10 } as const;

/** A place on the long face: s along it from the corner, Y above the floor of the pit, `back` that far behind the face. */
function cut(s: number, Y: number, back = 0): Pt {
  return see(QU, lerp(CUT.x0, CUT.x1, s) - 0.36 * back, Y, lerp(CUT.z0, CUT.z1, s) + 0.933 * back);
}

/** A place on the short face: t from the corner toward us. */
function flank(t: number, Y: number): Pt {
  return see(QU, CUT.x0 - 1.1 * t, Y, CUT.z0 - 2.9 * t);
}

/** The brow of the cut, s along the face and how high: where the rock ends and the turf begins. */
const BROW: Profile = [[0, 2.7], [0.04, 2.86], [0.1, 2.8], [0.15, 2.95], [0.21, 2.76], [0.26, 2.88], [0.3, 2.82], [0.37, 2.95], [0.43, 2.84], [0.48, 2.9], [0.53, 2.7], [0.6, 2.76], [0.66, 2.6], [0.72, 2.62], [0.775, 2.44]];
/** At its right end, the benches the last blocks were taken from, each lower than the one before. */
const BENCHES: Profile = [[0.775, 1.72], [0.862, 1.66], [0.862, 0.92], [0.93, 0.86], [0.93, 0.36], [1, 0.3]];
/** The beds of the stone, which the quarrymen followed. */
const BEDS = [0.7, 1.42, 2.14] as const;
/** Where the top of the face stands back, down to the highest bed and this far into the hill: the last blocks were taken from there. */
const BITE = { s0: 0.3, s1: 0.56, deep: 0.5 } as const;
/** The hill the pit was cut into, as it stands against the sky: across the page, and down to the field on the right. */
const HILL: Profile = [[-20, 98], [50, 78], [130, 66], [205, 68], [270, 82], [330, 104], [390, 126], [450, 141], [505, 150], [552, 166], [592, 194], [628, 232], [662, 272], [700, 308], [742, 336], [780, 354], [810, 366]];
/** The house beside the quarry: four storeys and a roof, a long way behind the pit. */
const HOUSE = { x0: 8.9, x1: 13.2, z0: 20, z1: 25, eaves: 6.6, ridge: 8.9 } as const;
/** The window on its top floor: the last one of the row, at the corner nearest the quarry. */
const WINDOW = { X: HOUSE.x0 + 0.72, sill: 5.3, head: 6.25, half: 0.3 } as const;
/**
 * The stone that has come loose: a broken block lying along the face, a high
 * end and a low one. Its outline from in front (how far to our right, how
 * high), how far off its near and far sides are, and where its low end is,
 * against which somebody can be leaned.
 */
const STONE = { z0: 5.3, z1: 5.95, end: -0.42 } as const;
const STONE_SHAPE: Profile = [[-1.74, 0], [-1.82, 0.26], [-1.7, 0.5], [-1.42, 0.6], [-0.66, 0.53], [-0.48, 0.43], [STONE.end + 0.02, 0.16], [STONE.end - 0.02, 0]];

const quarry: Plate = {
  id: 'quarry',
  anchors: {
    stone: on(see(QU, -1.36, 0.3, STONE.z0)),
    wall: on(cut(0.27, 1.95)),
    house: on(see(QU, HOUSE.x0 + 2.3, 2.2, HOUSE.z0)),
    window: on(see(QU, WINDOW.X, (WINDOW.sill + WINDOW.head) / 2, HOUSE.z0)),
    left: feet(QU, -2.0, 4.75),
    right: feet(QU, 0.82, 4.7),
    at_stone: feet(QU, STONE.end + 0.04, STONE.z0 - 0.1),
  },
  // Whoever is at the stone leans back against its end, looking toward the house.
  stand: { at_stone: { pose: 'leaning', facing: 1, order: see(QU, 0, 0, STONE.z0)[1] + 4 } },
  draw(st) {
    const c = QU;
    st.view({ vp: [c.vx, c.hy], depth: c.depth });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('quarry');
    const P = (X: number, Y: number, Z: number): Pt => see(c, X, Y, Z);
    const F = (X: number, Y: number): Pt => P(X, Y, HOUSE.z0);
    const W = WINDOW;
    const H = HOUSE;

    moon(st, QU_MOON, MOON_R);
    // The one lit thing: the window, and the light that flares out of it over the wall and into the air.
    const win: Pt[] = [F(W.X - W.half, W.head), F(W.X + W.half, W.head), F(W.X + W.half, W.sill), F(W.X - W.half, W.sill)];
    const wc = F(W.X, (W.sill + W.head) / 2);
    const gr = st.rnd.fork('window');
    const flare = 45;
    const spill: Pt[] = [];
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2;
      const rr = flare * gr.range(0.88, 1.1);
      spill.push([wc[0] + Math.cos(a) * rr * 1.06, wc[1] + 2 + Math.sin(a) * rr]);
    }
    st.light(spill);

    // The cut: the long face under its brow, the benches at its right end, the short face on the left.
    const rim: Pt[] = BROW.map(([s, Y]) => cut(s, Y));
    const benches: Pt[] = BENCHES.map(([s, Y]) => cut(s, Y));
    const face: Pt[] = [cut(0, 0), ...rim, ...benches, cut(1, 0)];
    const shortTop: Pt[] = [cut(0, heightAt(BROW, 0)), flank(0.12, 2.6), flank(0.12, 2.26), flank(0.36, 1.9)];
    const shortFace: Pt[] = [cut(0, 0), ...shortTop, flank(0.36, 0)];
    // Where the blocks went from the top: what we see in the gap is its back, in shadow, and its right cheek, in the moon.
    const B = BITE;
    const top = BEDS[2];
    const bite: Pt[] = [cut(B.s0, top), cut(B.s0, heightAt(BROW, B.s0)), ...BROW.filter(([s]) => s > B.s0 && s < B.s1).map(([s, Y]) => cut(s, Y)), cut(B.s1, heightAt(BROW, B.s1)), cut(B.s1, top)];
    const cheek: Pt[] = [cut(B.s1, top), cut(B.s1, top, B.deep), cut(B.s1, heightAt(BROW, B.s1) + 0.04, B.deep), cut(B.s1, heightAt(BROW, B.s1))];
    // The hill: everything under its line against the sky, down to the foot of the cut.
    const sky: Pt[] = HILL.map(([x, y]) => [x, y]);
    const toe = sky[sky.length - 1] as Pt;
    const hill: Pt[] = [...sky, cut(1, 0), cut(0, 0), flank(0.36, 0), [-20, flank(0.36, 0)[1]]];
    /** How far along the face a height can be followed before the benches cut it off. */
    const reach = (Y: number): number => (Y > 1.72 ? 0.775 : Y > 0.92 ? 0.862 : Y > 0.36 ? 0.93 : 1);

    // The house: its front to us, its windowless side to the quarry and the moon, a roof with the ridge along the front.
    const front: Pt[] = [F(H.x0, H.eaves), F(H.x1, H.eaves), F(H.x1, 0), F(H.x0, 0)];
    const mid = (H.z0 + H.z1) / 2;
    const apex = P(H.x0, H.ridge, mid);
    const ridgeEnd = P(H.x1, H.ridge, mid);
    const blind: Pt[] = [P(H.x0, H.eaves, H.z1), apex, F(H.x0, H.eaves), F(H.x0, 0), P(H.x0, 0, H.z1)];
    const roof: Pt[] = [apex, ridgeEnd, F(H.x1, H.eaves), F(H.x0, H.eaves)];
    const stacks: Pt[][] = [0.2, 0.74].map((t) => {
      const p = mix(apex, ridgeEnd, t);
      return [[p[0] - 4, p[1] - 12], [p[0] + 5, p[1] - 12], [p[0] + 5, p[1] + 2], [p[0] - 4, p[1] + 2]];
    });
    const outline: Pt[] = [P(H.x0, 0, H.z1), P(H.x0, H.eaves, H.z1), apex, ridgeEnd, F(H.x1, H.eaves), F(H.x1, 0), F(H.x0, 0)];
    // Its other windows are dark.
    const panes: Pt[][] = [];
    for (let floor = 0; floor < 4; floor++) {
      for (let bay = 0; bay < 3; bay++) {
        if (floor === 3 && bay === 0) continue;
        const X = H.x0 + 0.72 + bay * 1.43;
        const y0 = floor === 0 ? (bay === 1 ? 0 : 0.5) : 0.35 + floor * 1.65;
        const y1 = floor === 0 ? 1.42 : y0 + 0.95;
        panes.push([F(X - W.half, y1), F(X + W.half, y1), F(X + W.half, y0), F(X - W.half, y0)]);
      }
    }
    // A hedge along the far edge of the field.
    const hedge: Pt[] = [[toe[0] - 6, c.hy + 2]];
    const hg = st.rnd.fork('hedge');
    for (let x = toe[0]; x < PLATE_W + 10; x += hg.range(9, 22)) hedge.push([x, c.hy - hg.range(3, 9)]);
    hedge.push([PLATE_W + 20, c.hy + 2]);

    const ground: Pt[] = [flank(0.36, 0), cut(0, 0), cut(1, 0), toe, [toe[0], c.hy], [PLATE_W + 20, c.hy], [PLATE_W + 20, PLATE_H + 20], [-20, PLATE_H + 20]];
    const S = STONE;
    const stoneY = P(0, 0, S.z0)[1];
    /** The foot of the cut, or of the hill beyond its end, straight ahead of a place X to our right: nothing lies on the floor further off than that. */
    const footZ = (X: number): number => (X < CUT.x1 ? lerp(CUT.z0, CUT.z1, (X - CUT.x0) / (CUT.x1 - CUT.x0)) : CUT.z1 + (X - CUT.x1) * 1.1);

    st.wall(() => {
      // ---- the sky, and the far edge of the field
      nightSky(st, c.hy + 1, [hill, outline, hedge, ...stacks]);
      surface(st, hedge, { day: 0.7, dark: 0.9, angle: -70, holes: [outline, hill] });

      // ---- the house
      surface(st, front, { day: 0.64, dark: 0.9, angle: -58, holes: [win] });
      surface(st, blind, { day: 0.36, dark: 0.82, angle: -78 });
      surface(st, roof, { day: 0.46, dark: 0.93, angle: -14 });
      for (const s of stacks) surface(st, s, { day: 0.7, dark: 0.9, angle: -80 });
      if (st.court) ghosts(st, [...panes.map((w) => [...w, w[0] as Pt]), outline.slice(1, 6), [apex, F(H.x0, H.eaves), F(H.x1, H.eaves)]], 1);
      else {
        for (const w of panes) {
          pen.scribble(w, { gap: 2.4, angle: -74, w: WIDTH.line, holes: st.lights });
          pen.poly(w, true, { passes: 1, w: WIDTH.fine });
        }
        // The corner of the house and the edge of its roof are lost in the light where the window is.
        const lost = { mask: [spill] };
        pen.poly(outline, false, { passes: 2, w: WIDTH.line, ...lost });
        pen.poly([apex, F(H.x0, H.eaves), F(H.x1, H.eaves)], false, { passes: 2, w: WIDTH.line, ...lost });
        pen.line(F(H.x0, H.eaves), F(H.x0, 0), { passes: 2, w: WIDTH.line, ...lost });
        for (const s of stacks) pen.poly(s, true, { passes: 2, w: WIDTH.fine });
      }
      // The window: both halves thrown open and the lamp behind it.
      const x0 = (win[0] as Pt)[0];
      const x1 = (win[1] as Pt)[0];
      const lintel = (win[0] as Pt)[1];
      const sill = (win[3] as Pt)[1];
      pen.hatch(win, { ink: 'gaslight', gap: 1.8, angle: -64, w: WIDTH.line, over: 0, skip: 0 });
      pen.hatch(win, { ink: 'gaslight', gap: 3.2, angle: 12, w: WIDTH.fine, over: 0, skip: 0 });
      pen.poly(win, true, { passes: 2, w: WIDTH.fine });
      for (const x of [x0 - 3.5, x1 + 3.5]) pen.line([x, lintel + 1], [x, sill - 2], { passes: 2, w: WIDTH.fine, over: 0, wob: 0.5 });
      // Somebody leans far out over the sill, and holds both arms out further still. A pen of
      // its own, used for nothing before, so that the figure lies on the lamplight and not under it.
      const dim = WIDTH.line + 0.15;
      const neck: Pt = [wc[0] - 0.5, sill - 10];
      const head = oval(neck[0], neck[1] - 3.2, 2.7, 3.1, 8);
      pen.scribble([[neck[0] - 5, neck[1] + 1], [neck[0] + 5, neck[1] + 1], [neck[0] + 3.4, sill + 1.5], [neck[0] - 3.4, sill + 1.5]], { gap: 1.3, angle: -70, w: dim, over: 0 });
      pen.scribble(head, { gap: 1.2, angle: -40, w: dim, over: 0 });
      pen.curve(head, true, { passes: 2, w: dim });
      pen.poly([[neck[0] - 4, neck[1] + 2.5], [neck[0] - 13, neck[1] + 1], [neck[0] - 24, neck[1] - 5]], false, { passes: 3, w: dim, over: 0, wob: 0.4 });
      pen.poly([[neck[0] + 4, neck[1] + 2.5], [neck[0] + 13, neck[1] + 2], [neck[0] + 23, neck[1] - 3]], false, { passes: 3, w: dim, over: 0, wob: 0.4 });
      // The light flares: a few scratches out into the dark.
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + gr.range(-0.15, 0.15);
        const r0 = flare * gr.range(1.08, 1.16);
        const r1 = flare * gr.range(1.38, 1.7);
        ink(st, [[wc[0] + Math.cos(a) * r0 * 1.06, wc[1] + 2 + Math.sin(a) * r0], [wc[0] + Math.cos(a) * r1 * 1.06, wc[1] + 2 + Math.sin(a) * r1]], { passes: 1, w: WIDTH.fine, ink: st.court ? 'red' : 'ink', o: 0.7 });
      }

      // ---- the hill: dark grass, and it stands in front of the foot of the house
      pen.eraseAll([onPage(st, hill)], band(st));
      if (st.court) surface(st, hill, { day: 0.5, dark: 0.92, angle: 24, holes: [face, shortFace] });
      else dark(st, hill, 0.46, { angle: 9, holes: [face, shortFace] });
      // Two thin trees on it, a long way apart.
      const twigs: Pt[][] = [];
      for (const [x, h, tilt] of [[292, 58, 0.07], [556, 70, -0.05]] as const) {
        const root: Pt = [x, heightAt(HILL, x) + 3];
        const tip: Pt = [x + tilt * h, root[1] - h];
        twigs.push([root, mix(root, tip, 0.5), tip]);
        for (let i = 0; i < 6; i++) {
          const from = mix(root, tip, 0.36 + i * 0.1);
          const sideways = (i % 2 === 0 ? -1 : 1) * h * (0.24 - i * 0.025);
          twigs.push([from, [from[0] + sideways * 0.6, from[1] - h * 0.1], [from[0] + sideways, from[1] - h * 0.24]]);
        }
      }
      thin(st, twigs);
      const blades: Pt[][] = [];
      const tuft = (p: Pt, h: number, n: number): void => {
        for (let i = 0; i < n; i++) blades.push([[p[0] + (i - n / 2) * h * 0.22, p[1]], [p[0] + (i - n / 2) * h * 0.36 + r.range(-1, 1), p[1] - h * r.range(0.6, 1.1)]]);
      };
      if (!st.court) ink(st, sky, { passes: 2, w: WIDTH.line, wob: 2.2 });
      for (let i = 0; i < 26; i++) {
        const x = r.range(30, toe[0] - 10);
        tuft([x, heightAt(HILL, x) + 1], r.range(5, 9), 3);
      }

      // ---- the cut
      surface(st, shortFace, { day: 0.66, dark: 0.93, angle: -78 });
      surface(st, face, { day: 0.13, dark: 0.85, red: true, angle: -62, holes: [bite] });
      surface(st, bite, { day: 0.3, dark: 0.93, angle: -74, holes: [cheek] });
      surface(st, cheek, { day: 0.05, dark: 0.74, angle: -82 });
      // The part of the face that still stands forward throws its shadow on it.
      if (!st.court) dark(st, [cut(B.s0, top), cut(B.s0, heightAt(BROW, B.s0)), cut(B.s0 + 0.034, heightAt(BROW, B.s0 + 0.034)), cut(B.s0 + 0.022, top)], 0.74, { angle: -80 });
      if (!st.court) {
        // Some blocks of the face stand back from the rest.
        for (const [s0, s1, y0, y1] of [[0.14, 0.26, BEDS[0], BEDS[1]], [0.6, 0.74, 0, BEDS[0]], [0.68, 0.775, BEDS[1], BEDS[2]], [0.34, 0.45, 0, BEDS[0]]] as const) {
          dark(st, [cut(s0, y1), cut(s1, y1), cut(s1, y0), cut(s0, y0)], 0.24, { angle: -18, w: WIDTH.hair });
          // Each has the shadow of the block beside it down its left side.
          dark(st, [cut(s0, y1), cut(s0 + 0.012, y1), cut(s0 + 0.008, y0), cut(s0, y0)], 0.7, { angle: -80 });
        }
        // Earth under the turf, all along the brow; and the upper face stands back a little from the bench below it.
        dark(st, [...rim, ...[...BROW].reverse().map(([s, Y]): Pt => cut(s, Y - 0.14))], 0.6, { angle: -84 });
        dark(st, [cut(0.02, BEDS[1] + 0.13), cut(0.6, BEDS[1] + 0.13), cut(0.6, BEDS[1]), cut(0.02, BEDS[1])], 0.42, { angle: 3, w: WIDTH.hair });
        pen.poly(rim, false, { passes: 3, w: WIDTH.line, wob: 2 });
        pen.poly([rim[rim.length - 1] as Pt, ...benches, cut(1, 0)], false, { passes: 2, w: WIDTH.line });
        pen.poly([bite[1] as Pt, bite[0] as Pt], false, { passes: 3, w: WIDTH.line });
        pen.poly([bite[bite.length - 1] as Pt, bite[bite.length - 2] as Pt], false, { passes: 2, w: WIDTH.fine });
        pen.poly([cheek[1] as Pt, cheek[2] as Pt], false, { passes: 1, w: WIDTH.fine });
        pen.line(cut(0, heightAt(BROW, 0)), cut(0, 0), { passes: 3, w: WIDTH.bold });
        ink(st, shortTop, { passes: 2, w: WIDTH.line });
      } else {
        ghosts(st, [[...rim, ...benches], [bite[1] as Pt, bite[0] as Pt, bite[bite.length - 1] as Pt], [cut(0, heightAt(BROW, 0)), cut(0, 0)], ...pieces(st, shortTop)], 1.4);
      }
      // The bench the quarrymen left half-way up.
      edges(st, [[cut(0.6, BEDS[1]), cut(0.02, BEDS[1])], [flank(0, BEDS[1]), flank(0.3, BEDS[1])]], WIDTH.bold, 2);
      // The other beds, and where the stone cracked between them.
      const beds: Pt[][] = [];
      const cracks: Pt[][] = [];
      for (const y of [BEDS[0], BEDS[2]]) {
        const line: Pt[] = [];
        for (let i = 0; i <= 7; i++) line.push(cut(lerp(0.015, reach(y) - 0.012, i / 7), y + (i === 0 || i === 7 ? 0 : r.range(-0.03, 0.03))));
        beds.push(line);
      }
      beds.push([cut(0.62, BEDS[1]), cut(reach(BEDS[1]) - 0.012, BEDS[1] - 0.02)]);
      const levels = [0, ...BEDS];
      for (let k = 0; k < 4; k++) {
        const y0 = levels[k] as number;
        const n = k === 1 ? 8 : 7;
        for (let i = 0; i < n; i++) {
          const s = lerp(0.03, reach(y0 + 0.2) - 0.03, (i + r.range(0.2, 0.8)) / n);
          const y1 = k === 3 ? heightAt(BROW, s) - 0.16 : (levels[k + 1] as number);
          if (r.chance(0.2) || (k === 3 && s > B.s0 - 0.01 && s < B.s1 + 0.01)) continue;
          cracks.push([cut(s, y1 - 0.03), cut(s + r.range(-0.008, 0.008), lerp(y1, y0, r.range(0.7, 1)))]);
        }
      }
      // The marks of the drills, in rows, under the brow and under the bench.
      for (const [y, s0] of [[2.56, 0.05], [2.5, 0.62], [BEDS[1] - 0.06, 0.2], [BEDS[1] - 0.06, 0.66], [BEDS[0] - 0.05, 0.09], [BEDS[2] - 0.05, 0.33], [BEDS[0] - 0.05, 0.8]] as const) {
        for (let i = 0; i < 5; i++) cracks.push([cut(s0 + i * 0.011, y), cut(s0 + i * 0.011 + 0.001, y - 0.27 - r.range(0, 0.07))]);
      }
      for (const t of [0.05, 0.2]) beds.push([flank(t, BEDS[0]), flank(t + 0.1, BEDS[0])], [flank(t, BEDS[2] - (t > 0.12 ? 0.3 : 0)), flank(t + 0.07, BEDS[2] - (t > 0.12 ? 0.3 : 0))]);
      marks(st, [...beds, ...cracks], 0.8);
      // Grass hangs over the brow.
      for (let i = 0; i < 18; i++) {
        const s = r.range(0.01, 0.77);
        tuft(cut(s, heightAt(BROW, s) + 0.02), r.range(4, 7), 3);
      }
      for (const [s, Y] of [[0.82, 1.7], [0.9, 0.9], [0.96, 0.34]] as const) tuft(cut(s, Y), 6, 4);

      // ---- the floor of the pit, and the field it runs out into
      surface(st, ground, { day: 0.14, dark: 0.8, angle: 2, len: 170, holes: [front, blind], fade: [[520, cut(0.5, 0)[1] + 30], [520, PLATE_H + 60]] });
      if (!st.court) {
        // The cut's own shadow lies along its foot, and dark grass along the foot of the house.
        const a = cut(0, 0);
        const b = cut(1, 0);
        pen.hatch(onPage(st, [flank(0.36, 0), a, b, [b[0] + 8, b[1] + 22], [a[0] - 20, a[1] + 28], [-20, flank(0.36, 0)[1] + 30]]), { angle: 1.5, gap: 3.4, w: WIDTH.fine, holes: st.lights, len: 120, skip: 0.06, over: 1, fade: [[400, a[1] - 6], [400, a[1] + 34]] });
        const yH = F(0, 0)[1];
        dark(st, [[toe[0] - 4, yH - 5], [PLATE_W, yH - 5], [PLATE_W, yH + 7], [toe[0] - 4, yH + 7]], 0.4, { angle: 1, w: WIDTH.hair, holes: [front, blind] });
        pen.line(F(H.x0 + 1.1, 0), F(H.x1, 0), { passes: 3, w: WIDTH.line });
        ink(st, [flank(0.36, 0), a, b, toe], { passes: 2, w: WIDTH.line, wob: 2 });
      }
      // What has come down from the face lies in heaps along its foot.
      const sr = st.rnd.fork('scree');
      const heaps: Pt[][] = [];
      for (let s = 0.06; s < 0.97; s += sr.range(0.09, 0.15)) {
        const w = sr.range(0.03, 0.055);
        const h = sr.range(0.13, 0.3) * (s > 0.8 ? 0.6 : 1);
        heaps.push([cut(s - w, 0, -0.45), cut(s - w * 0.55, h * 0.75, -0.1), cut(s + w * 0.1, h, -0.06), cut(s + w * 0.62, h * 0.7, -0.1), cut(s + w * 1.1, 0, -0.45)]);
      }
      pen.eraseAll(heaps, band(st));
      for (const heap of heaps) {
        st.shade(heap, 0.3, { angle: 12, w: WIDTH.hair });
        pen.curve(heap, false, { passes: 2, w: WIDTH.fine, wob: 1.4 });
        const a = heap[0] as Pt;
        const b = heap[4] as Pt;
        const tip = heap[2] as Pt;
        for (let i = 0; i < 4; i++) {
          const p = mix(mix(a, b, sr.range(0.2, 0.8)), tip, sr.range(0.1, 0.6));
          const k = sr.range(2.5, 4.5);
          pen.poly([[p[0] - k, p[1] + k * 0.3], [p[0] - k * 0.2, p[1] - k * 0.6], [p[0] + k, p[1] + k * 0.2]], false, { passes: 1, w: WIDTH.fine, over: 0 });
        }
      }
      // The stone's shadow comes toward us.
      const first = STONE_SHAPE[0] as readonly [number, number];
      const last = STONE_SHAPE[STONE_SHAPE.length - 1] as readonly [number, number];
      shadow(st, [P(first[0], 0, S.z0), P(last[0], 0, S.z0), P(last[0] + 0.1, 0, S.z0 - 0.5), P(-0.9, 0, S.z0 - 0.82), P(first[0] + 0.12, 0, S.z0 - 0.8)], 3.2, 2);
      // Rubble under the cut, less of it further out.
      cobbles(
        st,
        95,
        (q) => {
          const t = q.next() ** 2.2;
          const Z = lerp(9.4, 2.9, t);
          const X = q.range(-0.56 * Z, Math.min(5.4, 0.7 * Z));
          return P(X, 0, Math.min(Z, footZ(X) - 0.5));
        },
        (p) => lerp(3, 12, (p[1] - 400) / (PLATE_H - 400)),
      );
      // The cart track from the house down to the pit: two ruts, going out of use.
      const way: readonly (readonly [number, number])[] = [[2.0, 2.86], [2.9, 4.2], [4.25, 6.5], [6.3, 10], [9.0, 15], [H.x0 + 1.9, H.z0 - 0.4]];
      const ruts: Pt[][] = [];
      for (const off of [-0.28, 0.28]) {
        const rut = way.map(([X, Z]): Pt => P(X + off, 0, Z));
        // Broken where the grass has taken it back.
        const gap = off < 0 ? 0.55 : 0.3;
        ruts.push([rut[0] as Pt, mix(rut[0] as Pt, rut[1] as Pt, 0.55), mix(rut[1] as Pt, rut[2] as Pt, gap)]);
        ruts.push([mix(rut[1] as Pt, rut[2] as Pt, gap + 0.22), rut[2] as Pt, rut[3] as Pt, rut[4] as Pt, rut[5] as Pt]);
      }
      marks(st, ruts, 0.8, true);
      // Grass at the foot of the cut, out on the floor, and down the middle of the track nobody uses.
      for (const [X, Z] of [[-2.9, 6.5], [-1.2, 7.5], [1.1, 8.4], [2.7, 9.1], [-1.3, 3.15], [0.75, 3.3], [1.2, 3.9], [4.9, 8.8], [3.6, 5.0], [5.4, 6.2], [7.4, 12.6]] as const) tuft(P(X, 0, Z), (0.16 * c.depth) / Z, 4);
      for (const [X, Z] of [[2.4, 3.5], [3.5, 5.3], [5.2, 8.0], [7.5, 12.0]] as const) tuft(P(X, 0, Z), (0.1 * c.depth) / Z, 3);
      marks(st, blades, 0.9, true);
    });

    // The stone: a broken block, its top to the moon and its face to us.
    st.item(stoneY, () => {
      const near = STONE_SHAPE.map(([X, Y]) => P(X, Y, S.z0));
      const far = STONE_SHAPE.map(([X, Y]) => P(lerp(X, -1.08, 0.06), Y * 0.96, S.z1));
      const at = (i: number): Pt => near[i] as Pt;
      pen.eraseAll([hull([...near, ...far])], band(st));
      // What faces up is bare; where its corner broke off on the right, it is turned from the moon.
      for (const i of [1, 2, 3]) st.face([at(i), at(i + 1), far[i + 1] as Pt, far[i] as Pt], i === 3 ? 0.04 : 0.14, { angle: -8 });
      st.face([at(4), at(5), far[5] as Pt, far[4] as Pt], 0.5, { angle: -70 });
      pen.eraseAll([near], 0);
      // Its face is two planes, the right one turned a little further from the light.
      const m = P(-1.3, 0, S.z0);
      st.face([at(0), at(1), at(2), at(3), m], 0.3, { angle: -74, passes: 0 });
      st.face([at(3), at(4), at(5), at(6), at(7), m], 0.5, { angle: -52, passes: 0 });
      pen.poly(near, true, { passes: 3, w: WIDTH.line });
      pen.line(at(3), m, { passes: 2, w: WIDTH.fine });
      // The holes the drills left along its upper edge, and a crack.
      const along = (X: number, Y: number): Pt => P(X, Y, S.z0);
      for (let i = 0; i < 6; i++) pen.line(along(-1.16 + i * 0.07, 0.54 - i * 0.006), along(-1.16 + i * 0.07, 0.36), { passes: 1, w: WIDTH.fine });
      pen.poly([along(-1.62, 0.44), along(-1.54, 0.24), along(-1.6, 0.03)], false, { passes: 1, w: WIDTH.fine });
      pen.poly([along(-0.62, 0.5), along(-0.7, 0.3), along(-0.64, 0.14)], false, { passes: 1, w: WIDTH.fine });
    });
  },
};

export const lastPlates: readonly Plate[] = [square, bridge, quarry];
