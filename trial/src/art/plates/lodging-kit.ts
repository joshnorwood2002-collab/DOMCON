// Odds and ends for the plates of the lodging house and the bank that the
// common furniture (../plate.ts) does not have: a sofa, a china cabinet, a rug,
// an open window, a coat stand, a telephone, a copying press, ink bottles,
// bundles of old forms and sheets of handwriting. All of it is made of the
// pen's ordinary strokes, and any of it may be moved into the kit.

import type { Pt } from '../pen.ts';
import { WIDTH, dist, hull, mix, oval, strip } from '../pen.ts';
import type { Box, Room, Stage } from '../plate.ts';

/** A place inside a four-cornered shape (top left, top right, bottom right, bottom left): u across, v down. */
export function within(q: readonly Pt[], u: number, v: number): Pt {
  return mix(mix(q[0] as Pt, q[1] as Pt, u), mix(q[3] as Pt, q[2] as Pt, u), v);
}

/** A smaller four-cornered shape inside another. */
export function part(q: readonly Pt[], u0: number, u1: number, v0: number, v1: number): Pt[] {
  return [within(q, u0, v0), within(q, u1, v0), within(q, u1, v1), within(q, u0, v1)];
}

/** A circle lying flat in the room (a plate on a table, the foot of a lamp), as it looks from where we stand. */
export function disc(st: Stage, X: number, Y: number, Z: number, r: number, n = 9): Pt[] {
  const c = st.P(X, Y, Z);
  return oval(c[0], c[1], (r * st.depth_) / Z, Math.max(1.2, (r * st.depth_ * Math.abs(1 - Y)) / (Z * Z)), n);
}

/** A photograph: a card left bare with somebody's head and shoulders scribbled on it. */
export function photograph(st: Stage, q: readonly Pt[], framed = true): void {
  const pen = st.pen;
  st.clear(q);
  const w = dist(q[0] as Pt, q[1] as Pt);
  const h = dist(q[0] as Pt, q[3] as Pt);
  const c = within(q, 0.5, 0.4);
  pen.scribble(oval(c[0], c[1], w * 0.17, h * 0.16, 7), { gap: 1.3, w: WIDTH.line });
  pen.scribble([within(q, 0.18, 0.94), within(q, 0.32, 0.64), within(q, 0.68, 0.64), within(q, 0.82, 0.94)], { gap: 1.7, angle: -72, w: WIDTH.line });
  pen.poly(q, true, { passes: framed ? 3 : 1, w: framed ? WIDTH.line : WIDTH.fine });
}

/** A rug on the floor: give its four corners on the page, far left first, clockwise. Drawn with the room, under the furniture. */
export function rug(st: Stage, q: readonly Pt[], tone = 0.3, runner = false): void {
  st.wall(() => {
    const pen = st.pen;
    st.clear(q);
    const inner = runner ? part(q, 0.07, 0.93, 0.02, 0.98) : part(q, 0.08, 0.92, 0.14, 0.86);
    // A rug has a lozenge in the middle of it; a runner has a stripe down each side and nothing else.
    const lozenge: Pt[] = runner ? part(q, 0.2, 0.8, 0.02, 0.98) : [within(q, 0.5, 0.26), within(q, 0.7, 0.5), within(q, 0.5, 0.74), within(q, 0.3, 0.5)];
    st.shade(q, tone, { angle: 24, holes: [lozenge, inner] });
    pen.hatch(inner, { gap: 11, angle: -62, holes: [lozenge], w: WIDTH.fine, skip: 0.25 });
    pen.poly(q, true, { passes: 3 });
    pen.poly(inner, true, { passes: 1, w: WIDTH.fine });
    if (runner) {
      for (const u of [0.2, 0.8]) pen.line(within(q, u, 0.02), within(q, u, 0.98), { passes: 2, w: WIDTH.fine, over: 0 });
    } else pen.poly(lozenge, true, { passes: 2, w: WIDTH.fine });
    // The fringe at its two ends.
    for (const [a, b, out] of [[q[0] as Pt, q[1] as Pt, -1], [q[3] as Pt, q[2] as Pt, 1]] as [Pt, Pt, number][]) {
      const n = Math.max(6, Math.round(dist(a, b) / 9));
      for (let i = 0; i <= n; i++) {
        const p = mix(a, b, i / n);
        pen.line(p, [p[0] + st.rnd.range(-1.5, 1.5), p[1] + out * st.rnd.range(3, 7)], { passes: 1, w: WIDTH.fine, over: 0 });
      }
    }
  });
}

/** A sofa against a wall, facing us: `at` is the middle of its front edge on the floor. */
export function sofa(st: Stage, at: Pt, spec: { w?: number; tone?: number; lace?: boolean } = {}): Box {
  const w = spec.w ?? 1.15;
  const tone = spec.tone ?? 0.5;
  const d = 0.36;
  const [X, Z] = st.ground(at);
  const x0 = X - w / 2;
  const seat = st.boxAt(x0 + 0.1, 0.1, Z, w - 0.2, 0.2, d);
  st.item(at[1], () => {
    const pen = st.pen;
    const e = st.eh(at[1]);
    st.shadow(st.boxAt(x0, 0, Z, w, 0.3, d), 0.4, 0.45);
    // The back, with a hump to it.
    const back = st.boxAt(x0 + 0.06, 0.1, Z + d - 0.07, w - 0.12, 0.5, 0.07);
    const a = back.c(0, 1, 0);
    const b = back.c(1, 1, 0);
    const hump: Pt[] = [back.c(0, 0, 0), a, [mix(a, b, 0.2)[0], a[1] - e * 0.07], [mix(a, b, 0.5)[0], mix(a, b, 0.5)[1] - e * 0.12], [mix(a, b, 0.8)[0], b[1] - e * 0.07], b, back.c(1, 0, 0)];
    st.clear(hump);
    st.shade(hump, tone, { angle: -64 });
    pen.curve(hump.slice(1, 6), false, { passes: 3, w: WIDTH.bold });
    pen.poly([hump[1] as Pt, hump[0] as Pt, hump[6] as Pt, hump[5] as Pt], false, { passes: 2 });
    // Buttons in the back, and the cloth laid over the top of it to save the plush.
    for (const u of [0.2, 0.4, 0.6, 0.8]) {
      const p = mix(back.c(u, 0.62, 0), back.c(u, 0.62, 0), 0);
      pen.specks(p[0], p[1], 0.8, 3, { w: WIDTH.bold });
    }
    if (spec.lace) {
      const m = mix(a, b, 0.5);
      const cloth: Pt[] = [[m[0] - e * 0.16, m[1] - e * 0.12], [m[0] + e * 0.16, m[1] - e * 0.12], [m[0] + e * 0.15, m[1] + e * 0.1], [m[0], m[1] + e * 0.17], [m[0] - e * 0.15, m[1] + e * 0.1]];
      st.clear(cloth);
      pen.poly(cloth, true, { passes: 2, w: WIDTH.fine });
      pen.hatch(cloth, { gap: 4, angle: 40, w: WIDTH.hair });
    }
    // The seat and its skirt, the feet, then the arms rolled over at the top.
    for (const fx of [x0 + 0.05, x0 + w - 0.09]) st.post([fx + 0.02, 0, Z + 0.03], [fx + 0.02, 0.1, Z + 0.03], 0.05, 0.8, { passes: 2 });
    st.solid(seat, tone * 0.75, { passes: 3 });
    if (seat.faces.front) {
      const f = seat.faces.front;
      pen.line(within(f, 0.5, 0.05), within(f, 0.5, 0.95), { passes: 1, w: WIDTH.fine });
      pen.line(within(f, 0, 0.55), within(f, 1, 0.55), { passes: 2, w: WIDTH.fine });
    }
    for (const ax of [x0, x0 + w - 0.13]) {
      const arm = st.boxAt(ax, 0.1, Z - 0.01, 0.13, 0.34, d);
      st.solid(arm, tone, { passes: 3 });
      const top = arm.c(0.5, 1, 0);
      pen.curve(oval(top[0], top[1], e * 0.075, e * 0.05, 8), true, { passes: 3 });
    }
  });
  return seat;
}

/** A glazed cabinet full of china: cupboard doors below, glass above with cups and plates on its shelves. */
export function chinaCabinet(st: Stage, at: Pt, spec: { w?: number; d?: number; h?: number; tone?: number } = {}): Box {
  const w = spec.w ?? 0.75;
  const d = spec.d ?? 0.3;
  const h = spec.h ?? 1.32;
  const tone = spec.tone ?? 0.55;
  const b = st.box(at, w, d, h);
  st.item(at[1], () => {
    const pen = st.pen;
    const r = st.rnd.fork('china' + at[0]);
    st.shadow(b, 0.5, 0.5);
    st.solid(b, tone, { passes: 3 });
    const f = (u: number, v: number): Pt => b.c(u, v, 0);
    // The glass: left bare, with the shelves showing through and what stands on them.
    const glass: Pt[] = [f(0.1, 0.93), f(0.9, 0.93), f(0.9, 0.42), f(0.1, 0.42)];
    st.clear(glass);
    const shelves = [0.42, 0.59, 0.76];
    shelves.forEach((v, row) => {
      pen.line(f(0.1, v), f(0.9, v), { passes: 2, w: WIDTH.line, over: 0 });
      const unit = dist(f(0.1, v), f(0.9, v));
      const rise = dist(f(0.5, v), f(0.5, v + 0.17));
      for (let i = 0; i < 4; i++) {
        const p = mix(f(0.16, v), f(0.84, v), (i + 0.5 + r.range(-0.15, 0.15)) / 4);
        if ((i + row) % 2 === 0) {
          // A plate stood on its edge.
          pen.curve(oval(p[0], p[1] - rise * 0.42, unit * 0.085, rise * 0.4, 8), true, { passes: 2, w: WIDTH.fine });
          pen.curve(oval(p[0], p[1] - rise * 0.42, unit * 0.04, rise * 0.2, 6), true, { passes: 1, w: WIDTH.hair });
        } else {
          // A cup, or a little jug.
          const cup: Pt[] = [[p[0] - unit * 0.06, p[1] - rise * 0.5], [p[0] - unit * 0.045, p[1]], [p[0] + unit * 0.045, p[1]], [p[0] + unit * 0.06, p[1] - rise * 0.5]];
          pen.poly(cup, true, { passes: 2, w: WIDTH.fine });
          pen.curve([[p[0] + unit * 0.055, p[1] - rise * 0.42], [p[0] + unit * 0.11, p[1] - rise * 0.28], [p[0] + unit * 0.05, p[1] - rise * 0.12]], false, { passes: 1, w: WIDTH.fine });
        }
      }
    });
    pen.hatch(glass, { gap: 13, angle: -50, w: WIDTH.hair, skip: 0.3 });
    pen.poly(glass, true, { passes: 3 });
    pen.line(f(0.5, 0.93), f(0.5, 0.42), { passes: 2, over: 0 });
    // The doors below, the cornice and the feet.
    for (const i of [0, 1]) {
      pen.poly([f(0.1 + i * 0.42, 0.36), f(0.48 + i * 0.42, 0.36), f(0.48 + i * 0.42, 0.07), f(0.1 + i * 0.42, 0.07)], true, { passes: 2, w: WIDTH.fine });
      const k = f(i === 0 ? 0.44 : 0.56, 0.22);
      pen.specks(k[0], k[1], 1, 4, { w: WIDTH.heavy });
    }
    pen.line(mix(f(0, 1), f(1, 1), -0.05), mix(f(0, 1), f(1, 1), 1.05), { passes: 3, w: WIDTH.bold });
    pen.line(mix(f(0, 0.4), f(1, 0.4), -0.02), mix(f(0, 0.4), f(1, 0.4), 1.02), { passes: 2, w: WIDTH.bold });
    pen.line(f(0, 0.03), f(1, 0.03), { passes: 2, w: WIDTH.bold });
  });
  return b;
}

/**
 * The two leaves of a window in the back wall, standing open into the room.
 * Call it after windowOn() with the same place and size (panes [1, n] there
 * leave the opening clear).
 */
export function casements(st: Stage, room: Room, at: number, w: number, sill: number, top: number, swing = 0.72): void {
  const half = w / 2 / Math.max(room.XR - room.XL, 0.01);
  st.wall(() => {
    const pen = st.pen;
    for (const side of [-1, 1]) {
      const hinge = room.at('back', at + side * half, 0);
      const ang = (swing * Math.PI) / 2;
      const tipX = hinge[0] - side * Math.cos(ang) * (w / 2);
      const tipZ = hinge[2] - Math.sin(ang) * (w / 2);
      const q: Pt[] = [st.P(hinge[0], top, hinge[2]), st.P(tipX, top, tipZ), st.P(tipX, sill, tipZ), st.P(hinge[0], sill, hinge[2])];
      st.clear(q);
      pen.hatch(q, { gap: 7, angle: -38, w: WIDTH.hair, skip: 0.2 });
      for (const v of [0.34, 0.67]) pen.line(within(q, 0, v), within(q, 1, v), { passes: 1, w: WIDTH.fine, over: 0 });
      pen.poly(q, true, { passes: 3, w: WIDTH.line });
      pen.line(q[1] as Pt, q[2] as Pt, { passes: 2, w: WIDTH.bold, over: 1 });
    }
  });
}

/** A coat stand with what hangs on it: `at` is its foot on the floor. `things` is how much: 1 a hat, 2 a coat as well, 3 a second coat and an umbrella. */
export function coatStand(st: Stage, at: Pt, things = 3): void {
  st.item(at[1], () => {
    const pen = st.pen;
    const [x, y] = at;
    const e = st.eh(y);
    const top: Pt = [x + e * 0.01, y - e * 1.16];
    // The foot, the pole and its knob.
    for (const dx of [-0.16, 0.02, 0.17]) pen.line([x, y - e * 0.1], [x + e * dx, y + (dx === 0.02 ? e * 0.03 : 0)], { passes: 3, w: WIDTH.bold });
    const pole = strip([x, y - e * 0.05], top, e * 0.035, e * 0.028);
    st.clear(pole);
    st.face(pole, 0.7, { angle: -82, passes: 2 });
    pen.specks(top[0], top[1] - e * 0.02, 1.2, 4, { w: WIDTH.heavy });
    // The hooks.
    for (const s of [-1, 1]) {
      pen.curve([[x, y - e * 1.02], [x + s * e * 0.1, y - e * 1.04], [x + s * e * 0.15, y - e * 1.12]], false, { passes: 3, w: WIDTH.line });
      pen.curve([[x, y - e * 0.92], [x + s * e * 0.08, y - e * 0.93], [x + s * e * 0.12, y - e * 0.99]], false, { passes: 2, w: WIDTH.line });
    }
    if (things >= 2) {
      // An overcoat, hung by its collar: long, dark, the sleeve hanging beside it.
      const c: Pt[] = [[x + e * 0.03, y - e * 1.0], [x + e * 0.16, y - e * 1.04], [x + e * 0.26, y - e * 0.9], [x + e * 0.3, y - e * 0.3], [x + e * 0.2, y - e * 0.24], [x + e * 0.04, y - e * 0.27], [x + e * 0.01, y - e * 0.7]];
      st.clear(c);
      pen.tone(c, st.court ? 0.5 : 0.82, { angle: -76, wob: 1.4 });
      pen.poly(c, true, { passes: 3 });
      pen.line([x + e * 0.2, y - e * 0.86], [x + e * 0.23, y - e * 0.36], { passes: 2, w: WIDTH.fine });
    }
    if (things >= 3) {
      // A lighter coat on the other side, and an umbrella leaning in the foot.
      const c: Pt[] = [[x - e * 0.02, y - e * 0.94], [x - e * 0.13, y - e * 0.96], [x - e * 0.22, y - e * 0.82], [x - e * 0.24, y - e * 0.42], [x - e * 0.05, y - e * 0.4]];
      st.clear(c);
      st.shade(c, 0.3, { angle: -80 });
      pen.poly(c, true, { passes: 3 });
      pen.line([x - e * 0.12, y - e * 0.9], [x - e * 0.13, y - e * 0.44], { passes: 1, w: WIDTH.fine });
      const u0: Pt = [x - e * 0.2, y + e * 0.01];
      const u1: Pt = [x - e * 0.07, y - e * 0.62];
      const brolly = strip(u0, u1, e * 0.01, e * 0.06);
      st.clear(brolly);
      pen.tone(brolly, 0.85, { angle: -70 });
      pen.poly(brolly, true, { passes: 2 });
      pen.curve([u1, [u1[0] + e * 0.02, u1[1] - e * 0.06], [u1[0] + e * 0.06, u1[1] - e * 0.05]], false, { passes: 3, w: WIDTH.bold });
    }
    // A hard round hat on the top hook.
    const h: Pt = [x - e * 0.13, y - e * 1.12];
    const crown: Pt[] = [[h[0] - e * 0.07, h[1]], [h[0] - e * 0.06, h[1] - e * 0.07], [h[0], h[1] - e * 0.1], [h[0] + e * 0.06, h[1] - e * 0.07], [h[0] + e * 0.07, h[1]]];
    st.clear(crown);
    pen.tone(crown, 0.9, { angle: -60 });
    pen.curve(crown, false, { passes: 2 });
    pen.line([h[0] - e * 0.11, h[1] + e * 0.005], [h[0] + e * 0.11, h[1] - e * 0.005], { passes: 3, w: WIDTH.bold });
  });
}

/** A hard round hat lying on something: `at` is the middle of its brim, `s` its width on the page. */
export function hardHat(st: Stage, at: Pt, s: number): void {
  const pen = st.pen;
  const [x, y] = at;
  const crown: Pt[] = [[x - s * 0.3, y], [x - s * 0.27, y - s * 0.3], [x - s * 0.1, y - s * 0.43], [x + s * 0.1, y - s * 0.43], [x + s * 0.27, y - s * 0.3], [x + s * 0.3, y]];
  const brim = oval(x, y, s * 0.5, s * 0.11, 10);
  st.clear(hull([...crown, ...brim]), 1);
  pen.tone(crown, 0.92, { angle: -58 });
  pen.curve(crown, false, { passes: 3 });
  pen.curve(brim, true, { passes: 3, w: WIDTH.bold });
  pen.hatch(brim, { gap: 2.4, angle: 8, w: WIDTH.fine });
}

/** A telephone of the upright kind: a foot, a stem, the round mouthpiece on top and the earpiece hung on its fork. `at` is the foot, `s` the height; `turn` says which side the earpiece hangs. */
export function telephone(st: Stage, at: Pt, s: number, turn: -1 | 1 = 1): void {
  const pen = st.pen;
  const [x, y] = at;
  const foot = oval(x, y, s * 0.27, s * 0.085, 9);
  const stem = strip([x, y - s * 0.03], [x, y - s * 0.7], s * 0.11, s * 0.065);
  const m: Pt = [x + turn * s * 0.05, y - s * 0.84];
  const horn = oval(m[0], m[1], s * 0.16, s * 0.165, 9);
  const f: Pt = [x - turn * s * 0.27, y - s * 0.58];
  const ear: Pt[] = [
    [f[0] - s * 0.075, f[1] - s * 0.02],
    [f[0] + s * 0.075, f[1] - s * 0.02],
    [f[0] + s * 0.04, f[1] + s * 0.1],
    [f[0] + s * 0.045, f[1] + s * 0.36],
    [f[0] + s * 0.085, f[1] + s * 0.45],
    [f[0] - s * 0.085, f[1] + s * 0.45],
    [f[0] - s * 0.045, f[1] + s * 0.36],
    [f[0] - s * 0.04, f[1] + s * 0.1],
  ];
  st.clear(hull([...foot, ...horn, ...ear]), 1);
  pen.tone(foot, 0.85, { angle: 6 });
  pen.curve(foot, true, { passes: 3 });
  pen.tone(stem, 0.9, { angle: -84 });
  pen.poly(stem, true, { passes: 2 });
  // The mouthpiece: a ring, and the dark it is spoken into.
  pen.curve(horn, true, { passes: 3, w: WIDTH.bold });
  pen.scribble(oval(m[0], m[1], s * 0.085, s * 0.09, 8), { gap: 1.2, w: WIDTH.line });
  // The fork, and the earpiece hanging in it.
  pen.line([x, y - s * 0.56], [f[0] - turn * s * 0.06, f[1] + s * 0.02], { passes: 3, w: WIDTH.bold, over: 1 });
  pen.tone(ear, 0.92, { angle: -80 });
  pen.poly(ear, true, { passes: 3 });
  // The cord, which runs off across the desk.
  pen.curve([[f[0], f[1] + s * 0.45], [f[0] - turn * s * 0.12, f[1] + s * 0.6], [f[0], f[1] + s * 0.68], [x + turn * s * 0.16, y + s * 0.1]], false, { passes: 2, w: WIDTH.fine });
}

/** An earthenware ink bottle, empty: `at` is the middle of its foot, `s` its height. `lying` tips it on its side. */
export function inkBottle(st: Stage, at: Pt, s: number, lying = false): void {
  const pen = st.pen;
  const [x, y] = at;
  const up: Pt[] = [[-0.26, 0], [-0.28, -0.58], [-0.12, -0.76], [-0.1, -1], [0.1, -1], [0.12, -0.76], [0.28, -0.58], [0.26, 0]];
  const shape: Pt[] = up.map(([a, b]) => (lying ? [x - b * s, y + a * s - s * 0.27] : [x + a * s, y + b * s]) as Pt);
  st.clear(shape, 0.5);
  pen.poly(shape, true, { passes: 3 });
  // The dark side, and the dark of its mouth.
  const side = lying ? [shape[0] as Pt, shape[1] as Pt, mix(shape[1] as Pt, shape[6] as Pt, 0.4), mix(shape[0] as Pt, shape[7] as Pt, 0.4)] : [mix(shape[0] as Pt, shape[7] as Pt, 0.55), mix(shape[1] as Pt, shape[6] as Pt, 0.55), shape[6] as Pt, shape[7] as Pt];
  pen.hatch(side, { gap: 2.6, angle: lying ? 10 : -78, w: WIDTH.fine });
  const m = mix(shape[3] as Pt, shape[4] as Pt, 0.5);
  pen.specks(m[0], m[1], s * 0.03, 3, { w: WIDTH.bold });
}

/** A bundle of old forms tied with string: `at` is the middle of its foot on the page, w and h its size there. */
export function bundle(st: Stage, at: Pt, w: number, h: number, lean = 0): void {
  const pen = st.pen;
  const r = st.rnd.fork('bundle' + at[0] + at[1]);
  const [x, y] = at;
  // A pile that was never squared up: each wad of sheets sits a little off the one below.
  const n = Math.max(3, Math.round(h / 9));
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const shift = lean * h * t + (i === 0 ? 0 : r.range(-0.05, 0.05) * w);
    left.push([x - w / 2 + shift + r.range(-0.02, 0.02) * w, y - h * t + w * 0.015]);
    right.push([x + w / 2 + shift + r.range(-0.03, 0.03) * w, y - h * t - w * 0.02]);
  }
  const tl = left[n] as Pt;
  const tr = right[n] as Pt;
  const lid: Pt[] = [tl, [tl[0] + w * 0.12, tl[1] - w * 0.09], [tr[0] + w * 0.1, tr[1] - w * 0.09], tr];
  const outline: Pt[] = [...left, ...lid.slice(1, 3), ...[...right].reverse()];
  st.clear(outline, 0.5);
  // The edges of the sheets: level strokes, close, never the same length twice.
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const t = (k + r.range(0.1, 0.9)) / 3;
      const a = mix(left[i] as Pt, left[i + 1] as Pt, t);
      const b = mix(right[i] as Pt, right[i + 1] as Pt, t);
      pen.line(mix(a, b, r.range(0, 0.08)), mix(a, b, r.range(0.86, 1)), { passes: 1, w: WIDTH.hair, over: 0, wob: 0.7 });
    }
    if (i > 0) pen.line(left[i] as Pt, right[i] as Pt, { passes: 1, w: WIDTH.fine, over: 3, wob: 0.8 });
  }
  pen.poly(outline, true, { passes: 2 });
  pen.line(tl, tr, { passes: 2, w: WIDTH.fine, over: 0 });
  // A sheet that has slipped half out.
  const k = r.int(1, n - 1);
  const s0 = right[k] as Pt;
  pen.poly([[s0[0] - w * 0.2, s0[1]], [s0[0] + w * 0.13, s0[1] + w * 0.02], [s0[0] + w * 0.12, s0[1] + w * 0.05]], false, { passes: 2, w: WIDTH.fine });
  // The string, round it twice, and its knot.
  const m0 = mix(tl, tr, 0.4);
  const m1 = mix(left[0] as Pt, right[0] as Pt, 0.44);
  pen.line(m0, m1, { passes: 2, w: WIDTH.line, over: 0 });
  pen.line(m0, mix(lid[1] as Pt, lid[2] as Pt, 0.4), { passes: 2, w: WIDTH.line, over: 0 });
  pen.specks(m0[0], m0[1], 1.4, 4, { w: WIDTH.bold });
  // Its dark end.
  pen.hatch([mix(tl, tr, 0.74), tr, right[0] as Pt, mix(left[0] as Pt, right[0] as Pt, 0.76)], { gap: 4.5, angle: -72, w: WIDTH.hair });
}

/**
 * A sheet of paper with writing on it. `q` is the sheet on the page (top left,
 * top right, bottom right, bottom left); `rows` how many lines are written;
 * `struck` how many of them have been crossed out again.
 */
export function writtenSheet(st: Stage, q: readonly Pt[], rows: number, spec: { struck?: number; columns?: number; ink?: 'ink' | 'blueBlack' | 'graphite'; margin?: boolean; from?: number } = {}): void {
  const pen = st.pen;
  const r = st.rnd.fork('sheet' + (q[0] as Pt)[0] + (q[0] as Pt)[1]);
  st.clear(q);
  pen.poly(q, true, { passes: 2, w: WIDTH.line });
  const columns = spec.columns ?? 1;
  const from = spec.from ?? 0.1;
  if (spec.margin) pen.line(within(q, 0.13, 0.02), within(q, 0.13, 0.98), { passes: 1, w: WIDTH.fine, ink: 'stampRed', over: 0 });
  const strike = new Set<number>();
  for (let i = 0; i < (spec.struck ?? 0); i++) strike.add(r.int(0, rows - 1));
  for (let c = 0; c < columns; c++) {
    const u0 = (spec.margin ? 0.17 : 0.08) + (c / columns) * (spec.margin ? 0.8 : 0.9);
    const u1 = u0 + (spec.margin ? 0.78 : 0.86) / columns - (columns > 1 ? 0.04 : 0);
    for (let i = 0; i < rows; i++) {
      const v = from + ((i + 0.5) / rows) * (0.96 - from);
      // The last line of a paragraph stops short.
      const end = r.chance(0.25) ? r.range(0.3, 0.7) : r.range(0.9, 1);
      let u = u0;
      const stop = u0 + (u1 - u0) * end;
      while (u < stop - 0.03) {
        const next = Math.min(stop, u + r.range(0.07, 0.2) / columns);
        // A word: the pen goes up and down as it travels.
        const a = within(q, u, v);
        const b = within(q, next, v);
        const n = Math.max(2, Math.round(dist(a, b) / 4.5));
        const pts: Pt[] = [];
        for (let k = 0; k <= n; k++) {
          const p = mix(a, b, k / n);
          pts.push([p[0], p[1] + (k % 2 === 0 ? -1 : 1) * r.range(0.6, 2.1)]);
        }
        pen.poly(pts, false, { passes: 1, w: WIDTH.fine, wob: 0.5, over: 0, ink: spec.ink });
        u = next + r.range(0.015, 0.03);
      }
      if (strike.has(i)) pen.line(within(q, u0 - 0.01, v), within(q, stop + 0.01, v + 0.004), { passes: 2, w: WIDTH.line, over: 2, ink: spec.ink });
    }
  }
}

/**
 * A copying press: an iron foot, two uprights, a crossbar, and the screw with
 * its handle. `at` is the middle of its foot on whatever it stands on, `s` its height.
 */
export function copyingPress(st: Stage, at: Pt, s: number): void {
  const pen = st.pen;
  const [x, y] = at;
  const foot: Pt[] = [[x - s * 0.42, y], [x - s * 0.36, y - s * 0.12], [x + s * 0.36, y - s * 0.12], [x + s * 0.42, y]];
  const platen: Pt[] = [[x - s * 0.3, y - s * 0.2], [x + s * 0.3, y - s * 0.2], [x + s * 0.3, y - s * 0.28], [x - s * 0.3, y - s * 0.28]];
  const bar: Pt[] = [[x - s * 0.4, y - s * 0.62], [x + s * 0.4, y - s * 0.62], [x + s * 0.36, y - s * 0.72], [x - s * 0.36, y - s * 0.72]];
  st.clear(hull([...foot, ...bar, [x - s * 0.34, y - s], [x + s * 0.34, y - s]]), 1);
  for (const sx of [-0.33, 0.33]) {
    const up = strip([x + s * sx, y - s * 0.1], [x + s * sx, y - s * 0.66], s * 0.08);
    pen.tone(up, 0.85, { angle: -82 });
    pen.poly(up, true, { passes: 2 });
  }
  for (const shape of [foot, bar]) {
    pen.tone(shape, 0.82, { angle: -30 });
    pen.poly(shape, true, { passes: 3 });
  }
  // The book of copies under the plate.
  pen.poly([[x - s * 0.27, y - s * 0.12], [x + s * 0.27, y - s * 0.12], [x + s * 0.27, y - s * 0.2], [x - s * 0.27, y - s * 0.2]], true, { passes: 1, w: WIDTH.fine });
  pen.tone(platen, 0.7, { angle: 0 });
  pen.poly(platen, true, { passes: 2 });
  // The screw, and the handle across its top with a ball at each end.
  const screw = strip([x, y - s * 0.28], [x, y - s * 0.94], s * 0.06);
  pen.poly(screw, true, { passes: 2 });
  pen.hatch(screw, { gap: 2.2, angle: 24, w: WIDTH.fine });
  pen.line([x - s * 0.36, y - s * 0.9], [x + s * 0.36, y - s * 0.98], { passes: 3, w: WIDTH.bold });
  for (const sx of [-0.36, 0.36]) pen.specks(x + s * sx, y - s * (sx < 0 ? 0.9 : 0.98), s * 0.012, 5, { w: WIDTH.heavy });
}

/** A fern in a pot on a tall stand, as every such room has by the window: `at` is the foot of the stand. */
export function plantStand(st: Stage, at: Pt): void {
  st.item(at[1], () => {
    const pen = st.pen;
    const r = st.rnd.fork('fern' + at[0]);
    const [x, y] = at;
    const e = st.eh(y);
    for (const dx of [-0.09, 0.09]) pen.line([x + e * dx * 0.5, y - e * 0.5], [x + e * dx, y], { passes: 3, w: WIDTH.line });
    pen.line([x - e * 0.07, y - e * 0.2], [x + e * 0.07, y - e * 0.2], { passes: 2, w: WIDTH.fine });
    const top: Pt[] = [[x - e * 0.11, y - e * 0.5], [x + e * 0.11, y - e * 0.5], [x + e * 0.11, y - e * 0.54], [x - e * 0.11, y - e * 0.54]];
    const pot: Pt[] = [[x - e * 0.08, y - e * 0.54], [x + e * 0.08, y - e * 0.54], [x + e * 0.1, y - e * 0.7], [x - e * 0.1, y - e * 0.7]];
    st.clear(hull([...top, ...pot]));
    st.face(top, 0.6, { passes: 2 });
    st.face(pot, 0.45, { passes: 3, angle: -75 });
    // The fronds: each a bent rib with short strokes off both sides of it.
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.42 + r.range(-0.1, 0.1);
      const len = e * r.range(0.3, 0.44);
      const p0: Pt = [x, y - e * 0.7];
      const p1: Pt = [x + Math.cos(a) * len * 0.6, y - e * 0.7 + Math.sin(a) * len * 0.7];
      const p2: Pt = [x + Math.cos(a) * len * 1.05, y - e * 0.7 + Math.sin(a) * len * 0.62 + len * 0.22];
      pen.curve([p0, p1, p2], false, { passes: 2, w: WIDTH.line });
      for (let k = 2; k < 8; k++) {
        const t = k / 8;
        const m = t < 0.5 ? mix(p0, p1, t * 2) : mix(p1, p2, t * 2 - 1);
        const leaf = e * 0.05 * (1.2 - t);
        pen.line([m[0] - leaf, m[1] - leaf * 0.4], [m[0] + leaf, m[1] + leaf * 0.5], { passes: 1, w: WIDTH.fine, over: 1 });
      }
    }
  });
}

/** A clock in a tall case, with its pendulum showing: `at` is the middle of its front edge on the floor. */
export function longcaseClock(st: Stage, at: Pt, h = 1.3): Box {
  const b = st.box(at, 0.27, 0.17, h);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(b, 0.5, 0.5);
    st.solid(b, 0.62, { passes: 3 });
    const f = (u: number, v: number): Pt => b.c(u, v, 0);
    const c = f(0.5, 0.86);
    const rad = dist(f(0.14, 0.86), f(0.86, 0.86)) / 2;
    const face = oval(c[0], c[1], rad, rad, 10);
    st.clear(face);
    pen.curve(face, true, { passes: 3 });
    pen.line(c, [c[0] + rad * 0.12, c[1] - rad * 0.74], { passes: 2, w: WIDTH.bold, over: 0 });
    pen.line(c, [c[0] + rad * 0.5, c[1] + rad * 0.22], { passes: 2, w: WIDTH.bold, over: 0 });
    // The door of the trunk, with glass in it, and the pendulum behind the glass.
    const trunk: Pt[] = [f(0.24, 0.7), f(0.76, 0.7), f(0.76, 0.2), f(0.24, 0.2)];
    st.clear(trunk);
    pen.poly(trunk, true, { passes: 2 });
    const bob = f(0.6, 0.3);
    pen.line(f(0.5, 0.7), bob, { passes: 2, w: WIDTH.fine, over: 0 });
    pen.scribble(oval(bob[0], bob[1], rad * 0.34, rad * 0.34, 7), { gap: 1.3, w: WIDTH.line });
    for (const v of [0.74, 0.16]) pen.line(mix(f(0, v), f(1, v), -0.06), mix(f(0, v), f(1, v), 1.06), { passes: 2, w: WIDTH.bold });
    pen.line(mix(f(0, 1), f(1, 1), -0.1), mix(f(0, 1), f(1, 1), 1.1), { passes: 3, w: WIDTH.bold });
  });
  return b;
}
