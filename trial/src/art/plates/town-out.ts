// The town out of doors: the streets seen from the head of the bridge, the
// variety on the meadow, and the quay at dusk. None of the three is a box of
// walls, so each is set out by hand with a projection of its own (the eye's
// height above the ground is given, since all three are looked down on a
// little) and shaded with the town kit's surfaces.

import type { Anchor } from '../../contracts.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, grow, lerp, mix, oval, rect, smooth, strip } from '../pen.ts';
import type { Plate, Stage } from '../plate.ts';
import { ADULT, lamp, spot } from '../plate.ts';
import type { Stander } from './court_kit.ts';
import { crowdRow, tableAt } from './court_kit.ts';
import { at, band, glow, onPage, planks, sub, surface } from './town-kit.ts';

// ---------------------------------------------------------------- the group's own kit

type Proj = (X: number, h: number, Z: number) => Pt;

/** A view from `eye` eye-heights above the ground: X to the right, h above the ground, Z away. With eye 1 it is st.P. */
function viewFrom(vx: number, hy: number, depth: number, eye: number): Proj {
  return (X, h, Z) => [vx + (depth * X) / Z, hy + (depth * (eye - h)) / Z];
}

/** Somebody standing at a place in such a view: where the feet are, and how tall an adult is there. */
function standing(P: Proj, depth: number, X: number, Z: number, h = 0): Anchor {
  const p = P(X, h, Z);
  return { x: Math.round(p[0]), y: Math.round(p[1]), scale: Math.round((ADULT * depth) / Z) };
}

/** An upright rectangle facing us at distance Z: top left, top right, bottom right, bottom left. */
function facing(P: Proj, Z: number, X0: number, X1: number, h0: number, h1: number): Pt[] {
  return [P(X0, h1, Z), P(X1, h1, Z), P(X1, h0, Z), P(X0, h0, Z)];
}

/** An upright rectangle running away from us at X, from Z0 (its left edge on the page) to Z1. */
function receding(P: Proj, X: number, Z0: number, Z1: number, h0: number, h1: number): Pt[] {
  return [P(X, h1, Z0), P(X, h1, Z1), P(X, h0, Z1), P(X, h0, Z0)];
}

/** Lines of bare paper rubbed out of a tone, in either manner: joints in dark stone, a rail against a black hull. */
function rub(st: Stage, lines: readonly (readonly Pt[])[], w = 1.4): void {
  const strips: Pt[][] = [];
  for (const pts of lines) for (let i = 0; i + 1 < pts.length; i++) strips.push(strip(pts[i] as Pt, pts[i + 1] as Pt, w, w));
  st.pen.eraseAll(strips);
}

/** Lines that are ink by day and bare paper in the Court's manner, where the ground they cross has gone dark. */
function trace(st: Stage, lines: readonly (readonly Pt[])[], w = 1.4, o = 0.7): void {
  if (st.court) rub(st, lines, w);
  else for (const pts of lines) st.pen.poly(pts, false, { passes: 1, w: WIDTH.fine, o, over: 1 });
}

/** Thin dark things that stand against anything (masts, yards, rails): a strip rubbed clear and ink down its middle. */
function spars(st: Stage, lines: readonly (readonly [Pt, Pt, number?])[]): void {
  st.pen.eraseAll(lines.map(([a, b, w]) => strip(a, b, (w ?? WIDTH.line) + (st.court ? 3.6 : 2.2))));
  for (const [a, b, w] of lines) st.pen.line(a, b, { passes: 2, w: w ?? WIDTH.line, over: 1, wob: 1 });
}

/** A flame, the one yellow thing: `s` is its height. */
function flame(st: Stage, c: Pt, s: number): void {
  const [x, y] = c;
  const f: Pt[] = [[x, y - s * 0.6], [x + s * 0.3, y - s * 0.05], [x + s * 0.18, y + s * 0.4], [x - s * 0.18, y + s * 0.4], [x - s * 0.3, y - s * 0.05]];
  st.pen.fill(f, 'gaslight', 0.9);
  if (s >= 6) st.pen.curve([...f, f[0] as Pt], false, { passes: 1, w: WIDTH.fine });
}

/** A ribbon along a line of points, w0 wide at its start and w1 at its end: a road, a rope. Its outline and its two edges. */
function ribbon(line: readonly Pt[], w0: number, w1: number): { poly: Pt[]; left: Pt[]; right: Pt[] } {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const p = line[i] as Pt;
    const a = line[Math.max(i - 1, 0)] as Pt;
    const b = line[Math.min(i + 1, n - 1)] as Pt;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = lerp(w0, w1, i / Math.max(n - 1, 1)) / 2;
    const nx = (-(b[1] - a[1]) / d) * w;
    const ny = ((b[0] - a[0]) / d) * w;
    left.push([p[0] + nx, p[1] + ny]);
    right.push([p[0] - nx, p[1] - ny]);
  }
  return { poly: [...left, ...[...right].reverse()], left, right };
}

/**
 * Windows in a wall already shaded: rubbed out together, then made dark, or
 * left lit with the lamp's yellow laid thinly in them, with a glazing bar or two.
 */
function windows(st: Stage, quads: readonly (readonly Pt[])[], lit: (i: number) => boolean, bars = true): void {
  const pen = st.pen;
  pen.eraseAll(quads.map((q) => grow(q, 1.5)), band(st));
  quads.forEach((q, i) => {
    if (lit(i)) pen.hatch(grow(q, -1), { ink: 'gaslight', angle: -70, gap: 2.6, w: WIDTH.line, over: 0 });
    else if (st.court) pen.scribble(grow(q, -1.2), { angle: -64, gap: 3.4, w: WIDTH.fine });
    else pen.tone(grow(q, -1.2), 0.84, { angle: -64 });
    pen.poly(q, true, { passes: 2, w: WIDTH.line });
    if (bars) {
      pen.line(at(q, 0.5, 0), at(q, 0.5, 1), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line(at(q, 0, 0.42), at(q, 1, 0.42), { passes: 1, w: WIDTH.fine, over: 0 });
    }
    // The sill.
    pen.line(mix(q[3] as Pt, q[2] as Pt, -0.08), mix(q[3] as Pt, q[2] as Pt, 1.08), { passes: 2, w: WIDTH.line, over: 0 });
  });
}

/** A line that hangs between two points, `sag` lower in the middle: a string of lamps, a line of pennants. */
function hanging(a: Pt, b: Pt, sag: number): (t: number) => Pt {
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + sag * 2];
  return (t) => mix(mix(a, mid, t), mix(mid, b, t), t);
}

// ================================================================ streets
//
// The town towards evening from the head of the bridge, a little above the
// square the bridge lets its crowd out on. The light is behind the hill, so
// the sky is left bare and everything this side of it stands in tone: the inn
// on the left with its lamp, the tenements of Charlottenstrasse on the right,
// the hoarding between; and over the parapet the roofs going down to the
// river, the masts, the tent on the meadow, the white road up the hill.

const S_HY = 250;
const S_EYE = 1.7;
const sP = viewFrom(500, S_HY, 900, S_EYE);

/** Somebody on the square whose feet are at (x, y). */
function onSquare(x: number, y: number): Anchor {
  return { x, y, scale: Math.round((ADULT * (y - S_HY)) / S_EYE) };
}

const streets: Plate = {
  id: 'streets',
  anchors: {
    inn: spot(118, 345),
    fair: spot(566, 296),
    quay: spot(376, 248),
    hill_road: spot(714, 202),
    hoarding: spot(668, 425),
    house_door: spot(886, 365),
    middle: onSquare(452, 538),
    corner: onSquare(290, 505),
  },
  draw(st) {
    st.view({ vp: [500, S_HY], depth: 900 });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('streets');
    const court = st.court;
    const P = sP;

    // ---- the inn: its front faces us, its gable end runs away to the right.
    const iZ = 7.6;
    const iZ2 = 11.5;
    const iX = -2.26;
    const iA = P(iX, 0, iZ);
    const iB = P(iX, 2.75, iZ);
    const iC = P(iX, 0, iZ2);
    const iD = P(iX, 2.75, iZ2);
    const iTop = P(iX, 4.1, (iZ + iZ2) / 2);
    const innFront: Pt[] = [[-12, iB[1]], iB, iA, [-12, iA[1]]];
    const innSide: Pt[] = [iB, iTop, iD, iC, iA];
    const innRoof: Pt[] = [[-12, iTop[1]], iTop, [iB[0] + 7, iB[1] + 3], [-12, iB[1] + 3]];
    const fi = (X0: number, X1: number, h0: number, h1: number): Pt[] => facing(P, iZ, X0, X1, h0, h1);
    const si = (Z0: number, Z1: number, h0: number, h1: number): Pt[] => receding(P, iX, Z0, Z1, h0, h1);
    const innDoor = fi(-3.5, -2.95, 0, 1.3);
    const innSign = fi(-3.62, -2.83, 1.42, 1.7);
    const innWin: Pt[][] = [fi(-4.06, -3.7, 0.62, 1.26), fi(-2.83, -2.47, 0.62, 1.26), fi(-4.06, -3.7, 1.9, 2.5), fi(-3.42, -3.06, 1.9, 2.5), fi(-2.83, -2.47, 1.9, 2.5), si(9.6, 10.6, 0.62, 1.26), si(9.2, 9.9, 3, 3.5)];
    const innLit = [false, true, false, false, true, false, false];
    // Its lamp, lit early, on an iron arm at the corner; and what it throws on the wall and on the flags.
    const lampAt: Pt = [276, 226];
    st.light(glow(r, lampAt, 48, 0.95));
    st.light(oval(290, 486, 84, 22, 12));

    // ---- the tenements of Charlottenstrasse: a front that faces us, cut off by the page.
    const tZ = 8.2;
    const tZ2 = 9.4;
    const tX = 2.66;
    const tA = P(tX, 0, tZ);
    const tC = P(tX, 0, tZ2);
    const tenFront: Pt[] = [[tA[0], -12], [1012, -12], [1012, tA[1]], tA];
    const tenSide: Pt[] = [[tC[0], -12], [tA[0], -12], tA, tC];
    const ft = (X0: number, X1: number, h0: number, h1: number): Pt[] => facing(P, tZ, X0, X1, h0, h1);
    const sT = (Z0: number, Z1: number, h0: number, h1: number): Pt[] => receding(P, tX, Z1, Z0, h0, h1);
    const houseDoor = ft(3.12, 3.92, 0, 1.55);
    const tenWin: Pt[][] = [ft(2.76, 3.02, 0.72, 1.4), ft(4.1, 4.46, 0.72, 1.4)];
    for (const [h0, h1] of [[2.1, 2.95], [3.55, 4.4]] as const) for (const [a, b] of [[2.82, 3.2], [3.34, 3.72], [3.86, 4.24]] as const) tenWin.push(ft(a, b, h0, h1));
    for (const [h0, h1] of [[0.72, 1.4], [2.1, 2.95], [3.55, 4.4]] as const) tenWin.push(sT(8.5, 9.1, h0, h1));
    const tenLit = (i: number): boolean => i === 3 || i === 8;

    // ---- the hill, the Castle on it, the road that goes up and does not arrive.
    const hillTop: Pt[] = [[392, 262], [420, 244], [446, 216], [470, 188], [494, 166], [518, 146], [540, 130], [560, 119], [590, 112], [640, 110], [680, 113], [708, 124], [736, 142], [762, 166], [790, 196], [812, 224]];
    const hill: Pt[] = [...hillTop, [812, 264], [392, 264]];
    const flank: Pt[] = [[612, 110], [680, 113], [708, 124], [736, 142], [762, 166], [790, 196], [812, 224], [812, 264], [700, 264], [650, 200]];
    const castle: Pt[] = [[490, 118], [494, 90], [526, 70], [560, 70], [586, 80], [586, 38], [598, 19], [610, 38], [610, 58], [654, 58], [658, 78], [688, 78], [692, 118]];
    // Mist: over the left of the Castle, across the flank where the road is lost, and along the river at the hill's foot.
    st.light([[460, 138], [488, 104], [530, 86], [576, 78], [583, 96], [554, 113], [520, 127], [490, 148]]);
    st.light([[636, 151], [700, 140], [760, 148], [806, 172], [806, 184], [752, 165], [700, 157], [648, 165]]);
    st.light([[398, 264], [452, 247], [520, 240], [596, 246], [652, 264]]);
    const roadLine = smooth([[752, 262], [700, 246], [650, 230], [694, 211], [732, 196], [700, 178], [664, 166], [690, 152]], 3);
    const road = ribbon(roadLine, 17, 5);

    // ---- the river, the meadow with the fair on it, the roofs going down.
    const river: Pt[] = [[iD[0], 262], [tC[0], 262], [tC[0], 280], [640, 281], [520, 285], [462, 293], [iD[0], 293]];
    const tentBase = 336;
    const tentEave = 304;
    const peaks: readonly [Pt, Pt] = [[538, 252], [602, 252]];
    const tent: Pt[] = [[472, tentBase], [472, tentEave], peaks[0], [570, 264], peaks[1], [668, tentEave], [668, tentBase]];
    st.light(glow(r, [570, 298], 112, 0.5));
    const edgeY = P(0, 0, iZ2)[1];
    const capY = P(0, 0.25, iZ2)[1];
    interface Roof {
      plane: Pt[];
      wall: Pt[];
      gable: boolean;
      chimney: Pt[] | null;
      dormer: Pt[] | null;
    }
    const roofs: Roof[] = [];
    const rr = r.fork('roofs');
    const row = (x0: number, x1: number, ridge: number, h: number, wall: number, wMin: number, wMax: number, dormers: boolean): void => {
      let x = x0 + rr.range(0, 5);
      while (x < x1 - wMin * 0.6) {
        const w = Math.min(rr.range(wMin, wMax), x1 - x);
        const yr = ridge + rr.range(-2.5, 2.5);
        const eave = Math.min(yr + h, capY);
        const gable = rr.chance(0.24);
        const plane: Pt[] = gable ? [[x, eave], [x + w / 2, yr - h * 0.2], [x + w, eave]] : [[x + 2.5, yr], [x + w - 2.5, yr], [x + w, eave], [x, eave]];
        const foot = Math.min(eave + wall, capY);
        const wl: Pt[] = foot > eave + 1 ? [[x + 1, eave], [x + w - 1, eave], [x + w - 1, foot], [x + 1, foot]] : [];
        const cx = x + w * rr.range(0.2, 0.75);
        const cw = Math.max(3, w * 0.09);
        const chimney: Pt[] | null = !gable && rr.chance(0.7) ? [[cx, yr - h * 0.42], [cx + cw, yr - h * 0.42], [cx + cw, yr + 1], [cx, yr + 1]] : null;
        const dx = x + w * rr.range(0.3, 0.6);
        const dormer: Pt[] | null = dormers && !gable && rr.chance(0.6) ? [[dx, yr + h * 0.3], [dx + 9, yr + h * 0.3], [dx + 9, yr + h * 0.72], [dx, yr + h * 0.72]] : null;
        roofs.push({ plane, wall: wl, gable, chimney, dormer });
        x += w + rr.range(1.5, 4);
      }
    };
    row(326, 462, 302, 9, 5, 22, 34, false);
    row(325, 470, 319, 14, 6, 38, 54, false);
    row(325, 752, 344, 20, 0, 64, 92, true);
    const slope: Pt[] = [[iD[0], 293], [462, 293], [472, 338], [tC[0], 338], [tC[0], capY], [iD[0], capY]];

    // ---- the square.
    const ground: Pt[] = [[-12, iA[1]], iA, iC, [tC[0], edgeY], tC, tA, [1012, tA[1]], [1012, 612], [-12, 612]];
    const hoard: Pt[] = [P(0.28, 0.95, 6.4), P(2.35, 0.95, 9), P(2.35, 0, 9), P(0.28, 0, 6.4)];

    st.wall(() => {
      const g = band(st);
      const castleHole = grow(castle, 2 + g);
      // The sky: the light is behind the hill. A few long strokes high up, and bare paper down to the horizon.
      const sky: Pt[] = [[-12, -12], [tC[0], -12], [tC[0], 266], [iD[0], 266], iD, iTop, [-12, iTop[1]]];
      surface(st, sky, { day: 0.13, dark: 0.9, red: true, angle: -7, len: 150, holes: [hill, castleHole], fade: [[500, -10], [500, 176]] });
      // The hill dark against it, its right flank darker still.
      surface(st, hill, { day: 0.5, dark: 0.86, angle: -36, holes: [castleHole, grow(road.poly, 1), tent], len: 80 });
      surface(st, flank, { day: 0.36, dark: 0, angle: -74, holes: [castleHole, grow(road.poly, 1)], len: 60 });
      const brow: Pt[][] = [[[394, 261], [420, 244], [446, 216], [470, 188], [494, 166], [518, 146], [540, 130], [556, 121]], [[692, 117], [708, 124], [736, 142], [760, 164]]];
      if (court) rub(st, brow, 2);
      else for (const b of brow) pen.curve(b, false, { passes: 2, w: WIDTH.line, wob: 1.3 });

      // The Castle: a huddle of low buildings and one round tower, the left of it lost in the mist.
      const block = (x0: number, x1: number, eave: number, ridge: number, base: number, faint: boolean): void => {
        const roofQ: Pt[] = [[x0 - 2, eave], [x0 + 5, ridge], [x1 - 5, ridge], [x1 + 2, eave]];
        if (faint) {
          pen.poly(roofQ, false, { passes: 1, w: WIDTH.fine, o: 0.7 });
          pen.line([x1, eave], [x1, base - 4], { passes: 1, w: WIDTH.fine, o: 0.7 });
          return;
        }
        st.shade(roofQ, 0.7, { angle: -58 });
        pen.poly(roofQ, true, { passes: 2, w: WIDTH.line });
        pen.poly([[x0, eave], [x0, base], [x1, base], [x1, eave]], false, { passes: 2, w: WIDTH.line });
        for (let k = 0; k < 3; k++) pen.specks(lerp(x0 + 7, x1 - 7, k / 2), lerp(eave, base, 0.5), 0.8, 2, { w: WIDTH.bold });
      };
      block(494, 528, 92, 82, 114, true);
      block(524, 560, 84, 72, 112, true);
      block(556, 586, 92, 82, 111, false);
      block(610, 654, 76, 60, 111, false);
      block(650, 688, 90, 80, 113, false);
      const tower: Pt[] = [[586, 111], [586, 44], [584, 38], [612, 38], [610, 44], [610, 111]];
      st.shade([[599, 44], [610, 44], [610, 111], [599, 111]], 0.5, { angle: -80 });
      pen.poly(tower, false, { passes: 3, w: WIDTH.line });
      st.shade([[583, 38], [598, 20], [613, 38]], 0.78, { angle: -50 });
      pen.poly([[583, 38], [598, 20], [613, 38]], true, { passes: 2, w: WIDTH.line });
      pen.specks(594, 56, 0.6, 2, { w: WIDTH.bold });
      pen.specks(601, 80, 0.6, 2, { w: WIDTH.bold });
      // One more, lower down, as if it had only just climbed so far; and the wall they stand behind.
      st.clear(rect(566, 97, 50, 25));
      block(568, 614, 106, 97, 121, false);
      pen.line([620, 115], [696, 117], { passes: 2, w: WIDTH.line });
      // Wisps where the mist lies.
      if (!court) {
        for (const w of [[[466, 131], [496, 122], [532, 124], [568, 114]], [[482, 104], [516, 96], [550, 99]], [[640, 158], [700, 149], [762, 157], [800, 176]], [[660, 166], [716, 160], [770, 170]], [[404, 258], [456, 246], [522, 241], [590, 247], [644, 260]]] as Pt[][]) {
          pen.curve(w, false, { passes: 1, w: WIDTH.fine, o: 0.7, wob: 1.6 });
        }
      }
      // Crows about the tower.
      const crows: Pt[][] = [];
      for (const [x, y, w] of [[560, 52, 6], [572, 33, 7], [626, 34, 7], [638, 20, 6], [648, 46, 7], [668, 32, 6], [542, 40, 5], [680, 52, 5]] as const) crows.push([[x - w, y - 2], [x - w * 0.3, y - 3.6], [x, y], [x + w * 0.4, y - 3.8], [x + w, y - 1.5]]);
      if (court) rub(st, crows, 2);
      else for (const c of crows) pen.poly(c, false, { passes: 2, w: WIDTH.line, over: 0 });

      // The road: white, rolled, a lamp every hundred paces, and lost in the mist before it is there.
      if (!court) {
        pen.poly(road.left, false, { passes: 2, w: WIDTH.line });
        pen.poly(road.right, false, { passes: 2, w: WIDTH.line });
      }
      for (let i = 2; i < road.left.length - 2; i += 4) {
        const p = road.left[i] as Pt;
        if (!court) pen.line(p, [p[0], p[1] - 7], { passes: 1, w: WIDTH.fine, over: 0 });
        flame(st, [p[0], p[1] - 9], 4.6);
      }

      // The town at the foot of the hill, over the river.
      const rt = r.fork('far');
      for (let x = 672; x < 748; x += rt.range(15, 24)) {
        const y = 261 + rt.range(-1.5, 1.5);
        const w = rt.range(10, 16);
        const q: Pt[] = [[x, y - 5], [x + w * 0.3, y - 11], [x + w, y - 11], [x + w, y - 5]];
        st.shade(q, 0.7, { angle: -50 });
        pen.poly([[x, y], [x, y - 5], [x + w * 0.3, y - 11], [x + w, y - 11], [x + w, y]], false, { passes: 1, w: WIDTH.fine });
      }
      // The river takes the last of the light.
      surface(st, river, { day: 0, dark: 0.22, angle: 2 });
      pen.line([iD[0] + 2, 262], [470, 262], { passes: 2, w: WIDTH.line, wob: 1.2 });
      pen.line([664, 262], [tC[0], 262], { passes: 2, w: WIDTH.line, wob: 1.2 });
      for (let i = 0; i < 9; i++) {
        const x = rt.range(330, 450);
        const y = rt.range(267, 281);
        pen.line([x, y], [x + rt.range(14, 34), y + rt.range(-0.6, 0.6)], { passes: 1, w: WIDTH.fine, o: 0.7, over: 0 });
      }

      // The quay: two hulls lying under the roofs, their masts and yards against the sky, a steamer's funnel.
      const hulls: Pt[][] = [[[326, 283], [396, 283], [405, 289], [397, 296], [326, 296]], [[410, 285], [454, 285], [449, 296], [413, 296]]];
      const funnel: Pt[] = [[427, 246], [440, 246], [441, 285], [426, 285]];
      pen.eraseAll([...hulls, funnel], g);
      for (const h of hulls) {
        pen.tone(h, 0.9, { angle: -6 });
        pen.poly(h, true, { passes: 1, w: WIDTH.line });
      }
      const stripe = sub(funnel, 0, 1, 0.16, 0.34);
      pen.tone(funnel, 0.86, { angle: -80, holes: [stripe] });
      pen.poly(funnel, true, { passes: 2, w: WIDTH.line });
      for (const [x, y, s] of [[447, 234, 8], [462, 224, 10], [482, 219, 9]] as const) pen.curve(oval(x, y, s * 1.3, s * 0.6, 8), true, { passes: 1, w: WIDTH.fine, o: 0.7, wob: 2 });
      const yards: [Pt, Pt][] = [[[356, 196], [401, 193]], [[352, 228], [405, 224]], [[332, 216], [364, 214]], [[330, 246], [366, 244]], [[399, 212], [426, 210]]];
      spars(st, [
        [[378, 284], [378, 146], WIDTH.heavy],
        [[348, 284], [348, 176], WIDTH.bold],
        [[412, 286], [412, 172], WIDTH.bold],
        ...yards.map(([a, b]): [Pt, Pt, number] => [a, b, WIDTH.bold]),
        [[412, 192], [436, 180]],
      ]);
      for (const [a, b] of yards) pen.scribble([[a[0] + 2, a[1] + 1], [b[0] - 2, b[1] + 1], [b[0] - 3, b[1] + 6.5], [a[0] + 3, a[1] + 6.5]], { gap: 1.6, angle: -80, w: WIDTH.line });
      trace(st, [[[378, 148], [352, 282]], [[378, 148], [402, 282]], [[348, 178], [331, 282]], [[412, 174], [432, 244]], [[378, 147], [392, 151], [378, 156]]], 1.1);

      // The meadow: the tent of the variety, its pennants, its strings of lamps.
      st.clear(tent);
      const seams = [472, 494, 516, 538, 560, 580, 602, 624, 646, 668];
      seams.forEach((x, i) => {
        if (i % 2 === 0 && i + 1 < seams.length && i !== 4) st.shade([[x, tentEave + 1], [seams[i + 1] as number, tentEave + 1], [seams[i + 1] as number, tentBase], [x, tentBase]], 0.55, { angle: -84 });
        if (i > 0 && i < 9) pen.line(peaks[i < 5 ? 0 : 1], [x, tentEave], { passes: 1, w: WIDTH.fine, over: 0 });
      });
      st.shade([peaks[0], [570, 264], peaks[1], [624, tentEave], [516, tentEave]], 0.2, { angle: -30 });
      pen.poly(tent, true, { passes: 2, w: WIDTH.line });
      const valance: Pt[] = [];
      for (let x = 472; x <= 668.5; x += 7) valance.push([x, tentEave + (valance.length % 2 === 0 ? 0 : 5)]);
      pen.poly(valance, false, { passes: 2, w: WIDTH.line });
      pen.tone([[562, 314], [578, 314], [579, tentBase], [561, tentBase]], 0.9, { angle: -80 });
      for (const [x, y] of peaks) {
        pen.line([x, y + 1], [x, y - 25], { passes: 2, w: WIDTH.line, over: 0 });
        const flag: Pt[] = [[x, y - 25], [x + 19, y - 20], [x, y - 14]];
        pen.scribble(flag, { gap: 1.6, angle: -70, w: WIDTH.line });
        pen.poly(flag, true, { passes: 1, w: WIDTH.fine });
      }
      // Two wagons beside it.
      for (const x of [680, 704]) {
        pen.poly([[x, 334], [x, 320], [x + 19, 319], [x + 19, 334]], true, { passes: 2, w: WIDTH.fine });
        st.shade([[x, 320], [x + 19, 319], [x + 17, 314], [x + 2, 315]], 0.7, { angle: -40 });
      }
      for (const [a, b] of [[[538, 238], [460, 298]], [[602, 238], [722, 294]]] as const) {
        const sag = hanging(a as Pt, b as Pt, 6);
        const pts: Pt[] = [];
        for (let i = 0; i <= 8; i++) pts.push(sag(i / 8));
        pen.curve(pts, false, { passes: 1, w: WIDTH.fine, over: 0 });
        pen.line(b as Pt, [b[0], b[1] + 34], { passes: 2, w: WIDTH.line, over: 0 });
        for (let i = 1; i <= 6; i++) {
          const p = sag(i / 7);
          flame(st, [p[0], p[1] + 4], 7.5);
        }
      }

      // The roofs, going down to the river: dark slates, pale walls.
      const shapes = roofs.flatMap((f) => [f.plane, f.wall]).filter((q) => q.length >= 3);
      surface(st, slope, { day: 0, dark: 0.84, angle: -48, holes: [...shapes.map((q) => grow(q, 1.6)), grow(tent, 3)] });
      for (const f of roofs) {
        if (f.gable) {
          pen.poly(f.plane, false, { passes: 3, w: WIDTH.line });
          const c = mix(f.plane[0] as Pt, f.plane[2] as Pt, 0.5);
          pen.specks(c[0], c[1] - 4, 0.7, 2, { w: WIDTH.bold });
        } else {
          st.shade(f.plane, 0.7, { angle: -58, wob: 1.2, holes: f.dormer ? [f.dormer] : [] });
          pen.poly(f.plane, true, { passes: 1, w: WIDTH.line });
          if (f.dormer) {
            pen.poly(f.dormer, true, { passes: 2, w: WIDTH.fine });
            pen.specks((f.dormer[0] as Pt)[0] + 4.5, (f.dormer[0] as Pt)[1] + 5, 0.8, 2, { w: WIDTH.bold });
          }
        }
        if (f.chimney) st.shade(f.chimney, 0.9, { angle: -80 });
        if (f.wall.length >= 3) {
          pen.poly([f.wall[1] as Pt, f.wall[2] as Pt, f.wall[3] as Pt, f.wall[0] as Pt], false, { passes: 1, w: WIDTH.fine });
          const m = mix(f.wall[0] as Pt, f.wall[2] as Pt, 0.5);
          pen.specks(m[0] - 5, m[1], 0.5, 1, { w: WIDTH.line });
          pen.specks(m[0] + 6, m[1], 0.5, 1, { w: WIDTH.line });
        }
      }
      // Supper is on: two chimneys smoke.
      for (const [x, y] of [[452, 322], [606, 338]] as const) pen.curve([[x, y], [x + 3, y - 9], [x - 2, y - 17], [x + 5, y - 27]], false, { passes: 1, w: WIDTH.fine, o: 0.7 });

      // The square: flags, the parapet over which the town is seen, the long shadows the houses throw toward us.
      surface(st, ground, { day: 0.08, dark: 0.8, angle: 3, len: 90, fade: [[500, 600], [500, 400]] });
      surface(st, [iA, iC, [436, edgeY], [384, 440], [306, 528], [236, 612], [-12, 612], [-12, iA[1]]], { day: 0.27, dark: 0, angle: 10, len: 90 });
      surface(st, [tA, [tC[0], tC[1] + 8], [744, 470], [806, 520], [1012, 548], [1012, tA[1]]], { day: 0.22, dark: 0, angle: 10, len: 90 });
      const joints: Pt[][] = [];
      for (let X = -4.25; X < 5.6; X += 0.85) {
        const zFar = X < iX ? iZ : X > tX ? tZ : iZ2;
        const zNear = Math.max(4.37, (900 * Math.abs(X)) / 512);
        if (zNear < zFar - 0.4) joints.push([P(X, 0, zFar), P(X, 0, zNear)]);
      }
      for (const Z of [4.8, 5.4, 6.2, 7.2, 8.6, 10]) {
        const x0 = Z < iZ ? -6 : P(iX, 0, Z)[0];
        const x1 = Z < tZ ? 1006 : Z < tZ2 ? P(tX, 0, Z)[0] : tC[0];
        const y = P(0, 0, Z)[1];
        joints.push([[x0, y], [x1, y]]);
      }
      trace(st, joints, 1.2);
      // The parapet: a pale coping, and its face turned from the light.
      const cap: Pt[] = [[iC[0], capY - 3], [tC[0], capY - 3], [tC[0], capY + 4], [iC[0], capY + 4]];
      const wallQ: Pt[] = [[iC[0], capY + 4], [tC[0], capY + 4], [tC[0], edgeY], [iC[0], edgeY]];
      pen.eraseAll([cap, wallQ]);
      if (court) pen.tone(wallQ, 0.8, { angle: -80 });
      else pen.tone(wallQ, 0.34, { angle: -80 });
      pen.poly(cap, true, { passes: 2, w: WIDTH.line });
      pen.line(wallQ[3] as Pt, wallQ[2] as Pt, { passes: 2, w: WIDTH.line });
      for (let x = iC[0] + 34; x < tC[0] - 10; x += 52) pen.line([x, capY - 3], [x, capY + 4], { passes: 1, w: WIDTH.fine, over: 0 });

      // The inn.
      pen.eraseAll([innRoof, innFront, innSide]);
      surface(st, innRoof, { day: 0.6, dark: 0.93, angle: -30 });
      surface(st, innFront, { day: 0.3, dark: 0.9, angle: -58 });
      surface(st, innSide, { day: 0.52, dark: 0.92, angle: -74 });
      trace(st, [[[-12, iB[1] + 2], [iB[0] + 7, iB[1] + 2]], [iB, iA], [iB, iTop, iD], [iD, iC]], 1.6, 1);
      if (!court) {
        pen.line([0, iB[1] + 2], [iB[0] + 7, iB[1] + 2], { passes: 3, w: WIDTH.bold });
        pen.line(iB, iA, { passes: 3, w: WIDTH.line });
        pen.line(iA, [0, iA[1]], { passes: 2, w: WIDTH.line });
        pen.line(iA, iC, { passes: 2, w: WIDTH.line });
      }
      windows(st, innWin, (i) => innLit[i] === true);
      // The door: two leaves with glass in them, a step, a board over it with the house's sign.
      const step: Pt[] = [[(innDoor[3] as Pt)[0] - 9, iA[1] - 2], [(innDoor[2] as Pt)[0] + 9, iA[1] - 2], [(innDoor[2] as Pt)[0] + 12, iA[1] + 8], [(innDoor[3] as Pt)[0] - 12, iA[1] + 8]];
      pen.eraseAll([grow(innDoor, 3), grow(innSign, 2), step], band(st));
      const panes = [sub(innDoor, 0.1, 0.44, 0.08, 0.5), sub(innDoor, 0.56, 0.9, 0.08, 0.5)];
      st.shade(innDoor, 0.6, { angle: -82, holes: panes });
      for (const q of panes) pen.hatch(grow(q, -1), { ink: 'gaslight', angle: -70, gap: 2.6, w: WIDTH.line, over: 0 });
      pen.poly(innDoor, true, { passes: 3, w: WIDTH.line });
      pen.line(at(innDoor, 0.5, 0), at(innDoor, 0.5, 1), { passes: 2, w: WIDTH.line, over: 0 });
      for (const q of panes) pen.poly(q, true, { passes: 1, w: WIDTH.fine });
      pen.poly(step, true, { passes: 2, w: WIDTH.line });
      pen.poly(innSign, true, { passes: 2, w: WIDTH.line });
      // The sign: a bridge of one arch, drawn by somebody who had seen one.
      pen.curve([at(innSign, 0.3, 0.86), at(innSign, 0.5, 0.2), at(innSign, 0.7, 0.86)], false, { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(at(innSign, 0.16, 0.36), at(innSign, 0.84, 0.36), { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(at(innSign, 0.16, 0.86), at(innSign, 0.84, 0.86), { passes: 1, w: WIDTH.fine, over: 0 });
      // The lamp on its arm.
      const [lx, ly] = lampAt;
      const lantern: Pt[] = [[lx - 10, ly + 18], [lx - 13, ly - 11], [lx, ly - 23], [lx + 13, ly - 11], [lx + 10, ly + 18]];
      spars(st, [
        [[iB[0], ly - 42], [lx + 4, ly - 38], WIDTH.bold],
        [[iB[0], ly - 12], [lx - 16, ly - 39]],
        [[lx, ly - 38], [lx, ly - 23]],
      ]);
      pen.poly(lantern, true, { passes: 3, w: WIDTH.line });
      pen.line([lx - 13, ly - 11], [lx + 13, ly - 11], { passes: 2, w: WIDTH.line, over: 0 });
      pen.line([lx - 12, ly + 18], [lx + 12, ly + 18], { passes: 3, w: WIDTH.bold, over: 0 });
      flame(st, [lx, ly + 3], 20);
      const rl = r.fork('rays');
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + rl.range(-0.2, 0.2);
        pen.line([lx + Math.cos(a) * 36, ly + Math.sin(a) * 34], [lx + Math.cos(a) * rl.range(48, 58), ly + Math.sin(a) * rl.range(45, 55)], { passes: 1, w: WIDTH.fine, ink: court ? 'red' : 'ink', o: 0.7 });
      }

      // The tenements: rows of windows, a string course, and one house door standing open.
      pen.eraseAll([tenFront, tenSide]);
      surface(st, tenFront, { day: 0.3, dark: 0.9, angle: -60 });
      surface(st, tenSide, { day: 0.5, dark: 0.92, angle: -78 });
      const courses: Pt[][] = [];
      for (const h of [1.8, 3.3]) courses.push([P(tX, h, tZ2), P(tX, h, tZ), [1006, P(0, h, tZ)[1]]]);
      trace(st, [...courses, [[tA[0], 14], tA], [[tC[0], 14], tC]], 1.5, 1);
      if (!court) {
        pen.line([tA[0], 14], tA, { passes: 3, w: WIDTH.line });
        pen.line(tA, [1000, tA[1]], { passes: 2, w: WIDTH.line });
        pen.line(tA, tC, { passes: 2, w: WIDTH.line });
        pen.line([tC[0], 14], tC, { passes: 2, w: WIDTH.line });
      }
      windows(st, tenWin, tenLit);
      // The door: a tall one of two leaves under a light, one leaf swung in, and the stair seen through it.
      const d2 = houseDoor[2] as Pt;
      const d3 = houseDoor[3] as Pt;
      const dStep: Pt[] = [[d3[0] - 9, tA[1] - 1], [d2[0] + 9, tA[1] - 1], [d2[0] + 13, tA[1] + 9], [d3[0] - 13, tA[1] + 9]];
      pen.eraseAll([grow(houseDoor, 6), dStep], band(st));
      const fan = sub(houseDoor, 0, 1, 0, 0.17);
      const open = sub(houseDoor, 0, 1, 0.17, 1);
      const o0 = open[0] as Pt;
      const o3 = open[3] as Pt;
      const leaf: Pt[] = [o0, [o0[0] + 17, o0[1] + 15], [o3[0] + 17, o3[1] - 12], o3];
      const shut = sub(open, 0.56, 1, 0, 1);
      const stairIn: Pt[][] = [0, 1, 2, 3].map((i) => rect(o0[0] + 22 + i * 3, o3[1] - 13 - i * 15, 26 - i * 4, 4));
      pen.tone(sub(open, 0, 0.56, 0, 1), 0.93, { angle: -80, holes: [leaf, ...stairIn] });
      pen.poly(grow(houseDoor, 5), true, { passes: 2, w: WIDTH.line });
      pen.poly(houseDoor, true, { passes: 2, w: WIDTH.line });
      pen.line(fan[3] as Pt, fan[2] as Pt, { passes: 2, w: WIDTH.line, over: 0 });
      for (const u of [0.25, 0.5, 0.75]) pen.line(at(fan, u, 0.1), at(fan, u, 1), { passes: 1, w: WIDTH.fine, over: 0 });
      st.shade(leaf, 0.32, { angle: -84 });
      pen.poly(leaf, true, { passes: 2, w: WIDTH.line });
      pen.poly(sub(leaf, 0.25, 0.8, 0.08, 0.45), true, { passes: 1, w: WIDTH.fine });
      pen.poly(sub(leaf, 0.25, 0.8, 0.55, 0.92), true, { passes: 1, w: WIDTH.fine });
      st.shade(shut, 0.5, { angle: -86 });
      pen.poly(shut, true, { passes: 2, w: WIDTH.line });
      pen.poly(sub(shut, 0.18, 0.82, 0.06, 0.45), true, { passes: 1, w: WIDTH.fine });
      pen.poly(sub(shut, 0.18, 0.82, 0.55, 0.94), true, { passes: 1, w: WIDTH.fine });
      pen.poly(dStep, true, { passes: 2, w: WIDTH.line });
    });

    // ---- the crowd the bridge lets out, by the hoarding, going off into Charlottenstrasse: backs, coats, hats.
    const walker = (x: number, y: number, hat: Stander['hat'], tall: number, tone: number, hem: number): void => {
      const e = (y - S_HY) / S_EYE;
      st.item(y, () => {
        // Trousers and boots under a coat, or only boots under a skirt.
        const top = y - e * hem - 3;
        const legs: Pt[][] = [];
        for (const side of [-1, 1]) {
          legs.push([[x + side * e * 0.012, top], [x + side * e * 0.092, top], [x + side * e * 0.08, y - 2], [x + side * e * 0.022, y - 2]]);
          legs.push([[x + side * e * 0.016, y - 4.5], [x + side * e * 0.1, y - 4.5], [x + side * e * 0.118, y + 1], [x + side * e * 0.016, y + 1]]);
        }
        pen.eraseAll(legs, band(st));
        for (const q of legs) pen.scribble(q, { gap: 1.5, angle: -82, w: WIDTH.line });
        crowdRow(st, [{ x, y, e, hat, back: true, tall }], { tone, foot: y - e * hem });
      });
    };
    walker(760, 449, 'bowler', 1.02, 0.6, 0.44);
    walker(791, 452, 'kerchief', 0.9, 0.5, 0.1);
    walker(822, 448, 'cap', 1, 0.7, 0.5);
    walker(742, 474, 'kerchief', 0.9, 0.56, 0.1);
    walker(775, 479, 'bowler', 1.03, 0.78, 0.44);
    walker(808, 471, 'none', 0.98, 0.66, 0.48);

    // ---- the hoarding: boards, bills pasted one over another, and one large white sheet.
    st.item((hoard[3] as Pt)[1], () => {
      const post = (u: number): Pt[] => {
        const top = at(hoard, u, 0);
        const foot = at(hoard, u, 1);
        return strip([top[0], top[1] - 10], foot, 7, 8);
      };
      const posts = [post(0), post(0.34), post(0.67), post(1)];
      if (!court) pen.tone([hoard[3] as Pt, hoard[2] as Pt, [(hoard[2] as Pt)[0] + 40, (hoard[2] as Pt)[1] + 7], [(hoard[3] as Pt)[0] + 64, (hoard[3] as Pt)[1] + 15]], 0.36, { angle: 6 });
      pen.eraseAll([hoard, ...posts], band(st));
      planks(st, hoard, 15, { tone: 0.4, w: WIDTH.fine });
      pen.poly(hoard, true, { passes: 2, w: WIDTH.line });
      for (const q of posts) st.face(q, 0.55, { angle: -84, passes: 2 });
      pen.line(at(hoard, 0, 0.05), at(hoard, 1, 0.05), { passes: 2, w: WIDTH.line, over: 0 });
      const placard = sub(hoard, 0.05, 0.41, 0.1, 0.72);
      const bills: Pt[][] = [sub(hoard, 0.45, 0.62, 0.09, 0.42), sub(hoard, 0.66, 0.82, 0.13, 0.46), sub(hoard, 0.85, 0.97, 0.19, 0.52), sub(hoard, 0.46, 0.6, 0.5, 0.86), sub(hoard, 0.7, 0.92, 0.58, 0.9), sub(hoard, 0.08, 0.3, 0.78, 0.95)];
      pen.eraseAll([placard, ...bills]);
      // The large white one: a heading and lines of print nobody can read from here.
      pen.poly(placard, true, { passes: 3, w: WIDTH.line });
      pen.line(at(placard, 0.14, 0.13), at(placard, 0.86, 0.13), { passes: 3, w: WIDTH.heavy, over: 0 });
      pen.line(at(placard, 0.26, 0.26), at(placard, 0.74, 0.26), { passes: 2, w: WIDTH.bold, over: 0 });
      for (let i = 0; i < 6; i++) pen.line(at(placard, 0.12, 0.42 + i * 0.09), at(placard, i === 5 ? 0.5 : 0.88, 0.42 + i * 0.09), { passes: 1, w: WIDTH.fine, over: 0, wob: 0.8 });
      bills.forEach((q, i) => {
        pen.poly(q, true, { passes: 1, w: WIDTH.line });
        if (i === 0) {
          // A rider.
          st.shade(sub(q, 0.2, 0.8, 0.12, 0.6), 0.7, { angle: -30 });
          pen.line(at(q, 0.15, 0.78), at(q, 0.85, 0.78), { passes: 2, w: WIDTH.line, over: 0 });
        } else if (i === 1) {
          // A man in a cage.
          for (let k = 1; k < 6; k++) pen.line(at(q, k / 6, 0.12), at(q, k / 6, 0.7), { passes: 1, w: WIDTH.fine, over: 0 });
          pen.line(at(q, 0.2, 0.85), at(q, 0.8, 0.85), { passes: 1, w: WIDTH.fine, over: 0 });
        } else if (i === 2 || i === 4) {
          st.shade(sub(q, 0.12, 0.88, 0.1, 0.5), 0.45, { angle: i === 2 ? -62 : -24 });
          pen.line(at(q, 0.15, 0.7), at(q, 0.85, 0.7), { passes: 1, w: WIDTH.fine, over: 0 });
        } else {
          for (let k = 0; k < 3; k++) pen.line(at(q, 0.14, 0.25 + k * 0.25), at(q, 0.86, 0.25 + k * 0.25), { passes: 1, w: WIDTH.fine, over: 0 });
        }
      });
    });
  },
};

// ================================================================ fair
//
// Inside the tent of the variety, from a step up at the way in: the ring with
// its painted curb and the horse in it, the gallery over the far side of it
// and the plank stair up, the passage to the animals with the cage in its
// mouth, and by the pay box a table under the placard.

const F_HY = 235;
const F_D = 800;
const F_EYE = 1.5;
const fP = viewFrom(480, F_HY, F_D, F_EYE);

const fair: Plate = {
  id: 'fair',
  anchors: {
    ring: spot(150, 490),
    gallery: spot(492, 182),
    cage: spot(740, 242),
    placard: spot(915, 148),
    in_ring: standing(fP, F_D, -0.8, 5.2),
    in_cage: standing(fP, F_D, 2.1, 6.75, 0.32),
    at_table: standing(fP, F_D, 2.28, 4),
    middle: standing(fP, F_D, 0.42, 3.95),
  },
  stand: { in_cage: { pose: 'sitting', facing: -1, order: 425.2 }, at_table: { pose: 'sitting', facing: -1 } },
  draw(st) {
    st.view({ vp: [480, F_HY], depth: F_D });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('fair');
    const court = st.court;
    const P = fP;
    /** The kit's furniture stands on a floor one eye-height below the eye: this is the grass in its terms. */
    const lift = 1 - F_EYE;
    const groundY = (Z: number): number => P(0, 0, Z)[1];

    // ---- the ring: sawdust under the lamp, a low curb round it.
    const rc: readonly [number, number] = [-1.25, 5.3];
    const R = 1.5;
    const CURB = 0.2;
    const ringPt = (a: number, rad: number, h: number): Pt => P(rc[0] + Math.cos(a) * rad, h, rc[1] + Math.sin(a) * rad);
    const arc = (a0: number, a1: number, rad: number, h: number, n = 16): Pt[] => {
      const out: Pt[] = [];
      for (let i = 0; i <= n; i++) out.push(ringPt(lerp(a0, a1, i / n), rad, h));
      return out;
    };
    const sawdust = arc(0, Math.PI * 2, R - 0.05, 0, 32).slice(0, 32);
    st.light(sawdust);

    // ---- the tent: the gallery's front, the canvas wall behind, the way through to the animals, the boards of the pay box.
    const gZ = 8.2;
    const wZ = 9.4;
    const gH = 1.75;
    const gX1 = 0.7;
    const plateY = P(0, 3.35, wZ)[1];
    const baseY = groundY(wZ);
    const gEnd = P(gX1, 0, gZ)[0];
    const deckY = P(0, gH, gZ)[1];
    const fasciaY = P(0, gH - 0.15, gZ)[1];
    const opening: Pt[] = [P(1.72, 3, wZ), P(3.8, 3, wZ), P(3.8, 0, wZ), P(1.72, 0, wZ)];
    const boothX = P(2, 0, 4.7)[0];
    const boothFoot = groundY(4.7);
    const booth: Pt[] = [[boothX, -12], [1012, -12], [1012, boothFoot], [boothX, boothFoot]];
    const underG: Pt[] = [[-12, fasciaY], [gEnd, fasciaY], [gEnd, groundY(gZ)], [-12, groundY(gZ)]];
    const wallR: Pt[] = [[gEnd, plateY], [boothX, plateY], [boothX, baseY], [gEnd, baseY]];
    const ground: Pt[] = [[-12, groundY(gZ)], [gEnd, groundY(gZ)], [gEnd, baseY], [boothX, baseY], [boothX, boothFoot], [1012, boothFoot], [1012, 612], [-12, 612]];
    const walkAt = (Z: number): [Pt, Pt] => {
      const t = (Z - 3) / 3.2;
      return [P(lerp(-0.05, 0.75, t), 0, Z), P(lerp(0.75, 1.5, t), 0, Z)];
    };
    const walk: Pt[] = [walkAt(6.2)[0], walkAt(6.2)[1], walkAt(3)[1], walkAt(3)[0]];
    // Two lamps: one high over the ring, one in the mouth of the passage.
    const lampA: Pt = [300, 68];
    const lampB: Pt = [716, 154];
    const poleFoot = P(0.42, 0, 6.6);
    const poleHead: Pt = [poleFoot[0] - 2, -40];

    st.wall(() => {
      // The canvas overhead, in breadths that run up to the head of the king pole: every other one a darker stripe.
      const seamX: number[] = [];
      for (let x = -150; x <= 1190; x += 112) seamX.push(x);
      const roofFoot = 136;
      if (court) surface(st, rect(-12, -12, 1024, roofFoot + 12), { day: 0, dark: 0.9, angle: -30, holes: [wallR, booth] });
      else {
        seamX.forEach((x, i) => {
          const next = seamX[i + 1];
          if (next !== undefined) surface(st, [poleHead, [next, roofFoot], [x, roofFoot]], { day: i % 2 === 0 ? 0.3 : 0.1, dark: 0, angle: i % 2 === 0 ? -34 : -22, holes: [wallR, booth], len: 90 });
        });
      }
      // The wall beyond the gallery's end, and the dark under the gallery.
      if (court) pen.hatch(grow(wallR, -3), { ink: 'red', angle: -62, gap: 4.2, w: WIDTH.line, holes: [...st.lights, opening], len: 220, over: 3 });
      surface(st, wallR, { day: 0.5, dark: 0.86, angle: -62, holes: [opening] });
      surface(st, underG, { day: 0.76, dark: 0.95, angle: -40 });
      surface(st, opening, { day: 0.9, dark: 0.97, angle: -82 });
      surface(st, ground, { day: 0.2, dark: 0.8, angle: 4, holes: [walk], len: 90 });
      // It darkens towards us, away from the lamps.
      surface(st, rect(-12, 520, 1024, 92), { day: 0.24, dark: 0, angle: -12, holes: [walk], len: 90, fade: [[500, 612], [500, 512]] });

      // Seams, and a scalloped edge where roof meets wall.
      const seams: Pt[][] = seamX.map((x) => [mix([x, roofFoot], poleHead, x > gEnd && x < boothX ? (roofFoot - plateY) / (roofFoot - poleHead[1]) : 0), mix([x, roofFoot], poleHead, (roofFoot - 14) / (roofFoot - poleHead[1]))]);
      const scallop: Pt[] = [];
      for (let x = gEnd + 4; x <= boothX; x += 30) scallop.push([x, plateY - 1], [x + 15, plateY + 8]);
      trace(st, [...seams, scallop, [[gEnd, plateY - 1], [boothX, plateY - 1]]], 1.5);
      // The flaps of the passage, drawn back to either side.
      const o0 = opening[0] as Pt;
      const o1 = opening[1] as Pt;
      const flapL: Pt[] = [o0, [o0[0] + 34, o0[1]], [o0[0] + 13, o0[1] + 80], [o0[0] + 9, baseY], [o0[0], baseY]];
      const flapR: Pt[] = [o1, [o1[0] - 30, o1[1]], [o1[0] - 11, o1[1] + 76], [o1[0] - 8, baseY], [o1[0], baseY]];
      pen.eraseAll([flapL, flapR], band(st));
      st.face(flapL, 0.26, { angle: -78, passes: 2 });
      st.face(flapR, 0.34, { angle: -78, passes: 2 });
      pen.curve([[o0[0] + 24, o0[1] + 4], [o0[0] + 11, o0[1] + 66], [o0[0] + 6, baseY - 30]], false, { passes: 1, w: WIDTH.fine });

      // Duckboards from the way in to the way through.
      st.clear(walk);
      pen.line(walk[0] as Pt, walk[3] as Pt, { passes: 2, w: WIDTH.line });
      pen.line(walk[1] as Pt, walk[2] as Pt, { passes: 2, w: WIDTH.line });
      let k = 0;
      for (let Z = 6.2; Z > 3.05; Z -= lerp(0.26, 0.2, k / 14)) {
        const [a, b] = walkAt(Z);
        pen.line(a, b, { passes: Z < 4.4 ? 2 : 1, w: Z < 4.4 ? WIDTH.line : WIDTH.fine, over: 0, wob: 1 });
        if (k % 2 === 0) {
          const [c, d] = walkAt(Z - 0.22);
          st.shade([a, b, d, c], 0.2, { angle: 2 });
        }
        k++;
      }
      // Trodden grass.
      if (!court) {
        const rg = r.fork('grass');
        for (let i = 0; i < 30; i++) {
          const x = rg.range(30, 970);
          const y = rg.range(420, 590);
          const z = (F_D * F_EYE) / (y - F_HY);
          const X = ((x - 480) * z) / F_D;
          if (Math.hypot(X - rc[0], z - rc[1]) < R + 0.25 || (x > 460 && x < 700) || (x > 780 && y < 560)) continue;
          const s = (y - F_HY) * 0.03;
          pen.line([x, y], [x + rg.range(-3, 3), y - s], { passes: 1, w: WIDTH.fine, over: 0 });
          pen.line([x + 3, y], [x + 3 + rg.range(-1, 4), y - s * 0.8], { passes: 1, w: WIDTH.fine, over: 0 });
        }
      }

      // Pennants on a line, swung from the pole to the pay box.
      const flags: Pt[][] = [];
      const lines: Pt[][] = [];
      for (const [end, sagBy, n] of [[[boothX + 4, 44], 9, 7], [[40, 22], 5, 11]] as const) {
        const sag = hanging([poleFoot[0], 16], [end[0], end[1]], sagBy);
        const pts: Pt[] = [];
        for (let i = 0; i <= 10; i++) pts.push(sag(i / 10));
        lines.push(pts);
        for (let i = 0; i < n; i++) {
          const p = sag((i + 0.7) / (n + 0.4));
          const q = sag((i + 0.7) / (n + 0.4) + 0.035);
          flags.push([p, q, [(p[0] + q[0]) / 2 + 1, (p[1] + q[1]) / 2 + 20]]);
        }
      }
      pen.eraseAll(flags, court ? 1.5 : 0);
      flags.forEach((f, i) => {
        if (i % 2 === 0) pen.scribble(f, { gap: 1.7, angle: -66, w: WIDTH.line });
        pen.poly(f, true, { passes: 1, w: WIDTH.fine });
      });
      trace(st, lines, 1.2, 1);
    });
    lamp(st, lampA, { kind: 'hanging', size: 32, halo: 48, from: 0 });
    lamp(st, lampB, { kind: 'hanging', size: 24, halo: 27, from: (opening[0] as Pt)[1] });

    // ---- the gallery: the cheapest seats, on trestles over the far side of the ring.
    st.item(groundY(gZ), () => {
      const re = r.fork('gallery');
      const sit = (X: number, Z: number, h: number, i: number): Stander => {
        const head = P(X, h, Z);
        const e = F_D / Z;
        return { x: head[0], y: head[1] + e * 1.07 - e * 0.058 * 1.2, e, hat: i % 3 === 1 ? 'bowler' : i % 5 === 3 ? 'cap' : 'none', beard: i % 4 === 2, bald: i % 7 === 5 };
      };
      const backRow: Stander[] = [];
      const frontRow: Stander[] = [];
      for (let i = 0; i < 9; i++) backRow.push(sit(-5.12 + i * 0.69 + re.range(-0.1, 0.1), 9, 2.95, i + 2));
      for (let i = 0; i < 10; i++) frontRow.push(sit(-4.8 + i * 0.585 + re.range(-0.09, 0.09), 8.5, 2.55, i));
      crowdRow(st, backRow, { tone: 0.8, foot: deckY });
      crowdRow(st, frontRow, { tone: 0.72, foot: deckY });
      // The rail in front of them, pale against their coats.
      const rails: Pt[][] = [[[-8, P(0, gH + 0.55, gZ)[1]], P(gX1, gH + 0.55, gZ)], [[-8, P(0, gH + 0.28, gZ)[1]], P(gX1, gH + 0.28, gZ)]];
      for (let X = -4.6; X <= gX1 + 0.01; X += 0.53) rails.push([P(X, gH, gZ), P(X, gH + 0.55, gZ)]);
      rub(st, rails, 1.8);
      // The floor of it, and the posts it stands on.
      const fascia: Pt[] = [[-12, deckY], [gEnd, deckY], [gEnd, fasciaY], [-12, fasciaY]];
      const posts: Pt[][] = [];
      for (const X of [-4.3, -2.7, -1.1, gX1 - 0.04]) posts.push(strip(P(X, gH - 0.15, gZ), P(X, 0, gZ), 6.5, 7.5));
      pen.eraseAll([fascia, ...posts], band(st));
      st.face(fascia, 0.26, { angle: -4, passes: 3 });
      for (const q of posts) st.face(q, 0.3, { angle: -84, passes: 2 });
      // Braces.
      trace(st, [-4.3, -2.7, -1.1].map((X) => [P(X, gH - 0.2, gZ), P(X + 0.45, gH - 0.65, gZ)]), 1.3, 1);
    });

    // ---- a steam organ's pipes, under the gallery.
    st.item(groundY(8) + 0.2, () => {
      const box = st.boxAt(-0.78, lift, 8, 1.05, 0.55, 0.4);
      const pipes: Pt[][] = [];
      const e = F_D / 8.1;
      [0.92, 0.78, 0.64, 0.52, 0.64, 0.78, 0.92].forEach((h, i) => {
        const a = P(-0.69 + i * 0.14, 0.55, 8.1);
        pipes.push(rect(a[0] - 5, a[1] - h * e, 10, h * e));
      });
      pen.eraseAll([box.hull, ...pipes], band(st));
      st.solid(box, 0.5, { keep: true });
      if (box.faces.front) {
        const f = box.faces.front;
        pen.poly(sub(f, 0.08, 0.92, 0.18, 0.82), true, { passes: 1, w: WIDTH.fine });
        pen.curve(oval(at(f, 0.5, 0.5)[0], at(f, 0.5, 0.5)[1], 9, 9, 9), true, { passes: 2, w: WIDTH.line });
      }
      for (const q of pipes) {
        st.shade(sub(q, 0.55, 1, 0, 1), 0.5, { angle: -84 });
        pen.poly(q, true, { passes: 2, w: WIDTH.line });
        pen.line(at(q, 0.1, 0.84), at(q, 0.9, 0.84), { passes: 2, w: WIDTH.line, over: 0 });
      }
    });

    // ---- the stair up to the gallery: one steep flight of plank and its rail.
    st.item(groundY(gZ) + 0.4, () => {
      const n = 9;
      const sX = 1.85;
      const run = (sX - gX1) / n;
      const rise = gH / n;
      const prof: Pt[] = [];
      for (let i = 0; i < n; i++) prof.push(P(sX - i * run, i * rise, gZ), P(sX - i * run, (i + 1) * rise, gZ));
      prof.push(P(gX1, gH, gZ));
      const body: Pt[] = [...prof, P(gX1, gH - 0.36, gZ), P(sX - 0.32, 0, gZ)];
      pen.eraseAll([body], band(st));
      st.shade(body, 0.22, { angle: -50 });
      pen.poly(prof, false, { passes: 3, w: WIDTH.line });
      pen.line(P(gX1, gH - 0.36, gZ), P(sX - 0.32, 0, gZ), { passes: 2, w: WIDTH.line });
      // Its handrail, and the trestle under the middle of it.
      spars(st, [
        [P(sX, 0.8, gZ), P(gX1, gH + 0.8, gZ), WIDTH.bold],
        [P(sX, 0, gZ), P(sX, 0.8, gZ)],
        [P((sX + gX1) / 2, gH / 2, gZ), P((sX + gX1) / 2, gH / 2 + 0.8, gZ)],
        [P(gX1, gH, gZ), P(gX1, gH + 0.8, gZ)],
        [P(gX1 + 0.42, 0, gZ), P(gX1 + 0.42, gH - 0.85, gZ)],
      ]);
    });

    // ---- the ring's curb beyond the sawdust, and the track the horse has worn.
    st.item(ringPt(Math.PI / 2, R, 0)[1], () => {
      const inner: Pt[] = [...arc(0, Math.PI, R, CURB), ...arc(Math.PI, 0, R, 0)];
      st.clear(inner);
      pen.scribble(inner, { angle: -80, gap: court ? 5 : 3.2, w: WIDTH.fine });
      pen.curve(arc(0, Math.PI, R, CURB), false, { passes: 3, w: WIDTH.line });
      pen.curve(arc(0, Math.PI, R, 0), false, { passes: 1, w: WIDTH.fine });
      const track = arc(0.2, Math.PI * 2 - 0.2, 1.05, 0, 34);
      for (let i = 0; i + 1 < track.length; i += 2) pen.line(track[i] as Pt, track[i + 1] as Pt, { passes: 1, w: WIDTH.fine, over: 0, o: 0.7 });
      const rs = r.fork('sawdust');
      for (let i = 0; i < 26; i++) {
        const p = ringPt(rs.range(0, Math.PI * 2), rs.range(0.2, 1.3), 0);
        pen.specks(p[0], p[1], 3, 2, { w: WIDTH.fine });
      }
    });

    // ---- the king pole.
    st.item(poleFoot[1], () => {
      const pole = strip(poleFoot, [poleHead[0], -12], 13, 9);
      st.clear(pole);
      st.face(pole, 0.55, { angle: -86, passes: 2 });
      for (const y of [96, 102, 300, 306]) pen.line([poleFoot[0] - 7, y], [poleFoot[0] + 7, y], { passes: 2, w: WIDTH.line, over: 0 });
      pen.line([poleFoot[0] - 15, poleFoot[1]], [poleFoot[0] + 15, poleFoot[1]], { passes: 3, w: WIDTH.bold });
    });

    // ---- the horse: a plain dapple-grey with a pad on its back, walking where the rider leads it.
    const hZ = 5.9;
    st.item(groundY(hZ), () => {
      const kk = (F_D / hZ) * 0.93;
      const x0 = 214;
      const gy = groundY(hZ);
      const H = (lx: number, ly: number): Pt => [x0 + lx * kk, gy - ly * kk];
      const body = smooth(
        [H(-0.54, 0.92), H(-0.48, 0.99), H(-0.38, 1.01), H(-0.2, 0.97), H(-0.04, 0.955), H(0.12, 1), H(0.22, 1.12), H(0.31, 1.25), H(0.39, 1.35), H(0.46, 1.41), H(0.52, 1.38), H(0.58, 1.3), H(0.65, 1.19), H(0.7, 1.1), H(0.7, 1.04), H(0.66, 1.01), H(0.61, 1.04), H(0.55, 1.1), H(0.5, 1.15), H(0.47, 1.14), H(0.45, 1.02), H(0.44, 0.9), H(0.45, 0.78), H(0.42, 0.66), H(0.3, 0.55), H(0.1, 0.5), H(-0.12, 0.51), H(-0.3, 0.57), H(-0.44, 0.62), H(-0.57, 0.72), H(-0.6, 0.84)],
        3,
        true,
      );
      const leg = (pts: readonly (readonly [number, number])[], w: readonly number[]): Pt[][] => {
        const out: Pt[][] = [];
        for (let i = 0; i + 1 < pts.length; i++) out.push(strip(H((pts[i] as readonly [number, number])[0], (pts[i] as readonly [number, number])[1]), H((pts[i + 1] as readonly [number, number])[0], (pts[i + 1] as readonly [number, number])[1]), kk * (w[i] as number), kk * (w[i + 1] as number)));
        return out;
      };
      const farLegs: Pt[][] = [...leg([[0.31, 0.62], [0.3, 0.32], [0.31, 0.05]], [0.11, 0.065, 0.055]), ...leg([[-0.34, 0.62], [-0.27, 0.34], [-0.19, 0.07]], [0.15, 0.075, 0.06])];
      const nearLegs: Pt[][] = [...leg([[0.38, 0.68], [0.5, 0.44], [0.44, 0.22]], [0.14, 0.075, 0.06]), ...leg([[-0.44, 0.68], [-0.54, 0.36], [-0.48, 0.05]], [0.22, 0.085, 0.065])];
      const hooves: Pt[][] = ([[0.315, 0], [-0.18, 0.02], [0.455, 0.14], [-0.47, 0]] as const).map(([x, y]) => [H(x - 0.04, y + 0.075), H(x + 0.045, y + 0.075), H(x + 0.07, y), H(x - 0.05, y)]);
      const tail: Pt[] = [H(-0.54, 0.92), H(-0.65, 0.9), H(-0.74, 0.66), H(-0.72, 0.34), H(-0.66, 0.17), H(-0.62, 0.3), H(-0.63, 0.6), H(-0.58, 0.8)];
      const mane: Pt[] = [H(0.12, 1.02), H(0.22, 1.14), H(0.31, 1.27), H(0.39, 1.37), H(0.46, 1.43), H(0.42, 1.29), H(0.33, 1.15), H(0.23, 1.02)];
      const pad: Pt[] = [H(-0.26, 0.975), H(0.06, 0.995), H(0.07, 0.9), H(-0.26, 0.88)];
      // Its shadow on the sawdust.
      pen.hatch(oval(x0 - 6, gy + 4, kk * 0.72, kk * 0.07, 12), { angle: 2, gap: 3, w: WIDTH.fine, len: 60 });
      pen.eraseAll([body, ...farLegs, ...nearLegs, ...hooves, tail], band(st));
      for (const q of farLegs) {
        st.shade(q, 0.5, { angle: -84 });
        pen.poly(q, true, { passes: 1, w: WIDTH.line });
      }
      st.shade([H(-0.5, 0.7), H(0.43, 0.7), H(0.42, 0.66), H(0.3, 0.55), H(0.1, 0.5), H(-0.12, 0.51), H(-0.3, 0.57), H(-0.44, 0.62)], 0.3, { angle: -30 });
      st.shade([H(0.45, 0.78), H(0.44, 0.9), H(0.45, 1.02), H(0.47, 1.14), H(0.4, 1.1), H(0.32, 0.86)], 0.26, { angle: -60 });
      pen.curve(body, true, { passes: 2, w: WIDTH.line });
      pen.eraseAll(nearLegs);
      for (const q of nearLegs) pen.poly(q, true, { passes: 2, w: WIDTH.line });
      for (const q of hooves) pen.scribble(q, { gap: 1.5, angle: -20, w: WIDTH.line });
      // Tail, mane, ears, and the plume the variety puts on it.
      pen.scribble(tail, { gap: 1.8, angle: -80, w: WIDTH.line });
      pen.scribble(mane, { gap: 1.7, angle: -24, w: WIDTH.line });
      pen.poly([H(0.44, 1.4), H(0.45, 1.51), H(0.5, 1.41)], false, { passes: 2, w: WIDTH.line, over: 0 });
      for (const [dx, dy] of [[-0.06, 0.2], [0, 0.24], [0.07, 0.2]] as const) pen.curve([H(0.48, 1.44), H(0.48 + dx * 0.4, 1.44 + dy * 0.7), H(0.48 + dx, 1.44 + dy)], false, { passes: 1, w: WIDTH.line, over: 0 });
      pen.specks(H(0.55, 1.28)[0], H(0.55, 1.28)[1], 0.7, 3, { w: WIDTH.bold });
      pen.specks(H(0.68, 1.08)[0], H(0.68, 1.08)[1], 0.5, 2, { w: WIDTH.line });
      // Bridle, a side rein, the pad the rider stands on and its girth.
      pen.line(H(0.48, 1.38), H(0.63, 1.08), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line(H(0.645, 1.2), H(0.59, 1.07), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.curve([H(0.64, 1.07), H(0.42, 0.93), H(0.08, 0.9)], false, { passes: 1, w: WIDTH.fine, over: 0 });
      st.shade(pad, 0.7, { angle: -70 });
      pen.poly(pad, true, { passes: 2, w: WIDTH.line });
      pen.line(H(-0.06, 0.89), H(-0.03, 0.505), { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(H(-0.12, 0.88), H(-0.09, 0.515), { passes: 1, w: WIDTH.fine, over: 0 });
      const rd = r.fork('horse');
      for (let i = 0; i < 6; i++) {
        const c = H(rd.range(-0.5, -0.3), rd.range(0.72, 0.93));
        pen.curve(oval(c[0], c[1], kk * 0.03, kk * 0.025, 6), true, { passes: 1, w: WIDTH.fine, o: 0.7 });
      }
    });

    // ---- a tub in the ring, such as the horse is taught to put its feet on. Whoever is in the ring stands before it;
    // and whoever the story seats there (the place forces no pose, so a look may) has it under him.
    const tubZ = 5.45;
    const tubH = 0.24;
    st.item(464, () => {
      const c = P(-0.838, 0, tubZ);
      const k = F_D / tubZ;
      const rx = 0.22 * k;
      const top = c[1] - tubH * k;
      const ryTop = (0.22 * F_D * (F_EYE - tubH)) / (tubZ * tubZ);
      const ryBase = (0.22 * F_D * F_EYE) / (tubZ * tubZ);
      /** A point of the rim, top or bottom: u runs from 0 at the left round the front to 1 at the right. */
      const rim = (u: number, base: boolean): Pt => [c[0] - rx * Math.cos(u * Math.PI), (base ? c[1] : top) + (base ? ryBase : ryTop) * Math.sin(u * Math.PI)];
      const along = (u0: number, u1: number, base: boolean, n = 8): Pt[] => {
        const out: Pt[] = [];
        for (let i = 0; i <= n; i++) out.push(rim(lerp(u0, u1, i / n), base));
        return out;
      };
      const lid = oval(c[0], top, rx, ryTop, 16);
      const side: Pt[] = [...along(0, 1, false), ...along(1, 0, true)];
      pen.hatch(oval(c[0] + 20, c[1] + 5, rx * 1.05, ryBase * 0.8, 10), { angle: 2, gap: 3, w: WIDTH.fine, len: 60 });
      pen.eraseAll([lid, side], band(st));
      // Painted in points, as such tubs are.
      const points = 6;
      for (let i = 0; i < points; i++) pen.scribble([rim((i + 0.5) / points, false), rim((i + 1) / points, true), rim(i / points, true)], { angle: -82, gap: court ? 2.6 : 2, w: WIDTH.fine });
      st.shade([...along(0.72, 1, false, 4), ...along(1, 0.72, true, 4)], 0.3, { angle: -70 });
      pen.curve(lid, true, { passes: 2, w: WIDTH.line });
      pen.curve(along(0, 1, true), false, { passes: 3, w: WIDTH.line });
      pen.line(rim(0, false), rim(0, true), { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(rim(1, false), rim(1, true), { passes: 2, w: WIDTH.line, over: 0 });
    });

    // ---- the cage: boards behind, straw, a clock; then whoever is in it; then the bars.
    const cX0 = 1.5;
    const cX1 = 2.6;
    const cZ0 = 6.3;
    const cZ1 = 7.1;
    const cF = 0.32;
    const cT = 1.8;
    const cFront = facing(P, cZ0, cX0, cX1, cF, cT);
    const cBack = facing(P, cZ1, cX0, cX1, cF, cT);
    const cSide = receding(P, cX0, cZ1, cZ0, cF, cT);
    const cFloor: Pt[] = [P(cX0, cF, cZ1), P(cX1, cF, cZ1), P(cX1, cF, cZ0), P(cX0, cF, cZ0)];
    st.item(425, () => {
      const under: Pt[] = [P(cX0 - 0.1, 0, cZ1), P(cX1 + 0.1, 0, cZ1), P(cX1 + 0.15, 0, cZ0 - 0.2), P(cX0 - 0.15, 0, cZ0 - 0.2)];
      pen.tone(under, court ? 0 : 0.6, { angle: 3 });
      pen.eraseAll([cFront, cSide, cFloor], band(st));
      st.shade(cBack, 0.16, { angle: -86 });
      for (let i = 1; i < 6; i++) pen.line(at(cBack, i / 6, 0), at(cBack, i / 6, 1), { passes: 1, w: WIDTH.fine, over: 0, o: 0.7 });
      pen.poly(cBack, true, { passes: 1, w: WIDTH.line });
      st.shade(cSide, 0.5, { angle: -80 });
      // The clock, the only furniture.
      const c = P(2.42, 1.42, cZ1);
      pen.curve(oval(c[0], c[1], 10, 10, 10), true, { passes: 2, w: WIDTH.line });
      pen.line(c, [c[0], c[1] - 7], { passes: 1, w: WIDTH.line, over: 0 });
      pen.line(c, [c[0] + 5, c[1] + 2], { passes: 1, w: WIDTH.line, over: 0 });
      // Straw: a truss of it to sit on, and the rest trodden flat.
      const seat = P(2.12, cF + 0.29, 6.75);
      const heap: Pt[] = [[seat[0] - 40, (cFront[3] as Pt)[1] - 6], [seat[0] - 30, seat[1] + 8], [seat[0] - 16, seat[1] + 1], [seat[0] + 18, seat[1] - 1], [seat[0] + 34, seat[1] + 9], [seat[0] + 44, (cFront[3] as Pt)[1] - 6]];
      pen.curve(heap, false, { passes: 2, w: WIDTH.fine, wob: 2.4 });
      const rs = r.fork('straw');
      for (let i = 0; i < 16; i++) {
        const t = rs.range(0.05, 0.95) * (heap.length - 1);
        const a = mix(heap[Math.floor(t)] as Pt, heap[Math.min(Math.floor(t) + 1, heap.length - 1)] as Pt, t - Math.floor(t));
        const l = rs.range(7, 15);
        const lean = rs.range(-0.9, 0.9);
        pen.line([a[0], a[1] + 3], [a[0] + Math.sin(lean) * l, a[1] - Math.cos(lean) * l], { passes: 1, w: WIDTH.fine, over: 0 });
      }
      for (let i = 0; i < 44; i++) {
        const u = rs.range(0.04, 0.96);
        const x = lerp((cFront[3] as Pt)[0], (cFront[2] as Pt)[0], u);
        const top = Math.abs(x - seat[0]) < 36 ? seat[1] + 4 : (cFloor[0] as Pt)[1];
        const y = rs.range(top + 2, (cFront[3] as Pt)[1]);
        const a = rs.range(-0.5, 0.5);
        const l = rs.range(6, 13);
        pen.line([x, y], [x + Math.cos(a) * l, y - Math.sin(a) * l * 0.6 - 2], { passes: 1, w: WIDTH.fine, over: 0, o: i % 3 === 0 ? 0.7 : 1 });
      }
    });
    st.item(426, () => {
      const roof = facing(P, cZ0, cX0 - 0.06, cX1 + 0.06, cT, cT + 0.13);
      const sill = facing(P, cZ0, cX0 - 0.06, cX1 + 0.06, cF - 0.12, cF);
      const wheels = [P(cX0 + 0.25, 0.15, cZ0), P(cX1 - 0.25, 0.15, cZ0)].map((c) => oval(c[0], c[1], 18, 18, 12));
      const tablet = rect((cFront[0] as Pt)[0] + 10, (cFront[0] as Pt)[1] + 15, 30, 36);
      pen.eraseAll([roof, sill, ...wheels, tablet], band(st));
      st.face(roof, 0.5, { angle: -6, passes: 3 });
      st.face(sill, 0.55, { angle: -6, passes: 3 });
      for (const w of wheels) {
        pen.curve(w, true, { passes: 3, w: WIDTH.line });
        const c = mix(w[0] as Pt, w[6] as Pt, 0.5);
        for (let i = 0; i < 4; i++) pen.line([c[0] + Math.cos(i * 0.79) * 16, c[1] + Math.sin(i * 0.79) * 16], [c[0] - Math.cos(i * 0.79) * 16, c[1] - Math.sin(i * 0.79) * 16], { passes: 1, w: WIDTH.fine, over: 0 });
      }
      // The bars.
      const n = 13;
      for (let i = 0; i <= n; i++) {
        const top = at(cFront, i / n, 0);
        const foot = at(cFront, i / n, 1);
        pen.line(top, foot, { passes: i === 0 || i === n ? 3 : 2, w: i === 0 || i === n ? WIDTH.bold : WIDTH.line, over: 0, wob: 1 });
      }
      for (const t of [0.35, 0.7]) pen.line(at(cSide, t, 0), at(cSide, t, 1), { passes: 1, w: WIDTH.line, over: 0 });
      pen.line(at(cFront, 0, 0.5), at(cFront, 1, 0.5), { passes: 2, w: WIDTH.line, over: 0 });
      // Straw comes through them, hangs over the sill and lies under the wagon.
      const rw = r.fork('wisps');
      for (let i = 0; i < 20; i++) {
        const a = at(cFront, rw.range(0.03, 0.97), i < 13 ? rw.range(0.92, 1) : 1.2);
        const l = rw.range(10, 19);
        const t = i < 13 ? rw.range(0.9, 1.5) : rw.range(-0.25, 0.25);
        pen.line(a, [a[0] + Math.cos(t) * l * (i % 2 === 0 ? 1 : -1), a[1] + Math.abs(Math.sin(t)) * l * (i < 13 ? 1 : 0.4)], { passes: 1, w: WIDTH.fine, over: 0 });
      }
      // The board on the bars that keeps the count of the days: nobody has changed it lately.
      const [tx, ty] = tablet[0] as Pt;
      pen.poly(tablet, true, { passes: 2, w: WIDTH.line });
      for (let i = 0; i < 4; i++) pen.line([tx + 6 + i * 5, ty + 6], [tx + 5.4 + i * 5, ty + 16], { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line([tx + 3, ty + 14], [tx + 25, ty + 8], { passes: 1, w: WIDTH.fine, over: 0 });
      for (let i = 0; i < 3; i++) pen.line([tx + 6 + i * 5, ty + 21], [tx + 5.4 + i * 5, ty + 31], { passes: 1, w: WIDTH.fine, over: 0 });
    });

    // ---- the pay box: a wall of boards with its hatch, and the placard on it.
    st.item(boothFoot, () => {
      const hatch = facing(P, 4.7, 2.3, 2.75, 0.75, 1.2);
      const sheet = facing(P, 4.7, 2.14, 2.98, 1.42, 2.6);
      const post = strip([boothX, -12], [boothX, boothFoot], 11, 12);
      st.clear(booth);
      planks(st, booth, 5, { tone: 0.4, w: WIDTH.line });
      pen.eraseAll([grow(hatch, 4), sheet, post], band(st));
      st.face(post, 0.55, { angle: -86, passes: 2 });
      pen.tone(hatch, 0.9, { angle: -70 });
      pen.poly(grow(hatch, 3.5), true, { passes: 2, w: WIDTH.line });
      const sill: Pt[] = [mix(hatch[3] as Pt, hatch[2] as Pt, -0.2), mix(hatch[3] as Pt, hatch[2] as Pt, 1.2)];
      pen.line([(sill[0] as Pt)[0], (sill[0] as Pt)[1] + 5], [(sill[1] as Pt)[0], (sill[1] as Pt)[1] + 5], { passes: 3, w: WIDTH.bold, over: 0 });
      // The placard: a printed form with a border. A line for the day, a line for the hour, a line for the place,
      // and nobody has filled in any of them.
      pen.poly(sheet, true, { passes: 3, w: WIDTH.line });
      pen.poly(sub(sheet, 0.055, 0.945, 0.04, 0.96), true, { passes: 1, w: WIDTH.fine });
      for (const [u, v] of [[0.028, 0.02], [0.972, 0.02], [0.028, 0.98], [0.972, 0.98]] as const) pen.specks(at(sheet, u, v)[0], at(sheet, u, v)[1], 0.6, 2, { w: WIDTH.bold });
      pen.line(at(sheet, 0.18, 0.14), at(sheet, 0.82, 0.14), { passes: 3, w: WIDTH.heavy, over: 0 });
      pen.line(at(sheet, 0.3, 0.24), at(sheet, 0.7, 0.24), { passes: 2, w: WIDTH.bold, over: 0 });
      for (let i = 0; i < 3; i++) {
        const v = 0.43 + i * 0.16;
        pen.line(at(sheet, 0.13, v), at(sheet, 0.29, v), { passes: 3, w: WIDTH.bold, over: 0 });
        pen.line(at(sheet, 0.34, v + 0.014), at(sheet, 0.87, v + 0.014), { passes: 1, w: WIDTH.fine, over: 0, wob: 0.7 });
      }
      pen.line(at(sheet, 0.32, 0.895), at(sheet, 0.68, 0.895), { passes: 1, w: WIDTH.fine, over: 0 });
    });
    // By the hatch a deal table with an inkwell on it and no chair behind it; but at its end a stool, since on one
    // evening of the year somebody sits there with a pen.
    st.item(groundY(4) - 2, () => {
      const seat = st.boxAt(2.12, lift + 0.255, 3.86, 0.32, 0.045, 0.28);
      const legs: Pt[][] = [];
      for (const [X, Z] of [[2.16, 4.1], [2.4, 4.1], [2.16, 3.9], [2.4, 3.9]] as const) legs.push(strip(P(X, 0.26, Z), P(X + (X < 2.28 ? -0.03 : 0.03), 0, Z), 5.5, 4.5));
      pen.eraseAll([seat.hull, ...legs], band(st));
      for (const q of legs) st.face(q, 0.6, { angle: -84, passes: 2 });
      st.solid(seat, 0.3, { keep: true, lw: WIDTH.line });
      pen.line(P(2.16, 0.1, 3.9), P(2.4, 0.1, 3.9), { passes: 2, w: WIDTH.line, over: 0 });
    });
    tableAt(st, 1.55, lift, 3.8, 0.6, 0.4, 0.47, groundY(3.8), 0.4, (top) => {
      const ink = top.c(0.66, 1, 0.5);
      st.shade(rect(ink[0] - 6, ink[1] - 12, 12, 12), 0.9, { angle: -70 });
      pen.line([ink[0] + 2, ink[1] - 10], [ink[0] + 14, ink[1] - 28], { passes: 2, w: WIDTH.fine, over: 0 });
    });

    // ---- the curb on our side of the ring: painted in panels, as such curbs are.
    st.item(ringPt(-Math.PI / 2, R, 0)[1], () => {
      const a0 = Math.PI * 0.94;
      const a1 = Math.PI * 2.06;
      const outer: Pt[] = [...arc(a0, a1, R + 0.07, CURB), ...arc(a1, a0, R + 0.07, 0)];
      const top: Pt[] = [...arc(a0, a1, R + 0.07, CURB), ...arc(a1, a0, R - 0.07, CURB)];
      pen.eraseAll([outer, top], band(st));
      const panels = 14;
      for (let i = 0; i < panels; i += 2) {
        const b0 = lerp(a0, a1, i / panels);
        const b1 = lerp(a0, a1, (i + 1) / panels);
        pen.scribble([...arc(b0, b1, R + 0.07, CURB - 0.02, 3), ...arc(b1, b0, R + 0.07, 0.02, 3)], { angle: -84, gap: court ? 4.4 : 2.8, w: WIDTH.fine });
      }
      pen.curve(arc(a0, a1, R + 0.07, CURB), false, { passes: 3, w: WIDTH.bold });
      pen.curve(arc(a0, a1, R - 0.07, CURB), false, { passes: 2, w: WIDTH.line });
      pen.curve(arc(a0, a1, R + 0.07, 0), false, { passes: 2, w: WIDTH.line });
      for (let i = 1; i < panels; i++) {
        const a = lerp(a0, a1, i / panels);
        pen.line(ringPt(a, R + 0.07, CURB), ringPt(a, R + 0.07, 0), { passes: 1, w: WIDTH.fine, over: 0 });
      }
    });
  },
};

// ================================================================ quay
//
// The landing stage at dusk, looked down on from the foot of the town: the old
// bark in the basin on the left with the bier on its deck, the steamer along
// the far edge with its gangway down, and over the water the hill with the
// Castle on it.

const Q_HY = 200;
const Q_D = 900;
const Q_EYE = 1.9;
const qP = viewFrom(400, Q_HY, Q_D, Q_EYE);

const quay: Plate = {
  id: 'quay',
  anchors: {
    bark: spot(372, 500),
    steamer: spot(836, 268),
    crate: spot(782, 508),
    steps: spot(890, 410),
    on_bier: standing(qP, Q_D, -1.8, 7.85),
    at_gangway: standing(qP, Q_D, 2.75, 9),
    by_crate: standing(qP, Q_D, 2.02, 5.05),
    middle: standing(qP, Q_D, 0.95, 5.05),
  },
  stand: { on_bier: { pose: 'lying', facing: -1, order: 432 }, by_crate: { pose: 'sitting', facing: -1 } },
  draw(st) {
    st.view({ vp: [400, Q_HY], depth: Q_D });
    st.lightSide = -1;
    const pen = st.pen;
    const r = st.rnd.fork('quay');
    const court = st.court;
    const P = qP;
    /** The kit's boxes stand on a floor one eye-height below the eye: this is the quay in their terms. */
    const lift = 1 - Q_EYE;

    // ---- the lie of the place: the quay's edge on the basin, its far edge, the wall under the coping.
    const XE = 0.7;
    const ZF = 11;
    const corner = P(XE, 0, ZF);
    const farY = corner[1];
    const zNear = (Q_D * Q_EYE) / (612 - Q_HY);
    const zWall = (Q_D * (Q_EYE + 0.9)) / (612 - Q_HY);
    const quayTop: Pt[] = [corner, [1012, farY], [1012, 612], P(XE, 0, zNear)];
    const wallFace: Pt[] = [corner, P(XE, 0, zNear), P(XE, -0.9, zWall), P(XE, -0.9, ZF)];
    const water: Pt[] = [[-12, Q_HY], [1012, Q_HY], [1012, farY], corner, P(XE, -0.9, ZF), P(XE, -0.9, zWall), [-12, 612]];
    const shore: Pt[] = [[-12, 178], [14, 164], [40, 146], [66, 130], [92, 116], [116, 108], [180, 104], [232, 107], [256, 114], [278, 128], [298, 146], [314, 164], [330, 182], [346, 191], [366, 190], [384, 195], [412, 191], [430, 194], [470, 195], [498, 191], [520, 194], [548, 197], [548, 202], [-12, 202]];
    const keep: Pt[] = [[110, 113], [110, 91], [117, 81], [135, 81], [140, 89], [140, 79], [147, 69], [161, 69], [166, 79], [166, 48], [165, 47], [176, 30], [187, 47], [186, 48], [186, 75], [193, 63], [219, 63], [226, 76], [226, 90], [231, 82], [245, 82], [252, 91], [252, 113]];

    // ---- the steamer, along the far edge.
    const S = (X: number, h: number): Pt => P(X, h, 11.4);
    const sheer: Pt[] = [S(1.75, 2.15), S(2.3, 2), S(3, 1.86), S(4, 1.74), S(5.2, 1.7), S(6.6, 1.7), S(7.8, 1.74)];
    const hullS: Pt[] = [...sheer, [1012, farY + 1], [S(2.02, 0)[0], farY + 1], S(1.95, 0.8), S(1.85, 1.6)];
    const house = facing(P, 11.6, 4.3, 6.4, 1.6, 2.85);
    const casing = facing(P, 11.6, 6.4, 7.75, 1.6, 2.4);
    const wheel = facing(P, 11.6, 4.75, 5.75, 2.85, 3.65);
    const fFoot = P(7.02, 2.4, 11.6);
    const fHead = P(7.15, 4.2, 11.6);
    const funnel: Pt[] = [[fHead[0] - 19, fHead[1]], [fHead[0] + 19, fHead[1]], [fFoot[0] + 22, fFoot[1]], [fFoot[0] - 22, fFoot[1]]];
    const lampS: Pt = [680, 168];
    st.light(glow(r, lampS, 36));
    // What that lamp throws on the quay, where the gangway comes down.
    st.light(glow(r, [700, 389], 150, 0.17));

    // ---- the bark, in the basin.
    const zc = 7.85;
    // Along the keel: where, half the beam there, and the height of the gunwale.
    const frames: readonly (readonly [number, number, number])[] = [[-4.4, 0.4, -0.08], [-3.9, 0.6, -0.22], [-3.2, 0.74, -0.32], [-2, 0.75, -0.36], [-1.2, 0.75, -0.33], [-0.5, 0.68, -0.24], [0, 0.5, -0.08], [0.3, 0.3, 0.08]];
    const stemHead = P(0.5, 0.22, zc);
    const stemTip = P(0.51, 0.42, zc);
    const stemFoot = P(0.38, -0.82, zc);
    const nearG = frames.map(([X, b, s]) => P(X, s, zc - b));
    const farG = frames.map(([X, b, s]) => P(X, s, zc + b));
    const nearW = frames.map(([X, b]) => P(X, -0.82, zc - b + 0.05));
    const deckFar = frames.map(([X, b]) => P(X, -0.5, zc + b - 0.05));
    const hullB: Pt[] = [...nearG, stemHead, stemFoot, ...[...nearW].reverse()];
    const inboard: Pt[] = [...farG, stemHead, ...[...nearG].reverse()];
    const mastFoot = P(-0.45, -0.5, zc);
    const mast = strip(mastFoot, [mastFoot[0] + 2, -12], 12.5, 8);
    const lampM: Pt = [mastFoot[0] + 22, 322];
    st.light(glow(r, lampM, 30));
    // Dusk: two bars of light left in the sky.
    st.light([[20, 30], [150, 19], [282, 26], [150, 35]]);
    st.light([[410, 152], [486, 145], [540, 150], [480, 157]]);

    st.wall(() => {
      const g = band(st);
      const sky = rect(-12, -12, 1024, Q_HY + 14);
      const skyHoles: Pt[][] = [grow(shore, court ? 3 : 0), grow(keep, court ? 3 : 0), hullS, grow(house, 2 + g), grow(wheel, 2 + g), grow(funnel, 2 + g)];
      // The Court's red under the night, laid thinner than the kit lays it: there is a great deal of sky.
      if (court) pen.hatch(grow(onPage(st, sky), -3), { ink: 'red', angle: -62, gap: 5, w: WIDTH.line, holes: [...st.lights, ...skyHoles], len: 320, over: 3 });
      surface(st, sky, { day: 0.29, dark: 0.9, angle: -18, holes: skyHoles, fade: [[500, 10], [500, 250]], len: 110 });
      // Darker overhead.
      surface(st, rect(-12, -12, 1024, 128), { day: 0.28, dark: 0, angle: -50, holes: skyHoles, fade: [[500, 0], [500, 128]], len: 90 });
      // The further shore and the hill, dark; and on it the Castle, pale against the sky: a huddle of low roofs and one tower.
      const lit: Pt[][] = [rect(372, 194, 3, 3), rect(446, 196, 3, 3), rect(508, 195, 3, 3)];
      pen.tone(shore, court ? 0.27 : 0.76, { angle: -40, holes: [...lit, grow(keep, 1), ...st.lights] });
      const block = (x0: number, x1: number, eave: number, ridge: number, base: number): void => {
        const roofQ: Pt[] = [[x0 - 2, eave], [x0 + 5, ridge], [x1 - 5, ridge], [x1 + 2, eave]];
        pen.scribble(roofQ, { angle: -58, gap: 1.8, w: WIDTH.line });
        pen.poly(roofQ, true, { passes: 1, w: WIDTH.line });
        pen.poly([[x0, eave], [x0, base], [x1, base], [x1, eave]], false, { passes: 2, w: WIDTH.line });
        for (let k = 0; k < 2; k++) pen.specks(lerp(x0 + 7, x1 - 7, k), lerp(eave, base, 0.5), 0.6, 2, { w: WIDTH.bold });
      };
      block(112, 140, 91, 82, 111);
      block(142, 166, 79, 70, 109);
      block(188, 224, 76, 64, 109);
      block(226, 250, 91, 83, 111);
      const cone: Pt[] = [[165, 48], [176, 31], [187, 48]];
      st.shade([[177, 51], [184, 51], [184, 109], [177, 109]], 0.5, { angle: -80 });
      pen.poly([[168, 109], [168, 51], [166, 48], [186, 48], [184, 51], [184, 109]], false, { passes: 2, w: WIDTH.line });
      pen.scribble(cone, { angle: -50, gap: 1.7, w: WIDTH.line });
      pen.poly(cone, true, { passes: 2, w: WIDTH.line });
      pen.specks(174, 62, 0.6, 2, { w: WIDTH.bold });
      // One more, lower down, and a light in it already.
      st.clear(rect(147, 88, 56, 27));
      block(149, 201, 98, 90, 114);
      flame(st, [176, 106], 5);
      // The water: lighter than the land, the shore and the hulls lying dark in it.
      const basin = onPage(st, water);
      if (court) pen.hatch(basin, { angle: 1, gap: 10.5, len: 130, skip: 0.22, wob: 1.3, w: WIDTH.fine, holes: [hullB, inboard, hullS, ...st.lights] });
      else surface(st, water, { day: 0.08, dark: 0, angle: 1, len: 70, holes: [hullB, inboard, hullS] });
      const lying: Pt[][] = [
        [[-12, 203], [330, 203], [296, 229], [36, 229]],
        [[-12, (nearW[2] as Pt)[1] + 1], nearW[3] as Pt, nearW[5] as Pt, stemFoot, [stemFoot[0] - 26, stemFoot[1] + 26], [(nearW[4] as Pt)[0], (nearW[4] as Pt)[1] + 24], [-12, (nearW[2] as Pt)[1] + 22]],
      ];
      for (const q of lying) {
        if (court) pen.scribble(q, { angle: 1, gap: 3.4, w: WIDTH.fine });
        else pen.hatch(q, { angle: 1, gap: 2.7, len: 46, skip: 0.22, w: WIDTH.fine });
      }

      // The quay: dark flags, a pale coping round the edge, the wall going down into the water.
      surface(st, quayTop, { day: 0.62, dark: 0.88, angle: -52 });
      pen.tone(wallFace, 0.92, { angle: -78 });
      const coping: Pt[][] = [
        [P(XE, 0, ZF), P(XE + 0.36, 0, ZF - 0.42), P(XE + 0.36, 0, zNear), P(XE, 0, zNear)],
        [P(XE, 0, ZF), [1012, farY], [1012, P(0, 0, ZF - 0.42)[1]], P(XE + 0.36, 0, ZF - 0.42)],
      ];
      pen.eraseAll(coping);
      const joints: Pt[][] = [];
      for (const X of [1.9, 2.9, 3.9, 5, 6.2]) joints.push([P(X, 0, ZF - 0.42), P(X, 0, Math.max(zNear, (Q_D * X) / 612))]);
      for (const Z of [4.75, 5.5, 6.5, 7.8, 9.2]) joints.push([P(XE + 0.36, 0, Z), [1010, P(0, 0, Z)[1]]]);
      joints.push([P(XE, -0.32, ZF), P(XE, -0.32, 4.8)], [P(XE, -0.62, ZF), P(XE, -0.62, 5.6)]);
      rub(st, joints, 1.5);
      for (const q of coping) {
        if (!court) st.shade(q, 0.2, { angle: -30 });
        pen.poly(q, true, { passes: 2, w: WIDTH.line });
      }
      for (const Z of [4.6, 5.2, 5.9, 6.7, 7.6, 8.6, 9.7]) pen.line(P(XE, 0, Z), P(XE + 0.36, 0, Z), { passes: 1, w: WIDTH.fine, over: 0 });
      for (let X = 1.5; X < 7.6; X += 0.75) pen.line(P(X, 0, ZF), P(X, 0, ZF - 0.42), { passes: 1, w: WIDTH.fine, over: 0 });
    });

    // ---- the steamer: black hull, white house, one funnel.
    st.item(farY - 0.5, () => {
      const g = band(st);
      pen.eraseAll([house, casing, wheel, funnel], g);
      // The house and the wheelhouse, their windows lit.
      const wins = [0.07, 0.26, 0.45, 0.64, 0.83].map((u) => sub(house, u, u + 0.11, 0.2, 0.52));
      const wwins = [0.1, 0.4, 0.7].map((u) => sub(wheel, u, u + 0.2, 0.2, 0.58));
      st.shade(sub(house, 0.5, 1, 0, 1), 0.2, { angle: -62, holes: [...wins, ...st.lights] });
      st.shade(casing, 0.4, { angle: -62 });
      st.shade(sub(wheel, 0.5, 1, 0, 1), 0.2, { angle: -62, holes: wwins });
      pen.poly(house, true, { passes: 2, w: WIDTH.line });
      pen.poly(casing, true, { passes: 2, w: WIDTH.line });
      pen.poly(wheel, true, { passes: 2, w: WIDTH.line });
      // Lit below, where they wait for the passengers; dark in the wheelhouse.
      for (const q of wins) pen.hatch(grow(q, -1), { ink: 'gaslight', angle: -70, gap: 2.6, w: WIDTH.line, over: 0 });
      for (const q of wwins) {
        if (court) pen.scribble(grow(q, -1), { angle: -64, gap: 3.4, w: WIDTH.fine });
        else pen.tone(grow(q, -1), 0.84, { angle: -64 });
      }
      for (const q of [...wins, ...wwins]) pen.poly(q, true, { passes: 2, w: WIDTH.line });
      pen.line([(house[0] as Pt)[0] - 16, (house[0] as Pt)[1]], [(house[1] as Pt)[0] + 14, (house[1] as Pt)[1]], { passes: 3, w: WIDTH.bold, over: 0 });
      pen.line([(wheel[0] as Pt)[0] - 6, (wheel[0] as Pt)[1]], [(wheel[1] as Pt)[0] + 6, (wheel[1] as Pt)[1]], { passes: 3, w: WIDTH.bold, over: 0 });
      // The funnel, with its band.
      const stripe = sub(funnel, 0, 1, 0.2, 0.34);
      st.shade(funnel, 0.86, { angle: -76, holes: [stripe] });
      pen.poly(funnel, true, { passes: 2, w: WIDTH.line });
      pen.poly(stripe, true, { passes: 1, w: WIDTH.fine });
      // The hull in front of them.
      pen.eraseAll([hullS], g);
      const ports = [598, 664, 730, 796, 862, 928, 994].map((x) => oval(x, S(0, 1)[1], 6, 6, 9));
      pen.tone(hullS, 0.9, { angle: -6, holes: [...ports.map((q) => grow(q, 1.5)), ...st.lights] });
      pen.curve(sheer, false, { passes: 3, w: WIDTH.bold });
      pen.poly([sheer[0] as Pt, S(1.85, 1.6), S(1.95, 0.8), [S(2.02, 0)[0], farY]], false, { passes: 3, w: WIDTH.line });
      for (const q of ports) pen.curve(q, true, { passes: 2, w: WIDTH.line });
      // A pale strake under the rail, and the anchor at the bow.
      const ax = S(2.28, 0)[0];
      const ay = S(0, 1.62)[1];
      rub(st, [sheer.map((p): Pt => [p[0] + 2, p[1] + 13]), [[ax, ay], [ax, ay + 24]], [[ax - 7, ay + 5], [ax + 7, ay + 5]], [[ax - 9, ay + 17], [ax, ay + 26], [ax + 9, ay + 17]]], 1.8);
      // Rails, the mast and its derrick, the bridge.
      const hTop = (house[0] as Pt)[1];
      const mX = S(2.78, 0)[0];
      const fine: [Pt, Pt, number?][] = [
        [S(2.78, 1.86), [mX + 3, -12], WIDTH.bold],
        [S(2.78, 2.1), [mX + 62, 112]],
        [S(1.78, 2.56), S(3.2, 2.24), WIDTH.fine],
        [[(house[0] as Pt)[0] - 16, hTop - 26], [(wheel[0] as Pt)[0] - 6, hTop - 26], WIDTH.fine],
        [[(wheel[1] as Pt)[0] + 6, hTop - 26], [(house[1] as Pt)[0] + 14, hTop - 26], WIDTH.fine],
        [[lampS[0], S(0, 1.76)[1]], [lampS[0], lampS[1] + 12]],
      ];
      for (const X of [1.8, 2.15, 2.5, 2.85, 3.2]) fine.push([S(X, lerp(2.14, 1.84, (X - 1.8) / 1.4)), S(X, lerp(2.56, 2.24, (X - 1.8) / 1.4)), WIDTH.fine]);
      for (const x of [(house[0] as Pt)[0] - 16, (house[0] as Pt)[0] + 12, (house[1] as Pt)[0] - 22, (house[1] as Pt)[0] + 14]) fine.push([[x, hTop], [x, hTop - 26], WIDTH.fine]);
      spars(st, fine);
      const mTop: Pt = [mX + 3, 6];
      trace(st, [[mTop, sheer[0] as Pt], [mTop, wheel[0] as Pt], [[mX + 62, 112], [mX + 52, 196]]], 1.1, 1);
      // Ventilators.
      const cowls: Pt[][] = [];
      for (const [x, y] of [[S(3.25, 0)[0], S(0, 1.9)[1]], [S(6.75, 0)[0] - 26, (casing[0] as Pt)[1]]] as const) cowls.push(oval(x - 3, y - 25, 9, 8, 9), rect(x - 3, y - 20, 7, 21));
      pen.eraseAll(cowls, g);
      cowls.forEach((q, i) => {
        if (i % 2 === 0) {
          st.shade(q, 0.8, { angle: -30 });
          pen.curve(q, true, { passes: 2, w: WIDTH.line });
        } else pen.poly([q[0] as Pt, q[3] as Pt, q[2] as Pt, q[1] as Pt], false, { passes: 2, w: WIDTH.line });
      });
      // Smoke, going nowhere.
      for (const [dx, y, s] of [[-8, 10, 13], [-34, 16, 16], [-68, 9, 14], [-98, 17, 11]] as const) pen.curve(oval(fHead[0] + dx, y, s * 1.3, s * 0.55, 8), true, { passes: 1, w: WIDTH.fine, o: 0.7, wob: 2.2 });
      // The lamp at the head of the gangway.
      const [lx, ly] = lampS;
      pen.poly([[lx - 6, ly + 11], [lx - 8, ly - 7], [lx, ly - 13], [lx + 8, ly - 7], [lx + 6, ly + 11]], true, { passes: 2, w: WIDTH.line });
      flame(st, [lx, ly + 2], 11);
    });
    st.item(farY + 11, () => {
      // A bollard at the corner.
      const b = P(1.2, 0, 10.3);
      const post: Pt[] = [[b[0] - 7, b[1]], [b[0] - 6, b[1] - 16], [b[0] - 9, b[1] - 20], [b[0] - 7, b[1] - 25], [b[0] + 7, b[1] - 25], [b[0] + 9, b[1] - 20], [b[0] + 6, b[1] - 16], [b[0] + 7, b[1]]];
      st.clear(post);
      st.face(post, 0.6, { angle: -80, passes: 2 });
    });
    const gTop = P(3.9, 1.62, 11.35);
    const gFoot = P(2.65, 0, 9.4);
    st.item(gFoot[1], () => {
      const wT = 21;
      const wF = 26;
      const board: Pt[] = [[gTop[0] - wT, gTop[1]], [gTop[0] + wT, gTop[1]], [gFoot[0] + wF, gFoot[1]], [gFoot[0] - wF, gFoot[1]]];
      st.clear(board);
      st.shade(board, 0.14, { angle: -30 });
      pen.poly(board, true, { passes: 2, w: WIDTH.line });
      for (let i = 1; i < 13; i++) pen.line(at(board, 0.04, i / 13), at(board, 0.96, i / 13), { passes: 1, w: WIDTH.fine, over: 0 });
      // Its rails: a rope through three stanchions on either side.
      const rails: Pt[][] = [];
      for (const u of [0, 1]) {
        const top = at(board, u, 0);
        const mid = at(board, u, 0.52);
        const foot = at(board, u, 1);
        const up = (p: Pt, d: number): Pt => [p[0], p[1] - d];
        rails.push([up(top, 44), up(mid, 47), up(foot, 56)], [top, up(top, 44)], [mid, up(mid, 47)], [foot, up(foot, 56)]);
      }
      rub(st, rails, 1.9);
    });

    // ---- a board at the foot of the gangway that gives the sailings: a heading and rules, nothing to be read from here.
    st.item(P(0, 0, 9.5)[1], () => {
      const foot = P(2.18, 0, 9.5);
      const board = facing(P, 9.5, 1.92, 2.44, 0.66, 1.08);
      const post = strip([foot[0], (board[3] as Pt)[1]], foot, 5, 6);
      pen.eraseAll([post, board], band(st));
      st.face(post, 0.6, { angle: -84, passes: 2 });
      pen.poly(board, true, { passes: 3, w: WIDTH.line });
      pen.line(at(board, 0.16, 0.22), at(board, 0.84, 0.22), { passes: 3, w: WIDTH.bold, over: 0 });
      for (let i = 0; i < 3; i++) pen.line(at(board, 0.14, 0.46 + i * 0.19), at(board, i === 2 ? 0.6 : 0.86, 0.46 + i * 0.19), { passes: 1, w: WIDTH.fine, over: 0 });
    });

    // ---- what the emigrants have brought: trunks, a bundle, a basket.
    st.item(P(0, 0, 8.9)[1], () => {
      const trunk = st.boxAt(3.05, lift, 9.3, 0.8, 0.45, 0.45);
      const small = st.boxAt(3.15, lift + 0.45, 9.36, 0.5, 0.26, 0.36);
      const tall = st.boxAt(4, lift, 9.15, 0.42, 0.56, 0.16);
      const sc = P(3.72, 0.19, 9);
      const sack = oval(sc[0], sc[1], 17, 17, 10);
      const b = P(2.98, 0, 8.9);
      const basket: Pt[] = [[b[0] - 14, b[1] - 18], [b[0] + 14, b[1] - 18], [b[0] + 11, b[1]], [b[0] - 11, b[1]]];
      pen.eraseAll([trunk.hull, small.hull, tall.hull, sack, grow(basket, 1)], band(st));
      st.solid(trunk, 0.46, { keep: true });
      st.solid(small, 0.3, { keep: true });
      st.solid(tall, 0.5, { keep: true });
      if (trunk.faces.front) for (const u of [0.25, 0.75]) pen.line(at(trunk.faces.front, u, 0), at(trunk.faces.front, u, 1), { passes: 2, w: WIDTH.line, over: 0 });
      if (tall.faces.front) pen.curve([at(tall.faces.front, 0.3, 0), at(tall.faces.front, 0.5, -0.2), at(tall.faces.front, 0.7, 0)], false, { passes: 2, w: WIDTH.line, over: 0 });
      st.shade(sack, 0.3, { angle: -30 });
      pen.curve(sack, true, { passes: 2, w: WIDTH.line });
      pen.poly([[sc[0] - 2, sc[1] - 16], [sc[0] + 5, sc[1] - 26], [sc[0] - 7, sc[1] - 25]], true, { passes: 1, w: WIDTH.line });
      st.shade(basket, 0.4, { angle: -20 });
      pen.poly(basket, true, { passes: 2, w: WIDTH.line });
      pen.curve([[b[0] - 12, b[1] - 18], [b[0], b[1] - 32], [b[0] + 12, b[1] - 18]], false, { passes: 2, w: WIDTH.line, over: 0 });
    });

    // ---- the bark: heavy, old, low in the water; the bier on its deck under the flowered cloth.
    st.item(430, () => {
      const g = band(st);
      const stem = strip(stemTip, stemFoot, 9, 7);
      const bT: Pt[] = [P(-2.55, 0, 8.15), P(-1.05, 0, 8.15), P(-1.05, 0, 7.55), P(-2.55, 0, 7.55)];
      const f0 = P(-2.55, -0.44, 7.55);
      const f1 = P(-1.05, -0.44, 7.55);
      const e1 = P(-1.05, -0.44, 8.15);
      const bF: Pt[] = [bT[3] as Pt, bT[2] as Pt, [f1[0] + 4, f1[1]], [f0[0] - 4, f0[1]]];
      const bE: Pt[] = [bT[2] as Pt, bT[1] as Pt, [e1[0] + 3, e1[1]], [f1[0] + 4, f1[1]]];
      pen.eraseAll([hullB, inboard, mast, stem], g);
      // Inboard: the far bulwark, the deck.
      pen.scribble([...farG, stemHead, ...[...deckFar].reverse()], { angle: -78, gap: court ? 4.6 : 3.2, w: WIDTH.fine });
      st.shade([...deckFar, stemHead, ...[...nearG].reverse()], 0.28, { angle: 2, holes: [bF, bT, bE, mast] });
      pen.curve([...farG, stemHead], false, { passes: 2, w: WIDTH.line });
      // The hull: tarred, its strakes showing.
      pen.tone(hullB, 0.9, { angle: -8 });
      const strake = (t: number): Pt[] => [...nearG.map((p, i) => mix(p, nearW[i] as Pt, t)), mix(stemHead, stemFoot, t)];
      rub(st, [strake(0.09), strake(0.42), strake(0.72)], 1.6);
      pen.curve([...nearG, stemHead], false, { passes: 3, w: WIDTH.bold });
      st.face(stem, 0.5, { angle: -84, passes: 3 });
      // The mast, a yard with the sail made up on it, a lantern.
      pen.hatch(mast, { angle: -87, gap: court ? 4 : 2.6, w: WIDTH.fine });
      pen.poly(mast, true, { passes: 2, w: WIDTH.line });
      const ya: Pt = [mastFoot[0] - 78, 116];
      const yb: Pt = [mastFoot[0] + 102, 58];
      const sail: Pt[] = [];
      for (let i = 0; i <= 10; i++) {
        const p = mix(ya, yb, 0.06 + (i / 10) * 0.88);
        sail.push([p[0] + 2, p[1] + 9 + (i % 2 === 0 ? 0 : 9)]);
      }
      const sailQ: Pt[] = [mix(ya, yb, 0.06), mix(ya, yb, 0.94), ...[...sail].reverse()];
      pen.eraseAll([strip(ya, yb, 9), sailQ], g);
      st.shade(sailQ, 0.24, { angle: -60 });
      pen.curve(sail, false, { passes: 2, w: WIDTH.line });
      st.face(strip(ya, yb, 6), 0.7, { angle: -20, passes: 2 });
      for (let i = 1; i < 6; i++) {
        const p = mix(ya, yb, i / 6);
        pen.line([p[0] - 2, p[1] - 4], [p[0] + 3, p[1] + 15], { passes: 1, w: WIDTH.fine, over: 0 });
      }
      spars(st, [
        [[mastFoot[0] + 1, 30], stemTip, WIDTH.fine],
        [[mastFoot[0] + 1, 96], P(-0.15, -0.12, 7.3), WIDTH.fine],
        [[mastFoot[0] + 1, 96], P(-0.78, -0.28, 7.12), WIDTH.fine],
      ]);
      const [lx, ly] = lampM;
      pen.line([mastFoot[0] + 4, ly - 18], [lx, ly - 16], { passes: 2, w: WIDTH.line, over: 0 });
      pen.line([lx, ly - 16], [lx, ly - 10], { passes: 1, w: WIDTH.line, over: 0 });
      pen.poly([[lx - 5, ly + 9], [lx - 7, ly - 5], [lx, ly - 10], [lx + 7, ly - 5], [lx + 5, ly + 9]], true, { passes: 2, w: WIDTH.line });
      flame(st, [lx, ly + 2], 9);

      // The bier: a great flowered silk cloth over it, with a fringe.
      pen.eraseAll([bF, bT, bE], g);
      st.shade(bT, 0.08, { angle: -12 });
      st.shade(bE, 0.4, { angle: -70 });
      pen.poly(bF, true, { passes: 2, w: WIDTH.line });
      pen.poly([bT[3] as Pt, bT[0] as Pt, bT[1] as Pt, bT[2] as Pt], false, { passes: 2, w: WIDTH.line });
      pen.poly([bE[1] as Pt, bE[2] as Pt, bE[3] as Pt], false, { passes: 2, w: WIDTH.line });
      const rf = r.fork('cloth');
      // Folds.
      for (const u of [0.13, 0.36, 0.62, 0.86]) pen.curve([at(bF, u, 0.04), at(bF, u + rf.range(-0.03, 0.03), 0.45), at(bF, u + rf.range(-0.02, 0.04), 0.78)], false, { passes: 1, w: WIDTH.fine, o: 0.7, over: 0 });
      // Flowers.
      const bloom = (c: Pt, s: number): void => {
        const turn = rf.range(0, 1);
        for (let i = 0; i < 5; i++) {
          const a = turn + (i / 5) * Math.PI * 2;
          pen.curve(oval(c[0] + Math.cos(a) * s * 0.62, c[1] + Math.sin(a) * s * 0.56, s * 0.42, s * 0.38, 6), true, { passes: 1, w: WIDTH.fine });
        }
        pen.specks(c[0], c[1], 0.5, 2, { w: WIDTH.bold });
      };
      for (let i = 0; i < 8; i++) bloom(at(bF, (i + 0.5) / 8 + rf.range(-0.02, 0.02), i % 2 === 0 ? 0.26 : 0.56), 6.5);
      for (let i = 0; i < 7; i++) {
        const c = at(bF, (i + 1) / 8, i % 2 === 0 ? 0.56 : 0.26);
        pen.curve([[c[0] - 5, c[1] + 2], [c[0], c[1] - 3], [c[0] + 5, c[1] + 2]], false, { passes: 1, w: WIDTH.fine, over: 0 });
      }
      for (let i = 0; i < 2; i++) bloom(at(bE, 0.5, 0.3 + i * 0.3), 4);
      // The hem and the fringe.
      pen.line(at(bF, 0, 0.8), at(bF, 1, 0.8), { passes: 2, w: WIDTH.fine, over: 0 });
      pen.line(at(bF, 0, 0.86), at(bF, 1, 0.86), { passes: 1, w: WIDTH.fine, over: 0 });
      for (let i = 0; i <= 38; i++) pen.line(at(bF, i / 38, 0.87), at(bF, i / 38 + rf.range(-0.006, 0.006), 1.04), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line(at(bE, 0, 0.8), at(bE, 1, 0.8), { passes: 1, w: WIDTH.fine, over: 0 });
      for (let i = 0; i <= 5; i++) pen.line(at(bE, i / 5, 0.84), at(bE, i / 5, 1.03), { passes: 1, w: WIDTH.fine, over: 0 });
    });
    // Made fast to a ring.
    st.item(441, () => {
      const ring = P(XE + 0.2, 0, 7.6);
      const ro = ribbon(smooth([stemHead, [stemHead[0] + 12, stemHead[1] + 18], [ring[0] - 10, ring[1] + 2], ring], 3), 3.4, 3.4);
      const eye = oval(ring[0] + 3, ring[1] + 2, 8, 4.2, 9);
      pen.eraseAll([ro.poly, grow(eye, 2)], band(st));
      pen.poly(ro.left, false, { passes: 1, w: WIDTH.line });
      pen.poly(ro.right, false, { passes: 1, w: WIDTH.line });
      pen.curve(eye, true, { passes: 3, w: WIDTH.line });
      pen.specks(ring[0] - 5, ring[1] + 2, 0.8, 3, { w: WIDTH.heavy });
    });

    // ---- the steps up into the town.
    const zF = 6.4;
    st.item(P(0, 0, zF)[1], () => {
      const n = 8;
      const X0 = 2.8;
      const tread = 0.2;
      const rise = 0.13;
      const zB = 7.5;
      const prof: Pt[] = [P(X0, 0, zF)];
      for (let i = 0; i < n; i++) prof.push(P(X0 + i * tread, (i + 1) * rise, zF), P(X0 + (i + 1) * tread, (i + 1) * rise, zF));
      const front: Pt[] = [...prof, [1012, P(0, n * rise, zF)[1]], [1012, P(0, 0, zF)[1]]];
      const back: Pt[] = [P(X0, 0, zB)];
      for (let i = 0; i < n; i++) back.push(P(X0 + i * tread, (i + 1) * rise, zB), P(X0 + (i + 1) * tread, (i + 1) * rise, zB));
      const all: Pt[] = [...front, [1012, P(0, n * rise, zB)[1]], ...[...back].reverse()];
      pen.eraseAll([all], band(st));
      st.shade(front, 0.5, { angle: -58 });
      for (let i = 0; i < n; i++) {
        const h = (i + 1) * rise;
        const treadQ: Pt[] = [P(X0 + i * tread, h, zB), P(X0 + (i + 1) * tread, h, zB), P(X0 + (i + 1) * tread, h, zF), P(X0 + i * tread, h, zF)];
        const riser: Pt[] = [P(X0 + i * tread, h, zB), P(X0 + i * tread, h, zF), P(X0 + i * tread, h - rise, zF), P(X0 + i * tread, h - rise, zB)];
        st.shade(riser, 0.26, { angle: -80 });
        pen.poly(treadQ, true, { passes: 1, w: WIDTH.line });
        pen.line(treadQ[3] as Pt, treadQ[2] as Pt, { passes: 2, w: WIDTH.line, over: 0 });
      }
      pen.poly(prof, false, { passes: 2, w: WIDTH.bold });
      // An iron rail up the near side.
      const railAt = (X: number): number => rise + 0.7 + ((X - X0 - 0.1) * rise) / tread;
      spars(st, [
        [P(X0 + 0.1, rise, zF), P(X0 + 0.1, railAt(X0 + 0.1), zF)],
        [P(X0 + 0.1, railAt(X0 + 0.1), zF), P(X0 + 1.32, railAt(X0 + 1.32), zF)],
        [P(X0 + 0.76, 4 * rise, zF), P(X0 + 0.76, railAt(X0 + 0.76), zF)],
      ]);
    });

    // ---- the crate the stoker sits on.
    st.item(P(0, 0, 5.2)[1], () => {
      const box = st.boxAt(1.72, lift, 5.2, 0.8, 0.27, 0.55);
      pen.eraseAll([box.hull], band(st));
      st.solid(box, 0.36, { keep: true, lw: WIDTH.line });
      const f = box.faces.front;
      if (f) {
        for (const v of [0.36, 0.68]) pen.line(at(f, 0, v), at(f, 1, v), { passes: 1, w: WIDTH.line, over: 0 });
        for (const u of [0.1, 0.9]) pen.line(at(f, u, 0), at(f, u, 1), { passes: 2, w: WIDTH.line, over: 0 });
        pen.poly([at(f, 0.62, 0.5), at(f, 0.7, 0.2), at(f, 0.78, 0.5), at(f, 0.7, 0.8)], true, { passes: 1, w: WIDTH.line });
      }
      const t = box.faces.top;
      if (t) {
        for (const v of [0.33, 0.66]) pen.line(at(t, 0, v), at(t, 1, v), { passes: 1, w: WIDTH.fine, over: 0 });
        // Corded twice: the cords come over the top.
        for (const u of [0.1, 0.9]) pen.line(at(t, u, 0), at(t, u, 1), { passes: 2, w: WIDTH.line, over: 0 });
      }
    });

    // ---- doves on the quay.
    st.item(598, () => {
      const up: readonly Pt[] = [[-1, -0.55], [-0.5, -0.9], [0.2, -1], [0.55, -1.35], [0.75, -1.6], [0.98, -1.5], [1.14, -1.36], [0.95, -1.3], [0.8, -1], [0.7, -0.55], [0.3, -0.25], [-0.3, -0.3], [-1, -0.42]];
      const down: readonly Pt[] = [[-1.05, -0.95], [-0.4, -1], [0.3, -0.9], [0.75, -0.72], [1, -0.48], [1.16, -0.1], [0.92, -0.3], [0.6, -0.34], [0.3, -0.25], [-0.3, -0.35], [-0.95, -0.72]];
      const birds: readonly (readonly [number, number, number, 1 | -1, boolean])[] = [[884, 556, 15, 1, true], [926, 585, 17, -1, false], [958, 551, 14.5, 1, false], [846, 588, 16.5, -1, true], [656, 586, 16, 1, false]];
      const shapes = birds.map(([x, y, s, d, peck]) => (peck ? down : up).map((p): Pt => [x + p[0] * s * d, y + p[1] * s]));
      pen.eraseAll(shapes, 1);
      shapes.forEach((q, i) => {
        const [x, y, s, d] = birds[i] as readonly [number, number, number, 1 | -1, boolean];
        pen.curve(q, true, { passes: 2, w: WIDTH.line });
        pen.curve([[x - d * s * 0.6, y - s * 0.62], [x, y - s * 0.8], [x + d * s * 0.35, y - s * 0.6], [x - d * s * 0.2, y - s * 0.45]], false, { passes: 1, w: WIDTH.fine, over: 0 });
        pen.line([x - s * 0.1, y - s * 0.28], [x - s * 0.12, y + 1], { passes: 1, w: WIDTH.fine, over: 0 });
        pen.line([x + s * 0.12, y - s * 0.26], [x + s * 0.14, y + 1], { passes: 1, w: WIDTH.fine, over: 0 });
      });
    });
  },
};

export const outPlates: readonly Plate[] = [streets, fair, quay];
