// Three finished plates, and the worked example of how one is written:
// K.'s bedroom (an ordinary place, drawn light), the attic corridor of the
// Court's offices (drawn dark), and the notebook's cover.
//
// Read `bedroom` first. The order of work is always the same: say where we
// stand (st.view), set out the room (st.room), put its door, window and light
// on the walls, then stand the furniture on the floor. Anchors are written
// beside the things they name, with the same page positions.

import { drawFigure } from '../figure.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, grow, mix, oval, rect, strip } from '../pen.ts';
import type { Plate, Stage } from '../plate.ts';
import { PLATE_H, PLATE_W, bed, bench, chair, desk, door, lamp, rafters, spot, stand, wardrobe, washingLine, washstand, windowOn } from '../plate.ts';

// ---------------------------------------------------------------- K.'s bedroom

const BEDROOM_HORIZON = 246;

const bedroomAnchors = {
  bed: spot(800, 470),
  washstand: spot(445, 372),
  wardrobe: spot(318, 300),
  desk: spot(150, 505),
  window: spot(622, 262),
  door: spot(196, 330),
  chair: spot(262, 520),
  by_door: stand(300, 470, BEDROOM_HORIZON),
  middle: stand(548, 528, BEDROOM_HORIZON),
};

/**
 * Draws K.'s bedroom. `night` draws it by lamplight instead of morning light:
 * the artist of `bedroom_night` can make that plate from this function and
 * `bedroomAnchors`.
 */
export function drawBedroom(st: Stage, night: boolean): void {
  const pen = st.pen;
  st.view({ vp: [545, BEDROOM_HORIZON], depth: 900, skew: 0.012, splay: -0.012 });
  st.lightSide = 1;
  const room = st.room({
    back: [236, 792, 408],
    height: 1.78,
    tones: night ? { back: 0.5, left: 0.62, right: 0.55, floor: 0.45, ceiling: 0.7 } : { back: 0.06, left: 0.2, right: 0.1, floor: 0.1, ceiling: 0.13 },
    boards: 10,
  });

  // The door into the next room, in the left wall, standing a little open.
  door(st, room, { wall: 'left', at: 0.42, span: 0.24, open: 0.3, beyond: 'dark' });

  // The window, and across the street the house opposite, where somebody is always at a window.
  windowOn(st, room, {
    wall: 'back',
    at: 0.69,
    w: 1.0,
    sill: 0.56,
    top: 1.5,
    panes: [2, 3],
    wedge: night ? false : 1.15,
    night,
    curtains: true,
    view: (q) => {
      if (night) return;
      const [a, b, c, d] = q as [Pt, Pt, Pt, Pt];
      const at = (u: number, v: number): Pt => mix(mix(a, b, u), mix(d, c, u), v);
      // Its roof line and wall, a row of windows, and in one of them a head and shoulders.
      pen.line(at(0, 0.22), at(1, 0.16), { passes: 2, w: WIDTH.fine, over: 0 });
      pen.hatch([at(0, 0.22), at(1, 0.16), at(1, 1), at(0, 1)], { gap: 5, angle: -80, skip: 0.2 });
      for (const [u, lit] of [[0.12, false], [0.42, true], [0.74, false]] as [number, boolean][]) {
        const w: Pt[] = [at(u, 0.36), at(u + 0.17, 0.35), at(u + 0.17, 0.74), at(u, 0.75)];
        pen.erase(w);
        if (!lit) pen.tone(w, 0.75, { angle: -40 });
        pen.poly(w, true, { passes: 2, w: WIDTH.fine });
        if (lit) {
          const h = at(u + 0.085, 0.52);
          pen.scribble(oval(h[0], h[1], 3.2, 4.2, 7), { gap: 1.2, w: WIDTH.line });
          pen.scribble([at(u + 0.03, 0.74), at(u + 0.05, 0.6), at(u + 0.12, 0.6), at(u + 0.14, 0.74)], { gap: 1.4, w: WIDTH.line });
        }
      }
    },
  });

  // Along the back wall: the wardrobe in the corner, then the washstand with the apple.
  wardrobe(st, [318, 410], { w: 0.82, d: 0.36, h: 1.36, tone: 0.58 });
  washstand(st, [445, 412], {
    w: 0.46,
    on: (top) => {
      const e = st.eh(412);
      const a = top.c(0.1, 1, 0.3);
      const apple = oval(a[0], a[1] - e * 0.035, e * 0.038, e * 0.036, 8);
      st.clear(apple);
      pen.curve(apple, true, { passes: 3 });
      pen.hatch(apple, { gap: 2, angle: -40, ink: 'red', w: WIDTH.fine });
      pen.line([a[0], a[1] - e * 0.07], [a[0] + 2, a[1] - e * 0.1], { passes: 2, w: WIDTH.fine });
    },
  });

  // The bed against the right wall, its head to the back, the covers thrown off.
  bed(st, [800, 548], { along: 'z', head: 'far', len: 1.28, w: 0.62, unmade: true });

  // The desk in the near left corner, and its chair pulled out.
  desk(st, [150, 590], { w: 0.78, d: 0.42, tone: 0.36, on: (top) => {
    const sheet: Pt[] = [top.c(0.4, 1, 0.75), top.c(0.75, 1, 0.7), top.c(0.8, 1, 0.3), top.c(0.42, 1, 0.3)];
    st.clear(sheet);
    pen.poly(sheet, true, { passes: 2, w: WIDTH.fine });
  } });
  chair(st, [262, 556], { facing: 'left' });

  if (night) lamp(st, [150, 388], { kind: 'table', halo: 100, size: 30, y: 592 });
}

const bedroom: Plate = {
  id: 'bedroom',
  anchors: bedroomAnchors,
  draw: (st) => drawBedroom(st, false),
};

export { bedroomAnchors };

// ---------------------------------------------------------------- the Court's offices

const OFFICES_HORIZON = 258;

const offices: Plate = {
  id: 'offices',
  anchors: {
    bench_left: spot(236, 470),
    bench_right: spot(770, 470),
    lattice: spot(180, 250),
    opening: spot(742, 300),
    hatch: spot(465, 196),
    exit_door: spot(500, 318),
    near: stand(560, 566, OFFICES_HORIZON),
    middle: stand(455, 452, OFFICES_HORIZON),
    far: stand(528, 384, OFFICES_HORIZON),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [500, OFFICES_HORIZON], depth: 900, skew: -0.02, splay: -0.035 });
    st.lightSide = -1;
    // A long low corridor under the roof. The ceiling starts barely above a hat and comes down from there.
    const room = st.room({ back: [392, 608, 346], height: 1.42, low: 1.14, boards: 7 });

    // The door at the far end, with the red of the next office in it.
    door(st, room, { wall: 'back', at: 0.5, w: 0.56, h: 1.2, open: 0.45, beyond: 'red' });

    // Both walls are lattice: slats nailed crosswise, with something lit behind them.
    const lattice = (wall: 'left' | 'right', a: number, b: number): void => {
      const q = room.quad(wall, a, b, 0.08, room.H - 0.1);
      st.light(q);
      st.wall(() => {
        const [p0, p1, p2, p3] = q as [Pt, Pt, Pt, Pt];
        const n = Math.max(3, Math.round((b - a) * 22));
        for (let i = -n; i <= n; i++) {
          // Each slat runs from the top edge to the bottom edge, leaning one way or the other.
          for (const leanBy of [0.55, -0.55]) {
            const t0 = i / n + 0.5 / n;
            const t1 = t0 + leanBy / (n * 0.5);
            const lo = Math.max(0, Math.min(1, t0));
            const hi = Math.max(0, Math.min(1, t1));
            if ((t0 < 0 && t1 < 0) || (t0 > 1 && t1 > 1)) continue;
            const top = mix(p0, p1, lo);
            const bottom = mix(p3, p2, hi);
            // Where a slat would leave the panel at the side, it is cut on the way.
            const k0 = t0 < 0 || t0 > 1 ? (lo - t0) / (t1 - t0) : 0;
            const k1 = t1 < 0 || t1 > 1 ? (hi - t0) / (t1 - t0) : 1;
            const full0 = mix(mix(p0, p1, lo), mix(p3, p2, lo), k0);
            const full1 = mix(mix(p0, p1, hi), mix(p3, p2, hi), k1);
            pen.line(k0 > 0 ? full0 : top, k1 < 1 ? full1 : bottom, { passes: 2, w: WIDTH.bold, over: 0, wob: 1 });
          }
        }
        pen.hatch(q, { ink: 'red', gap: 9, angle: -80, w: WIDTH.fine, skip: 0.3 });
        pen.poly(q, true, { passes: 3, w: WIDTH.bold });
      });
    };
    lattice('left', 0.1, 0.42);
    lattice('left', 0.5, 0.86);
    lattice('right', 0.08, 0.3);
    lattice('right', 0.52, 0.86);
    // The opening in the right-hand partition: a gap one can look through, and an official's lamp in it.
    const gap = room.quad('right', 0.34, 0.48, 0, 1.12);
    st.light(gap);
    st.wall(() => {
      pen.hatch(gap, { ink: 'red', gap: 3.2, angle: -72, w: WIDTH.line });
      pen.hatch(grow(gap, -6), { ink: 'red', gap: 6, angle: 14, w: WIDTH.fine });
      pen.poly(gap, true, { passes: 3, w: WIDTH.bold });
    });

    // Rafters first: the hatch in the roof is between two of them.
    const beams = rafters(st, room, { n: 6, drop: 0.1, posts: true, tone: 0.5 });
    // The hatch: a square of daylight, and what falls from it onto the floor.
    const z0 = (beams[1] as number) + 0.14;
    const z1 = (beams[2] as number) - 0.06;
    const hatch: Pt[] = [st.P(-0.5, room.H, z1), st.P(0.12, room.H, z1), st.P(0.12, room.H, z0), st.P(-0.5, room.H, z0)];
    st.light(hatch);
    const pool: Pt[] = [st.P(-0.46, 0, z1 + 0.1), st.P(0.2, 0, z1 + 0.1), st.P(0.24, 0, z0 - 0.5), st.P(-0.5, 0, z0 - 0.5)];
    st.light(pool);
    st.wall(() => {
      pen.poly(hatch, true, { passes: 3, w: WIDTH.bold });
      pen.line(mix(hatch[0] as Pt, hatch[1] as Pt, 0.5), mix(hatch[3] as Pt, hatch[2] as Pt, 0.5), { passes: 2 });
      // The shaft of it: rubbed out of the dark in a few long streaks.
      const rays: Pt[][] = [];
      for (const t of [0.03, 0.2, 0.4, 0.6, 0.8, 0.97]) rays.push(strip(mix(hatch[3] as Pt, hatch[2] as Pt, t), mix(pool[0] as Pt, pool[1] as Pt, t), 2, 5.5));
      pen.eraseAll(rays);
      pen.poly(pool, true, { passes: 1, w: WIDTH.fine, ink: 'red', o: 0.62 });
    });

    // The washing of the people who live up here.
    washingLine(st, room.on('left', 0.2, room.H - 0.12), room.on('right', 0.2, room.H - 0.14), { things: ' s ct  s ', drop: 44, y: 400 });
    washingLine(st, room.on('left', 0.62, room.H - 0.1), room.on('right', 0.62, room.H - 0.1), { things: 'c  s  tc s', drop: 84, y: 500 });

    // Benches down both sides, and those who wait on them.
    bench(st, [236, 590], { along: 'z', len: 5.4 });
    bench(st, [770, 590], { along: 'z', len: 5.4 });
    const waiting: [number, number, 1 | -1, string, Record<string, string>][] = [
      [306, 500, 1, 'accused-a', { dress: 'overcoat', hair: 'bald', age: 'old', build: 'bent', medium: 'pencil' }],
      [352, 420, 1, 'accused-b', { dress: 'suit', hair: 'short', head: 'bowler' }],
      [700, 492, -1, 'accused-c', { dress: 'overcoat', hair: 'short', face: 'full_beard', build: 'slight' }],
      [636, 406, -1, 'accused-d', { dress: 'frock_coat', hair: 'parted', build: 'bent' }],
    ];
    for (const [x, y, facing, id, look] of waiting) {
      st.item(600 + y / 100, () => drawFigure(pen, { x, y, scale: Math.round((y - OFFICES_HORIZON) * 1.07), character: id, look, pose: 'sitting', facing, court: st.court }));
    }
  },
};

// ---------------------------------------------------------------- the cover

const cover: Plate = {
  id: 'cover',
  anchors: {},
  draw(st) {
    const pen = st.pen;
    // No room: the notebook itself, shut, lying on a page of itself. A black cover held by its elastic, a label, a pen.
    const tilt = -0.06;
    const c: Pt = [470, 305];
    const R = (x: number, y: number): Pt => [c[0] + x * Math.cos(tilt) - y * Math.sin(tilt), c[1] + x * Math.sin(tilt) + y * Math.cos(tilt)];
    const quad = (x: number, y: number, w: number, h: number): Pt[] => [R(x, y), R(x + w, y), R(x + w, y + h), R(x, y + h)];
    const book = quad(-170, -235, 340, 470);
    const pagesEdge: Pt[] = [R(170, -229), R(184, -223), R(184, 241), R(170, 235)];
    const foot: Pt[] = [R(-164, 235), R(170, 235), R(184, 241), R(-150, 241)];
    const label = quad(-92, -150, 184, 96);
    const strap = quad(98, -235, 26, 470);
    st.item(500, () => {
      // Its shadow on the page.
      pen.tone([R(-150, 241), R(184, 241), R(204, 262), R(-128, 262)], 0.5, { angle: -6 });
      pen.tone([R(184, -223), R(204, -200), R(204, 262), R(184, 241)], 0.45, { angle: -80 });
      pen.erase(book);
      // The cover: as black as the pen goes, the label and the strap left bare.
      pen.tone(book, 0.97, { angle: -58, holes: [label, strap], wob: 1.6 });
      pen.hatch(book, { angle: 30, gap: 5, holes: [label, strap], w: WIDTH.line });
      if (st.court) pen.hatch(book, { ink: 'red', angle: -20, gap: 9, holes: [label, strap], w: WIDTH.line });
      pen.poly(book, true, { passes: 4, w: WIDTH.bold });
      // The edges of its pages.
      for (const e of [pagesEdge, foot]) {
        pen.erase(e);
        pen.hatch(e, { gap: 2.2, angle: e === foot ? tilt * 57 : 90 + tilt * 57, w: WIDTH.hair, len: 400 });
        pen.poly(e, true, { passes: 2, w: WIDTH.fine });
      }
      // The elastic.
      pen.tone(strap, 0.55, { angle: -88, gap: 0.8 });
      pen.poly(strap, true, { passes: 3 });
      // The label, ruled, with the matter written on it.
      pen.poly(label, true, { passes: 3 });
      pen.poly(grow(label, -7), true, { passes: 1, w: WIDTH.fine, ink: 'stampRed' });
      const l0 = R(-70, -84);
      pen.letters('IN THE', l0[0], l0[1] - 22, 15, { w: WIDTH.fine });
      pen.letters('MATTER OF', l0[0], l0[1] + 2, 15, { w: WIDTH.fine });
      const k = R(40, -72);
      pen.letters('K.', k[0], k[1], 44, { w: WIDTH.bold, passes: 3 });
      // A pen lying across the corner.
      const p0: Pt = [228, 492];
      const p1: Pt = [392, 566];
      const barrel = strip(p0, p1, 11);
      pen.erase(barrel);
      pen.tone(barrel, 0.5, { angle: 24, gap: 0.7, ink: 'blueBlack' });
      pen.poly(barrel, true, { passes: 3, ink: 'blueBlack' });
      pen.line(p1, [404, 571.5], { passes: 3, w: WIDTH.bold });
      pen.line(mix(p0, p1, 0.08), mix(p0, p1, 0.3), { passes: 2, w: WIDTH.fine, ink: 'paper' });
    });
    // What the pen has been doing on the page round it: a few trial scribbles, a tally, a blot.
    st.item(10, () => {
      pen.scribble(oval(820, 150, 60, 34, 10, 0.2), { gap: 5, angle: -50, w: WIDTH.fine });
      pen.curve([[730, 430], [760, 410], [790, 440], [820, 412], [850, 442], [880, 416]], false, { passes: 2, w: WIDTH.fine });
      for (let i = 0; i < 5; i++) pen.line([110 + i * 13, 120], [106 + i * 13, 162], { passes: 1, w: WIDTH.line });
      pen.line([98, 150], [172, 128], { passes: 1, w: WIDTH.line });
      pen.hatch(rect(80, 380, 110, 90), { gap: 9, angle: -55, ink: 'red', w: WIDTH.fine, skip: 0.15 });
      pen.blot(868, 506, 22);
    });
    void PLATE_W;
    void PLATE_H;
  },
};

export const firstPlates: readonly Plate[] = [cover, bedroom, offices];
