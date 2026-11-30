// Plates of the bank: K.'s office, the corridor in the evening and the
// lumber-room off it (which is the Court's), and the two close views of a
// desk: the pages of the Submission under the lamp, and the calendar with the
// two columns under it.

import { drawFigure } from '../figure.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, clipToRect, hull, mix, oval, strip } from '../pen.ts';
import type { P3, Plate, Stage } from '../plate.ts';
import { PLATE_H, PLATE_W, chair, desk, door, frameOn, lamp, spot, stand, table, wardrobe, windowOn } from '../plate.ts';
import { bundle, copyingPress, disc, inkBottle, part, telephone, within, writtenSheet } from './lodging-kit.ts';

// ---------------------------------------------------------------- K.'s office

const OFFICE_HORIZON = 250;

/** The square as it is seen from the bank: the fronts across it, a tower with a clock, a lamp, a tram's wires. */
function theSquare(st: Stage, q: readonly Pt[]): void {
  const pen = st.pen;
  const at = (u: number, v: number): Pt => within(q, u, v);
  const roofs: Pt[] = [at(0, 0.5), at(0.1, 0.44), at(0.2, 0.5), at(0.2, 0.42), at(0.36, 0.4), at(0.36, 0.52), at(0.5, 0.5), at(0.57, 0.44), at(0.64, 0.5), at(0.8, 0.52), at(0.8, 0.4), at(0.92, 0.36), at(1, 0.42)];
  pen.poly(roofs, false, { passes: 2, w: WIDTH.fine, over: 0 });
  pen.hatch([...roofs, at(1, 0.76), at(0, 0.78)], { gap: 5.5, angle: -82, skip: 0.18, w: WIDTH.hair });
  pen.line(at(0, 0.78), at(1, 0.76), { passes: 2, w: WIDTH.fine, over: 0 });
  // The tower, and the hour on it.
  const tower: Pt[] = [at(0.655, 0.52), at(0.66, 0.2), at(0.7, 0.06), at(0.74, 0.2), at(0.745, 0.52)];
  pen.erase(tower);
  pen.poly(tower, false, { passes: 3, w: WIDTH.line });
  pen.hatch(tower, { gap: 3, angle: -60, w: WIDTH.fine });
  const face = at(0.7, 0.28);
  pen.erase(oval(face[0], face[1], 6, 6, 8));
  pen.curve(oval(face[0], face[1], 6, 6, 8), true, { passes: 2, w: WIDTH.fine });
  pen.line(face, [face[0] + 1, face[1] - 4.5], { passes: 1, w: WIDTH.fine, over: 0 });
  // Rows of windows in the fronts.
  for (const v of [0.58, 0.67]) {
    for (let i = 0; i < 15; i++) {
      const p = at(0.04 + i * 0.065, v);
      if (i === 10) continue;
      pen.line(p, [p[0], p[1] + 5], { passes: 1, w: WIDTH.line, over: 0 });
    }
  }
  // The square itself: left bare, a lamp, the tram wires, a few people who are only strokes.
  pen.curve([at(0, 0.9), at(0.4, 0.84), at(1, 0.86)], false, { passes: 1, w: WIDTH.fine });
  pen.curve([at(0, 0.94), at(0.4, 0.875), at(1, 0.895)], false, { passes: 1, w: WIDTH.fine });
  const l = at(0.3, 0.92);
  pen.line(l, [l[0], l[1] - 26], { passes: 2, w: WIDTH.line, over: 0 });
  pen.specks(l[0], l[1] - 28, 1, 4, { w: WIDTH.heavy });
  for (const [u, v] of [[0.14, 0.86], [0.46, 0.83], [0.5, 0.84], [0.84, 0.85], [0.6, 0.92]] as [number, number][]) {
    const p = at(u, v);
    pen.line(p, [p[0] + 0.5, p[1] - 7], { passes: 1, w: WIDTH.bold, over: 0 });
  }
}

const office: Plate = {
  id: 'office',
  anchors: {
    desk: spot(600, 400),
    telephones: spot(476, 340),
    drawer: spot(728, 492),
    window: spot(500, 222),
    door_anteroom: spot(110, 330),
    door_deputy: spot(898, 318),
    visitor_chair: spot(336, 480),
    at_desk: stand(622, 474, OFFICE_HORIZON),
    by_window: stand(286, 430, OFFICE_HORIZON),
    middle: stand(190, 562, OFFICE_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [450, OFFICE_HORIZON], depth: 900, skew: 0.008, splay: -0.008 });
    st.lightSide = 1;
    const room = st.room({ back: [180, 820, 398], height: 2.1, boards: 12 });

    // The great window over the square.
    windowOn(st, room, { wall: 'back', at: 0.5, w: 2.2, sill: 0.44, top: 1.76, panes: [4, 3], wedge: 0.8, view: (q) => theSquare(st, q) });

    // The door to the anteroom, padded so that nothing is heard through it; and the Deputy Director's.
    const padded = door(st, room, { wall: 'left', at: 0.36, span: 0.17 });
    st.wall(() => {
      const pad = part(padded, 0.1, 0.9, 0.06, 0.94);
      st.clear(pad);
      for (let i = -3; i < 4; i++) {
        pen.line(within(pad, 0, i / 4), within(pad, 1, (i + 1.6) / 4), { passes: 1, w: WIDTH.fine, over: 0, mask: [] });
        pen.line(within(pad, 1, i / 4), within(pad, 0, (i + 1.6) / 4), { passes: 1, w: WIDTH.fine, over: 0 });
      }
      pen.poly(pad, true, { passes: 2 });
    });
    door(st, room, { wall: 'right', at: 0.3, span: 0.17 });

    // On the wall beside the window: the founder, in a frame.
    frameOn(st, room, 'back', 0.055, 0.17, 0.98, 1.56, 0.3, (q) => {
      const c = within(q, 0.5, 0.4);
      pen.scribble(oval(c[0], c[1], 9, 12, 8), { gap: 1.6 });
      pen.scribble([within(q, 0.2, 0.92), within(q, 0.34, 0.62), within(q, 0.66, 0.62), within(q, 0.8, 0.92)], { gap: 1.8, angle: -70 });
    });
    // The cabinet of files in the corner.
    wardrobe(st, [752, 412], { w: 0.56, d: 0.34, h: 1.22, tone: 0.5, drawers: 5 });

    // The desk: big, with the two telephones at one end of it, the little rail along its far edge, and papers.
    chair(st, [622, 468], { facing: 'front', arms: true, tone: 0.6 });
    const AT: Pt = [600, 522];
    desk(st, AT, {
      w: 1.36,
      d: 0.62,
      tone: 0.55,
      on: (top) => {
        const e = st.eh(AT[1]);
        // The rail.
        const r0 = top.c(0.34, 1, 0.97);
        const r1 = top.c(0.99, 1, 0.97);
        pen.line([r0[0], r0[1] - e * 0.05], [r1[0], r1[1] - e * 0.05], { passes: 3, w: WIDTH.line, over: 1 });
        for (let i = 0; i <= 12; i++) {
          const p = mix(r0, r1, i / 12);
          pen.line(p, [p[0], p[1] - e * 0.05], { passes: 1, w: WIDTH.line, over: 0 });
        }
        // Files, and a sheet he is not reading.
        const [X, Z] = st.ground(AT);
        st.solid(st.boxAt(X + 0.36, 0.49, Z + 0.2, 0.22, 0.07, 0.28), 0.2, { passes: 2 });
        const sheet: Pt[] = [st.P(X - 0.08, 0.49, Z + 0.42), st.P(X + 0.18, 0.49, Z + 0.42), st.P(X + 0.2, 0.49, Z + 0.1), st.P(X - 0.1, 0.49, Z + 0.1)];
        writtenSheet(st, sheet, 4);
        // The two telephones.
        telephone(st, top.c(0.1, 1, 0.5), e * 0.33, 1);
        telephone(st, top.c(0.23, 1, 0.72), e * 0.3, 1);
      },
    });
    // The bottom drawer on the right, with its key in it.
    st.item(AT[1] + 0.2, () => {
      const [X, Z] = st.ground(AT);
      const k = st.P(X + 0.48, 0.075, Z);
      pen.curve(oval(k[0], k[1] + 6, 3.5, 4.5, 7), true, { passes: 2, w: WIDTH.line });
      pen.line([k[0], k[1] + 2], [k[0], k[1] - 2], { passes: 2, w: WIDTH.bold, over: 0 });
    });

    // The chair for whoever has come about something.
    chair(st, [336, 528], { facing: 'right', tone: 0.45 });
  },
};

// ---------------------------------------------------------------- the corridor in the evening

const CORRIDOR_HORIZON = 240;

const corridor: Plate = {
  id: 'corridor',
  anchors: {
    lumber_door: spot(270, 340),
    window: spot(630, 262),
    clerks: spot(470, 372),
    stairs: spot(760, 468),
    middle: stand(520, 548, CORRIDOR_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [660, CORRIDOR_HORIZON], depth: 900, skew: -0.01, splay: -0.006 });
    st.lightSide = -1;
    const room = st.room({ back: [400, 770, 400], height: 1.9, tones: { back: 0.46, left: 0.56, right: 0.62, floor: 0.56, ceiling: 0.7 }, boards: 0 });

    // Doors down the left wall. One of them was always taken for a lumber-room; there is light under it.
    door(st, room, { wall: 'left', at: 0.2, span: 0.17 });
    const lumber = door(st, room, { wall: 'left', at: 0.6, span: 0.19, lightUnder: true });
    st.wall(() => {
      // What comes out under it: a line of lamplight, and where that falls across the floor.
      const a = lumber[3] as Pt;
      const b = lumber[2] as Pt;
      const sill: Pt[] = [mix(a, lumber[0] as Pt, 0.022), mix(b, lumber[1] as Pt, 0.022), b, a];
      pen.erase(sill);
      pen.hatch(sill, { ink: 'gaslight', gap: 1.6, angle: -80, w: WIDTH.line });
      const [XA, ZA] = st.ground(a);
      const [XB, ZB] = st.ground(b);
      const fall: Pt[] = [a, b, st.P(XB + 0.5, 0, ZB - 0.15), st.P(XA + 0.5, 0, ZA + 0.15)];
      pen.poly([fall[1] as Pt, fall[2] as Pt, fall[3] as Pt, fall[0] as Pt], false, { passes: 2, w: WIDTH.fine });
      for (const t of [0.25, 0.5, 0.75]) pen.line(mix(a, b, t), mix(fall[3] as Pt, fall[2] as Pt, t), { passes: 1, w: WIDTH.fine, ink: 'gaslight', over: 0 });
    });
    door(st, room, { wall: 'left', at: 0.97, span: 0.19 });

    // The window on the courtyard, at the end: night, and a few windows lit across the yard.
    windowOn(st, room, {
      wall: 'back',
      at: 0.62,
      w: 0.72,
      sill: 0.56,
      top: 1.52,
      panes: [2, 3],
      night: true,
      view: (q) => {
        for (const [u, v] of [[0.14, 0.2], [0.62, 0.36], [0.2, 0.62]] as [number, number][]) {
          const w = part(q, u, u + 0.2, v, v + 0.16);
          pen.erase(w);
          pen.hatch(w, { ink: 'gaslight', gap: 2.2, angle: -70, w: WIDTH.line });
          pen.poly(w, true, { passes: 1, w: WIDTH.fine });
        }
      },
    });

    // Two clerks at the copying press, under the bulb.
    const bulb = st.P(-0.98, 1.42, 4.95);
    lamp(st, bulb, { kind: 'bulb', from: st.P(-0.98, room.H, 4.95)[1], halo: 64, size: 34 });
    const pressAt: Pt = st.P(-0.98, 0, 4.86);
    table(st, pressAt, { w: 0.5, d: 0.4, h: 0.5, tone: 0.5, on: (top) => copyingPress(st, top.c(0.5, 1, 0.5), st.eh(pressAt[1]) * 0.36) });
    const clerks: [number, 1 | -1, string, Record<string, string>][] = [
      [-1.5, 1, 'clerk-a', { dress: 'suit', hair: 'parted', build: 'slight' }],
      [-0.48, -1, 'clerk-b', { dress: 'suit', hair: 'short', build: 'medium', face: 'moustache' }],
    ];
    for (const [X, facing, id, look] of clerks) {
      const foot = st.P(X, 0, 4.9);
      st.item(foot[1] + 0.3, () => drawFigure(pen, { x: foot[0], y: foot[1], scale: Math.round(st.eh(foot[1]) * 1.07), character: id, look, pose: 'carrying', facing, court: st.court }));
    }

    // The stair head: the well of the stairs, the first steps going down into it toward us, and the rail round it.
    const wellX = 0.1;
    const wellX1 = room.XR - 0.02;
    const wellZ0 = 3.2;
    const wellZ1 = 4.78;
    const mouth: Pt[] = [st.P(wellX, 0, wellZ1), st.P(wellX1, 0, wellZ1), st.P(wellX1, 0, wellZ0), st.P(wellX, 0, wellZ0)];
    st.wall(() => {
      st.clear(mouth);
      pen.tone(mouth, 0.93, { angle: -76 });
      for (let i = 0; i < 3; i++) {
        const za = wellZ1 - i * 0.2;
        const zb = za - 0.2;
        const Y = -i * 0.115;
        const tread: Pt[] = [st.P(wellX, Y, za), st.P(wellX1, Y, za), st.P(wellX1, Y, zb), st.P(wellX, Y, zb)];
        pen.erase(tread);
        pen.tone(tread, 0.1 + i * 0.22, { angle: 3 });
        pen.poly(tread, true, { passes: 2 });
      }
      pen.poly(mouth, true, { passes: 3, w: WIDTH.bold });
    });
    const rail = (a: P3, b: P3, bars: number): void => {
      for (let i = 1; i < bars; i++) {
        const t = i / bars;
        const foot: P3 = [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t];
        st.post(foot, [foot[0], 0.52, foot[2]], 0.018, 0.5, { passes: 1 });
      }
      st.post([a[0], 0.54, a[2]], [b[0], 0.54, b[2]], 0.045, 0.7, { passes: 2 });
      for (const p of [a, b]) {
        st.post([p[0], 0, p[2]], [p[0], 0.64, p[2]], 0.055, 0.7, { passes: 3 });
        const knob = st.P(p[0], 0.67, p[2]);
        pen.specks(knob[0], knob[1], 1, 4, { w: WIDTH.heavy });
      }
    };
    st.item(st.floorY(wellZ1), () => rail([wellX, 0, wellZ1], [wellX, 0, wellZ0], 7));
    st.item(st.floorY(wellZ0), () => rail([wellX, 0, wellZ0], [wellX1, 0, wellZ0], 8));
  },
};

// ---------------------------------------------------------------- the lumber-room

const LUMBER_HORIZON = 196;

const lumberRoom: Plate = {
  id: 'lumber_room',
  anchors: {
    shelf: spot(360, 262),
    candle: spot(596, 238),
    forms: spot(214, 470),
    threshold: spot(500, 584),
    left: stand(318, 520, LUMBER_HORIZON),
    centre: stand(520, 496, LUMBER_HORIZON),
    right: stand(716, 528, LUMBER_HORIZON),
  },
  // Nobody can stand upright in here.
  stand: { left: { pose: 'bowed' }, centre: { pose: 'bowed' }, right: { pose: 'bowed' } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, LUMBER_HORIZON], depth: 900, skew: 0.012, splay: -0.03 });
    st.lightSide = 1;
    // A cupboard of a room, and a ceiling lower than a man.
    const room = st.room({ back: [240, 760, 452], height: 1.06, boards: 5 });
    const e = st.eh(452);

    // The candle on the shelf: all the light there is.
    const upper = 0.74;
    const lower = 0.42;
    const candleAt = room.on('back', 0.685, upper);
    lamp(st, [candleAt[0], candleAt[1] - 34], { kind: 'candle', size: 32, halo: 82 });

    // Two shelves on the back wall, and what is on them: empty ink bottles in rows, bundles of old forms.
    st.wall(() => {
      const r = st.rnd.fork('lumber');
      for (const [h, a, b] of [[upper, 0.05, 0.95], [lower, 0.05, 0.62]] as [number, number, number][]) {
        // What stands on the shelf first, then the board in front of its feet.
        if (h === upper) {
          for (let i = 0; i < 8; i++) {
            const p = room.on('back', 0.09 + i * 0.058 + r.range(-0.006, 0.006), h);
            if (i === 5) inkBottle(st, [p[0], p[1] - 2], e * 0.14, true);
            else inkBottle(st, p, e * r.range(0.15, 0.18));
          }
          const p = room.on('back', 0.86, h);
          bundle(st, p, e * 0.2, e * 0.13, 0.08);
        } else {
          bundle(st, room.on('back', 0.14, h), e * 0.24, e * 0.2, -0.05);
          bundle(st, room.on('back', 0.32, h), e * 0.2, e * 0.12, 0.1);
          for (let i = 0; i < 3; i++) inkBottle(st, room.on('back', 0.45 + i * 0.058, h), e * 0.16);
        }
        const board = room.quad('back', a, b, h - 0.035, h);
        st.clear(board);
        pen.hatch(board, { gap: 3, angle: 4, w: WIDTH.fine });
        pen.poly(board, true, { passes: 3 });
        for (const u of [0.08, 0.5, 0.92]) {
          const p = within(board, u, 1);
          pen.poly([p, [p[0], p[1] + e * 0.1], [p[0] + e * 0.07, p[1]]], true, { passes: 2 });
        }
      }
      // Wax down the front of the shelf under the candle.
      for (const dx of [-3, 4]) pen.line([candleAt[0] + dx, candleAt[1]], [candleAt[0] + dx * 1.3, candleAt[1] + r.range(10, 22)], { passes: 2, w: WIDTH.line, over: 0 });
    });

    // On the floor: forms heaped in both corners, bottles that have rolled.
    const heap = (at: Pt, items: [number, number, number, number, number][]): void => {
      st.item(at[1], () => {
        for (const [dx, dy, w, h, lean] of items) bundle(st, [at[0] + dx, at[1] + dy], w, h, lean);
      });
    };
    heap([214, 500], [[-40, -34, 120, 70, 0.05], [50, -22, 96, 44, -0.1], [-66, 4, 110, 52, 0.12], [30, 16, 124, 40, 0]]);
    heap([822, 506], [[10, -30, 110, 86, -0.06], [-30, 12, 120, 46, 0.1]]);
    st.item(560, () => {
      inkBottle(st, [400, 560], 46, true);
      inkBottle(st, [640, 574], 50);
      inkBottle(st, [694, 580], 44, true);
      // Loose sheets.
      for (const [x, y, t] of [[470, 572, 0.2], [560, 548, -0.3], [300, 584, 0.1]] as [number, number, number][]) {
        const q: Pt[] = [[x - 34, y - 9 + t * 8], [x + 30, y - 12 - t * 8], [x + 40, y + 8 - t * 6], [x - 28, y + 12 + t * 6]];
        st.clear(q);
        pen.poly(q, true, { passes: 2 });
        for (const v of [0.3, 0.55, 0.8]) pen.line(within(q, 0.12, v), within(q, 0.8, v), { passes: 1, w: WIDTH.hair, over: 0 });
      }
    });

    // We look in from the corridor: the two posts of the door, and the sill.
    st.item(PLATE_H + 40, () => {
      const jambs: Pt[][] = [
        [[10, 8], [56, 8], [50, 592], [10, 592]],
        [[944, 8], [990, 8], [990, 592], [950, 592]],
      ];
      const sill: Pt[] = [[10, 572], [990, 572], [990, 594], [10, 594]];
      for (const j of jambs) {
        st.clear(j);
        pen.hatch(j, { gap: 5, angle: -86, w: WIDTH.fine, len: 240 });
        pen.poly(j, true, { passes: 3, w: WIDTH.bold });
      }
      st.clear(sill);
      pen.hatch(sill, { gap: 4, angle: 2, w: WIDTH.fine, len: 300 });
      pen.poly(sill, true, { passes: 3, w: WIDTH.bold });
    });
  },
};

// ---------------------------------------------------------------- a desk seen close

/**
 * A desk looked down on from close by, so that what lies on it can be read.
 * It runs off both sides of the page. `bare` are the shapes on it that the
 * hatching of its top leaves alone: papers, and the pool of the lamp.
 */
function closeDesk(st: Stage, z0: number, z1: number, tone: number, bare: readonly (readonly Pt[])[], onTop: (place: (X: number, Z: number) => Pt) => void): void {
  const H = 0.5;
  st.item(PLATE_H, () => {
    const pen = st.pen;
    const b = st.boxAt(-2.4, 0, z0, 4.8, H, z1 - z0);
    const page = (poly: readonly Pt[]): Pt[] => clipToRect(poly, 8, 8, PLATE_W - 8, PLATE_H - 8);
    st.clear(page(b.hull));
    const top = page(b.faces.top ?? []);
    st.shade(top, tone, { angle: 6, holes: bare, len: 220 });
    // The grain of the wood, running the length of it.
    for (const k of [0.22, 0.5, 0.8]) pen.line(mix(b.c(0.2, 1, k), b.c(0.8, 1, k), 0.05), mix(b.c(0.2, 1, k), b.c(0.8, 1, k), 0.95), { passes: 1, w: WIDTH.hair, mask: bare, wob: 2.5 });
    const back = page([b.c(0, 1, 1), b.c(1, 1, 1), b.c(1, 1, 0.97), b.c(0, 1, 0.97)]);
    if (back.length > 1) pen.line(back[0] as Pt, back[1] as Pt, { passes: 3, w: WIDTH.bold });
    // Its front edge and the drawers under it, if they are on the page at all.
    const front = page(b.faces.front ?? []);
    if (front.length > 2) {
      st.shade(front, Math.min(0.9, tone * 1.5), { angle: -80 });
      pen.line(front[0] as Pt, front[1] as Pt, { passes: 4, w: WIDTH.bold });
      const y0 = (front[0] as Pt)[1];
      for (const x of [140, 500, 860]) {
        const d: Pt[] = [[x - 150, y0 + 14], [x + 150, y0 + 14], [x + 156, PLATE_H + 30], [x - 156, PLATE_H + 30]];
        pen.poly(page(d), false, { passes: 2 });
        pen.specks(x, y0 + 40, 5, 6, { w: WIDTH.heavy });
      }
    }
    onTop((X, Z) => st.P(X, H, Z));
  });
}

/** A sheet lying on the close desk: its middle, its size in eye-heights and how far it is turned. Top left first, as writtenSheet wants it. */
function sheetOn(st: Stage, X: number, Z: number, w: number, l: number, turn: number): Pt[] {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const at = (dx: number, dz: number): Pt => st.P(X + dx * c - dz * s, 0.5, Z + dx * s + dz * c);
  return [at(-w / 2, l / 2), at(w / 2, l / 2), at(w / 2, -l / 2), at(-w / 2, -l / 2)];
}

/** A pen lying on the desk, from its nib to its end. */
function penOn(st: Stage, a: Pt, b: Pt): void {
  const pen = st.pen;
  const barrel = strip(mix(a, b, 0.14), b, 5, 6.5);
  st.clear(barrel);
  pen.tone(barrel, 0.85, { angle: 30, gap: 0.8 });
  pen.poly(barrel, true, { passes: 2 });
  pen.line(a, mix(a, b, 0.16), { passes: 3, w: WIDTH.bold, over: 0 });
}

/** An inkwell: a squat glass with a dark mouth. */
function inkwell(st: Stage, at: Pt, s: number): void {
  const pen = st.pen;
  const [x, y] = at;
  const body: Pt[] = [[x - s * 0.5, y - s * 0.55], [x + s * 0.5, y - s * 0.55], [x + s * 0.58, y], [x - s * 0.58, y]];
  const mouth = oval(x, y - s * 0.58, s * 0.3, s * 0.12, 8);
  st.clear(hull([...body, ...mouth]));
  pen.tone(body, 0.55, { angle: -70 });
  pen.poly(body, true, { passes: 3 });
  pen.tone(mouth, 0.95, { angle: 10 });
  pen.curve(mouth, true, { passes: 2 });
}

// ---------------------------------------------------------------- the desk at night, and the Submission

const DESK_HORIZON = 30;

const deskAtNight: Plate = {
  id: 'desk',
  anchors: {
    pages: spot(560, 392),
    lamp: spot(214, 250),
    at_desk: stand(600, 516, DESK_HORIZON),
  },
  // He sits to it.
  stand: { at_desk: { pose: 'sitting', facing: -1, order: 300 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, DESK_HORIZON], depth: 950 });
    st.lightSide = -1;
    const room = st.room({ back: [-300, 1300, 322], height: 2, tones: { back: 0.62, left: 0.7, right: 0.7, floor: 0.6, ceiling: 0.8 }, boards: 0 });

    // The window behind him: night.
    windowOn(st, room, { wall: 'back', at: 0.69, w: 0.9, sill: 0.56, top: 1.1, panes: [2, 1], night: true, curtains: true });

    // The lamp, and the pool it makes on the desk.
    const Z0 = 1.0;
    const Z1 = 1.84;
    const foot = st.P(-0.5, 0.5, 1.56);
    const size = 118;
    const flame: Pt = [foot[0], foot[1] - size];
    lamp(st, flame, { kind: 'table', size, halo: 170, y: PLATE_H + 1 });
    const pool = disc(st, -0.24, 0.5, 1.5, 0.6, 14);

    // The pages of the Submission: the one he is on, the ones he has written, the ones he has given up.
    const current = sheetOn(st, 0.08, 1.3, 0.25, 0.36, 0.06);
    const written = [sheetOn(st, 0.5, 1.52, 0.25, 0.36, -0.22), sheetOn(st, 0.44, 1.46, 0.25, 0.36, -0.1), sheetOn(st, -0.2, 1.6, 0.25, 0.36, 0.3)];
    closeDesk(st, Z0, Z1, 0.66, [pool, current, ...written], (place) => {
      // Inside the pool the wood is only lightly shaded.
      st.shade(pool, 0.16, { angle: 6, holes: [current, ...written], gap: 1.4 });
      pen.curve(pool, true, { passes: 1, w: WIDTH.fine, mask: [current, ...written] });
      written.forEach((q, i) => writtenSheet(st, q, 9, { struck: i === 2 ? 5 : 1, margin: true }));
      writtenSheet(st, current, 5, { struck: 1, margin: true });
      penOn(st, within(current, 0.7, 0.56), place(0.36, 1.12));
      inkwell(st, place(-0.2, 1.22), 46);
      // One page screwed up and thrown aside.
      const ball = place(0.46, 1.08);
      const crumple = oval(ball[0], ball[1] - 14, 26, 18, 9).map((p, i) => [p[0] + (i % 2) * 5, p[1] - (i % 3) * 3] as Pt);
      st.clear(crumple);
      pen.poly(crumple, true, { passes: 3 });
      pen.poly([crumple[0] as Pt, crumple[4] as Pt, crumple[7] as Pt, crumple[2] as Pt, crumple[5] as Pt], false, { passes: 1, w: WIDTH.fine });
      pen.hatch(crumple, { gap: 5, angle: -50, w: WIDTH.hair });
    });
  },
};

// ---------------------------------------------------------------- the calendar, and the two columns

const calendar: Plate = {
  id: 'calendar',
  anchors: {
    leaf: spot(500, 160),
    columns: spot(500, 440),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, 46], depth: 900 });
    st.lightSide = -1;
    const ZW = 1.62;
    const wallY = 46 + 900 / ZW;
    const room = st.room({ back: [-420, 1420, wallY], height: 1.6, tones: { back: 0.1 }, boards: 0, without: ['left', 'right', 'ceiling', 'floor'] });
    void room;
    const W = (X: number, Y: number): Pt => st.P(X, Y, ZW);

    // The calendar: a card on a nail, the pad of leaves on it, the stubs of the ones torn off.
    const card: Pt[] = [W(-0.26, 1.075), W(0.26, 1.075), W(0.26, 0.545), W(-0.26, 0.545)];
    const leaf: Pt[] = [W(-0.215, 0.975), W(0.215, 0.975), W(0.22, 0.59), W(-0.21, 0.585)];
    st.light(card);
    st.wall(() => {
      const r = st.rnd.fork('calendar');
      st.clear(card, 2);
      pen.tone(card, st.court ? 0.4 : 0.72, { angle: -60, holes: [leaf] });
      pen.poly(card, true, { passes: 3, w: WIDTH.bold });
      const nail = W(0, 1.035);
      pen.specks(nail[0], nail[1], 1.2, 6, { w: WIDTH.heavy });
      pen.line(nail, W(0.004, 1.11), { passes: 2, w: WIDTH.line, over: 0 });
      // The stubs: a ragged strip along the top of the pad.
      const stub: Pt[] = [];
      for (let i = 0; i <= 12; i++) {
        const p = mix(W(-0.215, 0.99), W(0.215, 0.99), i / 12);
        stub.push([p[0], p[1] + (i % 2 === 0 ? -1 : 1) * r.range(1.5, 5)]);
      }
      st.clear(leaf);
      pen.poly(stub, false, { passes: 3, w: WIDTH.line, over: 0 });
      pen.line(W(-0.215, 0.975), W(0.215, 0.975), { passes: 2, w: WIDTH.line, over: 0 });
      // The leaves still to come: their edges, under the one that shows.
      for (const k of [1, 2, 3]) pen.line(W(-0.21 + k * 0.004, 0.585 - k * 0.008), W(0.22 + k * 0.003, 0.59 - k * 0.008), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.poly(leaf, true, { passes: 3 });
      // The month, in a band, and its days in rows: those gone are struck out.
      const band = part(leaf, 0.06, 0.94, 0.05, 0.25);
      pen.tone(band, 0.86, { angle: -30 });
      pen.poly(band, true, { passes: 2 });
      let day = 0;
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 7; i++) {
          if ((j === 0 && i < 2) || (j === 4 && i > 4)) continue;
          day++;
          const p = within(leaf, 0.12 + i * 0.127, 0.37 + j * 0.13);
          const s = 7;
          pen.poly([[p[0] - s * 0.6, p[1] - s], [p[0] + s * 0.5, p[1] - s], [p[0] - s * 0.2, p[1] + s], [p[0] + s * 0.6, p[1] + s * 0.9]], false, { passes: 1, w: WIDTH.line, wob: 1.2, over: 0, ink: i === 6 ? 'stampRed' : 'ink' });
          if (day < 13) pen.line([p[0] - s * 1.4, p[1] + s * 1.2], [p[0] + s * 1.4, p[1] - s * 1.2], { passes: 1, w: WIDTH.fine, over: 1 });
        }
      }
      // The corner that has begun to lift.
      const c = leaf[2] as Pt;
      pen.curve([[c[0] - 30, c[1]], [c[0] - 12, c[1] - 9], [c[0], c[1] - 28]], false, { passes: 2 });
    });

    // The desk under it, and the book open on the desk: two columns of entries, the bank's and the other.
    const bankPage: Pt[] = [st.P(-0.42, 0.5, 1.46), st.P(-0.012, 0.5, 1.46), st.P(-0.012, 0.5, 1.0), st.P(-0.42, 0.5, 1.0)];
    const courtPage: Pt[] = [st.P(0.012, 0.5, 1.46), st.P(0.42, 0.5, 1.46), st.P(0.42, 0.5, 1.0), st.P(0.012, 0.5, 1.0)];
    const cover: Pt[] = [st.P(-0.45, 0.5, 1.49), st.P(0.45, 0.5, 1.49), st.P(0.45, 0.5, 0.975), st.P(-0.45, 0.5, 0.975)];
    closeDesk(st, 0.7, ZW - 0.02, 0.5, [cover], (place) => {
      st.clear(cover);
      pen.tone(cover, 0.8, { angle: -40, holes: [bankPage, courtPage] });
      pen.poly(cover, true, { passes: 3, w: WIDTH.bold });
      writtenSheet(st, bankPage, 8, { from: 0.2, ink: 'blueBlack' });
      writtenSheet(st, courtPage, 8, { from: 0.2, struck: 2 });
      for (const [q, ink] of [[bankPage, 'ink'], [courtPage, 'red']] as [Pt[], 'ink' | 'red'][]) {
        // The heading, ruled off; and the rule down the side for the figures.
        pen.line(within(q, 0.05, 0.17), within(q, 0.95, 0.17), { passes: 2, w: WIDTH.line, ink, over: 0 });
        pen.line(within(q, 0.05, 0.19), within(q, 0.95, 0.19), { passes: 1, w: WIDTH.fine, ink, over: 0 });
        pen.line(within(q, 0.8, 0.17), within(q, 0.8, 0.98), { passes: 1, w: WIDTH.fine, ink, over: 0 });
        pen.scribble(part(q, 0.25, 0.7, 0.06, 0.13), { gap: 2.2, angle: 4, ink: ink === 'red' ? 'stampRed' : 'ink', w: WIDTH.line });
      }
      // The gutter between the two pages.
      pen.line(mix(bankPage[1] as Pt, courtPage[0] as Pt, 0.5), mix(bankPage[2] as Pt, courtPage[3] as Pt, 0.5), { passes: 3, w: WIDTH.bold, over: 0 });
      penOn(st, place(0.5, 1.12), place(0.7, 1.36));
      inkwell(st, place(0.62, 1.5), 36);
      // Last month's leaf, torn off and left lying.
      const torn = sheetOn(st, -0.64, 1.3, 0.24, 0.3, 0.4);
      st.clear(torn);
      pen.poly(torn, true, { passes: 2 });
      pen.tone(part(torn, 0.08, 0.92, 0.06, 0.26), 0.8, { angle: -30 });
      for (const v of [0.45, 0.62, 0.79]) pen.line(within(torn, 0.12, v), within(torn, 0.88, v), { passes: 1, w: WIDTH.fine, over: 0, wob: 1.4 });
    });
  },
};

export const bankPlates: readonly Plate[] = [office, corridor, lumberRoom, deskAtNight, calendar];
