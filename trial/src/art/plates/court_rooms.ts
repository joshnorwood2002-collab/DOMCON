// The rest of the Court's plates: the hall of the hearing full and empty, the
// advocate's sickroom, study and kitchen, the maid's room, and the regulars'
// table. (Split from ./court.ts only to keep each file a readable length.)

import type { Anchor } from '../../contracts.ts';
import { drawFigure } from '../figure.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, clipToRect, lerp, mix, oval } from '../pen.ts';
import type { Box, Plate, Room, Stage } from '../plate.ts';
import { ADULT, bed, bench, candle, chair, desk, door, frameOn, lamp, spot, stand, stove, table, windowOn } from '../plate.ts';
import type { Stander } from './court_kit.ts';
import { alongX, alongZ, band, can, carpet, chairAt, chest, crowdRow, dabHead, dabShape, drawCan, hatRail, inQuad, slabOn, smoke, subQuad, tableAt } from './court_kit.ts';

/** Where a point of a room is on the page, for working out anchors before there is a Stage (no lean). */
function projector(vx: number, hy: number, depth = 900): (X: number, Y: number, Z: number) => Pt {
  return (X, Y, Z) => [vx + (depth * X) / Z, hy + (depth * (1 - Y)) / Z];
}

/** An anchor for somebody whose feet are at a point of the room: `unit` is how many of the room's units an eye-height is. */
function standAt(p: Pt, Z: number, unit = 1, depth = 900): Anchor {
  return { x: Math.round(p[0]), y: Math.round(p[1]), scale: Math.round((depth / Z) * unit * ADULT) };
}

// ---------------------------------------------------------------- galleries

interface Rails {
  xl: number;
  xr: number;
  zp: number;
  g0: number;
  g1: number;
  zNear: number;
  back: Pt[];
  left: Pt[];
  right: Pt[];
}

const onPage = (q: Pt[]): Pt[] => clipToRect(q, -30, -30, 1030, 630);

/** The parapets of a gallery that runs round three walls: its floor at height g0, its rail at g1, standing `inset` out from the walls. */
function galleryRails(st: Stage, room: Room, g0: number, g1: number, inset: number, zNear: number): Rails {
  const xl = room.XL + inset;
  const xr = room.XR - inset;
  const zp = room.ZB - inset;
  return {
    xl,
    xr,
    zp,
    g0,
    g1,
    zNear,
    back: [st.P(xl, g1, zp), st.P(xr, g1, zp), st.P(xr, g0, zp), st.P(xl, g0, zp)],
    left: onPage([st.P(xl, g1, zNear), st.P(xl, g1, zp), st.P(xl, g0, zp), st.P(xl, g0, zNear)]),
    right: onPage([st.P(xr, g1, zp), st.P(xr, g1, zNear), st.P(xr, g0, zNear), st.P(xr, g0, zp)]),
  };
}

/** Draws the parapets: pale boards with a rail along the top, the uprights showing. */
function drawRails(st: Stage, g: Rails, perUnit: number): void {
  const pen = st.pen;
  const shown = [g.left, g.right, g.back].filter((q) => q.length >= 3);
  pen.eraseAll(shown, band(st));
  for (const q of shown) st.shade(q, 0.3, { angle: -84 });
  const run = (X0: number, Z0: number, X1: number, Z1: number): void => {
    const n = Math.max(2, Math.round(Math.hypot(X1 - X0, Z1 - Z0) * perUnit));
    for (let i = 0; i <= n; i++) {
      const X = lerp(X0, X1, i / n);
      const Z = lerp(Z0, Z1, i / n);
      const a = st.P(X, g.g0, Z);
      if (a[0] < -8 || a[0] > 1008) continue;
      pen.line(a, st.P(X, g.g1, Z), { passes: 1, w: WIDTH.line, over: 0, wob: 0.8 });
    }
    for (const Y of [g.g0, g.g1]) {
      const a = st.P(X0, Y, Z0);
      const b = st.P(X1, Y, Z1);
      const seen = clipToRect([a, b, mix(a, b, 0.5)], -30, -200, 1030, 800);
      if (seen.length < 2) continue;
      let lo = seen[0] as Pt;
      let hi = seen[0] as Pt;
      for (const q of seen) {
        if (q[0] < lo[0]) lo = q;
        if (q[0] > hi[0]) hi = q;
      }
      pen.line(lo, hi, { passes: Y === g.g1 ? 4 : 3, w: WIDTH.bold, over: 2 });
    }
  };
  run(g.xl, g.zNear, g.xl, g.zp);
  run(g.xr, g.zp, g.xr, g.zNear);
  run(g.xl, g.zp, g.xr, g.zp);
}

// ---------------------------------------------------------------- the hall, full

// We look over the heads from the step at the door: the eye is well above a
// standing man's, so one unit of this room is 1/HK eye-heights and everything
// in it is that much smaller than the kit's sizes.
const HK = 0.6;
const HALL_HORIZON = 190;
const hallP = projector(500, HALL_HORIZON);
const HALL_ZB = 5.2;
const HALL_HALF = 1.4;
const PLAT_Z = 4.2;
const PLAT_H = 0.18;

const assembly: Plate = {
  id: 'assembly',
  anchors: {
    platform: spot(500, 386),
    table: spot(455, 312),
    aisle: spot(500, 505),
    left_half: spot(178, 400),
    right_half: spot(822, 400),
    gallery: spot(500, 176),
    door: spot(921, 288),
    at_table: standAt(hallP(-0.74, PLAT_H, 4.5), 4.5, HK),
    behind_table: standAt(hallP(-0.2, PLAT_H, 4.98), 4.98, HK),
    on_platform: standAt(hallP(0.5, PLAT_H, 4.5), 4.5, HK),
  },
  stand: { at_table: { pose: 'sitting', facing: 1 }, on_platform: { facing: -1 } },
  draw(st) {
    const pen = st.pen;
    const r = st.rnd.fork('hall');
    st.view({ vp: [500, HALL_HORIZON], depth: 900, skew: 0.004, splay: -0.004 });
    st.lightSide = 1;
    const room = st.room({ back: [500 - (900 * HALL_HALF) / HALL_ZB, 500 + (900 * HALL_HALF) / HALL_ZB, HALL_HORIZON + 900 / HALL_ZB], height: 1.32, low: 1.2, boards: 0 });
    const H = room.H;
    const e = (Z: number): number => (900 / Z) * HK;

    // The aisle between the two halves: the only floor that can be seen, and it is light.
    const rows: { Z: number; gap: number }[] = [
      { Z: 3.62, gap: 0.68 },
      { Z: 3.08, gap: 0.6 },
      { Z: 2.6, gap: 0.52 },
      { Z: 2.15, gap: 0.46 },
      { Z: 1.75, gap: 0.42 },
    ];
    const aisle: Pt[] = [st.P(-0.7, 0, PLAT_Z), st.P(0.7, 0, PLAT_Z), st.P(0.68, 0, 3.62), st.P(0.44, 0, 1.95), st.P(0.44, 0, 1.4), st.P(-0.44, 0, 1.4), st.P(-0.44, 0, 1.95), st.P(-0.68, 0, 3.62)];
    st.light(aisle);

    // One window, behind the platform; and the door K. came in by, over the heads on the right.
    windowOn(st, room, { wall: 'back', at: alongX(room, 0.95), w: 0.42, sill: 0.42, top: 0.9, panes: [2, 2] });
    door(st, room, { wall: 'right', at: alongZ(room, 2.95), span: 0.5 / (room.ZB - room.ZN), h: 0.78, open: 0.6, beyond: 'light' });

    // The low platform across the far end.
    const plat = st.boxAt(-1.05, 0, PLAT_Z, 2.1, PLAT_H, HALL_ZB - PLAT_Z);
    st.wall(() => {
      for (let i = 1; i < 7; i++) pen.line(st.P(lerp(-0.44, 0.44, i / 7), 0, 1.5), st.P(lerp(-0.7, 0.7, i / 7), 0, PLAT_Z), { passes: 1, w: WIDTH.fine, o: 0.7 });
      st.solid(plat, 0.4, { passes: 3 });
      if (plat.faces.top) for (let i = 1; i < 4; i++) pen.line(inQuad(plat.faces.top, 0.02, i / 4), inQuad(plat.faces.top, 0.98, i / 4), { passes: 1, w: WIDTH.fine, over: 0 });
      if (plat.faces.front) pen.line(inQuad(plat.faces.front, 0, 0), inQuad(plat.faces.front, 1, 0), { passes: 3, w: WIDTH.bold });
    });

    // The gallery under the ceiling, on three sides. Nobody up there can stand upright.
    const g = galleryRails(st, room, 0.94, 1.1, 0.3, 1.7);
    const rU = 0.058 * HK;
    const tall = ((H - 1.5 * rU - g.g0) / HK + 0.07) / ADULT;
    const lean = 0.25 + st.close * 0.35;
    const up = (X: number, Z: number, i: number): Stander => {
      const foot = st.P(X, g.g0, Z);
      return { x: foot[0], y: foot[1], e: e(Z), tall: tall * r.range(0.93, 1), tilt: (i % 2 === 0 ? 1 : -1) * lean * r.range(0.6, 1.2), beard: i % 3 === 0, hat: i % 4 === 1 ? 'bowler' : 'none', bald: i % 5 === 2 };
    };
    const backRow: Stander[] = [];
    for (let i = 0; i < 12; i++) backRow.push(up(-0.98 + i * 0.178 + r.range(-0.03, 0.03), HALL_ZB - 0.13, i));
    const leftRow: Stander[] = [];
    const rightRow: Stander[] = [];
    [2.42, 2.82, 3.28, 3.8, 4.4].forEach((Z, i) => {
      leftRow.unshift(up(room.XL + 0.15, Z, i + 1));
      rightRow.unshift(up(room.XR - 0.15, Z + 0.12, i));
    });
    st.wall(() => {
      for (const row of [backRow, leftRow, rightRow]) crowdRow(st, row, { tone: 0.8 });
      // Cushions, between the heads and the ceiling.
      const cushions: Pt[][] = [];
      [...leftRow, ...rightRow, ...backRow].forEach((p, i) => {
        if (i % 2 === 1) return;
        const rr = p.e * 0.058;
        const cy = p.y - p.e * 1.07 * (p.tall ?? 1) + rr * 1.2;
        cushions.push(oval(p.x, cy - rr * 1.75, rr * 1.15, rr * 0.5, 8, (p.tilt ?? 0) * 0.4));
      });
      pen.eraseAll(cushions);
      for (const c of cushions) pen.curve(c, true, { passes: 2, w: WIDTH.line });
      drawRails(st, g, 7);
    });
    // The posts that carry it.
    for (const [X, Z] of [[g.xl, 3.9], [g.xr, 3.9], [g.xl, 2.9], [g.xr, 2.9]] as [number, number][]) {
      st.item(st.floorY(Z), () => st.post([X, 0, Z], [X, g.g0, Z], 0.045, 0.5, { passes: 3 }));
    }

    // The Examining Magistrate's table, with the notebook on it, and his chair.
    chairAt(st, -0.74, PLAT_H, 4.42, 0.17, 'left', 352);
    tableAt(st, -0.22, PLAT_H, 4.46, 0.44, 0.27, 0.28, 353, 0.4, (top) => {
      slabOn(st, top, 0.3, 0.62, 0.25, 0.75, 3, 0.4);
    });

    // The two halves of the room, packed to the walls, seen from behind.
    rows.forEach((row, k) => {
      const people: Stander[] = [];
      const side = (sign: number): Stander[] => {
        const out: Stander[] = [];
        for (let X = row.gap + 0.1 + (k % 2) * 0.09; X < HALL_HALF + 0.05; X += 0.2) {
          const x = 500 + (sign * 900 * (X + r.range(-0.02, 0.02))) / row.Z;
          if (x < -60 || x > 1060) break;
          const turned = k < 2 && r.chance(0.16);
          out.push({ x, y: HALL_HORIZON + 900 / row.Z, e: e(row.Z), tall: r.range(0.92, 1.03), back: !turned, beard: turned, hat: r.chance(0.3) ? 'bowler' : 'none', bald: !turned && r.chance(0.15) });
        }
        return out;
      };
      const leftSide = side(-1).reverse();
      people.push(...leftSide, ...side(1));
      const foot = HALL_HORIZON + 900 / row.Z;
      st.item(foot, () => crowdRow(st, people, { gaps: [leftSide.length - 1], foot: Math.min(foot, 606), tone: 0.76 }));
    });

    // The small boy who leads the way up the aisle.
    st.item(486, () => drawFigure(pen, { x: 520, y: 486, scale: 128, character: 'aisle-boy', look: { build: 'small', age: 'young', hair: 'scribble', dress: 'smock', turn: 'profile' }, pose: 'standing', facing: -1, court: st.court }));
  },
};

// ---------------------------------------------------------------- the hall, empty

const EMPTY_HORIZON = 250;
const emptyP = projector(400, EMPTY_HORIZON);
const EMPTY_ZB = 6.2;
const EMPTY_HALF = 2.33;
const EMPTY_PLAT_Z = 4.53;
const EMPTY_PLAT_H = 0.3;

const assemblyEmpty: Plate = {
  id: 'assembly_empty',
  anchors: {
    platform: spot(215, 420),
    table: spot(306, 330),
    books: spot(300, 276),
    step: spot(538, 446),
    window: spot(625, 232),
    door: spot(934, 395),
    by_window: standAt(emptyP(0.92, EMPTY_PLAT_H, 5.55), 5.55),
    middle: stand(388, 552, EMPTY_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [400, EMPTY_HORIZON], depth: 900, skew: 0.006, splay: -0.008 });
    st.lightSide = 1;
    const room = st.room({ back: [400 - (900 * EMPTY_HALF) / EMPTY_ZB, 400 + (900 * EMPTY_HALF) / EMPTY_ZB, EMPTY_HORIZON + 900 / EMPTY_ZB], height: 2.2, low: 2.02, boards: 11 });
    const H = room.H;

    // The window, and the door to the front room.
    const win = windowOn(st, room, { wall: 'back', at: alongX(room, 1.55), w: 0.7, sill: 0.75, top: 1.5, panes: [2, 3] });
    door(st, room, { wall: 'right', at: alongZ(room, 3.95), span: 0.7 / (room.ZB - room.ZN), open: 0.55, beyond: 'light' });

    // The platform, with its boards, and where the window's light lies on it.
    const plat = st.boxAt(-1.75, 0, EMPTY_PLAT_Z, 3.5, EMPTY_PLAT_H, EMPTY_ZB - EMPTY_PLAT_Z);
    const patch: Pt[] = [st.P(1.2, EMPTY_PLAT_H, EMPTY_ZB - 0.25), st.P(1.75, EMPTY_PLAT_H, EMPTY_ZB - 0.25), st.P(1.2, EMPTY_PLAT_H, 4.75), st.P(0.55, EMPTY_PLAT_H, 4.75)];
    st.wall(() => {
      st.solid(plat, 0.34, { passes: 3 });
      if (plat.faces.top) {
        for (let i = 1; i < 5; i++) pen.line(inQuad(plat.faces.top, 0.01, i / 5), inQuad(plat.faces.top, 0.99, i / 5), { passes: 1, w: WIDTH.fine, over: 0 });
        pen.erase(patch);
        pen.poly(patch, true, { passes: 2, w: WIDTH.fine });
        pen.line(mix(patch[0] as Pt, patch[1] as Pt, 0.5), mix(patch[3] as Pt, patch[2] as Pt, 0.5), { passes: 2, w: WIDTH.fine, over: 0 });
      }
      if (plat.faces.front) {
        for (let i = 1; i < 9; i++) pen.line(inQuad(plat.faces.front, i / 9, 0.05), inQuad(plat.faces.front, i / 9, 0.95), { passes: 1, w: WIDTH.fine, over: 0 });
        pen.line(inQuad(plat.faces.front, 0, 0), inQuad(plat.faces.front, 1, 0), { passes: 4, w: WIDTH.bold });
      }
      void win;
    });

    // The gallery, with nobody in it, and a cushion somebody left.
    const g = galleryRails(st, room, 1.6, 1.84, 0.5, 2.0);
    st.wall(() => {
      if (!st.court) {
        // The dark under its floor and behind its rail.
        const recess: Pt[][] = [
          [st.P(g.xl, H, g.zp), st.P(g.xr, H, g.zp), st.P(g.xr, g.g1, g.zp), st.P(g.xl, g.g1, g.zp)],
          onPage([st.P(g.xr, H, g.zp), st.P(g.xr, H, g.zNear), st.P(g.xr, g.g1, g.zNear), st.P(g.xr, g.g1, g.zp)]),
          onPage([st.P(g.xl, H, g.zNear), st.P(g.xl, H, g.zp), st.P(g.xl, g.g1, g.zp), st.P(g.xl, g.g1, g.zNear)]),
        ];
        for (const q of recess) if (q.length >= 3) pen.tone(q, 0.5, { angle: -70 });
        const under: Pt[][] = [
          [st.P(g.xl, g.g0, g.zp), st.P(g.xr, g.g0, g.zp), st.P(room.XR, g.g0, room.ZB), st.P(room.XL, g.g0, room.ZB)],
          onPage([st.P(g.xr, g.g0, g.zp), st.P(g.xr, g.g0, g.zNear), st.P(room.XR, g.g0, g.zNear), st.P(room.XR, g.g0, room.ZB)]),
          onPage([st.P(g.xl, g.g0, g.zNear), st.P(g.xl, g.g0, g.zp), st.P(room.XL, g.g0, room.ZB), st.P(room.XL, g.g0, g.zNear)]),
        ];
        for (const q of under) if (q.length >= 3) pen.tone(q, 0.42, { angle: -12 });
      }
      drawRails(st, g, 4.5);
      const c = st.P(0.5, g.g1, g.zp);
      const cushion = oval(c[0], c[1] - 7, 17, 8, 9, -0.1);
      pen.erase(cushion, band(st));
      pen.curve(cushion, true, { passes: 3 });
      pen.hatch(cushion, { gap: 3, angle: -50, w: WIDTH.fine });
    });
    for (const [X, Z, Y] of [[g.xl, g.zp, EMPTY_PLAT_H], [g.xr, g.zp, EMPTY_PLAT_H], [g.xr, 4.05, 0]] as [number, number, number][]) {
      st.item(st.floorY(Z) - 0.5, () => st.post([X, Y, Z], [X, g.g0, Z], 0.07, 0.5, { passes: 3 }));
    }

    // The table, a chair behind it, and the books that may not be looked at.
    chairAt(st, -0.5, EMPTY_PLAT_H, 5.5, 0.3, 'far', 377);
    tableAt(st, -0.5, EMPTY_PLAT_H, 4.78, 0.95, 0.56, 0.47, 379, 0.4, (top) => {
      // Two shut, one on the other; one lying open at its picture.
      slabOn(st, top, 0.06, 0.4, 0.2, 0.84, 10, 0.6);
      slabOn(st, top, 0.1, 0.43, 0.26, 0.8, 8, 0.3, 10);
      const open: Pt[] = [top.c(0.5, 1, 0.82), top.c(0.94, 1, 0.82), top.c(0.94, 1, 0.2), top.c(0.5, 1, 0.2)].map((p) => [p[0], p[1] - 3] as Pt);
      pen.erase(open, band(st));
      pen.poly(open, true, { passes: 3 });
      pen.line(inQuad(open, 0.5, 0), inQuad(open, 0.5, 1), { passes: 2, over: 0 });
      // The picture: a man and a woman sitting stiffly on a sofa.
      for (const u of [0.16, 0.34]) {
        const h = inQuad(open, u, 0.3);
        pen.specks(h[0], h[1], 0.6, 2, { w: WIDTH.bold });
        pen.line(h, inQuad(open, u, 0.62), { passes: 1, w: WIDTH.fine, over: 0 });
      }
      pen.line(inQuad(open, 0.06, 0.64), inQuad(open, 0.44, 0.64), { passes: 1, w: WIDTH.fine, over: 0 });
      for (let i = 0; i < 4; i++) pen.line(inQuad(open, 0.58, 0.2 + i * 0.18), inQuad(open, 0.9, 0.2 + i * 0.18), { passes: 1, w: WIDTH.hair, over: 0 });
    });

    // The step up to the platform.
    const step = st.boxAt(0.3, 0, EMPTY_PLAT_Z - 0.3, 0.72, 0.15, 0.3);
    st.item(st.floorY(EMPTY_PLAT_Z - 0.3), () => {
      st.shadow(step, 0.3, 0.35);
      st.solid(step, 0.34, { passes: 3, lw: WIDTH.bold });
    });

    // A broom left leaning on the platform, and what it has not yet swept up.
    st.item(st.floorY(4.4), () => {
      const foot = st.P(-1.25, 0, 4.36);
      const tip = st.P(-1.42, 1.05, 4.5);
      pen.line(foot, tip, { passes: 3, w: WIDTH.bold });
      const head: Pt[] = [[foot[0] - 20, foot[1] - 16], [foot[0] + 16, foot[1] - 20], [foot[0] + 24, foot[1] + 2], [foot[0] - 26, foot[1] + 5]];
      pen.erase(head, band(st));
      pen.hatch(head, { gap: 2.2, angle: -80, w: WIDTH.fine });
      pen.poly(head, true, { passes: 2 });
      for (const [X, Z] of [[-0.6, 3.6], [0.1, 3.3], [-1.3, 3.2], [1.1, 3.7]] as [number, number][]) {
        const p = st.P(X, 0, Z);
        const scrap: Pt[] = [[p[0] - 9, p[1] - 3], [p[0] + 5, p[1] - 5], [p[0] + 10, p[1] + 2], [p[0] - 5, p[1] + 4]];
        pen.poly(scrap, true, { passes: 1, w: WIDTH.fine });
      }
    });
  },
};

// ---------------------------------------------------------------- the advocate's bedroom

const SICK_HORIZON = 250;
const sickP = projector(480, SICK_HORIZON);

const sickroom: Plate = {
  id: 'sickroom',
  anchors: {
    bed: spot(730, 432),
    candle: spot(517, 330),
    corner_table: spot(244, 420),
    door: spot(78, 372),
    in_bed: { x: 700, y: 378, scale: 212 },
    at_bedside: stand(812, 508, SICK_HORIZON),
    in_corner: standAt(sickP(-1.18, 0, 4.82), 4.82),
    by_door: stand(172, 542, SICK_HORIZON),
  },
  stand: { in_bed: { pose: 'lying', facing: 1, order: 471 }, in_corner: { pose: 'sitting', facing: 1 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [480, SICK_HORIZON], depth: 900, skew: 0.01, splay: -0.014 });
    st.lightSide = 1;
    const room = st.room({ back: [200, 830, 430], height: 1.8, low: 1.38, boards: 9 });
    const H = room.H;

    // The curtains are drawn. The door to the hall stands a little open on the dark.
    windowOn(st, room, { wall: 'back', at: alongX(room, -0.52), w: 0.7, sill: 0.6, top: Math.min(1.5, H - 0.1), night: true, curtains: true, panes: [2, 3] });
    door(st, room, { wall: 'left', at: alongZ(room, 3.5), span: 0.62 / (room.ZB - room.ZN), h: Math.min(1.28, H - 0.06), open: 0.25, beyond: 'dark' });
    // Something framed over the bed that cannot be made out.
    frameOn(st, room, 'back', 0.74, 0.86, 1.02, Math.min(1.42, H - 0.08), 0.7);

    // The darkest corner: a small table, a chair, somebody's hat. Somebody has been sitting there all along.
    const corner = sickP(-1.18, 0, 4.82);
    chair(st, [corner[0], corner[1] - 5], { facing: 'right', tone: 0.8 });
    table(st, [248, 452], {
      w: 0.5,
      d: 0.38,
      tone: 0.8,
      on: (top) => {
        const c = top.c(0.68, 1, 0.5);
        const hat: Pt[] = [[c[0] - 24, c[1]], [c[0] - 13, c[1] - 2], [c[0] - 12, c[1] - 17], [c[0], c[1] - 22], [c[0] + 12, c[1] - 17], [c[0] + 13, c[1] - 2], [c[0] + 24, c[1]]];
        pen.erase(hat, band(st));
        pen.tone(hat, 0.9, { angle: -60 });
        pen.poly(hat, false, { passes: 3 });
      },
    });
    if (st.court) {
      // It gets one more going-over than the rest of the room.
      st.wall(() => {
        pen.scribble([room.on('back', 0, H), room.on('back', 0.22, H), room.on('back', 0.2, 0), room.on('left', 0.3, 0), room.on('left', 0.3, H)], { gap: 3.4, angle: -20, w: WIDTH.line });
      });
    }

    // The big bed in the other corner, its head to the wall.
    const m = bed(st, [741, 469.5], { along: 'x', head: 'left', len: 1.5, w: 0.9, tone: 0.45 });
    // The quilt, over whoever is in it.
    st.item(472, () => {
      const e = st.eh(469.5);
      const L = (s: number, a: number, j: number, lift = 0): Pt => {
        const p = m.c(s, j, 1 - a);
        return [p[0], p[1] - lift * e];
      };
      const quilt: Pt[] = [L(0.37, 1, 1), L(0.4, 0.55, 1, 0.13), L(0.38, 0, 1, 0.07), L(0.6, 0, 1, 0.14), L(0.84, 0, 1, 0.1), L(1.0, 0, 1, 0.02), L(1.0, 1, 1), L(1.0, 1, -0.4), L(0.39, 1, -0.4)];
      st.clear(quilt);
      st.shade(quilt, 0.36, { angle: -26 });
      pen.curve([quilt[0] as Pt, quilt[1] as Pt, quilt[2] as Pt], false, { passes: 3 });
      pen.curve([quilt[2] as Pt, quilt[3] as Pt, quilt[4] as Pt, quilt[5] as Pt], false, { passes: 3 });
      pen.poly([quilt[5] as Pt, quilt[6] as Pt, quilt[7] as Pt, quilt[8] as Pt, quilt[0] as Pt], false, { passes: 2 });
      pen.line(L(0.39, 1, 1), L(1.0, 1, 1), { passes: 2, w: WIDTH.line });
      // The long ridge of a body, and the folds falling from it.
      pen.curve([L(0.42, 0.5, 1, 0.12), L(0.62, 0.42, 1, 0.13), L(0.82, 0.45, 1, 0.09), L(0.97, 0.5, 1, 0.07)], false, { passes: 2, w: WIDTH.fine });
      for (const s of [0.5, 0.64, 0.78, 0.9]) pen.line(L(s, 0.5, 1, 0.1), L(s + 0.03, 1, 0.3), { passes: 1, w: WIDTH.fine, wob: 2.4 });
      for (const s of [0.46, 0.6, 0.74, 0.88]) pen.line(L(s, 1, 0.9), L(s + 0.01, 1, -0.3), { passes: 1, w: WIDTH.fine, wob: 2 });
    });

    // The night table, the one candle, the medicine.
    table(st, [518, 462], {
      w: 0.36,
      d: 0.3,
      h: 0.52,
      tone: 0.45,
      on: (top) => {
        const a = top.c(0.2, 1, 0.3);
        const b = top.c(0.82, 1, 0.55);
        pen.eraseAll([can(a, 5, 22, 0.55), can(b, 6, 13)], band(st));
        drawCan(st, a, 5, 22, 0.6, 0.55);
        drawCan(st, b, 6, 13, 0.1);
        pen.line([b[0] + 2, b[1] - 13], [b[0] + 10, b[1] - 24], { passes: 2, w: WIDTH.fine });
      },
    });
    const flame = st.P(0.18, 0.52 + 0.15, 4.4);
    candle(st, flame, { halo: 86, size: 27, y: 463 });
  },
};

// ---------------------------------------------------------------- the advocate's study

const STUDY_HORIZON = 255;

const study: Plate = {
  id: 'study',
  anchors: {
    portrait: spot(262, 212),
    desk: spot(646, 420),
    chest: spot(210, 394),
    windows: spot(618, 232),
    carpet: spot(540, 512),
    door: spot(72, 330),
    on_chest: stand(306, 424, STUDY_HORIZON),
    middle: stand(452, 552, STUDY_HORIZON),
  },
  stand: { on_chest: { pose: 'sitting', facing: 1 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, STUDY_HORIZON], depth: 900, skew: -0.006, splay: -0.008 });
    st.lightSide = 1;
    const room = st.room({ back: [130, 870, 405], height: 2.1, low: 1.76, boards: 9, tones: { back: 0.56, left: 0.66, right: 0.6, floor: 0.57, ceiling: 0.7 } });
    const H = room.H;

    // The carpet, where the moonlight lies.
    carpet(st, -1.15, 1.3, 2.9, 4.5, 0.42);

    // Three tall windows, and the moon in one of them.
    [0.46, 0.66, 0.86].forEach((at, i) => {
      windowOn(st, room, {
        wall: 'back',
        at,
        w: 0.62,
        sill: 0.35,
        top: Math.min(1.9, H - 0.06),
        panes: [2, 4],
        wedge: 2.2,
        view: (q) => {
          // Roofs and chimneys across the way; in the middle window, the moon.
          const roofs: Pt[] = [inQuad(q, 0, 1), inQuad(q, 0, 0.84), inQuad(q, 0.2, 0.8), inQuad(q, 0.22, 0.72), inQuad(q, 0.32, 0.72), inQuad(q, 0.34, 0.82), inQuad(q, 0.62, 0.76 + i * 0.02), inQuad(q, 0.8, 0.86), inQuad(q, 1, 0.82), inQuad(q, 1, 1)];
          pen.scribble(roofs, { gap: 2.2, angle: -30, w: WIDTH.line });
          if (i === 1) {
            const c = inQuad(q, 0.68, 0.17);
            pen.curve(oval(c[0], c[1], 9, 9, 10), true, { passes: 3, w: WIDTH.line });
            pen.line([c[0] - 34, c[1] + 15], [c[0] - 4, c[1] + 12], { passes: 1, w: WIDTH.fine, wob: 1.5 });
            pen.line([c[0] - 14, c[1] - 14], [c[0] + 24, c[1] - 17], { passes: 1, w: WIDTH.fine, wob: 1.5 });
          }
        },
      });
    });

    // The door, shut.
    door(st, room, { wall: 'left', at: alongZ(room, 5.25), span: 0.9 / (room.ZB - room.ZN), h: 1.34, open: 0 });

    // The portrait: a judge in his robes on a throne, half risen, as if to pronounce sentence.
    const frame = room.quad('back', 0.08, 0.28, 0.64, Math.min(1.92, H - 0.05));
    st.wall(() => {
      const u = (a: number, b: number): Pt => inQuad(frame, a, b);
      const w = (frame[1] as Pt)[0] - (frame[0] as Pt)[0];
      st.clear(frame, 1);
      const inner = subQuad(frame, 0.07, 0.93, 0.05, 0.95);
      const head = { c: u(0.47, 0.25), r: w * 0.075, beard: true, tilt: -0.12 };
      const robe: Pt[] = [u(0.2, 0.93), u(0.26, 0.6), u(0.3, 0.42), u(0.4, 0.34), u(0.56, 0.35), u(0.7, 0.46), u(0.82, 0.57), u(0.74, 0.66), u(0.8, 0.93)];
      const throne: Pt[] = [u(0.2, 0.9), u(0.22, 0.14), u(0.5, 0.08), u(0.8, 0.14), u(0.82, 0.9)];
      // The ground is the Court's red; the throne stands bare in it; the robe is as black as the pen goes.
      pen.hatch(inner, { ink: 'red', gap: 3.2, angle: -58, w: WIDTH.line, holes: [throne, robe] });
      pen.hatch(inner, { ink: 'red', gap: 6, angle: 24, w: WIDTH.fine, holes: [throne, robe] });
      pen.poly(throne, false, { passes: 3, w: WIDTH.bold });
      pen.hatch(throne, { gap: 5, angle: -84, w: WIDTH.fine, holes: [robe, dabShape(head)] });
      for (const a of [0.22, 0.8]) pen.specks(u(a, 0.11)[0], u(a, 0.11)[1], 1.6, 5, { w: WIDTH.heavy });
      pen.tone(robe, 0.9, { angle: -76, holes: [dabShape(head)] });
      pen.poly(robe, true, { passes: 3 });
      // The arm of the throne he grips, the other hand already raised.
      pen.line(u(0.7, 0.58), u(0.9, 0.56), { passes: 3, w: WIDTH.bold });
      pen.line(u(0.88, 0.56), u(0.88, 0.9), { passes: 2, w: WIDTH.bold });
      pen.curve(oval(u(0.8, 0.56)[0], u(0.8, 0.56)[1], w * 0.045, w * 0.03, 7), true, { passes: 2 });
      pen.poly([u(0.3, 0.44), u(0.14, 0.33), u(0.1, 0.2)], false, { passes: 3, w: WIDTH.bold });
      pen.curve(oval(u(0.1, 0.17)[0], u(0.1, 0.17)[1], w * 0.03, w * 0.045, 7), true, { passes: 2 });
      dabHead(st, head);
      // The steps of the throne, and the frame: heavy, and gone over.
      for (const b of [0.9, 0.94]) pen.line(u(0.1, b), u(0.9, b), { passes: 2, w: WIDTH.line, over: 0 });
      pen.poly(inner, true, { passes: 2, w: WIDTH.line });
      pen.poly(frame, true, { passes: 4, w: WIDTH.bold });
      pen.hatch(frame, { gap: 3, angle: -45, holes: [inner], w: WIDTH.fine });
    });

    // The carved chest under it.
    chest(st, [262, 421], 1.06, 0.4, 0.36, 0.62);

    // The heavy desk before the windows.
    desk(st, [646, 472], {
      w: 1.22,
      d: 0.56,
      tone: 0.62,
      on: (top) => {
        slabOn(st, top, 0.08, 0.3, 0.25, 0.8, 9, 0.5);
        slabOn(st, top, 0.1, 0.31, 0.3, 0.78, 6, 0.2, 9);
        const sheet: Pt[] = [top.c(0.42, 1, 0.75), top.c(0.66, 1, 0.75), top.c(0.68, 1, 0.25), top.c(0.42, 1, 0.25)];
        pen.erase(sheet, band(st));
        pen.poly(sheet, true, { passes: 2, w: WIDTH.fine });
        const ink = top.c(0.84, 1, 0.5);
        pen.erase(can(ink, 7, 10), band(st));
        drawCan(st, ink, 7, 10, 0.8);
        pen.line([ink[0], ink[1] - 10], [ink[0] + 16, ink[1] - 34], { passes: 2, w: WIDTH.fine });
      },
    });

    // A case of files against the right-hand wall.
    const shelf = st.boxAt(room.XR - 0.36, 0, 4.7, 0.36, Math.min(1.7, H - 0.1), 1.1);
    st.item(st.floorY(4.7), () => {
      st.solid(shelf, 0.6, { passes: 3 });
      const f = shelf.faces.left;
      if (f) {
        for (let i = 1; i < 6; i++) pen.line(inQuad(f, 0.03, i / 6), inQuad(f, 0.97, i / 6), { passes: 2, w: WIDTH.line, over: 0 });
        for (let i = 0; i < 6; i++) pen.scribble(subQuad(f, 0.06, 0.94, i / 6 + 0.045, (i + 1) / 6 - 0.02), { gap: 5.5, angle: -86, w: WIDTH.fine });
      }
    });
  },
};

// ---------------------------------------------------------------- the advocate's kitchen

const KITCHEN_HORIZON = 250;

const kitchen: Plate = {
  id: 'kitchen',
  anchors: {
    stove: spot(400, 392),
    lamp: spot(648, 262),
    armchair: spot(772, 468),
    maid_door: spot(714, 332),
    door: spot(108, 358),
    at_stove: stand(486, 450, KITCHEN_HORIZON),
    in_armchair: stand(766, 518, KITCHEN_HORIZON),
    middle: stand(572, 552, KITCHEN_HORIZON),
  },
  stand: { at_stove: { facing: -1 }, in_armchair: { pose: 'sitting', facing: -1 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [520, KITCHEN_HORIZON], depth: 900, skew: 0.008, splay: -0.012 });
    st.lightSide = 1;
    const room = st.room({ back: [230, 800, 405], height: 1.7, low: 1.4, boards: 0, tones: { back: 0.5, left: 0.6, right: 0.56, floor: 0.56, ceiling: 0.66 } });
    const H = room.H;

    // Stone flags.
    st.wall(() => {
      for (const Z of [5.0, 4.3, 3.7, 3.2, 2.8]) pen.line(st.P(room.XL, 0, Z), st.P(room.XR, 0, Z), { passes: 1, w: WIDTH.fine, wob: 1.4, o: 0.7, ink: st.court ? 'paper' : 'ink' });
      for (let i = 1; i < 8; i++) {
        const X = lerp(room.XL, room.XR, i / 8);
        for (const [z0, z1] of [[5.8, 5.0], [4.3, 3.7], [3.2, 2.8]] as [number, number][]) pen.line(st.P(X + (i % 2) * 0.2, 0, z0), st.P(X + (i % 2) * 0.2, 0, z1), { passes: 1, w: WIDTH.fine, o: 0.7, ink: st.court ? 'paper' : 'ink' });
      }
    });

    // The door to the hall; and the little door of the maid's room, with its hatch and a light behind it.
    door(st, room, { wall: 'left', at: alongZ(room, 4.2), span: 0.62 / (room.ZB - room.ZN), h: Math.min(1.28, H - 0.06), open: 0.3, beyond: 'dark' });
    const little = door(st, room, { wall: 'back', at: alongX(room, 1.25), w: 0.46, h: 1.0, open: 0, lightUnder: true });
    const hatch = subQuad(little, 0.3, 0.7, 0.22, 0.38);
    st.light(hatch);
    st.wall(() => {
      pen.erase(hatch);
      pen.poly(hatch, true, { passes: 3, w: WIDTH.line });
      pen.line(inQuad(hatch, 0.5, 0), inQuad(hatch, 0.5, 1), { passes: 2, w: WIDTH.fine, over: 0 });
    });

    // The hood over the stove, and what hangs from it.
    const a0 = alongX(room, -1.56);
    const a1 = alongX(room, 0.24);
    const hood: Pt[] = [room.on('back', a0 + 0.02, H), room.on('back', a1 - 0.02, H), room.on('back', a1 + 0.02, 1.2), room.on('back', a0 - 0.02, 1.2)];
    st.wall(() => {
      st.clear(hood);
      st.shade(hood, 0.62, { angle: -80 });
      pen.poly(hood, true, { passes: 3, w: WIDTH.bold });
      pen.line(mix(hood[3] as Pt, hood[2] as Pt, -0.02), mix(hood[3] as Pt, hood[2] as Pt, 1.02), { passes: 4, w: WIDTH.bold });
      // Ladles and a pan on the rail.
      for (const [t, len, pan] of [[0.14, 34, false], [0.26, 42, false], [0.4, 30, true], [0.82, 38, false]] as [number, number, boolean][]) {
        const p = mix(hood[3] as Pt, hood[2] as Pt, t);
        pen.line(p, [p[0] + 1, p[1] + len], { passes: 2, w: WIDTH.line });
        const bowl = oval(p[0] + 1, p[1] + len + (pan ? 13 : 6), pan ? 14 : 6.5, pan ? 14 : 6, 8);
        pen.scribble(bowl, { gap: 1.8, angle: -40, w: WIDTH.line });
        pen.curve(bowl, true, { passes: 2 });
      }
      // The shelf the lamp stands on.
      pen.line([616, 288], [684, 287], { passes: 4, w: WIDTH.bold });
      pen.line([628, 289], [640, 304], { passes: 2, w: WIDTH.line });
      pen.line([672, 288], [661, 303], { passes: 2, w: WIDTH.line });
    });
    // One small lamp.
    lamp(st, [650, 262], { kind: 'table', halo: 74, size: 25 });

    // The enormous stove, the fire in it, the advocate's soup on it.
    const range = stove(st, [400, 438], { kind: 'range', w: 1.72, h: 0.64, pipe: 0, lit: true });
    st.item(438.4, () => {
      const e = st.eh(438);
      const pot = range.c(0.66, 1, 0.5);
      const kettle = range.c(0.3, 1, 0.55);
      pen.eraseAll([can(pot, e * 0.13, e * 0.17), can(kettle, e * 0.08, e * 0.11, 0.8)], band(st));
      drawCan(st, pot, e * 0.13, e * 0.17, 0.75);
      for (const s of [-1, 1]) pen.curve([[pot[0] + s * e * 0.13, pot[1] - e * 0.13], [pot[0] + s * e * 0.18, pot[1] - e * 0.12], [pot[0] + s * e * 0.13, pot[1] - e * 0.09]], false, { passes: 2 });
      pen.line([pot[0] + e * 0.05, pot[1] - e * 0.17], [pot[0] + e * 0.2, pot[1] - e * 0.3], { passes: 3, w: WIDTH.line });
      drawCan(st, kettle, e * 0.08, e * 0.11, 0.8, 0.8);
      pen.poly([[kettle[0] - e * 0.08, kettle[1] - e * 0.05], [kettle[0] - e * 0.15, kettle[1] - e * 0.11]], false, { passes: 3, w: WIDTH.bold });
      pen.curve([[kettle[0] - e * 0.05, kettle[1] - e * 0.12], [kettle[0], kettle[1] - e * 0.2], [kettle[0] + e * 0.05, kettle[1] - e * 0.12]], false, { passes: 2 });
      // Steam.
      for (const dx of [-0.05, 0.02, 0.08]) {
        const x = pot[0] + dx * e;
        pen.curve([[x, pot[1] - e * 0.2], [x + 6, pot[1] - e * 0.3], [x - 5, pot[1] - e * 0.4], [x + 5, pot[1] - e * 0.52], [x - 2, pot[1] - e * 0.62]], false, { passes: 1, w: WIDTH.fine, ink: st.court ? 'paper' : 'graphite', wob: 2 });
      }
      // The coal box beside it.
      const box = st.box([208, 462], 0.3, 0.26, 0.24);
      st.solid(box, 0.7, { passes: 2 });
      if (box.faces.top) pen.scribble(box.faces.top, { gap: 2, angle: -20, w: WIDTH.line });
    });

    // The armchair.
    chair(st, [772, 514], { arms: true, facing: 'left', tone: 0.5 });
  },
};

// ---------------------------------------------------------------- the maid's room

const MAID_HORIZON = 235;

const maidsRoom: Plate = {
  id: 'maids_room',
  anchors: {
    bed: spot(560, 492),
    niche: spot(620, 286),
    door: spot(192, 420),
    on_bed: { x: 414, y: 474, scale: 372 },
  },
  stand: { on_bed: { pose: 'kneeling', facing: 1, order: 660 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, MAID_HORIZON], depth: 900, skew: 0.004, splay: -0.01 });
    st.lightSide = 1;
    // A cell as wide as the bed is long. We see the long wall, and hardly any floor.
    const room = st.room({ back: [252, 748, 565], height: 1.3, low: 1.17, boards: 0 });
    const H = room.H;

    // The niche in the wall over the pillow: a candle, ink, and the papers the advocate lent him.
    const niche = room.quad('back', 0.6, 0.88, 0.66, Math.min(1.04, H - 0.07));
    st.light(niche);
    const sill = inQuad(niche, 0.5, 1);
    candle(st, [inQuad(niche, 0.3, 0.42)[0], inQuad(niche, 0.3, 0.42)[1]], { halo: 52, size: sill[1] - inQuad(niche, 0.3, 0.42)[1] - 4 });
    st.wall(() => {
      // Its depth: the reveal at the top and on the left.
      const inner = subQuad(niche, 0.09, 1, 0.1, 1);
      pen.hatch([niche[0] as Pt, niche[1] as Pt, inner[1] as Pt, inner[0] as Pt], { gap: 2.4, angle: -8, w: WIDTH.fine });
      pen.hatch([niche[0] as Pt, inner[0] as Pt, inner[3] as Pt, niche[3] as Pt], { gap: 2.2, angle: -84, w: WIDTH.line });
      pen.poly([inner[1] as Pt, inner[0] as Pt, inner[3] as Pt], false, { passes: 2, w: WIDTH.fine });
      pen.poly(niche, true, { passes: 4, w: WIDTH.bold });
      // The ink bottle with a pen in it.
      const b = inQuad(niche, 0.56, 0.97);
      pen.erase(can(b, 9, 15, 0.7));
      pen.tone([[b[0] - 9, b[1]], [b[0] - 6, b[1] - 15], [b[0] + 6, b[1] - 15], [b[0] + 9, b[1]]], 0.92, { angle: -70 });
      pen.poly([[b[0] - 6, b[1] - 15], [b[0] - 9, b[1]], [b[0] + 9, b[1]], [b[0] + 6, b[1] - 15], [b[0] + 3, b[1] - 21], [b[0] - 3, b[1] - 21]], true, { passes: 3 });
      pen.line([b[0], b[1] - 18], [b[0] + 17, b[1] - 52], { passes: 2, w: WIDTH.line });
      // The papers: a pile, and one sheet hanging over the edge.
      const pile: Pt[] = [inQuad(niche, 0.7, 0.86), inQuad(niche, 0.97, 0.86), inQuad(niche, 0.99, 0.99), inQuad(niche, 0.68, 0.99)];
      const sheet: Pt[] = [inQuad(niche, 0.74, 0.97), inQuad(niche, 0.95, 0.97), [inQuad(niche, 0.97, 1)[0], sill[1] + 46], [inQuad(niche, 0.76, 1)[0] - 3, sill[1] + 41]];
      pen.eraseAll([pile, sheet], band(st));
      for (let i = 0; i < 4; i++) pen.line(inQuad(pile, 0, i / 4), inQuad(pile, 1, i / 4), { passes: 1, w: WIDTH.fine, over: 1 });
      pen.poly(pile, true, { passes: 2 });
      pen.poly(sheet, true, { passes: 2 });
      for (let i = 1; i < 6; i++) pen.line(inQuad(sheet, 0.12, i / 6.5), inQuad(sheet, 0.86, i / 6.5), { passes: 1, w: WIDTH.hair, over: 0, wob: 0.8 });
    });

    // The little door from the kitchen, and the hatch in it that he is watched through.
    const little = door(st, room, { wall: 'left', at: alongZ(room, 2.2), span: 0.44 / (room.ZB - room.ZN), h: Math.min(1.0, H - 0.1), open: 0 });
    const hatch = subQuad(little, 0.25, 0.75, 0.2, 0.34);
    st.light(hatch);
    st.wall(() => {
      pen.erase(hatch);
      pen.poly(hatch, true, { passes: 3, w: WIDTH.line });
      pen.line(inQuad(hatch, 0.5, 0), inQuad(hatch, 0.5, 1), { passes: 2, w: WIDTH.fine, over: 0 });
    });

    // His coat and hat, on the one nail.
    hatRail(st, room, 'back', 0.08, 0.5, Math.min(1.08, H - 0.1), 'cb', 0.62);

    // The narrow bed, which is the whole of the floor: one climbs in over the end.
    bed(st, [500, 657], { along: 'x', head: 'right', len: 1.42, w: 0.58, tone: 0.45 });
  },
};

// ---------------------------------------------------------------- the regulars' table

const TAVERN_HORIZON = 235;
const tavernP = projector(500, TAVERN_HORIZON);

const tavern: Plate = {
  id: 'tavern',
  anchors: {
    table: spot(500, 372),
    hooks: spot(360, 186),
    door: spot(704, 320),
    head_of_table: standAt(tavernP(0, 0, 4.72), 4.72),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, TAVERN_HORIZON], depth: 900, skew: -0.006, splay: -0.01 });
    st.lightSide = -1;
    const room = st.room({ back: [200, 800, 420], height: 1.75, low: 1.42, boards: 8, tones: { back: 0.5, left: 0.6, right: 0.57, floor: 0.56, ceiling: 0.66 } });
    const H = room.H;

    // The street door, the window with the night in it, and the hats of the regulars on their hooks.
    door(st, room, { wall: 'back', at: 0.84, w: 0.62, h: Math.min(1.3, H - 0.08), open: 0 });
    windowOn(st, room, { wall: 'left', at: 0.4, span: 0.22, sill: 0.62, top: Math.min(1.42, H - 0.1), night: true, panes: [2, 2] });
    hatRail(st, room, 'back', 0.03, 0.46, Math.min(1.3, H - 0.16), 'b tcb p');

    // The lamp over the table.
    const top = st.P(0, H, 3.6);
    lamp(st, [500, Math.max(150, top[1] + 70)], { kind: 'hanging', halo: 96, size: 46, from: top[1], y: 577 });

    // The benches down both sides, and those who always sit there. One place is kept.
    bench(st, [tavernP(-0.7, 0, 2.62)[0], 578], { along: 'z', len: 1.95, back: true, tone: 0.5 });
    bench(st, [tavernP(0.7, 0, 2.62)[0], 578], { along: 'z', len: 1.95, back: true, tone: 0.5 });
    const regulars: [number, number, string, Record<string, string>][] = [
      [-1, 4.15, 'regular-a', { dress: 'frock_coat', age: 'old', hair: 'bald', face: 'whiskers', build: 'stout' }],
      [1, 4.1, 'regular-b', { dress: 'suit', age: 'middle', hair: 'parted', face: 'moustache', prop: 'cigar' }],
      [-1, 3.5, 'regular-c', { dress: 'frock_coat', age: 'old', hair: 'short', face: 'full_beard', build: 'bent' }],
      [1, 3.45, 'regular-d', { dress: 'overcoat', age: 'middle', hair: 'bald', face: 'goatee', build: 'stout', medium: 'pencil' }],
      [-1, 2.92, 'regular-e', { dress: 'suit', age: 'old', hair: 'cropped', face: 'long_beard', prop: 'cigar' }],
    ];
    regulars.forEach(([side, Z, id, look], i) => {
      const p = tavernP(side * 0.66, 0, Z);
      st.item(579 + i * 0.1, () => drawFigure(pen, { x: p[0], y: p[1], scale: Math.round((900 / Z) * ADULT), character: id, look, pose: 'sitting', facing: side < 0 ? 1 : -1, court: st.court }));
    });

    // The long table, running away from us, and what is on it.
    const Z0 = 2.62;
    const LEN = 1.9;
    const board: Box = st.boxAt(-0.37, 0.43, Z0, 0.74, 0.045, LEN);
    st.item(581, () => {
      st.clear(board.hull);
      for (const [X, Z] of [[-0.3, Z0 + LEN - 0.1], [0.3, Z0 + LEN - 0.1], [-0.3, Z0 + 0.1], [0.3, Z0 + 0.1]] as [number, number][]) st.post([X, 0, Z], [X, 0.43, Z], 0.06, 0.6, { passes: 2 });
      st.line3([-0.3, 0.16, Z0 + 0.1], [0.3, 0.16, Z0 + 0.1], { passes: 3, w: WIDTH.bold });
      st.solid(board, 0.3, { keep: true, lw: WIDTH.bold, passes: 3 });
      for (const u of [0.33, 0.66]) pen.line(board.c(u, 1, 0.02), board.c(u, 1, 0.98), { passes: 1, w: WIDTH.fine, over: 0 });
      // Glasses in front of each man, and one before the empty place; a bottle; somebody's papers.
      const things: [number, number, 'glass' | 'bottle'][] = [[0.16, 0.8, 'glass'], [0.84, 0.78, 'glass'], [0.2, 0.46, 'glass'], [0.82, 0.44, 'glass'], [0.22, 0.14, 'glass'], [0.8, 0.12, 'glass'], [0.52, 0.6, 'bottle'], [0.5, 0.9, 'glass']];
      const shapes: Pt[][] = [];
      const draws: (() => void)[] = [];
      for (const [u, k, what] of things) {
        const f = board.c(u, 1, k);
        const s = 900 / (Z0 + k * LEN);
        const rr = s * (what === 'bottle' ? 0.03 : 0.034);
        const h = s * (what === 'bottle' ? 0.2 : 0.1);
        shapes.push(can(f, rr, h, what === 'bottle' ? 0.4 : 1.1));
        draws.push(() => {
          drawCan(st, f, rr, h, what === 'bottle' ? 0.8 : 0.12, what === 'bottle' ? 0.4 : 1.1);
          if (what === 'glass') pen.line([f[0] - rr, f[1] - h * 0.55], [f[0] + rr, f[1] - h * 0.55], { passes: 1, w: WIDTH.fine, over: 0 });
        });
      }
      const papers: Pt[] = [board.c(0.4, 1, 0.34), board.c(0.64, 1, 0.36), board.c(0.66, 1, 0.2), board.c(0.4, 1, 0.18)];
      shapes.push(papers);
      pen.eraseAll(shapes, band(st));
      pen.poly(papers, true, { passes: 2, w: WIDTH.fine });
      for (const d of draws) d();
    });

    // Smoke, which is most of the air.
    smoke(st, [[672, 318], [352, 300], [520, 250]], top[1] + (st.court ? 30 : 4), 590, [130, 870]);
  },
};

export const courtPlatesMore: readonly Plate[] = [assembly, assemblyEmpty, sickroom, study, kitchen, maidsRoom, tavern];
