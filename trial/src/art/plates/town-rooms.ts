// Four places out in the town: the mother's room, the churchyard of the
// dream, the landing in Charlottenstrasse and the taproom of the Bridge Inn.

import type { Pt } from '../pen.ts';
import { WIDTH, clipToRect, grow, hull, inside, lerp, mix, oval, smooth, strip } from '../pen.ts';
import type { Box, Plate, Stage } from '../plate.ts';
import { ADULT, bench, chair, door, lamp, spot, stand, table, windowOn } from '../plate.ts';
import { band, can, drawCan, inQuad, slabOn } from './court_kit.ts';
import { photograph } from './lodging-kit.ts';
import { extra, glow, surface } from './town-kit.ts';

// ---------------------------------------------------------------- the mother's room

const MOTHER_HY = 250;
/** How far the morning light reaches into the room from the window. */
const REACH = 2.4;

/**
 * A high-backed wooden chair with arms, seen from the side: whoever sits in it
 * faces the right of the page. X0 is the back of its seat and Z0 its near
 * side, in the room; `order` is its place among the things on the floor.
 */
function sideArmchair(st: Stage, X0: number, Z0: number, order: number, wood = 0.3): void {
  // In the dark manner it is left nearly bare, or it would be lost against the floor.
  const tone = st.court ? wood * 0.3 : wood;
  const D = 0.42;
  const W = 0.44;
  const Z1 = Z0 + W;
  const XF = X0 + D;
  const seatH = 0.3;
  const backH = 0.78;
  const armH = 0.5;
  const rake = 0.09;
  const wide = (Z: number, w: number): number => (w * st.depth_) / Z;
  const back = (h: number, Z: number): Pt => st.P(X0 - (rake * h) / backH, h, Z);
  const backPost = (Z: number): Pt[] => strip(back(0, Z), back(backH, Z), wide(Z, 0.036), wide(Z, 0.03));
  const frontPost = (Z: number): Pt[] => strip(st.P(XF - 0.02, 0, Z), st.P(XF - 0.02, armH, Z), wide(Z, 0.034));
  st.item(order, () => {
    const pen = st.pen;
    const seat = st.boxAt(X0, seatH - 0.05, Z0, D, 0.05, W);
    const pad = st.boxAt(X0 + 0.03, seatH, Z0 + 0.03, D - 0.06, 0.045, W - 0.06);
    // Its shadow, and hers, thrown away from the window.
    if (!st.court) pen.hatch(clipToRect([st.P(X0, 0, Z1), st.P(XF, 0, Z1), st.P(XF + 0.02, 0, Z0), st.P(XF - 0.05, 0, Z0 - 0.7), st.P(X0 - 0.14, 0, Z0 - 0.7), st.P(X0 - 0.06, 0, Z0)], 0, 0, 1000, 588), { angle: -4, gap: 4.2, w: WIDTH.fine, len: 80, skip: 0.05, over: 2 });
    const far = [backPost(Z1), frontPost(Z1)];
    const slab: Pt[] = [back(backH - 0.02, Z1), back(backH - 0.02, Z0), back(seatH + 0.06, Z0), back(seatH + 0.06, Z1)];
    const nearBack = backPost(Z0);
    const nearLeg = frontPost(Z0);
    const rail = strip(back(0.13, Z0), st.P(XF - 0.02, 0.13, Z0), wide(Z0, 0.022));
    const arm = strip(back(armH, Z0), st.P(XF + 0.04, armH, Z0), wide(Z0, 0.04));
    // The pillow tied to its back.
    const p0 = back(backH - 0.03, Z0 + 0.03);
    const p1 = back(0.48, Z0 + 0.03);
    const out = wide(Z0, 0.1);
    const pillow = smooth([p0, [p0[0] + out * 0.75, p0[1] + 5], [mix(p0, p1, 0.5)[0] + out, mix(p0, p1, 0.5)[1]], [p1[0] + out * 0.8, p1[1] - 4], p1], 3, true);
    pen.eraseAll([...far, slab, nearBack, nearLeg, rail, arm, seat.hull, pad.hull, pillow], band(st));
    for (const s of far) st.face(s, tone, { angle: -80, passes: 1 });
    st.face(slab, tone * 0.7, { angle: -70, passes: 2 });
    st.face(rail, tone, { angle: -10, passes: 1 });
    st.solid(seat, tone, { keep: true, lw: WIDTH.bold });
    st.solid(pad, 0.14, { keep: true });
    st.face(pillow, 0.1, { angle: -30, passes: 2, skip: 0.2 });
    st.face(nearLeg, tone, { angle: -80, passes: 2 });
    st.face(nearBack, tone, { angle: -80, passes: 2 });
    st.face(arm, tone * 0.7, { angle: -8, passes: 3 });
  });
}

const mother: Plate = {
  id: 'mother',
  anchors: {
    chair: spot(640, 382),
    window: spot(700, 234),
    door: spot(166, 330),
    in_chair: stand(686, 520, MOTHER_HY),
    middle: stand(318, 545, MOTHER_HY),
  },
  stand: { in_chair: { pose: 'sitting', facing: 1, order: 536.5 } },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [540, MOTHER_HY], depth: 900, skew: 0.008, splay: -0.008 });
    st.lightSide = 1;
    // A small room and a low one. The wall the window is in is the darkest by day: the light comes past it.
    const room = st.room({ back: [236, 860, 440], height: 1.55, low: 1.36, boards: 9, tones: { back: 0.13, left: 0.22, right: 0.05, floor: 0.42, ceiling: 0.04 } });
    const ZB = room.ZB;
    const along = (X: number): number => (X - room.XL) / (room.XR - room.XL);
    // The ceiling comes down in the dark manner: what hangs on the wall hangs under it.
    const winTop = Math.min(1.38, room.H - 0.04);
    const hung = Math.min(1.4, room.H - 0.07);

    // The door the cousin stays in, and the one window, which she sits against.
    door(st, room, { wall: 'left', at: 0.4, span: 0.3, h: 1.25, open: 0.62, beyond: 'dark' });
    const W0 = 0.5;
    const W1 = 1.3;
    const SILL = 0.4;
    const win = windowOn(st, room, {
      wall: 'back',
      at: along((W0 + W1) / 2),
      w: W1 - W0,
      sill: SILL,
      top: winTop,
      panes: [2, 3],
      view: (q) => {
        // The town across the way, over the roofs: the church tower, a gable, a chimney. Nothing lower, where her head is.
        const at = (u: number, v: number): Pt => inQuad(q, u, v);
        const fine = { passes: 1, w: WIDTH.fine, over: 0 } as const;
        const roof: Pt[] = [at(0.4, 0.6), at(0.58, 0.36), at(0.78, 0.6)];
        pen.hatch([...roof], { gap: 4.5, angle: -72, w: WIDTH.fine, skip: 0.2 });
        pen.poly(roof, false, fine);
        pen.poly([at(0.84, 0.6), at(0.84, 0.46), at(0.9, 0.46), at(0.9, 0.6)], false, fine);
        pen.poly([at(0.14, 0.6), at(0.14, 0.34), at(0.21, 0.1), at(0.28, 0.34), at(0.28, 0.6)], false, fine);
        pen.line(at(0.14, 0.34), at(0.28, 0.34), fine);
        pen.line(at(0.02, 0.6), at(0.98, 0.6), fine);
        pen.hatch([at(0.02, 0.6), at(0.98, 0.6), at(0.98, 0.66), at(0.02, 0.66)], { gap: 5, angle: -80, w: WIDTH.fine, skip: 0.3 });
      },
    });

    // Where the light of the window lies on the floor: further into the room for the top of the window than for its sill.
    const land = (X: number, h: number): Pt => st.P(X - h * 0.08 * REACH, 0, ZB - h * 0.62 * REACH);
    const patch: Pt[] = [land(W0, SILL), land(W1, SILL), land(W1, winTop), land(W0, winTop)];
    st.light(patch);

    st.wall(() => {
      // The shadows of the window's bars across the light on the boards.
      const shade = { passes: 1, w: WIDTH.fine, over: 0, o: 0.8 } as const;
      pen.line(mix(patch[0] as Pt, patch[1] as Pt, 0.5), mix(patch[3] as Pt, patch[2] as Pt, 0.5), shade);
      for (const t of [1 / 3, 2 / 3]) pen.line(mix(patch[0] as Pt, patch[3] as Pt, t), mix(patch[1] as Pt, patch[2] as Pt, t), shade);
      // The sill, which is deep, and takes the light.
      const sill: Pt[] = [inQuad(win, -0.04, 1), inQuad(win, 1.04, 1), [inQuad(win, 1.06, 1)[0], inQuad(win, 1.06, 1)[1] + 7], [inQuad(win, -0.06, 1)[0], inQuad(win, -0.06, 1)[1] + 7]];
      st.clear(sill);
      pen.poly(sill, true, { passes: 2, w: WIDTH.line });
      // A crucifix on the wall, and under it the photograph she can no longer make out.
      const cx = along(-0.72);
      const up = strip(room.on('back', cx, hung - 0.42), room.on('back', cx, hung), 5.5);
      const bar = strip(room.on('back', cx - 0.03, hung - 0.12), room.on('back', cx + 0.03, hung - 0.12), 5);
      pen.eraseAll([up, bar]);
      for (const s of [up, bar]) {
        pen.tone(s, 0.85, { angle: -70 });
        pen.poly(s, true, { passes: 2, w: WIDTH.fine });
      }
      photograph(st, room.quad('back', along(-0.3), along(-0.08), hung - 0.5, hung - 0.16));
      // Her stick, stood against the wall where her hand can find it.
      const tip = st.P(W1 + 0.2, 0, ZB - 0.07);
      const grip = room.on('back', along(W1 + 0.15), 0.6);
      const crook: Pt[] = [grip, [grip[0] - 2, grip[1] - 11], [grip[0] + 8, grip[1] - 17], [grip[0] + 17, grip[1] - 10], [grip[0] + 17, grip[1] - 1]];
      pen.eraseAll([strip(tip, grip, 5), hull(crook)], band(st));
      pen.line(tip, grip, { passes: 3, w: WIDTH.line, over: 0 });
      pen.curve(crook, false, { passes: 3, w: WIDTH.line, over: 0 });
    });

    sideArmchair(st, 0.41, 3.167, 535, 0.24);
    // The little table at her back: her cup, and the book that is read to her.
    table(st, st.P(-0.25, 0, 3.9), {
      w: 0.42,
      d: 0.36,
      h: 0.44,
      cloth: true,
      on: (top) => {
        slabOn(st, top, 0.5, 0.86, 0.3, 0.72, 5, 0.7);
        const c = top.c(0.26, 1, 0.5);
        const cup = can(c, 6.5, 9, 1.2);
        st.clear(cup);
        drawCan(st, c, 6.5, 9, 0.2, 1.2);
      },
    });
  },
};

// ---------------------------------------------------------------- the churchyard of the dream

const DREAM_HY = 236;

/** A strip of ground along a line of [X, Z] places, `half` eye-heights to each side of it: a path, as it lies on the page. */
function pathOn(st: Stage, line: readonly Pt[], half: number): Pt[] {
  const mid = smooth(line, 5);
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < mid.length; i++) {
    const a = mid[Math.max(i - 1, 0)] as Pt;
    const b = mid[Math.min(i + 1, mid.length - 1)] as Pt;
    const c = mid[i] as Pt;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / d;
    const nz = -(b[0] - a[0]) / d;
    left.push(st.P(c[0] - nx * half, 0, c[1] - nz * half));
    right.push(st.P(c[0] + nx * half, 0, c[1] + nz * half));
  }
  return [...left, ...right.reverse()];
}

/**
 * A head of leaves as the pen makes one by daylight: a ring of small arcs,
 * a few more inside it, and hatching on the side the sun does not reach
 * (the sun stands to the right). `c` is its middle; rx and ry its half sizes.
 */
function leaves(st: Stage, c: Pt, rx: number, ry: number, seed: string, tone = 0.34): void {
  const pen = st.pen;
  const r = st.rnd.fork('leaves' + seed);
  const n = Math.max(9, Math.round((rx + ry) / 9));
  const at = (a: number, k: number): Pt => [c[0] + Math.cos(a) * rx * k, c[1] + Math.sin(a) * ry * k];
  const ring: Pt[] = [];
  for (let i = 0; i < n; i++) ring.push(at((i / n) * Math.PI * 2, r.range(0.88, 1.08)));
  st.clear(clipToRect(smooth(ring, 3, true), 0, 0, 1000, 600), 1);
  // The dark of it lies low and to the left.
  const dark: Pt[] = [];
  for (let i = 0; i <= 10; i++) dark.push(at(Math.PI * (0.18 + (i / 10) * 1.12), 0.96));
  for (let i = 10; i >= 0; i--) {
    const p = at(Math.PI * (0.18 + (i / 10) * 1.12), 0.5);
    dark.push([p[0] + rx * 0.2, p[1] - ry * 0.22]);
  }
  st.shade(clipToRect(dark, 2, 2, 998, 598), tone, { angle: -52, wob: 1.4, skip: 0.06 });
  for (let i = 0; i < n; i++) {
    const a = ring[i] as Pt;
    const b = ring[(i + 1) % n] as Pt;
    if (Math.max(a[0], b[0]) < 3 || Math.min(a[0], b[0]) > 997) continue;
    const m = mix(a, b, 0.5);
    const out = 0.16 + r.range(0, 0.1);
    pen.curve([a, [m[0] + (m[0] - c[0]) * out, m[1] + (m[1] - c[1]) * out], b], false, { passes: 2, w: WIDTH.fine, wob: 0.8 });
  }
  const inner = Math.round(n * 0.55);
  for (let i = 0; i < inner; i++) {
    const p = at(r.range(0, Math.PI * 2), r.range(0.15, 0.68));
    if (p[0] < 6 || p[0] > 994) continue;
    const s = Math.min(rx, ry) * r.range(0.16, 0.26);
    pen.curve([[p[0] - s, p[1] + s * 0.3], [p[0] - s * 0.3, p[1] - s * 0.5], [p[0] + s * 0.6, p[1] - s * 0.35], [p[0] + s, p[1] + s * 0.4]], false, { passes: 1, w: WIDTH.fine, over: 0 });
  }
}

/** A tree in leaf: its trunk and one or more heads of leaves. `foot` is where it stands, h its height and w the breadth of its crown, on the page. */
function leafTree(st: Stage, foot: Pt, h: number, w: number, seed: string, tone = 0.34): void {
  const pen = st.pen;
  const fork: Pt = [foot[0], foot[1] - h * 0.36];
  const trunk: Pt[] = [[foot[0] - w * 0.07, foot[1]], [fork[0] - w * 0.045, fork[1]], [fork[0] + w * 0.045, fork[1]], [foot[0] + w * 0.07, foot[1]]];
  st.clear(trunk);
  pen.tone(trunk, st.court ? 0.4 : 0.72, { angle: -84 });
  pen.poly([trunk[0] as Pt, trunk[1] as Pt], false, { passes: 2, w: WIDTH.line });
  pen.poly([trunk[3] as Pt, trunk[2] as Pt], false, { passes: 2, w: WIDTH.line });
  leaves(st, [foot[0], foot[1] - h * 0.66], w * 0.5, h * 0.36, seed, tone);
}

/** What stands on a grave in the rows: a cross or a headstone, `h` eye-heights high. */
interface Grave {
  X: number;
  Z: number;
  kind: 'cross' | 'slab';
  h: number;
  lean: number;
}

const dream: Plate = {
  id: 'dream',
  anchors: {
    mound: spot(664, 520),
    stone: spot(596, 346),
    artist: stand(526, 492, DREAM_HY),
  },
  stand: { artist: { facing: 1 } },
  draw(st) {
    const pen = st.pen;
    const r = st.rnd.fork('dream');
    st.view({ vp: [500, DREAM_HY], depth: 900 });
    st.lightSide = 1;
    const whole = (poly: readonly Pt[]): Pt[] => clipToRect(poly, 0, 0, 1000, 600);

    // The winding path, which is light whatever the manner; the sun and two clouds.
    const paths = [
      pathOn(st, [[-1.4, 2.2], [-0.98, 3.1], [-0.92, 4.3], [-1.4, 6.2], [-2.3, 8.6], [-2.6, 11.5], [-3.8, 15.5], [-5.3, 19], [-5.55, 21]], 0.38),
    ].map(whole);
    for (const p of paths) st.light(p);
    const sun: Pt = [640, 60];
    st.light(glow(st.rnd.fork('sun'), sun, 44));
    const clouds: Pt[][] = [
      smooth([[306, 96], [324, 74], [360, 70], [382, 52], [426, 50], [448, 68], [482, 70], [498, 90], [470, 100], [340, 102]], 3, true),
      smooth([[902, 52], [914, 38], [938, 36], [952, 26], [972, 30], [980, 42], [990, 48], [984, 58], [960, 62], [912, 62]], 3, true),
    ];
    for (const c of clouds) st.light(c);

    // The stone: a tall slab with a round head, turned a little towards whoever writes on it.
    const TH = (18 * Math.PI) / 180;
    const SW = 0.66;
    const ST = 0.17;
    const SX = -0.07;
    const SZ = 3.78;
    const S = (u: number, Y: number, k: number): Pt => st.P(SX + u * SW * Math.cos(TH) - k * ST * Math.sin(TH), Y, SZ + u * SW * Math.sin(TH) + k * ST * Math.cos(TH));
    const head = (u: number, base = 0.93, rise = 0.15): number => base + rise * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2));
    const arch = (k: number, u0: number, u1: number, n: number): Pt[] => Array.from({ length: n + 1 }, (_, i) => S(lerp(u0, u1, i / n), head(lerp(u0, u1, i / n)), k));
    const face: Pt[] = [S(0, 0, 0), ...arch(0, 0, 1, 14), S(1, 0, 0)];
    const flank: Pt[] = [S(0, 0, 1), ...arch(1, 0, 0.32, 5), ...arch(0, 0, 0.32, 5).reverse(), S(0, 0, 0)];

    // The mound before it: its foot on the ground, and its ridge.
    const MC: Pt = [SX + 0.56 * SW * Math.cos(TH) + Math.sin(TH) * 0.78, SZ + 0.56 * SW * Math.sin(TH) - Math.cos(TH) * 0.78];
    const along: Pt = [Math.sin(TH), -Math.cos(TH)];
    const across: Pt = [Math.cos(TH), Math.sin(TH)];
    const ridge: Pt[] = [];
    const footL: Pt[] = [];
    const footR: Pt[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const s = Math.sin(Math.PI * t);
      const c: Pt = [MC[0] + along[0] * (t - 0.5) * 0.96, MC[1] + along[1] * (t - 0.5) * 0.96];
      const w = 0.27 * s ** 0.5;
      ridge.push(st.P(c[0], 0.25 * s ** 0.6 * (1 + 0.12 * Math.sin(i * 2.4)), c[1]));
      footL.push(st.P(c[0] - across[0] * w, 0, c[1] - across[1] * w));
      footR.push(st.P(c[0] + across[0] * w, 0, c[1] + across[1] * w));
    }
    const heap = whole(hull([...ridge, ...footL, ...footR]));

    const leftAt = st.P(-0.42, 0, 3.82);
    const rightAt = st.P(0.872, 0, 3.98);

    st.wall(() => {
      // The sky: almost nothing, in the day manner.
      surface(st, [[0, 0], [1000, 0], [1000, 242], [0, 242]], { day: 0.05, dark: 0.92, red: true, angle: -6, len: 170, fade: [[500, 10], [500, 190]] });
      pen.curve(oval(sun[0], sun[1], 20, 20, 12), true, { passes: 2, w: WIDTH.line });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + r.range(-0.1, 0.1);
        const r0 = r.range(29, 33);
        const r1 = r.range(42, 58);
        pen.line([sun[0] + Math.cos(a) * r0, sun[1] + Math.sin(a) * r0], [sun[0] + Math.cos(a) * r1, sun[1] + Math.sin(a) * r1], { passes: 1, w: WIDTH.fine, ink: st.court ? 'red' : 'ink', over: 0 });
      }
      for (const c of clouds) pen.curve(c, true, { passes: 1, w: WIDTH.fine, wob: 1.6, o: 0.8 });
      for (const [x, y, s] of [[548, 150, 7], [574, 138, 5], [806, 34, 6]] as [number, number, number][]) pen.poly([[x - s, y - s * 0.5], [x, y], [x + s, y - s * 0.6]], false, { passes: 1, w: WIDTH.fine, over: 0 });

      // Beyond the wall: poplars and one broad tree. Then the wall itself, along the whole of the far side.
      for (const [X, h, w] of [[-9.5, 5.2, 1.3], [-8.4, 4.4, 1.1], [12.3, 5.4, 1.4], [13.7, 4.4, 1.2]] as [number, number, number][]) {
        leafTree(st, st.P(X, 0, 27), (h * 900) / 27, (w * 900) / 27, 'poplar' + X, 0.42);
      }
      leafTree(st, st.P(7.4, 0, 22), (5.6 * 900) / 22, (4.6 * 900) / 22, 'oak', 0.4);
      const wallTop = DREAM_HY + (900 / 26) * 0.08;
      const wallFoot = DREAM_HY + 900 / 26;
      const wall: Pt[] = [[0, wallTop], [1000, wallTop], [1000, wallFoot], [0, wallFoot]];
      st.clear(wall);
      surface(st, wall, { day: 0.26, dark: 0.8, angle: -82, len: 40 });
      pen.line([24, wallTop], [976, wallTop], { passes: 3, w: WIDTH.line, ink: st.court ? 'paper' : 'ink' });

      // The chapel with its little bell.
      const C = (X: number, Y: number, Z: number): Pt => st.P(X, Y, Z);
      const gable: Pt[] = [C(-7.1, 0, 21), C(-7.1, 2.2, 21), C(-5.55, 3.5, 21), C(-4, 2.2, 21), C(-4, 0, 21)];
      const side: Pt[] = [C(-4, 2.2, 21), C(-4, 2.2, 25.5), C(-4, 0, 25.5), C(-4, 0, 21)];
      const roof: Pt[] = [C(-5.55, 3.5, 21), C(-5.55, 3.5, 25.5), C(-4, 2.2, 25.5), C(-4, 2.2, 21)];
      const turret: Pt[] = [C(-5.95, 3.3, 21), C(-5.95, 4.25, 21), C(-5.55, 5.1, 21), C(-5.15, 4.25, 21), C(-5.15, 3.3, 21)];
      const porch: Pt[] = [C(-5.95, 0, 21), C(-5.95, 1.0, 21), C(-5.55, 1.45, 21), C(-5.15, 1.0, 21), C(-5.15, 0, 21)];
      pen.eraseAll([gable, side, roof, turret], band(st));
      st.shade(gable, 0.14, { angle: -70 });
      st.shade(side, 0.4, { angle: -80 });
      pen.tone(roof, st.court ? 0.4 : 0.7, { angle: -30 });
      pen.tone(porch, 0.85, { angle: -80 });
      for (const q of [gable, side, roof, turret, porch]) pen.poly(q, true, { passes: 2, w: WIDTH.line });
      const bell = C(-5.55, 3.95, 21);
      pen.scribble(oval(bell[0], bell[1], 5, 7, 7), { gap: 1.3, w: WIDTH.line });
      const rose = C(-5.55, 2.25, 21);
      pen.curve(oval(rose[0], rose[1], 6, 6, 8), true, { passes: 2, w: WIDTH.fine });
      const tip = C(-5.55, 5.1, 21);
      pen.line(tip, [tip[0], tip[1] - 16], { passes: 2, w: WIDTH.line, over: 0 });
      pen.line([tip[0] - 5, tip[1] - 11], [tip[0] + 5, tip[1] - 11], { passes: 2, w: WIDTH.line, over: 0 });

      // The ground: grass, lighter towards us, and the paths left bare in it.
      surface(st, [[0, wallFoot], [1000, wallFoot], [1000, 600], [0, 600]], { day: 0.2, dark: 0.86, angle: 3, len: 70, fade: [[500, wallFoot], [500, 720]] });
      if (!st.court) for (const p of paths) pen.poly(p, true, { passes: 1, w: WIDTH.fine, wob: 1.6, o: 0.8 });
      const tufts = st.rnd.fork('tufts');
      for (let i = 0; i < 90; i++) {
        const Z = 2.5 + tufts.next() * tufts.next() * 12;
        const p = st.P(tufts.range(-7, 7), 0, Z);
        if (p[0] < 20 || p[0] > 980 || p[1] > 590 || paths.some((q) => inside(q, p[0], p[1])) || inside(heap, p[0], p[1])) continue;
        const s = 26 / Z;
        for (const dx of [-0.5, 0, 0.55]) pen.line([p[0] + dx * s, p[1]], [p[0] + dx * s * 2.4 + tufts.range(-1, 1), p[1] - s * tufts.range(0.8, 1.4)], { passes: 1, w: WIDTH.fine, over: 0, ink: st.court ? 'paper' : 'ink', o: 0.8 });
      }

      // The rows of the dead: crosses and headstones, smaller and smaller.
      const graves: Grave[] = [];
      const g = st.rnd.fork('graves');
      for (const [Z, x0, x1, step] of [[5.9, -7, 7, 1.15], [7.6, -8, 9, 1.2], [9.8, -10, 11, 1.3], [12.6, -12, 13, 1.45], [16, -14, 16, 1.7], [20.5, -3, 20, 2.1]] as [number, number, number, number][]) {
        for (let X = x0; X < x1; X += step) {
          const gx = X + g.range(-0.2, 0.2);
          const gz = Z + g.range(-0.3, 0.3);
          const p = st.P(gx, 0, gz);
          const kind = g.chance(0.5) ? 'cross' : 'slab';
          const h = kind === 'cross' ? g.range(0.62, 0.86) : g.range(0.46, 0.7);
          if (p[0] < 30 || p[0] > 972 || paths.some((q) => inside(q, p[0], p[1] + 2) || inside(q, p[0], p[1] - 6))) continue;
          // Nothing stands where the stone, the mound and the three men are.
          if ((gz < 6.6 && gx > -1.1 && gx < 2.7) || (gz < 8.6 && gx > -1.3 && gx < 3.1)) continue;
          graves.push({ X: gx, Z: gz, kind, h, lean: g.range(-0.05, 0.05) });
        }
      }
      const shapes: { g: Grave; parts: Pt[][] }[] = graves.map((gr) => {
        const s = 900 / gr.Z;
        const f = st.P(gr.X, 0, gr.Z);
        const top: Pt = [f[0] + gr.lean * gr.h * s, f[1] - gr.h * s];
        if (gr.kind === 'cross') {
          const c = mix(f, top, 0.72);
          return { g: gr, parts: [strip(f, top, 0.07 * s, 0.06 * s), strip([c[0] - 0.19 * s, c[1] + gr.lean * 3], [c[0] + 0.19 * s, c[1] - gr.lean * 3], 0.06 * s)] };
        }
        const w = 0.19 * s;
        const sh = mix(f, top, 0.72);
        const slab: Pt[] = [[f[0] - w, f[1]], [sh[0] - w, sh[1]], [sh[0] - w * 0.7, mix(sh, top, 0.7)[1]], [top[0], top[1]], [sh[0] + w * 0.7, mix(sh, top, 0.7)[1]], [sh[0] + w, sh[1]], [f[0] + w, f[1]]];
        return { g: gr, parts: [slab] };
      });
      pen.eraseAll(shapes.flatMap((s) => s.parts), band(st));
      for (const { g: gr, parts } of shapes) {
        const s = 900 / gr.Z;
        const f = st.P(gr.X, 0, gr.Z);
        const big = s > 90;
        for (const part of parts) {
          if (gr.kind === 'cross') pen.tone(part, st.court ? 0.45 : 0.8, { angle: -78 });
          else st.shade(part, 0.3, { angle: -70, skip: 0.1 });
          pen.poly(part, true, { passes: big ? 2 : 1, w: big ? WIDTH.line : WIDTH.fine });
        }
        // The little heap before each, and its shadow thrown our way.
        pen.curve([[f[0] - 0.28 * s, f[1] + 0.03 * s], [f[0] - 0.1 * s, f[1] - 0.05 * s], [f[0] + 0.14 * s, f[1] - 0.04 * s], [f[0] + 0.3 * s, f[1] + 0.04 * s]], false, { passes: 1, w: WIDTH.fine, ink: st.court ? 'paper' : 'ink', over: 0 });
        if (!st.court) pen.hatch([[f[0] - 0.1 * s, f[1]], [f[0] + 0.1 * s, f[1]], [f[0] - 0.2 * s, f[1] + 0.12 * s], [f[0] - 0.5 * s, f[1] + 0.1 * s]], { gap: 2.6, angle: 4, w: WIDTH.fine });
      }
    });

    // The bush somebody steps out of.
    const bushAt = st.P(-1.58, 0, 3.3);
    st.item(bushAt[1], () => {
      const e = st.eh(bushAt[1]);
      if (!st.court) pen.tone([[bushAt[0] - e * 0.5, bushAt[1] - 4], [bushAt[0] + e * 0.36, bushAt[1] - 6], [bushAt[0] + e * 0.3, bushAt[1] + 9], [bushAt[0] - e * 0.6, bushAt[1] + 12]], 0.3, { angle: 4, over: 3 });
      for (let i = 0; i < 4; i++) pen.line([bushAt[0] + (i - 1.5) * e * 0.06, bushAt[1] + 2], [bushAt[0] + (i - 1.5) * e * 0.15, bushAt[1] - e * 0.26], { passes: 2, w: WIDTH.line, wob: 2 });
      leaves(st, [bushAt[0] - e * 0.2, bushAt[1] - e * 0.4], e * 0.3, e * 0.3, 'bush-a', 0.4);
      leaves(st, [bushAt[0] + e * 0.14, bushAt[1] - e * 0.33], e * 0.3, e * 0.26, 'bush-b', 0.4);
    });

    // The stone, as it stands in the earth.
    st.item(470, () => {
      if (!st.court) {
        // Its shadow and the two men's, thrown to the left.
        pen.tone([S(0, 0, 1), S(0.6, 0, 0), st.P(SX - 0.78, 0, SZ - 0.3), st.P(SX - 1.0, 0, SZ - 0.04)], 0.26, { angle: 4, len: 60, over: 4 });
        for (const f of [leftAt, rightAt]) pen.tone([[f[0] + 14, f[1] - 4], [f[0] + 16, f[1] + 5], [f[0] - 62, f[1] + 12], [f[0] - 70, f[1] + 3]], 0.3, { angle: 4, over: 3 });
      }
      pen.eraseAll([face, flank], band(st));
      st.shade(flank, 0.62, { angle: -78 });
      st.shade(face, 0.27, { angle: -64, skip: 0.03 });
      st.shade([S(0, 0.3, 0), S(1, 0.18, 0), S(1, 0, 0), S(0, 0, 0)], 0.24, { angle: -82, skip: 0.2 });
      pen.poly(flank, true, { passes: 2, w: WIDTH.line });
      pen.poly(face, false, { passes: 4, w: WIDTH.bold });
      // The line the mason drew for the writing to stand on.
      pen.line(S(0.1, 0.8, 0), S(0.9, 0.8, 0), { passes: 1, w: WIDTH.fine, wob: 0.8, over: 0 });
      // As far as the writing has got: a few strokes in gold, and nothing to be read.
      const gold = st.rnd.fork('gold');
      const mark = { ink: 'gaslight', w: WIDTH.bold, passes: 2, wob: 0.5, over: 0 } as const;
      const strokes: Pt[][] = [];
      let u = 0.42;
      for (let word = 0; word < 2; word++) {
        for (let i = 0; i < 4; i++) {
          const hi = S(u, 0.9, 0);
          const lo = S(u + 0.008, 0.82, 0);
          const kind = gold.int(0, 3);
          const w = S(u + 0.03, 0.9, 0)[0] - hi[0];
          if (kind !== 2) strokes.push([hi, lo]);
          if (kind === 1) strokes.push([mix(hi, lo, 0.5), [mix(hi, lo, 0.5)[0] + w, mix(hi, lo, 0.45)[1]]]);
          if (kind === 2) strokes.push([[hi[0] + w, hi[1] + 1], [hi[0], mix(hi, lo, 0.5)[1]], [lo[0] + w, lo[1]]]);
          if (kind === 3) strokes.push([[hi[0] + w, hi[1]], [lo[0] + w * 0.9, lo[1]]]);
          u += 0.048;
        }
        u += 0.04;
      }
      // The gold stands clear of the grey of the stone.
      pen.eraseAll(strokes.map((q) => strip(q[0] as Pt, q[q.length - 1] as Pt, 6.5)));
      for (const q of strokes) pen.curve(q, false, mark);
      // Earth thrown up round its foot.
      for (let i = 0; i < 9; i++) {
        const p = S(-0.06 + i * 0.14, 0, -0.3);
        pen.curve([[p[0] - 7, p[1] + 2], [p[0], p[1] - 5 - (i % 3) * 2], [p[0] + 8, p[1] + 2]], false, { passes: 2, w: WIDTH.line, over: 0 });
      }
    });

    // The two men who hold it, one at each edge. They are part of the picture.
    const men = { build: 'medium', age: 'middle', hair: 'short', dress: 'jumper', turn: 'profile' } as const;
    extra(st, { x: leftAt[0], y: leftAt[1], scale: Math.round(st.eh(leftAt[1]) * ADULT), character: 'dream-left', look: { ...men, head: 'cap', face: 'moustache' }, pose: 'carrying', facing: 1, order: 472 });
    extra(st, { x: rightAt[0], y: rightAt[1], scale: Math.round(st.eh(rightAt[1]) * ADULT), character: 'dream-right', look: { ...men, build: 'stout', hair: 'cropped', face: 'full_beard' }, pose: 'carrying', facing: -1, order: 472.2 });

    // The fresh mound.
    st.item(486, () => {
      const m = st.rnd.fork('mound');
      // Its shadow lies on the grass on our side of it.
      if (!st.court) pen.tone(whole([...footL, ...footL.map((f, i): Pt => [f[0] - 30 * Math.sin((Math.PI * i) / 10) ** 0.5, f[1] + 9]).reverse()]), 0.34, { angle: 4, over: 3 });
      const outline = whole(smooth(heap.map((q): Pt => [q[0] + m.range(-3, 3), q[1] + m.range(-4, 2)]), 3, true));
      st.clear(outline, 1);
      // The earth lies as it fell from the spade: strokes run down from the ridge, close where the sun does not reach, few where it does.
      const along3 = (line: readonly Pt[], t: number): Pt => {
        const k = Math.min(9, Math.floor(t * 10));
        return mix(line[k] as Pt, line[k + 1] as Pt, t * 10 - k);
      };
      for (let i = 0; i < 118; i++) {
        const t = m.range(0.05, 0.95);
        const shadeSide = i < 92;
        const top = along3(ridge, t);
        const foot = along3(shadeSide ? footL : footR, t);
        const from = shadeSide ? m.range(0.08, 0.72) : m.range(0.3, 0.8);
        const to = Math.min(0.97, from + m.range(0.16, 0.3));
        const a = mix(top, foot, from);
        const b = mix(top, foot, to);
        if (b[1] > 594) continue;
        pen.line([a[0] + m.range(-2, 2), a[1]], [b[0] + m.range(-2, 2), b[1]], { passes: 1, w: shadeSide ? WIDTH.line : WIDTH.fine, wob: 1.2, over: 0 });
      }
      pen.curve(outline, true, { passes: 2, w: WIDTH.line, wob: 2.4 });
      pen.curve(ridge.slice(1, 10), false, { passes: 1, w: WIDTH.fine, wob: 2.6 });
      // Clods: on it, and rolled down from it into the grass.
      const box = grow(heap, 12);
      const clods: Pt[][] = [];
      for (let i = 0; i < 40; i++) {
        const t = m.range(0.04, 0.96);
        const a = mix(along3(footL, t), along3(footR, t), m.range(-0.16, 1.16));
        const lift = ((along3(footL, t)[1] + along3(footR, t)[1]) / 2 - along3(ridge, t)[1]) * m.range(0, 0.7);
        const q: Pt = [a[0], a[1] - lift];
        if (q[1] > 590 || !inside(box, q[0], q[1])) continue;
        clods.push(oval(q[0], q[1], m.range(2.6, 6), m.range(1.8, 3.8), 7, m.range(-0.4, 0.4)));
      }
      pen.eraseAll(clods, st.court ? 1.5 : 0.5);
      clods.forEach((clod, i) => {
        if (i % 3 !== 0) pen.scribble(clod, { gap: 1.6, w: WIDTH.fine, angle: -50 });
        pen.curve(clod, true, { passes: 2, w: WIDTH.fine, wob: 0.6 });
      });
    });

    // The spade they left standing in the grass beside it.
    const spadeAt = st.P(1.0, 0, 3.12);
    st.item(spadeAt[1], () => {
      const e = st.eh(spadeAt[1]);
      const top: Pt = [spadeAt[0] + e * 0.1, spadeAt[1] - e * 0.6];
      const neck = mix(spadeAt, top, 0.14);
      const blade: Pt[] = [[spadeAt[0] - e * 0.05, spadeAt[1] + 1], [neck[0] - e * 0.058, neck[1] + 2], [neck[0] + e * 0.05, neck[1] - 2], [spadeAt[0] + e * 0.058, spadeAt[1] - 2]];
      const shaft = strip(neck, top, e * 0.02);
      const bar = strip([top[0] - e * 0.05, top[1] + 1], [top[0] + e * 0.05, top[1] - 2], e * 0.024);
      if (!st.court) pen.tone([[spadeAt[0] + 10, spadeAt[1] - 3], [spadeAt[0] + 12, spadeAt[1] + 5], [spadeAt[0] - 60, spadeAt[1] + 10], [spadeAt[0] - 66, spadeAt[1] + 4]], 0.3, { angle: 4, over: 3 });
      pen.eraseAll([blade, shaft, bar], band(st));
      st.shade(blade, 0.6, { angle: -70 });
      pen.poly(blade, true, { passes: 3, w: WIDTH.line });
      st.face(shaft, 0.2, { angle: -80, passes: 2 });
      st.face(bar, 0.5, { angle: -80, passes: 2 });
      for (const dx of [-15, -4, 8, 18]) pen.curve([[spadeAt[0] + dx - 6, spadeAt[1] + 4], [spadeAt[0] + dx, spadeAt[1] - 3], [spadeAt[0] + dx + 7, spadeAt[1] + 4]], false, { passes: 2, w: WIDTH.line, over: 0 });
    });
  },
};

// ---------------------------------------------------------------- the landing in Charlottenstrasse

const LANDING_HY = 262;

/**
 * The thing on the stair: a flat star of a spool, wound with ends of thread,
 * that stands on one of its points and on the little rod set across the end
 * of the bar that comes out of its middle. `foot` is where the point stands
 * and `s` its whole height on the page.
 */
function spoolThing(st: Stage, foot: Pt, s: number): void {
  const pen = st.pen;
  const R = s / 1.81;
  const c: Pt = [foot[0], foot[1] - R];
  // The star is seen a little from one side, so that the bar out of its middle shows.
  const star: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : R * 0.48;
    star.push([c[0] + Math.cos(a) * rad * 0.82, c[1] + Math.sin(a) * rad]);
  }
  // The bar out of its middle, and the rod across the end of that, which is its other leg.
  const bar: Pt = [c[0] + s * 0.58, c[1] - s * 0.07];
  const leg: Pt = [bar[0] + s * 0.035, foot[1] + s * 0.05];
  const legTop: Pt = [bar[0] - s * 0.02, bar[1] - s * 0.14];
  pen.eraseAll([star, strip(c, bar, 3), strip(legTop, leg, 3)], st.court ? 4.5 : 3.2);
  // What little shadow it has, on the step.
  if (!st.court) pen.hatch([[foot[0] - s * 0.08, foot[1] + 1], [leg[0] + s * 0.16, leg[1]], [leg[0] + s * 0.24, leg[1] + s * 0.07], [foot[0] + s * 0.02, foot[1] + s * 0.09]], { gap: 2.2, angle: 4, w: WIDTH.fine });
  pen.poly(star, true, { passes: 3, w: WIDTH.line, wob: 0.6, over: 0 });
  // The thread: odd ends of it, no two alike, wound round the middle one over another.
  const inks = ['graphite', 'blueBlack', 'graphite', 'ink'] as const;
  inks.forEach((thread, k) => {
    const ring = oval(c[0] + (k - 1.5) * 0.5, c[1] + (k % 2) * 0.7, R * (0.47 - k * 0.07), R * (0.4 - k * 0.05), 9, 0.5 + k * 0.8);
    pen.curve(ring, true, { ink: thread, passes: 2, w: WIDTH.fine, wob: 0.9 });
  });
  pen.scribble(oval(c[0], c[1], R * 0.2, R * 0.22, 8), { ink: 'graphite', gap: 1.3, w: WIDTH.fine, angle: 30 });
  // An end of it hanging loose.
  const loose = star[3] as Pt;
  pen.curve([loose, [loose[0] - s * 0.13, loose[1] + s * 0.16], [loose[0] - s * 0.05, loose[1] + s * 0.3], [loose[0] - s * 0.15, loose[1] + s * 0.4]], false, { ink: 'graphite', passes: 2, w: WIDTH.fine, over: 0 });
  pen.line(c, bar, { passes: 3, w: WIDTH.line, wob: 0.5, over: 0 });
  pen.line(legTop, leg, { passes: 3, w: WIDTH.line, wob: 0.5, over: 0 });
  pen.specks(c[0], c[1], 0.7, 3, { w: WIDTH.bold });
}

const landing: Plate = {
  id: 'landing',
  anchors: {
    shut_door: spot(163, 330),
    flat_door: spot(360, 300),
    stair: spot(628, 250),
    step: spot(690, 386),
    in_doorway: stand(428, 480, LANDING_HY),
    middle: stand(262, 545, LANDING_HY),
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [380, LANDING_HY], depth: 900 });
    st.lightSide = -1;
    const room = st.room({ back: [70, 789, 476], height: 1.9, low: 1.5, boards: 9, tones: { back: 0.46, left: 0.58, right: 0.6, floor: 0.5, ceiling: 0.68 } });
    const ZB = room.ZB;
    const along = (X: number): number => (X - room.XL) / (room.XR - room.XL);
    const ink = st.court ? 'paper' : 'ink';
    const wide = (Z: number, w: number): number => (w * st.depth_) / Z;

    // The flat's door stands open into the flat, and the light of the flat lies on the landing.
    const D0 = -0.2;
    const D1 = 0.38;
    const DH = 1.28;
    const opening = room.quad('back', along(D0), along(D1), 0, DH);
    st.light(opening);
    st.light([st.P(D0, 0, ZB), st.P(D1, 0, ZB), st.P(0.6, 0, 3.08), st.P(-0.3, 0, 3.08)]);
    // The gas on the wall.
    const flame: Pt = [st.P(0.6, 0, ZB)[0], room.on('back', 0, Math.min(1.47, room.H - 0.1))[1]];
    st.light(glow(st.rnd.fork('gas'), flame, 76));

    // The door that is kept shut: the same brown, without plate or bell.
    const S0 = -1.3;
    door(st, room, { wall: 'back', at: along(S0 + 0.29), w: 0.58, h: DH, open: 0 });

    // The stair. The flight up begins where the doors' wall ends; beyond it, against the wall of the house, is the well the flight down goes into.
    const XA = 0.84;
    const XM = 1.32;
    const XR = room.XR;
    const Z0 = 2.9;
    const RISE = 0.11;
    const GO = 0.18;
    const slope = RISE / GO;
    const N = 13;
    const RAIL = 0.56;
    const edgeX = st.P(XA, 0, ZB)[0];
    const stepZ = (i: number): number => Z0 + GO * i;
    const stepY = (i: number): number => RISE * (i + 1);
    /** A place over the edges of the steps going up, on their landing side (XA) or their well side (XM). */
    const up = (X: number, Z: number, over: number): Pt => st.P(X, RISE + slope * (Z - Z0) + over, Z);
    const ZT = stepZ(N);

    st.wall(() => {
      // Past the corner of the wall the stair's own walls are dark, and so is the well.
      const shaft: Pt[] = [st.P(XA, 0, ZB), st.P(XA, room.H, ZB), st.P(XR, room.H, ZB), st.P(XR, 0, ZB)];
      const ZD = room.ZN * 0.97;
      const pit: Pt[] = [st.P(XM, 0, ZD), st.P(XR, 0, ZD), st.P(XR, 0, ZB), st.P(XM, 0, ZB)];
      pen.eraseAll([shaft, pit], band(st));
      surface(st, shaft, { day: 0.9, dark: 0.96, angle: -70, ignoreLights: true });
      surface(st, pit, { day: 0.93, dark: 0.97, angle: -62, ignoreLights: true });
      pen.line(shaft[0] as Pt, shaft[1] as Pt, { passes: 3, w: WIDTH.line, ink });
      // Where the landing stops at the well, and the rail of the flight down on the wall of the house, going down out of sight.
      pen.line(pit[0] as Pt, st.P(XM, 0, Z0), { passes: 3, w: WIDTH.line, ink, over: 0 });
      const down = (Z: number): Pt => st.P(XR, RAIL - slope * (Z - ZD), Z);
      const downEnd = ZD + 1.56;
      const downRail = strip(down(ZD), down(downEnd), wide(ZD, 0.036), wide(downEnd, 0.036));
      pen.erase(downRail, band(st));
      st.face(downRail, 0.16, { angle: -60, passes: 2 });
      for (const Z of [ZD + 0.34, ZD + 0.74, ZD + 1.14]) {
        const a = down(Z);
        pen.line([a[0], a[1] + wide(Z, 0.018)], [a[0] + wide(Z, 0.012), a[1] + wide(Z, 0.075)], { passes: 2, w: WIDTH.line, over: 0, ink });
      }

      // The flat's door: its frame, the hall beyond, and the leaf with its plate.
      const half = (D1 - D0) / 2;
      const frame: Pt[] = [st.P(D0 - half * 0.14, DH + 0.05, ZB), st.P(D1 + half * 0.14, DH + 0.05, ZB), st.P(D1 + half * 0.14, 0, ZB), st.P(D0 - half * 0.14, 0, ZB)];
      st.clear(frame);
      const TIP: [number, number] = [D0 + 0.58 * Math.cos(Math.PI / 3), ZB + 0.58 * Math.sin(Math.PI / 3)];
      const L = (u: number, Y: number): Pt => st.P(lerp(D0, TIP[0], u), Y, lerp(ZB, TIP[1], u));
      const leaf: Pt[] = [L(0, DH), L(1, DH), L(1, 0), L(0, 0)];
      // The hall: its floor running in, a far wall, a coat on a hook.
      const farZ = 6.4;
      const jamb = (opening[1] as Pt)[0];
      const tipX = (leaf[1] as Pt)[0];
      const farY = st.P(0, 0, farZ)[1];
      pen.line([tipX, farY], [jamb, farY], { passes: 2, w: WIDTH.fine, over: 0 });
      for (const X of [0.16, 0.28]) pen.line(st.P(X, 0, ZB), st.P(X, 0, farZ), { passes: 1, w: WIDTH.fine, over: 0, o: 0.7 });
      const hook = st.P(0.27, 1.02, farZ);
      const coat: Pt[] = [[hook[0] - 5, hook[1]], [hook[0] + 5, hook[1]], [hook[0] + 9, hook[1] + 62], [hook[0] - 9, hook[1] + 62]];
      pen.tone(coat, 0.6, { angle: -84 });
      pen.poly(coat, true, { passes: 1, w: WIDTH.fine });
      pen.hatch([[tipX, st.P(0, DH, ZB)[1]], [jamb, st.P(0, DH, ZB)[1]], [jamb, farY], [tipX, farY]], { gap: 13, angle: -84, w: WIDTH.hair, skip: 0.3 });
      // The leaf.
      st.face(leaf, 0.22, { angle: -82, passes: 0 });
      for (const [v0, v1] of [[0.52, 0.9], [0.08, 0.44]] as [number, number][]) pen.poly([L(0.16, DH * v1), L(0.84, DH * v1), L(0.84, DH * v0), L(0.16, DH * v0)], true, { passes: 1, w: WIDTH.fine });
      const knob = L(0.88, DH * 0.5);
      pen.specks(knob[0], knob[1], 1.2, 4, { w: WIDTH.heavy });
      const plate: Pt[] = [L(0.26, 1.085), L(0.76, 1.085), L(0.76, 0.985), L(0.26, 0.985)];
      st.clear(plate);
      pen.poly(plate, true, { passes: 3, w: WIDTH.line });
      pen.line(L(0.34, 1.035), L(0.68, 1.03), { passes: 1, w: WIDTH.fine, wob: 1.6, over: 0 });
      pen.poly(leaf, true, { passes: 3, w: WIDTH.line });
      pen.poly(opening, true, { passes: 3, w: WIDTH.line });
      pen.poly([frame[3] as Pt, frame[0] as Pt, frame[1] as Pt, frame[2] as Pt], false, { passes: 2, w: WIDTH.line });
      // Its bell.
      const bell = room.on('back', along(D1 + 0.14), 0.74);
      const bellPlate = oval(bell[0], bell[1], 6, 9, 8);
      st.clear(bellPlate);
      pen.curve(bellPlate, true, { passes: 2, w: WIDTH.fine });
      pen.specks(bell[0], bell[1], 1, 3, { w: WIDTH.heavy });

      // The gas: a pipe out of the wall, and its flat flame.
      const root: Pt = [flame[0] - 13, flame[1] + 38];
      pen.curve([root, [root[0] + 9, root[1] + 3], [flame[0] + 1, flame[1] + 26], [flame[0], flame[1] + 7]], false, { passes: 3, w: WIDTH.line, over: 0 });
      pen.curve(oval(root[0], root[1], 5.5, 6.5, 8), true, { passes: 3, w: WIDTH.line });
      pen.line([flame[0] - 4, flame[1] + 8], [flame[0] + 4, flame[1] + 8], { passes: 3, w: WIDTH.bold, over: 0 });
      pen.fill([[flame[0] - 2.5, flame[1] + 7], [flame[0] - 8, flame[1] - 3], [flame[0], flame[1] - 9], [flame[0] + 8, flame[1] - 3], [flame[0] + 2.5, flame[1] + 7]], 'gaslight');
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.08 + (i / 6) * 0.84);
        pen.line([flame[0] + Math.cos(a) * 17, flame[1] - 1 + Math.sin(a) * 15], [flame[0] + Math.cos(a) * 27, flame[1] - 1 + Math.sin(a) * 24], { passes: 1, w: WIDTH.fine, over: 0 });
      }

      // The key that stands in the lock on this side, and the empty dish set down before the door.
      const key = room.on('back', along(S0 + 0.58 * 0.86), DH * 0.42);
      pen.curve(oval(key[0] + 1, key[1] + 5, 3, 4, 7), true, { passes: 2, w: WIDTH.line });
      pen.line(key, [key[0] + 1, key[1] + 2], { passes: 2, w: WIDTH.line, over: 0 });
      const dish = st.P(S0 + 0.3, 0, ZB - 0.1);
      const rim = oval(dish[0], dish[1] - 4, 17, 5.5, 10);
      const bowl: Pt[] = [[dish[0] - 17, dish[1] - 4], [dish[0] - 10, dish[1] + 4], [dish[0] + 10, dish[1] + 4], [dish[0] + 17, dish[1] - 4]];
      st.clear(hull([...rim, ...bowl]));
      pen.poly(bowl, false, { passes: 2, w: WIDTH.line });
      pen.curve(rim, true, { passes: 2, w: WIDTH.line });

      // The charwoman's pail by the door, with her cloth over its edge.
      const pail: Pt = [st.P(0.56, 0, ZB - 0.12)[0], st.P(0.56, 0, ZB - 0.12)[1]];
      const body = can(pail, 12, 21, 1.3);
      st.clear(body);
      drawCan(st, pail, 12, 21, 0.3, 1.3);
      pen.curve([[pail[0] - 15, pail[1] - 21], [pail[0] - 2, pail[1] - 40], [pail[0] + 15, pail[1] - 21]], false, { passes: 2, w: WIDTH.fine, over: 0 });
      const rag: Pt[] = [[pail[0] + 5, pail[1] - 24], [pail[0] + 17, pail[1] - 22], [pail[0] + 19, pail[1] - 7], [pail[0] + 10, pail[1] - 10]];
      st.clear(rag);
      st.face(rag, 0.12, { angle: -70, passes: 2, lw: WIDTH.fine });
    });

    // The stair going on up.
    st.item(470, () => {
      // Its banister on the side of the well stands behind the steps.
      const farRail = strip(up(XM, Z0, RAIL), up(XM, ZT, RAIL), wide(Z0, 0.034), wide(ZT, 0.034));
      const farPosts: Pt[][] = [];
      for (let k = 0; k < N; k++) {
        const Z = stepZ(k) + GO * 0.5;
        farPosts.push(strip(up(XM, Z, 0.02), up(XM, Z, RAIL - 0.01), wide(Z, 0.02)));
      }
      pen.eraseAll([farRail, ...farPosts], band(st));
      for (const b of farPosts) pen.poly(b, true, { passes: 1, w: WIDTH.fine });
      st.face(farRail, 0.26, { angle: -70, passes: 2 });

      // The steps. Those past the corner of the wall are seen only as far as the corner lets them be.
      const cut = (poly: Pt[], Z: number): Pt[] => (Z > ZB - 0.01 ? clipToRect(poly, edgeX, 0, 1000, 600) : poly);
      const left = (p: Pt, Z: number): Pt => (Z > ZB - 0.01 && p[0] < edgeX ? [edgeX, p[1]] : p);
      const risers: Pt[][] = [];
      const treads: Pt[][] = [];
      for (let i = 0; i < N; i++) {
        const Z = stepZ(i);
        const Y = stepY(i);
        risers.push(cut([st.P(XA, Y - RISE, Z), st.P(XM, Y - RISE, Z), st.P(XM, Y, Z), st.P(XA, Y, Z)], Z));
        treads.push(Y < 0.97 ? cut([st.P(XA, Y, Z), st.P(XM, Y, Z), st.P(XM, Y, Z + GO), st.P(XA, Y, Z + GO)], Z + GO) : []);
      }
      pen.eraseAll([...risers, ...treads].filter((q) => q.length > 2), 0.5);
      for (let i = 0; i < N; i++) {
        const Z = stepZ(i);
        const Y = stepY(i);
        const riser = risers[i] as Pt[];
        const tread = treads[i] as Pt[];
        if (riser.length > 2) {
          st.shade(riser, Math.min(0.9, 0.5 + 0.035 * i), { angle: -84 + (i % 2) * 6 });
          pen.line(left(st.P(XA, Y, Z), Z), st.P(XM, Y, Z), { passes: 2, w: WIDTH.line, over: 0 });
        }
        if (tread.length > 2) {
          if (i > 3) st.shade(tread, 0.08 + 0.02 * i, { angle: 3 });
          pen.line(left(st.P(XA, Y, Z + GO), Z + GO), st.P(XM, Y, Z + GO), { passes: 1, w: WIDTH.fine, over: 0 });
        }
      }

      // The side we see: the string under the steps, the boarded-in space below it, the banister above.
      const zFloor = Z0 + (0.2 - RISE) / slope;
      const string: Pt[] = [up(XA, Z0, 0.035), up(XA, ZB, 0.035), up(XA, ZB, -0.2), up(XA, zFloor, -0.2), st.P(XA, 0, Z0)];
      const flank: Pt[] = [up(XA, zFloor, -0.2), up(XA, ZB, -0.2), st.P(XA, 0, ZB)];
      const rail = strip(up(XA, Z0, RAIL), up(XA, ZB, RAIL), wide(Z0, 0.04), wide(ZB, 0.04));
      const newels = [XA, XM].map((X) => strip(st.P(X, 0, Z0), st.P(X, RISE + RAIL + 0.07, Z0), wide(Z0, X === XA ? 0.075 : 0.066)));
      const caps = [XA, XM].map((X) => {
        const at = st.P(X, RISE + RAIL + 0.07, Z0);
        return oval(at[0], at[1] - 4, wide(Z0, 0.055), wide(Z0, 0.034), 10);
      });
      const balusters: Pt[][] = [];
      for (let k = 0; stepZ(k) + GO * 0.5 < ZB - 0.02; k++) {
        const Z = stepZ(k) + GO * 0.5;
        balusters.push(strip(up(XA, Z, 0.035), up(XA, Z, RAIL - 0.01), wide(Z, 0.024)));
      }
      pen.eraseAll([string, flank, rail, ...newels, ...caps, ...balusters], band(st));
      st.shade(flank, 0.46, { angle: -84 });
      for (const t of [0.3, 0.55, 0.78]) {
        const Z = lerp(zFloor, ZB, t);
        pen.line(st.P(XA, 0, Z), up(XA, Z, -0.2), { passes: 1, w: WIDTH.fine, over: 0 });
      }
      pen.poly(flank, true, { passes: 2, w: WIDTH.line });
      st.shade(string, 0.3, { angle: -70 });
      pen.poly(string, true, { passes: 2, w: WIDTH.line });
      for (const b of balusters) pen.poly(b, true, { passes: 1, w: WIDTH.fine });
      st.face(rail, 0.3, { angle: -70, passes: 3 });
      newels.forEach((newel, i) => st.face(newel, 0.36, { angle: -82, passes: 3, lw: i === 0 ? WIDTH.bold : WIDTH.line }));
      for (const cap of caps) st.face(cap, 0.3, { angle: -30, passes: 3 });

      // And on the fourth step, the thing.
      const Zt = stepZ(3) + 0.08;
      const foot = st.P(1.17, stepY(3), Zt);
      const thread: Pt[] = [[foot[0] + 4, foot[1] + 1], st.P(1.24, stepY(3), Zt + 0.03), st.P(1.262, stepY(3), stepZ(4)), st.P(1.266, stepY(4), stepZ(4)), st.P(1.286, stepY(4), stepZ(5)), st.P(1.29, stepY(5), stepZ(5))];
      pen.poly(thread, false, { ink: 'graphite', passes: 2, w: WIDTH.fine, wob: 1, over: 0 });
      spoolThing(st, foot, wide(Zt, 0.17));
    });
  },
};

// ---------------------------------------------------------------- the taproom of the Bridge Inn

const INN_HY = 255;

/**
 * A stove of green tiles built into a corner: a firebox with its iron door
 * and ash door, a ledge, and a narrower upper stage under a cornice. X0 is
 * its left side, Z0 its front; it is w wide, d deep and h high.
 */
function tiledStove(st: Stage, X0: number, Z0: number, w: number, d: number, h: number): void {
  const mid = h * 0.69;
  const back = 0.1;
  const foot = st.boxAt(X0, 0, Z0 - 0.03, w + 0.03, 0.08, d + 0.03);
  const lower = st.boxAt(X0, 0.08, Z0, w, mid - 0.08, d);
  const ledge = st.boxAt(X0, mid, Z0 - 0.045, w + 0.045, 0.05, d + 0.045);
  const upper = st.boxAt(X0, mid + 0.05, Z0 + back, w - back, h - mid - 0.05, d - back);
  const crown = st.boxAt(X0, h, Z0 + back - 0.04, w - back + 0.04, 0.06, d - back + 0.04);
  st.item(st.P(X0, 0, Z0)[1], () => {
    const pen = st.pen;
    st.shadow(st.boxAt(X0, 0, Z0, w, h, d), 0.5, 0.5);
    st.solid(foot, 0.5, { passes: 2 });
    st.solid(upper, 0.4, { passes: 3 });
    st.solid(lower, 0.4, { passes: 3 });
    // Its tiles, square, course over course.
    const tile = { passes: 1, w: WIDTH.fine, over: 0 } as const;
    for (const [b, across, upward] of [[lower, 4, 6], [upper, 3, 2]] as const) {
      for (let j = 1; j < upward; j++) {
        pen.line(b.c(0, j / upward, 0), b.c(1, j / upward, 0), tile);
        if (b.faces.right) pen.line(b.c(1, j / upward, 0), b.c(1, j / upward, 1), tile);
      }
      for (let i = 1; i < across; i++) pen.line(b.c(i / across, 0, 0), b.c(i / across, 1, 0), tile);
      if (b.faces.right) pen.line(b.c(1, 0, 0.5), b.c(1, 1, 0.5), tile);
    }
    st.solid(ledge, 0.2, { passes: 3 });
    st.solid(crown, 0.2, { passes: 3 });
    // The iron door of the fire, with the fire showing at its slots, and the ash door under it.
    const fire: Pt[] = [lower.c(0.3, 0.88, 0), lower.c(0.76, 0.88, 0), lower.c(0.76, 0.52, 0), lower.c(0.3, 0.52, 0)];
    const ash: Pt[] = [lower.c(0.36, 0.4, 0), lower.c(0.7, 0.4, 0), lower.c(0.7, 0.27, 0), lower.c(0.36, 0.27, 0)];
    pen.eraseAll([fire, ash], 2);
    pen.tone(fire, 0.9, { angle: -62 });
    pen.tone(ash, 0.82, { angle: -62 });
    pen.poly(fire, true, { passes: 3, w: WIDTH.line });
    pen.poly(ash, true, { passes: 2, w: WIDTH.line });
    const slots = [0.3, 0.5, 0.7].map((u) => strip(inQuad(fire, u, 0.6), inQuad(fire, u, 0.84), 4.5));
    pen.eraseAll(slots);
    for (const slot of slots) pen.fill(slot, 'gaslight');
    const latch = inQuad(fire, 0.9, 0.3);
    pen.specks(latch[0], latch[1], 0.8, 3, { ink: 'paper', w: WIDTH.bold });
  });
}

/**
 * The long table: a thick top on four square legs, with its shadow lying
 * under it, where the lamp overhead throws it. X0 is its left end, Z0 its
 * near edge; it is w long, d deep and h high. `on` puts things on its top.
 */
function longTable(st: Stage, X0: number, Z0: number, w: number, d: number, h: number, on: (top: Box) => void): void {
  const top = st.boxAt(X0, h - 0.04, Z0, w, 0.04, d);
  st.item(st.P(X0, 0, Z0)[1], () => {
    const pen = st.pen;
    if (!st.court) pen.hatch([st.P(X0 + 0.05, 0, Z0 + 0.08), st.P(X0 + w - 0.05, 0, Z0 + 0.08), st.P(X0 + w - 0.1, 0, Z0 + d), st.P(X0 + 0.1, 0, Z0 + d)], { angle: -3, gap: 4.5, w: WIDTH.fine, len: 70, skip: 0.06, over: 2 });
    const leg = 0.045;
    for (const [lx, lz] of [[X0 + leg, Z0 + d - leg], [X0 + w - leg, Z0 + d - leg], [X0 + leg, Z0 + leg], [X0 + w - leg, Z0 + leg]] as [number, number][]) {
      st.post([lx, 0, lz], [lx, h - 0.04, lz], leg, 0.4, { passes: 2 });
    }
    const apron = st.boxAt(X0 + 0.03, h - 0.115, Z0 + 0.03, w - 0.06, 0.075, d - 0.06);
    if (apron.faces.front) {
      st.clear(apron.faces.front);
      st.face(apron.faces.front, 0.32, { passes: 1 });
    }
    st.solid(top, 0.26, { lw: WIDTH.bold, passes: 2 });
    on(top);
  });
}

const inn: Plate = {
  id: 'inn',
  anchors: {
    table: spot(360, 394),
    telephone: spot(316, 254),
    stove: spot(176, 236),
    counter: spot(500, 278),
    door: spot(720, 300),
    at_table: stand(103, 508, INN_HY),
    on_bench: stand(888, 496, INN_HY),
    middle: stand(631, 508, INN_HY),
  },
  stand: {
    at_table: { pose: 'sitting', facing: 1, order: 514 },
    on_bench: { pose: 'sitting', facing: -1, order: 557 },
    middle: { order: 514 },
  },
  draw(st) {
    const pen = st.pen;
    st.view({ vp: [470, INN_HY], depth: 900 });
    st.lightSide = 1;
    const room = st.room({ back: [150, 800, 430], height: 1.7, low: 1.44, boards: 9, tones: { back: 0.5, left: 0.6, right: 0.57, floor: 0.56, ceiling: 0.68 } });
    const ZB = room.ZB;
    const along = (X: number): number => (X - room.XL) / (room.XR - room.XL);
    const W = (X: number, Y: number): Pt => st.P(X, Y, ZB);
    const ink = st.court ? 'paper' : 'ink';

    // The one lamp, over the long table: it hangs low enough to be turned down by hand, and lower as the ceiling comes down.
    // Its light lies on the wall behind it, on the table, and in a pool on the floor round the table.
    const LX = -0.35;
    const LZ = 3.5;
    lamp(st, st.P(LX, Math.min(1.22, room.H - 0.24), LZ), { kind: 'hanging', halo: 100, size: 52, from: st.P(LX, room.H, LZ)[1] });
    const under = st.P(LX, 0, LZ);
    st.light(glow(st.rnd.fork('pool'), [under[0], under[1] + 2], 272, 0.2, 18));

    // The door to the bridge: night in its glass, snow, and the lamp that burns over it outside.
    const DX = 1.13;
    const DW = 0.6;
    const DH = 1.3;
    door(st, room, { wall: 'back', at: along(DX + DW / 2), w: DW, h: DH, open: 0 });
    const pane: Pt[] = [W(DX + DW * 0.16, DH * 0.92), W(DX + DW * 0.84, DH * 0.92), W(DX + DW * 0.84, DH * 0.52), W(DX + DW * 0.16, DH * 0.52)];
    const outside = inQuad(pane, 0.27, 0.2);
    st.light(glow(st.rnd.fork('outside'), outside, 12));

    // The counter: a hatch in the wall with its board, and the taps on that.
    const CX0 = -0.3;
    const CX1 = 0.62;
    const CY0 = 0.62;
    const CY1 = Math.min(1.35, room.H - 0.06);
    // The telephone has the wall between the stove and the counter to itself.
    const TX = -0.88;

    // A window in the side wall, shut on the winter night.
    const side = windowOn(st, room, { wall: 'right', at: 0.5, span: 0.2, sill: 0.93, top: 1.4, panes: [2, 2], night: true });

    st.wall(() => {
      // The glass of the door.
      st.clear(pane);
      surface(st, pane, { day: 0.9, dark: 0.95, angle: -40 });
      const snow = st.rnd.fork('snow');
      for (let i = 0; i < 26; i++) {
        const p = inQuad(pane, snow.range(0.06, 0.94), snow.range(0.05, 0.95));
        pen.specks(p[0], p[1], 0.5, 1, { ink: 'paper', w: WIDTH.heavy });
      }
      const bars = [strip(inQuad(pane, 0.5, 0), inQuad(pane, 0.5, 1), 3), strip(inQuad(pane, 0, 0.5), inQuad(pane, 1, 0.5), 3)];
      pen.eraseAll(bars);
      // Snow lies on the bar of the glass and in its corners.
      for (const [u, v] of [[0.02, 0.5], [0.52, 0.5], [0.02, 1], [0.52, 1]] as [number, number][]) {
        const a = inQuad(pane, u, v);
        const b = inQuad(pane, u + 0.46, v);
        const drift: Pt[] = [[a[0], a[1]], [a[0] + 3, a[1] - 7], mix([a[0], a[1] - 3], [b[0], b[1] - 3], 0.5), [b[0], b[1]]];
        pen.erase(drift);
        pen.curve(drift.slice(1, 3), false, { passes: 1, w: WIDTH.fine, over: 0 });
      }
      pen.poly(pane, true, { passes: 2, w: WIDTH.line });

      // Snow against the side window.
      for (const [u, v] of [[0.03, 0.5], [0.53, 0.5], [0.03, 1], [0.53, 1]] as [number, number][]) {
        const a = inQuad(side, u, v);
        const b = inQuad(side, u + 0.44, v);
        const drift: Pt[] = [a, [a[0] + 2, a[1] - 8], [mix(a, b, 0.6)[0], mix(a, b, 0.6)[1] - 4], b];
        pen.erase(drift);
        pen.curve(drift.slice(1), false, { passes: 1, w: WIDTH.fine, over: 0 });
      }

      // The boards behind the bench, rubbed pale by a great many backs.
      const WH = 0.8;
      // (The wall's own hatching runs a little past the edge of the page, and goes with it.)
      st.clear(clipToRect([st.P(room.XR, WH, ZB), st.P(room.XR, WH, 2.4), st.P(room.XR, 0, 2.4), st.P(room.XR, 0, ZB)], 0, 0, 996, 600));
      for (let k = 0; k < 9; k++) {
        const Z = ZB - 0.22 - k * 0.21;
        const a = st.P(room.XR, 0, Z);
        if (a[0] < 970) pen.line(a, st.P(room.XR, WH, Z), { passes: 1, w: WIDTH.fine, over: 0 });
      }
      const edge = st.court ? 988 : 976;
      for (const drop of [0, 0.05]) {
        const a = st.P(room.XR, WH - drop, ZB);
        const b = st.P(room.XR, WH - drop, 2.4);
        pen.line(a, mix(a, b, (edge - a[0]) / (b[0] - a[0])), { passes: 2, w: WIDTH.line, over: 0 });
      }

      // A pair of antlers on the wall between the counter and the door. Not in the dark manner: its ceiling comes down over their place.
      const skull = W(0.89, 1.36);
      const shield: Pt[] = [[skull[0] - 9, skull[1] - 8], [skull[0] + 9, skull[1] - 8], [skull[0] + 7, skull[1] + 9], [skull[0], skull[1] + 17], [skull[0] - 7, skull[1] + 9]];
      const horns: Pt[][] = [];
      for (const side2 of [-1, 1]) {
        const beam: Pt[] = [[skull[0] + side2 * 3, skull[1] - 6], [skull[0] + side2 * 15, skull[1] - 16], [skull[0] + side2 * 22, skull[1] - 34], [skull[0] + side2 * 17, skull[1] - 52]];
        horns.push(beam, [beam[1] as Pt, [skull[0] + side2 * 27, skull[1] - 22]], [beam[2] as Pt, [skull[0] + side2 * 33, skull[1] - 42]], [mix(beam[2] as Pt, beam[3] as Pt, 0.5), [skull[0] + side2 * 9, skull[1] - 48]]);
      }
      if (!st.court) {
        pen.eraseAll([shield, ...horns.map((h) => strip(h[0] as Pt, h[h.length - 1] as Pt, 7))]);
        st.face(shield, 0.5, { angle: -70, passes: 2 });
        for (const h of horns) pen.curve(h, false, { passes: 3, w: WIDTH.line, over: 0 });
      }

      // The hatch, dark inside; shelves with bottles and glasses; the shutter that comes down at night.
      const hatch: Pt[] = [W(CX0, CY1), W(CX1, CY1), W(CX1, CY0), W(CX0, CY0)];
      const front: Pt[] = [W(CX0 - 0.04, CY0), W(CX1 + 0.04, CY0), W(CX1 + 0.04, 0), W(CX0 - 0.04, 0)];
      st.clear(grow(hatch, 6));
      st.clear(front);
      surface(st, hatch, { day: 0.88, dark: 0.95, angle: -50, ignoreLights: true });
      const things: Pt[][] = [];
      const shelves = [0.86, 1.05];
      for (const y of shelves) things.push([W(CX0 + 0.03, y + 0.012), W(CX1 - 0.03, y + 0.012), W(CX1 - 0.03, y - 0.012), W(CX0 + 0.03, y - 0.012)]);
      const bottle = (X: number, Y: number, h: number, w: number): Pt[] => [W(X - w, Y), W(X - w, Y + h * 0.6), W(X - w * 0.35, Y + h * 0.74), W(X - w * 0.35, Y + h), W(X + w * 0.35, Y + h), W(X + w * 0.35, Y + h * 0.74), W(X + w, Y + h * 0.6), W(X + w, Y)];
      const glass = (X: number, Y: number): Pt[] => [W(X - 0.022, Y), W(X - 0.028, Y + 0.075), W(X + 0.028, Y + 0.075), W(X + 0.022, Y)];
      const sh = st.rnd.fork('shelf');
      for (let i = 0; i < 7; i++) things.push(bottle(CX0 + 0.5 + i * 0.062 + sh.range(-0.008, 0.008), 1.062, sh.range(0.13, 0.17), 0.019));
      for (let i = 0; i < 4; i++) things.push(bottle(CX0 + 0.1 + i * 0.07, 1.062, 0.15, 0.022));
      for (let i = 0; i < 6; i++) things.push(glass(CX0 + 0.5 + i * 0.072, 0.872));
      const shutter: Pt[] = [W(CX0, CY1), W(CX1, CY1), W(CX1, 1.255), W(CX0, 1.255)];
      pen.eraseAll([...things, shutter]);
      for (const t of things) pen.poly(t, true, { passes: 1, w: WIDTH.fine });
      st.shade(shutter, 0.3, { angle: 2, gap: 4 });
      for (const y of [1.255, 1.29, 1.32]) pen.line(W(CX0, y), W(CX1, y), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.poly(hatch, true, { passes: 3, w: WIDTH.line });
      // The front under the board: three panels of brown wood.
      st.face(front, 0.34, { angle: -82, passes: 2 });
      for (let i = 0; i < 3; i++) {
        const u0 = 0.05 + i * 0.32;
        pen.poly([inQuad(front, u0, 0.14), inQuad(front, u0 + 0.26, 0.14), inQuad(front, u0 + 0.26, 0.88), inQuad(front, u0, 0.88)], true, { passes: 1, w: WIDTH.fine });
      }

      // The telephone: a tall board that stands on its desk, and on that the box with the crank, two bells, the mouthpiece, the receiver on its hook.
      const board: Pt[] = [W(TX - 0.14, 1.31), W(TX + 0.14, 1.31), W(TX + 0.14, 0.5), W(TX - 0.14, 0.5)];
      const box: Pt[] = [W(TX - 0.105, 1.17), W(TX + 0.105, 1.17), W(TX + 0.105, 0.84), W(TX - 0.105, 0.84)];
      const ledge: Pt[] = [W(TX - 0.15, 0.8), W(TX + 0.15, 0.8), W(TX + 0.17, 0.745), W(TX - 0.17, 0.745)];
      const bells = [-0.055, 0.055].map((dx) => oval(W(TX + dx, 1.245)[0], W(TX + dx, 1.245)[1], 6.5, 6.5, 9));
      const hookEnd = W(TX - 0.2, 1.09);
      const ear: Pt[] = [[hookEnd[0] - 4, hookEnd[1] - 2], [hookEnd[0] + 4, hookEnd[1] - 2], [hookEnd[0] + 4, hookEnd[1] + 24], [hookEnd[0] + 7, hookEnd[1] + 34], [hookEnd[0] - 7, hookEnd[1] + 34], [hookEnd[0] - 4, hookEnd[1] + 24]];
      const mouthAt = W(TX, 1.02);
      const mouth = oval(mouthAt[0], mouthAt[1], 9, 9, 10);
      pen.eraseAll([board, ledge, ...bells, ear], band(st));
      st.face(board, 0.26, { angle: -84, passes: 2 });
      st.face(box, 0.55, { angle: -70, passes: 3, lw: WIDTH.line });
      st.face(ledge, 0.14, { angle: -20, passes: 2 });
      for (const bell of bells) pen.curve(bell, true, { passes: 3, w: WIDTH.line });
      const between = W(TX, 1.245);
      pen.specks(between[0], between[1] + 2, 0.6, 2, { w: WIDTH.heavy });
      pen.erase(mouth);
      pen.curve(mouth, true, { passes: 3, w: WIDTH.line });
      pen.scribble(oval(mouthAt[0], mouthAt[1], 4.5, 4.5, 8), { gap: 1.2, w: WIDTH.line });
      pen.line(W(TX - 0.105, 1.09), hookEnd, { passes: 3, w: WIDTH.line, over: 0 });
      st.face(ear, 0.7, { angle: -80, passes: 2 });
      // Its cord, and the crank.
      pen.curve([[hookEnd[0], hookEnd[1] + 34], [hookEnd[0] - 3, hookEnd[1] + 58], [hookEnd[0] + 12, hookEnd[1] + 66], W(TX - 0.08, 0.84)], false, { passes: 2, w: WIDTH.fine, over: 0, ink });
      const crank = W(TX + 0.105, 0.98);
      pen.poly([crank, [crank[0] + 9, crank[1]], [crank[0] + 9, crank[1] + 12]], false, { passes: 3, w: WIDTH.line, over: 0, ink });
      pen.specks(crank[0] + 9, crank[1] + 14, 0.6, 3, { w: WIDTH.heavy, ink });
      // It hums.
      for (const side of [-1, 1]) {
        for (const d of [13, 19]) {
          const c = W(TX + side * 0.055, 1.245);
          pen.curve([[c[0] + side * d * 0.8, c[1] - d * 0.6], [c[0] + side * d, c[1]], [c[0] + side * d * 0.8, c[1] + d * 0.6]], false, { passes: 1, w: WIDTH.fine, over: 0, ink });
        }
      }
    });
    // The stove of tiles in the corner, still warm.
    tiledStove(st, room.XL, 4.62, 0.62, room.ZB - 4.62, 1.3);

    // The little desk the telephone has to itself.
    table(st, st.P(TX, 0, ZB - 0.32), {
      w: 0.46,
      d: 0.3,
      h: 0.5,
      tone: 0.32,
      on: (top) => {
        const sheet: Pt[] = [top.c(0.3, 1, 0.75), top.c(0.7, 1, 0.75), top.c(0.72, 1, 0.2), top.c(0.28, 1, 0.2)];
        st.clear(sheet);
        pen.poly(sheet, true, { passes: 2, w: WIDTH.fine });
      },
    });

    // The board of the counter, the taps, and a few glasses stood to dry.
    const slab = st.boxAt(CX0 - 0.07, CY0 - 0.045, ZB - 0.22, CX1 - CX0 + 0.14, 0.045, 0.22);
    st.item(st.P(0, 0, ZB - 0.22)[1], () => {
      st.solid(slab, 0.16, { lw: WIDTH.bold });
      const e = st.depth_ / (ZB - 0.11);
      const tapAt = slab.c(0.26, 1, 0.5);
      const post: Pt[] = [[tapAt[0] - e * 0.03, tapAt[1]], [tapAt[0] - e * 0.022, tapAt[1] - e * 0.2], [tapAt[0] + e * 0.022, tapAt[1] - e * 0.2], [tapAt[0] + e * 0.03, tapAt[1]]];
      const head: Pt[] = [[tapAt[0] - e * 0.1, tapAt[1] - e * 0.2], [tapAt[0] - e * 0.1, tapAt[1] - e * 0.24], [tapAt[0] + e * 0.1, tapAt[1] - e * 0.24], [tapAt[0] + e * 0.1, tapAt[1] - e * 0.2]];
      const glasses = [0.62, 0.7, 0.78, 0.86].map((u) => can(slab.c(u, 1, 0.5), e * 0.022, e * 0.07, 1.25));
      pen.eraseAll([post, head, ...glasses], band(st));
      st.face(post, 0.3, { angle: -80, passes: 3 });
      st.face(head, 0.4, { angle: -10, passes: 3 });
      for (const side of [-1, 1]) {
        const a: Pt = [tapAt[0] + side * e * 0.085, tapAt[1] - e * 0.24];
        pen.line(a, [a[0] + side * e * 0.02, a[1] - e * 0.075], { passes: 3, w: WIDTH.bold, over: 0, ink });
        pen.line([a[0], a[1] + e * 0.04], [a[0], a[1] + e * 0.1], { passes: 3, w: WIDTH.line, over: 0, ink });
      }
      for (const u of [0.62, 0.7, 0.78, 0.86]) drawCan(st, slab.c(u, 1, 0.5), e * 0.022, e * 0.07, 0.1, 1.25);
    });

    // The bench along the wall, where the peasants sit.
    bench(st, st.P(1.76, 0, 3.0), { len: 1.95, along: 'z', tone: 0.36 });

    // The long table, a chair at each end of it, and the Surveyor's glass.
    chair(st, [103, 512], { facing: 'right', tone: 0.42 });
    chair(st, [631, 512], { facing: 'left', tone: 0.42 });
    longTable(st, -1.2, 3.1, 1.62, 0.8, 0.47, (top) => {
        const e = st.eh(st.P(0, 0, 3.5)[1]);
        const full = top.c(0.13, 1, 0.5);
        const mugs = [top.c(0.52, 1, 0.62), top.c(0.63, 1, 0.3)];
        pen.eraseAll([can(full, e * 0.03, e * 0.1, 1.2), ...mugs.map((m) => can(m, e * 0.034, e * 0.085, 1))], band(st));
        drawCan(st, full, e * 0.03, e * 0.1, 0.5, 1.2);
        for (const m of mugs) {
          drawCan(st, m, e * 0.034, e * 0.085, 0.2, 1);
          pen.curve([[m[0] + e * 0.034, m[1] - e * 0.07], [m[0] + e * 0.07, m[1] - e * 0.045], [m[0] + e * 0.034, m[1] - e * 0.015]], false, { passes: 2, w: WIDTH.line, over: 0 });
        }
    });
  },
};

export const roomPlates: readonly Plate[] = [mother, dream, landing, inn];
