// The painter's house: the narrow stair up to his door, with the girls on
// it, and the wooden box under the roof where he lives and paints.

import type { Anchor } from '../../contracts.ts';
import type { Pt } from '../pen.ts';
import { WIDTH, mix, oval, strip } from '../pen.ts';
import type { Plate } from '../plate.ts';
import { ADULT, spot } from '../plate.ts';
import { at, band, extra, planks, sub, surface } from './town-kit.ts';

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
    landing: onStair(0.24, S_LAND, 4.42),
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
    const win: Pt[] = [P(S_XL, 2.0, 2.4), P(S_XL, 2.0, 3.15), P(S_XL, 1.58, 3.15), P(S_XL, 1.58, 2.4)];
    const patch: Pt[] = [P(S_XR, 1.78, 2.15), P(S_XR, 1.6, 2.85), P(S_XR, 1.02, 2.85), P(S_XR, 1.2, 2.15)];
    st.light(win);
    st.light(patch);

    // The door: unpainted planks, two battens and a brace, and the name.
    const dw = 0.4;
    const dh = 1.42;
    const doorQ: Pt[] = [P(-dw - 0.02, S_LAND + dh, S_ZB), P(dw - 0.02, S_LAND + dh, S_ZB), P(dw - 0.02, S_LAND, S_ZB), P(-dw - 0.02, S_LAND, S_ZB)];

    st.wall(() => {
      surface(st, leftWall, { day: 0.3, dark: 0.92, angle: -74 });
      surface(st, rightWall, { day: 0.42, dark: 0.92, angle: -36 });
      surface(st, backWall, { day: 0.36, dark: 0.84, angle: -58, red: true, holes: [doorQ] });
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
      pen.poly(win, true, { passes: 3, w: WIDTH.line });
      pen.line(mix(win[0] as Pt, win[3] as Pt, 0.5), mix(win[1] as Pt, win[2] as Pt, 0.5), { passes: 2, w: WIDTH.line, over: 0 });
      pen.line(mix(win[0] as Pt, win[1] as Pt, 0.5), mix(win[3] as Pt, win[2] as Pt, 0.5), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.line(mix(win[3] as Pt, win[2] as Pt, -0.12), mix(win[3] as Pt, win[2] as Pt, 1.1), { passes: 3, w: WIDTH.bold });
      // Its light on the other wall: the edge of it, and the bar's shadow.
      pen.poly(patch, true, { passes: 1, w: WIDTH.fine, o: 0.7 });
      pen.line(mix(patch[0] as Pt, patch[3] as Pt, 0.5), mix(patch[1] as Pt, patch[2] as Pt, 0.5), { passes: 1, w: WIDTH.fine, over: 0, o: 0.7 });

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
      const n0 = at(doorQ, 0.05, 0.155);
      let x = n0[0];
      const size = ((doorQ[1] as Pt)[0] - (doorQ[0] as Pt)[0]) / 7.6;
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
    // The landing's own edge.
    const landing: Pt[] = [P(S_XL, S_LAND, S_ZB), P(S_XR, S_LAND, S_ZB), P(S_XR, S_LAND, zTop), P(S_XL, S_LAND, zTop)];
    void landing;

    // The girls: the hunchbacked one who leads, one against the wall, one sitting at the top, one coming up behind us.
    const girl = (X: number, step: number, k: number, character: string, look: Record<string, string>, facing: -1 | 1, pose?: string): void => {
      const Z = S_Z0 + (step + 0.5) * S_TREAD;
      const p = P(X, (step + 1) * S_RISE, Z);
      extra(st, { x: p[0], y: p[1], scale: ((ADULT * S_DEPTH) / Z) * k, character, look, facing, pose, order: P(S_XL, (step + 1) * S_RISE, S_Z0 + step * S_TREAD)[1] + 0.5 });
    };
    girl(-0.4, 4, 0.8, 'girl-leader', { build: 'bent', age: 'young', hair: 'long', dress: 'apron' }, 1);
    girl(0.46, 6, 0.74, 'girl-wall', { build: 'small', age: 'young', hair: 'scribble', dress: 'dress' }, -1);
    girl(-0.3, 9, 0.7, 'girl-top', { build: 'small', age: 'young', hair: 'bun', dress: 'blouse' }, 1, 'sitting');
    girl(0.18, 1, 0.78, 'girl-behind', { build: 'small', age: 'young', hair: 'long', dress: 'dress' }, -1);
    void band;
  },
};

export const painterPlates: readonly Plate[] = [painterStair];
