// Odd pieces that the plates of the Court and its neighbourhood needed and the
// kit in ../plate.ts did not have: heads of a few dabs and the crowds made of
// them, a fruit barrow, a washtub, a wall clock, hats on hooks, a carpet, a
// chest, pots, smoke. All of it is made of the pen's own strokes and could be
// moved into the kit later.
//
// Everything here clears the page in batches (one erase, then all the
// drawing): each erase that follows drawing starts a new group of <path>
// elements, and a plate may only have so many.

import type { HatchStyle, Pt, Rng } from '../pen.ts';
import { WIDTH, mix, oval, strip } from '../pen.ts';
import type { Box, P3, Room, Stage, Wall } from '../plate.ts';

/** A point of a four-cornered shape (top left, top right, bottom right, bottom left): u across, v down. */
export function inQuad(q: readonly Pt[], u: number, v: number): Pt {
  return mix(mix(q[0] as Pt, q[1] as Pt, u), mix(q[3] as Pt, q[2] as Pt, u), v);
}

/** A part of a four-cornered shape, from u0 to u1 across and v0 to v1 down. */
export function subQuad(q: readonly Pt[], u0: number, u1: number, v0: number, v1: number): Pt[] {
  return [inQuad(q, u0, v0), inQuad(q, u1, v0), inQuad(q, u1, v1), inQuad(q, u0, v1)];
}

/** A shape on a wall, from points given as [along, height]. */
export function onWall(room: Room, wall: Wall, points: readonly (readonly [number, number])[]): Pt[] {
  return points.map(([a, h]) => room.on(wall, a, h));
}

/** How far along a side wall (0 at the back, 1 at the bottom of the page) a distance Z is. */
export function alongZ(room: Room, Z: number): number {
  return (room.ZB - Z) / (room.ZB - room.ZN);
}

/** How far along the back wall a room X is. */
export function alongX(room: Room, X: number): number {
  return (X - room.XL) / (room.XR - room.XL);
}

/** The bare-paper band the Court's manner leaves round things. */
export function band(st: Stage, extra = 0): number {
  return st.court ? 2.5 + extra : extra;
}

// ---------------------------------------------------------------- heads of a few dabs

export interface Dab {
  /** The middle of the head on the page, and half its width. */
  c: Pt;
  r: number;
  hat?: 'none' | 'bowler' | 'cap' | 'kerchief';
  beard?: boolean;
  /** Seen from behind: all hair. */
  back?: boolean;
  /** Tilt in radians: the stoop of somebody under a ceiling. */
  tilt?: number;
  /** A badge on the collar, in the Court's red. */
  badge?: boolean;
  bald?: boolean;
}

/** The shape to clear behind a dabbed head. */
export function dabShape(d: Dab): Pt[] {
  return oval(d.c[0], d.c[1] - (d.hat && d.hat !== 'none' ? d.r * 0.5 : 0), d.r * (d.hat === 'bowler' ? 1.6 : 1.05), d.r * (d.hat && d.hat !== 'none' ? 1.85 : 1.35), 10, d.tilt ?? 0);
}

/** A head at the size where a head is a few dabs: an oval, hair, eye sockets, a mouth or a beard. Clears nothing: clear dabShape first. */
export function dabHead(st: Stage, d: Dab): void {
  const pen = st.pen;
  const [cx, cy] = d.c;
  const r = d.r;
  const t = d.tilt ?? 0;
  const big = r > 7;
  pen.curve(oval(cx, cy, r * 0.85, r * 1.2, 9, t), true, { passes: big ? 2 : 1, w: big ? WIDTH.line : WIDTH.fine });
  const dx = Math.sin(t) * r;
  if (d.back) {
    pen.scribble(oval(cx, cy - r * 0.15, r * 0.85, r * 1.0, 8, t), { gap: big ? 1.7 : 1.4, angle: -30, w: WIDTH.line });
  } else {
    if (!d.bald) pen.scribble(oval(cx + dx * 0.7, cy - r * 0.75, r * 0.95, r * 0.55, 8, t), { gap: big ? 1.7 : 1.4, angle: -30, w: WIDTH.line });
    const w = big ? WIDTH.heavy : WIDTH.bold;
    pen.specks(cx - r * 0.35, cy - r * 0.05, r * 0.07, 1, { w });
    pen.specks(cx + r * 0.35, cy - r * 0.05, r * 0.07, 1, { w });
    if (d.beard) pen.scribble([[cx - r * 0.62, cy + r * 0.4], [cx + r * 0.62, cy + r * 0.4], [cx + r * 0.4 - dx * 0.4, cy + r * 1.55], [cx - r * 0.4 - dx * 0.4, cy + r * 1.55]], { gap: 1.5, angle: -72, w: WIDTH.fine });
    else if (big) pen.line([cx - r * 0.25 - dx * 0.5, cy + r * 0.6], [cx + r * 0.25 - dx * 0.5, cy + r * 0.6], { passes: 1, w: WIDTH.fine, over: 0 });
    if (big) pen.line([cx + dx * 0.1, cy], [cx - dx * 0.3 - r * 0.08, cy + r * 0.32], { passes: 1, w: WIDTH.fine, over: 0 });
  }
  if (d.hat === 'bowler') {
    const crown: Pt[] = [[cx - r * 0.95, cy - r * 0.75], [cx - r * 0.8, cy - r * 1.7], [cx, cy - r * 2.0], [cx + r * 0.8, cy - r * 1.7], [cx + r * 0.95, cy - r * 0.75]];
    pen.scribble(crown, { gap: 1.5, angle: -60, w: WIDTH.line });
    pen.line([cx - r * 1.5, cy - r * 0.75], [cx + r * 1.5, cy - r * 0.75], { passes: 2, w: WIDTH.bold });
  } else if (d.hat === 'cap') {
    const crown: Pt[] = [[cx - r * 0.95, cy - r * 0.7], [cx - r * 0.9, cy - r * 1.35], [cx + r * 0.9, cy - r * 1.45], [cx + r * 1.0, cy - r * 0.7]];
    pen.scribble(crown, { gap: 1.6, angle: -50, w: WIDTH.line });
    pen.line([cx - r * 0.9, cy - r * 0.7], [cx + r * 1.6, cy - r * 0.6], { passes: 2, w: WIDTH.bold });
  } else if (d.hat === 'kerchief') {
    pen.curve([[cx - r * 1.0, cy + r * 0.5], [cx - r * 0.95, cy - r * 0.9], [cx, cy - r * 1.4], [cx + r * 0.95, cy - r * 0.9], [cx + r * 1.0, cy + r * 0.5]], false, { passes: 2, w: WIDTH.line });
  }
  if (d.badge) pen.specks(cx - r * 0.3, cy + r * 2.3, r * 0.12, 2, { ink: 'red', w: WIDTH.heavy });
}

export interface Stander {
  /** Where the feet are on the page, and how many page units an eye-height is there. */
  x: number;
  y: number;
  e: number;
  /** Height as a fraction of an ordinary adult. */
  tall?: number;
  hat?: Dab['hat'];
  beard?: boolean;
  back?: boolean;
  badge?: boolean;
  bald?: boolean;
  /** Tilt of the head in radians. */
  tilt?: number;
}

/**
 * One row of a crowd: people shoulder to shoulder, drawn as one dark mass with
 * heads left bare in it. Give the people left to right; `gaps` are indexes
 * after which the row is broken (an aisle).
 */
export function crowdRow(st: Stage, people: readonly Stander[], spec: { tone?: number; gaps?: readonly number[]; foot?: number } = {}): void {
  if (people.length === 0) return;
  const pen = st.pen;
  const tone = spec.tone ?? 0.74;
  const groups: Stander[][] = [[]];
  people.forEach((p, i) => {
    (groups[groups.length - 1] as Stander[]).push(p);
    if (spec.gaps?.includes(i) && i < people.length - 1) groups.push([]);
  });
  const dabs: Dab[] = [];
  const feet: number[] = [];
  const masses: { mass: Pt[]; faces: Pt[][] }[] = [];
  for (const g of groups) {
    const top: Pt[] = [];
    const faces: Pt[][] = [];
    const mine: Dab[] = [];
    for (const p of g) {
      const r = p.e * 0.058;
      const c: Pt = [p.x, p.y - p.e * 1.07 * (p.tall ?? 1) + r * 1.2];
      const d: Dab = { c, r, hat: p.hat, beard: p.beard, back: p.back, badge: p.badge, bald: p.bald, tilt: p.tilt };
      mine.push(d);
      dabs.push(d);
      feet.push(spec.foot ?? p.y);
      faces.push(dabShape(d));
      top.push([c[0] - r * 2.5, c[1] + r * 2.7], [c[0] - r * 1.25, c[1] + r * 1.6], [c[0] + r * 1.25, c[1] + r * 1.6], [c[0] + r * 2.5, c[1] + r * 2.7]);
    }
    const a = g[0] as Stander;
    const b = g[g.length - 1] as Stander;
    const da = mine[0] as Dab;
    const db = mine[mine.length - 1] as Dab;
    const fa = spec.foot ?? a.y;
    const fb = spec.foot ?? b.y;
    const mass: Pt[] = [[a.x - a.e * 0.17, da.c[1] + da.r * 3.7], ...top, [b.x + b.e * 0.17, db.c[1] + db.r * 3.7], [b.x + b.e * 0.19, fb], [a.x - a.e * 0.19, fa]];
    masses.push({ mass, faces });
  }
  pen.eraseAll([...masses.map((m) => m.mass), ...dabs.map(dabShape)], band(st));
  for (const m of masses) {
    pen.tone(m.mass, st.court ? tone * 0.86 : tone, { angle: -78, holes: m.faces, wob: 1.5 });
    pen.poly(m.mass, true, { passes: 2 });
  }
  // The gaps between coats: an upright here and there.
  dabs.forEach((d, i) => {
    if (i % 2 === 0) pen.line([d.c[0] + d.r * 2.5, d.c[1] + d.r * 3.4], [d.c[0] + d.r * 2.8, feet[i] as number], { passes: 1, w: WIDTH.line, wob: 2 });
  });
  for (const d of dabs) dabHead(st, d);
}

// ---------------------------------------------------------------- small solid things, drawn on the page

/** An upright can on the page: a glass, a pot, a bottle's body. `foot` is the middle of its base. Returns its outline, to clear, and draws nothing. */
export function can(foot: Pt, r: number, h: number, flare = 1): Pt[] {
  const [x, y] = foot;
  const k = 0.3;
  return [[x - r, y], [x - r * flare, y - h], [x - r * flare * 0.6, y - h - r * k], [x + r * flare * 0.6, y - h - r * k], [x + r * flare, y - h], [x + r, y], [x + r * 0.6, y + r * k], [x - r * 0.6, y + r * k]];
}

/** Draws a can already cleared: its sides, its mouth, and its tone. */
export function drawCan(st: Stage, foot: Pt, r: number, h: number, tone: number, flare = 1): void {
  const pen = st.pen;
  const [x, y] = foot;
  const body: Pt[] = [[x - r, y], [x - r * flare, y - h], [x + r * flare, y - h], [x + r, y]];
  st.shade(body, tone, { angle: -80 });
  pen.poly([[x - r * flare, y - h], [x - r, y], [x - r * 0.5, y + r * 0.26], [x + r * 0.5, y + r * 0.26], [x + r, y], [x + r * flare, y - h]], false, { passes: 2, w: WIDTH.line });
  pen.curve(oval(x, y - h, r * flare, r * flare * 0.3, 8), true, { passes: 2, w: WIDTH.fine });
}

/** A table whose feet are `lift` above the floor (on a platform). X is its middle, Z its near edge. Returns the box of its top. */
export function tableAt(st: Stage, X: number, lift: number, Z: number, w: number, d: number, h: number, order: number, tone = 0.35, on?: (top: Box) => void): Box {
  const x0 = X - w / 2;
  const t = h * 0.08;
  const top = st.boxAt(x0, lift + h - t, Z, w, t, d);
  st.item(order, () => {
    st.clear(top.hull);
    const leg = w * 0.06;
    for (const [lx, lz] of [[x0 + leg, Z + d - leg], [x0 + w - leg, Z + d - leg], [x0 + leg, Z + leg], [x0 + w - leg, Z + leg]] as [number, number][]) {
      st.post([lx, lift, lz], [lx, lift + h - t, lz], leg, tone * 1.3, { passes: 2 });
    }
    const apron = st.boxAt(x0 + leg * 0.5, lift + h - t * 3, Z + leg * 0.5, w - leg, t * 2, d - leg);
    if (apron.faces.front) st.face(apron.faces.front, tone, { passes: 1 });
    st.solid(top, tone, { keep: true, lw: WIDTH.bold, passes: 2 });
    if (on) on(top);
  });
  return top;
}

/** A plain chair whose feet are `lift` above the floor. X is its middle, Z its near edge; `s` its size; the back is on the side given. */
export function chairAt(st: Stage, X: number, lift: number, Z: number, s: number, back: 'left' | 'right' | 'far', order: number, tone = 0.4): void {
  st.item(order, () => {
    const x0 = X - s / 2;
    const seatH = s * 1.02;
    const backH = s * 2.2;
    const l = s * 0.08;
    const a: P3 = back === 'left' ? [x0, lift, Z] : back === 'right' ? [x0 + s, lift, Z] : [x0, lift, Z + s];
    const b: P3 = back === 'left' ? [x0, lift, Z + s] : back === 'right' ? [x0 + s, lift, Z + s] : [x0 + s, lift, Z + s];
    const seat = st.boxAt(x0, lift + seatH - l, Z, s, l, s);
    const q: Pt[] = [st.P(a[0], lift + backH, a[2]), st.P(b[0], lift + backH, b[2]), st.P(b[0], lift + seatH, b[2]), st.P(a[0], lift + seatH, a[2])];
    st.pen.eraseAll([q, seat.hull], band(st));
    st.post(a, [a[0], lift + backH, a[2]], l, tone * 1.2);
    st.post(b, [b[0], lift + backH, b[2]], l, tone * 1.2);
    st.pen.line(q[0] as Pt, q[1] as Pt, { passes: 3, w: WIDTH.bold });
    st.pen.line(mix(q[0] as Pt, q[3] as Pt, 0.4), mix(q[1] as Pt, q[2] as Pt, 0.4), { passes: 2 });
    for (const [lx, lz] of [[x0 + l, Z + s - l], [x0 + s - l, Z + s - l], [x0 + l, Z + l], [x0 + s - l, Z + l]] as [number, number][]) {
      st.post([lx, lift, lz], [lx, lift + seatH, lz], l, tone * 1.3, { passes: 2 });
    }
    st.solid(seat, tone, { keep: true });
  });
}

/** A book or a pile of paper lying on a box's top: u and k say where (across, and away), `thick` is its thickness on the page. Clears and draws. */
export function slabOn(st: Stage, top: Box, u0: number, u1: number, k0: number, k1: number, thick: number, tone: number, raise = 0): Pt[] {
  const pen = st.pen;
  const base: Pt[] = ([top.c(u0, 1, k1), top.c(u1, 1, k1), top.c(u1, 1, k0), top.c(u0, 1, k0)] as Pt[]).map((p) => [p[0], p[1] - raise] as Pt);
  const lid = base.map((p) => [p[0], p[1] - thick] as Pt);
  const front: Pt[] = [lid[3] as Pt, lid[2] as Pt, base[2] as Pt, base[3] as Pt];
  const side: Pt[] = [lid[2] as Pt, lid[1] as Pt, base[1] as Pt, base[2] as Pt];
  pen.eraseAll([lid, front, side], band(st));
  st.shade(lid, tone * 0.5, { angle: -20 });
  st.shade(front, tone, { angle: -80 });
  pen.poly(lid, true, { passes: 2, w: WIDTH.line });
  pen.poly([lid[3] as Pt, base[3] as Pt, base[2] as Pt, lid[2] as Pt], false, { passes: 2, w: WIDTH.line });
  pen.poly([base[2] as Pt, base[1] as Pt, lid[1] as Pt], false, { passes: 1, w: WIDTH.fine });
  return lid;
}

// ---------------------------------------------------------------- the street

/** A fruit seller's barrow, its handles to the left. `at` is the floor under the middle of its near side. */
export function barrow(st: Stage, at: Pt): void {
  st.item(at[1], () => {
    const pen = st.pen;
    const e = st.eh(at[1]);
    const [X, Z] = st.ground(at);
    const tray = st.boxAt(X - 0.5, 0.42, Z, 1.0, 0.14, 0.55);
    st.shadow(st.boxAt(X - 0.5, 0, Z, 1.0, 0.4, 0.55), 0.5, 0.45);
    // The far wheel, the legs, then the tray, then the near wheel.
    const hub: Pt = [at[0] + e * 0.2, at[1] - e * 0.27];
    const wheel = oval(hub[0], hub[1], e * 0.25, e * 0.27, 14);
    const farHub = st.P(X + 0.2, 0.27, Z + 0.6);
    const farWheel = oval(farHub[0], farHub[1], e * 0.21, e * 0.23, 12);
    const fruit: Pt[][] = [];
    const r = st.rnd.fork('fruit');
    for (let row = 0; row < 3; row++) {
      const n = 7 - row * 2;
      for (let i = 0; i < n; i++) {
        const p = tray.c((i + 0.9 + row) / 8.6, 1, 0.5);
        fruit.push(oval(p[0] + r.gauss() * 2, p[1] - e * (0.035 + row * 0.055), e * 0.045, e * 0.042, 7));
      }
    }
    const heap: Pt[] = [tray.c(0.04, 1, 0.5), [tray.c(0.5, 1, 0.5)[0], tray.c(0.5, 1, 0.5)[1] - e * 0.21], tray.c(0.96, 1, 0.5)];
    pen.eraseAll([farWheel, tray.hull, heap, ...fruit], band(st));
    pen.curve(farWheel, true, { passes: 2 });
    st.shade(farWheel, 0.5, { angle: -40 });
    for (const lx of [X - 0.42]) {
      st.post([lx, 0, Z + 0.05], [lx, 0.42, Z + 0.05], 0.04, 0.6);
      st.post([lx, 0, Z + 0.5], [lx, 0.42, Z + 0.5], 0.04, 0.6);
    }
    st.solid(tray, 0.45, { keep: true, passes: 3 });
    for (let i = 1; i < 5; i++) pen.line(tray.c(i / 5, 0.1, 0), tray.c(i / 5, 0.9, 0), { passes: 1, w: WIDTH.fine, over: 0 });
    // The fruit: a heap of small rounds, one or two of them red.
    fruit.forEach((f, i) => {
      pen.curve(f, true, { passes: 2, w: WIDTH.fine });
      if (i % 5 === 1) pen.hatch(f, { ink: 'red', gap: 2, angle: -40, w: WIDTH.fine });
      else if (i % 3 === 0) pen.hatch(f, { gap: 2.4, angle: -50, w: WIDTH.hair });
    });
    // The handles.
    for (const k of [0.08, 0.92]) {
      const a = tray.c(0, 0.6, k);
      pen.line(a, [a[0] - e * 0.42, a[1] + e * 0.04], { passes: 3, w: WIDTH.bold });
    }
    // The near wheel in front of it all.
    pen.erase(wheel, band(st));
    pen.curve(wheel, true, { passes: 3, w: WIDTH.bold });
    pen.curve(oval(hub[0], hub[1], e * 0.21, e * 0.23, 12), true, { passes: 1, w: WIDTH.fine });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      pen.line(hub, [hub[0] + Math.cos(a) * e * 0.24, hub[1] + Math.sin(a) * e * 0.26], { passes: 1, w: WIDTH.line, over: 0 });
    }
    pen.specks(hub[0], hub[1], 1.2, 5, { w: WIDTH.heavy });
  });
}

// ---------------------------------------------------------------- the usher's room

/** A wooden washtub on a low bench, with washing over its rim and a washboard in it. `at` is the floor under the middle of the bench's near edge. */
export function washtub(st: Stage, at: Pt): void {
  st.item(at[1], () => {
    const pen = st.pen;
    const e = st.eh(at[1]);
    const [X, Z] = st.ground(at);
    const benchTop = st.boxAt(X - 0.42, 0.25, Z, 0.84, 0.035, 0.44);
    st.shadow(st.boxAt(X - 0.42, 0, Z, 0.84, 0.28, 0.44), 0.5, 0.45);
    const c = benchTop.c(0.5, 1, 0.5);
    const rx = e * 0.36;
    const ry = e * 0.1;
    const h = e * 0.3;
    const rim = oval(c[0], c[1] - h, rx, ry, 14);
    const body: Pt[] = [[c[0] - rx, c[1] - h], [c[0] - rx * 0.84, c[1]], [c[0] - rx * 0.5, c[1] + ry * 0.75], [c[0] + rx * 0.5, c[1] + ry * 0.75], [c[0] + rx * 0.84, c[1]], [c[0] + rx, c[1] - h]];
    const board: Pt[] = [[c[0] + rx * 0.1, c[1] - h - e * 0.26], [c[0] + rx * 0.62, c[1] - h - e * 0.2], [c[0] + rx * 0.6, c[1] - h + ry * 0.3], [c[0] + rx * 0.06, c[1] - h + ry * 0.1]];
    const cloth: Pt[] = [[c[0] - rx * 0.86, c[1] - h + ry * 0.3], [c[0] - rx * 0.2, c[1] - h + ry * 0.95], [c[0] - rx * 0.12, c[1] - h * 0.2], [c[0] - rx * 0.45, c[1] - h * 0.05], [c[0] - rx * 0.8, c[1] - h * 0.3]];
    pen.eraseAll([benchTop.hull, body, rim, board], band(st));
    for (const [lx, lz] of [[X - 0.38, Z + 0.4], [X + 0.38, Z + 0.4], [X - 0.38, Z + 0.04], [X + 0.38, Z + 0.04]] as [number, number][]) st.post([lx, 0, lz], [lx, 0.25, lz], 0.04, 0.5, { passes: 2 });
    st.solid(benchTop, 0.4, { keep: true, lw: WIDTH.bold });
    // The washboard standing in the water behind the rim.
    pen.poly(board, true, { passes: 3 });
    for (let i = 1; i < 6; i++) pen.line(mix(board[0] as Pt, board[3] as Pt, i / 6.5), mix(board[1] as Pt, board[2] as Pt, i / 6.5), { passes: 1, w: WIDTH.fine, over: 0 });
    // The staves and two hoops.
    st.shade(body, 0.3, { angle: -84 });
    pen.poly(body, false, { passes: 3, w: WIDTH.bold });
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      const bulge = Math.sin(t * Math.PI) * ry * 0.75;
      pen.line([c[0] - rx + 2 * rx * t, c[1] - h + bulge * 1.25], [c[0] - rx * 0.84 + 1.68 * rx * t, c[1] + bulge], { passes: 1, w: WIDTH.fine, over: 0 });
    }
    for (const v of [0.3, 0.78]) {
      const y = c[1] - h * (1 - v);
      const k = 1 - 0.16 * v;
      pen.curve([[c[0] - rx * k, y], [c[0] - rx * k * 0.5, y + ry * 0.72], [c[0] + rx * k * 0.5, y + ry * 0.72], [c[0] + rx * k, y]], false, { passes: 2, w: WIDTH.bold });
    }
    pen.curve(rim, true, { passes: 3, w: WIDTH.bold });
    pen.curve(oval(c[0], c[1] - h + ry * 0.2, rx * 0.86, ry * 0.7, 12), true, { passes: 1, w: WIDTH.fine });
    // Something small and wet hanging over the rim.
    pen.erase(cloth, band(st));
    pen.curve([...cloth, cloth[0] as Pt], false, { passes: 2 });
    pen.line(mix(cloth[0] as Pt, cloth[1] as Pt, 0.4), mix(cloth[4] as Pt, cloth[3] as Pt, 0.5), { passes: 1, w: WIDTH.fine, wob: 2 });
    pen.line(mix(cloth[0] as Pt, cloth[1] as Pt, 0.75), mix(cloth[3] as Pt, cloth[2] as Pt, 0.5), { passes: 1, w: WIDTH.fine, wob: 2 });
    // Suds, and what has been slopped on the floor.
    for (let i = 0; i < 5; i++) pen.curve(oval(c[0] - rx * 0.5 + i * rx * 0.14, c[1] - h + ry * (0.1 + (i % 2) * 0.3), e * 0.02, e * 0.015, 6), true, { passes: 1, w: WIDTH.fine });
    const puddle = st.P(X + 0.3, 0, Z - 0.2);
    pen.curve(oval(puddle[0], puddle[1], e * 0.2, e * 0.035, 9), true, { passes: 2, w: WIDTH.fine });
  });
}

/** A big wall clock with a pendulum case, the hands at the hour given. `along` and `h` say where the middle of its face is on the wall; `r` is the face's radius in eye-heights. */
export function wallClock(st: Stage, room: Room, wall: Wall, along: number, h: number, r: number, hour: number): void {
  const c = room.on(wall, along, h);
  const below = room.on(wall, along, h - 1);
  const e = Math.hypot(below[0] - c[0], below[1] - c[1]);
  const R = r * e;
  const cas: Pt[] = [[c[0] - R * 1.25, c[1] - R * 1.45], [c[0], c[1] - R * 1.95], [c[0] + R * 1.25, c[1] - R * 1.45], [c[0] + R * 1.2, c[1] + R * 1.3], [c[0] + R * 0.75, c[1] + R * 1.3], [c[0] + R * 0.7, c[1] + R * 3.6], [c[0], c[1] + R * 4.0], [c[0] - R * 0.7, c[1] + R * 3.6], [c[0] - R * 0.75, c[1] + R * 1.3], [c[0] - R * 1.2, c[1] + R * 1.3]];
  st.wall(() => {
    const pen = st.pen;
    const face = oval(c[0], c[1], R, R, 16);
    st.clear(cas);
    st.shade(cas, 0.5, { angle: -80, holes: [face] });
    pen.poly(cas, true, { passes: 3, w: WIDTH.bold });
    pen.curve(face, true, { passes: 3, w: WIDTH.line });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pen.line([c[0] + Math.sin(a) * R * 0.78, c[1] - Math.cos(a) * R * 0.78], [c[0] + Math.sin(a) * R * 0.93, c[1] - Math.cos(a) * R * 0.93], { passes: 1, w: i % 3 === 0 ? WIDTH.bold : WIDTH.line, over: 0, wob: 0.4 });
    }
    const ha = (hour / 12) * Math.PI * 2;
    pen.line(c, [c[0] + Math.sin(ha) * R * 0.52, c[1] - Math.cos(ha) * R * 0.52], { passes: 3, w: WIDTH.bold, over: 0, wob: 0.6 });
    pen.line(c, [c[0] + R * 0.03, c[1] - R * 0.76], { passes: 2, w: WIDTH.line, over: 0, wob: 0.6 });
    // The pendulum.
    const bob: Pt = [c[0] + R * 0.22, c[1] + R * 3.1];
    pen.line([c[0], c[1] + R * 1.35], bob, { passes: 2, w: WIDTH.fine, over: 0 });
    pen.scribble(oval(bob[0], bob[1], R * 0.28, R * 0.28, 8), { gap: 1.3, w: WIDTH.line });
  });
}

// ---------------------------------------------------------------- the tavern

/** A rail of hooks on a wall with hats and coats on them: 'b' a bowler, 't' a top hat, 'p' a soft hat, 'c' a coat, ' ' an empty hook. */
export function hatRail(st: Stage, room: Room, wall: Wall, a: number, b: number, h: number, things: string, size = 1): void {
  st.wall(() => {
    const pen = st.pen;
    const p0 = room.on(wall, a, h);
    const p1 = room.on(wall, b, h);
    const below = room.on(wall, a, h - 1);
    const e = Math.hypot(below[0] - p0[0], below[1] - p0[1]);
    const n = things.length;
    // Hats are drawn larger than life so that they read; `size` brings them down where the wall is near.
    const q = e * size;
    const shapes: { kind: string; at: Pt; shape: Pt[] }[] = [];
    for (let i = 0; i < n; i++) {
      const kind = things[i] as string;
      const at = mix(p0, p1, (i + 0.5) / n);
      const [x, y] = [at[0], at[1] + e * 0.05];
      let shape: Pt[] = [];
      if (kind === 'b') shape = [[x - q * 0.2, y + q * 0.13], [x - q * 0.11, y + q * 0.1], [x - q * 0.1, y - q * 0.04], [x - q * 0.05, y - q * 0.1], [x + q * 0.05, y - q * 0.1], [x + q * 0.1, y - q * 0.04], [x + q * 0.11, y + q * 0.1], [x + q * 0.2, y + q * 0.14]];
      else if (kind === 't') shape = [[x - q * 0.19, y + q * 0.14], [x - q * 0.1, y + q * 0.12], [x - q * 0.11, y - q * 0.16], [x + q * 0.11, y - q * 0.16], [x + q * 0.1, y + q * 0.12], [x + q * 0.19, y + q * 0.15]];
      else if (kind === 'p') shape = [[x - q * 0.23, y + q * 0.11], [x - q * 0.11, y + q * 0.07], [x - q * 0.09, y - q * 0.06], [x + q * 0.09, y - q * 0.07], [x + q * 0.11, y + q * 0.07], [x + q * 0.23, y + q * 0.13]];
      else if (kind === 'c') shape = [[x - e * 0.03, y], [x + e * 0.03, y], [x + e * 0.14, y + e * 0.13], [x + e * 0.16, y + e * 0.72], [x - e * 0.15, y + e * 0.7], [x - e * 0.14, y + e * 0.13]];
      if (shape.length > 0) shapes.push({ kind, at, shape });
    }
    pen.line(mix(p0, p1, -0.03), mix(p0, p1, 1.03), { passes: 3, w: WIDTH.bold });
    for (let i = 0; i < n; i++) {
      const at = mix(p0, p1, (i + 0.5) / n);
      pen.line(at, [at[0] + 1, at[1] + e * 0.05], { passes: 2, w: WIDTH.bold, over: 0 });
    }
    pen.eraseAll(shapes.map((s) => s.shape), band(st, 1.5));
    for (const s of shapes) {
      const brimL = s.shape[0] as Pt;
      const brimR = s.shape[s.shape.length - 1] as Pt;
      if (s.kind === 'p') st.shade(s.shape, 0.2, { angle: -60 });
      else pen.scribble(s.shape.slice(1, -1), { gap: 2.2, angle: s.kind === 'c' ? -84 : -55, w: WIDTH.line });
      if (s.kind === 'c') {
        pen.scribble(s.shape, { gap: 3, angle: -84, w: WIDTH.line });
        pen.poly(s.shape, true, { passes: 3, w: WIDTH.line });
        pen.line([s.at[0], s.at[1] + e * 0.16], [s.at[0] + 2, s.at[1] + e * 0.68], { passes: 1, w: WIDTH.line, ink: 'paper' });
      } else {
        pen.poly(s.shape.slice(1, -1), false, { passes: 3, w: WIDTH.line });
        // The brim: one hard line, wider than the crown.
        pen.line(brimL, brimR, { passes: 4, w: WIDTH.bold, over: 2 });
        if (s.kind !== 'p') pen.line([(s.shape[1] as Pt)[0], (s.shape[1] as Pt)[1] - e * 0.03], [(s.shape[s.shape.length - 2] as Pt)[0], (s.shape[s.shape.length - 2] as Pt)[1] - e * 0.03], { passes: 1, w: WIDTH.fine, ink: 'paper', over: 0 });
      }
    }
  });
}

/** A ribbon along a run of points, `w` wide in the middle and coming to nothing at both ends. */
function ribbon(points: readonly Pt[], w: number): Pt[] {
  const up: Pt[] = [];
  const down: Pt[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)] as Pt;
    const b = points[Math.min(n - 1, i + 1)] as Pt;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const k = (Math.sin((i / (n - 1)) * Math.PI) * 0.85 + 0.15) * w * 0.5;
    const p = points[i] as Pt;
    up.push([p[0] - ((b[1] - a[1]) / d) * k, p[1] + ((b[0] - a[0]) / d) * k]);
    down.unshift([p[0] + ((b[1] - a[1]) / d) * k, p[1] - ((b[0] - a[0]) / d) * k]);
  }
  return up.concat(down);
}

/**
 * Tobacco smoke: threads that rise from the places given and lie in drifts
 * under the ceiling at `top`. It is rubbed out of whatever is behind it, the
 * way a hand makes smoke with the side of an eraser, and then a line or two
 * is put back.
 */
export function smoke(st: Stage, from: readonly Pt[], top: number, order: number, span: readonly [number, number]): void {
  st.item(order, () => {
    const pen = st.pen;
    const r: Rng = st.rnd.fork('smoke');
    const threads: Pt[][] = [];
    for (const f of from) {
      const pts: Pt[] = [];
      const n = 8;
      let x = f[0];
      const lean = r.range(-0.3, 0.3);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const y = f[1] + (top + 20 - f[1]) * t;
        x += lean * 9 + Math.sin(t * 5 + f[0]) * (2 + t * 7);
        pts.push([x, y]);
      }
      threads.push(pts);
    }
    // The drifts: long slack bands, one over another.
    const drifts: Pt[][] = [];
    for (let k = 0; k < 3; k++) {
      const y = top + 12 + k * 15 + r.range(-4, 4);
      const x0 = span[0] + r.range(0, 160);
      const x1 = span[1] - r.range(0, 160);
      const pts: Pt[] = [];
      for (let i = 0; i <= 8; i++) pts.push([x0 + ((x1 - x0) * i) / 8, y + Math.sin(i * 1.3 + k * 2) * 7 + r.gauss() * 2]);
      drifts.push(pts);
    }
    pen.eraseAll([...threads.map((t) => ribbon(t, 5)), ...drifts.map((d) => ribbon(d, 8))]);
    for (const t of threads) pen.curve(t, false, { passes: 1, w: WIDTH.fine, ink: 'graphite', wob: 2.2, over: 5 });
    for (const d of drifts) pen.curve(d, false, { passes: 1, w: WIDTH.fine, ink: 'graphite', wob: 2 });
  });
}

// ---------------------------------------------------------------- the advocate's rooms

/** A carpet on the floor, between X0 and X1 and from Z0 (near) to Z1: a hatched field, a border, a fringe at each end. Light lying on it is left bare. */
export function carpet(st: Stage, X0: number, X1: number, Z0: number, Z1: number, tone = 0.3): Pt[] {
  const q: Pt[] = [st.P(X0, 0, Z1), st.P(X1, 0, Z1), st.P(X1, 0, Z0), st.P(X0, 0, Z0)];
  st.wall(() => {
    const pen = st.pen;
    const holes = st.lights;
    const style: HatchStyle = { angle: 28, holes, gap: st.court ? 7 : 4.6, w: WIDTH.fine };
    if (st.court) pen.erase(q);
    pen.scribble(q, style);
    if (!st.court && tone > 0.3) pen.scribble(q, { ...style, angle: -62, gap: 9 });
    pen.poly(q, true, { passes: 3, w: WIDTH.line });
    pen.poly(subQuad(q, 0.07, 0.93, 0.1, 0.9), true, { passes: 2, w: WIDTH.fine });
    pen.poly(subQuad(q, 0.13, 0.87, 0.19, 0.81), true, { passes: 1, w: WIDTH.fine });
    // A lozenge in the middle, and the fringe.
    pen.poly([inQuad(q, 0.5, 0.26), inQuad(q, 0.74, 0.5), inQuad(q, 0.5, 0.74), inQuad(q, 0.26, 0.5)], true, { passes: 2, w: WIDTH.fine });
    for (const v of [0, 1]) {
      for (let i = 0; i <= 22; i++) {
        const p = inQuad(q, i / 22, v);
        pen.line(p, [p[0] + (v === 0 ? -0.5 : 1), p[1] + (v === 0 ? -5 : 8)], { passes: 1, w: WIDTH.fine, over: 1 });
      }
    }
  });
  return q;
}

/** A long low carved chest. `at` is the floor under the middle of its front edge. Returns its box. */
export function chest(st: Stage, at: Pt, w = 1.1, d = 0.4, h = 0.36, tone = 0.6): Box {
  const b = st.box(at, w, d, h);
  st.item(at[1], () => {
    const pen = st.pen;
    st.shadow(b, 0.4, 0.5);
    st.solid(b, tone, { passes: 3 });
    const f = (u: number, v: number): Pt => b.c(u, v, 0);
    // The lid, three panels, and something carved in each: an arch and a round.
    pen.line(f(-0.02, 0.84), f(1.02, 0.84), { passes: 3, w: WIDTH.bold });
    for (let i = 0; i < 3; i++) {
      const u0 = (i + 0.1) / 3;
      const u1 = (i + 0.9) / 3;
      pen.poly([f(u0, 0.76), f(u1, 0.76), f(u1, 0.1), f(u0, 0.1)], true, { passes: 2, w: WIDTH.fine });
      pen.curve([f(u0 + 0.03, 0.14), f(u0 + 0.05, 0.56), f((u0 + u1) / 2, 0.72), f(u1 - 0.05, 0.56), f(u1 - 0.03, 0.14)], false, { passes: 2, w: WIDTH.fine });
      const m = f((u0 + u1) / 2, 0.38);
      const rr = Math.abs(f(u1, 0)[0] - f(u0, 0)[0]) * 0.16;
      pen.curve(oval(m[0], m[1], rr, rr, 8), true, { passes: 2, w: WIDTH.fine });
      pen.specks(m[0], m[1], rr * 0.3, 3, { w: WIDTH.bold });
    }
    pen.line(f(0, 0.04), f(1, 0.04), { passes: 2, w: WIDTH.bold });
  });
  return b;
}

/** A strip (plank, rail, beam) between two page points, cleared, shaded and outlined. */
export function plank(st: Stage, a: Pt, b: Pt, w0: number, w1: number, tone: number, angle = -70): Pt[] {
  const s = strip(a, b, w0, w1);
  st.clear(s);
  st.face(s, tone, { angle, passes: 2 });
  return s;
}
