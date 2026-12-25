// Plates of the lodging house: K.'s bedroom by lamplight, Frau Grubach's
// living room, Fräulein Bürstner's room, the hall and the dining room. The
// plates of the bank (and the two close views of a desk) are in
// ./lodging-bank.ts and are gathered into the same list here. Odd pieces of
// furniture that the common kit lacks are in ./lodging-kit.ts.

import type { Pt } from '../pen.ts';
import { WIDTH, hull, oval } from '../pen.ts';
import type { Box, Plate, Room, Stage } from '../plate.ts';
import { bed, chair, door, frameOn, lamp, spot, stand, table, wardrobe, windowOn } from '../plate.ts';
import { bedroomAnchors, drawBedroom } from './first.ts';
import { bankPlates } from './lodging-bank.ts';
import { casements, chinaCabinet, coatStand, disc, hardHat, longcaseClock, part, photograph, plantStand, rug, sofa, within } from './lodging-kit.ts';

/**
 * The house across the street as it shows in a window: its roof line, a row of
 * windows, and in one of them the people who have come to watch. `watchers`
 * is how many heads are at that window.
 */
export function houseOpposite(st: Stage, q: readonly Pt[], watchers: number): void {
  const pen = st.pen;
  const at = (u: number, v: number): Pt => within(q, u, v);
  pen.line(at(0, 0.2), at(1, 0.14), { passes: 2, w: WIDTH.fine, over: 0 });
  pen.hatch([at(0, 0.2), at(1, 0.14), at(1, 1), at(0, 1)], { gap: 5, angle: -80, skip: 0.2 });
  for (const [u, lit] of [[0.06, false], [0.36, true], [0.76, false]] as [number, boolean][]) {
    const wide = lit ? 0.3 : 0.17;
    const w: Pt[] = [at(u, 0.34), at(u + wide, 0.33), at(u + wide, 0.76), at(u, 0.77)];
    pen.erase(w);
    if (!lit) pen.tone(w, 0.75, { angle: -40 });
    pen.poly(w, true, { passes: 2, w: WIDTH.fine });
    if (!lit) continue;
    for (let i = 0; i < watchers; i++) {
      const h = at(u + (wide * (i + 0.5)) / watchers, 0.5 - (i === 2 ? 0.05 : 0));
      const size = Math.abs(at(0, 1)[1] - at(0, 0)[1]) * 0.035;
      pen.scribble(oval(h[0], h[1], size * 0.8, size, 7), { gap: 1.2, w: WIDTH.line });
      const foot = at(u + (wide * (i + 0.5)) / watchers, 0.76);
      pen.scribble([[foot[0] - size * 1.5, foot[1]], [h[0] - size * 1.1, h[1] + size * 1.6], [h[0] + size * 1.1, h[1] + size * 1.6], [foot[0] + size * 1.5, foot[1]]], { gap: 1.4, w: WIDTH.line });
    }
  }
}

// ---------------------------------------------------------------- K.'s bedroom by lamplight

const bedroomNight: Plate = {
  id: 'bedroom_night',
  anchors: bedroomAnchors,
  draw: (st) => drawBedroom(st, true),
};

// ---------------------------------------------------------------- Frau Grubach's living room

const PARLOUR_HORIZON = 250;

const parlour: Plate = {
  id: 'parlour',
  anchors: {
    table: spot(650, 424),
    window: spot(650, 262),
    sofa: spot(318, 386),
    cabinet: spot(492, 300),
    door_bedroom: spot(122, 330),
    door_hall: spot(896, 330),
    at_table: stand(748, 474, PARLOUR_HORIZON),
    by_window: stand(566, 440, PARLOUR_HORIZON),
    middle: stand(440, 548, PARLOUR_HORIZON),
  },
  // Whoever is at the table is sitting at it, on the chair that stands there, looking in at the room.
  stand: { at_table: { pose: 'sitting', facing: -1, order: 480 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [470, PARLOUR_HORIZON], depth: 900, skew: -0.01, splay: -0.012 });
    st.lightSide = 1;
    const room = st.room({ back: [210, 800, 404], height: 1.8, boards: 11 });

    // A door each side: K.'s room on the left, standing a little open, and the hall on the right.
    door(st, room, { wall: 'left', at: 0.45, span: 0.19, open: 0.28, beyond: 'dark' });
    door(st, room, { wall: 'right', at: 0.4, span: 0.18 });

    // The window, open, and the house opposite: the old woman has fetched an old man to watch with her.
    windowOn(st, room, { wall: 'back', at: 0.745, w: 0.9, sill: 0.56, top: 1.5, panes: [1, 1], wedge: 1.15, view: (q) => houseOpposite(st, q, 2) });
    casements(st, room, 0.745, 0.9, 0.56, 1.5, 0.86);

    // Photographs, over the sofa and wherever else there was wall.
    const frames: [number, number, number, number][] = [
      [0.045, 0.1, 1.1, 1.42],
      [0.115, 0.2, 1.22, 1.54],
      [0.215, 0.27, 1.02, 1.3],
      [0.285, 0.34, 1.2, 1.5],
      [0.125, 0.19, 0.94, 1.16],
      [0.215, 0.27, 1.36, 1.56],
    ];
    st.wall(() => {
      for (const [a, b, h0, h1] of frames) photograph(st, room.quad('back', a, b, h0, h1));
    });

    // Too much furniture. Along the back wall: the sofa, the cabinet of china, the clock in its case.
    sofa(st, [318, 416], { w: 1.15, tone: 0.55, lace: true });
    chinaCabinet(st, [492, 419], { w: 0.72, h: 1.34 });
    longcaseClock(st, [772, 422], 1.34);

    // The small table at the window, laid with K.'s breakfast, which the warders are eating.
    table(st, [650, 452], {
      w: 0.54,
      d: 0.4,
      tone: 0.4,
      on: (top) => {
        const e = st.eh(452);
        // The coffee pot.
        const j = top.c(0.74, 1, 0.55);
        const pot: Pt[] = [[j[0] - e * 0.035, j[1] - e * 0.2], [j[0] - e * 0.06, j[1] - e * 0.08], [j[0] - e * 0.05, j[1]], [j[0] + e * 0.05, j[1]], [j[0] + e * 0.06, j[1] - e * 0.08], [j[0] + e * 0.035, j[1] - e * 0.2]];
        st.clear(pot);
        pen.curve([...pot, pot[0] as Pt], false, { passes: 3 });
        pen.curve([[j[0] - e * 0.05, j[1] - e * 0.14], [j[0] - e * 0.11, j[1] - e * 0.17], [j[0] - e * 0.12, j[1] - e * 0.2]], false, { passes: 2 });
        pen.curve([[j[0] + e * 0.045, j[1] - e * 0.17], [j[0] + e * 0.11, j[1] - e * 0.11], [j[0] + e * 0.055, j[1] - e * 0.04]], false, { passes: 2 });
        st.shade(pot, 0.5, { angle: -70 });
        // A plate with a roll on it, a cup.
        const [X, Z] = st.ground([650, 452]);
        const plate = disc(st, X - 0.1, 0.47, Z + 0.16, 0.085);
        st.clear(plate);
        pen.curve(plate, true, { passes: 2 });
        const c = top.c(0.3, 1, 0.4);
        pen.scribble(oval(c[0], c[1] - e * 0.012, e * 0.04, e * 0.018, 7), { gap: 1.5, angle: 10 });
        const cup = top.c(0.52, 1, 0.75);
        pen.poly([[cup[0] - e * 0.03, cup[1] - e * 0.05], [cup[0] - e * 0.022, cup[1]], [cup[0] + e * 0.022, cup[1]], [cup[0] + e * 0.03, cup[1] - e * 0.05]], true, { passes: 2 });
      },
    });
    chair(st, [770, 478], { facing: 'left' });

    // In the foreground: her armchair, with the basket of stockings beside it; and the fern.
    rug(st, [st.P(-0.75, 0, 4.5), st.P(0.85, 0, 4.5), st.P(1.0, 0, 3.05), st.P(-0.9, 0, 3.05)], 0.16);
    sofa(st, [176, 582], { w: 0.6, tone: 0.5, lace: true });
    st.item(586, () => {
      const e = st.eh(586);
      const b: Pt = [322, 586];
      const basket: Pt[] = [[b[0] - e * 0.11, b[1] - e * 0.1], [b[0] - e * 0.08, b[1] + e * 0.01], [b[0] + e * 0.08, b[1] + e * 0.01], [b[0] + e * 0.11, b[1] - e * 0.1]];
      const heap: Pt[] = [[b[0] - e * 0.1, b[1] - e * 0.1], [b[0] - e * 0.04, b[1] - e * 0.16], [b[0] + e * 0.03, b[1] - e * 0.14], [b[0] + e * 0.1, b[1] - e * 0.1]];
      st.clear(hull([...basket, ...heap]));
      pen.cross(basket, { gap: 4.5, angle: -40, w: WIDTH.fine });
      pen.poly(basket, true, { passes: 3 });
      pen.curve(heap, false, { passes: 2 });
      // A stocking hanging out of it, with the darning egg still in the toe.
      const sock: Pt[] = [[b[0] + e * 0.03, b[1] - e * 0.14], [b[0] + e * 0.13, b[1] - e * 0.09], [b[0] + e * 0.15, b[1] + e * 0.0], [b[0] + e * 0.2, b[1] + e * 0.012]];
      pen.curve(sock, false, { passes: 3, w: WIDTH.bold });
    });
    plantStand(st, [905, 566]);
  },
};

// ---------------------------------------------------------------- Fräulein Bürstner's room

const BURSTNER_HORIZON = 248;

const burstner: Plate = {
  id: 'burstner',
  anchors: {
    nighttable: spot(540, 468),
    bed: spot(205, 470),
    photographs: spot(478, 236),
    window: spot(684, 250),
    door: spot(866, 330),
    behind_table: stand(540, 478, BURSTNER_HORIZON),
    by_photographs: stand(580, 426, BURSTNER_HORIZON),
    middle: stand(722, 548, BURSTNER_HORIZON),
  },
  // Whoever is behind the table is drawn after the chair there and before the table.
  stand: { behind_table: { facing: -1, order: 484 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [520, BURSTNER_HORIZON], depth: 900, skew: 0.012, splay: -0.01 });
    st.lightSide = 1;
    const room = st.room({ back: [300, 780, 400], height: 1.76, boards: 9 });

    door(st, room, { wall: 'right', at: 0.42, span: 0.18, open: 0.35, beyond: 'dark' });
    // A glass on the wall by the bed.
    frameOn(st, room, 'left', 0.5, 0.62, 0.86, 1.42, 0.14, (q) => {
      st.pen.line(within(q, 0.25, 0.7), within(q, 0.6, 0.25), { passes: 1, w: WIDTH.fine });
      st.pen.line(within(q, 0.45, 0.8), within(q, 0.8, 0.4), { passes: 1, w: WIDTH.fine });
    });

    // The window, and on its latch a white blouse. Opposite, the two old people have been joined by a third.
    const win = windowOn(st, room, { wall: 'back', at: 0.8, w: 0.84, sill: 0.56, top: 1.5, panes: [2, 3], wedge: 1.1, view: (q) => houseOpposite(st, q, 3) });
    st.wall(() => {
      const e = st.eh(400);
      const hook = within(win, 0.5, 0.2);
      const [x, y] = hook;
      // On a hanger: the shoulders, the sleeves hanging, the waist drawn in.
      const blouse: Pt[] = [[x - e * 0.03, y + e * 0.03], [x - e * 0.17, y + e * 0.1], [x - e * 0.25, y + e * 0.42], [x - e * 0.17, y + e * 0.45], [x - e * 0.13, y + e * 0.26], [x - e * 0.1, y + e * 0.52], [x + e * 0.1, y + e * 0.52], [x + e * 0.13, y + e * 0.26], [x + e * 0.17, y + e * 0.45], [x + e * 0.25, y + e * 0.42], [x + e * 0.17, y + e * 0.1], [x + e * 0.03, y + e * 0.03]];
      st.clear(blouse, 1.5);
      pen.poly(blouse, true, { passes: 3, w: WIDTH.line });
      pen.curve([[x, y - e * 0.05], [x + e * 0.03, y - e * 0.02], [x, y + e * 0.03]], false, { passes: 2, w: WIDTH.fine });
      pen.line([x, y + e * 0.05], [x + 1, y + e * 0.5], { passes: 1, w: WIDTH.fine });
      pen.poly([[x - e * 0.05, y + e * 0.04], [x, y + e * 0.11], [x + e * 0.05, y + e * 0.04]], false, { passes: 2, w: WIDTH.fine });
      for (const dx of [-0.07, 0.06]) pen.line([x + e * dx, y + e * 0.2], [x + e * dx * 1.1, y + e * 0.48], { passes: 1, w: WIDTH.fine, wob: 1.5 });
    });

    // Her photographs, pinned on a mat on the wall.
    const mat = room.quad('back', 0.24, 0.5, 0.86, 1.52);
    st.wall(() => {
      st.clear(mat);
      const cards: Pt[][] = [];
      const r = st.rnd.fork('mat');
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          if (i === 2 && j === 2) continue;
          const u = 0.06 + i * 0.32 + r.range(-0.015, 0.015);
          const v = 0.06 + j * 0.31 + r.range(-0.015, 0.015);
          const tall = (i + j) % 2 === 0;
          const tilt = r.range(-0.02, 0.02);
          cards.push([within(mat, u, v + tilt), within(mat, u + (tall ? 0.2 : 0.27), v - tilt), within(mat, u + (tall ? 0.2 : 0.27), v + (tall ? 0.27 : 0.2) - tilt), within(mat, u, v + (tall ? 0.27 : 0.2) + tilt)]);
        }
      }
      st.shade(mat, 0.5, { angle: -20, holes: cards });
      pen.poly(mat, true, { passes: 3 });
      for (const c of cards) {
        photograph(st, c, false);
        const pin = within(c, 0.5, 0.06);
        pen.specks(pin[0], pin[1], 0.4, 2, { w: WIDTH.bold });
      }
    });

    // The wardrobe in the corner, and the bed along the wall, made.
    wardrobe(st, [352, 412], { w: 0.62, d: 0.34, h: 1.34, tone: 0.55 });
    const mattress = bed(st, [205, 540], { along: 'z', head: 'far', len: 1.3, w: 0.62 });
    // The Inspector's hard round hat, on the bed.
    st.item(540.2, () => hardHat(st, mattress.c(0.55, 1.25, 0.2), 52));
    rug(st, [st.P(-0.7, 0, 4.3), st.P(-0.22, 0, 4.3), st.P(-0.2, 0, 3.3), st.P(-0.72, 0, 3.3)], 0.16);

    // The night table, pulled into the middle of the room to be a desk: a candle, matches, a book, a pincushion.
    chair(st, [562, 482], { facing: 'left' });
    table(st, [540, 522], {
      w: 0.46,
      d: 0.36,
      h: 0.46,
      tone: 0.4,
      on: (top) => {
        const e = st.eh(522);
        const c = top.c(0.13, 1, 0.5);
        const stick: Pt[] = [[c[0] - e * 0.012, c[1] - e * 0.19], [c[0] + e * 0.012, c[1] - e * 0.19], [c[0] + e * 0.014, c[1] - e * 0.02], [c[0] - e * 0.014, c[1] - e * 0.02]];
        const holder = oval(c[0], c[1] - e * 0.008, e * 0.05, e * 0.016, 8);
        st.clear(hull([...stick, ...holder]));
        pen.poly(stick, true, { passes: 3 });
        pen.curve(holder, true, { passes: 3 });
        pen.line([c[0], c[1] - e * 0.19], [c[0] + 1, c[1] - e * 0.225], { passes: 2, w: WIDTH.fine });
        // The book, lying shut.
        const [X, Z] = st.ground([540, 522]);
        const book = st.boxAt(X - 0.03, 0.46, Z + 0.1, 0.17, 0.03, 0.14);
        st.solid(book, 0.7, { passes: 2 });
        // The pincushion, and the matches.
        const p = top.c(0.82, 1, 0.35);
        const cushion: Pt[] = [[p[0] - e * 0.035, p[1]], [p[0] - e * 0.03, p[1] - e * 0.03], [p[0], p[1] - e * 0.045], [p[0] + e * 0.03, p[1] - e * 0.03], [p[0] + e * 0.035, p[1]]];
        st.clear(cushion);
        pen.hatch(cushion, { gap: 2.2, angle: -50, ink: 'red', w: WIDTH.fine });
        pen.curve(cushion, false, { passes: 3 });
        for (const dx of [-0.018, 0.0, 0.016]) pen.line([p[0] + e * dx, p[1] - e * 0.035], [p[0] + e * dx * 2.4, p[1] - e * 0.085], { passes: 1, w: WIDTH.fine, over: 0 });
        const m = top.c(0.4, 1, 0.2);
        pen.poly([[m[0] - e * 0.025, m[1] - e * 0.012], [m[0] + e * 0.025, m[1] - e * 0.014], [m[0] + e * 0.027, m[1]], [m[0] - e * 0.023, m[1] + e * 0.002]], true, { passes: 2 });
      },
    });
  },
};

// ---------------------------------------------------------------- the hall

const HALL_HORIZON = 245;

/** Marks a shut door (its opening `q`) as glazed in its upper half. */
function glazed(st: Stage, q: readonly Pt[]): void {
  const pane = part(q, 0.16, 0.84, 0.08, 0.5);
  st.light(pane);
  st.wall(() => {
    const pen = st.pen;
    st.clear(pane);
    pen.hatch(pane, { gap: 6, angle: -40, w: WIDTH.hair, skip: 0.2 });
    pen.line(within(pane, 0.5, 0), within(pane, 0.5, 1), { passes: 2, w: WIDTH.fine, over: 0 });
    pen.line(within(pane, 0, 0.5), within(pane, 1, 0.5), { passes: 1, w: WIDTH.fine, over: 0 });
    pen.poly(pane, true, { passes: 2 });
  });
}

const hall: Plate = {
  id: 'hall',
  anchors: {
    door_k: spot(180, 330),
    door_burstner: spot(344, 310),
    door_parlour: spot(822, 330),
    door_dining: spot(656, 310),
    front_door: spot(500, 300),
    coatstand: spot(424, 300),
    middle: stand(592, 528, HALL_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, HALL_HORIZON], depth: 900, skew: 0.01, splay: -0.014 });
    st.lightSide = -1;
    const room: Room = st.room({ back: [270, 730, 398], height: 1.85, tones: { back: 0.3, left: 0.42, right: 0.36, floor: 0.3, ceiling: 0.5 }, boards: 8 });

    // Five doors. In the back wall: Fräulein Bürstner's, the front door of the flat, the dining room's with glass in it.
    door(st, room, { wall: 'back', at: 0.16, w: 0.56, h: 1.26 });
    const front = door(st, room, { wall: 'back', at: 0.5, w: 0.7, h: 1.36 });
    const dining = door(st, room, { wall: 'back', at: 0.84, w: 0.56, h: 1.26 });
    glazed(st, dining);
    // The front door: a fanlight over it, a letter flap, a chain, and the mat before it.
    const fan = room.quad('back', 0.5 - 0.105, 0.5 + 0.105, 1.44, 1.68);
    st.light(fan);
    st.wall(() => {
      st.clear(fan);
      pen.poly(fan, true, { passes: 3 });
      for (const u of [0.25, 0.5, 0.75]) pen.line(within(fan, 0.5, 1), within(fan, u, 0), { passes: 1, w: WIDTH.fine, over: 0 });
      const flap = part(front, 0.3, 0.7, 0.54, 0.6);
      pen.tone(flap, 0.8, { angle: 0 });
      pen.poly(flap, true, { passes: 2 });
      pen.curve([within(front, 0.9, 0.42), within(front, 0.99, 0.5), within(front, 1.08, 0.42)], false, { passes: 3, w: WIDTH.line });
      pen.line(within(front, 0.5, 0.02), within(front, 0.5, 0.5), { passes: 2, w: WIDTH.fine });
      const mat: Pt[] = [st.P(-0.3, 0, room.ZB - 0.06), st.P(0.3, 0, room.ZB - 0.06), st.P(0.32, 0, room.ZB - 0.42), st.P(-0.32, 0, room.ZB - 0.42)];
      st.clear(mat);
      pen.tone(mat, st.court ? 0.4 : 0.7, { angle: -80, gap: 1.2 });
      pen.poly(mat, true, { passes: 2 });
    });
    // In the side walls: K.'s own door on the left, Frau Grubach's on the right with her light in it.
    door(st, room, { wall: 'left', at: 0.5, span: 0.19 });
    door(st, room, { wall: 'right', at: 0.5, span: 0.19, open: 0.22, beyond: 'light' });

    // A mirror between two of the doors, and the runner down the middle of the floor.
    frameOn(st, room, 'back', 0.635, 0.705, 0.82, 1.32, 0.16, (q) => {
      pen.line(within(q, 0.2, 0.7), within(q, 0.7, 0.2), { passes: 1, w: WIDTH.fine });
      pen.line(within(q, 0.4, 0.8), within(q, 0.8, 0.4), { passes: 1, w: WIDTH.fine });
    });
    rug(st, [st.P(-0.36, 0, room.ZB - 0.6), st.P(0.36, 0, room.ZB - 0.6), st.P(0.4, 0, 2.3), st.P(-0.4, 0, 2.3)], 0.2, true);

    coatStand(st, [424, 414], 3);

    // The gas, turned low.
    const lampZ = 3.3;
    const flame = st.P(0, 1.5, lampZ);
    lamp(st, flame, { kind: 'hanging', from: st.P(0, room.H, lampZ)[1], halo: 92, size: 44, y: st.floorY(lampZ) });
  },
};

// ---------------------------------------------------------------- the dining room

const DINING_HORIZON = 236;

/** A long table seen from its end, with a cloth on it. `at` is the middle of its near end on the floor. Returns the box of its top. */
function longTable(st: Stage, at: Pt, w: number, len: number, laid: (top: Box, X: number, Z: number) => void): Box {
  const h = 0.47;
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const top = st.boxAt(x0, h - 0.03, Z, w, 0.03, len);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(st.boxAt(x0, 0, Z, w, h, len), 0.3, 0.4);
    for (const zz of [Z + len - 0.06, Z + len * 0.5, Z + 0.06]) {
      for (const lx of [x0 + 0.05, x0 + w - 0.05]) st.post([lx, 0, zz], [lx, h - 0.03, zz], 0.045, 0.6, { passes: 2 });
    }
    // The cloth: bare paper, hanging a hand's length over the edges, with the creases it was folded in.
    const cloth = st.boxAt(x0 - 0.012, h - 0.19, Z - 0.012, w + 0.024, 0.19, len + 0.024);
    st.clear(cloth.hull);
    st.solid(cloth, 0.1, { keep: true, passes: 3 });
    for (const k of [0.25, 0.5, 0.75]) pen.line(top.c(0.03, 1, k), top.c(0.97, 1, k), { passes: 1, w: WIDTH.hair, over: 0 });
    pen.line(top.c(0.5, 1, 0.02), top.c(0.5, 1, 0.98), { passes: 1, w: WIDTH.hair, over: 0 });
    laid(top, X, Z);
  });
  return top;
}

const diningRoom: Plate = {
  id: 'dining_room',
  anchors: {
    table: spot(520, 400),
    window: spot(520, 268),
    door: spot(680, 300),
    near_end: stand(322, 566, DINING_HORIZON),
    far_end: stand(606, 394, DINING_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [520, DINING_HORIZON], depth: 900, skew: -0.012, splay: -0.02 });
    st.lightSide = -1;
    const room = st.room({ back: [392, 648, 366], height: 1.9, tones: { back: 0.12, left: 0.26, right: 0.2, floor: 0.14, ceiling: 0.2 }, boards: 6 });

    // One window, at the far end, and what light there is comes down the table from it.
    windowOn(st, room, { wall: 'back', at: 0.5, w: 1.0, sill: 0.5, top: 1.7, panes: [2, 4], wedge: 0.9, curtains: true });
    door(st, room, { wall: 'right', at: 0.3, span: 0.14, open: 0.5, beyond: 'dark' });
    // Two pictures on the long wall that nobody has looked at for years.
    frameOn(st, room, 'left', 0.34, 0.5, 0.98, 1.42, 0.5);
    frameOn(st, room, 'left', 0.6, 0.74, 0.9, 1.5, 0.35);

    // The sideboard along the right wall, with the plates stacked on it.
    const side = st.boxAt(room.XR - 0.3, 0, 3.3, 0.28, 0.6, 1.25);
    st.item(st.floorY(3.3), () => {
      st.shadow(side, 0.3, 0.4);
      st.solid(side, 0.55, { passes: 3 });
      if (side.faces.left) {
        const f = side.faces.left;
        for (const [a, b] of [[0.06, 0.48], [0.52, 0.94]] as [number, number][]) pen.poly(part(f, a, b, 0.14, 0.9), true, { passes: 2, w: WIDTH.fine });
      }
      const e = st.depth_ / 3.7;
      const p = side.c(0.5, 1, 0.3);
      const stack: Pt[] = [[p[0] - e * 0.09, p[1] - e * 0.1], [p[0] + e * 0.09, p[1] - e * 0.1], [p[0] + e * 0.08, p[1]], [p[0] - e * 0.08, p[1]]];
      st.clear(stack);
      pen.poly(stack, true, { passes: 2 });
      for (const v of [0.25, 0.5, 0.75]) pen.line(within(stack, 0, v), within(stack, 1, v), { passes: 1, w: WIDTH.fine, over: 0 });
    });

    // The table, laid for the boarders' Sunday dinner: a plate at every place, a glass, the tureen, the bread.
    const Z0 = 2.25;
    const LEN = 3.85;
    const places = [0.05, 0.19, 0.33, 0.47, 0.61, 0.75, 0.89];
    longTable(st, st.P(0, 0, Z0), 0.58, LEN, (_top, X, Z) => {
      for (const k of places) {
        const z = Z + k * LEN + 0.1;
        for (const s of [-1, 1]) {
          const plate = disc(st, X + s * 0.17, 0.47, z, 0.075);
          pen.curve(plate, true, { passes: 2, w: WIDTH.line });
          if (z < 4.6) pen.curve(disc(st, X + s * 0.17, 0.47, z, 0.045, 7), true, { passes: 1, w: WIDTH.fine });
          // A glass, and the knife beside the plate.
          const g = st.P(X + s * 0.06, 0.47, z + 0.1);
          const tall = (st.depth_ / z) * 0.07;
          pen.poly([[g[0] - tall * 0.2, g[1] - tall], [g[0] - tall * 0.14, g[1]], [g[0] + tall * 0.14, g[1]], [g[0] + tall * 0.2, g[1] - tall]], true, { passes: 1, w: WIDTH.fine });
          pen.line(st.P(X + s * 0.265, 0.47, z - 0.05), st.P(X + s * 0.265, 0.47, z + 0.07), { passes: 1, w: WIDTH.fine, over: 0 });
        }
      }
      // The tureen, in the middle of the near half.
      const t = st.P(X, 0.47, Z + 1.1);
      const e = st.depth_ / (Z + 1.1);
      const bowl: Pt[] = [[t[0] - e * 0.11, t[1] - e * 0.08], [t[0] - e * 0.085, t[1] - e * 0.01], [t[0] - e * 0.04, t[1]], [t[0] + e * 0.04, t[1]], [t[0] + e * 0.085, t[1] - e * 0.01], [t[0] + e * 0.11, t[1] - e * 0.08]];
      const lid: Pt[] = [[t[0] - e * 0.11, t[1] - e * 0.08], [t[0] - e * 0.06, t[1] - e * 0.125], [t[0], t[1] - e * 0.135], [t[0] + e * 0.06, t[1] - e * 0.125], [t[0] + e * 0.11, t[1] - e * 0.08]];
      st.clear(hull([...bowl, ...lid]));
      pen.curve(bowl, false, { passes: 3 });
      pen.curve(lid, false, { passes: 3 });
      pen.line(lid[0] as Pt, lid[4] as Pt, { passes: 2 });
      pen.specks(t[0], t[1] - e * 0.145, 1, 4, { w: WIDTH.heavy });
      st.shade(hull(bowl), 0.3, { angle: -60 });
      for (const s of [-1, 1]) pen.curve([[t[0] + s * e * 0.105, t[1] - e * 0.07], [t[0] + s * e * 0.14, t[1] - e * 0.06], [t[0] + s * e * 0.1, t[1] - e * 0.035]], false, { passes: 2, w: WIDTH.fine });
      // The bread basket, and a carafe further up.
      const b = st.P(X, 0.47, Z + 2.0);
      const eb = st.depth_ / (Z + 2.0);
      pen.scribble(oval(b[0], b[1] - eb * 0.03, eb * 0.09, eb * 0.035, 8), { gap: 2, angle: -20 });
      const c = st.P(X + 0.02, 0.47, Z + 2.8);
      const ec = st.depth_ / (Z + 2.8);
      const carafe: Pt[] = [[c[0] - ec * 0.015, c[1] - ec * 0.17], [c[0] - ec * 0.04, c[1] - ec * 0.08], [c[0] - ec * 0.035, c[1]], [c[0] + ec * 0.035, c[1]], [c[0] + ec * 0.04, c[1] - ec * 0.08], [c[0] + ec * 0.015, c[1] - ec * 0.17]];
      st.clear(carafe);
      pen.poly(carafe, true, { passes: 2 });
    });

    // The chairs, pushed in on both sides; one place at each end is left to stand in.
    for (const k of places) {
      const z = Z0 + k * LEN - 0.04;
      for (const s of [-1, 1]) {
        if (k < 0.25 && (s < 0 || k < 0.1)) continue;
        if (s > 0 && k > 0.8) continue;
        chair(st, st.P(s * 0.5, 0, z), { facing: s < 0 ? 'right' : 'left', tone: 0.5 });
      }
    }

    // The gas over the table, not lit at midday.
    const lampZ = 3.3;
    lamp(st, st.P(0, 1.52, lampZ), { kind: 'hanging', out: true, from: st.P(0, room.H, lampZ)[1], size: 34, y: st.floorY(lampZ) });
  },
};

export const lodgingPlates: readonly Plate[] = [bedroomNight, parlour, burstner, hall, diningRoom, ...bankPlates];
