// Pieces the plates of the town needed and the kit in ../plate.ts did not
// have: surfaces that are not the walls of a box (a sky, a cliff, a river, a
// stair wall), a moon, planks and masonry, trees, people who are part of the
// picture. All of it is made of the pen's own strokes and could be moved into
// the kit later.

import type { Look } from '../../contracts.ts';
import { drawFigure } from '../figure.ts';
import type { HatchStyle, Pt, Rng } from '../pen.ts';
import { WIDTH, clipToRect, grow, lerp, mix, oval, strip } from '../pen.ts';
import type { Room, Stage } from '../plate.ts';
import { ADULT, PLATE_H, PLATE_W } from '../plate.ts';

/** A point of a four-cornered shape (top left, top right, bottom right, bottom left): u across, v down. */
export function at(q: readonly Pt[], u: number, v: number): Pt {
  return mix(mix(q[0] as Pt, q[1] as Pt, u), mix(q[3] as Pt, q[2] as Pt, u), v);
}

/** A part of a four-cornered shape, from u0 to u1 across and v0 to v1 down. */
export function sub(q: readonly Pt[], u0: number, u1: number, v0: number, v1: number): Pt[] {
  return [at(q, u0, v0), at(q, u1, v0), at(q, u1, v1), at(q, u0, v1)];
}

/** The bare-paper band the Court's manner leaves round things. */
export function band(st: Stage, extra = 0): number {
  return st.court ? 2.5 + extra : extra;
}

/** The page, a little inside its edge: what a surface is cut down to. The Court's manner goes nearer the edge. */
export function onPage(st: Stage, poly: readonly Pt[]): Pt[] {
  const m = st.court ? 12 : 24;
  return clipToRect(poly, m, m * 0.8, PLATE_W - m, PLATE_H - m * 0.8);
}

export interface SurfaceSpec {
  /** Tone in the day manner, 0 to 1. */
  day: number;
  /** Tone in the Court's manner. Default 0.9. */
  dark?: number;
  /** Direction of the strokes. Default -55. */
  angle?: number;
  /** Red under the black, in the Court's manner: the far wall, the air behind things. */
  red?: boolean;
  /** Shapes left bare besides the declared lights. */
  holes?: readonly (readonly Pt[])[];
  /** Day manner only: shading that dies away from the first point toward the second. */
  fade?: readonly [Pt, Pt];
  /** Longest stroke in the day manner. Default 110. */
  len?: number;
  /** Do not leave the declared lights bare. */
  ignoreLights?: boolean;
}

/**
 * A wall, a sky, a floor that st.room() cannot make: hatched lightly in the
 * day manner, scribbled nearly black in the Court's, and in both left bare
 * wherever a light has been declared. Call it inside st.wall().
 */
export function surface(st: Stage, poly: readonly Pt[], spec: SurfaceSpec): void {
  const p = onPage(st, poly);
  if (p.length < 3) return;
  const pen = st.pen;
  const holes = [...(spec.ignoreLights ? [] : st.lights), ...(spec.holes ?? [])];
  const angle = spec.angle ?? -55;
  if (st.court) {
    const inner = grow(p, -3);
    if (spec.red) pen.hatch(inner, { ink: 'red', angle: -62, gap: 4.2, w: WIDTH.line, holes, len: 220, over: 3 });
    pen.tone(inner, spec.dark ?? 0.9, { angle, holes, over: 3.5, wob: 1.4 });
  } else if (spec.day >= 0.55) {
    pen.tone(p, spec.day, { angle, holes, over: 4, wob: 1.4, w: WIDTH.fine });
  } else {
    pen.tone(p, spec.day, { angle, holes, over: 5, len: spec.len ?? 110, skip: 0.08, w: WIDTH.hair, fade: spec.fade });
  }
}

/** A rough ring round a point: the shape of a glow. Declare it with st.light(). */
export function glow(r: Rng, c: Pt, radius: number, squash = 0.92, n = 12): Pt[] {
  const ring: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = radius * r.range(0.84, 1.14);
    ring.push([c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr * squash]);
  }
  return ring;
}

/**
 * The moon: a disc of bare paper with a ring of bare sky round it. Call it in
 * draw() (it declares its light), and it notes its own drawing on the wall.
 */
export function moon(st: Stage, c: Pt, radius: number, halo = 2.1): void {
  const r = st.rnd.fork('moon');
  st.light(glow(r, c, radius * halo));
  st.wall(() => {
    const pen = st.pen;
    const disc = oval(c[0], c[1], radius, radius, 14);
    pen.curve(disc, true, { passes: 3, w: WIDTH.line });
    // Its seas: a little hatching on the side away from the sun.
    pen.hatch(oval(c[0] + radius * 0.28, c[1] + radius * 0.12, radius * 0.55, radius * 0.7, 9), { gap: 3.4, angle: -50, w: WIDTH.fine, skip: 0.2, ink: st.court ? 'red' : 'ink' });
    // A few scratches outward into the dark.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + r.range(-0.2, 0.2);
      const r0 = radius * halo * r.range(0.8, 0.95);
      const r1 = radius * halo * r.range(1.05, 1.3);
      pen.line([c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0 * 0.92], [c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1 * 0.92], { passes: 1, w: WIDTH.fine, ink: st.court ? 'red' : 'ink', o: 0.7 });
    }
  });
}

/** Boards side by side in a four-cornered shape: the joints, a nail or two, a knot. `across` true lays them level. */
export function planks(st: Stage, q: readonly Pt[], n: number, spec: { across?: boolean; tone?: number; nails?: boolean; w?: number } = {}): void {
  const pen = st.pen;
  const r = st.rnd.fork('planks' + Math.round((q[0] as Pt)[0]) + Math.round((q[0] as Pt)[1]));
  const tone = spec.tone ?? 0;
  for (let i = 0; i < n; i++) {
    const a = i / n;
    const b = (i + 1) / n;
    const board = spec.across ? sub(q, 0, 1, a, b) : sub(q, a, b, 0, 1);
    if (tone > 0) st.shade(board, tone * r.range(0.5, 1.5), { angle: spec.across ? -4 + r.range(-3, 3) : -86 + r.range(-3, 3), skip: 0.15 });
    if (i > 0) {
      const p0 = spec.across ? at(q, 0, a) : at(q, a, 0);
      const p1 = spec.across ? at(q, 1, a) : at(q, a, 1);
      pen.line(p0, p1, { passes: 2, w: spec.w ?? WIDTH.line, over: 0, wob: 1.2 });
    }
    if (spec.nails) {
      for (const t of [0.08, 0.92]) {
        const k = spec.across ? at(q, t, (a + b) / 2) : at(q, (a + b) / 2, t);
        pen.specks(k[0], k[1], 0.8, 2, { w: WIDTH.bold });
      }
    }
    if (r.chance(0.3)) {
      const k = spec.across ? at(q, r.range(0.2, 0.8), (a + b) / 2) : at(q, (a + b) / 2, r.range(0.2, 0.8));
      pen.curve(oval(k[0], k[1], 2.2, 3.6, 6), true, { passes: 2, w: WIDTH.fine });
    }
  }
}

/** Courses of stone in a four-cornered shape: level joints and staggered upright ones, none of them finished. */
export function masonry(st: Stage, q: readonly Pt[], rows: number, cols: number, spec: { style?: HatchStyle; o?: number } = {}): void {
  const pen = st.pen;
  const r = st.rnd.fork('stone' + Math.round((q[0] as Pt)[0]) + Math.round((q[0] as Pt)[1]));
  const ink = spec.style?.ink;
  for (let j = 1; j < rows; j++) {
    const v = j / rows + r.range(-0.01, 0.01);
    const a = r.range(0, 0.2);
    const b = r.range(0.8, 1);
    pen.line(at(q, a, v), at(q, b, v), { passes: 1, w: WIDTH.fine, over: 0, wob: 1, ink, o: spec.o ?? 0.8 });
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (r.chance(0.35)) continue;
      const u = (i + (j % 2 === 0 ? 0.5 : 0) + r.range(-0.1, 0.1)) / cols;
      if (u <= 0.03 || u >= 0.97) continue;
      pen.line(at(q, u, j / rows), at(q, u, (j + 1) / rows), { passes: 1, w: WIDTH.fine, over: 0, wob: 0.6, ink, o: spec.o ?? 0.8 });
    }
  }
}

/** The height on the page of a standing adult at distance Z. */
export function tall(st: Stage, Z: number): number {
  return (ADULT * st.depth_) / Math.max(Z, 0.05);
}

export interface Extra {
  /** Where the feet are on the page, and the height of an adult there. */
  x: number;
  y: number;
  scale: number;
  character: string;
  look: Look;
  pose?: string;
  facing?: -1 | 1;
  /** Draw order, when it differs from the feet's own y. */
  order?: number;
}

/** Somebody who is part of the picture: girls on a stair, two men holding a stone. Drawn in turn with everything else. */
export function extra(st: Stage, e: Extra): void {
  st.item(e.order ?? e.y, () => drawFigure(st.pen, { x: e.x, y: e.y, scale: e.scale, character: e.character, look: e.look, pose: e.pose, facing: e.facing ?? 1, court: st.court }));
}

/**
 * A tree as the pen makes one: a trunk gone over, a few boughs, and a crown
 * of scribble (or, bare, only the boughs). `foot` is where it stands on the
 * page, `h` its whole height and `w` the width of its crown.
 */
export function tree(st: Stage, foot: Pt, h: number, w: number, spec: { bare?: boolean; tone?: number; lean?: number; seed?: string } = {}): void {
  const pen = st.pen;
  const r = st.rnd.fork('tree' + (spec.seed ?? '') + Math.round(foot[0]) + Math.round(foot[1]));
  const lean = spec.lean ?? r.range(-0.08, 0.08);
  const top: Pt = [foot[0] + lean * h, foot[1] - h];
  const fork = mix(foot, top, 0.42);
  const trunk: Pt[] = [[foot[0] - w * 0.06, foot[1]], [fork[0] - w * 0.035, fork[1]], [fork[0] + w * 0.035, fork[1]], [foot[0] + w * 0.06, foot[1]]];
  const crown: Pt[] = [];
  const n = 11;
  const cc = mix(fork, top, 0.5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    crown.push([cc[0] + Math.cos(a) * w * 0.5 * r.range(0.7, 1.15), cc[1] + Math.sin(a) * h * 0.34 * r.range(0.75, 1.1)]);
  }
  st.clear(trunk);
  pen.tone(trunk, 0.8, { angle: -84 });
  pen.poly([trunk[0] as Pt, trunk[1] as Pt], false, { passes: 2 });
  pen.poly([trunk[3] as Pt, trunk[2] as Pt], false, { passes: 2 });
  // Boughs.
  const boughs = spec.bare ? 7 : 4;
  for (let i = 0; i < boughs; i++) {
    const from = mix(fork, top, r.range(0, 0.5));
    const side = i % 2 === 0 ? -1 : 1;
    const end: Pt = [from[0] + side * w * r.range(0.22, 0.48), from[1] - h * r.range(0.12, 0.34)];
    const mid: Pt = [mix(from, end, 0.5)[0] + side * w * 0.04, mix(from, end, 0.5)[1] + h * 0.03];
    pen.curve([from, mid, end], false, { passes: 2, w: WIDTH.line, wob: 1.2 });
    if (spec.bare) {
      for (let k = 0; k < 2; k++) {
        const t = mix(mid, end, r.range(0.1, 0.9));
        pen.line(t, [t[0] + side * w * r.range(0.04, 0.16), t[1] - h * r.range(0.05, 0.14)], { passes: 1, w: WIDTH.fine, wob: 1 });
      }
    }
  }
  pen.line(fork, top, { passes: 2, w: WIDTH.line, wob: 2 });
  if (!spec.bare) {
    const tone = spec.tone ?? 0.7;
    st.clear(crown);
    pen.scribble(crown, { gap: 3.2 / Math.max(tone, 0.2) * 0.7, angle: -38, w: WIDTH.fine, over: 5, wob: 2 });
    pen.scribble(crown, { gap: 4.6 / Math.max(tone, 0.2) * 0.7, angle: 24, w: WIDTH.fine, over: 5, wob: 2 });
    pen.curve(crown, true, { passes: 1, w: WIDTH.fine, wob: 3 });
  }
}

/** Cobbles, or flags, or rubble: short curved marks scattered over a piece of ground, bigger toward us. */
export function cobbles(st: Stage, count: number, spot: (r: Rng) => Pt, size: (p: Pt) => number, o = 0.7): void {
  const r = st.rnd.fork('cobbles');
  for (let i = 0; i < count; i++) {
    const p = spot(r);
    const s = size(p);
    st.pen.curve([[p[0] - s, p[1]], [p[0], p[1] - s * 0.34], [p[0] + s, p[1]]], false, { passes: 1, w: WIDTH.fine, over: 0, o, ink: st.court ? 'paper' : 'ink' });
  }
}

/**
 * Board walls: the joints between upright boards on the back wall and both
 * side walls of a room. Ink lines in the day manner; in the Court's, lines of
 * bare paper rubbed out of the dark. Call it straight after st.room(), before
 * doors and windows, which then stand in front of it.
 */
export function boarding(st: Stage, room: Room, across: number): void {
  st.wall(() => {
    const r = st.rnd.fork('boarding');
    const lines: [Pt, Pt][] = [];
    for (let i = 1; i < across; i++) {
      const u = (i + r.range(-0.12, 0.12)) / across;
      lines.push([room.on('back', u, 0.02), room.on('back', u, room.H - 0.02)]);
    }
    const step = (room.XR - room.XL) / across;
    for (const wall of ['left', 'right'] as const) {
      for (let Z = room.ZB - step; Z > room.ZN * 0.45; Z -= step * r.range(0.9, 1.1)) {
        const a = (room.ZB - Z) / (room.ZB - room.ZN);
        const lo = room.on(wall, a, 0.02);
        const hi = room.on(wall, a, room.H - 0.02);
        if (lo[0] < -40 || lo[0] > PLATE_W + 40) break;
        // Cut at the edge of the page.
        const t0 = hi[1] < 14 ? (14 - hi[1]) / (lo[1] - hi[1]) : 0;
        const t1 = lo[1] > PLATE_H - 14 ? (PLATE_H - 14 - hi[1]) / (lo[1] - hi[1]) : 1;
        lines.push([mix(hi, lo, t1), mix(hi, lo, t0)]);
      }
    }
    if (st.court) st.pen.eraseAll(lines.map(([a, b]) => strip(a, b, 1.3, 1.3)));
    else for (const [a, b] of lines) st.pen.line(a, mix(a, b, r.range(0.86, 1)), { passes: 1, w: WIDTH.fine, wob: 1, o: 0.7 });
    void lerp;
  });
}

/**
 * A line that is light: in the Court's manner it is rubbed out of the dark
 * (a rib of a vault, the edge of something seen without a lamp), in the day
 * manner it is an ordinary thin line. `w` is its width when rubbed out.
 */
export function ghost(st: Stage, points: readonly Pt[], w = 1.4, closed = false): void {
  if (points.length < 2) return;
  const pts = closed ? [...points, points[0] as Pt] : points;
  if (st.court) {
    const strips: Pt[][] = [];
    for (let i = 0; i + 1 < pts.length; i++) strips.push(strip(pts[i] as Pt, pts[i + 1] as Pt, w, w));
    st.pen.eraseAll(strips);
  } else st.pen.poly(pts, false, { passes: 1, w: WIDTH.fine, o: 0.7 });
}

/** Several ghost lines at once: one rubbing-out for all of them. */
export function ghosts(st: Stage, lines: readonly (readonly Pt[])[], w = 1.4): void {
  if (st.court) {
    const strips: Pt[][] = [];
    for (const pts of lines) for (let i = 0; i + 1 < pts.length; i++) strips.push(strip(pts[i] as Pt, pts[i + 1] as Pt, w, w));
    st.pen.eraseAll(strips);
  } else for (const pts of lines) st.pen.poly(pts, false, { passes: 1, w: WIDTH.fine, o: 0.7 });
}
