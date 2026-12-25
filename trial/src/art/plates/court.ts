// Plates of the Court and of the places that lead to it: the street and the
// stair of the tenement in Juliusstrasse, the usher's room, the hall of the
// first hearing full and empty, the advocate's sickroom, study and kitchen,
// the maid's room where Block sleeps, and the regulars' table.
//
// See ../plate.ts for how a plate is written and ./first.ts for the three
// worked examples. The odd furniture these rooms needed is in ./court_kit.ts.

import { drawFigure } from '../figure.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, grow, mix, oval } from '../pen.ts';
import type { Plate } from '../plate.ts';
import { ADULT, door, lamp, spot, stairs, stand, washingLine, windowOn } from '../plate.ts';
import type { Dab } from './court_kit.ts';
import { alongX, alongZ, band, barrow, dabHead, dabShape, inQuad, onWall, subQuad, wallClock, washtub } from './court_kit.ts';
import { courtPlatesMore } from './court_rooms.ts';

// ---------------------------------------------------------------- Juliusstrasse

const STREET_HORIZON = 318;

const street: Plate = {
  id: 'street',
  anchors: {
    gateway: spot(470, 322),
    barrow: spot(300, 462),
    windows: spot(393, 180),
    shop_steps: spot(824, 446),
    middle: stand(590, 552, STREET_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    const r = st.rnd.fork('street');
    st.view({ vp: [470, STREET_HORIZON], depth: 900, skew: 0.003, splay: -0.006 });
    st.lightSide = -1;
    // A short street closed by the house we are looking for. No ceiling: the walls go up off the page and leave a slot of sky.
    const H = 5;
    const room = st.room({ back: [278, 662, 382], height: H, low: H, boards: 0, without: ['ceiling'], tones: { back: 0.12, left: 0.3, right: 0.08, floor: 0.07 } });

    // The gateway for waggons, in the middle of the house that faces us.
    const arch: [number, number][] = [[0.36, 0]];
    for (let i = 0; i <= 8; i++) arch.push([0.36 + (0.28 * i) / 8, 1.5 + 0.7 * Math.sin((Math.PI * i) / 8)]);
    arch.push([0.64, 0]);
    const gate = onWall(room, 'back', arch);
    const yard = room.quad('back', 0.445, 0.555, 0.04, 0.95);

    // Windows: two rows above the ground floor on all three houses. The near ones have somebody or something in them.
    type Win = { q: Pt[]; w: number; what: number };
    const wins: Win[] = [];
    const rows: [number, number][] = [[2.72, 3.52], [3.85, 4.6]];
    for (const [h0, h1] of rows) {
      [0.1, 0.3, 0.5, 0.7, 0.9].forEach((a, i) => {
        const q = room.quad('back', a - 0.062, a + 0.062, h0, h1);
        wins.push({ q, w: (q[1] as Pt)[0] - (q[0] as Pt)[0], what: (i * 2 + (h0 > 3 ? 3 : 0)) % 5 });
      });
      for (const wall of ['left', 'right'] as const) {
        [6.5, 8.4, 10.4, 12.4].forEach((Z, i) => {
          const q = room.quad(wall, alongZ(room, Z + 0.42), alongZ(room, Z - 0.42), h0, h1);
          const w = Math.abs((q[1] as Pt)[0] - (q[0] as Pt)[0]);
          wins.push({ q, w, what: w < 16 ? 9 : (i + (wall === 'left' ? 1 : 3) + (h0 > 3 ? 2 : 0)) % 5 });
        });
      }
    }
    st.wall(() => {
      // The gateway: dark, and far down it the yard with its three staircases.
      st.clear(gate);
      pen.tone(gate, 0.9, { angle: -78, holes: [yard] });
      pen.hatch(gate, { ink: 'red', gap: st.court ? 4 : 11, angle: -66, holes: [yard], w: WIDTH.fine, skip: 0.2 });
      pen.poly(gate, false, { passes: 4, w: WIDTH.bold });
      pen.poly(grow(gate, 9).slice(1, -1), false, { passes: 2, w: WIDTH.line });
      pen.poly(yard, true, { passes: 2, w: WIDTH.fine });
      for (const u of [0.2, 0.5, 0.8]) pen.scribble(subQuad(yard, u - 0.1, u + 0.1, 0.42, 1), { gap: 1.6, angle: -80, w: WIDTH.fine });
      pen.line(inQuad(yard, 0, 0.36), inQuad(yard, 1, 0.36), { passes: 1, w: WIDTH.fine, over: 0 });

      // The string course over the ground floor, the roof and its chimneys.
      for (const h of [2.3, H]) pen.line(room.on('back', 0, h), room.on('back', 1, h), { passes: h === H ? 4 : 2, w: h === H ? WIDTH.bold : WIDTH.line, over: 6 });
      for (const wall of ['left', 'right'] as const) {
        pen.line(room.on(wall, 0, 2.3), room.on(wall, alongZ(room, 5.6), 2.3), { passes: 2, w: WIDTH.line });
        pen.line(room.on(wall, 0, H), room.on(wall, alongZ(room, 11.4), H), { passes: 3, w: WIDTH.bold, over: 0 });
      }
      for (const a of [0.2, 0.74]) {
        const c = room.quad('back', a, a + 0.07, H, H + 0.55);
        pen.tone(c, 0.6, { angle: -75 });
        pen.poly(c, true, { passes: 2 });
      }
      // The ground floor of the house: a low door, a shuttered shop.
      for (const [a, b, h] of [[0.07, 0.17, 1.3], [0.76, 0.93, 1.45]] as [number, number, number][]) {
        const d = room.quad('back', a, b, 0, h);
        st.clear(d);
        pen.tone(d, b - a > 0.12 ? 0.3 : 0.8, { angle: -84 });
        pen.poly(d, true, { passes: 2 });
        if (b - a > 0.12) for (let i = 1; i < 6; i++) pen.line(inQuad(d, 0, i / 6), inQuad(d, 1, i / 6), { passes: 1, w: WIDTH.fine, over: 0 });
      }

      // The windows themselves.
      pen.eraseAll(wins.map((w) => w.q), band(st));
      for (const w of wins) pen.tone(w.q, w.w < 16 ? 0.7 : 0.84, { angle: -62 });
      const bare: Pt[][] = [];
      const after: (() => void)[] = [];
      for (const w of wins) {
        const q = w.q;
        const tall = (q[3] as Pt)[1] - (q[0] as Pt)[1];
        if (w.what === 0 || w.what === 3) {
          // Somebody leaning on the sill in his shirtsleeves, or her kerchief.
          const c = inQuad(q, 0.5 + r.range(-0.12, 0.12), 0.4);
          const d: Dab = { c, r: w.w * 0.15, hat: w.what === 3 ? 'kerchief' : 'none', bald: r.chance(0.3) };
          const rr = d.r;
          const body: Pt[] = [inQuad(q, 0.08, 1.02), inQuad(q, 0.2, 0.74), [c[0] - rr * 1.1, c[1] + rr * 1.5], [c[0] + rr * 1.1, c[1] + rr * 1.5], inQuad(q, 0.8, 0.74), inQuad(q, 0.92, 1.02)];
          bare.push(body, dabShape(d));
          after.push(() => {
            pen.poly(body, false, { passes: 2, w: WIDTH.line });
            pen.hatch(body, { gap: 3.4, angle: -80, w: WIDTH.fine, skip: 0.2 });
            pen.line(inQuad(q, 0.1, 0.9), inQuad(q, 0.9, 0.9), { passes: 2, w: WIDTH.line, over: 0 });
            dabHead(st, d);
          });
        }
        if (w.what === 1 || w.what === 3 || w.what === 4) {
          // Bedding hung out to air.
          const a = inQuad(q, w.what === 3 ? 0.55 : 0.06, 0.88);
          const b = inQuad(q, w.what === 3 ? 1.04 : 0.94, 0.88);
          const quilt: Pt[] = [a, b, [b[0] + 2, b[1] + tall * 0.5], [mix(a, b, 0.5)[0], b[1] + tall * r.range(0.6, 0.75)], [a[0] - 2, a[1] + tall * 0.55]];
          bare.push(quilt);
          after.push(() => {
            pen.curve([...quilt, quilt[0] as Pt, quilt[1] as Pt], false, { passes: 2, w: WIDTH.line });
            pen.line(mix(a, b, 0.35), [mix(a, b, 0.3)[0], a[1] + tall * 0.5], { passes: 1, w: WIDTH.fine, wob: 2 });
            pen.line(mix(a, b, 0.7), [mix(a, b, 0.72)[0], a[1] + tall * 0.5], { passes: 1, w: WIDTH.fine, wob: 2 });
            st.shade(quilt, 0.16, { angle: -75 });
          });
        }
        if (w.what === 2) {
          // One casement standing open.
          const leaf: Pt[] = [inQuad(q, 0.5, 0), inQuad(q, 0.86, 0.06), inQuad(q, 0.86, 0.94), inQuad(q, 0.5, 1)];
          bare.push(leaf);
          after.push(() => {
            pen.poly(leaf, true, { passes: 2, w: WIDTH.fine });
            pen.line(mix(leaf[0] as Pt, leaf[3] as Pt, 0.5), mix(leaf[1] as Pt, leaf[2] as Pt, 0.5), { passes: 1, w: WIDTH.fine, over: 0 });
          });
        }
      }
      pen.eraseAll(bare, band(st));
      for (const f of after) f();
      for (const w of wins) {
        pen.poly(w.q, true, { passes: 2, w: w.w > 26 ? WIDTH.line : WIDTH.fine });
        if (w.w > 16) pen.line(inQuad(w.q, -0.1, 1.03), inQuad(w.q, 1.1, 1.03), { passes: 2, w: WIDTH.line, over: 0 });
      }

      // The shop at the top of the steps: its door, its window, its board.
      const shopDoor = room.quad('right', alongZ(room, 7.15), alongZ(room, 6.45), 0.3, 1.55);
      const shopWin = room.quad('right', alongZ(room, 8.9), alongZ(room, 7.6), 0.6, 1.5);
      const board = room.quad('right', alongZ(room, 9.1), alongZ(room, 6.2), 1.72, 2.08);
      pen.eraseAll([shopDoor, shopWin, board], band(st));
      pen.tone(shopDoor, 0.88, { angle: -80 });
      pen.hatch(shopWin, { gap: 4, angle: -30, w: WIDTH.fine });
      for (const q of [shopDoor, shopWin, board]) pen.poly(q, true, { passes: 3 });
      pen.line(inQuad(shopWin, 0.5, 0), inQuad(shopWin, 0.5, 1), { passes: 2, over: 0 });
      const scrawl: Pt[] = [];
      for (let i = 0; i <= 14; i++) scrawl.push(inQuad(board, 0.08 + (0.84 * i) / 14, i % 2 === 0 ? 0.3 : 0.72));
      pen.poly(scrawl, false, { passes: 2, w: WIDTH.fine, wob: 0.8 });
      // Doorways along the other side.
      for (const Z of [9.2, 11.6]) {
        const d = room.quad('left', alongZ(room, Z + 0.3), alongZ(room, Z - 0.3), 0, 1.35);
        pen.tone(d, 0.85, { angle: -80 });
        pen.poly(d, true, { passes: 2 });
      }

      // The road: kerbs, the waggon ruts into the gateway, a few cobbles, and the shadow of the left-hand houses.
      for (const X of [-2.15, 2.15]) pen.line(st.P(X, 0, room.ZB), st.P(X, 0, 3.3), { passes: 2, w: WIDTH.line });
      for (const X of [-0.42, 0.42]) pen.line(st.P(X, 0, room.ZB), st.P(X * 1.6, 0, 4.4), { passes: 1, w: WIDTH.fine, wob: 2.4 });
      if (!st.court) pen.tone([st.P(-3, 0, room.ZB), st.P(-1.9, 0, room.ZB), st.P(-1.3, 0, 3.2), st.P(-3, 0, 3.2)], 0.2, { angle: 6, len: 70, skip: 0.15 });
      for (let i = 0; i < 46; i++) {
        const Z = 3.4 + r.next() * r.next() * 9;
        const p = st.P(r.range(-2, 2), 0, Z);
        const s = 54 / Z;
        pen.curve([[p[0] - s, p[1]], [p[0], p[1] - s * 0.34], [p[0] + s, p[1]]], false, { passes: 1, w: WIDTH.fine, over: 0, o: 0.7 });
      }
    });

    // A line of washing from house to house.
    const aw = alongZ(room, 11.2);
    washingLine(st, room.on('left', aw, 3.62), room.on('right', aw, 3.62), { things: 'c s ct  sc c', drop: 26, sag: 15 });

    // The shop steps, and a woman sitting on them.
    stairs(st, st.P(room.XR - 0.66, 0, 6.35), { climb: 'right', steps: 3, rise: 0.1, tread: 0.22, w: 0.9, tone: 0.3 });
    const seat = st.P(room.XR - 0.34, 0, 6.7);
    st.item(seat[1] + 8, () => drawFigure(pen, { x: seat[0], y: seat[1], scale: Math.round(st.eh(seat[1]) * ADULT), character: 'woman-on-steps', look: { build: 'stout', age: 'middle', head: 'kerchief', dress: 'apron', hair: 'bun' }, pose: 'sitting', facing: -1, court: st.court }));

    // A gas lamp, not lit: it is Sunday morning.
    lamp(st, st.P(-2.3, 0, 7.6), { kind: 'street', out: true, size: 58, y: st.floorY(7.6) });

    // The fruit seller behind his barrow.
    st.item(478, () => drawFigure(pen, { x: 352, y: 480, scale: Math.round((480 - STREET_HORIZON) * ADULT), character: 'fruit-seller', look: { build: 'stout', head: 'cap', face: 'moustache', dress: 'overcoat' }, pose: 'standing', facing: -1, court: st.court }));
    barrow(st, [292, 504]);
  },
};

// ---------------------------------------------------------------- the tenement stair

const STAIR_HORIZON = 250;

const stairwell: Plate = {
  id: 'stairwell',
  anchors: {
    stairs_up: spot(452, 392),
    stairs_down: spot(455, 462),
    door_left: spot(226, 304),
    door_right: spot(940, 340),
    children: spot(500, 300),
    landing: stand(296, 566, STAIR_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [400, STAIR_HORIZON], depth: 900, skew: 0.008, splay: -0.012 });
    st.lightSide = 1;
    const room = st.room({ back: [150, 690, 400], height: 2.2, low: 2.05, boards: 8 });
    const H = room.H;
    // A dog-leg stair seen from its side. Against the back wall a flight goes up to the right, to a half landing;
    // from there the next comes back over our heads; and under that one the flight below goes down.
    const X0 = -0.1;
    const TREAD = 0.16;
    const RISE = 0.125;
    const N = 8;
    const X1 = X0 + N * TREAD;
    const ZF = 3.85;
    const ZM = 5.15;
    const SLOPE = RISE / TREAD;

    // The window on the half landing: the stair's only light.
    windowOn(st, room, { wall: 'back', at: alongX(room, 1.56), w: 0.46, sill: 1.42, top: Math.min(2.0, H - 0.08), panes: [2, 2] });

    // Doors standing open: one at the back of the landing, with a lit kitchen in it; one in the wall beside us.
    const left = door(st, room, { wall: 'back', at: alongX(room, -1.16), w: 0.58, open: 0.72, beyond: 'light' });
    st.wall(() => {
      // In the doorway a man in his shirtsleeves is shaving at a glass hung on the frame.
      pen.line(inQuad(left, 0.3, 0.72), inQuad(left, 1, 0.72), { passes: 1, w: WIDTH.fine, over: 0 });
      const head: Dab = { c: inQuad(left, 0.6, 0.2), r: 9.5 };
      const body: Pt[] = [inQuad(left, 0.4, 1), inQuad(left, 0.42, 0.42), inQuad(left, 0.5, 0.33), inQuad(left, 0.72, 0.33), inQuad(left, 0.8, 0.42), inQuad(left, 0.8, 1)];
      pen.eraseAll([body, dabShape(head)], band(st));
      pen.poly(body, false, { passes: 3 });
      pen.scribble(subQuad(left, 0.42, 0.8, 0.66, 1), { gap: 1.8, angle: -82, w: WIDTH.line });
      for (const u of [0.5, 0.7]) pen.line(inQuad(left, u, 0.35), inQuad(left, u, 0.66), { passes: 2, w: WIDTH.line, over: 0 });
      dabHead(st, head);
      // The lather, the arm, the razor.
      pen.curve([[head.c[0] - 8, head.c[1] + 3], [head.c[0] - 4, head.c[1] + 12], [head.c[0] + 6, head.c[1] + 11]], false, { passes: 3, w: WIDTH.bold, ink: 'paper' });
      pen.poly([inQuad(left, 0.44, 0.44), inQuad(left, 0.3, 0.36), [head.c[0] - 9, head.c[1] + 6]], false, { passes: 3, w: WIDTH.bold });
      const glass = subQuad(left, 0.06, 0.24, 0.12, 0.3);
      pen.erase(glass, band(st));
      pen.poly(glass, true, { passes: 3 });
      pen.hatch(glass, { gap: 3, angle: -40, w: WIDTH.fine });
      // Something a child has drawn on the wall in chalk.
      const c = room.on('back', alongX(room, 0.45), 1.35);
      pen.curve(oval(c[0], c[1], 6, 7, 7), true, { passes: 1, w: WIDTH.fine, ink: 'graphite' });
      pen.poly([[c[0] - 9, c[1] + 16], [c[0], c[1] + 8], [c[0] + 10, c[1] + 15]], false, { passes: 1, w: WIDTH.fine, ink: 'graphite' });
      pen.poly([[c[0] - 7, c[1] + 38], [c[0], c[1] + 24], [c[0] + 8, c[1] + 38]], false, { passes: 1, w: WIDTH.fine, ink: 'graphite' });
      pen.line([c[0], c[1] + 7], [c[0], c[1] + 24], { passes: 1, w: WIDTH.fine, ink: 'graphite' });
    });
    const right = door(st, room, { wall: 'right', at: alongZ(room, 3.22), span: 0.17, open: 0.2, beyond: 'dark' });
    st.wall(() => {
      // Behind this one a curtain has been drawn.
      const curtain: Pt[] = [inQuad(right, 0.02, 0.06), inQuad(right, 0.98, 0.06), inQuad(right, 0.95, 0.97), inQuad(right, 0.7, 0.99), inQuad(right, 0.4, 0.96), inQuad(right, 0.05, 0.98)];
      st.clear(curtain);
      st.shade(curtain, 0.2, { angle: -86 });
      pen.poly(curtain, true, { passes: 2 });
      for (const u of [0.18, 0.36, 0.52, 0.7, 0.86]) pen.line(inQuad(right, u, 0.07), inQuad(right, u + 0.02, 0.95), { passes: 1, w: WIDTH.fine, wob: 2.4 });
      pen.line(inQuad(right, -0.04, 0.055), inQuad(right, 1.04, 0.055), { passes: 4, w: WIDTH.bold });
    });

    // The well of the flight going down: a slot in the floor, darker the further down it goes.
    const pit: Pt[] = [st.P(X0, 0, ZM), st.P(X1, 0, ZM), st.P(X1, 0, ZF), st.P(X0, 0, ZF)];
    st.wall(() => {
      st.clear(pit);
      pen.tone(pit, 0.5, { angle: -80 });
      pen.tone(subQuad(pit, 0.3, 1, 0, 1), 0.6, { angle: -64 });
      pen.tone(subQuad(pit, 0.6, 1, 0, 1), 0.7, { angle: -40 });
      // Its first steps can still be seen from here.
      const rim = st.floorY(ZF) - STAIR_HORIZON;
      const treads: Pt[][] = [];
      for (let i = 0; i < 3; i++) {
        const Y = -(i + 1) * RISE;
        const zc = Math.min(ZM, (900 * (1 - Y)) / rim);
        if (zc < ZM - 0.05) continue;
        treads.push([st.P(X0 + i * TREAD, Y, ZM), st.P(X0 + (i + 1) * TREAD, Y, ZM), st.P(X0 + (i + 1) * TREAD, Y, (900 * (1 - Y)) / rim), st.P(X0 + i * TREAD, Y, (900 * (1 - Y)) / rim)]);
      }
      pen.eraseAll(treads);
      treads.forEach((t, i) => {
        pen.hatch(t, { gap: 5 - i * 1.6, angle: -20 });
        pen.poly(t, true, { passes: 2, w: WIDTH.line });
      });
      pen.poly(pit, true, { passes: 3, w: WIDTH.bold });
    });

    // The flight going up, against the back wall.
    stairs(st, st.P(X0, 0, ZM), { climb: 'right', steps: N, rise: RISE, tread: TREAD, w: room.ZB - ZM, tone: 0.36 });
    const onStep = (i: number, Z: number): Pt => st.P(X0 + (i + 0.5) * TREAD, (i + 1) * RISE, Z);
    // Children on the steps, who stare.
    const kids: [number, number, string, Record<string, string>][] = [
      [1, 5.4, 'child-a', { build: 'small', age: 'young', hair: 'scribble', dress: 'smock' }],
      [4, 5.62, 'child-b', { build: 'small', age: 'young', hair: 'long', dress: 'dress' }],
      [6, 5.5, 'child-c', { build: 'small', age: 'young', hair: 'cropped', dress: 'rags' }],
    ];
    kids.forEach(([step, Z, id, look], k) => {
      const hip = onStep(step, Z);
      const feet = onStep(step - 1, Z);
      st.item(426 + k * 0.1, () => drawFigure(pen, { x: hip[0], y: feet[1], scale: Math.round((900 / Z) * 0.8), character: id, look, pose: 'sitting', facing: -1, court: st.court }));
    });
    // Its banister, on our side of it.
    const rail = (Z: number, xa: number, ya: number, xb: number, yb: number, n: number, foot: (t: number) => number): void => {
      st.line3([xa, ya, Z], [xb, yb, Z], { passes: 4, w: WIDTH.bold });
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const X = xa + (xb - xa) * t;
        st.line3([X, ya + (yb - ya) * t, Z], [X, foot(t), Z], { passes: 1, w: WIDTH.line, over: 0, wob: 0.8 });
      }
    };
    st.item(430, () => {
      st.post([X0, 0, ZM], [X0, 0.66, ZM], 0.05, 0.6, { passes: 3 });
      rail(ZM, X0, 0.58, X1, 0.58 + N * RISE, N, (t) => Math.ceil(t * N - 0.01) * RISE);
    });

    // The half landing, and the rail along it.
    const half = st.boxAt(X1, 0, ZF, room.XR - X1, 1, ZM - ZF);
    st.item(st.floorY(ZF) + 0.2, () => {
      st.solid(half, 0.4, { passes: 3 });
      st.line3([X1, 1, ZM], [room.XR, 1, ZM], { passes: 2, w: WIDTH.line });
      if (half.faces.front) for (let i = 1; i < 4; i++) pen.line(inQuad(half.faces.front, i / 4, 0.04), inQuad(half.faces.front, i / 4, 0.96), { passes: 1, w: WIDTH.fine, over: 0 });
      st.post([X1, 1, ZF], [X1, 1.66, ZF], 0.05, 0.6, { passes: 3 });
      rail(ZF, X1, 1.58, room.XR, 1.58, 5, () => 1);
    });

    // The flight that comes back over our heads: its side, its underside, its rail going up into the floor above.
    const XT = X1 - (H - 1) / SLOPE;
    st.item(st.floorY(ZF) + 0.4, () => {
      const side: Pt[] = [st.P(X1, 1, ZF), st.P(XT, H, ZF), st.P(XT + 0.4, H, ZF), st.P(X1, 0.7, ZF)];
      const under: Pt[] = [st.P(X1, 0.7, ZF), st.P(XT + 0.4, H, ZF), st.P(XT + 0.4, H, ZM), st.P(X1, 0.7, ZM)];
      pen.eraseAll([side, under], band(st));
      pen.tone(under, st.court ? 0.5 : 0.7, { angle: -30 });
      st.shade(side, 0.28, { angle: -50 });
      pen.poly(side, true, { passes: 3, w: WIDTH.bold });
      pen.poly(under, true, { passes: 2 });
      // The teeth of its steps along the top.
      const teeth: Pt[] = [];
      for (let i = 0; 1 + i * RISE < H; i++) teeth.push(st.P(X1 - i * TREAD, 1 + i * RISE, ZF), st.P(X1 - i * TREAD, Math.min(H, 1 + (i + 1) * RISE), ZF));
      pen.poly(teeth, false, { passes: 2, w: WIDTH.line });
      const xr = X1 - (H - 1.58) / SLOPE;
      rail(ZF, X1, 1.58, xr, H, 6, (t) => Math.min(H, 1 + (Math.floor((t * (X1 - xr)) / TREAD) + 1) * RISE));
    });

    // The rail of the flight going down: it starts at a post on the landing and sinks into the floor.
    st.item(st.floorY(ZF) + 0.6, () => {
      st.post([X0, 0, ZF], [X0, 0.68, ZF], 0.055, 0.6, { passes: 3 });
      const reach = 0.58 / SLOPE;
      rail(ZF, X0, 0.58, X0 + reach, 0, 5, () => 0);
      // A marble, which has to finish rolling.
      const m = st.P(-0.62, 0, 3.5);
      pen.curve(oval(m[0], m[1] - 4, 4.5, 4.5, 7), true, { passes: 2, w: WIDTH.line });
      pen.scribble(oval(m[0] + 5, m[1] + 1, 7, 2, 6), { gap: 1.4, angle: 0, w: WIDTH.fine });
      pen.line([m[0] - 60, m[1] + 12], [m[0] - 12, m[1] + 2], { passes: 1, w: WIDTH.fine, wob: 1.5, o: 0.7 });
    });
  },
};

// ---------------------------------------------------------------- the usher's room

const USHER_HORIZON = 250;

const usherRoom: Plate = {
  id: 'usher_room',
  anchors: {
    tub: spot(268, 440),
    clock: spot(504, 150),
    door_hall: spot(396, 300),
    door_landing: spot(598, 300),
    attic_stair: spot(835, 330),
    note: spot(686, 248),
    middle: stand(436, 548, USHER_HORIZON),
  },
  stand: { middle: { facing: -1 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [520, USHER_HORIZON], depth: 900, skew: -0.008, splay: -0.01 });
    st.lightSide = -1;
    const room = st.room({ back: [250, 790, 405], height: 1.78, low: 1.5, boards: 9 });
    const H = room.H;

    // The door into the hall: nobody else may come in. What is beyond it is the Court's.
    door(st, room, { wall: 'back', at: 0.27, w: 0.6, h: Math.min(1.28, H - 0.1), open: 0.7, beyond: 'red' });
    // The big wall clock. It says ten.
    wallClock(st, room, 'back', 0.47, Math.min(1.36, H - 0.34), 0.17, 10);
    // The door to the landing, standing open on the stairhead.
    const landing = door(st, room, { wall: 'back', at: 0.645, w: 0.56, h: Math.min(1.28, H - 0.1), open: 0.5, beyond: 'light' });
    st.wall(() => {
      // Through it: the banister of the stair K. came up.
      pen.line(inQuad(landing, 0.5, 0.52), inQuad(landing, 1, 0.6), { passes: 3, w: WIDTH.line, over: 0 });
      for (let i = 0; i < 4; i++) pen.line(inQuad(landing, 0.56 + i * 0.12, 0.54 + i * 0.02), inQuad(landing, 0.56 + i * 0.12, 0.98), { passes: 1, w: WIDTH.fine, over: 0 });
    });
    // The window, in the wall on our left.
    windowOn(st, room, { wall: 'left', at: 0.42, span: 0.26, sill: 0.55, top: Math.min(1.4, H - 0.1), wedge: 1.1 });

    // The narrow wooden stair to the attic, up the right-hand wall, and the hole in the ceiling it goes into.
    const SW = 0.5;
    const steps = 12;
    const tread = 0.15;
    const z0 = room.ZB - steps * tread;
    const hole: Pt[] = [st.P(room.XR - SW - 0.04, H, room.ZB), st.P(room.XR, H, room.ZB), st.P(room.XR, H, room.ZB - 0.75), st.P(room.XR - SW - 0.04, H, room.ZB - 0.75)];
    st.wall(() => {
      st.clear(hole);
      pen.tone(hole, 0.92, { angle: -30 });
      pen.hatch(hole, { ink: 'red', gap: 5, angle: -70, w: WIDTH.fine });
      pen.poly(hole, true, { passes: 3, w: WIDTH.bold });
    });
    stairs(st, st.P(room.XR - SW / 2, 0, z0), { climb: 'away', steps, rise: H / steps, tread, w: SW, tone: 0.45 });

    // The note pinned beside it, in a child's hand.
    const note = room.quad('back', 0.765, 0.85, 0.82, 1.2);
    st.wall(() => {
      const sheet: Pt[] = [inQuad(note, 0, 0.02), inQuad(note, 1, 0), inQuad(note, 0.96, 1), inQuad(note, 0.04, 0.97)];
      st.clear(sheet, 1);
      pen.poly(sheet, true, { passes: 3, w: WIDTH.line });
      const a = inQuad(note, 0.1, 0.34);
      const size = ((note[3] as Pt)[1] - (note[0] as Pt)[1]) * 0.17;
      pen.letters('WAY', a[0], a[1], size, { w: WIDTH.fine });
      pen.letters('UP', inQuad(note, 0.2, 0.62)[0], inQuad(note, 0.2, 0.62)[1], size, { w: WIDTH.fine });
      // An arrow, in red pencil, pointing at the stair.
      const p = inQuad(note, 0.14, 0.82);
      const q = inQuad(note, 0.86, 0.8);
      pen.line(p, q, { passes: 2, w: WIDTH.line, ink: 'red', over: 0 });
      pen.poly([[q[0] - 7, q[1] - 5], q, [q[0] - 7, q[1] + 5]], false, { passes: 2, w: WIDTH.line, ink: 'red' });
      pen.specks(inQuad(note, 0.5, 0.06)[0], inQuad(note, 0.5, 0.06)[1], 0.8, 4, { w: WIDTH.heavy });
    });

    // Children's washing, across the room above head height.
    washingLine(st, room.on('left', 0.55, H - 0.2), room.on('right', 0.5, H - 0.24), { things: ' t s  c st  s ', drop: 46, sag: 20, y: 470 });

    // The washtub, in the light of the window.
    washtub(st, [268, 530]);
    // A bucket beside it.
    st.item(556, () => {
      const b: Pt = [112, 556];
      const shape: Pt[] = [[b[0] - 24, b[1] - 44], [b[0] + 24, b[1] - 44], [b[0] + 18, b[1]], [b[0] - 18, b[1]]];
      st.clear(shape);
      st.shade(shape, 0.4, { angle: -80 });
      pen.poly(shape, true, { passes: 3 });
      pen.curve(oval(b[0], b[1] - 44, 24, 6, 8), true, { passes: 2, w: WIDTH.fine });
      pen.curve([[b[0] - 24, b[1] - 44], [b[0] - 10, b[1] - 70], [b[0] + 12, b[1] - 70], [b[0] + 24, b[1] - 44]], false, { passes: 2, w: WIDTH.fine });
    });
  },
};

export const courtPlates: readonly Plate[] = [street, stairwell, usherRoom, ...courtPlatesMore];

