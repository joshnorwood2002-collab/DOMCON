// The cathedral on the dark morning: the nave with its pillars and the far
// candles, the altarpiece in the circle of K.'s pocket lamp, and the small
// side pulpit under its low vault. All three are the Court's places.

import type { Pt } from '../pen.ts';
import { WIDTH, grow, hull, mix, oval, strip } from '../pen.ts';
import type { Plate, Stage } from '../plate.ts';
import { ADULT, lamp, spot, stand } from '../plate.ts';
import { at, band, ghosts, glow, masonry, sub, surface } from './town-kit.ts';

// ---------------------------------------------------------------- the nave

const NAVE_VX = 470;
const NAVE_HY = 330;
const NAVE_DEPTH = 900;
/** The two rows of pillars stand this far either side of the middle; the aisle walls further out. */
const NAVE_ROW = 1.8;
const NAVE_WALL = 2.9;
const NAVE_END = 22;
const PILLARS: readonly number[] = [6.8, 9.8, 13.5, 18];

function navePt(X: number, Y: number, Z: number): [number, number] {
  return [Math.round(NAVE_VX + (NAVE_DEPTH * X) / Z), Math.round(NAVE_HY + (NAVE_DEPTH * (1 - Y)) / Z)];
}

function naveStand(X: number, Z: number): { x: number; y: number; scale: number } {
  const [x, y] = navePt(X, 0, Z);
  return { x, y, scale: Math.round((ADULT * NAVE_DEPTH) / Z) };
}

const nave: Plate = {
  id: 'nave',
  anchors: {
    bench: spot(...navePt(-0.8, 0.5, 5.3)),
    altar: spot(...navePt(0, 1.0, 19)),
    great_pulpit: spot(...navePt(1.22, 1.2, 6.7)),
    side_chapel: spot(...navePt(NAVE_WALL, 1.1, 6.6)),
    pillar_candle: spot(...navePt(-NAVE_ROW + 0.22, 1.2, 6.7)),
    doors: spot(...navePt(-NAVE_WALL, 1.0, 6.8)),
    sexton: naveStand(1.62, 5.7),
    middle: naveStand(-0.62, 4.3),
  },
  draw(st) {
    const pen = st.pen;
    const r = st.rnd.fork('nave');
    st.view({ vp: [NAVE_VX, NAVE_HY], depth: NAVE_DEPTH, skew: 0.002, splay: -0.004 });
    st.lightSide = -1;
    const P = (X: number, Y: number, Z: number): Pt => st.P(X, Y, Z);
    const eh = (Z: number): number => NAVE_DEPTH / Z;
    const endY = NAVE_HY + NAVE_DEPTH / NAVE_END;
    const room = st.room({
      back: [NAVE_VX - NAVE_WALL * eh(NAVE_END), NAVE_VX + NAVE_WALL * eh(NAVE_END), endY],
      height: 5.4,
      low: 3.6,
      boards: 0,
      tones: { back: 0.5, left: 0.55, right: 0.55, floor: 0.3, ceiling: 0.7 },
    });
    const along = (Z: number): number => (room.ZB - Z) / (room.ZB - room.ZN);

    // The far triangle of candles on the high altar, and what little they light.
    const altarAt = P(0, 0, 19.5);
    const e19 = eh(19.5);
    const flames: Pt[] = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i <= row; i++) flames.push([altarAt[0] + (i - row / 2) * e19 * 0.36, altarAt[1] - e19 * (1.95 - row * 0.34)]);
    st.light(glow(r, [altarAt[0], altarAt[1] - e19 * 1.5], e19 * 1.25, 1.05));

    // The doors, in the left aisle wall: shut, with the grey of the day at their edges.
    const doors = room.quad('left', along(7.9), along(5.9), 0, 2.2);
    const doorArch: Pt[] = [doors[3] as Pt, at(doors, 0, 0.2), at(doors, 0.25, 0.04), at(doors, 0.5, -0.06), at(doors, 0.75, 0.04), at(doors, 1, 0.2), doors[2] as Pt];
    // The side chapel, in the right aisle wall: an arch with nothing lit in it.
    const chapel = room.quad('right', along(7.8), along(5.6), 0, 2.5);
    const chapelArch: Pt[] = [chapel[3] as Pt, at(chapel, 0, 0.26), at(chapel, 0.22, 0.07), at(chapel, 0.5, -0.05), at(chapel, 0.78, 0.07), at(chapel, 1, 0.26), chapel[2] as Pt];

    st.wall(() => {
      // The flags of the floor.
      const lines: Pt[][] = [];
      for (const X of [-1.5, -0.5, 0.5, 1.5]) lines.push([P(X, 0, NAVE_END), P(X, 0, 2.4)]);
      for (const Z of [3.6, 4.6, 6, 8, 11, 15]) lines.push([P(-NAVE_ROW, 0, Z), P(NAVE_ROW, 0, Z)]);
      ghosts(st, lines, 1.2);

      // The doors.
      st.clear(doorArch, band(st));
      pen.tone(doorArch, 0.5, { angle: -82, len: 80 });
      pen.line(at(doors, 0.5, 0.02), at(doors, 0.5, 1), { passes: 2, w: WIDTH.bold, over: 0, ink: 'paper' });
      pen.poly(doorArch, false, { passes: 3, w: WIDTH.bold });
      pen.line(at(doors, 0.5, -0.04), at(doors, 0.5, 1), { passes: 3, w: WIDTH.bold, over: 0 });
      // Planks, the iron of the hinges, a ring to pull.
      for (const u of [0.17, 0.34, 0.66, 0.83]) pen.line(at(doors, u, 0.1), at(doors, u, 1), { passes: 1, w: WIDTH.fine, over: 0, wob: 1 });
      for (const v of [0.34, 0.8]) {
        for (const [u0, u1] of [[0.02, 0.3], [0.98, 0.7]] as [number, number][]) {
          pen.line(at(doors, u0, v), at(doors, u1, v), { passes: 3, w: WIDTH.heavy, over: 0 });
          pen.curve([at(doors, u1, v), at(doors, u1 + (u1 - u0) * 0.12, v - 0.03), at(doors, u1, v - 0.045)], false, { passes: 2, w: WIDTH.line });
        }
      }
      const ring = at(doors, 0.58, 0.6);
      pen.curve(oval(ring[0], ring[1], 4, 7, 7), true, { passes: 3, w: WIDTH.line });
      // The chapel: red, and black over it, and the frame of a picture one cannot see.
      st.clear(chapelArch, band(st));
      pen.hatch(chapelArch, { ink: 'red', gap: 3.4, angle: -66, w: WIDTH.line });
      pen.tone(grow(chapelArch, -5), 0.8, { angle: -80 });
      pen.poly(chapelArch, false, { passes: 3, w: WIDTH.bold });
      ghosts(st, [[at(chapel, 0.26, 0.36), at(chapel, 0.74, 0.34), at(chapel, 0.74, 0.74), at(chapel, 0.26, 0.76), at(chapel, 0.26, 0.36)], [at(chapel, 0.06, 0.88), at(chapel, 0.94, 0.86)]], 1.6);

      // The arcades: pointed arches from pillar to pillar, and the ribs going up into the dark.
      const ribs: Pt[][] = [];
      for (const side of [-1, 1]) {
        const X = side * NAVE_ROW;
        const zs = [4.2, ...PILLARS, NAVE_END];
        for (let i = 0; i + 1 < zs.length; i++) {
          const a = zs[i] as number;
          const b = zs[i + 1] as number;
          const arch: Pt[] = [];
          for (let k = 0; k <= 8; k++) {
            const t = k / 8;
            arch.push(P(X, 3.0 + 1.05 * Math.pow(Math.sin(Math.PI * t), 0.7), a + (b - a) * t));
          }
          ribs.push(arch);
        }
        for (const Z of PILLARS.slice(1)) ribs.push([P(X, 3.0, Z), P(X * 0.86, 3.9, Z), P(X * 0.5, 4.7, Z), P(0, 5.05, Z)]);
      }
      ghosts(st, ribs, 1.5);

      // The altar: a table, a cloth, and the candles in their triangle.
      const table: Pt[] = [[altarAt[0] - e19 * 0.95, altarAt[1] - e19 * 0.75], [altarAt[0] + e19 * 0.95, altarAt[1] - e19 * 0.75], [altarAt[0] + e19 * 0.95, altarAt[1]], [altarAt[0] - e19 * 0.95, altarAt[1]]];
      st.clear(table);
      pen.poly(table, true, { passes: 3, w: WIDTH.line });
      pen.hatch(table, { gap: 3, angle: -84, w: WIDTH.fine });
      for (const f of flames) {
        pen.line([f[0], f[1] + 3], [f[0], f[1] + e19 * 0.3], { passes: 2, w: WIDTH.fine, over: 0 });
        pen.fill([[f[0], f[1] - 5], [f[0] + 2.4, f[1]], [f[0], f[1] + 2.6], [f[0] - 2.4, f[1]]], 'gaslight', 0.95);
      }
      // Its steps.
      ghosts(st, [[P(-1.5, 0, 17.6), P(1.5, 0, 17.6)], [P(-1.3, 0.12, 18.2), P(1.3, 0.12, 18.2)]], 1.2);
    });

    // The pillars: clustered shafts of bare stone going up out of the light.
    const dusk = 60 + st.close * 150;
    PILLARS.forEach((Z, i) => {
      for (const side of [-1, 1]) {
        const foot = P(side * NAVE_ROW, 0, Z);
        const e = eh(Z);
        const half = e * 0.27;
        const cap = P(side * NAVE_ROW, 3.0, Z)[1];
        const top = Math.max(16, cap - e * 0.3);
        const shaft: Pt[] = [[foot[0] - half, top], [foot[0] + half, top], [foot[0] + half, foot[1] - e * 0.22], [foot[0] - half, foot[1] - e * 0.22]];
        const base: Pt[] = [[foot[0] - half * 1.18, foot[1] - e * 0.22], [foot[0] + half * 1.18, foot[1] - e * 0.22], [foot[0] + half * 1.3, foot[1]], [foot[0] - half * 1.3, foot[1]]];
        st.item(foot[1], () => {
          pen.eraseAll([shaft, base], band(st));
          // The side away from the candle, and the dark that comes down from the vault.
          const away = side < 0 ? sub(shaft, 0, 0.34, 0, 1) : sub(shaft, 0.6, 1, 0, 1);
          pen.tone(away, 0.5, { angle: -80, len: 70 });
          const lost = Math.max(top, Math.min(foot[1] - e * 1.5, dusk + i * 30));
          const span = (lost - top) / Math.max(foot[1] - e * 0.22 - top, 1);
          if (lost > top + 4) {
            pen.tone(sub(shaft, -0.04, 1.04, 0, span), 0.93, { angle: -62, over: 5, wob: 1.6 });
            pen.scribble(sub(shaft, 0, 1, span, span + 0.14), { gap: 6, angle: -62, w: WIDTH.fine, over: 6, wob: 2 });
            pen.hatch(sub(shaft, 0, 1, span + 0.1, span + 0.3), { gap: 6, angle: -66, w: WIDTH.fine, skip: 0.3, len: 60 });
          }
          // Shafts, joints, the base: only where there is light to see them by.
          for (const u of [0.24, 0.5, 0.78]) pen.line(at(shaft, u, span), at(shaft, u, 1), { passes: i < 2 ? 2 : 1, w: WIDTH.fine, over: 0, wob: 1 });
          if (i < 2) masonry(st, sub(shaft, 0, 1, Math.max(0.3, span + 0.1), 1), Math.round(6 - i * 2), 1);
          pen.poly([at(shaft, 0, span), shaft[3] as Pt], false, { passes: 3, w: WIDTH.line });
          pen.poly([at(shaft, 1, span), shaft[2] as Pt], false, { passes: 3, w: WIDTH.line });
          pen.poly(base, true, { passes: 2, w: WIDTH.line });
          pen.line(at(base, 0, 0.5), at(base, 1, 0.5), { passes: 1, w: WIDTH.fine, over: 0 });
          if (cap > lost + 4) {
            const c: Pt[] = [[foot[0] - half * 1.25, cap - e * 0.2], [foot[0] + half * 1.25, cap - e * 0.2], [foot[0] + half, cap + e * 0.1], [foot[0] - half, cap + e * 0.1]];
            pen.poly(c, true, { passes: 2, w: WIDTH.line });
          }
        });
      }
    });

    // One tall candle fastened to a pillar.
    const cz = PILLARS[0] as number;
    const cf = P(-NAVE_ROW + 0.2, 1.52, cz);
    lamp(st, [cf[0], cf[1]], { kind: 'candle', size: eh(cz) * 0.52, halo: 62, y: P(0, 0, cz)[1] + 1 });

    // The benches, seen from behind, in two blocks with the way between them.
    const rows = [11.4, 10.0, 8.7, 7.5, 6.4, 5.4];
    for (const side of [-1, 1]) {
      const X0 = side < 0 ? -1.38 : 0.3;
      const boxes = rows.map((Z) => st.boxAt(X0, 0, Z, 1.08, 0.5, 0.36));
      st.item(P(0, 0, rows[rows.length - 1] as number)[1], () => {
        pen.eraseAll(boxes.map((b) => b.hull), band(st));
        boxes.forEach((b, i) => {
          const nearer = boxes.slice(i + 1).map((n) => n.hull);
          const f = b.faces;
          if (f.front) {
            pen.hatch(f.front, { gap: 7.5, angle: -84, holes: nearer, len: 90, w: WIDTH.fine, skip: 0.1 });
            pen.poly(f.front, true, { passes: 2, w: WIDTH.line, mask: nearer });
            pen.line(at(f.front, 0, 0.14), at(f.front, 1, 0.14), { passes: 2, w: WIDTH.line, over: 0, mask: nearer });
            for (const u of [0.25, 0.5, 0.75]) pen.line(at(f.front, u, 0.14), at(f.front, u, 1), { passes: 1, w: WIDTH.fine, over: 0, mask: nearer });
          }
          const sideFace = f.left ?? f.right;
          if (sideFace) {
            pen.tone(sideFace, 0.7, { angle: -70, holes: nearer });
            pen.poly(sideFace, true, { passes: 2, w: WIDTH.line, mask: nearer });
          }
          if (f.top) pen.poly(f.top, true, { passes: 1, w: WIDTH.fine, mask: nearer });
        });
      });
    }

    // The great pulpit, on the pillar across from the candle: carved all over, with its roof and its stair.
    greatPulpit(st, P(NAVE_ROW - 0.58, 0, cz), eh(cz));
  },
};

/** The great pulpit: a carved tub on a stem, a sounding board over it, a stair going round behind the pillar. */
function greatPulpit(st: Stage, foot: Pt, e: number): void {
  const pen = st.pen;
  const E = (dx: number, dy: number): Pt => [foot[0] + dx * e, foot[1] - dy * e];
  const tub: Pt[] = [E(-0.46, 1.5), E(0.46, 1.5), E(0.42, 0.92), E(0.2, 0.84), E(-0.2, 0.84), E(-0.42, 0.92)];
  const stem: Pt[] = [E(-0.2, 0.84), E(0.2, 0.84), E(0.07, 0.5), E(0.1, 0.08), E(0.2, 0), E(-0.2, 0), E(-0.1, 0.08), E(-0.07, 0.5)];
  const roof: Pt[] = [E(-0.58, 2.5), E(-0.5, 2.66), E(-0.16, 2.74), E(0, 3.02), E(0.16, 2.74), E(0.5, 2.66), E(0.58, 2.5), E(0.5, 2.38), E(-0.5, 2.38)];
  const stair: Pt[] = [E(0.44, 1.5), E(1.25, 0.62), E(1.25, 0.1), E(0.44, 0.95)];
  st.item(foot[1], () => {
    pen.eraseAll([tub, stem, roof, stair], band(st));
    // The stair and its rail, going down behind.
    pen.tone(stair, 0.36, { angle: -80, len: 50 });
    pen.poly(stair, true, { passes: 2, w: WIDTH.line });
    for (let i = 1; i < 6; i++) pen.line(mix(stair[0] as Pt, stair[1] as Pt, i / 6), mix(stair[3] as Pt, stair[2] as Pt, i / 6), { passes: 1, w: WIDTH.fine, over: 0 });
    // The stem.
    pen.tone(stem, 0.4, { angle: -84, len: 40 });
    pen.poly(stem, true, { passes: 3, w: WIDTH.line });
    // The tub: three panels, each with something carved in it that is leaves, or an angel.
    pen.poly(tub, true, { passes: 3, w: WIDTH.bold });
    pen.line(E(-0.44, 1.4), E(0.44, 1.4), { passes: 2, w: WIDTH.line, over: 0 });
    pen.line(E(-0.42, 0.98), E(0.42, 0.98), { passes: 2, w: WIDTH.line, over: 0 });
    for (const dx of [-0.15, 0.15]) pen.line(E(dx, 1.4), E(dx, 0.98), { passes: 2, w: WIDTH.line, over: 0 });
    const rr = st.rnd.fork('carving');
    for (const cx of [-0.3, 0, 0.3]) {
      // Leaves, or an angel: a stalk and what curls off it.
      const c = E(cx, 1.19);
      pen.line([c[0] - e * 0.02, c[1] + e * 0.17], [c[0] + e * 0.02, c[1] - e * 0.17], { passes: 2, w: WIDTH.fine, wob: 1.4 });
      for (let k = 0; k < 4; k++) {
        const s = k % 2 === 0 ? -1 : 1;
        const y = c[1] + e * (0.13 - k * 0.08);
        pen.curve([[c[0], y], [c[0] + s * e * rr.range(0.05, 0.09), y - e * 0.07], [c[0] + s * e * rr.range(0.08, 0.11), y - e * 0.01], [c[0] + s * e * 0.04, y + e * 0.02]], false, { passes: 1, w: WIDTH.fine, wob: 0.8 });
      }
    }
    pen.hatch(sub([tub[0] as Pt, tub[1] as Pt, E(0.42, 0.92), E(-0.42, 0.92)], 0.62, 1, 0, 1), { gap: 3.2, angle: -72, w: WIDTH.fine });
    // The roof over the preacher, with its point.
    pen.tone(roof, 0.3, { angle: -30, len: 40 });
    pen.poly(roof, true, { passes: 3, w: WIDTH.line });
    pen.line(E(-0.5, 2.52), E(0.5, 2.52), { passes: 2, w: WIDTH.fine, over: 0 });
    for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) pen.line(E(dx, 2.38), E(dx, 2.28), { passes: 2, w: WIDTH.line, over: 0, ink: st.court ? 'paper' : 'ink' });
    pen.line(E(0, 3.02), E(0, 3.24), { passes: 2, w: WIDTH.line });
    // What it hangs by.
    pen.line(E(0.5, 2.45), E(0.62, 2.3), { passes: 2, w: WIDTH.line });
  });
}

// ---------------------------------------------------------------- the altarpiece
//
// No room: the circle of a pocket lamp on a large dark painting, at whose edge
// a knight in armour leans on his sword and watches whatever is happening in
// the rest of it, which the lamp does not reach.

const LAMP_AT: Pt = [388, 262];
const LAMP_R = 226;
/** The knight is written on a grid of his own (x from his middle line, y down from the crown of his head at about 70) and enlarged onto the page. */
const KNIGHT_X = 372;
const KNIGHT_K = 1.3;

const altarpiece: Plate = {
  id: 'altarpiece',
  anchors: {
    knight: spot(376, 270),
    picture: spot(760, 300),
    balustrade: spot(540, 548),
  },
  draw(st) {
    const pen = st.pen;
    const r = st.rnd.fork('altarpiece');
    const circle: Pt[] = [];
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const rr = LAMP_R * r.range(0.95, 1.06);
      circle.push([LAMP_AT[0] + Math.cos(a) * rr, LAMP_AT[1] + Math.sin(a) * rr]);
    }
    st.light(circle);
    // The picture is bigger than the page: only the left side of its frame is here.
    const frame: Pt[] = [[150, -20], [188, -20], [188, 620], [150, 620]];
    const lit: Pt[] = [[188, 20], [620, 20], [620, 500], [188, 500]];

    const m = (x: number, y: number): Pt => [KNIGHT_X + x * KNIGHT_K, 64 + (y - 70) * KNIGHT_K];
    const M = (shape: readonly Pt[]): Pt[] => shape.map((q) => m(q[0], q[1]));
    // The knight, part by part: [shape, tone, angle of the strokes].
    type Part = [Pt[], number, number];
    const S = (a: Pt, b: Pt, w0: number, w1 = w0): Pt[] => M(strip(a, b, w0, w1));
    const O = (x: number, y: number, rx: number, ry: number, n = 9, turn = 0): Pt[] => M(oval(x, y, rx, ry, n, turn));
    const legs: Part[] = [
      [S([-20, 338], [-27, 410], 32, 26), 0.25, -70],
      [S([26, 338], [37, 410], 32, 26), 0.4, -60],
      [O(-28, 418, 15, 13), 0.1, -40],
      [O(38, 418, 15, 13), 0.2, -40],
      [S([-29, 430], [-35, 524], 24, 16), 0.3, -76],
      [S([39, 430], [48, 524], 24, 16), 0.45, -66],
    ];
    const skirt = M([[-26, 284], [28, 284], [50, 342], [-44, 342]]);
    const breast = M([[-28, 176], [30, 176], [50, 202], [43, 262], [24, 288], [-20, 288], [-40, 262], [-46, 202]]);
    const gorget = M([[-15, 150], [17, 150], [30, 181], [-28, 181]]);
    const neck = M([[-7, 128], [12, 128], [13, 156], [-9, 156]]);
    // Shoulder pieces: three plates lapped over one another, not a ball.
    const shoulderL = M([[-26, 172], [-52, 170], [-74, 184], [-80, 210], [-60, 216], [-36, 206]]);
    const shoulderR = M([[30, 172], [56, 168], [78, 182], [84, 208], [64, 214], [40, 204]]);
    const arms: Part[] = [
      [S([-60, 208], [-67, 262], 24, 21), 0.3, -78],
      [S([64, 206], [73, 260], 24, 21), 0.5, -70],
      [O(-68, 268, 14, 13, 8), 0.1, -40],
      [O(74, 266, 14, 13, 8), 0.2, -40],
      [S([-67, 274], [-14, 318], 20, 17), 0.25, -20],
      [S([73, 272], [22, 316], 20, 17), 0.45, -150],
    ];
    const blade = M([[-4, 338], [8, 338], [5, 560], [-2, 560]]);
    const guard = M([[-42, 331], [46, 329], [46, 340], [-42, 342]]);
    const hands: Pt[][] = [O(-8, 320, 20, 13, 9, 0.3), O(12, 314, 20, 13, 9, -0.3)];
    const pommel = O(3, 297, 9, 9, 8);
    // The head is drawn a size larger than the body would have it, as they are in this book.
    const hx = 4;
    const hy = 104;
    const H = (dx: number, dy: number): Pt => m(hx + dx * 1.22, hy + dy * 1.22);
    const head: Pt[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      // Long, and narrowing to the chin.
      const sx = Math.cos(a) * 22 * (Math.sin(a) > 0 ? 1 - 0.28 * Math.sin(a) : 1);
      head.push(H(sx, Math.sin(a) * 32));
    }
    const hair = [H(-25, 14), H(-28, -12), H(-20, -34), H(0, -40), H(19, -33), H(26, -12), H(24, 4), H(17, -14), H(0, -20), H(-14, -12), H(-17, 12)];
    const silhouette: Pt[][] = [...legs.map((q) => q[0]), skirt, breast, gorget, neck, shoulderL, shoulderR, ...arms.map((q) => q[0]), blade, guard, ...hands, pommel, grow(head, 3), hair];

    st.wall(() => {
      // The paint of the picture where the light falls on it: a dark ground behind him, the bare earth he stands on.
      pen.hatch(lit, { gap: 7, angle: -52, holes: silhouette, len: 110, w: WIDTH.fine, skip: 0.06 });
      pen.hatch([[188, 20], [620, 20], [620, 250], [188, 190]], { gap: 9, angle: 18, holes: silhouette, len: 90, w: WIDTH.fine, skip: 0.2 });
      // The frame: a moulding with what is left of its gilt.
      pen.hatch(frame, { ink: 'gaslight', gap: 2.6, angle: -34, w: WIDTH.line });
      pen.hatch(frame, { gap: 8, angle: -70, w: WIDTH.fine, skip: 0.2 });
      for (const x of [150, 162, 188]) pen.line([x, 24], [x, 520], { passes: x === 162 ? 1 : 3, w: x === 162 ? WIDTH.fine : WIDTH.line });
      for (let y = 40; y < 500; y += 30) pen.curve([[166, y], [182, y + 10], [168, y + 20]], false, { passes: 2, w: WIDTH.fine });

      // The knight.
      const put = (parts: readonly Part[]): void => {
        pen.eraseAll(parts.map((q) => q[0]));
        for (const [shape, tone, angle] of parts) {
          pen.tone(shape, tone, { angle, len: 60 });
          pen.poly(shape, true, { passes: 3, w: WIDTH.line, wob: 2.2 });
        }
      };
      put(legs);
      for (const [sx, lean] of [[-24, -4], [32, 6]] as [number, number][]) pen.line(m(sx, 346), m(sx + lean, 404), { passes: 1, w: WIDTH.fine });
      put([[blade, 0.06, -86], [skirt, 0.3, -74], [breast, 0.2, -62], [gorget, 0.32, -30], [neck, 0.45, -70]]);
      pen.line(m(2, 342), m(2.5, 556), { passes: 2, w: WIDTH.fine, over: 0 });
      // Lames of the skirt, the ridge of the breastplate, its rivets, the shadow down its far side.
      for (const v of [0.3, 0.62]) pen.curve([at(skirt, 0, v), [at(skirt, 0.5, v)[0], at(skirt, 0.5, v)[1] + 9], at(skirt, 1, v)], false, { passes: 2, w: WIDTH.line });
      pen.line(m(2, 183), m(3, 284), { passes: 3, w: WIDTH.line, wob: 1.4 });
      pen.curve([m(-40, 252), m(2, 268), m(44, 250)], false, { passes: 2, w: WIDTH.fine });
      pen.tone(M([[14, 180], [50, 202], [43, 262], [24, 288], [10, 286]]), 0.5, { angle: -66, len: 50 });
      for (const [dx, dy] of [[-32, 200], [36, 198], [-26, 262], [30, 262]] as [number, number][]) pen.specks(m(dx, dy)[0], m(dx, dy)[1], 1, 3, { w: WIDTH.bold });
      put([[guard, 0.55, -10]]);
      put(arms);
      put([[shoulderL, 0.12, -40], [shoulderR, 0.34, -50]]);
      for (const sh of [shoulderL, shoulderR]) {
        for (const t of [0.4, 0.7]) pen.curve([mix(sh[1] as Pt, sh[0] as Pt, 1 - t), mix(mix(sh[2] as Pt, sh[5] as Pt, 0.5), sh[3] as Pt, t * 0.5), mix(sh[3] as Pt, sh[4] as Pt, t)], false, { passes: 2, w: WIDTH.fine, wob: 1 });
      }
      put([[hands[0] as Pt[], 0.08, -30], [hands[1] as Pt[], 0.2, -30], [pommel, 0.7, -40]]);
      // The fingers of the gauntlets, one hand over the other.
      for (const h of hands) {
        const c = h[0] as Pt;
        const o = h[4] as Pt;
        for (const t of [0.25, 0.45, 0.65, 0.85]) pen.line(mix(c, o, t), [mix(c, o, t)[0] - 3, mix(c, o, t)[1] + 14], { passes: 1, w: WIDTH.line, over: 0 });
      }
      // The head: bare, long, heavy-browed, the eyes turned to what the rest of the picture is doing.
      pen.eraseAll([grow(head, 3), hair]);
      pen.hatch(head, { ink: 'violet', gap: 2.8, angle: -58, w: WIDTH.fine });
      pen.hatch([H(-23, -20), H(-8, -20), H(-10, 30), H(-18, 22)], { ink: 'violet', gap: 1.8, angle: -80, w: WIDTH.line });
      pen.hatch([H(-23, -20), H(-12, -20), H(-12, 26), H(-18, 22)], { gap: 3, angle: -70, w: WIDTH.fine });
      pen.curve(head, true, { passes: 4, w: WIDTH.line, wob: 2.2 });
      pen.scribble(hair, { gap: 1.7, angle: -30, w: WIDTH.line, over: 4 });
      pen.scribble(hair, { gap: 2.4, angle: -84, w: WIDTH.line, over: 4 });
      for (const ex of [-8, 11]) {
        // A brow, a dark lid, the almond under it, and the pupil pushed to one side.
        pen.line(H(ex - 8, -9), H(ex + 8, -11), { passes: 4, w: WIDTH.bold, over: 1.5, wob: 0.8 });
        pen.curve([H(ex - 7, -1), H(ex, -6), H(ex + 7, -2), H(ex, 2), H(ex - 7, -1)], false, { passes: 2, w: WIDTH.line, wob: 0.5, over: 0 });
        pen.line(H(ex - 7, -3.5), H(ex + 7, -4.5), { passes: 3, w: WIDTH.bold, over: 0, wob: 0.5 });
        pen.specks(H(ex + 3, -1.5)[0], H(ex + 3, -1.5)[1], 0.7, 4, { w: WIDTH.heavy });
        pen.line(H(ex - 6, 4), H(ex + 5, 5), { passes: 1, w: WIDTH.fine, over: 0 });
      }
      // The long nose with its nostrils insisted on, the closed mouth.
      pen.poly([H(1, -8), H(-1, 4), H(5, 14), H(-2, 16)], false, { passes: 3, w: WIDTH.line, wob: 0.7 });
      pen.curve([H(-6, 15), H(-4, 12), H(-1, 16)], false, { passes: 2, w: WIDTH.line, wob: 0.4 });
      pen.curve([H(4, 16), H(8, 12), H(10, 16)], false, { passes: 2, w: WIDTH.line, wob: 0.4 });
      pen.specks(H(-3, 16)[0], H(-3, 16)[1], 0.6, 3, { w: WIDTH.bold });
      pen.specks(H(7, 16)[0], H(7, 16)[1], 0.6, 3, { w: WIDTH.bold });
      pen.curve([H(-8, 23), H(-2, 21.5), H(2, 22.5), H(6, 21.5), H(12, 22.5)], false, { passes: 3, w: WIDTH.bold, ink: 'maroon', over: 0, wob: 0.5 });
      pen.line(H(-3, 27), H(8, 27), { passes: 1, w: WIDTH.fine, over: 0 });

      // Everything the lamp does not reach: red under the black where it is still the picture.
      pen.hatch([[188, 12], [988, 12], [988, 490], [188, 490]], { ink: 'red', gap: 7.5, angle: -62, w: WIDTH.line, holes: [circle], len: 220, over: 3 });
      surface(st, [[0, 0], [1000, 0], [1000, 600], [0, 600]], { day: 0.62, dark: 0.93, angle: -48 });
      // And in it, what can just be made out: the frame going on, and the entombment.
      const tomb: Pt[][] = [
        [[150, 12], [150, 588]],
        [[188, 12], [188, 588]],
        // The slab, and the body being lowered onto it.
        [[640, 402], [930, 390], [946, 430], [650, 444], [640, 402]],
        [[660, 362], [700, 348], [800, 352], [880, 340], [918, 354]],
        [[660, 362], [668, 378], [790, 376], [900, 368], [918, 354]],
        [[744, 376], [750, 410]],
        // Those who carry it and those who stand over it: bowed heads, long backs.
        [...oval(650, 250, 19, 25, 8), [669, 250]],
        [[640, 276], [622, 336], [636, 402]],
        [[664, 276], [690, 324], [676, 358]],
        [...oval(790, 204, 18, 24, 8), [808, 204]],
        [[778, 230], [762, 300], [770, 348]],
        [[804, 230], [826, 296], [818, 346]],
        [...oval(906, 238, 18, 24, 8), [924, 238]],
        [[896, 264], [884, 314], [900, 342]],
        [[918, 264], [946, 320], [940, 388]],
      ];
      ghosts(st, tomb, 1.8);
    });

    // The balustrade of the chapel, between us and the picture.
    st.item(600, () => {
      const rail: Pt[] = [[-10, 496], [1010, 490], [1010, 514], [-10, 520]];
      const posts: Pt[][] = [];
      for (let x = 40; x < 1000; x += 72) {
        const j = r.range(-3, 3);
        posts.push([[x - 5 + j, 518], [x + 5 + j, 518], [x + 8 + j, 534], [x + 17 + j, 556], [x + 7 + j, 582], [x + 11 + j, 606], [x - 11 + j, 606], [x - 7 + j, 582], [x - 17 + j, 556], [x - 8 + j, 534]]);
      }
      pen.eraseAll([rail, ...posts], band(st));
      for (const q of posts) {
        pen.hatch(sub([[(q[8] as Pt)[0], 518], [(q[3] as Pt)[0], 518], [(q[3] as Pt)[0], 606], [(q[8] as Pt)[0], 606]], 0.55, 1, 0, 1), { gap: 3.4, angle: -74, w: WIDTH.fine, skip: 0.15 });
        pen.curve([...q, q[0] as Pt], false, { passes: 2, w: WIDTH.line });
      }
      pen.hatch(rail, { gap: 6, angle: -3, len: 140, w: WIDTH.fine });
      pen.poly(rail, true, { passes: 3, w: WIDTH.bold });
      pen.line([-10, 502], [1010, 496], { passes: 1, w: WIDTH.fine });
    });
  },
};

// ---------------------------------------------------------------- the side pulpit
//
// Flat on, from the floor: a small plain pulpit of stone hung on a pillar, an
// arch over it so low that whoever preaches from it must lean out over the
// edge, its lamp lit, and the stair going round behind the pillar.

const sidePulpit: Plate = {
  id: 'side_pulpit',
  anchors: {
    pulpit: spot(548, 330),
    lamp: spot(466, 232),
    stair: spot(884, 470),
    in_pulpit: { x: 572, y: 356, scale: 214 },
    below: { x: 236, y: 580, scale: 312 },
  },
  stand: {
    in_pulpit: { pose: 'bowed', facing: -1, order: 300 },
    below: { facing: 1 },
  },
  draw(st) {
    const pen = st.pen;
    st.lightSide = -1;
    const floorY = 532;
    // How far the vault has come down: its crown is never high enough to stand under, and it sinks with the breath.
    const sink = st.close * 26;
    const arc = (x0: number, x1: number, spring: number, crown: number, n = 10): Pt[] => {
      const out: Pt[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        out.push([x0 + (x1 - x0) * t, spring - (spring - crown) * Math.pow(Math.sin(Math.PI * t), 0.8)]);
      }
      return out;
    };
    const outer = arc(384, 690, 268, 84 + sink);
    const innerArc = arc(424, 668, 268, 142 + sink);
    const archBand: Pt[] = [...outer, ...[...innerArc].reverse()];
    const niche: Pt[] = [...innerArc, [668, 300], [424, 300]];
    const pillar: Pt[] = [[668, 12], [792, 12], [792, floorY - 34], [668, floorY - 34]];
    const base: Pt[] = [[656, floorY - 34], [804, floorY - 34], [816, floorY + 4], [644, floorY + 4]];
    const bracket: Pt[] = [[388, 268], [432, 268], [424, 296], [398, 296]];
    const shaft: Pt[] = [[400, 296], [422, 296], [422, floorY - 20], [400, floorY - 20]];
    const shaftFoot: Pt[] = [[394, floorY - 20], [428, floorY - 20], [434, floorY + 2], [388, floorY + 2]];
    const tub: Pt[] = [[452, 276], [642, 276], [634, 372], [602, 394], [494, 394], [460, 372]];
    const railTop: Pt[] = [[444, 262], [650, 262], [650, 278], [444, 278]];
    const corbel: Pt[] = [[500, 394], [604, 394], [668, 452], [668, 506], [612, 468], [546, 424]];
    // The stair: six steps seen from the side, climbing toward the pillar and going round behind it.
    const steps: Pt[][] = [];
    for (let i = 0; i < 6; i++) steps.push([[962 - i * 30, floorY - (i + 1) * 24], [1010, floorY - (i + 1) * 24], [1010, floorY - i * 24], [962 - i * 30, floorY - i * 24]]);

    st.wall(() => {
      // The wall: black, with the Court's red in the air round the pulpit.
      if (st.court) pen.hatch(oval(548, 236, 330, 236, 14), { ink: 'red', gap: 5, angle: -62, w: WIDTH.line, holes: [archBand, pillar, tub, ...st.lights], len: 200, over: 4 });
      surface(st, [[0, 0], [1000, 0], [1000, floorY], [0, floorY]], { day: 0.5, dark: 0.88, angle: -58, holes: [archBand, pillar, tub, shaft] });
      surface(st, [[0, floorY], [1000, floorY], [1000, 600], [0, 600]], { day: 0.3, dark: 0.8, angle: 2 });
      // The flags of the floor.
      ghosts(st, [[[0, floorY], [1000, floorY]], [[120, floorY], [20, 600]], [[420, floorY], [380, 600]], [[620, floorY], [650, 600]], [[0, 566], [1000, 566]]], 1.2);

      // The pillar the pulpit hangs on.
      pen.eraseAll([pillar, base], band(st));
      pen.tone(sub(pillar, 0.62, 1, 0, 1), 0.5, { angle: -78, len: 70 });
      pen.tone(sub(pillar, 0, 1, 0, 0.1 + st.close * 0.2), 0.9, { angle: -60 });
      for (const u of [0.3, 0.62]) pen.line(at(pillar, u, 0.12), at(pillar, u, 1), { passes: 2, w: WIDTH.fine, over: 0, wob: 1.2 });
      masonry(st, sub(pillar, 0, 1, 0.14, 1), 9, 1);
      pen.poly([pillar[0] as Pt, pillar[3] as Pt], false, { passes: 3, w: WIDTH.line });
      pen.poly([pillar[1] as Pt, pillar[2] as Pt], false, { passes: 3, w: WIDTH.line });
      pen.poly(base, true, { passes: 3, w: WIDTH.line });
      pen.line(at(base, 0, 0.5), at(base, 1, 0.5), { passes: 1, w: WIDTH.fine, over: 0 });

      // The vault: a band of stone, its joints, and the dark hollow under it.
      pen.eraseAll([archBand, bracket, shaft, shaftFoot], band(st));
      pen.tone(niche, 0.9, { angle: -70, holes: [archBand, ...st.lights] });
      pen.tone(sub(shaft, 0.55, 1, 0, 1), 0.5, { angle: -80, len: 40 });
      pen.poly(shaft, true, { passes: 3, w: WIDTH.line });
      pen.poly(shaftFoot, true, { passes: 2, w: WIDTH.line });
      for (let i = 1; i < 10; i++) pen.line(outer[i] as Pt, innerArc[i] as Pt, { passes: 1, w: WIDTH.fine, over: 0, wob: 0.8 });
      pen.hatch(archBand, { gap: 6, angle: -40, w: WIDTH.fine, skip: 0.2, len: 40 });
      pen.poly(outer, false, { passes: 3, w: WIDTH.bold });
      pen.poly(innerArc, false, { passes: 4, w: WIDTH.bold });
      pen.poly(bracket, true, { passes: 2, w: WIDTH.line });
      st.shade(bracket, 0.4, { angle: -70 });

      // The stair.
      pen.eraseAll(steps, band(st));
      for (const q of steps) {
        pen.hatch(q, { gap: 5, angle: -84, w: WIDTH.fine, skip: 0.15, len: 30 });
        pen.line(q[0] as Pt, q[1] as Pt, { passes: 3, w: WIDTH.bold, over: 2 });
        pen.line(q[0] as Pt, q[3] as Pt, { passes: 2, w: WIDTH.line, over: 1 });
      }
      // Its rail, going up behind the pillar.
      pen.line([980, floorY - 96], [800, floorY - 236], { passes: 3, w: WIDTH.bold, ink: st.court ? 'paper' : 'ink' });
      for (const t of [0.1, 0.5, 0.9]) pen.line(mix([980, floorY - 96], [800, floorY - 236], t), mix([980, floorY - 30], [800, floorY - 160], t), { passes: 2, w: WIDTH.line, ink: st.court ? 'paper' : 'ink' });
    });

    // The pulpit itself, drawn after whoever stands in it: plain stone, three faces, a rail.
    st.item(400, () => {
      pen.eraseAll([tub, railTop, corbel], band(st));
      pen.tone(corbel, 0.5, { angle: -40, len: 50 });
      pen.poly(corbel, true, { passes: 3, w: WIDTH.line });
      pen.hatch(sub([[452, 276], [642, 276], [642, 394], [452, 394]], 0.66, 1, 0, 1), { gap: 3.6, angle: -72, w: WIDTH.fine, holes: [corbel] });
      pen.hatch(sub([[452, 276], [642, 276], [642, 394], [452, 394]], 0.26, 0.66, 0, 1), { gap: 9, angle: -72, w: WIDTH.fine, skip: 0.2 });
      pen.poly(tub, true, { passes: 4, w: WIDTH.bold });
      for (const x of [504, 592]) pen.line([x, 280], [x + (x < 548 ? -4 : 4), 392], { passes: 2, w: WIDTH.line, over: 0 });
      pen.line([456, 296], [640, 296], { passes: 2, w: WIDTH.fine, over: 0 });
      pen.line([460, 362], [636, 362], { passes: 2, w: WIDTH.fine, over: 0 });
      pen.tone(railTop, 0.2, { angle: -4, len: 60 });
      pen.poly(railTop, true, { passes: 3, w: WIDTH.bold });
    });
    // Its lamp, lit as before a sermon.
    lamp(st, [466, 226], { kind: 'table', size: 34, halo: 80, y: 401 });
    void hull;
  },
};

export const cathedralPlates: readonly Plate[] = [nave, altarpiece, sidePulpit];
void stand;
