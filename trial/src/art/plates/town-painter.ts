// The painter's house: the narrow stair up to his door, with the girls on
// it, and the wooden box under the roof where he lives and paints.

import type { Anchor } from '../../contracts.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, grow, mix, oval, strip } from '../pen.ts';
import type { Plate } from '../plate.ts';
import { ADULT, bed, chair, door, rafters, spot, stand, stove, windowOn } from '../plate.ts';
import { at, band, boarding, extra, planks, sub, surface } from './town-kit.ts';

// ---------------------------------------------------------------- the stair to the painter's door
//
// We stand at the foot and look up: a slot between two blank walls, the steps
// stacked one above another, and at the top the plank door. The floor of
// st.room() would be far below the page here, so the walls are made by hand.

const S_VX = 480;
const S_HY = 400;
const S_DEPTH = 900;
/** The two walls, the door wall, and the flight: eleven steps from Z0 up to the landing. */
const S_XL = -0.62;
const S_XR = 0.62;
const S_ZB = 4.6;
const S_RISE = 0.12;
const S_TREAD = 0.19;
const S_STEPS = 11;
const S_Z0 = 2.16;
const S_LAND = S_RISE * S_STEPS;

/** The same projection the stage makes (without its lean), so that anchors can be written beside the things they name. */
function stairPt(X: number, Y: number, Z: number): [number, number] {
  return [Math.round(S_VX + (S_DEPTH * X) / Z), Math.round(S_HY + (S_DEPTH * (1 - Y)) / Z)];
}

function onStair(X: number, Y: number, Z: number, k = 1): Anchor {
  const [x, y] = stairPt(X, Y, Z);
  return { x, y, scale: Math.round(((ADULT * S_DEPTH) / Z) * k) };
}

const painterStair: Plate = {
  id: 'painter_stair',
  anchors: {
    door: spot(...stairPt(-0.02, S_LAND + 0.62, S_ZB)),
    stair: spot(...stairPt(-0.05, 0.6, 3.0)),
    girls: spot(...stairPt(-0.4, 1.15, 3.1)),
    window: spot(...stairPt(S_XL, 1.8, 2.8)),
    landing: onStair(0.2, S_LAND, 4.42),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [S_VX, S_HY], depth: S_DEPTH, skew: 0.004, splay: -0.01 });
    st.lightSide = -1;
    const P = (X: number, Y: number, Z: number): Pt => st.P(X, Y, Z);
    const zTop = S_Z0 + S_STEPS * S_TREAD;

    // The edge where a wall meets the flight: up each riser and back along each tread.
    const zigzag = (X: number): Pt[] => {
      const out: Pt[] = [P(X, S_LAND, S_ZB), P(X, S_LAND, zTop)];
      for (let j = S_STEPS - 1; j >= 0; j--) out.push(P(X, (j + 1) * S_RISE, S_Z0 + j * S_TREAD), P(X, j * S_RISE, S_Z0 + j * S_TREAD));
      return out;
    };
    const leftWall: Pt[] = [[-30, -30], [P(S_XL, 3, S_ZB)[0], -30], ...zigzag(S_XL), [-30, 900]];
    const rightWall: Pt[] = [[1030, -30], [1030, 900], ...zigzag(S_XR).reverse(), [P(S_XR, 3, S_ZB)[0], -30]];
    const backWall: Pt[] = [P(S_XL, 3.4, S_ZB), P(S_XR, 3.4, S_ZB), P(S_XR, S_LAND, S_ZB), P(S_XL, S_LAND, S_ZB)];

    // The tiny window very high up in the left wall, and where its light lands on the wall across.
    const win: Pt[] = [P(S_XL, 2.02, 2.5), P(S_XL, 2.02, 3.1), P(S_XL, 1.66, 3.1), P(S_XL, 1.66, 2.5)];
    const patch: Pt[] = [P(S_XR, 1.62, 2.45), P(S_XR, 1.5, 3.0), P(S_XR, 1.14, 3.0), P(S_XR, 1.26, 2.45)];
    st.light(win);
    st.light(patch);

    // The door: unpainted planks, two battens and a brace, and the name.
    const dw = 0.47;
    const dh = 1.52;
    const doorQ: Pt[] = [P(-dw - 0.02, S_LAND + dh, S_ZB), P(dw - 0.02, S_LAND + dh, S_ZB), P(dw - 0.02, S_LAND, S_ZB), P(-dw - 0.02, S_LAND, S_ZB)];

    st.wall(() => {
      // The two blank walls: shading gathers up the slot and dies away toward the edges of the page.
      const farL = P(S_XL, 2.2, S_ZB);
      const farR = P(S_XR, 2.2, S_ZB);
      surface(st, leftWall, { day: 0.22, dark: 0.92, angle: -74, fade: [farL, [-140, farL[1] + 60]] });
      surface(st, rightWall, { day: 0.27, dark: 0.92, angle: -36, fade: [farR, [1160, farR[1] + 60]] });
      if (!st.court) {
        // The deep of the slot, by the door wall, and the dark that hangs under the roof.
        pen.tone([P(S_XL, 3.4, S_ZB), P(S_XL, 3.4, 3.5), P(S_XL, S_LAND - 0.2, 3.5), P(S_XL, S_LAND, S_ZB)], 0.42, { angle: -80, len: 90, w: WIDTH.fine, over: 5 });
        pen.tone([P(S_XR, 3.4, S_ZB), P(S_XR, 3.4, 3.7), P(S_XR, S_LAND - 0.1, 3.7), P(S_XR, S_LAND, S_ZB)], 0.5, { angle: -30, len: 90, w: WIDTH.fine, over: 5, holes: [patch] });
      }
      surface(st, backWall, { day: 0.4, dark: 0.84, angle: -58, red: true, holes: [doorQ] });
      // What runs up beside the flight: a tide line of dirt on one wall, an iron rail on its brackets on the other.
      const slope = (X: number, lift: number, t: number): Pt => P(X, lift + S_LAND * t, S_Z0 + (zTop - S_Z0) * t);
      pen.line(slope(S_XL, 0.5, -0.45), slope(S_XL, 0.5, 1), { passes: 2, w: WIDTH.fine, wob: 2.4, mask: [win] });
      pen.line(slope(S_XL, 0.47, -0.45), slope(S_XL, 0.47, 0.8), { passes: 1, w: WIDTH.fine, wob: 3, ink: st.court ? 'paper' : 'ink', mask: [win] });
      pen.line(slope(S_XR, 0.56, -0.5), slope(S_XR, 0.56, 1.02), { passes: 3, w: WIDTH.bold, wob: 1.2, ink: st.court ? 'paper' : 'ink' });
      for (const t of [-0.3, 0.1, 0.5, 0.9]) pen.line(slope(S_XR, 0.56, t), slope(S_XR, 0.48, t), { passes: 2, w: WIDTH.line, over: 1, ink: st.court ? 'paper' : 'ink' });
      // The corners of the slot, gone over.
      for (const X of [S_XL, S_XR]) pen.line(P(X, 3.3, S_ZB), P(X, S_LAND, S_ZB), { passes: 3, w: WIDTH.line });
      // Plaster come off the walls, and what the girls have scratched on them.
      const r = st.rnd.fork('walls');
      for (const [X, zs] of [[S_XL, [1.7, 2.1, 3.6]], [S_XR, [1.6, 3.3, 3.9]]] as [number, number[]][]) {
        for (const Z of zs) {
          const c = P(X, r.range(0.9, 1.5), Z);
          const s = 110 / Z;
          const crack: Pt[] = [];
          for (let i = 0; i < 5; i++) crack.push([c[0] + (i - 2) * s * 0.3 + r.gauss() * s * 0.1, c[1] + r.gauss() * s * 0.28 + i * s * 0.2]);
          pen.poly(crack, false, { passes: 1, w: WIDTH.fine, wob: 1.4, ink: st.court ? 'paper' : 'ink' });
        }
      }
      // A stick man, a sun: chalked low on the right wall.
      const g = P(S_XR, 0.98, 1.78);
      const chalk = st.court ? 'paper' : 'graphite';
      pen.curve(oval(g[0], g[1] - 34, 9, 10, 7), true, { passes: 2, w: WIDTH.fine, ink: chalk });
      pen.line([g[0], g[1] - 24], [g[0] + 2, g[1] + 8], { passes: 2, w: WIDTH.fine, ink: chalk });
      pen.line([g[0] - 14, g[1] - 12], [g[0] + 15, g[1] - 14], { passes: 1, w: WIDTH.fine, ink: chalk });
      pen.line([g[0] + 2, g[1] + 8], [g[0] - 10, g[1] + 30], { passes: 1, w: WIDTH.fine, ink: chalk });
      pen.line([g[0] + 2, g[1] + 8], [g[0] + 14, g[1] + 30], { passes: 1, w: WIDTH.fine, ink: chalk });

      // The window: one pane, a deep reveal, a bar across.
      pen.poly(win, true, { passes: 4, w: WIDTH.bold });
      pen.line(mix(win[0] as Pt, win[3] as Pt, 0.5), mix(win[1] as Pt, win[2] as Pt, 0.5), { passes: 3, w: WIDTH.line, over: 0 });
      pen.line(mix(win[0] as Pt, win[1] as Pt, 0.5), mix(win[3] as Pt, win[2] as Pt, 0.5), { passes: 3, w: WIDTH.line, over: 0 });
      pen.line(mix(win[3] as Pt, win[2] as Pt, -0.12), mix(win[3] as Pt, win[2] as Pt, 1.1), { passes: 3, w: WIDTH.bold });
      // Its light on the other wall: the edge of it, and the bar's shadow.
      pen.poly(patch, true, { passes: 1, w: WIDTH.fine, o: 0.7 });
      pen.line(mix(patch[0] as Pt, patch[3] as Pt, 0.5), mix(patch[1] as Pt, patch[2] as Pt, 0.5), { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(mix(patch[0] as Pt, patch[1] as Pt, 0.5), mix(patch[3] as Pt, patch[2] as Pt, 0.5), { passes: 2, w: WIDTH.line, over: 0 });

      // The door.
      st.clear(doorQ);
      planks(st, doorQ, 5, { tone: 0.22, w: WIDTH.line });
      for (const [v0, v1] of [[0.2, 0.27], [0.74, 0.81]] as [number, number][]) {
        const batten = sub(doorQ, 0.02, 0.98, v0, v1);
        st.clear(batten);
        st.face(batten, 0.3, { angle: -4, passes: 2 });
        for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
          const k = at(batten, u, 0.5);
          pen.specks(k[0], k[1], 0.9, 3, { w: WIDTH.bold });
        }
      }
      const brace = strip(at(doorQ, 0.08, 0.74), at(doorQ, 0.92, 0.27), 13);
      st.face(brace, 0.2, { angle: -30, passes: 2 });
      // The latch, and the crack the girls talk through, with a straw in it.
      const latch = sub(doorQ, 0.8, 0.93, 0.5, 0.56);
      st.clear(latch);
      pen.tone(latch, 0.9, { angle: -20 });
      pen.poly(latch, true, { passes: 2 });
      const k = at(doorQ, 0.865, 0.6);
      pen.specks(k[0], k[1], 1, 4, { w: WIDTH.heavy });
      pen.line(at(doorQ, 0.4, 0.3), at(doorQ, 0.4, 0.7), { passes: 3, w: WIDTH.bold, over: 0, wob: 0.8 });
      pen.line(at(doorQ, 0.4, 0.62), [at(doorQ, 0.4, 0.62)[0] - 26, at(doorQ, 0.4, 0.62)[1] + 15], { passes: 1, w: WIDTH.fine, ink: st.court ? 'ink' : 'graphite' });
      pen.poly(doorQ, true, { passes: 4, w: WIDTH.bold });
      const frame = sub(doorQ, -0.07, 1.07, -0.035, 1);
      pen.poly([frame[3] as Pt, frame[0] as Pt, frame[1] as Pt, frame[2] as Pt], false, { passes: 2, w: WIDTH.line });
      // The dark under it.
      pen.line(at(doorQ, 0.02, 0.992), at(doorQ, 0.98, 0.992), { passes: 3, w: WIDTH.heavy, over: 0 });
      // TITORELLI, in red, climbing a little as it goes.
      const n0 = at(doorQ, 0.045, 0.15);
      let x = n0[0];
      const size = ((doorQ[1] as Pt)[0] - (doorQ[0] as Pt)[0]) / 7.1;
      'TITORELLI'.split('').forEach((ch, i) => {
        x = pen.letters(ch, x, n0[1] - i * 0.9, size, { ink: 'red', w: WIDTH.bold, passes: 3 });
      });
    });

    // The flight, from the top down: each step a riser and, below eye level, its tread.
    for (let j = S_STEPS - 1; j >= 0; j--) {
      const Z = S_Z0 + j * S_TREAD;
      const top = (j + 1) * S_RISE;
      const riser: Pt[] = [P(S_XL, top, Z), P(S_XR, top, Z), P(S_XR, top - S_RISE, Z), P(S_XL, top - S_RISE, Z)];
      const tread: Pt[] = [P(S_XL, top, Z + S_TREAD), P(S_XR, top, Z + S_TREAD), P(S_XR, top, Z), P(S_XL, top, Z)];
      if ((riser[0] as Pt)[1] > 640) continue;
      st.item((riser[0] as Pt)[1], () => {
        const seen = top < 0.97;
        st.clear(seen ? [tread[0] as Pt, tread[1] as Pt, riser[2] as Pt, riser[3] as Pt] : riser);
        if (st.court) pen.tone(riser, 0.86, { angle: -4, holes: [patch] });
        else pen.tone(riser, seen ? 0.5 : 0.36, { angle: -3, w: WIDTH.fine, len: 80 });
        if (seen && !st.court) pen.hatch(tread, { gap: 9, angle: -78, w: WIDTH.hair, skip: 0.2 });
        // The worn nosing of the step, gone over; the foot of the riser less so.
        pen.line(riser[0] as Pt, riser[1] as Pt, { passes: 3, w: WIDTH.bold, over: 4 });
        pen.line(riser[3] as Pt, riser[2] as Pt, { passes: 1, w: WIDTH.line, over: 2 });
        if (seen) pen.line(tread[0] as Pt, tread[1] as Pt, { passes: 1, w: WIDTH.fine, over: 0 });
      });
    }

    // The girls: the hunchbacked one who leads, one against the wall, one sitting at the top, one coming up behind us.
    const girl = (X: number, step: number, k: number, character: string, look: Record<string, string>, facing: -1 | 1, pose?: string): void => {
      const Z = S_Z0 + (step + 0.5) * S_TREAD;
      const p = P(X, (step + 1) * S_RISE, Z);
      extra(st, { x: p[0], y: p[1], scale: ((ADULT * S_DEPTH) / Z) * k, character, look, facing, pose, order: P(S_XL, (step + 1) * S_RISE, S_Z0 + step * S_TREAD)[1] + 0.5 });
    };
    girl(-0.4, 4, 0.8, 'girl-leader', { build: 'bent', age: 'young', hair: 'long', dress: 'apron' }, 1);
    girl(0.46, 6, 0.74, 'girl-wall', { build: 'small', age: 'young', hair: 'scribble', dress: 'dress' }, -1);
    girl(-0.47, 8, 0.68, 'girl-top', { build: 'small', age: 'young', hair: 'bun', dress: 'blouse' }, 1);
    girl(0.04, 1, 0.78, 'girl-behind', { build: 'small', age: 'young', hair: 'long', dress: 'dress' }, -1);
  },
};

// ---------------------------------------------------------------- the painter's studio
//
// A wooden box two strides each way under the roof: the bed against the little
// door that nobody mentions, the easel with his shirt over it, the iron stove,
// and the one pane that does not open.

const STUDIO_HY = 236;

const studio: Plate = {
  id: 'studio',
  anchors: {
    easel: spot(322, 330),
    bed: spot(528, 404),
    back_door: spot(528, 318),
    window: spot(132, 262),
    stove: spot(716, 392),
    door: spot(842, 322),
    under_bed: spot(520, 470),
    on_chair: stand(420, 548, STUDIO_HY),
    on_bed: stand(572, 464, STUDIO_HY),
    middle: stand(748, 552, STUDIO_HY),
  },
  stand: {
    on_chair: { pose: 'sitting', facing: 1, order: 554 },
    on_bed: { pose: 'sitting', facing: -1 },
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [520, STUDIO_HY], depth: 900, skew: 0.012, splay: -0.03 });
    st.lightSide = -1;
    const room = st.room({ back: [270, 760, 428], height: 1.36, low: 1.16, boards: 8, tones: { back: 0.3, left: 0.4, right: 0.36, floor: 0.2, ceiling: 0.45 } });
    // All wood: the joints of the boards on every wall.
    boarding(st, room, 8);
    rafters(st, room, { n: 3, drop: 0.08, tone: 0.5 });

    // The door behind the bed: low, shut, and red at every crack.
    const back = door(st, room, { wall: 'back', at: 0.53, w: 0.44, h: 0.95 });
    st.wall(() => {
      pen.line(at(back, 0.03, 0.985), at(back, 0.97, 0.985), { passes: 3, w: WIDTH.bold, ink: 'red', over: 0 });
      pen.line(at(back, 0.985, 0.05), at(back, 0.985, 0.95), { passes: 2, w: WIDTH.line, ink: 'red', over: 0 });
      pen.line(at(back, 0.02, 0.012), at(back, 0.98, 0.012), { passes: 2, w: WIDTH.line, ink: 'red', over: 0 });
    });
    // The door he came in by, in the right wall: planks, and the girls outside it.
    const entry = door(st, room, { wall: 'right', at: 0.48, span: 0.24, h: 1.12 });
    st.wall(() => {
      for (const u of [0.26, 0.5, 0.74]) pen.line(at(entry, u, 0.03), at(entry, u, 0.97), { passes: 2, w: WIDTH.line, over: 0 });
      // A straw poked through a crack.
      const c = at(entry, 0.5, 0.52);
      pen.line(c, [c[0] - 30, c[1] + 12], { passes: 2, w: WIDTH.fine, ink: st.court ? 'paper' : 'ink' });
    });
    // The pane: one piece of glass let into the left wall, and it does not open.
    windowOn(st, room, { wall: 'left', at: 0.76, span: 0.22, sill: 0.7, top: 1.1, panes: [1, 1], wedge: 0.8 });

    // The bed, hard against the little door.
    bed(st, [528, 452], { along: 'x', head: 'right', len: 1.2, w: 0.5 });
    // Under it, the heath landscapes: the corners of three canvases.
    st.item(453, () => {
      const [X, Z] = st.ground([500, 456]);
      for (const [dx, dz, w] of [[-0.3, -0.02, 0.46], [-0.02, -0.16, 0.5], [0.3, -0.05, 0.42]] as [number, number, number][]) {
        const q: Pt[] = [st.P(X + dx, 0.015, Z + dz + 0.16), st.P(X + dx + w, 0.015, Z + dz + 0.16), st.P(X + dx + w, 0.015, Z + dz - 0.26), st.P(X + dx, 0.015, Z + dz - 0.26)];
        st.clear(q);
        pen.poly(q, true, { passes: 3, w: WIDTH.line });
        // Two frail trees far apart in dark grass, and the sun going down: the same on each.
        pen.hatch(sub(q, 0.04, 0.96, 0.6, 0.95), { gap: 2.4, angle: -8, w: WIDTH.fine });
        pen.hatch(sub(q, 0.04, 0.96, 0.08, 0.4), { gap: 3.2, angle: 4, w: WIDTH.fine, ink: 'red' });
        for (const u of [0.24, 0.74]) pen.line(at(q, u, 0.62), at(q, u + 0.02, 0.28), { passes: 2, w: WIDTH.line, over: 0 });
      }
    });

    // The iron stove in the corner, lit: it is far too hot in here.
    stove(st, [716, 450], { kind: 'iron', w: 0.34, h: 0.56, pipe: room.H - 0.1, lit: true });

    // The easel, the judge in pastel on it, and the painter's shirt hung over one corner.
    st.item(522, () => {
      const f: Pt = [318, 522];
      const e = st.eh(f[1]);
      const E = (dx: number, dy: number): Pt => [f[0] + dx * e, f[1] - dy * e];
      const top = E(0.04, Math.min(1.12, room.H - 0.12));
      const canvas: Pt[] = [E(-0.27, 0.98), E(0.3, 1.03), E(0.33, 0.37), E(-0.25, 0.34)];
      // The back leg first, then the two in front.
      pen.line(top, E(0.42, 0.14), { passes: 3, w: WIDTH.bold });
      for (const foot of [E(-0.24, 0), E(0.3, -0.03)]) {
        const leg = strip(top, foot, 5, 8);
        st.clear(leg);
        st.face(leg, 0.5, { angle: -80, passes: 2 });
      }
      const ledge = strip(E(-0.3, 0.33), E(0.37, 0.36), 9);
      st.clear(canvas, 1);
      // The picture: a judge rising from his throne, and behind him something with wings on her heels, running.
      const throne = sub(canvas, 0.28, 0.72, 0.1, 0.95);
      pen.hatch(throne, { ink: 'red', gap: 3, angle: -70, w: WIDTH.line });
      pen.hatch(sub(canvas, 0.22, 0.78, 0.04, 0.16), { ink: 'red', gap: 2.4, angle: 10, w: WIDTH.line });
      const body: Pt[] = [at(canvas, 0.4, 0.4), at(canvas, 0.6, 0.36), at(canvas, 0.74, 0.62), at(canvas, 0.82, 0.95), at(canvas, 0.3, 0.95), at(canvas, 0.34, 0.6)];
      pen.erase(body);
      pen.tone(body, 0.88, { angle: -66, ink: 'blueBlack' });
      const head = at(canvas, 0.5, 0.28);
      const skull = oval(head[0], head[1], e * 0.045, e * 0.06, 9, 0.2);
      pen.erase(skull);
      pen.hatch(skull, { ink: 'violet', gap: 1.6, angle: -50, w: WIDTH.line });
      pen.curve(skull, true, { passes: 2, w: WIDTH.line });
      pen.line(at(canvas, 0.36, 0.56), at(canvas, 0.2, 0.7), { passes: 3, w: WIDTH.bold, ink: 'blueBlack' });
      pen.curve([at(canvas, 0.8, 0.3), at(canvas, 0.9, 0.2), at(canvas, 0.86, 0.45), at(canvas, 0.94, 0.62)], false, { passes: 2, w: WIDTH.fine, ink: 'red' });
      pen.curve([at(canvas, 0.84, 0.16), at(canvas, 0.94, 0.08), at(canvas, 0.96, 0.2)], false, { passes: 2, w: WIDTH.fine, ink: 'red' });
      pen.poly(canvas, true, { passes: 3, w: WIDTH.bold });
      st.clear(ledge);
      st.face(ledge, 0.5, { angle: 4, passes: 2 });
      // The shirt: over the top left corner, one sleeve hanging down the front.
      const shirt: Pt[] = [E(-0.34, 1.0), E(-0.2, 1.1), E(0.02, 1.12), E(0.06, 0.96), E(-0.06, 0.9), E(-0.04, 0.56), E(-0.12, 0.5), E(-0.17, 0.84), E(-0.26, 0.62), E(-0.36, 0.64)];
      st.clear(shirt, 1);
      pen.poly(shirt, true, { passes: 3, w: WIDTH.line });
      st.shade(shirt, 0.2, { angle: -80 });
      pen.line(E(-0.2, 1.06), E(-0.22, 0.7), { passes: 1, w: WIDTH.fine, wob: 2 });
      pen.line(E(-0.1, 1.08), E(-0.09, 0.62), { passes: 1, w: WIDTH.fine, wob: 2 });
    });
    // His chair by the easel; pots of pastel and a jar of brushes on the floor beside it.
    chair(st, [420, 552], { facing: 'right' });
    st.item(574, () => {
      for (const [x, y, s] of [[250, 568, 15], [282, 580, 12], [226, 586, 11]] as [number, number, number][]) {
        const pot: Pt[] = [[x - s, y - s * 1.5], [x + s, y - s * 1.5], [x + s * 0.85, y], [x - s * 0.85, y]];
        st.clear(pot);
        st.face(pot, 0.3, { angle: -80, passes: 3 });
        pen.curve(oval(x, y - s * 1.5, s, s * 0.3, 8), true, { passes: 2, w: WIDTH.fine });
        if (s > 13) for (const dx of [-0.5, 0, 0.5]) pen.line([x + dx * s, y - s * 1.5], [x + dx * s * 2.2, y - s * 3.2], { passes: 2, w: WIDTH.line, ink: dx === 0 ? 'red' : 'ink' });
      }
    });
    void grow;
    void band;
  },
};

export const painterPlates: readonly Plate[] = [painterStair, studio];
