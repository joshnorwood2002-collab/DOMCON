// What a plate is, and the furniture of rooms, drawn with the pen.
//
// HOW A PLATE IS WRITTEN (src/art/plates/first.ts is the worked example):
//
//   const HORIZON = 262;                               // eye level: every standing person's eyes are on this line
//   export const parlour: Plate = {
//     id: 'parlour',                                   // the id in docs/LOOK.md
//     anchors: {                                       // every catalogue anchor, by name, and no others
//       table: spot(610, 430),                         //   a thing: where it is on the page
//       middle: stand(430, 540, HORIZON),              //   a person: where the FEET are; the scale follows
//     },
//     stand: { in_chair: { pose: 'sitting' } },        // only where standing upright would be wrong
//     draw(st) {
//       st.view({ vp: [540, HORIZON], skew: 0.01 });   // where we stand: FIRST
//       st.lightSide = 1;                              // light from the right
//       const room = st.room({ back: [250, 800, 400], height: 1.8 });   // the back wall's floor line; ceiling in eye-heights
//       door(st, room, { wall: 'left', at: 0.4, span: 0.22, open: 0.6 });
//       windowOn(st, room, { wall: 'back', at: 0.6, w: 0.9, wedge: true });
//       table(st, [610, 470], { w: 0.6, d: 0.5 });     // furniture stands where the middle of its FRONT edge meets the floor
//       st.item(455, () => { st.pen.line(...); });     // anything else, drawn in its turn: 455 is the floor y it stands at
//     },
//   };
//
// Then add it to the list at the foot of your file, run
// `node scripts/art-preview.ts --only parlour` and LOOK at e2e/artifacts/art/.
//
// THINGS TO KNOW
// - Sizes of furniture are in EYE-HEIGHTS (the height of a standing person's
//   eyes, about 1.6 m): a table is 0.47 high, a door 1.28, a living room 1.8,
//   an attic 1.25. Places on the page are in plate units (1000 by 600).
// - Nothing is drawn when you call a piece of furniture. It is noted, and at
//   the end everything is drawn from the back of the room forward (by the
//   floor y of its nearest edge), each thing rubbing out what is behind it,
//   with the people standing in their places among it. You never draw the
//   people who speak. (People who are part of the picture, like those waiting
//   on the benches in `offices`, you draw yourself with drawFigure.)
// - A long thing that runs away from us (a bench, a table seen end-on) is one
//   item at its NEAR end, so it is drawn after everything that stands beside
//   it further back. If something there gets rubbed out, give it a later
//   order: st.item(601, ...) or, for an anchor, stand: { x: { order: 601 } }.
// - You never choose the manner. The same plate is drawn light (the day
//   manner) or scribbled nearly black with its shapes left bare and red in the
//   air (the Court's manner: Court plates always, others when the mood says
//   so), and in that manner the ceiling comes down as st.close goes from 0 to
//   1. Keep doors and windows below the lowest ceiling (see RoomSpec.low), or
//   use room.H. Use st.court only to add or leave out a detail. Use st.face,
//   st.shade, st.solid and st.clear rather than the pen's tone and erase where
//   you can: they adjust themselves to the manner.
// - Light is bare paper. Declare its shape with st.light(...) (windows, lamps
//   and doors do it themselves) and the walls and floor are hatched round it.
//   A night room in the day manner needs tones of 0.4 to 0.7 for its lamp to
//   show: RoomSpec.tones.
// - Things on a wall go in st.wall(() => ...); room.on / room.quad / room.at
//   find places on walls, room.floor and room.ceiling on those, st.P(X, Y, Z)
//   anywhere, st.box and st.post build solid things there.
// - Budget: about 4,000 strokes and 350 KB with four people standing in it, in
//   the Court's manner at closeness 1 (the preview prints both). Scribble
//   (pen.scribble, tone above 0.55) is cheap; many short hatch strokes are not.
// - Seeded: use st.rnd (or st.rnd.fork('name')) for anything random, never
//   Math.random. No SVG filters, no document.

import type { Anchor, FigureOnStage, SceneMood } from '../contracts.ts';
import { drawFigure } from './figure.ts';
import type { HatchStyle, Ink, LineStyle, Pt, Rng } from './pen.ts';
import { Pen, WIDTH, centroid, clamp, clipToRect, grow, hull, lerp, mix, oval, strip } from './pen.ts';

export const PLATE_W = 1000;
export const PLATE_H = 600;

/** A point in the room: X to the right of the eye, Y up from the floor, Z away from the eye; all in eye-heights. */
export type P3 = readonly [number, number, number];

export interface Standing {
  /** A pose forced by the place (`lying` in a bed, `sitting` in an armchair), whatever the person's look says. */
  pose?: string;
  /** Which way the person faces: -1 to the left of the page, 1 to the right. Default: toward the middle. */
  facing?: -1 | 1;
  /** Draw order, as a floor y, when it has to differ from the anchor's own y (someone IN a bed is drawn after the bed). */
  order?: number;
}

export interface Plate {
  readonly id: string;
  readonly anchors: Readonly<Record<string, Anchor>>;
  /** How people are placed at particular anchors, where standing upright would be wrong. */
  readonly stand?: Readonly<Record<string, Standing>>;
  draw(st: Stage): void;
}

/** An anchor for a thing: just a place on the page. `scale` is the height of an adult there, if anybody asks. */
export function spot(x: number, y: number, scale = 200): Anchor {
  return { x, y, scale };
}

/** An anchor for a person whose feet are at (x, y) in a room whose eye level is at `horizon`: the scale follows. */
export function stand(x: number, y: number, horizon: number): Anchor {
  return { x, y, scale: Math.round((y - horizon) * ADULT) };
}

/** A standing adult is this many eye-heights tall. */
export const ADULT = 1.07;

export type Wall = 'back' | 'left' | 'right';

export interface RoomSpec {
  /** The back wall's floor line on the page: left x, right x, y. */
  back: readonly [number, number, number];
  /** Ceiling height in eye-heights: a living room 1.8, an office 2.1, an attic 1.25. */
  height: number;
  /** The ceiling at closeness 1 in the Court's manner. Default: 0.74 of the height, never below 1.13. */
  low?: number;
  /** Day-manner tones, 0 to 1, for back wall, left wall, right wall, floor and ceiling. A night room wants 0.4 to 0.6. */
  tones?: { back?: number; left?: number; right?: number; floor?: number; ceiling?: number };
  /** How many floorboards across; 0 for none (stone, carpet, earth). Default 9. */
  boards?: number;
  /** Leave out surfaces: an outdoor place has no ceiling, a street no walls. */
  without?: readonly ('left' | 'right' | 'ceiling' | 'back' | 'floor')[];
}

/** A room that has been set out: use it to find places on its walls and floor. */
export interface Room {
  /** World X of the left and right walls, Z of the back wall, and the ceiling height as drawn this time. */
  readonly XL: number;
  readonly XR: number;
  readonly ZB: number;
  /** Z at the bottom edge of the page: the nearest floor that can be seen. */
  readonly ZN: number;
  readonly H: number;
  /** A place on the floor: u from the left wall (0) to the right (1), d from the back wall (0) to the bottom of the page (1). */
  floor(u: number, d: number): Pt;
  /** A place on a wall: `along` from 0 to 1 (left to right on the back wall; back to front on a side wall), `h` eye-heights up. */
  on(wall: Wall, along: number, h: number): Pt;
  /** The same in room coordinates, for building things against a wall. */
  at(wall: Wall, along: number, h: number): P3;
  /** An upright rectangle on a wall, from `a` to `b` along it and from height h0 up to h1. */
  quad(wall: Wall, a: number, b: number, h0: number, h1: number): Pt[];
  /** A place on the ceiling. */
  ceiling(u: number, d: number): Pt;
}

export interface FaceStyle extends HatchStyle {
  /** How many times the outline is gone over; 0 for no outline. Default 2. */
  passes?: number;
  /** Outline width. Default WIDTH.line. */
  lw?: number;
}

/** A box in the room, set out but not yet drawn. */
export interface Box {
  /** A point of the box: i across (0 left, 1 right), j up (0 bottom, 1 top), k away (0 front, 1 back). */
  c(i: number, j: number, k: number): Pt;
  /** The faces that can be seen from where we stand. */
  readonly faces: { front?: Pt[]; top?: Pt[]; left?: Pt[]; right?: Pt[]; bottom?: Pt[]; back?: Pt[] };
  /** Its outline on the page. */
  readonly hull: Pt[];
}

interface Item {
  y: number;
  n: number;
  draw: () => void;
}

/**
 * The page a plate is drawn on, with the room's geometry. One is made for each
 * drawing of a plate; plates and furniture talk to it and to its pen.
 */
export class Stage {
  readonly pen: Pen;
  readonly rnd: Rng;
  /** True when the plate is being drawn the Court's way. */
  readonly court: boolean;
  /** 0 to 1: how short of breath K. is. Always 0 in the day manner. */
  readonly close: number;
  /** Which side the light comes from: -1 the left of the page, 1 the right. Set it in draw(). */
  lightSide: -1 | 1 = -1;
  private vx = 500;
  private hy = 250;
  private depth = 900;
  private skew = 0;
  private splay = 0;
  private bare: Pt[][] = [];
  private shell: (() => void)[] = [];
  private items: Item[] = [];
  private count = 0;
  /** SVG text added on top of the finished drawing (the description on an undrawn plate). */
  extra = '';

  constructor(seed: string, court: boolean, closeness: number) {
    this.court = court;
    this.close = court ? clamp(closeness, 0, 1) : 0;
    this.pen = new Pen(seed, { density: 1 + this.close * 0.45 });
    this.rnd = this.pen.rnd.fork('stage');
  }

  // ------------------------------------------------------------ where things are

  /**
   * Says where we stand. `vp` is the vanishing point: its y is eye level, and
   * the eyes of every standing person in the plate are on that line. `depth`
   * is how quickly the floor runs away (smaller = a wider, deeper view).
   * `skew` leans every upright in the room (0.05 is plenty); `splay` leans
   * the two sides opposite ways, so that the walls close in (negative) or
   * fall open (positive).
   */
  view(v: { vp: readonly [number, number]; depth?: number; skew?: number; splay?: number }): void {
    this.vx = v.vp[0];
    this.hy = v.vp[1];
    this.depth = v.depth ?? 900;
    this.skew = v.skew ?? 0;
    this.splay = v.splay ?? 0;
  }

  get horizon(): number {
    return this.hy;
  }

  /** The view's depth: plate units per eye-height at distance 1. A thing w eye-heights thick at distance Z is w * depth_ / Z units on the page. */
  get depth_(): number {
    return this.depth;
  }

  /** A point of the room on the page. */
  P(X: number, Y: number, Z: number): Pt {
    const z = Math.max(Z, 0.05);
    const lean = (this.skew + this.splay * X) * Y;
    return [this.vx + (this.depth * (X + lean)) / z, this.hy + (this.depth * (1 - Y)) / z];
  }

  p3(p: P3): Pt {
    return this.P(p[0], p[1], p[2]);
  }

  /** The room coordinates [X, Z] of a place on the floor of the page. */
  ground(at: Pt): [number, number] {
    const dy = Math.max(at[1] - this.hy, 1);
    const Z = this.depth / dy;
    return [((at[0] - this.vx) * Z) / this.depth, Z];
  }

  /** How many plate units one eye-height is, for something standing on the floor at page height y. */
  eh(y: number): number {
    return Math.max(y - this.hy, 1);
  }

  /** The page y of the floor at distance Z. */
  floorY(Z: number): number {
    return this.hy + this.depth / Z;
  }

  // ------------------------------------------------------------ light, and order

  /** Declares a shape of light: walls, floor and ceiling are not hatched inside it. Call it before the room is drawn (that is, anywhere in draw()). */
  light(poly: readonly Pt[]): void {
    if (poly.length >= 3) this.bare.push([...poly]);
  }

  /** The shapes of light declared so far, for use as `holes` in your own hatching. */
  get lights(): readonly Pt[][] {
    return this.bare;
  }

  /** Something on a wall or part of the room itself: drawn after the walls, in the order given, behind all furniture and people. */
  wall(draw: () => void): void {
    this.shell.push(draw);
  }

  /** Something standing in the room: `y` is the page y where its nearest part meets the floor. Things are drawn from the back forward. */
  item(y: number, draw: () => void): void {
    this.items.push({ y, n: this.count++, draw });
  }

  // ------------------------------------------------------------ drawing in the two manners

  /** Tone for a thing, adjusted to the manner: in the Court's manner things are left much barer. */
  shade(poly: readonly Pt[], level: number, style: HatchStyle = {}): void {
    this.pen.tone(poly, this.court ? level * 0.6 : level, style);
  }

  /** A flat face of something: its outline gone over, and its tone. */
  face(poly: readonly Pt[], level = 0, style: FaceStyle = {}): void {
    const { passes, lw, ...hatch } = style;
    this.shade(poly, level, hatch);
    if (passes !== 0) this.pen.poly(poly, true, { passes: passes ?? 2, w: lw ?? WIDTH.line, ink: style.ink });
  }

  /** Clears the page behind a shape so that it stands in front of what is already drawn. In the Court's manner a band of bare paper is left round it. */
  clear(poly: readonly Pt[], halo = 0): void {
    this.pen.erase(poly, this.court ? halo + 2.5 : halo);
  }

  /** A box standing at a place on the floor (the middle of its front edge), w wide, d deep, h high, its foot `lift` above the floor. */
  box(at: Pt, w: number, d: number, h: number, lift = 0): Box {
    const [X, Z] = this.ground(at);
    return this.boxAt(X - w / 2, lift, Z, w, h, d);
  }

  /** A box by its near bottom left corner in room coordinates. */
  boxAt(X: number, Y: number, Z: number, w: number, h: number, d: number): Box {
    const c = (i: number, j: number, k: number): Pt => this.P(X + i * w, Y + j * h, Z + k * d);
    const quads: Record<string, Pt[]> = {
      front: [c(0, 1, 0), c(1, 1, 0), c(1, 0, 0), c(0, 0, 0)],
      back: [c(1, 1, 1), c(0, 1, 1), c(0, 0, 1), c(1, 0, 1)],
      top: [c(0, 1, 1), c(1, 1, 1), c(1, 1, 0), c(0, 1, 0)],
      bottom: [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)],
      left: [c(0, 1, 1), c(0, 1, 0), c(0, 0, 0), c(0, 0, 1)],
      right: [c(1, 1, 0), c(1, 1, 1), c(1, 0, 1), c(1, 0, 0)],
    };
    const faces: Box['faces'] = {};
    const all: Pt[] = [];
    for (const name of ['front', 'back', 'top', 'bottom', 'left', 'right'] as const) {
      const q = quads[name] as Pt[];
      let area = 0;
      for (let i = 0; i < 4; i++) {
        const a = q[i] as Pt;
        const b = q[(i + 1) % 4] as Pt;
        area += a[0] * b[1] - b[0] * a[1];
      }
      if (area > 0.5) faces[name] = q;
      all.push(...q);
    }
    return { c, faces, hull: hull(all) };
  }

  /**
   * Draws a box as a solid thing: clears the page behind it and shades its
   * faces (the top lightest, the side away from the light darkest). `tone` is
   * how dark the thing is: 0.2 pale wood or linen, 0.5 dark wood, 0.8 iron.
   */
  solid(b: Box, tone = 0.3, style: FaceStyle & { keep?: boolean } = {}): void {
    const { keep, ...face } = style;
    if (!keep) this.clear(b.hull);
    const lit = this.lightSide < 0 ? 'left' : 'right';
    const f = b.faces;
    if (f.top) this.face(f.top, tone * 0.3, { angle: -18, ...face });
    if (f.bottom) this.face(f.bottom, tone * 1.2, { angle: -18, ...face });
    if (f.left) this.face(f.left, tone * (lit === 'left' ? 0.55 : 1.25), { angle: -72, ...face });
    if (f.right) this.face(f.right, tone * (lit === 'right' ? 0.55 : 1.25), { angle: -72, ...face });
    if (f.front) this.face(f.front, tone * 0.8, face);
  }

  /** The shadow a box throws on the floor, away from the light. The day manner only: the Court's floor is dark already. */
  shadow(b: Box, reach = 0.5, level = 0.4): void {
    if (this.court) return;
    const a = b.c(0, 0, 0);
    const c = b.c(1, 0, 0);
    const e = b.c(1, 0, 1);
    const g = b.c(0, 0, 1);
    const w = Math.abs(c[0] - a[0]) * reach * 0.6 + 6;
    const s = -this.lightSide;
    const drop = 5;
    const poly: Pt[] = s > 0 ? [c, e, [e[0] + w * 0.8, e[1] + drop * 0.4], [c[0] + w, c[1] + drop], [a[0] + w * 0.2, a[1] + drop + 3], a] : [a, g, [g[0] - w * 0.8, g[1] + drop * 0.4], [a[0] - w, a[1] + drop], [c[0] - w * 0.2, c[1] + drop + 3], c];
    this.pen.tone(poly, level, { angle: -8, holes: [b.hull], over: 4 });
  }

  /** A straight line between two points of the room. */
  line3(a: P3, b: P3, style: LineStyle = {}): void {
    this.pen.line(this.p3(a), this.p3(b), style);
  }

  /** A post, leg or rail between two points of the room, `w` eye-heights thick: cleared, outlined and shaded. */
  post(a: P3, b: P3, w: number, tone = 0.4, style: FaceStyle = {}): void {
    const pa = this.p3(a);
    const pb = this.p3(b);
    const s = strip(pa, pb, (w * this.depth) / Math.max(a[2], 0.05), (w * this.depth) / Math.max(b[2], 0.05));
    this.face(s, tone, { angle: -70, ...style });
  }

  // ------------------------------------------------------------ the room

  /**
   * Sets out the room and notes its walls, floor and ceiling for drawing.
   * Call st.view() first. In the day manner the surfaces are light (see
   * `tones`); in the Court's manner they are scribbled nearly black, and the
   * ceiling comes down as closeness rises.
   */
  room(spec: RoomSpec): Room {
    const [bx0, bx1, by] = spec.back;
    const ZB = this.depth / Math.max(by - this.hy, 1);
    const XL = ((bx0 - this.vx) * ZB) / this.depth;
    const XR = ((bx1 - this.vx) * ZB) / this.depth;
    const ZN = this.depth / (PLATE_H - this.hy);
    const low = Math.max(spec.low ?? spec.height * 0.74, Math.min(spec.height, 1.13));
    const H = lerp(spec.height, low, this.close);
    const zAt = (d: number): number => lerp(ZB, ZN, d);
    const at = (wall: Wall, along: number, h: number): P3 => (wall === 'back' ? [lerp(XL, XR, along), h, ZB] : [wall === 'left' ? XL : XR, h, zAt(along)]);
    const room: Room = {
      XL,
      XR,
      ZB,
      ZN,
      H,
      floor: (u, d) => this.P(lerp(XL, XR, u), 0, zAt(d)),
      at,
      on: (wall, along, h) => this.p3(at(wall, along, h)),
      quad: (wall, a, b, h0, h1) => [this.p3(at(wall, a, h1)), this.p3(at(wall, b, h1)), this.p3(at(wall, b, h0)), this.p3(at(wall, a, h0))],
      ceiling: (u, d) => this.P(lerp(XL, XR, u), H, zAt(d)),
    };
    const without = new Set<string>(spec.without ?? []);
    const tones = spec.tones ?? {};
    const boards = spec.boards ?? 9;
    this.shell.unshift(() => this.drawRoom(room, without, tones, boards));
    return room;
  }

  private drawRoom(room: Room, without: ReadonlySet<string>, tones: NonNullable<RoomSpec['tones']>, boards: number): void {
    const pen = this.pen;
    const { XL, XR, ZB, H } = room;
    const ZF = Math.min(this.depth / (PLATE_H + 60 - this.hy), room.ZN);
    const m = this.court ? 12 : 24;
    const clip = (poly: Pt[]): Pt[] => clipToRect(poly, m, m * 0.8, PLATE_W - m, PLATE_H - m * 0.8);
    const P = (X: number, Y: number, Z: number): Pt => this.P(X, Y, Z);
    // Where a side wall leaves the page it is cut off a little beyond the edge.
    const zSide = (X: number): number => {
      const zEdge = Math.abs(X) < 0.01 ? ZF : (this.depth * Math.abs(X)) / (X < 0 ? this.vx + 80 : PLATE_W + 80 - this.vx);
      return clamp(zEdge, ZF * 0.5, ZB);
    };
    const zl = zSide(XL);
    const zr = zSide(XR);
    // The ceiling is followed toward us until it has left the top of the page, however low it is.
    const zTop = Math.min(ZF * 0.3, (this.depth * Math.max(H - 1, 0.02)) / (this.hy + 90));
    const surfaces: { name: string; poly: Pt[]; day: number; dark: number; angle: number }[] = [
      { name: 'ceiling', poly: [P(XL, H, ZB), P(XR, H, ZB), P(XR, H, Math.min(zr, zTop * 2)), P(XR, H, zTop), P(XL, H, zTop), P(XL, H, Math.min(zl, zTop * 2))], day: tones.ceiling ?? 0.14, dark: 0.97, angle: -12 },
      { name: 'back', poly: [P(XL, H, ZB), P(XR, H, ZB), P(XR, 0, ZB), P(XL, 0, ZB)], day: tones.back ?? 0.07, dark: 0.84, angle: -55 },
      { name: 'left', poly: [P(XL, H, Math.min(zl, zTop * 2)), P(XL, H, ZB), P(XL, 0, ZB), P(XL, 0, zl)], day: tones.left ?? (this.lightSide < 0 ? 0.2 : 0.06), dark: 0.9, angle: -74 },
      { name: 'right', poly: [P(XR, H, ZB), P(XR, H, Math.min(zr, zTop * 2)), P(XR, 0, zr), P(XR, 0, ZB)], day: tones.right ?? (this.lightSide > 0 ? 0.2 : 0.06), dark: 0.9, angle: -36 },
      { name: 'floor', poly: [P(XL, 0, ZB), P(XR, 0, ZB), P(XR, 0, zr), P(XR, 0, ZF), P(XL, 0, ZF), P(XL, 0, zl)], day: tones.floor ?? 0.16, dark: 0.78, angle: 2 },
    ];
    const holes = this.bare;
    for (const s of surfaces) {
      if (without.has(s.name)) continue;
      const poly = clip(s.poly);
      if (poly.length < 3) continue;
      if (this.court) {
        // The Court's page: scribbled nearly black, the edges of the room left as bare lines, red under the back wall.
        const inner = grow(poly, -3);
        if (s.name === 'back') pen.hatch(inner, { ink: 'red', angle: -62, gap: 4.2, w: WIDTH.line, holes, len: 220, over: 3 });
        pen.tone(inner, Math.max(s.dark, s.day), { angle: s.angle, holes, over: 3.5, wob: 1.4 });
      } else {
        // The day manner: shading gathers in the far corners of the room and dies away toward the edge of the page.
        const c = centroid(s.poly.slice(0, 2).concat(s.name === 'floor' || s.name === 'back' ? s.poly.slice(0, 2) : s.poly.slice(1, 3)));
        const far: Pt = s.name === 'ceiling' ? [c[0], c[1] - 10] : s.name === 'floor' ? [c[0], c[1] + 6] : s.name === 'back' ? [c[0], c[1]] : [c[0], this.hy];
        const out: Pt = s.name === 'ceiling' ? [far[0], m] : s.name === 'floor' ? [far[0], PLATE_H + 80] : s.name === 'back' ? [far[0], this.hy + (PLATE_H - this.hy) * 0.55] : [s.name === 'left' ? -60 : PLATE_W + 60, this.hy];
        pen.tone(poly, s.day, { angle: s.angle, holes, over: 5, len: 110, skip: 0.08, w: WIDTH.hair, fade: s.day < 0.35 ? [far, out] : undefined });
      }
    }
    // Floorboards run away from us to the vanishing point.
    if (boards > 0 && !without.has('floor')) {
      const strips: Pt[][] = [];
      for (let i = 1; i < boards; i++) {
        const X = lerp(XL, XR, i / boards) + this.rnd.gauss() * 0.01;
        const a = P(X, 0, ZB);
        const zEnd = Math.max(ZF, zSide(X) * 0.2);
        const b = P(X, 0, zEnd);
        if (this.court) strips.push(strip(a, b, 1.2, 2.6));
        else pen.line(a, mix(a, b, this.rnd.range(0.82, 1)), { w: WIDTH.fine, passes: 1, wob: 1, o: 0.7 });
      }
      if (this.court) pen.eraseAll(strips.map((q) => clipToRect(q, m, m, PLATE_W - m, PLATE_H - m)));
      else {
        // A few board ends.
        for (let i = 0; i < boards; i++) {
          const X0 = lerp(XL, XR, i / boards);
          const X1 = lerp(XL, XR, (i + 1) / boards);
          const Z = lerp(ZB, room.ZN, this.rnd.range(0.15, 0.9));
          pen.line(P(X0, 0, Z), P(X1, 0, Z), { w: WIDTH.fine, passes: 1, wob: 0.6, over: 0, o: 0.7 });
        }
      }
    }
    if (!this.court) {
      // The edges of the box, gone over: the back wall's outline and the four lines that run out to the corners of the page.
      const corner = (X: number, Y: number, z: number): void => {
        const a = P(X, Y, ZB);
        const b = P(X, Y, z);
        const end = clipToRect([a, b, mix(a, b, 0.5)], m, m, PLATE_W - m, PLATE_H - m);
        let far = a;
        for (const q of end) if (Math.hypot(q[0] - a[0], q[1] - a[1]) > Math.hypot(far[0] - a[0], far[1] - a[1])) far = q;
        if (far !== a) pen.line(a, far, { passes: 2, w: WIDTH.line, over: 6 });
      };
      if (!without.has('back')) {
        pen.line(P(XL, 0, ZB), P(XR, 0, ZB), { passes: 3, w: WIDTH.line, over: 5 });
        if (!without.has('ceiling')) pen.line(P(XL, H, ZB), P(XR, H, ZB), { passes: 2, w: WIDTH.line, over: 5 });
        if (!without.has('left')) pen.line(P(XL, 0, ZB), P(XL, H, ZB), { passes: 3, w: WIDTH.line, over: 5 });
        if (!without.has('right')) pen.line(P(XR, 0, ZB), P(XR, H, ZB), { passes: 3, w: WIDTH.line, over: 5 });
      }
      if (!without.has('left')) {
        corner(XL, 0, zl * 0.2);
        if (!without.has('ceiling')) corner(XL, H, zl * 0.2);
      }
      if (!without.has('right')) {
        corner(XR, 0, zr * 0.2);
        if (!without.has('ceiling')) corner(XR, H, zr * 0.2);
      }
    }
  }

  // ------------------------------------------------------------ finishing

  /** Draws everything that has been noted, back to front, with the people in their places. */
  finish(plate: Plate, figures: readonly FigureOnStage[]): string {
    const pen = this.pen;
    pen.rule(40, 34, 0, PLATE_W, PLATE_H);
    figures.forEach((fig, i) => {
      const a = plate.anchors[fig.anchor];
      if (!a) return;
      const how = plate.stand?.[fig.anchor] ?? {};
      // Somebody standing level with a piece of furniture is in front of it.
      this.items.push({
        y: (how.order ?? a.y) + 0.5,
        n: 10000 + i,
        draw: () =>
          drawFigure(pen, {
            x: a.x,
            y: a.y,
            scale: a.scale,
            character: fig.character,
            look: fig.look,
            pose: how.pose,
            facing: how.facing ?? (a.x > PLATE_W / 2 ? -1 : 1),
            court: this.court,
          }),
      });
    });
    for (const draw of this.shell) draw();
    this.items.sort((a, b) => a.y - b.y || a.n - b.n);
    for (const item of this.items) item.draw();
    if (this.court) this.redAir();
    // The accidents of a page that is carried in a pocket.
    const acc = pen.rnd.fork('accidents');
    if (acc.chance(0.7)) pen.blot(acc.chance(0.5) ? acc.range(30, 110) : acc.range(890, 970), acc.range(60, 540), acc.range(7, 15));
    if (acc.chance(0.5)) pen.smudge(acc.range(200, 800), acc.range(80, 520), acc.range(30, 60));
    return pen.svg(PLATE_W, PLATE_H, this.extra);
  }

  /** Red in the air: long loose strokes of the red pencil across the top of a Court page, thicker as breath shortens. */
  private redAir(): void {
    const r = this.rnd.fork('air');
    const plumes = Math.round(lerp(4, 8, this.close));
    let d = '';
    let n = 0;
    for (let k = 0; k < plumes; k++) {
      // Each plume: a sheaf of strokes thrown the same way from about the same place.
      const x0 = r.range(0, PLATE_W);
      const y0 = r.range(20, lerp(110, 220, this.close));
      const a = (r.range(-66, -40) * Math.PI) / 180;
      const many = r.int(5, 10);
      for (let i = 0; i < many; i++) {
        const x = x0 + r.gauss() * 26 + i * 5;
        const y = y0 + r.gauss() * 14;
        const len = r.range(60, 170);
        const x1 = x + Math.cos(a + r.gauss() * 0.05) * len;
        const y1 = y + Math.sin(a + r.gauss() * 0.05) * len;
        const bow = r.gauss() * 5;
        d += `M${x.toFixed(0)} ${y.toFixed(0)}Q${((x + x1) / 2 + bow).toFixed(0)} ${((y + y1) / 2 + bow).toFixed(0)} ${x1.toFixed(0)} ${y1.toFixed(0)}`;
        n++;
      }
    }
    this.pen.raw(d, { ink: 'red', w: WIDTH.line, o: 0.85 }, n);
  }
}

/** Draws a plate. `court` is whether the plate is one of the Court's own places. */
export function renderPlate(plate: Plate, court: boolean, figures: readonly FigureOnStage[], mood: SceneMood): string {
  const dark = court || mood.inverted;
  const st = new Stage('plate/' + plate.id, dark, mood.closeness);
  plate.draw(st);
  return st.finish(plate, figures);
}

// ================================================================ the furniture
//
// Every piece is noted for drawing and returns the places an artist might
// want to add to. `at` is always a place on the FLOOR of the page: the middle
// of the thing's front edge.

export interface DoorSpec {
  wall: Wall;
  /** Where along the wall its middle is, 0 to 1. */
  at: number;
  /** Width and height in eye-heights. Default 0.58 by 1.28. */
  w?: number;
  h?: number;
  /** 0 shut, 1 wide open. The leaf swings into the room. */
  open?: number;
  /** A strip of light under a shut door, and its wedge on the floor. */
  lightUnder?: boolean;
  /** What is seen through an open door: 'dark' (default), 'light' (bare paper) or 'red'. */
  beyond?: 'dark' | 'light' | 'red';
  /** Along-the-wall width as a fraction instead of eye-heights, for side walls where `w` is hard to judge. */
  span?: number;
}

/** A door in a wall. Returns its opening on the page (top left, top right, bottom right, bottom left). */
export function door(st: Stage, room: Room, spec: DoorSpec): Pt[] {
  const w = spec.w ?? 0.58;
  const h = Math.min(spec.h ?? 1.28, room.H - 0.02);
  const length = spec.wall === 'back' ? room.XR - room.XL : room.ZB - room.ZN;
  const half = spec.span !== undefined ? spec.span / 2 : w / 2 / Math.max(length, 0.01);
  const a = spec.at - half;
  const b = spec.at + half;
  const q = room.quad(spec.wall, a, b, 0, h);
  const open = spec.open ?? 0;
  const beyond = spec.beyond ?? 'dark';
  if (open > 0 && beyond === 'light') st.light(q);
  if (spec.lightUnder && open === 0) {
    // The light under the door, and where it falls on the floor.
    const A = room.at(spec.wall, a, 0);
    const B = room.at(spec.wall, b, 0);
    const out = spec.wall === 'back' ? ([0, 0, -0.5] as const) : ([spec.wall === 'left' ? 0.5 : -0.5, 0, 0] as const);
    const spread = spec.wall === 'back' ? ([0.12, 0, 0] as const) : ([0, 0, -0.15] as const);
    st.light([
      st.p3(A),
      st.p3(B),
      st.P(B[0] + out[0] + spread[0], 0, B[2] + out[2] + (spec.wall === 'back' ? 0 : -spread[2])),
      st.P(A[0] + out[0] - spread[0], 0, A[2] + out[2] + spread[2]),
    ]);
    st.light(room.quad(spec.wall, a, b, 0, 0.035));
  }
  st.wall(() => {
    const pen = st.pen;
    const frame = room.quad(spec.wall, a - half * 0.14, b + half * 0.14, 0, h + 0.05);
    st.clear(frame);
    if (open > 0) {
      if (beyond === 'dark') pen.tone(q, 0.9, { angle: -80 });
      else if (beyond === 'red') {
        pen.hatch(q, { ink: 'red', gap: 3, angle: -70, w: WIDTH.line });
        pen.hatch(q, { ink: 'red', gap: 5, angle: 20, w: WIDTH.fine });
      }
      // The leaf, swung into the room on its far or left edge.
      const hingeAlong = spec.wall === 'right' ? b : a;
      const hinge = room.at(spec.wall, hingeAlong, 0);
      const swing = (open * Math.PI) / 2;
      const width = spec.wall === 'back' ? (b - a) * (room.XR - room.XL) : (b - a) * (room.ZB - room.ZN);
      let tip: P3;
      if (spec.wall === 'back') tip = [hinge[0] + Math.cos(swing) * width, 0, hinge[2] - Math.sin(swing) * width];
      else if (spec.wall === 'left') tip = [hinge[0] + Math.sin(swing) * width, 0, hinge[2] - Math.cos(swing) * width];
      else tip = [hinge[0] - Math.sin(swing) * width, 0, hinge[2] + Math.cos(swing) * width * (hingeAlong === b ? -1 : 1)];
      const leaf: Pt[] = [st.P(hinge[0], h, hinge[2]), st.P(tip[0], h, tip[2]), st.p3(tip), st.p3(hinge)];
      st.clear(leaf);
      st.face(leaf, 0.3, { angle: -80, passes: 3 });
      const k = mix(mix(leaf[0] as Pt, leaf[3] as Pt, 0.55), mix(leaf[1] as Pt, leaf[2] as Pt, 0.55), 0.85);
      pen.specks(k[0], k[1], 1.2, 3, { w: WIDTH.heavy });
    } else {
      st.face(q, 0.22, { angle: -82, passes: 0 });
      // Two panels and a handle.
      const inset = (u0: number, u1: number, v0: number, v1: number): Pt[] => {
        const top0 = mix(q[0] as Pt, q[1] as Pt, u0);
        const top1 = mix(q[0] as Pt, q[1] as Pt, u1);
        const bot0 = mix(q[3] as Pt, q[2] as Pt, u0);
        const bot1 = mix(q[3] as Pt, q[2] as Pt, u1);
        return [mix(bot0, top0, v1), mix(bot1, top1, v1), mix(bot1, top1, v0), mix(bot0, top0, v0)];
      };
      pen.poly(inset(0.16, 0.84, 0.52, 0.92), true, { passes: 1, w: WIDTH.fine });
      pen.poly(inset(0.16, 0.84, 0.08, 0.44), true, { passes: 1, w: WIDTH.fine });
      const k = inset(0.84, 0.9, 0.46, 0.5)[0] as Pt;
      pen.specks(k[0], k[1], 1.2, 4, { w: WIDTH.heavy });
    }
    pen.poly(q, true, { passes: 3, w: WIDTH.line });
    pen.poly([frame[3] as Pt, frame[0] as Pt, frame[1] as Pt, frame[2] as Pt], false, { passes: 2, w: WIDTH.line });
  });
  return q;
}

export interface WindowSpec {
  wall: Wall;
  at: number;
  /** Width in eye-heights (or `span`, a fraction of the wall), sill height and top height. Defaults 0.7, 0.55, 1.4. */
  w?: number;
  span?: number;
  sill?: number;
  top?: number;
  /** Panes across and up. Default 2 by 3. */
  panes?: readonly [number, number];
  /** The wedge of light the window throws on the floor; a number is how far it reaches (default 1). */
  wedge?: boolean | number;
  /** Night: the panes are dark and throw no light. */
  night?: boolean;
  /** Curtains at the sides. */
  curtains?: boolean;
  /** Draws what is seen through the window (the house opposite): called with the opening and drawn before the bars. */
  view?: (opening: Pt[]) => void;
}

/** A window in a wall. Its panes are light: bare paper in either manner. Returns the opening. */
export function windowOn(st: Stage, room: Room, spec: WindowSpec): Pt[] {
  const sill = spec.sill ?? 0.55;
  const top = Math.min(spec.top ?? 1.4, room.H - 0.04);
  const length = spec.wall === 'back' ? room.XR - room.XL : room.ZB - room.ZN;
  const half = spec.span !== undefined ? spec.span / 2 : (spec.w ?? 0.7) / 2 / Math.max(length, 0.01);
  const a = spec.at - half;
  const b = spec.at + half;
  const q = room.quad(spec.wall, a, b, sill, top);
  if (!spec.night) st.light(q);
  const A = room.at(spec.wall, a, 0);
  const B = room.at(spec.wall, b, 0);
  // Where the light lands: straight out from the wall and a little along it, further for the top of the window than the sill.
  const reach = spec.wedge === true ? 1 : typeof spec.wedge === 'number' ? spec.wedge : 0;
  const land = (p: P3, hgt: number): Pt => {
    const out = hgt * 0.62 * reach;
    const along = hgt * 0.3 * reach * -st.lightSide;
    if (spec.wall === 'back') return st.P(p[0] + along, 0, p[2] - out);
    return st.P(p[0] + (spec.wall === 'left' ? out : -out), 0, p[2] - Math.abs(along));
  };
  const wedge: Pt[] = reach > 0 && !spec.night ? [land(A, sill), land(B, sill), land(B, top), land(A, top)] : [];
  if (wedge.length > 0) st.light(wedge);
  st.wall(() => {
    const pen = st.pen;
    const [cols, rows] = spec.panes ?? [2, 3];
    if (spec.night) pen.tone(q, 0.8, { angle: -40 });
    if (spec.view) spec.view(q);
    for (let i = 1; i < cols; i++) pen.line(mix(q[0] as Pt, q[1] as Pt, i / cols), mix(q[3] as Pt, q[2] as Pt, i / cols), { passes: 2, w: WIDTH.line, over: 0 });
    for (let j = 1; j < rows; j++) pen.line(mix(q[0] as Pt, q[3] as Pt, j / rows), mix(q[1] as Pt, q[2] as Pt, j / rows), { passes: 1, w: WIDTH.fine, over: 0 });
    pen.poly(q, true, { passes: 3, w: WIDTH.line });
    // The sill, and the frame's shadow side.
    const s0 = mix(q[3] as Pt, q[0] as Pt, -0.04);
    const s1 = mix(q[2] as Pt, q[1] as Pt, -0.04);
    pen.line(mix(s0, s1, -0.08), mix(s0, s1, 1.08), { passes: 3, w: WIDTH.bold });
    if (!st.court) {
      const side = st.lightSide < 0 ? [q[1] as Pt, q[2] as Pt] : [q[0] as Pt, q[3] as Pt];
      const off = st.lightSide < 0 ? 7 : -7;
      pen.hatch([side[0] as Pt, [(side[0] as Pt)[0] + off, (side[0] as Pt)[1]], [(side[1] as Pt)[0] + off, (side[1] as Pt)[1]], side[1] as Pt], { gap: 3, angle: -30 });
    }
    if (spec.curtains) {
      for (const sideIx of [0, 1]) {
        const t0 = sideIx === 0 ? -0.1 : 0.82;
        const t1 = sideIx === 0 ? 0.18 : 1.1;
        const c: Pt[] = [mix(q[0] as Pt, q[1] as Pt, t0), mix(q[0] as Pt, q[1] as Pt, t1), mix(q[3] as Pt, q[2] as Pt, sideIx === 0 ? t1 - 0.08 : t1), mix(q[3] as Pt, q[2] as Pt, sideIx === 0 ? t0 : t0 + 0.08)];
        const hang = c.map((p, i) => (i >= 2 ? ([p[0], p[1] + (((q[3] as Pt)[1] - (q[0] as Pt)[1]) * 0.12)] as Pt) : ([p[0], p[1] - 4] as Pt)));
        st.clear(hang);
        st.face(hang, 0.25, { angle: -86, gap: 1.2, passes: 2 });
      }
    }
    if (wedge.length > 0) {
      // The light on the floor: its edge, and the shadows of the bars across it.
      pen.poly(wedge, true, { passes: 2, w: WIDTH.fine });
      if (!st.court) pen.tone(grow(wedge, 30), 0.34, { angle: 3, holes: [wedge], over: 8, w: WIDTH.hair });
      for (let i = 1; i < cols; i++) pen.line(mix(wedge[0] as Pt, wedge[1] as Pt, i / cols), mix(wedge[3] as Pt, wedge[2] as Pt, i / cols), { passes: 2, w: WIDTH.fine, over: 0 });
    }
  });
  return q;
}

/** A plain rectangle on a wall with something in it: a photograph, a painting, a mirror, a notice. Returns its quad. */
export function frameOn(st: Stage, room: Room, wall: Wall, a: number, b: number, h0: number, h1: number, tone = 0.4, inside?: (q: Pt[]) => void): Pt[] {
  const q = room.quad(wall, a, b, h0, h1);
  st.wall(() => {
    st.clear(q);
    st.face(grow(q, -Math.min(6, Math.abs((q[1] as Pt)[0] - (q[0] as Pt)[0]) * 0.12)), tone, { passes: 1, lw: WIDTH.fine });
    if (inside) inside(q);
    st.pen.poly(q, true, { passes: 3, w: WIDTH.line });
  });
  return q;
}

export interface TableSpec {
  /** Width, depth and height in eye-heights. Defaults 0.7, 0.5, 0.47. */
  w?: number;
  d?: number;
  h?: number;
  tone?: number;
  /** A cloth hanging over the edge. */
  cloth?: boolean;
  /** Called after the table is drawn, with the box of its top, to put things on it. */
  on?: (top: Box) => void;
}

/** A table on four legs. */
export function table(st: Stage, at: Pt, spec: TableSpec = {}): Box {
  const w = spec.w ?? 0.7;
  const d = spec.d ?? 0.5;
  const h = spec.h ?? 0.47;
  const tone = spec.tone ?? 0.35;
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const top = st.boxAt(x0, h - 0.035, Z, w, 0.035, d);
  const whole = st.boxAt(x0, 0, Z, w, h, d);
  st.item(at[1], () => {
    st.shadow(whole, 0.5);
    st.clear(top.hull);
    const leg = 0.035;
    const legs: [number, number][] = [[x0 + leg, Z + d - leg], [x0 + w - leg, Z + d - leg], [x0 + leg, Z + leg], [x0 + w - leg, Z + leg]];
    for (const [lx, lz] of legs) st.post([lx, 0, lz], [lx, h - 0.035, lz], leg, tone * 1.3, { passes: 2 });
    if (spec.cloth) {
      const drop = st.boxAt(x0 - 0.01, h - 0.2, Z - 0.01, w + 0.02, 0.2, d + 0.02);
      st.clear(drop.hull);
      st.solid(drop, 0.12, { keep: true });
    } else {
      // The apron under the top.
      const apron = st.boxAt(x0 + 0.02, h - 0.1, Z + 0.02, w - 0.04, 0.065, d - 0.04);
      if (apron.faces.front) st.face(apron.faces.front, tone, { passes: 1 });
    }
    st.solid(top, tone, { keep: true, lw: WIDTH.bold, passes: 2 });
    if (spec.on) spec.on(top);
  });
  return top;
}

export interface ChairSpec {
  /** Which way the sitter would face: 'left', 'right', 'front' (toward us) or 'back'. Default 'front'. */
  facing?: 'left' | 'right' | 'front' | 'back';
  tone?: number;
  /** An armchair: wider, upholstered, with arms. */
  arms?: boolean;
}

/** A chair. */
export function chair(st: Stage, at: Pt, spec: ChairSpec = {}): void {
  const facing = spec.facing ?? 'front';
  const tone = spec.tone ?? 0.4;
  const s = spec.arms ? 0.42 : 0.28;
  const seatH = 0.29;
  const backH = spec.arms ? 0.66 : 0.62;
  const [X, Z] = st.ground(at);
  const x0 = X - s / 2;
  const seat = st.boxAt(x0, seatH - (spec.arms ? 0.12 : 0.03), Z, s, spec.arms ? 0.12 : 0.03, s);
  st.item(at[1], () => {
    const whole = st.boxAt(x0, 0, Z, s, seatH, s);
    st.shadow(whole, 0.4, 0.35);
    const l = 0.022;
    // The back is on the side away from where the sitter faces.
    const backAt: [P3, P3] =
      facing === 'front' ? [[x0, 0, Z + s], [x0 + s, 0, Z + s]] : facing === 'back' ? [[x0, 0, Z], [x0 + s, 0, Z]] : facing === 'left' ? [[x0 + s, 0, Z], [x0 + s, 0, Z + s]] : [[x0, 0, Z], [x0, 0, Z + s]];
    const drawBack = (): void => {
      const [a, b] = backAt;
      const q: Pt[] = [st.P(a[0], backH, a[2]), st.P(b[0], backH, b[2]), st.P(b[0], seatH, b[2]), st.P(a[0], seatH, a[2])];
      st.clear(q);
      st.post([a[0], 0, a[2]], [a[0], backH, a[2]], l, tone * 1.2);
      st.post([b[0], 0, b[2]], [b[0], backH, b[2]], l, tone * 1.2);
      if (spec.arms) st.face(q, tone, { passes: 2 });
      else {
        st.pen.line(q[0] as Pt, q[1] as Pt, { passes: 3, w: WIDTH.bold });
        st.pen.line(mix(q[0] as Pt, q[3] as Pt, 0.4), mix(q[1] as Pt, q[2] as Pt, 0.4), { passes: 2 });
        st.pen.line(mix(q[0] as Pt, q[1] as Pt, 0.5), mix(q[3] as Pt, q[2] as Pt, 0.5), { passes: 1, w: WIDTH.fine });
      }
    };
    const backFirst = facing !== 'back';
    if (backFirst) drawBack();
    for (const [lx, lz] of [[x0 + l, Z + s - l], [x0 + s - l, Z + s - l], [x0 + l, Z + l], [x0 + s - l, Z + l]] as [number, number][]) {
      st.post([lx, 0, lz], [lx, seatH, lz], l, tone * 1.3, { passes: 2 });
    }
    st.solid(seat, tone, { lw: WIDTH.line });
    if (spec.arms) {
      for (const ax of [x0 - 0.03, x0 + s - 0.03]) st.solid(st.boxAt(ax, seatH - 0.12, Z, 0.06, 0.26, s), tone);
    }
    if (!backFirst) drawBack();
  });
}

export interface BenchSpec {
  /** Length in eye-heights and which way it runs: 'x' across the page, 'z' away from us. */
  len?: number;
  along?: 'x' | 'z';
  tone?: number;
  /** A back rail. */
  back?: boolean;
}

/** A plain wooden bench. `at` is the middle of its near edge (along 'x') or its near end (along 'z'). */
export function bench(st: Stage, at: Pt, spec: BenchSpec = {}): Box {
  const len = spec.len ?? 1.4;
  const along = spec.along ?? 'x';
  const tone = spec.tone ?? 0.4;
  const w = along === 'x' ? len : 0.24;
  const d = along === 'x' ? 0.24 : len;
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const seat = st.boxAt(x0, 0.27, Z, w, 0.03, d);
  st.item(at[1], () => {
    st.shadow(st.boxAt(x0, 0, Z, w, 0.27, d), 0.3, 0.4);
    const n = Math.max(2, Math.round(len / 0.9) + 1);
    for (let i = n - 1; i >= 0; i--) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      // Each support is a board across the bench.
      const b = along === 'x' ? st.boxAt(x0 + 0.04 + t * (w - 0.11), 0, Z + 0.02, 0.03, 0.27, d - 0.04) : st.boxAt(x0 + 0.02, 0, Z + 0.04 + t * (d - 0.11), w - 0.04, 0.27, 0.03);
      st.solid(b, tone * 1.2, { passes: 2 });
    }
    st.solid(seat, tone, { lw: WIDTH.bold });
    if (spec.back) {
      const rail = along === 'x' ? st.boxAt(x0, 0.5, Z + d - 0.02, w, 0.07, 0.02) : st.boxAt(X < 0 ? x0 : x0 + w - 0.02, 0.5, Z, 0.02, 0.07, d);
      st.solid(rail, tone);
    }
  });
  return seat;
}

export interface BedSpec {
  /** Length and width in eye-heights. Defaults 1.25 and 0.6. */
  len?: number;
  w?: number;
  /** Which way it lies: 'x' across the page or 'z' away from us; and where the pillow is. */
  along?: 'x' | 'z';
  head?: 'left' | 'right' | 'far' | 'near';
  /** The covers thrown back. */
  unmade?: boolean;
  tone?: number;
}

/** A bed with head and foot boards. `at` is the middle of its near edge. Returns the box of the mattress (lay somebody on its top). */
export function bed(st: Stage, at: Pt, spec: BedSpec = {}): Box {
  const along = spec.along ?? 'x';
  const len = spec.len ?? 1.25;
  const wide = spec.w ?? 0.6;
  const tone = spec.tone ?? 0.35;
  const w = along === 'x' ? len : wide;
  const d = along === 'x' ? wide : len;
  const head = spec.head ?? (along === 'x' ? 'left' : 'far');
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const mattress = st.boxAt(x0, 0.2, Z, w, 0.16, d);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(st.boxAt(x0, 0, Z, w, 0.3, d), 0.4, 0.45);
    type End = 'left' | 'right' | 'far' | 'near';
    // A bedstead end: two posts, two rails and a few bars, so that the room shows through it.
    const board = (which: End, h: number): void => {
      const a: P3 = which === 'left' ? [x0, 0, Z] : which === 'right' ? [x0 + w, 0, Z] : which === 'far' ? [x0, 0, Z + d] : [x0, 0, Z];
      const b: P3 = which === 'left' ? [x0, 0, Z + d] : which === 'right' ? [x0 + w, 0, Z + d] : which === 'far' ? [x0 + w, 0, Z + d] : [x0 + w, 0, Z];
      const up = (p: P3, y: number): P3 => [p[0], y, p[2]];
      const between = (t: number, y: number): P3 => [lerp(a[0], b[0], t), y, lerp(a[2], b[2], t)];
      for (let i = 1; i < 6; i++) st.line3(between(i / 6, 0.34), between(i / 6, h - 0.03), { passes: 1, w: WIDTH.line, over: 1 });
      for (const y of [h - 0.02, 0.34]) st.line3(up(a, y), up(b, y), { passes: 3, w: WIDTH.bold, over: 2 });
      for (const p of [a, b]) {
        const s = strip(st.p3(p), st.p3(up(p, h + 0.03)), (0.035 * st.depth_) / p[2], (0.035 * st.depth_) / p[2]);
        st.clear(s);
        st.face(s, tone * 1.6, { angle: -80, passes: 2 });
        const knob = st.p3(up(p, h + 0.05));
        pen.specks(knob[0], knob[1], 0.8, 3, { w: WIDTH.heavy });
      }
    };
    const foot: End = head === 'left' ? 'right' : head === 'right' ? 'left' : head === 'far' ? 'near' : 'far';
    const ends: [End, number][] = [[head, 0.7], [foot, 0.52]];
    const isFar = (e: End): boolean => e === 'far' || (e === 'left' && X + w / 2 < 0) || (e === 'right' && X - w / 2 > 0);
    for (const [e, h] of ends) if (isFar(e)) board(e, h);
    // The dark under the bed.
    const under = st.boxAt(x0, 0, Z, w, 0.2, d);
    st.clear(under.hull);
    for (const f of [under.faces.front, under.faces.left, under.faces.right]) if (f) pen.tone(f, 0.82, { angle: -86 });
    st.clear(mattress.hull);
    st.solid(mattress, 0.1, { passes: 3, keep: true });
    // A place on the bed: s along it from the pillow (0) to the foot (1), a across it, j up the mattress (1 = its top).
    const L = (s: number, a: number, j: number): Pt => (along === 'x' ? mattress.c(head === 'left' ? s : 1 - s, j, 1 - a) : mattress.c(a, j, head === 'far' ? 1 - s : s));
    const t0 = spec.unmade ? 0.46 : 0.3;
    const top: Pt[] = [L(t0, 0, 1), L(1, 0, 1), L(1, 1, 1), L(t0, 1, 1)];
    // The blanket hangs over whichever sides we can see.
    const seen = (q: Pt[]): boolean => {
      let area = 0;
      for (let i = 0; i < q.length; i++) area += (q[i] as Pt)[0] * (q[(i + 1) % q.length] as Pt)[1] - (q[(i + 1) % q.length] as Pt)[0] * (q[i] as Pt)[1];
      return Math.abs(area) > 40;
    };
    const drops: Pt[][] = [];
    const f = mattress.faces;
    const sideSeen = (a: number): boolean => (along === 'x' ? a === 1 : a === 0 ? !!f.left : !!f.right);
    for (const a of [0, 1]) if (sideSeen(a)) drops.push([L(t0, a, 1), L(1, a, 1), L(1, a, -0.5), L(t0 + 0.04, a, -0.5)]);
    const footSeen = along === 'x' ? (head === 'left' ? !!f.right : !!f.left) : head === 'far';
    if (footSeen) drops.push([L(1, 0, 1), L(1, 1, 1), L(1, 1, -0.5), L(1, 0, -0.5)]);
    for (const q of [top, ...drops.filter(seen)]) {
      st.clear(q);
      st.shade(q, q === top ? 0.34 : 0.5, { angle: q === top ? -24 : -78 });
      pen.poly(q, true, { passes: 2 });
    }
    // The fold where the covers were thrown back, or turned down.
    const fold: Pt[] = [L(t0 - 0.02, -0.02, 1.1), L(t0 + 0.1, 0.3, 1.5), L(t0 - 0.04, 0.7, 1.3), L(t0 + 0.07, 1.02, 1.1)];
    pen.curve(fold, false, { passes: 3 });
    if (spec.unmade) {
      const heap: Pt[] = [L(t0, 0, 1), L(t0 + 0.08, 0.2, 1.9), L(t0 + 0.2, 0.5, 2.1), L(t0 + 0.12, 0.85, 1.7), L(t0 + 0.02, 1, 1), L(t0 + 0.18, 0.5, 1)];
      st.clear(heap);
      pen.curve([...heap, heap[0] as Pt], false, { passes: 3 });
      st.shade(heap, 0.3, { angle: -40 });
      pen.curve([L(t0 + 0.06, 0.25, 1.5), L(t0 + 0.16, 0.5, 1.6), L(t0 + 0.08, 0.75, 1.4)], false, { passes: 2, w: WIDTH.fine });
    }
    // The pillow: bare, a little puffed.
    const pillow: Pt[] = [L(0.03, 0.1, 1.05), L(0.03, 0.9, 1.05), L(0.25, 0.92, 1.2), L(0.26, 0.08, 1.2)];
    st.clear(pillow);
    pen.curve([...pillow, pillow[0] as Pt, pillow[1] as Pt], false, { passes: 3, wob: 2.2 });
    st.shade(pillow, 0.14, { angle: -30 });
    for (const [e, h] of ends) if (!isFar(e)) board(e, h);
  });
  return mattress;
}

export interface CupboardSpec {
  w?: number;
  d?: number;
  h?: number;
  tone?: number;
  /** How many doors across the front. Default 2. */
  doors?: number;
  /** Drawers instead of doors: how many, one above another. */
  drawers?: number;
}

/** A wardrobe, cupboard, chest of drawers or cabinet: an upright box with doors or drawers on its front. */
export function wardrobe(st: Stage, at: Pt, spec: CupboardSpec = {}): Box {
  const w = spec.w ?? 0.72;
  const d = spec.d ?? 0.34;
  const h = spec.h ?? 1.3;
  const tone = spec.tone ?? 0.55;
  const b = st.box(at, w, d, h);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(b, 0.5, 0.5);
    st.solid(b, tone, { passes: 3 });
    const f = (u: number, v: number): Pt => b.c(u, v, 0);
    const n = spec.drawers ?? spec.doors ?? 2;
    for (let i = 0; i < n; i++) {
      const panel: Pt[] = spec.drawers
        ? [f(0.06, (i + 0.9) / n), f(0.94, (i + 0.9) / n), f(0.94, (i + 0.12) / n), f(0.06, (i + 0.12) / n)]
        : [f((i + 0.1) / n, 0.93), f((i + 0.9) / n, 0.93), f((i + 0.9) / n, 0.08), f((i + 0.1) / n, 0.08)];
      pen.poly(panel, true, { passes: 2, w: WIDTH.fine });
      const knob = spec.drawers ? f(0.5, (i + 0.5) / n) : f(i < n / 2 ? (i + 0.82) / n : (i + 0.18) / n, 0.5);
      pen.specks(knob[0], knob[1], 1, 4, { w: WIDTH.heavy });
    }
    // The cornice, and the feet.
    pen.line(mix(f(0, 1), f(1, 1), -0.04), mix(f(0, 1), f(1, 1), 1.04), { passes: 3, w: WIDTH.bold });
    pen.line(f(0, 0.03), f(1, 0.03), { passes: 2, w: WIDTH.bold });
  });
  return b;
}

export interface DeskSpec {
  w?: number;
  d?: number;
  h?: number;
  tone?: number;
  /** Called with the box of the desk top, to put things on it. */
  on?: (top: Box) => void;
}

/** A writing desk: two pedestals of drawers and a top, seen from the front. */
export function desk(st: Stage, at: Pt, spec: DeskSpec = {}): Box {
  const w = spec.w ?? 0.95;
  const d = spec.d ?? 0.5;
  const h = spec.h ?? 0.49;
  const tone = spec.tone ?? 0.5;
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const top = st.boxAt(x0 - 0.02, h - 0.04, Z - 0.02, w + 0.04, 0.04, d + 0.04);
  st.item(at[1], () => {
    const pen = st.pen;
    const whole = st.boxAt(x0, 0, Z, w, h, d);
    st.shadow(whole, 0.4, 0.5);
    st.clear(whole.hull);
    // The dark of the kneehole.
    const hole = st.boxAt(x0 + w * 0.3, 0, Z, w * 0.4, h - 0.04, d);
    if (hole.faces.front) pen.tone(hole.faces.front, 0.85, { angle: -84 });
    for (const px of [x0, x0 + w * 0.7]) {
      const ped = st.boxAt(px, 0, Z, w * 0.3, h - 0.04, d);
      st.solid(ped, tone, { keep: true, passes: 2 });
      for (let i = 0; i < 3; i++) {
        const dr: Pt[] = [ped.c(0.1, (i + 0.88) / 3, 0), ped.c(0.9, (i + 0.88) / 3, 0), ped.c(0.9, (i + 0.14) / 3, 0), ped.c(0.1, (i + 0.14) / 3, 0)];
        pen.poly(dr, true, { passes: 1, w: WIDTH.fine });
        const k = ped.c(0.5, (i + 0.5) / 3, 0);
        pen.specks(k[0], k[1], 0.8, 3, { w: WIDTH.bold });
      }
    }
    st.solid(top, tone * 0.8, { lw: WIDTH.bold, passes: 3 });
    if (spec.on) spec.on(top);
  });
  return top;
}

export interface StoveSpec {
  /** 'tile' a tall tiled stove, 'iron' a small iron one on legs, 'range' a wide kitchen range. */
  kind?: 'tile' | 'iron' | 'range';
  w?: number;
  h?: number;
  /** The stovepipe: how high it goes before it turns to the wall. 0 for none. */
  pipe?: number;
  /** A fire showing in its door. */
  lit?: boolean;
}

/** A stove. */
export function stove(st: Stage, at: Pt, spec: StoveSpec = {}): Box {
  const kind = spec.kind ?? 'tile';
  const w = spec.w ?? (kind === 'range' ? 1.1 : kind === 'tile' ? 0.5 : 0.36);
  const h = spec.h ?? (kind === 'range' ? 0.55 : kind === 'tile' ? 1.15 : 0.6);
  const d = kind === 'range' ? 0.5 : w * 0.8;
  const lift = kind === 'iron' ? 0.1 : 0;
  const b = st.box(at, w, d, h, lift);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(st.box(at, w, d, h), 0.5, 0.5);
    const [X, Z] = st.ground(at);
    if ((spec.pipe ?? 1.6) > 0) {
      const top = spec.pipe ?? 1.6;
      st.post([X, lift + h, Z + d / 2], [X, top, Z + d / 2], 0.07, 0.75, { passes: 2 });
      st.post([X, top, Z + d / 2], [X, top + 0.02, Z + d / 2 + 0.6], 0.07, 0.75, { passes: 2 });
    }
    if (kind === 'iron') for (const lx of [-w / 2 + 0.03, w / 2 - 0.03]) st.post([X + lx, 0, Z + 0.03], [X + lx, lift, Z + 0.03], 0.03, 0.8);
    st.solid(b, kind === 'tile' ? 0.3 : 0.8, { passes: 3 });
    const f = (u: number, v: number): Pt => b.c(u, v, 0);
    if (kind === 'tile') {
      for (let i = 1; i < 3; i++) pen.line(f(i / 3, 0.02), f(i / 3, 0.98), { passes: 1, w: WIDTH.fine, over: 0 });
      for (let j = 1; j < 7; j++) pen.line(f(0.02, j / 7), f(0.98, j / 7), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line(mix(f(0, 1), f(1, 1), -0.05), mix(f(0, 1), f(1, 1), 1.05), { passes: 3, w: WIDTH.bold });
    }
    // The fire door.
    const fd: Pt[] = kind === 'range' ? [f(0.1, 0.7), f(0.38, 0.7), f(0.38, 0.25), f(0.1, 0.25)] : [f(0.28, 0.3), f(0.72, 0.3), f(0.72, 0.1), f(0.28, 0.1)];
    st.clear(fd);
    if (spec.lit) {
      pen.hatch(fd, { ink: 'gaslight', gap: 2.4, angle: -80, w: WIDTH.line });
      pen.hatch(fd, { ink: 'red', gap: 5, angle: 10, w: WIDTH.fine });
    } else pen.tone(fd, 0.9, { angle: -20 });
    pen.poly(fd, true, { passes: 3 });
    if (kind === 'range') {
      // Rings on the top, and a rail.
      if (b.faces.top) for (const u of [0.25, 0.7]) pen.curve(oval(b.c(u, 1, 0.5)[0], b.c(u, 1, 0.5)[1], st.eh(at[1]) * 0.1, st.eh(at[1]) * 0.03, 8), true, { passes: 2, w: WIDTH.fine });
      pen.line(f(0.02, 0.9), f(0.98, 0.9), { passes: 2, w: WIDTH.bold });
    }
  });
  return b;
}

/** A washstand: a small table with a basin and a jug on it. Returns the box of its top. */
export function washstand(st: Stage, at: Pt, spec: { w?: number; on?: (top: Box) => void } = {}): Box {
  return table(st, at, {
    w: spec.w ?? 0.45,
    d: 0.34,
    h: 0.5,
    tone: 0.3,
    on: (top) => {
      const pen = st.pen;
      const e = st.eh(at[1]);
      // The basin: two ovals; the jug: a pear with a lip and a handle.
      const c = top.c(0.36, 1, 0.5);
      const rim = oval(c[0], c[1] - e * 0.045, e * 0.12, e * 0.03, 10);
      const bowl: Pt[] = [[c[0] - e * 0.12, c[1] - e * 0.045], [c[0] - e * 0.07, c[1]], [c[0] + e * 0.07, c[1]], [c[0] + e * 0.12, c[1] - e * 0.045]];
      st.clear(hull([...rim, ...bowl]));
      pen.curve(rim, true, { passes: 2 });
      pen.curve(bowl, false, { passes: 2 });
      st.shade(hull(bowl), 0.25, { angle: -30 });
      const j = top.c(0.8, 1, 0.45);
      const jug: Pt[] = [[j[0] - e * 0.03, j[1] - e * 0.2], [j[0] - e * 0.055, j[1] - e * 0.1], [j[0] - e * 0.05, j[1]], [j[0] + e * 0.05, j[1]], [j[0] + e * 0.055, j[1] - e * 0.1], [j[0] + e * 0.03, j[1] - e * 0.2]];
      st.clear(jug);
      pen.curve([...jug, jug[0] as Pt], false, { passes: 3 });
      pen.curve([[j[0] + e * 0.04, j[1] - e * 0.17], [j[0] + e * 0.1, j[1] - e * 0.12], [j[0] + e * 0.05, j[1] - e * 0.05]], false, { passes: 2 });
      st.shade(jug, 0.3, { angle: -70 });
      if (spec.on) spec.on(top);
    },
  });
}

export interface StairSpec {
  /** How many steps, and each one's rise and tread in eye-heights. Defaults 8, 0.11, 0.17. */
  steps?: number;
  rise?: number;
  tread?: number;
  /** Width in eye-heights. Default 0.7. */
  w?: number;
  /** Which way it climbs: 'away' from us, 'left' or 'right' across the page, or 'toward' us (seen from below and behind). */
  climb?: 'away' | 'left' | 'right';
  /** Steps going down into the floor instead of up from it. */
  down?: boolean;
  tone?: number;
}

/** A flight of stairs. `at` is the middle of the front edge of the bottom step (the top step when it goes down). */
export function stairs(st: Stage, at: Pt, spec: StairSpec = {}): void {
  const n = spec.steps ?? 8;
  const rise = spec.rise ?? 0.11;
  const tread = spec.tread ?? 0.17;
  const w = spec.w ?? 0.7;
  const climb = spec.climb ?? 'away';
  const tone = spec.tone ?? 0.3;
  const [X, Z] = st.ground(at);
  st.item(at[1], () => {
    const pen = st.pen;
    if (spec.down) {
      // A well in the floor: its far wall, and the steps sinking away.
      const mouth: Pt[] = [st.P(X - w / 2, 0, Z + n * tread), st.P(X + w / 2, 0, Z + n * tread), st.P(X + w / 2, 0, Z), st.P(X - w / 2, 0, Z)];
      st.clear(mouth);
      pen.tone(mouth, 0.85, { angle: -75 });
      for (let i = 0; i < Math.min(n, 5); i++) {
        const s = st.boxAt(X - w / 2, -(i + 1) * rise, Z + (n - i - 1) * tread * 0.6, w, rise, tread * 0.6);
        if (s.faces.top) {
          st.pen.erase(s.faces.top);
          st.face(s.faces.top, 0.15 + i * 0.12, { angle: -10, passes: 2 });
        }
      }
      pen.poly(mouth, true, { passes: 3, w: WIDTH.bold });
      return;
    }
    // Furthest step first.
    const order = climb === 'away' ? [...Array(n).keys()].reverse() : [...Array(n).keys()].reverse();
    for (const i of order) {
      const b =
        climb === 'away'
          ? st.boxAt(X - w / 2, 0, Z + i * tread, w, (i + 1) * rise, tread)
          : climb === 'right'
            ? st.boxAt(X + i * tread, 0, Z, tread, (i + 1) * rise, w)
            : st.boxAt(X - (i + 1) * tread, 0, Z, tread, (i + 1) * rise, w);
      st.clear(b.hull);
      if (b.faces.top) st.face(b.faces.top, tone * 0.25, { angle: -12, passes: 2 });
      if (b.faces.left) st.face(b.faces.left, tone * (st.lightSide < 0 ? 0.6 : 1.3), { angle: -75, passes: 2 });
      if (b.faces.right) st.face(b.faces.right, tone * (st.lightSide > 0 ? 0.6 : 1.3), { angle: -75, passes: 2 });
      if (b.faces.front) st.face(b.faces.front, tone * (climb === 'away' ? 1.1 : 0.9), { angle: climb === 'away' ? -3 : -80, passes: 2 });
    }
  });
}

export interface RafterSpec {
  /** How many beams cross the ceiling between the back wall and us. Default 5. */
  n?: number;
  /** How far each hangs below the ceiling, in eye-heights. Default 0.09. */
  drop?: number;
  /** Uprights from floor to beam at both walls. */
  posts?: boolean;
  tone?: number;
}

/** Beams across the ceiling, coming down with it. Returns the Z of each beam, nearest first, to hang things from. */
export function rafters(st: Stage, room: Room, spec: RafterSpec = {}): number[] {
  const n = spec.n ?? 5;
  const drop = spec.drop ?? 0.09;
  const tone = spec.tone ?? 0.5;
  const zs: number[] = [];
  // Evenly spaced in the room, which crowds them toward the back on the page.
  const zNear = room.ZN * 0.8;
  for (let i = 0; i < n; i++) zs.push(lerp(zNear, room.ZB, (i + 0.5) / n));
  st.wall(() => {
    for (let i = n - 1; i >= 0; i--) {
      const z = zs[i] as number;
      const b = st.boxAt(room.XL, room.H - drop, z, room.XR - room.XL, drop, 0.07);
      const shape = clipToRect(b.hull, 6, 6, PLATE_W - 6, PLATE_H - 6);
      if (shape.length < 3) continue;
      st.clear(shape);
      if (b.faces.bottom) st.pen.tone(clipToRect(b.faces.bottom, 6, 6, PLATE_W - 6, PLATE_H - 6), tone * 1.3, { angle: -10 });
      if (b.faces.front) st.pen.tone(clipToRect(b.faces.front, 6, 6, PLATE_W - 6, PLATE_H - 6), tone * 0.75, { angle: 4, len: 90 });
      st.pen.poly(shape, true, { passes: 2 });
      if (spec.posts) {
        for (const X of [room.XL + 0.04, room.XR - 0.04]) st.post([X, 0, z], [X, room.H - drop, z], 0.05, tone);
      }
    }
  });
  return zs;
}

export interface WashingSpec {
  /** What hangs on it, left to right: 's' a shirt, 'c' a cloth or sheet, 't' a stocking, ' ' a gap. Default 'sc t s'. */
  things?: string;
  /** How far the line sags, in plate units. Default a tenth of its length. */
  sag?: number;
  /** How long the washing hangs, in plate units. Default 60. */
  drop?: number;
  /** Draw order: the floor y it hangs above. Default: on the wall (behind everything). */
  y?: number;
}

/** A washing line between two points of the page, with washing on it: bare paper in either manner. */
export function washingLine(st: Stage, a: Pt, b: Pt, spec: WashingSpec = {}): void {
  const things = spec.things ?? 'sc t s';
  const sag = spec.sag ?? Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.1;
  const drop = spec.drop ?? 60;
  const draw = (): void => {
    const pen = st.pen;
    const r = st.rnd.fork('washing' + a[0] + a[1]);
    const on = (t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + Math.sin(t * Math.PI) * sag];
    const n = things.length;
    for (let i = 0; i < n; i++) {
      const kind = things[i];
      if (kind === ' ') continue;
      const p0 = on((i + 0.12) / n);
      const p1 = on((i + 0.88) / n);
      const h = drop * (kind === 'c' ? r.range(0.9, 1.3) : kind === 't' ? r.range(0.7, 0.9) : r.range(0.8, 1));
      const wide = p1[0] - p0[0];
      let shape: Pt[];
      if (kind === 't') {
        const m = mix(p0, p1, 0.5);
        shape = [[m[0] - wide * 0.1, m[1]], [m[0] + wide * 0.1, m[1]], [m[0] + wide * 0.08, m[1] + h * 0.8], [m[0] + wide * 0.26, m[1] + h], [m[0] - wide * 0.06, m[1] + h], [m[0] - wide * 0.1, m[1] + h * 0.7]];
      } else if (kind === 's') {
        // A shirt pegged by its shoulders, the sleeves hanging.
        shape = [p0, [p0[0] + wide * 0.36, p0[1] + h * 0.07], [p1[0] - wide * 0.36, p1[1] + h * 0.07], p1, [p1[0] + wide * 0.1, p1[1] + h * 0.55], [p1[0] - wide * 0.08, p1[1] + h * 0.5], [p1[0] - wide * 0.14, p1[1] + h], [p0[0] + wide * 0.14, p0[1] + h], [p0[0] + wide * 0.08, p0[1] + h * 0.5], [p0[0] - wide * 0.1, p0[1] + h * 0.55]];
      } else {
        shape = [p0, p1, [p1[0] + r.range(-4, 4), p1[1] + h], [mix(p0, p1, 0.5)[0], p1[1] + h * r.range(0.9, 1.1)], [p0[0] + r.range(-4, 4), p0[1] + h * r.range(0.85, 1)]];
      }
      st.clear(shape, 1);
      pen.poly(shape, true, { passes: 2, w: WIDTH.line });
      // Folds, hanging straight down.
      const folds = kind === 't' ? 1 : 3;
      for (let k = 0; k < folds; k++) {
        const t = (k + r.range(0.6, 1.4)) / (folds + 1);
        const top = mix(shape[0] as Pt, kind === 't' ? (shape[1] as Pt) : p1, t);
        pen.line([top[0], top[1] + h * 0.15], [top[0] + r.range(-3, 3), top[1] + h * r.range(0.6, 0.9)], { passes: 1, w: WIDTH.fine, wob: 1.5 });
      }
      st.shade(shape, 0.14, { angle: -78 });
    }
    const pts: Pt[] = [];
    for (let i = 0; i <= 8; i++) pts.push(on(i / 8));
    pen.curve(pts, false, { passes: 2, w: WIDTH.fine, over: 0 });
  };
  if (spec.y !== undefined) st.item(spec.y, draw);
  else st.wall(draw);
}

export interface LampSpec {
  /** 'candle' on something; 'table' an oil lamp with a glass; 'hanging' from the ceiling; 'bulb' a bare bulb on a flex; 'street' a gas lamp on a post. */
  kind?: 'candle' | 'table' | 'hanging' | 'bulb' | 'street';
  /** Radius of the halo of bare paper, in plate units. Default 55. */
  halo?: number;
  /** Size of the lamp itself in plate units. Default 30. */
  size?: number;
  /** Draw order, as for st.item. Default: on the wall. */
  y?: number;
  /** For hanging lamps and bulbs: the page y the flex comes down from. */
  from?: number;
  /** Not lit: no halo and no flame. */
  out?: boolean;
}

/**
 * A light. `at` is where the FLAME is on the page (for a street lamp, the foot
 * of the post). Round it a halo of bare paper is left in the walls, floor and
 * ceiling, which is what makes it shine in a dark plate.
 */
export function lamp(st: Stage, at: Pt, spec: LampSpec = {}): void {
  const kind = spec.kind ?? 'candle';
  const s = spec.size ?? 30;
  const r = st.rnd.fork('lamp' + at[0] + at[1]);
  const flameAt: Pt = kind === 'street' ? [at[0], at[1] - s * 4.2] : at;
  const haloR = spec.halo ?? 55;
  if (!spec.out) {
    const ring: Pt[] = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const rr = haloR * r.range(0.82, 1.15);
      ring.push([flameAt[0] + Math.cos(a) * rr, flameAt[1] + Math.sin(a) * rr * 0.92]);
    }
    st.light(ring);
  }
  const draw = (): void => {
    const pen = st.pen;
    const [x, y] = flameAt;
    if (kind === 'candle') {
      const stick: Pt[] = [[x - s * 0.09, y + s * 0.2], [x + s * 0.09, y + s * 0.2], [x + s * 0.1, y + s], [x - s * 0.1, y + s]];
      st.clear(stick);
      pen.poly(stick, true, { passes: 3 });
      pen.line([x - s * 0.3, y + s], [x + s * 0.3, y + s], { passes: 3, w: WIDTH.bold });
      pen.line([x, y + s * 0.2], [x, y + s * 0.02], { passes: 1, w: WIDTH.fine });
    } else if (kind === 'table') {
      const base: Pt[] = [[x - s * 0.3, y + s * 0.35], [x + s * 0.3, y + s * 0.35], [x + s * 0.22, y + s * 0.75], [x + s * 0.34, y + s], [x - s * 0.34, y + s], [x - s * 0.22, y + s * 0.75]];
      const glass: Pt[] = [[x - s * 0.14, y + s * 0.35], [x - s * 0.2, y], [x - s * 0.1, y - s * 0.5], [x + s * 0.1, y - s * 0.5], [x + s * 0.2, y], [x + s * 0.14, y + s * 0.35]];
      st.clear(base);
      st.face(base, 0.6, { passes: 3 });
      pen.curve(glass, false, { passes: 2, w: WIDTH.fine });
    } else if (kind === 'hanging' || kind === 'bulb') {
      const top = spec.from ?? 0;
      pen.line([x + r.gauss() * 2, top], [x, y - s * (kind === 'bulb' ? 0.35 : 0.5)], { passes: 2, w: WIDTH.fine });
      if (kind === 'hanging') {
        const shade: Pt[] = [[x - s * 0.18, y - s * 0.5], [x + s * 0.18, y - s * 0.5], [x + s * 0.6, y - s * 0.05], [x - s * 0.6, y - s * 0.05]];
        st.clear(shade);
        st.face(shade, 0.5, { passes: 3 });
      } else {
        pen.curve(oval(x, y, s * 0.2, s * 0.28, 8), true, { passes: 2, w: WIDTH.fine });
        pen.line([x - s * 0.1, y - s * 0.3], [x + s * 0.1, y - s * 0.3], { passes: 3, w: WIDTH.bold });
      }
    } else {
      // A street lamp: a post, a lantern.
      const post = strip([at[0], at[1]], [x, y + s * 0.6], s * 0.16, s * 0.1);
      st.clear(post);
      st.face(post, 0.7, { passes: 2, angle: -80 });
      const lantern: Pt[] = [[x - s * 0.3, y + s * 0.6], [x - s * 0.42, y - s * 0.45], [x, y - s * 0.8], [x + s * 0.42, y - s * 0.45], [x + s * 0.3, y + s * 0.6]];
      pen.poly(lantern, true, { passes: 3 });
      pen.line([x - s * 0.42, y - s * 0.45], [x + s * 0.42, y - s * 0.45], { passes: 2 });
      pen.line([at[0] - s * 0.5, at[1]], [at[0] + s * 0.5, at[1]], { passes: 3, w: WIDTH.bold });
    }
    if (!spec.out) {
      // The flame, the one place gaslight yellow is used; and a few rays scratched outward.
      const flame: Pt[] = [[x, y - s * 0.34], [x + s * 0.11, y - s * 0.05], [x + s * 0.06, y + s * 0.12], [x - s * 0.06, y + s * 0.12], [x - s * 0.11, y - s * 0.05]];
      pen.fill(flame, 'gaslight', 0.9);
      pen.curve([...flame, flame[0] as Pt], false, { passes: 2, w: WIDTH.fine });
      const rays = 9;
      for (let i = 0; i < rays; i++) {
        const a = (i / rays) * Math.PI * 2 + r.range(-0.2, 0.2);
        const r0 = haloR * r.range(0.72, 0.9);
        const r1 = haloR * r.range(1.0, 1.25);
        pen.line([x + Math.cos(a) * r0, y + Math.sin(a) * r0 * 0.92], [x + Math.cos(a) * r1, y + Math.sin(a) * r1 * 0.92], { passes: 1, w: WIDTH.fine, ink: st.court ? 'red' : 'ink', o: 0.7 });
      }
    }
  };
  if (spec.y !== undefined) st.item(spec.y, draw);
  else st.wall(draw);
}

/** A candle: lamp() with kind 'candle'. `at` is the flame. */
export function candle(st: Stage, at: Pt, spec: Omit<LampSpec, 'kind'> = {}): void {
  lamp(st, at, { ...spec, kind: 'candle' });
}

export interface CrowdSpec {
  /** How many heads show above the mass. Default 7. */
  heads?: number;
  /** How many of them wear hats. Default about a third. */
  hats?: number;
  tone?: number;
  /** A second ink for some of the heads' badges or collars: the Court's red. */
  ink?: Ink;
}

/**
 * A crowd: a hatched mass with a few heads. `left` and `right` are the page
 * positions of its two ends at FLOOR level (the feet of the front row); it is
 * as tall as people are there, and a couple of rows deep.
 */
export function crowd(st: Stage, left: Pt, right: Pt, spec: CrowdSpec = {}): void {
  const y = Math.max(left[1], right[1]);
  st.item(y, () => {
    const pen = st.pen;
    const r = st.rnd.fork('crowd' + left[0] + left[1]);
    const n = spec.heads ?? 7;
    const tone = spec.tone ?? 0.72;
    const heads: { c: Pt; rad: number }[] = [];
    const topLine: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5 + r.range(-0.25, 0.25)) / n;
      const foot = mix(left, right, t);
      const e = st.eh(foot[1]);
      const tall = e * ADULT * r.range(0.88, 1.03);
      const rad = e * 0.058;
      const c: Pt = [foot[0], foot[1] - tall + rad];
      heads.push({ c, rad });
      topLine.push([c[0] - rad * 2.3, c[1] + rad * 2.6], [c[0] - rad * 1.2, c[1] + rad * 1.5], [c[0] + rad * 1.2, c[1] + rad * 1.5], [c[0] + rad * 2.3, c[1] + rad * 2.6]);
    }
    const e0 = st.eh(left[1]);
    const e1 = st.eh(right[1]);
    const mass: Pt[] = [[left[0] - e0 * 0.12, left[1] - e0 * 0.8], ...topLine, [right[0] + e1 * 0.12, right[1] - e1 * 0.8], [right[0] + e1 * 0.14, right[1]], [left[0] - e0 * 0.14, left[1]]];
    st.clear(mass);
    const faces = heads.map((h) => oval(h.c[0], h.c[1], h.rad * 0.85, h.rad * 1.15, 8));
    pen.tone(mass, st.court ? tone * 0.8 : tone, { angle: -78, holes: faces, wob: 1.6 });
    pen.poly(mass, true, { passes: 2 });
    // Coat fronts and gaps between people: a few uprights in the mass.
    for (let i = 0; i < n; i++) {
      const h = heads[i] as { c: Pt; rad: number };
      const foot = mix(left, right, (i + 0.5) / n);
      pen.line([h.c[0] + h.rad * 2.2, h.c[1] + h.rad * 3], [foot[0] + h.rad * 2.4, foot[1]], { passes: 1, w: WIDTH.line, wob: 2 });
    }
    const hats = spec.hats ?? Math.round(n / 3);
    heads.forEach((h, i) => {
      const [cx, cy] = h.c;
      const rad = h.rad;
      st.clear(oval(cx, cy, rad * 0.95, rad * 1.3, 10), 1);
      pen.curve(oval(cx, cy, rad * 0.85, rad * 1.2, 9), true, { passes: 2, w: WIDTH.line });
      // Hair, eye sockets and a mouth: a head at this size is three dabs.
      pen.scribble(oval(cx, cy - rad * 0.75, rad * 0.95, rad * 0.55, 8), { gap: 1.6, angle: -30, w: WIDTH.line });
      pen.specks(cx - rad * 0.35, cy - rad * 0.05, rad * 0.08, 2, { w: Math.max(WIDTH.line, rad * 0.3) });
      pen.specks(cx + rad * 0.35, cy - rad * 0.05, rad * 0.08, 2, { w: Math.max(WIDTH.line, rad * 0.3) });
      pen.line([cx - rad * 0.25, cy + rad * 0.6], [cx + rad * 0.25, cy + rad * 0.6], { passes: 1, w: WIDTH.fine, over: 0 });
      // The neck, and a collar left bare.
      pen.line([cx - rad * 0.3, cy + rad * 1.1], [cx - rad * 0.35, cy + rad * 1.7], { passes: 1, w: WIDTH.fine });
      pen.line([cx + rad * 0.3, cy + rad * 1.1], [cx + rad * 0.35, cy + rad * 1.7], { passes: 1, w: WIDTH.fine });
      if (i < hats) {
        const brim: Pt[] = [[cx - rad * 1.5, cy - rad * 0.8], [cx + rad * 1.5, cy - rad * 0.8]];
        const crown: Pt[] = [[cx - rad * 0.95, cy - rad * 0.8], [cx - rad * 0.85, cy - rad * 1.9], [cx + rad * 0.85, cy - rad * 1.9], [cx + rad * 0.95, cy - rad * 0.8]];
        st.clear(crown);
        pen.tone(crown, 0.9, { angle: -60 });
        pen.line(brim[0] as Pt, brim[1] as Pt, { passes: 3, w: WIDTH.bold });
      }
      if (spec.ink && i % 2 === 0) pen.specks(cx - rad * 0.2, cy + rad * 2.2, rad * 0.15, 3, { ink: spec.ink, w: WIDTH.bold });
    });
  });
}

/** A plate's description as SVG text on the rules of the page: what a plate nobody has drawn yet shows. */
export function descriptionText(id: string, description: string, dark: boolean): string {
  const words = description.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > 46) {
      lines.push(line.trim());
      line = word;
    } else line += ' ' + word;
  }
  if (line.trim() !== '') lines.push(line.trim());
  const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const font = `font-family="'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua','Noto Serif','DejaVu Serif',Georgia,serif" font-style="italic"`;
  const colour = dark ? '#A32B1E' : '#4A4640';
  let text = `<text data-plate="${esc(id)}" x="70" y="146" ${font} font-size="30" fill="${colour}">`;
  lines.slice(0, 6).forEach((l, i) => {
    text += `<tspan x="70" y="${34 + 40 * (3 + i) - 8}">${esc(l)}</tspan>`;
  });
  return text + '</text>';
}

export type { Anchor, FigureOnStage, SceneMood, Ink, Pt };
