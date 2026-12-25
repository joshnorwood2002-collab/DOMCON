// Portrait cards drawn by code, in the manner of the owner's sketchbook heads:
// frontal, three-quarter or profile; long-necked, heavy-browed; almond eyes
// under dark lids; a long nose with the nostrils insisted on; a closed mouth;
// hair as a scribbled mass. Every value of every key in LOOK.md's table does
// something that can be seen. A person's own proportions come from the
// character id, so the same person is always the same face.
//
// A card is 300 by 400. K., when the owner's drawing of him is absent, is a
// hatched bust with no face.
//
// The protagonist a player makes is drawn here too, with a face. The cast's
// faces differ only in their outline and a few lengths; a protagonist's
// differs further (the weight of the brow, the fullness of the mouth, the
// size of the eyes, the breadth of the nose and jaw), so that a sheet of them
// holds soft faces and hard ones, and anybody can find their own.

import type { Look } from '../contracts.ts';
import { LOOK_DEFAULTS, LOOK_VOCABULARY } from './catalogue.ts';
import type { Ink, LineStyle, Pt } from './pen.ts';
import { Pen, WIDTH, dist, grow, inside, lerp, makeRng, mix, oval, rect, smooth, strip } from './pen.ts';

export const CARD_W = 300;
export const CARD_H = 400;

type XY = readonly [number, number];
/** A point of the head's outline, with the part of the head it belongs to. */
type Rim = readonly [number, number, 'skull' | 'brow' | 'cheek' | 'jaw' | 'chin' | 'nose' | 'lip'];

// The outline of the head, in units of half the face's width, from the crown down the face side and back up the other.
// A turned head faces the LEFT of the card (and is mirrored for some people).
const FRONT: readonly Rim[] = [
  [0, -1.58, 'skull'], [-0.5, -1.5, 'skull'], [-0.88, -1.12, 'skull'], [-1.0, -0.5, 'brow'], [-0.98, 0.05, 'cheek'], [-0.9, 0.6, 'cheek'], [-0.72, 1.15, 'jaw'], [-0.4, 1.58, 'chin'],
  [0, 1.74, 'chin'], [0.4, 1.58, 'chin'], [0.72, 1.15, 'jaw'], [0.9, 0.6, 'cheek'], [0.98, 0.05, 'cheek'], [1.0, -0.5, 'brow'], [0.88, -1.12, 'skull'], [0.5, -1.5, 'skull'],
];
const THREE_QUARTER: readonly Rim[] = [
  [0.1, -1.6, 'skull'], [-0.45, -1.5, 'skull'], [-0.82, -1.1, 'skull'], [-0.92, -0.5, 'brow'], [-0.8, -0.04, 'cheek'], [-0.84, 0.5, 'cheek'], [-0.64, 1.1, 'jaw'], [-0.44, 1.58, 'chin'],
  [-0.12, 1.76, 'chin'], [0.3, 1.5, 'jaw'], [0.62, 1.05, 'jaw'], [0.82, 0.5, 'skull'], [1.08, 0.0, 'skull'], [1.2, -0.6, 'skull'], [1.08, -1.15, 'skull'], [0.65, -1.52, 'skull'],
];
const PROFILE: readonly Rim[] = [
  [0.25, -1.6, 'skull'], [-0.35, -1.5, 'skull'], [-0.78, -1.05, 'skull'], [-0.88, -0.58, 'brow'], [-0.96, -0.38, 'brow'], [-0.82, -0.16, 'nose'], [-1.02, 0.3, 'nose'], [-1.24, 0.6, 'nose'],
  [-0.93, 0.74, 'nose'], [-0.99, 0.92, 'lip'], [-0.85, 1.02, 'lip'], [-0.95, 1.14, 'lip'], [-0.8, 1.3, 'chin'], [-0.87, 1.55, 'chin'], [-0.6, 1.74, 'chin'], [0.0, 1.45, 'jaw'],
  [0.42, 1.05, 'jaw'], [0.52, 0.5, 'skull'], [0.95, 0.3, 'skull'], [1.25, -0.3, 'skull'], [1.2, -0.9, 'skull'], [0.85, -1.4, 'skull'],
];

/** The look with every key filled in, and anything the vocabulary does not know left out. */
function fill(look: Look): Record<string, string> {
  const out: Record<string, string> = { ...LOOK_DEFAULTS };
  for (const [key, value] of Object.entries(look)) {
    // Own keys only: a look may come from a player, and "constructor" is not a key of the vocabulary.
    if (Object.hasOwn(LOOK_VOCABULARY, key) && LOOK_VOCABULARY[key]?.includes(value)) out[key] = value;
  }
  return out;
}

/**
 * What tells one drawn face from another beyond its outline. For the cast
 * every one of these is 1 (a multiplier) or 0 (something added), which
 * leaves their faces exactly as they were first drawn.
 */
interface Features {
  /** The weight of the brows. */
  brow: number;
  /** How far the brows arch, added. */
  arch: number;
  /** The fullness of the lips. */
  lip: number;
  /** The size of the eyes. */
  eye: number;
  /** The breadth of the nose. */
  nose: number;
  /** The length of the nose, added. */
  noseLen: number;
  /** The breadth of the jaw, and of the chin under it. */
  jaw: number;
  chin: number;
  /** The breadth of the face at the cheekbones. */
  cheek: number;
  /** The length of the chin, added. */
  long: number;
  /** The breadth of the neck. */
  neck: number;
  /** A soft face: lashes at the corners of the eyes, and no shadow hatched onto the chin. */
  soft: boolean;
}

const SETTLED: Features = { brow: 1, arch: 0, lip: 1, eye: 1, nose: 1, noseLen: 0, jaw: 1, chin: 1, cheek: 1, long: 0, neck: 1, soft: false };

/** The features a face word chooses: the same word, the same face. */
function featuresOf(word: string): Features {
  const f = makeRng('face/' + word);
  // One draw leans the whole face soft or hard; the rest wander from it, so that the parts of a face agree more often than not.
  const hard = f.range(-1, 1);
  const lean = (soft: number, heavy: number, loose: number): number => lerp(soft, heavy, clamp01((hard + 1) / 2 + f.range(-loose, loose)));
  return {
    brow: lean(0.42, 1.3, 0.3),
    arch: lean(0.05, -0.015, 0.35),
    lip: lean(1.55, 0.8, 0.4),
    eye: lean(1.2, 0.94, 0.4),
    nose: lean(0.78, 1.16, 0.35),
    noseLen: f.range(-0.06, 0.05),
    jaw: lean(0.88, 1.08, 0.3),
    chin: lean(0.8, 1.14, 0.35),
    cheek: f.range(0.97, 1.05),
    long: f.range(-0.08, 0.07),
    neck: lean(0.8, 1.06, 0.2),
    soft: hard < -0.2,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** The kinds of hair that are drawn by drawNewHair: those a protagonist brought with them. */
const NEW_HAIR: ReadonlySet<string> = new Set(['curls', 'tousled', 'bob', 'plait', 'quiff']);

/**
 * A portrait card for a character, drawn from the look. `varied` gives the
 * face the wider range of features a protagonist's has; the cast is drawn
 * without it.
 */
export function drawHead(character: string, look: Look, faceless = false, varied = false): string {
  const L = fill(look);
  const build = L['build'] as string;
  const age = L['age'] as string;
  const turn = L['turn'] as string;
  const hair = L['hair'] as string;
  const beard = L['face'] as string;
  const hat = L['head'] as string;
  const dress = L['dress'] as string;
  const prop = L['prop'] as string;
  const pose = L['pose'] as string;
  const skin = L['skin'] as string;
  const ground = L['ground'] as string;
  const medium = L['medium'] as string;
  const eyes = L['eyes'] as string;
  const extra = L['extra'] as string;
  const ft: Features = varied ? featuresOf(character) : SETTLED;

  // The person: proportions that belong to the id and to nothing else.
  const who = makeRng('person/' + character);
  const jawW = who.range(-0.12, 0.13);
  const chinL = who.range(-0.08, 0.14) + ft.long;
  const eyeGap = who.range(-0.03, 0.04);
  const noseL = who.range(-0.05, 0.08) + ft.noseLen;
  const mouthW = who.range(0.3, 0.4);
  const browTilt = who.range(-0.02, 0.07);
  const hairLine = who.range(-0.06, 0.06);
  const flip = who.chance(0.35) ? -1 : 1;
  const blue = who.chance(0.22);

  const pencil = medium === 'pencil';
  const colour = medium === 'colour';
  // A head in red ballpoint is red throughout; the second pen is kept for its darkest places.
  const redPen = medium === 'red';
  const ink: Ink = pencil ? 'graphite' : redPen ? 'red' : blue ? 'blueBlack' : 'ink';
  const staring = eyes === 'staring';
  const hollow = eyes === 'hollow';
  const earsHidden = hair === 'long' || hair === 'bob' || hat === 'shawl' || hat === 'kerchief' || hat === 'hood' || hat === 'coif';
  const pen = new Pen('head/' + character, { unit: pencil ? 0.72 : 0.82, ink });
  const r = pen.rnd;
  pen.rule(36, 30, 0, CARD_W, CARD_H);

  // ---- where the head is on the card.
  const hw = (build === 'small' ? 59 : build === 'stout' ? 72 : build === 'slight' ? 64 : 68) * (age === 'young' ? 0.98 : 1);
  const profile = turn === 'profile';
  const quarter = turn === 'three_quarter';
  let cx = 150 + (profile ? 16 : quarter ? 7 : 0) * flip;
  let cy = 170 + (build === 'tall' ? -12 : build === 'small' ? 24 : build === 'bent' ? 18 : 0);
  let tilt = build === 'bent' ? 0.07 * flip : 0;
  if (pose === 'sitting') cy += 16;
  if (pose === 'bowed') cy += 16;
  if (pose === 'kneeling') cy += 46;
  if (pose === 'leaning') {
    tilt += 0.2;
    cx += 16;
  }
  if (pose === 'carrying') {
    tilt -= 0.12;
    cx -= 14;
  }
  if (hat === 'top_hat') cy += 26;
  else if (hat !== 'bare') cy += 10;
  if (hair === 'bun' && !profile) cy += 8;
  const lying = pose === 'lying';
  const lie = lying ? -0.92 : 0;
  // Everything of the person goes through G, which lays them down when they are lying.
  const G = (p: Pt): Pt => {
    if (!lying) return p;
    const x = p[0] - 150;
    const y = p[1] - 215;
    return [150 + x * Math.cos(lie) - y * Math.sin(lie) + 8, 215 + x * Math.sin(lie) + y * Math.cos(lie) - 4];
  };
  const neckLen = build === 'tall' ? 2.5 : build === 'bent' || pose === 'bowed' ? 2.08 : build === 'stout' ? 2.16 : 2.32;
  /** A place on the head: x and y in half-face-widths from the bridge of the nose. */
  const H = (x: number, y: number): Pt => {
    const X = x * hw * flip;
    const Y = y * hw;
    const py = neckLen * hw;
    const dx = X;
    const dy = Y - py;
    return G([cx + dx * Math.cos(tilt) - dy * Math.sin(tilt), cy + py + dx * Math.sin(tilt) + dy * Math.cos(tilt)]);
  };
  const Hs = (pts: readonly XY[]): Pt[] => pts.map((p) => H(p[0], p[1]));
  const curve = (pts: readonly XY[], style: LineStyle = {}, closed = false): void => pen.curve(Hs(pts), closed, style);

  // ---- the outline of the head.
  const stoutK = build === 'stout' ? 0.16 : build === 'slight' ? -0.1 : build === 'small' ? 0.04 : 0;
  const rim: XY[] = (profile ? PROFILE : quarter ? THREE_QUARTER : FRONT).map(([x, y, part]) => {
    // Nobody's head is quite an egg.
    let px = x + (part === 'nose' || part === 'lip' ? 0 : who.gauss() * 0.022);
    let py = y + (part === 'nose' || part === 'lip' ? 0 : who.gauss() * 0.018);
    const faceSide = x < 0 || (!profile && !quarter);
    if (part === 'jaw') {
      px *= 1 + jawW + stoutK;
      py += profile ? stoutK * 0.5 : 0;
      if (!profile) px *= ft.jaw;
    }
    if (part === 'cheek') {
      px *= 1 + stoutK * 0.55 + (age === 'old' && faceSide ? -0.04 : 0);
      if (!profile) px *= ft.cheek;
    }
    if (part === 'chin') {
      py += chinL + (build === 'stout' ? -0.04 : 0) + (pose === 'bowed' ? -0.12 : 0) + (pose === 'kneeling' ? 0.08 : 0);
      px *= 1 + stoutK * 0.8 + jawW * 0.5;
      if (!profile) px *= ft.chin;
    }
    if (part === 'skull' && pose === 'bowed' && y < -1) py -= 0.1;
    return [px, py] as XY;
  });
  const headShape = smooth(Hs(rim), 3, true);
  // Features sit lower on a bowed head, higher on one that looks up.
  const fy = pose === 'bowed' ? 0.2 : pose === 'kneeling' ? -0.14 : 0;
  /** Where a feature of the full face goes when the head is turned. */
  const fx = (x: number): number => (quarter ? (x < 0 ? x * 0.6 : x * 0.88) - 0.21 : x);
  const F = (x: number, y: number): XY => [fx(x), y + fy];

  // ---- shoulders and neck, on the card.
  const base = H(0, neckLen);
  const by = lying ? 170 + neckLen * hw : base[1];
  const bx = lying ? 150 : base[0];
  const bw = (build === 'stout' ? 1.2 : build === 'slight' ? 0.82 : build === 'small' ? 0.86 : build === 'tall' ? 1.02 : 1) * (profile ? 0.82 : 1);
  const shoulderY = by + (build === 'bent' ? 8 : build === 'slight' ? 34 : 26);
  const rise = pose === 'leaning' ? 14 : pose === 'carrying' ? -16 : 0;
  const S = (x: number, y: number): Pt => (lying ? G([x, y]) : [x, y]);
  const neckW = hw * (build === 'stout' ? 0.82 : build === 'slight' ? 0.54 : 0.66) * (profile ? 0.92 : 1) * ft.neck;
  const nl: Pt = S(bx - neckW, by + 4);
  const nr: Pt = S(bx + neckW, by + 4);
  // On a mirrored head the two sides of the neck have changed places. The cast was drawn before that was allowed
  // for, and keeps the necks it has; a protagonist's neck is joined to the shoulder on its own side.
  const mirrored = varied && flip < 0;
  const na = mirrored ? nr : nl;
  const nb = mirrored ? nl : nr;
  const out = (bare: boolean): number => (bare ? (mirrored ? -2 : 2) : 0);
  const sl: Pt = S(bx - 128 * bw, shoulderY + rise);
  const sr: Pt = S(bx + 128 * bw, shoulderY - rise);
  const torso: Pt[] = [nl, S(bx - 70 * bw, by + 12 + rise * 0.5), sl, S(bx - 150 * bw, 420), S(bx + 150 * bw, 420), sr, S(bx + 70 * bw, by + 12 - rise * 0.5), nr];
  const neckTop0 = profile ? H(-0.3, 1.5) : quarter ? H(-0.4, 1.5) : H(-0.6, 1.3);
  const neckTop1 = profile ? H(0.8, 0.6) : quarter ? H(0.74, 0.9) : H(0.6, 1.3);
  const neck: Pt[] = [neckTop0, neckTop1, [nb[0], nb[1] + 10], [na[0], na[1] + 10]];

  // ---- the ground: drawn first, over the whole card; the person is cleared out of it afterwards with a band of bare paper.
  // It is laid on in overlapping patches, each with its own direction, and runs off the edges of the card.
  const patches: [Pt[], number][] = [
    [[[-6, -6], [190, -6], [150, 240], [60, 406], [-6, 406]], -58],
    [[[120, -6], [306, -6], [306, 270], [210, 300], [150, 120]], -34],
    [[[40, 250], [200, 200], [306, 240], [306, 406], [30, 406]], -76],
  ];
  if (ground === 'hatch') {
    for (const [poly, angle] of patches) {
      pen.scribble(poly, { angle, gap: 4.8, over: 6, w: WIDTH.fine, wob: 1.6 });
      pen.hatch(poly, { angle: angle + 40, gap: 11, len: 120, over: 6, w: WIDTH.fine, skip: 0.2 });
    }
  } else if (ground === 'red') {
    pen.scribble(rect(-6, -6, CARD_W + 12, CARD_H + 12), { ink: 'red', angle: -58, gap: 3.3, w: WIDTH.line, over: 4, wob: 2 });
    for (const [poly, angle] of patches) pen.scribble(poly, { ink: 'red', angle: angle + 44, gap: 6.4, w: WIDTH.fine, over: 14, wob: 2 });
    pen.hatch(rect(-4, -4, CARD_W + 8, 190), { ink: 'maroon', angle: -24, gap: 8, len: 70, skip: 0.3, w: WIDTH.fine, fade: [[150, 0], [150, 190]] });
    pen.hatch(rect(-4, -4, CARD_W + 8, 120), { angle: -70, gap: 11, len: 40, skip: 0.35, w: WIDTH.fine, fade: [[150, 0], [150, 120]] });
  } else if (ground === 'flames') {
    // Plumes of red pencil thrown up and out from behind the head to the corners of the card.
    const from = lying ? G([150, 190]) : ([cx, cy - 10] as Pt);
    const plumes: [number, number, number][] = [[-2.62, 230, 62], [-2.02, 250, 50], [-1.12, 250, 54], [-0.5, 235, 60], [-0.02, 170, 40], [-3.12, 170, 40]];
    for (const [a, len, wide] of plumes) {
      const tip: Pt = [from[0] + Math.cos(a) * len * 1.2, from[1] + Math.sin(a) * len * 1.2];
      const nx = -Math.sin(a);
      const ny = Math.cos(a);
      const root: Pt = [from[0] + Math.cos(a) * 40, from[1] + Math.sin(a) * 40];
      const m0 = mix(root, tip, 0.62);
      const m1 = mix(root, tip, 0.74);
      const plume: Pt[] = [[root[0] + nx * 10, root[1] + ny * 10], [m0[0] + nx * wide, m0[1] + ny * wide], tip, [m1[0] - nx * wide * 0.75, m1[1] - ny * wide * 0.75], [root[0] - nx * 10, root[1] - ny * 10]];
      const deg = (a * 180) / Math.PI;
      pen.scribble(plume, { ink: 'red', angle: deg + 5, gap: 2.7, over: 14, w: WIDTH.line, wob: 2 });
      pen.hatch(plume, { ink: 'red', angle: deg - 10, gap: 5.5, len: 200, over: 12, w: WIDTH.fine });
      if (r.chance(0.6)) pen.hatch(plume, { ink: 'violet', angle: deg + 2, gap: 15, len: 70, w: WIDTH.fine });
    }
    pen.blot(from[0] + 110, from[1] + 36, 13, 'red');
    pen.blot(from[0] - 118, from[1] - 60, 9, 'red');
  } else if (ground === 'violet') {
    // A violet pencil laid flat over the whole card, and gone over again toward the top, where it is darkest.
    pen.scribble(rect(-6, -6, CARD_W + 12, CARD_H + 12), { ink: 'violet', angle: -52, gap: 3.5, w: WIDTH.line, over: 4, wob: 2 });
    for (const [poly, angle] of patches) pen.scribble(poly, { ink: 'violet', angle: angle + 38, gap: 6.8, w: WIDTH.fine, over: 14, wob: 2 });
    pen.hatch(rect(-4, -4, CARD_W + 8, 220), { ink: 'deepViolet', angle: -28, gap: 6, len: 80, skip: 0.3, w: WIDTH.fine, fade: [[150, 0], [150, 220]] });
    pen.hatch(rect(-4, -4, CARD_W + 8, 110), { ink: 'blueBlack', angle: -74, gap: 12, len: 40, skip: 0.35, w: WIDTH.fine, fade: [[150, 0], [150, 110]] });
  }

  // ---- what is behind the person because of how they are placed.
  if (lying) {
    // The pillow, and the edge of the sheet drawn up across the chest.
    const pillow = smooth([[14, 70], [60, 26], [200, 16], [282, 50], [292, 180], [270, 262], [150, 290], [30, 268], [8, 170]], 3, true);
    pen.erase(pillow, 2);
    pen.curve(pillow, true, { passes: 3, wob: 2.6 });
    pen.hatch(pillow, { angle: -34, gap: 7, fade: [[210, 300], [80, 40]] });
    pen.curve([[26, 250], [70, 190], [50, 110]], false, { passes: 2, w: WIDTH.fine });
    pen.curve([[276, 70], [236, 110], [262, 190]], false, { passes: 2, w: WIDTH.fine });
    pen.curve([[40, 60], [80, 70], [110, 44]], false, { passes: 2, w: WIDTH.fine });
  }
  if (pose === 'sitting') {
    // The back of the chair shows over the shoulders.
    for (const x of [bx - 112, bx + 112]) {
      const post = strip([x, shoulderY - 60], [x + (x < bx ? -6 : 6), 400], 13);
      pen.erase(post);
      pen.tone(post, 0.5, { angle: -80 });
      pen.poly(post, true, { passes: 3 });
      pen.curve(oval(x, shoulderY - 66, 9, 9, 8), true, { passes: 3 });
    }
    const rail = rect(bx - 112, shoulderY - 40, 224, 16);
    pen.erase(rail);
    pen.tone(rail, 0.45, { angle: -8 });
    pen.poly(rail, true, { passes: 3 });
  }
  if (pose === 'leaning') {
    // The doorpost leaned against.
    const post = rect(248, 0, 60, 400);
    pen.erase(post);
    pen.tone(post, 0.55, { angle: -84 });
    pen.line([248, 4], [250, 398], { passes: 4, w: WIDTH.bold });
    pen.line([262, 4], [263, 398], { passes: 2 });
  }
  if (pose === 'arms_out') {
    // Both arms flung up and out, off the card.
    for (const side of [-1, 1]) {
      const a: Pt = [bx + side * 104 * bw, shoulderY + 6];
      const b: Pt = [bx + side * 170, shoulderY - 150];
      const arm = strip(a, b, 62, 44);
      pen.erase(arm, 2);
      pen.tone(arm, dressTone(dress) * 0.9, { angle: side > 0 ? -66 : -112 });
      pen.poly(arm, true, { passes: 3 });
      pen.curve([mix(a, b, 0.3), mix(a, b, 0.42), mix(a, b, 0.36)], false, { passes: 2, w: WIDTH.fine });
    }
  }
  if (pose === 'carrying') {
    // A load on the shoulder, and the arm that steadies it.
    const load: Pt[] = [[168, 60], [296, 30], [310, 210], [196, 232]];
    pen.erase(load, 2);
    pen.tone(load, 0.4, { angle: -20 });
    pen.poly(load, true, { passes: 4, w: WIDTH.bold });
    pen.line([190, 120], [300, 96], { passes: 2 });
    pen.line([236, 46], [250, 222], { passes: 2 });
  }

  // ---- long hair and shawls hang behind the neck and over the shoulders.
  const hairInk: Ink = age === 'old' ? 'graphite' : ink;
  const hairGap = (pencil ? 1.5 : 1) * (age === 'old' ? 1.5 : 1);
  if (hair === 'long' && hat !== 'shawl' && hat !== 'hood' && !faceless) {
    const fall: XY[] = profile
      ? [[-0.2, -1.3], [1.0, -1.5], [1.6, -0.6], [1.75, 1.2], [1.5, 2.9], [0.5, 3.0], [0.55, 1.2], [0.2, 0.2]]
      : [[-1.2, -0.9], [-0.7, -1.75], [0.4, -1.85], [1.3, -1.2], [1.65, 0.4], [1.75, 2.2], [1.5, 3.1], [0.7, 3.0], [0.85, 1.6], [-0.75, 1.6], [-0.8, 3.0], [-1.5, 3.1], [-1.75, 2.0], [-1.6, 0.2]];
    const mass = smooth(Hs(fall), 3, true);
    pen.erase(mass, ground === 'none' ? 0 : 5);
    pen.scribble(mass, { ink: hairInk, angle: -80, gap: 2.1 * hairGap, w: WIDTH.line, over: 5, wob: 2 });
    pen.scribble(mass, { ink: hairInk, angle: -38, gap: 2.8 * hairGap, w: WIDTH.line, over: 6, wob: 2 });
    pen.scribble(mass, { ink: hairInk, angle: -118, gap: 3.6 * hairGap, w: WIDTH.fine, over: 6, wob: 2 });
    // Loose ends: small loops at the edge of the mass.
    for (let i = 0; i < 16; i++) {
      const p = mass[r.int(0, mass.length - 1)] as Pt;
      pen.curve(oval(p[0] + r.gauss() * 4, p[1] + r.gauss() * 4, r.range(3, 8), r.range(3, 7), 6, r.range(0, 3)), true, { passes: 1, ink: hairInk, w: WIDTH.fine });
    }
  }

  // ---- the body: cleared out of the ground, then dressed.
  const lights: Pt[][] = [];
  const propAt: Pt = [flip > 0 ? 226 : 74, 320];
  if (prop === 'candle' || prop === 'lamp') lights.push(oval(propAt[0], propAt[1] - 62, 40, 40, 10));
  pen.eraseAll([torso, neck], ground === 'none' ? 0 : 7);
  // What a dress wears in front of the neck (a standing collar, the band of a jumper) waits here until the neck is drawn.
  const late: (() => void)[] = [];
  drawDress(pen, dress, { torso, nl, nr, sl, sr, bx, by, bw, flip, colour, lights, lying, G: S, skinInk: skinInkOf(skin, ink), build, neckW, late });
  // The neck: two long lines, cords, and the shadow of the jaw.
  const bareNeck = dress !== 'overcoat' && dress !== 'cassock' && dress !== 'uniform' && dress !== 'travelling_suit';
  pen.curve([neckTop0, mix(neckTop0, na, 0.5), [na[0] - out(bareNeck), na[1] + 2]], false, { passes: 3 });
  pen.curve([neckTop1, mix(neckTop1, nb, 0.55), [nb[0] + out(bareNeck), nb[1] + 2]], false, { passes: 3 });
  const underJaw: Pt[] = [neckTop0, neckTop1, mix(neckTop1, nb, 0.5), mix(neckTop0, na, 0.42)];
  skinTone(pen, neck, skin, ink, 0.8, []);
  pen.tone(underJaw, pencil ? 0.42 : 0.5, { angle: -64, over: 3 });
  if (age !== 'young') {
    pen.line(mix(neckTop0, neckTop1, 0.35), mix(na, nb, 0.42), { passes: 2, w: WIDTH.fine });
    if (age === 'old') pen.line(mix(neckTop0, neckTop1, 0.6), mix(na, nb, 0.62), { passes: 2, w: WIDTH.fine });
  }
  for (const draw of late) draw();

  // ---- the head.
  pen.erase(headShape, ground === 'none' ? 0 : 10);
  // Ears first, so the head's own line crosses them.
  const ear = (x: number, y: number, side: number, big = 1): void => {
    const e: XY[] = [[x, y - 0.36 * big], [x + side * 0.2 * big, y - 0.42 * big], [x + side * 0.27 * big, y - 0.1 * big], [x + side * 0.2 * big, y + 0.26 * big], [x + side * 0.04, y + 0.4 * big]];
    const shape = Hs(e);
    pen.erase(shape, ground === 'none' ? 0 : 5);
    skinTone(pen, shape, skin, ink, 0.9, []);
    curve(e, { passes: 3 });
    curve([[x + side * 0.06, y - 0.24 * big], [x + side * 0.17 * big, y - 0.22 * big], [x + side * 0.14 * big, y + 0.1 * big], [x + side * 0.05, y + 0.16 * big]], { passes: 2, w: WIDTH.fine });
  };
  const earBig = age === 'old' ? 1.15 : 1;
  if (!profile && !quarter && !earsHidden) {
    ear(-0.98 * (1 + stoutK * 0.5), 0.08 + fy * 0.5, -1, earBig);
    ear(0.98 * (1 + stoutK * 0.5), 0.08 + fy * 0.5, 1, earBig);
  }
  const eyeHoles: Pt[][] = [];
  if (!faceless) {
    if (profile) eyeHoles.push(Hs([[-0.74, -0.13 + fy], [-0.5, -0.24 + fy], [-0.34, -0.12 + fy], [-0.5, -0.04 + fy]]));
    else for (const s of [-1, 1]) {
      const ex = fx(s * (0.46 + eyeGap));
      const w = (quarter && s < 0 ? 0.21 : 0.28) * ft.eye;
      eyeHoles.push(Hs([[ex - w, -0.09 + fy], [ex, (staring ? -0.31 : -0.24) + fy], [ex + w, -0.1 + fy], [ex, (staring ? 0.07 : 0.0) + fy]]));
    }
  }
  // A hollow eye has no white to leave.
  if (hollow) eyeHoles.length = 0;
  skinTone(pen, headShape, skin, ink, faceless ? 1.5 : 1, eyeHoles, [H(0, 0.1 + fy), H(0, 1.0 + fy)]);
  if (colour && skin === 'paper') pen.scribble(headShape, { ink: 'violet', angle: -70, gap: 6, holes: eyeHoles, w: WIDTH.fine });
  // The shadow side of the face: the side away from where it is turned.
  const shade: XY[] = profile
    ? [[-0.1, -0.5], [0.5, 0.4], [0.42, 1.05], [0.0, 1.45], [-0.6, 1.74], [-0.45, 1.2], [-0.2, 0.4]]
    : quarter
      ? [[0.5, -0.9], [1.0, -0.2], [0.82, 0.5], [0.62, 1.05], [0.3, 1.5], [-0.12, 1.76], [0.2, 1.1], [0.42, 0.3]]
      : [[0.62, -0.9], [1.0, -0.5], [0.98, 0.05], [0.9, 0.6], [0.72 * (1 + jawW), 1.15], [0.4, 1.58 + chinL], [0.34, 1.0], [0.6, 0.3]];
  pen.tone(Hs(shade), (pencil ? 0.3 : 0.36) + (age === 'old' ? 0.1 : 0) + (faceless ? 0.25 : 0), { angle: flip > 0 ? -62 : -118, over: 3, holes: eyeHoles });
  if (!faceless) {
    // Modelling: the brow under the hair, the far cheek, the temple. Lighter than the shadow side, and laid another way.
    const browBand: XY[] = profile ? [[-0.8, -1.0], [-0.1, -0.95], [0.0, -0.55], [-0.86, -0.56]] : [F(-0.85, -0.98), F(0.85, -0.98), F(0.9, -0.62), F(-0.9, -0.62)];
    pen.hatch(Hs(browBand), { angle: -28, gap: 3.6, over: 2, w: WIDTH.fine, fade: [H(0, -1.0), H(0, -0.5)] });
    if (!profile) pen.hatch(Hs([F(-0.98, -0.1), F(-0.66, 0.1), F(-0.56, 0.9), F(-0.74, 1.12), F(-0.9, 0.6)]), { angle: -112, gap: 3.4, over: 2, w: WIDTH.fine });
    if (!ft.soft) pen.hatch(Hs(profile ? [[-0.72, 1.24], [-0.4, 1.2], [-0.3, 1.6], [-0.7, 1.7]] : [F(-0.3, 1.36), F(0.34, 1.36), F(0.3, 1.66 + chinL), F(-0.26, 1.66 + chinL)]), { angle: -70, gap: 3.2, over: 2, w: WIDTH.fine });
  }
  if (age === 'old' && !faceless) {
    // Hollow cheeks and a lined brow.
    const hollow: XY[] = profile ? [[-0.6, 0.4], [-0.2, 0.3], [-0.1, 0.9], [-0.55, 1.1]] : [F(-0.85, 0.3), F(-0.45, 0.45), F(-0.5, 1.0), F(-0.75, 0.9)];
    pen.hatch(Hs(hollow), { angle: -72, gap: 3.4, over: 2 });
    for (let i = 0; i < 3; i++) {
      const y = -0.62 - i * 0.14 + fy * 0.6;
      curve(profile ? [[-0.84, y], [-0.5, y - 0.04], [-0.2, y]] : [F(-0.6, y), F(-0.2, y - 0.03), F(0.25, y + 0.01), F(0.62, y - 0.02)], { passes: 2, w: WIDTH.fine, wob: 1.2 });
    }
  }
  // The outline, gone over.
  pen.curve(headShape, true, { passes: 4, w: WIDTH.line, wob: 2.3 });
  if (build === 'stout' && !profile) curve([F(-0.5, 1.72 + chinL), F(0, 1.98 + chinL), F(0.5, 1.72 + chinL)], { passes: 2 });
  if (build === 'stout' && profile) curve([[-0.62, 1.8 + chinL], [-0.2, 1.92 + chinL], [0.2, 1.5]], { passes: 2 });

  if (!faceless) {
    if (profile) profileFace();
    else frontFace();
  } else {
    // K.: nothing where the face would be but the pen going over and over it.
    pen.scribble(grow(headShape, -5), { angle: -66, gap: 3.2, w: WIDTH.fine, over: 0 });
    pen.hatch(grow(headShape, -8), { angle: -20, gap: 5.5, w: WIDTH.fine, len: 60 });
  }
  if (!faceless && (skin === 'blue' || skin === 'graphite')) {
    // On a dark face the lights are scratched back in: down the nose, along the lid, on the lip and the cheekbone.
    const tipY = 0.62 + noseL + fy;
    const light = { ink: 'paper' as Ink, passes: 2, w: WIDTH.line, wob: 0.8, over: 0 };
    if (profile) {
      curve([[-0.86, -0.1 + fy], [-1.04, 0.3 + fy], [-1.18, 0.56 + fy]], light);
      curve([[-0.5, 0.3 + fy], [-0.2, 0.5 + fy], [-0.3, 0.8 + fy]], light);
    } else {
      const nx = fx(0) - 0.04 + (quarter ? -0.1 : 0);
      curve([[nx, -0.1 + fy], [nx - 0.02, tipY - 0.3], [nx - 0.04, tipY - 0.02]], light);
      curve([F(-0.2, 1.2 + noseL * 0.6), F(0.2, 1.2 + noseL * 0.6)].map(([x, y]) => [x, y + fy] as XY), light);
      curve([F(-0.5, -0.8 + fy), F(0, -0.86 + fy), F(0.3, -0.8 + fy)], { ...light, passes: 1 });
    }
  }
  if (quarter && !earsHidden) ear(0.66, 0.14 + fy * 0.5, 1, earBig);
  if (profile && !earsHidden) ear(0.24, 0.14 + fy * 0.5, 1, earBig * 1.05);

  if (!faceless && extra === 'stripes') drawStripes();
  if (!faceless && extra === 'spectacles') drawSpectacles();
  drawBeard();
  drawHair();
  drawHat();
  if (extra === 'earring' && hat !== 'hood' && hat !== 'shawl') drawEarring();
  drawProp();

  // The accidents of the page.
  const acc = makeRng('page/' + character);
  if (acc.chance(0.45) || colour) pen.blot(acc.chance(0.5) ? acc.range(14, 40) : acc.range(260, 288), acc.range(60, 340), acc.range(4, 9));
  if (pencil) pen.smudge(acc.range(80, 220), acc.range(250, 360), 34);
  return pen.svg(CARD_W, CARD_H);

  // ================================================================ the face

  function eye(ex: number, ey: number, w: number, s: number, far: boolean): void {
    const young = age === 'young' ? 1.1 : 1;
    const h = 0.13 * young * ft.eye * (staring ? 1.5 : 1);
    const closed = pose === 'bowed';
    const upper: XY[] = [[ex - w, ey + 0.03], [ex - w * 0.45, ey - h], [ex + w * 0.3, ey - h * 1.02], [ex + w, ey + 0.02]];
    if (closed) {
      curve([[ex - w, ey - 0.02], [ex, ey + 0.07], [ex + w, ey - 0.01]], { passes: 4, w: WIDTH.bold });
      curve(upper, { passes: 2, w: WIDTH.fine });
      return;
    }
    if (hollow) {
      // The whole socket blacked in from the lid to the cheek, and one speck of paper left for the eye to look out of.
      const dark: Ink = redPen ? 'blueBlack' : ink;
      const socket = smooth(Hs([[ex - w * 1.22, ey + 0.02], [ex - w * 0.5, ey - h * 1.3], [ex + w * 0.4, ey - h * 1.35], [ex + w * 1.22, ey], [ex + w * 0.5, ey + h * 1.15], [ex - w * 0.4, ey + h * 1.2]]), 3, true);
      pen.hatch(Hs([[ex - w * 1.5, ey - h * 1.9], [ex + w * 1.5, ey - h * 1.9], [ex + w * 1.35, ey + h * 2.6], [ex - w * 1.35, ey + h * 2.6]]), { gap: pencil ? 2.8 : 2.2, angle: -62, over: 2 });
      pen.scribble(socket, { ink: dark, gap: 1.1, angle: -28, w: WIDTH.line, over: 1 });
      pen.scribble(socket, { ink: dark, gap: 1.5, angle: -104, w: WIDTH.line, over: 1 });
      pen.curve(socket, true, { ink: dark, passes: 3, w: WIDTH.bold, wob: 1.2 });
      const glint = H(ex + (far ? -0.03 : 0.04), ey - 0.02);
      pen.specks(glint[0], glint[1], 0.5, 3, { ink: 'paper', w: WIDTH.bold });
      return;
    }
    // The lid: dark, gone over until it is nearly a bar.
    curve(upper, { passes: 5, w: WIDTH.bold, wob: 1.3 });
    curve([[ex - w * 1.08, ey + 0.05], [ex - w * 0.5, ey - h * 0.92], [ex + w * 0.3, ey - h * 0.9], [ex + w * 1.1, ey + 0.05]], { passes: 2, w: WIDTH.line, wob: 1.3 });
    curve([[ex - w * 0.95, ey - h * 0.9 - 0.02], [ex, ey - h - 0.09], [ex + w * 0.95, ey - h * 0.7]], { passes: 2, w: WIDTH.fine });
    curve([[ex - w, ey + 0.03], [ex - w * 0.2, ey + h * 0.85], [ex + w, ey + 0.02]], { passes: 2, w: WIDTH.fine });
    if (ft.soft && !far) {
      // Lashes: the lid carried out past the corner of the eye and flicked up.
      for (const [k, up] of [[0.72, 0.09], [0.9, 0.11], [1.04, 0.1]] as const) {
        curve([[ex + s * w * k, ey - h * (1.1 - k) * 0.9 + 0.01], [ex + s * w * (k + 0.16), ey - h * (1.1 - k) * 0.9 - up]], { passes: 2, w: WIDTH.line, wob: 0.5, over: 0 });
      }
    }
    if (staring) {
      // Held open: the iris a ring inside a ring with white all round it, the lower lid as firm as the upper, and the creases an open eye makes.
      const ring = 0.1 * young * ft.eye;
      const gazeX = ex + (quarter || far ? -0.03 : 0);
      pen.curve(Hs(oval(gazeX, ey - 0.01, ring, ring, 10)), true, { passes: 3, w: WIDTH.line, wob: 0.6 });
      pen.curve(Hs(oval(gazeX, ey - 0.01, ring * 0.52, ring * 0.52, 8)), true, { passes: 2, w: WIDTH.fine, wob: 0.4 });
      const dot = H(gazeX, ey - 0.01);
      pen.specks(dot[0], dot[1], 0.6, 6, { w: WIDTH.heavy });
      curve([[ex - w, ey + 0.03], [ex - w * 0.2, ey + h * 0.88], [ex + w, ey + 0.02]], { passes: 3, w: WIDTH.line, wob: 1.1 });
      curve([[ex - w * 1.2, ey + 0.04], [ex, ey + h * 1.5], [ex + w * 1.2, ey + 0.02]], { passes: 2, w: WIDTH.fine });
      curve([[ex - w * 1.15, ey - 0.03], [ex, ey - h * 1.5], [ex + w * 1.15, ey - 0.04]], { passes: 2, w: WIDTH.fine });
      pen.hatch(Hs([[ex - w, ey + h * 1.1], [ex + w, ey + h * 1.1], [ex + w * 0.7, ey + h * 1.9], [ex - w * 0.7, ey + h * 1.9]]), { gap: pencil ? 3.2 : 2.8, angle: -38, over: 1.5 });
      return;
    }
    // The iris hangs from the lid; the stare comes from leaving white all round the pupil.
    const gaze = quarter || far ? -0.03 : 0;
    const ix = ex + gaze;
    const iy = ey - 0.02 + (pose === 'kneeling' ? -0.035 : 0);
    const ir = 0.112 * young;
    const iris = Hs(oval(ix, iy, ir, ir, 9).map((p) => [p[0], p[1]] as XY));
    pen.curve(iris, true, { passes: 3, w: WIDTH.line, wob: 0.7 });
    pen.hatch(iris, { gap: 1.6, angle: -40, w: WIDTH.fine, over: 0 });
    const pupil = H(ix, iy);
    pen.specks(pupil[0], pupil[1], 1, 8, { w: WIDTH.heavy });
    // The socket, hatched from the brow down into the inner corner.
    const inner = -s;
    const socket: XY[] = [[ex + inner * w * 1.1, ey - 0.2], [ex - inner * w * 0.2, ey - h - 0.1], [ex + inner * w * 0.6, ey + 0.03], [ex + inner * w * 1.15, ey + 0.22]];
    pen.hatch(Hs(socket), { gap: pencil ? 2.4 : 1.8, angle: -64, over: 2 });
    // And the dark under the eye, which is what makes these faces look unslept.
    pen.hatch(Hs([[ex - w, ey + 0.06], [ex + w, ey + 0.05], [ex + w * 0.7, ey + 0.2], [ex - w * 0.7, ey + 0.21]]), { gap: pencil ? 3 : 2.5, angle: -38, over: 1.5 });
    if (age !== 'young') curve([[ex - w * 0.8, ey + 0.16], [ex, ey + 0.24], [ex + w * 0.8, ey + 0.15]], { passes: age === 'old' ? 3 : 1, w: WIDTH.fine });
    if (age === 'old') curve([[ex - w * 0.7, ey + 0.26], [ex, ey + 0.34], [ex + w * 0.6, ey + 0.25]], { passes: 2, w: WIDTH.fine });
  }

  function browAt(pts: readonly XY[], heavy: number): void {
    // A heavy brow: a lens of scribble with its top edge insisted on.
    const top = Hs(pts);
    const under = Hs(pts.map(([x, y], i) => [x, y + (i === 0 || i === pts.length - 1 ? 0.02 : 0.09 * heavy * ft.brow)] as XY));
    const lens = [...top, ...under.reverse()];
    pen.scribble(lens, { angle: -72, gap: pencil ? 1.9 : 1.4, w: WIDTH.line, over: 2, ink: age === 'old' ? hairInk : ink });
    pen.curve(top, false, { passes: 3, w: WIDTH.bold, wob: 1.2 });
  }

  function mouthAt(mx: number, my: number, w: number, profileMouth: boolean): void {
    const lipInk: Ink = colour ? 'maroon' : ink;
    if (profileMouth) {
      curve([[-0.86, my], [-0.6, my - 0.02], [-0.47, my + 0.06]], { passes: 4, w: WIDTH.bold });
      pen.hatch(Hs([[-0.99, 0.92 + fy], [-0.6, my - 0.04], [-0.6, my + 0.06], [-0.95, 1.14 + fy], [-0.85, my]]), { ink: lipInk, gap: colour ? 1.5 : 2.4, angle: -30 });
      curve([[-0.47, my - 0.02], [-0.42, my + 0.12]], { passes: 2, w: WIDTH.fine });
      return;
    }
    const stern = 0.03;
    const line: XY[] = [[mx - w, my + stern], [mx - w * 0.4, my + 0.035], [mx, my], [mx + w * 0.4, my + 0.035], [mx + w, my + stern]];
    const upper: XY[] = [[mx - w, my + stern], [mx - w * 0.28, my - 0.1 * ft.lip], [mx, my - 0.06 * ft.lip], [mx + w * 0.28, my - 0.1 * ft.lip], [mx + w, my + stern]];
    const lower: XY[] = [[mx - w * 0.82, my + 0.05], [mx - w * 0.3, my + 0.15 * ft.lip], [mx + w * 0.3, my + 0.15 * ft.lip], [mx + w * 0.82, my + 0.05]];
    pen.hatch(Hs([...upper, ...[...line].reverse()]), { ink: lipInk, gap: colour ? 1.3 : 2.2, angle: -50, over: 1 });
    pen.hatch(Hs([...line, ...[...lower].reverse()]), { ink: lipInk, gap: colour ? 1.5 : 3, angle: -50, over: 1 });
    if (colour) pen.hatch(Hs([...upper, ...[...lower].reverse()]), { ink: 'maroon', gap: 1.8, angle: 20, over: 1 });
    curve(upper, { passes: 2, w: WIDTH.fine });
    curve(lower, { passes: 2, w: WIDTH.fine });
    curve(line, { passes: 4, w: WIDTH.bold, wob: 1.1 });
    // The corners, turned down; the hollow under the lip.
    curve([[mx - w, my + stern], [mx - w - 0.04, my + 0.1]], { passes: 2, w: WIDTH.fine });
    curve([[mx + w, my + stern], [mx + w + 0.04, my + 0.1]], { passes: 2, w: WIDTH.fine });
    if (!ft.soft) pen.hatch(Hs([[mx - w * 0.5, my + 0.2], [mx + w * 0.5, my + 0.2], [mx + w * 0.3, my + 0.32], [mx - w * 0.3, my + 0.32]]), { gap: 2.6, angle: -60, over: 1 });
  }

  function frontFace(): void {
    const ey = -0.12 + fy;
    if (eyes === 'shadowed') {
      // A band of shadow from temple to temple, laid level, with the eyes left looking out of it.
      const band = Hs([[fx(-0.97), ey - 0.3], [fx(-0.3), ey - 0.37], [fx(0.3), ey - 0.37], [fx(0.97), ey - 0.3], [fx(0.95), ey + 0.27], [fx(0.3), ey + 0.21], [fx(-0.3), ey + 0.21], [fx(-0.95), ey + 0.27]]);
      pen.hatch(band, { angle: -6, gap: pencil ? 2.2 : 1.7, holes: eyeHoles, over: 1.5, len: 60 });
      pen.hatch(band, { angle: -60, gap: 2.6, holes: eyeHoles, over: 1.5 });
      pen.hatch(band, { angle: -112, gap: 4, holes: eyeHoles, over: 1, w: WIDTH.fine });
    }
    for (const s of [-1, 1]) {
      const far = quarter && s < 0;
      const ex = fx(s * (0.46 + eyeGap));
      const w = (far ? 0.21 : 0.28) * ft.eye;
      eye(ex, ey, w, s, far);
      const b0 = fx(s * 0.13);
      const b1 = fx(s * 0.5);
      const b2 = fx(s * 0.84);
      browAt([[b0, ey - 0.2 + browTilt], [b1, ey - 0.32 - ft.arch], [b2, ey - 0.2 - browTilt * 0.5]], 1 + (age === 'old' ? 0.3 : 0));
    }
    // The nose: long, the shadow side gone over, the nostrils insisted on.
    const tipY = 0.62 + noseL + fy;
    const nx = fx(0);
    const lead = quarter ? -0.2 : 0;
    const shadowSide = 1;
    const nw = ft.nose;
    curve([[fx(shadowSide * 0.13), ey - 0.14], [nx + shadowSide * 0.1 * nw + lead * 0.3, lerp(ey, tipY, 0.55)], [nx + shadowSide * 0.2 * nw + lead * 0.5, tipY - 0.07]], { passes: 3, w: WIDTH.line });
    if (quarter) {
      // Turned, the nose shows its profile on the far side.
      curve([[fx(-0.13), ey - 0.16], [nx - 0.14, lerp(ey, tipY, 0.5)], [nx - 0.3, tipY - 0.04], [nx - 0.22, tipY + 0.1], [nx - 0.04, tipY + 0.1]], { passes: 3, w: WIDTH.line });
    } else curve([[fx(-0.12), ey - 0.1], [nx - 0.1 * nw, lerp(ey, tipY, 0.55)], [nx - 0.19 * nw, tipY - 0.07]], { passes: 2, w: WIDTH.fine });
    const ball: XY[] = [[nx - 0.2 * nw + lead, tipY - 0.07], [nx - 0.27 * nw + lead, tipY + 0.06], [nx - 0.12 * nw + lead * 0.8, tipY + 0.13], [nx + lead * 0.6, tipY + 0.1], [nx + 0.13 * nw, tipY + 0.14], [nx + 0.28 * nw, tipY + 0.05], [nx + 0.2 * nw, tipY - 0.08]];
    curve(ball, { passes: 3, w: WIDTH.line });
    for (const s of quarter ? [1, -0.4] : [-1, 1]) {
      const n = Hs(oval(nx + s * 0.13 * nw + lead * 0.5, tipY + 0.07, 0.065, 0.04, 7).map((p) => [p[0], p[1]] as XY));
      pen.scribble(n, { gap: 1, angle: -20, w: WIDTH.line, over: 0.5 });
      pen.curve(n, true, { passes: 2, w: WIDTH.line, wob: 0.6 });
    }
    pen.hatch(Hs([[nx + 0.1, ey + 0.05], [nx + 0.3, lerp(ey, tipY, 0.6)], [nx + 0.34, tipY + 0.08], [nx + 0.16, tipY - 0.05]]), { gap: 2.3, angle: -66, over: 2 });
    // From the nose to the mouth.
    const my = 1.02 + noseL * 0.6 + fy;
    curve([[nx - 0.05 + lead * 0.4, tipY + 0.16], [nx - 0.06 + lead * 0.3, my - 0.12]], { passes: 1, w: WIDTH.fine });
    curve([[nx + 0.06 + lead * 0.4, tipY + 0.16], [nx + 0.06 + lead * 0.3, my - 0.12]], { passes: 1, w: WIDTH.fine });
    // How much narrower than the pattern this face is at the jaw: on a turned head the far cheek has that much less room.
    const room = varied && quarter ? Math.min(1, ft.jaw * (1 + jawW + stoutK)) : 1;
    if (age !== 'young') {
      // The cast's far fold was drawn where a full face has it, and stays there; a protagonist's keeps inside the cheek.
      if (varied && quarter) curve([[nx - 0.3, tipY - 0.02], [nx - 0.42 * room, my - 0.2], [nx - 0.38 * room, my + 0.08]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
      else curve([[nx - 0.3 + lead, tipY], [nx - 0.46 + lead, my - 0.2], [nx - 0.5 + lead * 0.6, my + 0.1]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
      curve([[nx + 0.3, tipY], [nx + 0.48, my - 0.2], [nx + 0.52, my + 0.1]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
    }
    mouthAt(nx + lead * 0.25, my, mouthW * (quarter ? 0.86 : 1) * Math.max(0.82, room), false);
    curve([[nx - 0.2 + lead * 0.2, my + 0.42], [nx + lead * 0.2, my + 0.36], [nx + 0.2 + lead * 0.2, my + 0.42]], { passes: 2, w: WIDTH.fine });
    if (colour && skin !== 'paper') pen.hatch(Hs([[nx - 0.1 + lead * 0.3, ey], [nx + 0.12 + lead * 0.3, ey], [nx + 0.14 + lead * 0.6, tipY], [nx - 0.14 + lead * 0.6, tipY]]), { ink: 'maroon', gap: 2.2, angle: -84, w: WIDTH.fine });
    if (colour && skin === 'paper') {
      // A red pencil dragged down the cheeks.
      pen.hatch(Hs([F(0.45, 0.2), F(0.85, 0.25), F(0.7, 0.95), F(0.42, 0.8)]), { ink: 'red', gap: 3.4, angle: -70, w: WIDTH.fine });
      pen.hatch(Hs([F(-0.85, 0.25), F(-0.5, 0.2), F(-0.45, 0.8), F(-0.7, 0.9)]), { ink: 'red', gap: 4.4, angle: -70, w: WIDTH.fine });
    }
  }

  function profileFace(): void {
    const ey = -0.13 + fy;
    if (eyes === 'shadowed') {
      const band = Hs([[-0.9, ey - 0.3], [-0.2, ey - 0.35], [0.14, ey - 0.12], [0.12, ey + 0.2], [-0.3, ey + 0.25], [-0.84, ey + 0.2]]);
      pen.hatch(band, { angle: -6, gap: pencil ? 2.2 : 1.7, holes: eyeHoles, over: 1.5, len: 60 });
      pen.hatch(band, { angle: -60, gap: 2.6, holes: eyeHoles, over: 1.5 });
    }
    // One eye, seen from the side: a wedge under a heavy lid.
    if (hollow && pose !== 'bowed') {
      const dark: Ink = redPen ? 'blueBlack' : ink;
      const socket = smooth(Hs([[-0.81, ey + 0.01], [-0.58, ey - 0.18], [-0.29, ey - 0.02], [-0.5, ey + 0.14]]), 3, true);
      pen.scribble(socket, { ink: dark, gap: 1.1, angle: -28, w: WIDTH.line, over: 1 });
      pen.scribble(socket, { ink: dark, gap: 1.5, angle: -104, w: WIDTH.line, over: 1 });
      pen.curve(socket, true, { ink: dark, passes: 3, w: WIDTH.bold, wob: 1.2 });
      const glint = H(-0.62, ey - 0.02);
      pen.specks(glint[0], glint[1], 0.5, 3, { ink: 'paper', w: WIDTH.bold });
    } else if (staring && pose !== 'bowed') {
      curve([[-0.78, ey + 0.01], [-0.56, ey - 0.2], [-0.31, ey + 0.01]], { passes: 4, w: WIDTH.bold });
      curve([[-0.76, ey + 0.02], [-0.55, ey + 0.15], [-0.34, ey + 0.02]], { passes: 3, w: WIDTH.line });
      pen.curve(Hs(oval(-0.61, ey - 0.02, 0.07, 0.1, 9)), true, { passes: 3, w: WIDTH.line, wob: 0.6 });
      pen.curve(Hs(oval(-0.62, ey - 0.02, 0.035, 0.05, 7)), true, { passes: 2, w: WIDTH.fine, wob: 0.4 });
      const dot = H(-0.62, ey - 0.02);
      pen.specks(dot[0], dot[1], 0.6, 5, { w: WIDTH.heavy });
      curve([[-0.8, ey + 0.05], [-0.55, ey + 0.24], [-0.3, ey + 0.05]], { passes: 2, w: WIDTH.fine });
    } else {
      curve([[-0.76, ey + 0.01], [-0.56, ey - 0.12], [-0.33, ey + 0.01]], { passes: 4, w: WIDTH.bold });
      curve([[-0.74, ey + 0.02], [-0.55, ey + 0.09], [-0.36, ey + 0.02]], { passes: 2, w: WIDTH.fine });
      if (pose !== 'bowed') {
        const iris = Hs(oval(-0.62, ey - 0.01, 0.06, 0.085, 8).map((p) => [p[0], p[1]] as XY));
        pen.scribble(iris, { gap: 1, w: WIDTH.line, over: 0.4 });
        pen.curve(iris, true, { passes: 2, wob: 0.6 });
      }
    }
    curve([[-0.74, ey - 0.12], [-0.52, ey - 0.22], [-0.3, ey - 0.1]], { passes: 2, w: WIDTH.fine });
    pen.hatch(Hs([[-0.8, ey - 0.2], [-0.34, ey - 0.26], [-0.24, ey + 0.14], [-0.62, ey + 0.2]]), { gap: 2.2, angle: -60, over: 2 });
    browAt([[-0.94, ey - 0.26 + browTilt], [-0.6, ey - 0.36], [-0.24, ey - 0.24]], 1.1);
    if (age !== 'young') curve([[-0.66, ey + 0.16], [-0.46, ey + 0.22], [-0.3, ey + 0.14]], { passes: 2, w: WIDTH.fine });
    // The wing of the nose and the nostril.
    curve([[-0.9, 0.48 + fy], [-0.76, 0.56 + fy], [-0.78, 0.72 + fy], [-0.9, 0.76 + fy]], { passes: 3 });
    const n = Hs(oval(-0.97, 0.7 + fy, 0.075, 0.04, 7, 0.3).map((p) => [p[0], p[1]] as XY));
    pen.scribble(n, { gap: 1, w: WIDTH.line, over: 0.5 });
    pen.curve(n, true, { passes: 2, wob: 0.6 });
    if (age !== 'young') curve([[-0.74, 0.7 + fy], [-0.58, 0.95 + fy], [-0.56, 1.2 + fy]], { passes: 2, w: WIDTH.fine });
    mouthAt(0, 1.02 + fy, 0, true);
    // The line of the jaw back to the ear.
    curve([[-0.5, 1.7 + chinL], [0.0, 1.42], [0.36, 1.0], [0.42, 0.5]], { passes: 3 });
    if (colour) pen.hatch(Hs([[-0.6, 0.3], [-0.1, 0.2], [0.1, 0.9], [-0.5, 1.0]]), { ink: 'red', gap: 3.6, angle: -62, w: WIDTH.fine });
  }

  // ================================================================ what is worn on the face

  function drawStripes(): void {
    // Red drawn down the brow and down the cheeks under the eyes, in short hard strokes.
    const mark: LineStyle = { ink: 'red', passes: 2, w: WIDTH.heavy, wob: 0.8, over: 1.5 };
    if (profile) {
      for (const [k, x] of [-0.72, -0.54, -0.36].entries()) {
        curve([[x, -0.93 + k * 0.03 + fy], [x + 0.02, -0.52 + fy]], mark);
        curve([[x + 0.12, 0.12 + fy], [x + 0.16, 0.5 + (2 - k) * 0.05 + fy]], mark);
      }
      return;
    }
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = s * (0.25 + k * 0.2);
        curve([F(x, -0.93 + k * 0.03), F(x * 1.03, -0.52)], mark);
        curve([F(x * 1.06 + s * 0.04, 0.13), F(x * 1.1 + s * 0.05, 0.47 + (2 - k) * 0.05)], mark);
      }
    }
  }

  function drawSpectacles(): void {
    // Round wire rims, a bridge over the nose, and the arms going back to the ears.
    const ey = -0.1 + fy;
    const wire: LineStyle = { ink: redPen ? 'blueBlack' : ink, passes: 3, w: WIDTH.line, wob: 0.9, over: 1 };
    const arm: LineStyle = { ...wire, passes: 2 };
    if (profile) {
      pen.curve(Hs(oval(-0.63, ey, 0.13, 0.28, 10)), true, wire);
      curve([[-0.74, ey - 0.12], [-0.86, ey - 0.08]], arm);
      curve([[-0.5, ey - 0.07], [-0.1, ey - 0.1], [0.24, ey - 0.02]], arm);
      return;
    }
    const lens: { x: number; rx: number }[] = [];
    for (const s of [-1, 1]) {
      const far = quarter && s < 0;
      const rx = Math.max(far ? 0.25 : 0.33, (far ? 0.21 : 0.28) * ft.eye * 1.16);
      const x = fx(s * (0.46 + eyeGap));
      lens.push({ x, rx });
      pen.curve(Hs(oval(x, ey, rx, 0.31, 12)), true, wire);
      // The glass catches the light.
      curve([[x - rx * 0.55, ey - 0.12], [x - rx * 0.2, ey - 0.23]], { passes: 1, w: WIDTH.fine, over: 0 });
    }
    const [l, n] = lens as [{ x: number; rx: number }, { x: number; rx: number }];
    curve([[l.x + l.rx * 0.94, ey - 0.08], [(l.x + l.rx + n.x - n.rx) / 2, ey - 0.17], [n.x - n.rx * 0.94, ey - 0.08]], wire);
    if (quarter) {
      curve([[n.x + n.rx, ey - 0.05], [0.66, ey + 0.02]], arm);
      curve([[l.x - l.rx, ey - 0.05], [l.x - l.rx - 0.07, ey - 0.03]], arm);
    } else {
      const edge = 0.98 * (1 + stoutK * 0.5);
      curve([[l.x - l.rx, ey - 0.05], [-edge, ey]], arm);
      curve([[n.x + n.rx, ey - 0.05], [edge, ey]], arm);
    }
  }

  function drawEarring(): void {
    // A small ring hung from the lobe on the shadow side, with the light it catches. Where the hair covers the ear it shows below it.
    const at = profile ? H(0.3, 0.6 + fy * 0.5) : quarter ? H(0.74, 0.6 + fy * 0.5) : H(1.1 * (1 + stoutK * 0.5), 0.52 + fy * 0.5);
    const metal: Ink = redPen ? 'blueBlack' : ink;
    const drop: Pt = [at[0], at[1] + 12];
    pen.line(at, [drop[0], drop[1] - 6], { ink: metal, passes: 2, w: WIDTH.fine, over: 0 });
    const ring = oval(drop[0], drop[1], 6, 7.5, 8);
    pen.erase(ring, 1);
    pen.curve(ring, true, { ink: metal, passes: 3, w: WIDTH.line, wob: 0.6 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      pen.line([drop[0] + Math.cos(a) * 9.5, drop[1] + Math.sin(a) * 11], [drop[0] + Math.cos(a) * 14, drop[1] + Math.sin(a) * 15.5], { ink: metal, passes: 1, w: WIDTH.fine, over: 0, wob: 0.5 });
    }
  }

  // ================================================================ beards

  function drawBeard(): void {
    if (beard === 'clean' || faceless) return;
    const my = 1.02 + noseL * 0.6 + fy;
    const tipY = 0.62 + noseL + fy;
    const mass = (pts: readonly XY[], gap: number, loose = 3): void => {
      const shape = smooth(Hs(pts), 3, true);
      pen.scribble(shape, { ink: hairInk, angle: -78, gap: gap * hairGap, w: WIDTH.line, over: loose, wob: 1.6 });
      pen.scribble(shape, { ink: hairInk, angle: -40, gap: gap * 1.5 * hairGap, w: WIDTH.line, over: loose, wob: 1.6 });
    };
    const lead = quarter ? -0.05 : 0;
    const nx = profile ? -0.78 : fx(0) + lead;
    if (beard === 'stubble') {
      const jaw: XY[] = profile ? [[-0.95, 0.8], [-0.3, 0.7], [0.4, 0.9], [0.0, 1.5], [-0.62, 1.78 + chinL], [-0.9, 1.5]] : [F(-0.8, 0.75), F(-0.3, 0.86), F(0.3, 0.86), F(0.82, 0.75), F(0.6, 1.4), F(0, 1.72 + chinL), F(-0.6, 1.4)];
      pen.hatch(Hs(jaw), { angle: -80, gap: 3.2, len: 4, skip: 0.3, w: WIDTH.fine, wob: 1 });
      pen.hatch(Hs(jaw), { angle: -30, gap: 4.6, len: 4, skip: 0.45, w: WIDTH.fine, wob: 1 });
      return;
    }
    const moustache: XY[] = profile ? [[-1.0, tipY + 0.16], [-0.7, tipY + 0.12], [-0.42, my + 0.1], [-0.6, my + 0.02], [-0.98, my - 0.02]] : [[nx - 0.5, my + 0.02], [nx - 0.2, tipY + 0.16], [nx, tipY + 0.2], [nx + 0.2, tipY + 0.16], [nx + 0.5, my + 0.02], [nx + 0.2, my - 0.02], [nx, my - 0.04], [nx - 0.2, my - 0.02]];
    if (beard === 'moustache' || beard === 'goatee' || beard === 'full_beard' || beard === 'long_beard') mass(beard === 'moustache' ? (profile ? moustache : moustache.map(([x, y]) => [nx + (x - nx) * 1.3, y] as XY)) : moustache, 1.5, 2.5);
    if (beard === 'goatee') mass(profile ? [[-0.92, my + 0.18], [-0.6, my + 0.22], [-0.5, 1.8 + chinL], [-0.8, 2.1 + chinL], [-0.95, 1.7]] : [[nx - 0.22, my + 0.22], [nx + 0.22, my + 0.22], [nx + 0.2, 1.78 + chinL], [nx, 2.08 + chinL], [nx - 0.2, 1.78 + chinL]], 1.5);
    if (beard === 'full_beard' || beard === 'long_beard') {
      const drop = beard === 'long_beard' ? 1.15 : 0.22;
      mass(
        profile
          ? [[-0.95, my + 0.14], [-0.5, my + 0.1], [-0.2, 0.5], [0.3, 0.3], [0.45, 1.1], [0.05, 1.7 + drop * 0.6], [-0.5, 1.95 + chinL + drop], [-0.95, 1.8 + drop * 0.6]]
          : [F(-0.92, 0.3), F(-0.6, 0.8), [nx - 0.3, my + 0.16], [nx + 0.3, my + 0.16], F(0.6, 0.8), F(0.92, 0.3), F(0.86, 1.2), F(0.5, 1.8 + chinL + drop * 0.6), F(0, 1.98 + chinL + drop), F(-0.5, 1.8 + chinL + drop * 0.6), F(-0.86, 1.2)],
        beard === 'long_beard' ? 2.1 : 1.6,
        beard === 'long_beard' ? 6 : 3,
      );
    }
    if (beard === 'whiskers') {
      // Side whiskers: the cheeks grown out, the chin shaved.
      if (profile) mass([[0.0, -0.1], [0.3, 0.2], [0.42, 1.0], [0.0, 1.4], [-0.3, 1.2], [-0.2, 0.5]], 1.6, 4);
      else for (const s of quarter ? [1] : [-1, 1]) mass([F(s * 0.98, -0.1), F(s * 0.72, 0.3), F(s * 0.5, 1.05), F(s * 0.66, 1.42), F(s * 1.0, 1.25), F(s * 1.12, 0.5)], 1.6, 4);
      if (quarter) mass([F(-0.98, 0.1), F(-0.78, 0.5), F(-0.7, 1.1), F(-0.9, 1.3), F(-1.08, 0.7)], 1.6, 4);
    }
  }

  // ================================================================ hair

  function drawHair(): void {
    if (faceless && hair === 'bald') return;
    const covered = hat === 'shawl' || hat === 'kerchief' || hat === 'hood' || hat === 'coif';
    // The hairline, from the face side over to the back.
    const hl = -1.0 + hairLine + (pose === 'bowed' ? 0.2 : 0) + (hair === 'cropped' ? -0.1 : hair === 'scribble' ? 0.14 : 0) + (age === 'old' ? -0.08 : 0);
    const thick = hair === 'cropped' ? 0.07 : hair === 'short' ? 0.16 : hair === 'scribble' ? 0.36 : hair === 'long' ? 0.24 : hair === 'bun' ? 0.11 : hair === 'parted' ? 0.12 : hair === 'curls' ? 0.3 : hair === 'tousled' ? 0.34 : hair === 'plait' ? 0.11 : hair === 'quiff' ? 0.13 : 0;
    // The top of the skull, pushed outward by the thickness of the hair.
    const outer: XY[] = [];
    const top = profile ? [3, 2, 1, 0, 21, 20, 19, 18] : quarter ? [3, 2, 1, 0, 15, 14, 13, 12] : [3, 2, 1, 0, 15, 14, 13];
    for (const i of top) {
      const p = rim[i] as XY;
      const d = Math.hypot(p[0], p[1] + 0.4) || 1;
      const k = (d + thick * (hair === 'scribble' ? who.range(0.8, 1.3) : 1)) / d;
      outer.push([p[0] * k, (p[1] + 0.4) * k - 0.4]);
    }
    const inner: XY[] = profile
      ? [[0.92, 0.34], [0.62, 0.22], [0.42, -0.14], [0.14, -0.2], [0.02, -0.72], [-0.36, hl], [-0.78, hl - 0.04]]
      : quarter
        ? [[1.0, 0.04], [0.66, -0.1], [0.56, -0.5], [0.3, hl + 0.08], [-0.25, hl - 0.1], [-0.72, hl + 0.05], [-0.9, -0.5]]
        : [[0.98, -0.5], [0.8, hl + 0.05], [0.35, hl - 0.08], [0, hl], [-0.35, hl - 0.08], [-0.8, hl + 0.05], [-0.98, -0.5]];
    if (hair === 'bald' || covered) {
      if (covered || hat !== 'bare') return;
      // A fringe above the ears, and the light on the scalp.
      const fringe = (pts: readonly XY[]): void => pen.scribble(Hs(pts), { ink: hairInk, angle: -80, gap: 2.2 * hairGap, w: WIDTH.fine, over: 3 });
      if (profile) fringe([[0.3, -0.3], [1.22, -0.5], [1.1, 0.2], [0.95, 0.32], [0.5, 0.0]]);
      else if (quarter) fringe([[0.6, -0.5], [1.22, -0.7], [1.12, 0.0], [0.7, -0.1]]);
      else {
        fringe([[0.86, -0.7], [1.08, -0.6], [1.06, -0.1], [0.94, -0.12]]);
        fringe([[-0.86, -0.7], [-1.08, -0.6], [-1.06, -0.1], [-0.94, -0.12]]);
      }
      curve(profile ? [[-0.2, -1.36], [0.3, -1.42], [0.7, -1.2]] : [[-0.3, -1.38], [0.1, -1.44], [0.42, -1.3]], { passes: 2, w: WIDTH.fine });
      return;
    }
    const cap = smooth(Hs([...outer, ...inner]), 3, true);
    const wild = hair === 'scribble' ? 7 : hair === 'long' ? 5 : hair === 'short' ? 3 : 1.5;
    if (NEW_HAIR.has(hair)) {
      drawNewHair(hl, outer, cap);
      return;
    }
    if (hair === 'cropped') {
      // Cropped: short strokes, the scalp showing through.
      pen.hatch(cap, { ink: hairInk, angle: -62, gap: 3 * hairGap, len: 15, w: WIDTH.fine, over: 1.5, wob: 1, skip: 0.1 });
      pen.scribble(cap, { ink: hairInk, angle: -14, gap: 3.4 * hairGap, w: WIDTH.fine, over: 1.5 });
      pen.scribble(cap, { ink: hairInk, angle: -100, gap: 4.4 * hairGap, w: WIDTH.fine, over: 1 });
    } else if (hair === 'parted') {
      // Combed away from a parting, which is left bare.
      const part = profile ? 0.1 : quarter ? -0.1 : -0.3;
      const partLine = Hs([[part - 0.04, hl - 0.02], [part + 0.06, -1.3], [part + 0.2, -1.66]]);
      const gapShape = [[...partLine], [...partLine].reverse().map((p) => [p[0] + 4, p[1]] as Pt)].flat();
      pen.hatch(cap, { ink: hairInk, angle: flip > 0 ? -24 : -156, gap: 1.9 * hairGap, len: 60, w: WIDTH.line, over: 2, holes: [gapShape] });
      pen.hatch(cap, { ink: hairInk, angle: flip > 0 ? -44 : -136, gap: 2.8 * hairGap, len: 40, w: WIDTH.fine, over: 2, holes: [gapShape] });
      pen.scribble(cap, { ink: hairInk, angle: -80, gap: 4.4 * hairGap, w: WIDTH.fine, over: 1, holes: [gapShape] });
    } else {
      pen.scribble(cap, { ink: hairInk, angle: -70, gap: 1.9 * hairGap, w: WIDTH.line, over: wild, wob: 1.8 });
      pen.scribble(cap, { ink: hairInk, angle: -24, gap: 2.5 * hairGap, w: WIDTH.line, over: wild, wob: 1.8 });
      if (!pencil) pen.scribble(cap, { ink: hairInk, angle: -118, gap: 3.4 * hairGap, w: WIDTH.fine, over: wild, wob: 1.8 });
    }
    if (hair === 'scribble' || hair === 'long') {
      // Curls thrown off the edge of the mass.
      const n = hair === 'scribble' ? 22 : 10;
      for (let i = 0; i < n; i++) {
        const p = Hs([outer[r.int(0, outer.length - 1)] as XY])[0] as Pt;
        pen.curve(oval(p[0] + r.gauss() * 7, p[1] + r.gauss() * 6, r.range(3, 9), r.range(3, 8), 6, r.range(0, 3)), true, { passes: 1, ink: hairInk, w: WIDTH.fine });
      }
    }
    if (hair === 'long' && !profile) {
      // A fringe cut straight across the brow.
      const fringe = Hs([[-0.8, hl - 0.1], [0.8, hl - 0.1], [0.74, hl + 0.34], [0.3, hl + 0.26], [-0.1, hl + 0.36], [-0.5, hl + 0.26], [-0.78, hl + 0.36]]);
      pen.scribble(fringe, { ink: hairInk, angle: -84, gap: 1.8 * hairGap, w: WIDTH.line, over: 3 });
    }
    if (hair === 'bun') {
      // Drawn back tight, and the knot of it on top (or behind).
      const at: XY = profile ? [1.3, -1.0] : quarter ? [0.85, -1.62] : [0.1, -1.84];
      const knot = Hs(oval(at[0], at[1], 0.36, 0.3, 9).map((p) => [p[0], p[1]] as XY));
      pen.erase(knot, ground === 'none' ? 0 : 4);
      pen.scribble(knot, { ink: hairInk, angle: -30, gap: 1.6 * hairGap, w: WIDTH.line, over: 1.5 });
      pen.scribble(knot, { ink: hairInk, angle: -100, gap: 2.4 * hairGap, w: WIDTH.line, over: 1.5 });
      pen.curve(knot, true, { passes: 3, ink: hairInk });
    }
    if (hair !== 'scribble' && hair !== 'long') pen.curve(Hs(outer), false, { passes: 2, ink: hairInk, w: WIDTH.line, wob: 1.6 });
  }

  /** Hair as the protagonist's pages have it: close curls, a tousled mop, a bob, a plait, a quiff. */
  function drawNewHair(hl: number, outer: readonly XY[], cap: readonly Pt[]): void {
    // The shape of the hair belongs to the person; only the strokes that fill it belong to the drawing.
    const hr = makeRng('hair/' + character);
    const halo = ground === 'none' ? 0 : 5;
    /** A dark mass: the pen going over it three ways. */
    const dark = (shape: readonly Pt[], gap: number, loose: number): void => {
      pen.scribble(shape, { ink: hairInk, angle: -70, gap: gap * hairGap, w: WIDTH.line, over: loose, wob: 1.8 });
      pen.scribble(shape, { ink: hairInk, angle: -24, gap: gap * 1.3 * hairGap, w: WIDTH.line, over: loose, wob: 1.8 });
      if (!pencil) pen.scribble(shape, { ink: hairInk, angle: -118, gap: gap * 1.8 * hairGap, w: WIDTH.fine, over: loose, wob: 1.8 });
    };
    /** One curl: a small loop, never quite round. */
    const loop = (x: number, y: number, lo: number, hi: number, w: number): void => {
      const rx = r.range(lo, hi);
      pen.curve(oval(x, y, rx, rx * r.range(0.7, 1), 6, r.range(0, 3)), true, { passes: 1, ink: hairInk, w });
    };

    if (hair === 'curls') {
      // Close curls: the mass is built of small loops, it comes down in front of the ears, and nothing at its edge is straight.
      const edge: XY[] = profile
        ? [[0.94, 0.4], [0.6, 0.3], [0.4, -0.1], [0.12, -0.12], [0.02, -0.7], [-0.36, hl + 0.02], [-0.8, hl - 0.02]]
        : quarter
          ? [[1.02, 0.12], [0.68, -0.02], [0.56, -0.46], [0.3, hl + 0.1], [-0.25, hl - 0.06], [-0.72, hl + 0.08], [-0.9, -0.3]]
          : [[1.0, -0.02], [0.82, hl + 0.14], [0.36, hl - 0.05], [0, hl + 0.03], [-0.36, hl - 0.05], [-0.82, hl + 0.14], [-1.0, -0.02]];
      const mass = smooth(Hs([...outer, ...edge]), 3, true);
      pen.erase(mass, halo);
      pen.scribble(mass, { ink: hairInk, angle: -64, gap: 2.9 * hairGap, w: WIDTH.fine, over: 2, wob: 2 });
      pen.scribble(mass, { ink: hairInk, angle: -18, gap: 3.8 * hairGap, w: WIDTH.fine, over: 2, wob: 2 });
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const [x, y] of mass) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      const wanted = pencil ? 70 : 110;
      for (let tries = 0, placed = 0; tries < 700 && placed < wanted; tries++) {
        const x = hr.range(x0, x1);
        const y = hr.range(y0, y1);
        if (!inside(mass, x, y)) continue;
        loop(x, y, 2.6, 6, WIDTH.line);
        placed++;
      }
      for (const p of smooth(Hs(outer), 4)) loop(p[0] + r.gauss() * 1.5, p[1] + r.gauss() * 1.5, 3, 6.4, WIDTH.line);
      for (const p of smooth(Hs(edge), 3)) loop(p[0] + r.gauss(), p[1] + r.gauss() - 2, 2, 4.4, WIDTH.fine);
      return;
    }

    if (hair === 'tousled') {
      // A mop pushed about, with locks of it hanging down onto the brow.
      const n = profile ? 3 : 5;
      const from = profile ? -0.2 : quarter ? 0.42 : 0.8;
      const to = profile ? -0.86 : quarter ? -0.74 : -0.8;
      const locks: XY[] = [];
      const tips: XY[] = [];
      for (let k = 0; k < n; k++) {
        const xa = lerp(from, to, k / n);
        const xb = lerp(from, to, (k + 1) / n);
        const tip: XY = [lerp(xa, xb, hr.range(0.35, 0.65)), hl + hr.range(0.24, 0.5)];
        locks.push([xa, hl + hr.range(-0.04, 0.08)], tip);
        tips.push(tip);
      }
      locks.push([to, hl + 0.02]);
      const before: XY[] = profile ? [[0.94, 0.42], [0.62, 0.3], [0.42, -0.1], [0.14, -0.14], [0.02, -0.66]] : quarter ? [[1.04, 0.2], [0.7, 0.04], [0.58, -0.44]] : [[1.04, 0.1], [0.9, hl + 0.34]];
      const after: XY[] = profile ? [] : quarter ? [[-0.92, -0.3]] : [[-0.9, hl + 0.34], [-1.04, 0.1]];
      // The top of it is never the shape of the skull.
      const top = outer.map(([x, y]) => {
        const k = 1 + hr.range(-0.04, 0.1);
        return [x * k, (y + 0.4) * k - 0.4] as XY;
      });
      const mass = [...smooth(Hs(top), 3), ...Hs([...before, ...locks, ...after])];
      if (halo > 0) pen.erase(mass, halo);
      dark(mass, 1.9, 6);
      for (let i = 0; i < 16; i++) {
        const p = H(...(top[r.int(0, top.length - 1)] as XY));
        loop(p[0] + r.gauss() * 7, p[1] + r.gauss() * 6, 3, 9, WIDTH.fine);
      }
      // Each lock gone over: a few strokes from up in the hair down to its point.
      for (const tip of tips) {
        const root: XY = [tip[0] + hr.range(-0.2, 0.2), hl - hr.range(0.3, 0.6)];
        for (const d of [-0.07, 0, 0.07]) {
          curve([[root[0] + d * 2, root[1]], [lerp(root[0], tip[0], 0.5) + d * 1.4 + 0.05, lerp(root[1], tip[1], 0.55)], [tip[0] + d * 0.3, tip[1] + 0.02]], { ink: hairInk, passes: 2, w: WIDTH.line, wob: 1.2 });
        }
      }
      return;
    }

    if (hair === 'bob') {
      // Cut level with the jaw and parted: it hides the ears and hangs clear of the neck.
      const part = quarter ? -0.22 : 0;
      const out: XY[] = profile
        ? [[-0.84, hl + 0.02], [-0.62, -1.66], [0.25, -1.84], [1.05, -1.45], [1.48, -0.6], [1.54, 0.5], [1.4, 1.42], [0.7, 1.52], [0.16, 1.44]]
        : quarter
          ? [[-0.98, 1.16], [-1.1, 0.3], [-1.04, -0.7], [-0.52, -1.7], [0.2, -1.86], [0.92, -1.62], [1.42, -0.8], [1.54, 0.3], [1.4, 1.4], [0.9, 1.5]]
          : [[-0.84, 1.36], [-1.3, 1.3], [-1.4, 0.4], [-1.27, -0.8], [-0.72, -1.72], [0, -1.87], [0.72, -1.72], [1.27, -0.8], [1.4, 0.4], [1.3, 1.3], [0.84, 1.36]];
      const face: XY[] = profile
        ? [[0.02, 0.9], [-0.1, 0.2], [-0.24, -0.4], [-0.5, hl + 0.12]]
        : quarter
          ? [[0.5, 1.42], [0.6, 0.6], [0.58, -0.2], [0.3, hl + 0.14], [part, hl - 0.08], [-0.7, hl + 0.14], [-0.87, -0.2], [-0.86, 0.6]]
          : [[0.88, 0.5], [0.84, -0.3], [0.52, -0.86], [0.1, hl - 0.02], [0, hl - 0.14], [-0.1, hl - 0.02], [-0.52, -0.86], [-0.84, -0.3], [-0.88, 0.5]];
      const mass = smooth(Hs([...out, ...face]), 3, true);
      pen.erase(mass, halo);
      pen.scribble(mass, { ink: hairInk, angle: -84, gap: 1.8 * hairGap, w: WIDTH.line, over: 2, wob: 1.6 });
      pen.scribble(mass, { ink: hairInk, angle: -102, gap: 2.6 * hairGap, w: WIDTH.line, over: 2, wob: 1.6 });
      if (!pencil) pen.scribble(mass, { ink: hairInk, angle: -58, gap: 3.6 * hairGap, w: WIDTH.fine, over: 2, wob: 1.6 });
      // The parting, and the light on the fall of it, left as bare lines.
      const bare: LineStyle = { ink: 'paper', passes: 1, w: WIDTH.line, wob: 1.4, over: 0 };
      if (!profile) curve([[part, hl - 0.1], [part + 0.03, -1.4], [part + 0.1, -1.8]], { ...bare, passes: 2 });
      const falls: XY[][] = profile
        ? [[[0.5, -1.5], [1.1, -0.5], [1.2, 1.2]], [[0.2, -1.5], [0.7, -0.4], [0.75, 1.3]], [[-0.2, -1.5], [0.25, -0.5], [0.3, 1.2]]]
        : quarter
          ? [[[0.4, -1.6], [1.0, -0.7], [1.15, 1.2]], [[0.2, -1.5], [0.72, -0.5], [0.8, 1.3]], [[-0.4, -1.5], [-0.92, -0.6], [-0.98, 0.9]]]
          : [[[0.3, -1.6], [0.95, -0.8], [1.1, 1.1]], [[0.5, -1.62], [1.14, -0.5], [1.22, 0.9]], [[-0.3, -1.6], [-0.95, -0.8], [-1.1, 1.1]], [[-0.5, -1.62], [-1.14, -0.5], [-1.22, 0.9]]];
      for (const fall of falls) curve(fall, bare);
      curve(out, { ink: hairInk, passes: 3, w: WIDTH.line, wob: 2 });
      curve(face, { ink: hairInk, passes: 2, w: WIDTH.line, wob: 1.4 });
      return;
    }

    // A plait and a quiff both start from hair that lies close to the head.
    dark(cap, 1.9, hair === 'quiff' ? 3 : 1.5);
    curve(outer, { ink: hairInk, passes: 2, w: WIDTH.line, wob: 1.6 });

    if (hair === 'plait') {
      // Drawn back off the brow and plaited: the plait comes forward over one shoulder (in profile it hangs down the back).
      const path: XY[] = profile
        ? [[0.95, 0.35], [1.2, 1.1], [1.16, 2.0], [1.1, 2.9], [1.1, 3.5]]
        : quarter
          ? [[0.72, 0.72], [0.98, 1.5], [0.92, 2.3], [0.82, 3.0], [0.78, 3.5]]
          : [[0.95, 0.5], [1.14, 1.3], [1.02, 2.1], [0.88, 2.9], [0.84, 3.5]];
      const line = smooth(Hs(path), 6);
      const step = hw * 0.24;
      let total = 0;
      for (let i = 1; i < line.length; i++) total += dist(line[i - 1] as Pt, line[i] as Pt);
      const along = (d: number): Pt => {
        let left = d;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1] as Pt;
          const b = line[i] as Pt;
          const len = dist(a, b);
          if (left <= len) return mix(a, b, len === 0 ? 0 : left / len);
          left -= len;
        }
        return line[line.length - 1] as Pt;
      };
      const count = Math.max(2, Math.floor(total / step));
      const leaves: { shape: Pt[]; angle: number }[] = [];
      const near: Pt[] = [];
      const far: Pt[] = [];
      let end: Pt = line[0] as Pt;
      let endDir: Pt = [0, 1];
      let endWidth = 0;
      for (let i = 0; i < count; i++) {
        const a = along(i * step);
        const b = along((i + 1) * step);
        const len = dist(a, b) || 1;
        const tx = (b[0] - a[0]) / len;
        const ty = (b[1] - a[1]) / len;
        const w = lerp(0.3, 0.2, i / (count - 1)) * hw;
        const side = i % 2 === 0 ? 1 : -1;
        const at = (t: number, across: number): Pt => [a[0] + tx * len * t - ty * w * across * side, a[1] + ty * len * t + tx * w * across * side];
        // Each turn of the plait is a leaf that crosses from one side to the other, over the one before.
        leaves.push({ shape: smooth([at(-0.15, -0.2), at(0.35, 0.56), at(1.0, 0.44), at(1.45, -0.1), at(0.8, -0.2), at(0.3, -0.34)], 3, true), angle: (Math.atan2(ty, tx) * 180) / Math.PI + side * 36 });
        near.push([a[0] - ty * w * 0.6, a[1] + tx * w * 0.6]);
        far.push([a[0] + ty * w * 0.6, a[1] - tx * w * 0.6]);
        end = b;
        endDir = [tx, ty];
        endWidth = w;
      }
      pen.erase([...near, ...far.reverse()], ground === 'none' ? 1 : 4);
      for (const leaf of leaves) {
        pen.scribble(leaf.shape, { ink: hairInk, angle: leaf.angle, gap: 1.7 * hairGap, w: WIDTH.line, over: 0.5 });
        pen.curve(leaf.shape, true, { ink: hairInk, passes: 2, w: WIDTH.line, wob: 0.8 });
      }
      // Tied at the end, and the loose hair below the tie.
      const [ex, ey] = end;
      const [dx, dy] = endDir;
      pen.line([ex - dy * endWidth * 0.5, ey + dx * endWidth * 0.5], [ex + dy * endWidth * 0.5, ey - dx * endWidth * 0.5], { passes: 4, w: WIDTH.bold });
      for (const j of [-2, -1, 0, 1, 2]) pen.line(end, [ex + dx * 16 - dy * j * 3.4, ey + dy * 16 + dx * j * 3.4], { ink: hairInk, passes: 1, w: WIDTH.fine, wob: 1 });
      return;
    }

    // The quiff: the front hair swept up off the brow and over, with strands that will not lie down.
    const sweep: XY[] = profile
      ? [[-0.8, hl + 0.02], [-1.12, -1.35], [-0.95, -1.9], [-0.3, -2.12], [0.4, -1.95], [0.8, -1.5], [0.5, -1.2], [0.0, hl - 0.25], [-0.4, hl - 0.02]]
      : quarter
        ? [[-0.9, hl + 0.1], [-1.05, -1.4], [-0.75, -1.95], [-0.1, -2.15], [0.6, -2.0], [1.0, -1.55], [0.8, -1.15], [0.4, hl - 0.02], [-0.2, hl - 0.06]]
        : [[-0.78, hl + 0.04], [-1.0, -1.45], [-0.7, -1.95], [-0.1, -2.18], [0.55, -2.05], [0.98, -1.6], [0.9, -1.2], [0.6, hl - 0.1], [0.1, hl + 0.06], [-0.4, hl - 0.02]];
    const mass = smooth(Hs(sweep), 3, true);
    pen.erase(mass, halo);
    const lean = flip > 0 ? -38 : -142;
    pen.scribble(mass, { ink: hairInk, angle: lean, gap: 1.7 * hairGap, w: WIDTH.line, over: 4, wob: 1.8 });
    pen.scribble(mass, { ink: hairInk, angle: lean - flip * 26, gap: 2.5 * hairGap, w: WIDTH.line, over: 4, wob: 1.8 });
    if (!pencil) pen.scribble(mass, { ink: hairInk, angle: lean + flip * 30, gap: 3.6 * hairGap, w: WIDTH.fine, over: 3, wob: 1.8 });
    const b0 = (sweep[0] as XY)[0] + 0.08;
    const b1 = profile ? -0.2 : quarter ? 0.36 : 0.56;
    for (let i = 0; i < 12; i++) {
      const bx0 = lerp(b0, b1, i / 11);
      const lift = hr.range(0, 0.22);
      curve(
        [[bx0, hl + 0.02], [bx0 - 0.14, -1.5 - lift * 0.5], [bx0 + 0.22, -2.0 - lift], [bx0 + 0.62 + hr.range(0, 0.3), -1.72 + hr.range(-0.12, 0.2)]],
        { ink: hairInk, passes: i % 3 === 0 ? 2 : 1, w: WIDTH.line, wob: 1.5, over: 5 },
      );
    }
  }

  // ================================================================ hats

  function drawHat(): void {
    if (hat === 'bare') return;
    const off = profile ? 0.22 : quarter ? 0.12 : 0;
    const by0 = -0.98 + (pose === 'bowed' ? 0.16 : 0);
    const T = (pts: readonly XY[]): Pt[] => Hs(pts.map(([x, y]) => [x + off, y + by0] as XY));
    const halo = ground === 'none' ? 0 : 6;
    const brim = (w: number, droop: number, heavy = true): void => {
      const pts = T([[-w, droop], [-w * 0.5, -0.03], [0, 0.03], [w * 0.5, -0.03], [w, droop]]);
      const under = T([[-w, droop + 0.07], [0, 0.13], [w, droop + 0.07]]);
      const lens = [...pts, ...under.reverse()];
      pen.erase(lens, halo);
      if (heavy) pen.scribble(lens, { gap: 1.3, angle: -10, w: WIDTH.line });
      pen.curve(pts, false, { passes: 4, w: WIDTH.bold });
      pen.curve(lens, true, { passes: 2 });
    };
    if (hat === 'bowler' || hat === 'top_hat') {
      const crown = hat === 'bowler' ? smooth(T([[-1.02, 0], [-1.0, -0.6], [-0.6, -1.04], [0, -1.14], [0.6, -1.04], [1.0, -0.6], [1.02, 0]]), 3) : T([[-0.98, 0], [-1.04, -1.7], [1.04, -1.7], [0.98, 0]]);
      pen.erase(crown, halo);
      pen.tone(crown, 0.9, { angle: -64, over: 2 });
      // The shine left down one side.
      pen.poly(crown, true, { passes: 3 });
      const band = T([[-1.0, -0.02], [1.0, -0.02], [1.0, -0.2], [-1.0, -0.2]]);
      pen.hatch(band, { angle: 0, gap: 1.8, w: WIDTH.line });
      brim(hat === 'bowler' ? 1.42 : 1.5, hat === 'bowler' ? -0.06 : 0.02);
    } else if (hat === 'cap' || hat === 'peaked_cap') {
      const crown = hat === 'cap' ? smooth(T([[-1.08, 0.02], [-1.22, -0.36], [-0.7, -0.74], [0.2, -0.8], [0.95, -0.62], [1.2, -0.3], [1.06, 0.02]]), 3) : T([[-1.0, 0.0], [-1.04, -0.34], [-1.36, -0.62], [-1.1, -0.95], [0, -1.1], [1.1, -0.95], [1.36, -0.62], [1.04, -0.34], [1.0, 0.0]]);
      pen.erase(crown, halo);
      pen.tone(crown, hat === 'cap' ? 0.55 : 0.8, { angle: -50, over: 2 });
      pen.poly(crown, true, { passes: 3 });
      if (hat === 'peaked_cap') {
        // The band, left bare, with its badge; and the shiny peak.
        const band = T([[-1.02, -0.02], [1.02, -0.02], [1.04, -0.32], [-1.04, -0.32]]);
        pen.erase(band);
        pen.poly(band, true, { passes: 3 });
        const badge = T([[profile ? -0.7 : 0, -0.17]])[0] as Pt;
        pen.curve(oval(badge[0], badge[1], 5, 5, 7), true, { passes: 3, ink: ground === 'red' || ground === 'flames' ? 'red' : ink });
        pen.specks(badge[0], badge[1], 1, 4, { w: WIDTH.bold });
      } else pen.curve(T([[-0.9, -0.3], [-0.2, -0.6], [0.8, -0.4]]), false, { passes: 2, w: WIDTH.fine });
      const px = profile ? -0.9 : quarter ? -0.5 : 0;
      const peak = smooth(T([[px - 0.8, 0.02], [px - 0.72, 0.26], [px, 0.36], [px + 0.72, 0.26], [px + 0.8, 0.02], [px, 0.08]]), 3, true);
      pen.erase(peak, halo);
      pen.tone(peak, 0.92, { angle: -8 });
      pen.curve(peak, true, { passes: 3 });
    } else if (hat === 'panama') {
      const crown = T([[-0.96, 0], [-0.9, -0.9], [-0.3, -1.04], [0, -0.92], [0.3, -1.04], [0.9, -0.9], [0.96, 0]]);
      pen.erase(crown, halo);
      pen.hatch(crown, { angle: -80, gap: 6, w: WIDTH.fine });
      pen.hatch(crown, { angle: 0, gap: 7, w: WIDTH.fine, skip: 0.2 });
      pen.poly(crown, true, { passes: 3 });
      const band = T([[-0.97, -0.02], [0.97, -0.02], [0.95, -0.26], [-0.95, -0.26]]);
      pen.tone(band, 0.9, { angle: -4 });
      brim(1.9, 0.14, false);
      // The shadow the brim throws across the brow.
      pen.hatch(T([[-0.95, 0.12], [0.95, 0.12], [0.9, 0.42], [-0.9, 0.42]]), { angle: -60, gap: 2.6 });
    } else if (hat === 'shawl' || hat === 'kerchief') {
      const sh = hat === 'shawl';
      const out: XY[] = sh
        ? [[-0.9, 3.2], [-1.5, 1.6], [-1.36, 0.2], [-1.2, -0.9], [-0.6, -1.8], [0.2, -1.92], [0.95, -1.6], [1.34, -0.8], [1.42, 0.4], [1.6, 1.8], [1.1, 3.2]]
        : [[-1.06, 0.5], [-1.14, -0.4], [-1.02, -1.2], [-0.5, -1.74], [0.2, -1.8], [0.9, -1.5], [1.2, -0.7], [1.12, 0.5]];
      // The face looks out of it.
      const faceEdge: XY[] = sh
        ? [[0.7, 3.0], [0.5, 1.9], [0.86, 0.9], [0.9, -0.2], [0.6, -0.92], [0, -1.08], [-0.6, -0.92], [-0.9, -0.2], [-0.86, 0.9], [-0.5, 1.9], [-0.4, 3.0]]
        : [[0.94, 0.5], [0.9, -0.3], [0.6, -0.96], [0, -1.1], [-0.6, -0.96], [-0.9, -0.3], [-0.94, 0.5]];
      const shift = (pts: readonly XY[]): XY[] => pts.map(([x, y]) => [x + off * (y < 1 ? 1 : 0.3), y] as XY);
      const cloth = smooth(Hs([...shift(out), ...shift(faceEdge)]), 2, true);
      pen.erase(cloth, halo);
      if (sh) {
        // Wool: woven two ways, with a fringe at its ends and a pin where it crosses under the chin.
        pen.scribble(cloth, { angle: -86, gap: 3.4, over: 4, wob: 1.6, w: WIDTH.fine });
        pen.scribble(cloth, { angle: -4, gap: 5, over: 4, wob: 1.6, w: WIDTH.fine });
        const pin = H(off * 0.3, 1.98 + chinL);
        pen.erase(oval(pin[0], pin[1], 9, 9, 8));
        pen.curve(oval(pin[0], pin[1], 7, 7, 8), true, { passes: 3 });
        pen.specks(pin[0], pin[1], 1.5, 5, { w: WIDTH.heavy });
        pen.line([pin[0] - 22, pin[1] - 26], [pin[0], pin[1]], { passes: 3 });
        pen.line([pin[0] + 22, pin[1] - 26], [pin[0], pin[1]], { passes: 3 });
      } else {
        pen.hatch(cloth, { angle: -66, gap: 7, w: WIDTH.fine, len: 30 });
        // A printed pattern, and the knot under the chin.
        for (let i = 0; i < 26; i++) {
          const p = cloth[r.int(0, cloth.length - 1)] as Pt;
          const c = Hs([[off, -1.2]])[0] as Pt;
          const q = mix(p, c, r.range(0.1, 0.5));
          pen.specks(q[0], q[1], 0.8, 2, { w: WIDTH.bold });
        }
        const k = H(off * 0.3 - 0.1, 1.86 + chinL);
        const knot: Pt[] = [[k[0] - 6, k[1] - 6], [k[0] + 8, k[1] - 5], [k[0] + 30, k[1] + 26], [k[0] + 10, k[1] + 22], [k[0] + 2, k[1] + 8], [k[0] - 12, k[1] + 30], [k[0] - 28, k[1] + 20]];
        pen.erase(knot, 1);
        pen.poly(knot, true, { passes: 3 });
        pen.hatch(knot, { gap: 4, angle: -70 });
        // The band of it down each cheek to the knot.
        for (const s of [-1, 1]) {
          const band = Hs(shift([[s * 0.94, 0.5], [s * 1.1, 0.5], [s * 0.86, 1.3], [s * 0.2, 1.9 + chinL], [s * 0.1, 1.74 + chinL], [s * 0.7, 1.2]]));
          pen.erase(band, 1);
          pen.hatch(band, { gap: 5, angle: -60, w: WIDTH.fine });
          pen.poly(band, true, { passes: 2 });
        }
      }
      pen.curve(Hs(shift(out)), false, { passes: 3, wob: 2 });
      pen.curve(Hs(shift(faceEdge)), false, { passes: 3, wob: 1.6 });
      if (sh) for (let i = 0; i < 4; i++) pen.curve(Hs(shift([[-1.2 + i * 0.1, -0.6 + i * 0.5], [-1.3 + i * 0.05, 0.6 + i * 0.4], [-1.0, 2.2 + i * 0.2]])), false, { passes: 1, w: WIDTH.fine, ink: 'paper' });
    } else if (hat === 'hood') {
      // A hood up: dark cloth with a point to it, a rolled edge round the face, closed under the chin and falling to the shoulders.
      const out: XY[] = profile
        ? [[-0.84, -1.02], [-0.6, -1.82], [0.2, -2.14], [1.1, -1.72], [1.56, -0.7], [1.62, 0.6], [1.52, 2.0], [1.72, 3.45], [-0.4, 3.45], [-0.52, 2.2 + chinL]]
        : [[-0.1, 3.45], [-1.05, 3.4], [-1.6, 1.8], [-1.46, 0.3], [-1.3, -0.9], [-0.72, -1.86], [0.05, -2.16], [0.86, -1.78], [1.36, -0.85], [1.5, 0.4], [1.66, 1.9], [1.15, 3.4], [0.1, 3.45]];
      const opening: XY[] = profile
        ? [[-0.3, 1.78 + chinL], [0.06, 1.2], [0.0, 0.3], [-0.12, -0.4], [-0.45, -0.95]]
        : [[0.06, 2.34 + chinL], [0.66, 1.78], [0.95, 0.9], [0.96, -0.2], [0.62, -0.98], [0, -1.14], [-0.62, -0.98], [-0.96, -0.2], [-0.95, 0.9], [-0.66, 1.78], [-0.06, 2.34 + chinL]];
      const shift = (pts: readonly XY[]): XY[] => (profile ? [...pts] : pts.map(([x, y]) => [x + off * (y < 1 ? 1 : 0.3), y] as XY));
      const cloth = smooth(Hs([...shift(out), ...shift(opening)]), 2, true);
      pen.erase(cloth, halo);
      pen.scribble(cloth, { angle: -72, gap: 2.5, over: 3, wob: 1.6, w: WIDTH.line });
      pen.scribble(cloth, { angle: -30, gap: 3.6, over: 3, wob: 1.6, w: WIDTH.fine });
      pen.hatch(cloth, { angle: -110, gap: 5.5, over: 3, w: WIDTH.fine, skip: 0.15 });
      // The folds it hangs in, left bare.
      const folds: XY[][] = profile
        ? [[[0.5, -1.7], [1.2, -0.4], [1.2, 1.4]], [[0.9, -1.2], [1.4, 0.4], [1.36, 2.4]], [[0.4, 1.0], [0.6, 2.0], [0.5, 3.2]]]
        : [[[-0.5, -1.8], [-1.16, -0.6], [-1.24, 1.0]], [[0.6, -1.76], [1.2, -0.6], [1.3, 1.0]], [[-1.1, 1.4], [-1.0, 2.4], [-0.7, 3.2]], [[1.2, 1.4], [1.1, 2.4], [0.8, 3.2]]];
      for (const fold of folds) pen.curve(Hs(shift(fold)), false, { ink: 'paper', passes: 1, w: WIDTH.line, wob: 1.6, over: 0 });
      pen.curve(Hs(shift(out)), false, { passes: 3, wob: 2 });
      // The rolled edge: its line, and a second one a little way into the cloth.
      const edge = Hs(shift(opening));
      const middle = H(profile ? 0.5 : off, 0.3);
      pen.curve(edge, false, { passes: 4, w: WIDTH.bold, wob: 1.4 });
      pen.curve(edge.map((q) => mix(q, middle, -0.09)), false, { passes: 2, w: WIDTH.line, wob: 1.6 });
      // Its shadow on the brow.
      if (!faceless) pen.hatch(Hs(shift(profile ? [[-0.84, -1.0], [-0.4, -0.96], [-0.2, -0.56], [-0.88, -0.6]] : [[-0.62, -1.0], [0.62, -1.0], [0.84, -0.56], [-0.84, -0.56]])), { angle: -58, gap: 2.4, over: 1 });
      // The cords it is drawn shut with.
      const throat = profile ? H(-0.36, 2.0 + chinL) : H(off * 0.3, 2.36 + chinL);
      for (const side of [-1, 1]) {
        const cord: Pt[] = [throat, [throat[0] + side * 7, throat[1] + 24], [throat[0] + side * 5, throat[1] + 52]];
        pen.curve(cord, false, { passes: 3, w: WIDTH.line, wob: 1 });
        pen.specks((cord[2] as Pt)[0], (cord[2] as Pt)[1], 1.2, 5, { w: WIDTH.heavy });
      }
      pen.specks(throat[0], throat[1], 1.4, 6, { w: WIDTH.heavy });
    } else if (hat === 'coif') {
      // A close cap of netted stuff, with a strap along the jaw and under the chin, and its two cords hanging.
      const crown: XY[] = profile
        ? [[-0.88, -0.98], [-0.5, -1.62], [0.25, -1.72], [0.92, -1.46], [1.3, -0.9], [1.35, -0.3], [1.06, 0.38]]
        : [[-1.07, 0.35], [-1.1, -0.5], [-0.95, -1.18], [-0.54, -1.62], [0, -1.71], [0.54, -1.62], [0.95, -1.18], [1.1, -0.5], [1.07, 0.35]];
      const brow: XY[] = profile ? [[0.5, 0.5], [0.15, 0.0], [0.0, -0.5], [-0.3, -0.95]] : [[0.9, 0.3], [0.9, -0.4], [0.6, -0.92], [0, -1.04], [-0.6, -0.92], [-0.9, -0.4], [-0.9, 0.3]];
      const lean = (pts: readonly XY[]): XY[] => (profile ? [...pts] : pts.map(([x, y]) => [x + off * (y < 1 ? 1 : 0.3), y] as XY));
      const cloth = smooth(Hs([...lean(crown), ...lean(brow)]), 3, true);
      pen.erase(cloth, halo);
      pen.hatch(cloth, { angle: -84, gap: 5.4, w: WIDTH.fine, over: 1, skip: 0 });
      pen.hatch(cloth, { angle: 2, gap: 5.4, w: WIDTH.fine, over: 1, skip: 0 });
      pen.hatch(cloth, { angle: -52, gap: 9, w: WIDTH.fine, over: 1, len: 40 });
      pen.curve(Hs(lean(crown)), false, { passes: 3, wob: 1.6 });
      pen.curve(Hs(lean(brow)), false, { passes: 4, w: WIDTH.bold, wob: 1.2 });
      const straps: XY[][] = profile
        ? [[[0.16, 0.42], [0.38, 0.5], [0.12, 1.2], [-0.5, 1.82 + chinL], [-0.64, 1.72 + chinL], [-0.06, 1.1]]]
        : [-1, 1].map((side) => [[side * 0.9, 0.3], [side * 1.04, 0.3], [side * 0.92, 0.98], [side * 0.56, 1.56 + chinL * 0.7], [side * 0.04, 1.86 + chinL], [side * 0.02, 1.7 + chinL], [side * 0.46, 1.42 + chinL * 0.7], [side * 0.78, 0.96]] as XY[]);
      for (const strap of straps) {
        const band = Hs(lean(strap));
        pen.erase(band, 1);
        pen.hatch(band, { gap: 3, angle: -20, w: WIDTH.fine });
        pen.poly(band, true, { passes: 3 });
      }
      // The cords: each a line gone over, with the twist ruled across it.
      for (const side of profile ? [1] : [-1, 1]) {
        const cord: XY[] = profile ? [[0.3, 0.6], [0.56, 1.5], [0.4, 2.4], [0.3, 3.0]] : [[side * 1.0, 0.7], [side * 1.24, 1.7], [side * 0.98, 2.5], [side * 0.78, 3.0]];
        const run = smooth(Hs(lean(cord)), 5);
        pen.curve(run, false, { passes: 3, w: WIDTH.bold, wob: 1 });
        for (let i = 1; i < run.length - 1; i += 2) {
          const q = run[i] as Pt;
          pen.line([q[0] - 3, q[1] - 2], [q[0] + 3, q[1] + 2], { passes: 1, w: WIDTH.fine, over: 0, wob: 0.4 });
        }
      }
    }
  }

  // ================================================================ what is held

  function drawProp(): void {
    if (prop === 'none') return;
    if (prop === 'cigar') {
      // In the mouth, with its smoke going up the card.
      if (faceless) return;
      const m = profile ? H(-0.92, 1.04 + fy) : H(fx(0) - mouthW * 0.7 + (quarter ? -0.05 : 0), 1.06 + noseL * 0.6 + fy);
      const d = profile || quarter ? -flip : -1;
      const tip: Pt = [m[0] + d * 42, m[1] + 9];
      const cigar = strip(m, tip, 9, 8);
      pen.erase(cigar, 1);
      pen.tone(cigar, 0.85, { angle: 12, gap: 0.8 });
      pen.poly(cigar, true, { passes: 3 });
      pen.fill(oval(tip[0] + d * 2, tip[1], 3.4, 4, 6), 'blot', 0.8);
      const smoke: Pt[] = [[tip[0] + d * 4, tip[1] - 6], [tip[0] + d * 14, tip[1] - 40], [tip[0] - d * 4, tip[1] - 76], [tip[0] + d * 12, tip[1] - 118], [tip[0] - d * 2, tip[1] - 160]];
      pen.curve(smoke, false, { passes: 3, ink: 'graphite', w: WIDTH.fine, wob: 3 });
      pen.curve(smoke.map((p) => [p[0] + 8, p[1] - 6] as Pt), false, { passes: 2, ink: 'graphite', w: WIDTH.fine, wob: 4 });
      return;
    }
    const [px, py] = propAt;
    const d = flip;
    const halo = 1.5;
    // The hand: drawn large, a mitten with the fingers ruled across it.
    const hand = (x: number, y: number, a: number, grip = true): void => {
      const c = Math.cos(a);
      const s = Math.sin(a);
      const at = (u0: number, v0: number): Pt => [x + (u0 * c - v0 * s) * 1.2, y + (u0 * s + v0 * c) * 1.2];
      const shape = smooth([at(-26, 12), at(-30, -8), at(-18, -20), at(8, -22), at(26, -14), at(30, 4), at(20, 18), at(-6, 22)], 3, true);
      pen.erase(shape, halo);
      skinTone(pen, shape, skin, ink, 0.7, []);
      pen.curve(shape, true, { passes: 3 });
      if (grip) for (const u of [-12, 0, 12]) pen.line(at(u - 3, -19), at(u + 2, 6), { passes: 2, w: WIDTH.fine, over: 1 });
      pen.curve([at(-26, 6), at(-34, -14), at(-22, -26)], false, { passes: 3 });
      pen.hatch([at(-6, 8), at(22, 6), at(20, 18), at(-6, 22)], { gap: 2.6, angle: -60 });
      // The cuff.
      pen.line(at(-20, 24), at(22, 22), { passes: 3, w: WIDTH.bold });
    };
    const body = (shape: Pt[], tone: number, angle = -50): void => {
      pen.erase(shape, halo);
      pen.tone(shape, tone, { angle, over: 2 });
      pen.poly(shape, true, { passes: 3 });
    };
    if (prop === 'cane') {
      pen.line([px, py - 40], [px + d * 10, 404], { passes: 4, w: WIDTH.heavy });
      body(oval(px - d * 2, py - 50, 13, 10, 8), 0.3);
      hand(px + d * 4, py + 4, 0.1);
    } else if (prop === 'rod') {
      pen.line([px - d * 30, 404], [px + d * 44, py - 250], { passes: 3, w: WIDTH.bold });
      pen.line([px - d * 28, 404], [px + d * 40, py - 236], { passes: 2, w: WIDTH.line });
      hand(px - d * 8, py + 14, -0.5 * d);
    } else if (prop === 'notebook') {
      const nb: Pt[] = [[px - 36, py - 66], [px + 30, py - 74], [px + 38, py + 10], [px - 30, py + 18]];
      body(nb, 0.1);
      for (let i = 1; i < 6; i++) pen.line(mix(nb[0] as Pt, nb[3] as Pt, i / 6), mix(nb[1] as Pt, nb[2] as Pt, i / 6), { passes: 1, w: WIDTH.hair, ink: 'graphite', over: 0 });
      pen.line(mix(nb[0] as Pt, nb[1] as Pt, 0.5), mix(nb[3] as Pt, nb[2] as Pt, 0.5), { passes: 2 });
      hand(px + d * 6, py + 30, 0.05);
    } else if (prop === 'book') {
      const bk: Pt[] = [[px - 44, py - 70], [px + 34, py - 62], [px + 30, py + 30], [px - 48, py + 22]];
      body(bk, 0.85);
      pen.hatch([[px + 34, py - 62], [px + 44, py - 56], [px + 40, py + 34], [px + 30, py + 30]], { angle: 88, gap: 2, w: WIDTH.hair });
      pen.poly([[px + 34, py - 62], [px + 44, py - 56], [px + 40, py + 34], [px + 30, py + 30]], true, { passes: 2 });
      hand(px - d * 6, py + 30, -0.1);
    } else if (prop === 'briefcase') {
      body([[px - 60, py + 10], [px + 56, py + 4], [px + 60, 410], [px - 62, 410]], 0.8);
      pen.curve([[px - 20, py + 8], [px - 16, py - 20], [px + 14, py - 22], [px + 18, py + 6]], false, { passes: 4, w: WIDTH.bold });
      pen.poly([[px - 8, py + 14], [px + 8, py + 13], [px + 8, py + 30], [px - 8, py + 31]], true, { passes: 2, ink: 'paper' });
      hand(px, py - 18, 0);
    } else if (prop === 'handbag') {
      const bag: Pt[] = [[px - 34, py - 14], [px + 34, py - 16], [px + 44, py + 50], [px - 42, py + 54]];
      pen.curve([[px - 22, py - 14], [px - 10, py - 62], [px + 14, py - 62], [px + 24, py - 16]], false, { passes: 4, w: WIDTH.bold });
      body(bag, 0.62);
      pen.curve(oval(px, py - 14, 7, 5, 7), true, { passes: 3 });
      hand(px + d * 2, py - 54, 0, false);
    } else if (prop === 'hat') {
      // A bowler held against the chest.
      const crown = smooth([[px - 40, py + 4], [px - 34, py - 40], [px, py - 56], [px + 34, py - 40], [px + 40, py + 4]], 3);
      body(crown, 0.9, -60);
      pen.curve([[px - 60, py + 2], [px, py + 14], [px + 60, py + 2]], false, { passes: 5, w: WIDTH.heavy });
      hand(px + d * 10, py + 34, 0.1);
    } else if (prop === 'stocking') {
      const st: Pt[] = [[px - 16, py - 60], [px + 12, py - 62], [px + 18, py + 10], [px + 44, py + 40], [px + 30, py + 60], [px - 6, py + 48], [px - 14, py + 14]];
      body(smooth(st, 3, true), 0.3, -80);
      for (let i = 0; i < 5; i++) pen.line([px - 10 + i * 4, py + 20 + i * 4], [px + 16 + i * 3, py + 12 + i * 5], { passes: 1, w: WIDTH.fine });
      // The darning needle and its thread.
      pen.line([px + 20, py - 30], [px + 52, py - 64], { passes: 2, w: WIDTH.line });
      pen.curve([[px + 52, py - 64], [px + 60, py - 20], [px + 30, py + 10]], false, { passes: 1, w: WIDTH.hair });
      hand(px - d * 2, py - 52, 0.1);
    } else if (prop === 'tub') {
      const rim = oval(px - d * 20, py + 30, 96, 20, 12);
      const tub: Pt[] = [[px - d * 20 - 96, py + 30], [px - d * 20 + 96, py + 30], [px - d * 20 + 84, 410], [px - d * 20 - 84, 410]];
      body(tub, 0.4, -86);
      for (let i = 1; i < 7; i++) pen.line([px - d * 20 - 96 + i * 27, py + 44], [px - d * 20 - 86 + i * 25, 404], { passes: 1, w: WIDTH.fine });
      pen.erase(rim);
      pen.curve(rim, true, { passes: 3 });
      pen.hatch(rim, { gap: 3, angle: -10 });
      pen.line([px - d * 20 - 92, py + 58], [px - d * 20 + 92, py + 58], { passes: 3, w: WIDTH.bold });
      hand(px + d * 34, py + 22, 0.2 * d);
    } else if (prop === 'snuffbox') {
      hand(px, py + 6, -0.2 * d);
      const box: Pt[] = [[px - 16, py - 34], [px + 14, py - 38], [px + 16, py - 20], [px - 14, py - 16]];
      body(box, 0.55);
      const lid: Pt[] = [[px - 16, py - 34], [px + 14, py - 38], [px + 22, py - 56], [px - 8, py - 52]];
      body(lid, 0.2);
    } else if (prop === 'papers') {
      for (const [dx, a] of [[-10, -0.16], [4, -0.04], [16, 0.1]] as [number, number][]) {
        const sheet = oval(px + dx, py - 26, 48 * 0.7071 * 1.0, 66 * 0.7071 * 1.4, 4, Math.PI / 4 + a);
        body(sheet, 0, 0);
        const [p0, p1, p2, p3] = sheet as [Pt, Pt, Pt, Pt];
        for (let i = 1; i < 8; i++) pen.line(mix(mix(p1, p2, 0.12), mix(p0, p3, 0.12), i / 9), mix(mix(p1, p2, 0.86), mix(p0, p3, 0.86), i / 9), { passes: 1, w: WIDTH.hair, over: 0, wob: 1.2 });
      }
      pen.specks(px + 18, py - 70, 2, 5, { ink: 'stampRed', w: WIDTH.heavy });
      hand(px + d * 4, py + 34, 0);
    } else if (prop === 'crayon') {
      hand(px, py + 12, -0.3 * d);
      const stub = strip([px - d * 4, py - 6], [px + d * 14, py - 64], 11, 9);
      pen.erase(stub, 1);
      pen.scribble(stub, { ink: 'red', gap: 1.4, angle: 20, w: WIDTH.line });
      pen.poly(stub, true, { passes: 3 });
      pen.scribble([[px + d * 12, py - 62], [px + d * 22, py - 66], [px + d * 22, py - 84]], { ink: 'red', gap: 1, w: WIDTH.line });
      // What it has been doing.
      pen.curve([[px + d * 24, py - 90], [px + d * 44, py - 110], [px + d * 30, py - 124], [px + d * 54, py - 140]], false, { passes: 2, ink: 'red', w: WIDTH.bold });
    } else if (prop === 'tray') {
      const tray = oval(px - d * 10, py + 6, 100, 16, 12);
      pen.erase(tray, halo);
      pen.curve(tray, true, { passes: 4, w: WIDTH.bold });
      pen.hatch(tray, { gap: 3.4, angle: -8 });
      const cup: Pt[] = [[px - 20, py - 34], [px + 16, py - 34], [px + 10, py - 2], [px - 14, py - 2]];
      body(cup, 0.1, -70);
      pen.curve([[px + 16, py - 28], [px + 30, py - 22], [px + 12, py - 10]], false, { passes: 3 });
      pen.curve(oval(px - 2, py + 1, 28, 6, 8), true, { passes: 2 });
      hand(px + d * 40, py + 32, 0.15 * d);
    } else if (prop === 'candle' || prop === 'lamp') {
      const fl: Pt = [px, py - 62];
      if (prop === 'candle') {
        const stick: Pt[] = [[px - 7, py - 46], [px + 7, py - 46], [px + 8, py + 10], [px - 8, py + 10]];
        body(stick, 0.06);
        pen.curve([[px - 7, py - 40], [px - 11, py - 30], [px - 8, py - 22]], false, { passes: 2, w: WIDTH.fine });
        pen.curve(oval(px, py + 12, 24, 6, 8), true, { passes: 3 });
        pen.line([px, py - 46], [px, py - 54], { passes: 2, w: WIDTH.fine });
      } else {
        // A pocket lamp: a small box with a glass and a ring.
        body([[px - 20, py - 40], [px + 20, py - 40], [px + 22, py + 12], [px - 22, py + 12]], 0.6);
        const glass = oval(px, py - 62, 15, 20, 9);
        pen.erase(glass);
        pen.curve(glass, true, { passes: 3 });
        pen.curve([[px - 10, py - 82], [px, py - 100], [px + 10, py - 82]], false, { passes: 3 });
      }
      const flame: Pt[] = [[fl[0], fl[1] - 16], [fl[0] + 5, fl[1] - 3], [fl[0] + 3, fl[1] + 6], [fl[0] - 3, fl[1] + 6], [fl[0] - 5, fl[1] - 3]];
      pen.fill(flame, 'gaslight', 0.9);
      pen.curve([...flame, flame[0] as Pt], false, { passes: 2, w: WIDTH.fine });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.2;
        pen.line([fl[0] + Math.cos(a) * 26, fl[1] + Math.sin(a) * 26], [fl[0] + Math.cos(a) * r.range(36, 46), fl[1] + Math.sin(a) * r.range(36, 46)], { passes: 1, w: WIDTH.fine, ink: ground === 'red' || ground === 'flames' ? 'red' : ink });
      }
      hand(px + d * 2, py + 30, 0.05);
    }
  }
}

function skinInkOf(skin: string, ink: Ink): Ink {
  return skin === 'violet' ? 'violet' : skin === 'blue' ? 'blueBlack' : skin === 'graphite' ? 'graphite' : skin === 'red' ? 'red' : ink;
}

/**
 * The colour of skin: bare paper for most; hatched violet, blue-black or
 * graphite until nearly solid for the others. Red is a wash laid over the brow
 * and the eyes that dies away toward the mouth (from the first point of `fade`
 * to the second); the neck and the hands have only a little of it.
 */
function skinTone(pen: Pen, shape: readonly Pt[], skin: string, ink: Ink, k: number, holes: readonly Pt[][], fade?: readonly [Pt, Pt]): void {
  if (skin === 'paper') {
    if (k > 1.2) pen.hatch(shape, { angle: -58, gap: 4.2, holes, over: 1 });
    return;
  }
  if (skin === 'red') {
    if (k < 0.85) {
      pen.hatch(shape, { ink: 'red', angle: -70, gap: 6, holes, w: WIDTH.fine, skip: 0.2 });
      return;
    }
    // Where the drawing itself is in red the wash is kept thin, or the features would be lost in it.
    const thin = ink === 'red' ? 2.3 : 1;
    pen.hatch(shape, { ink: 'red', angle: -64, gap: 1.6 * thin, holes, w: thin > 1 ? WIDTH.fine : WIDTH.line, over: 1, fade });
    pen.hatch(shape, { ink: 'red', angle: -14, gap: 2.4 * thin, holes, w: thin > 1 ? WIDTH.fine : WIDTH.line, over: 1, fade });
    pen.hatch(shape, { ink: 'red', angle: -112, gap: 3.6 * thin, holes, w: WIDTH.fine, over: 1, fade });
    return;
  }
  const colour = skinInkOf(skin, ink);
  const g = (skin === 'violet' ? 2.2 : skin === 'blue' ? 3.0 : 2.6) / Math.min(k, 1.2);
  pen.scribble(shape, { ink: colour, angle: -64, gap: g, w: WIDTH.line, over: 1, holes });
  pen.scribble(shape, { ink: colour, angle: -18, gap: g * 1.3, w: WIDTH.line, over: 1, holes });
  pen.scribble(shape, { ink: colour, angle: -112, gap: g * 1.9, w: WIDTH.fine, over: 1, holes });
  if (skin === 'blue') pen.hatch(shape, { ink: 'ink', angle: -40, gap: 7, w: WIDTH.fine, holes, len: 40, skip: 0.2 });
}

function dressTone(dress: string): number {
  const tones: Record<string, number> = { nightshirt: 0.08, suit: 0.62, travelling_suit: 0.5, frock_coat: 0.86, overcoat: 0.76, uniform: 0.68, dress: 0.5, apron: 0.5, blouse: 0.06, robe: 0.93, cassock: 0.95, leather: 0.95, smock: 0.1, dressing_gown: 0.4, rags: 0.42, jumper: 0.58, tunic: 0.82, shirt: 0.1 };
  return tones[dress] ?? 0.6;
}

interface Bust {
  torso: Pt[];
  nl: Pt;
  nr: Pt;
  sl: Pt;
  sr: Pt;
  bx: number;
  by: number;
  bw: number;
  flip: number;
  colour: boolean;
  lights: Pt[][];
  lying: boolean;
  G: (x: number, y: number) => Pt;
  skinInk: Ink;
  build: string;
  /** Half the width of the neck where it meets the shoulders. */
  neckW: number;
  /** Things to draw once the neck is there, because they stand in front of it. */
  late: (() => void)[];
}

/** The shoulders and chest, dressed. */
function drawDress(pen: Pen, dress: string, b: Bust): void {
  const { torso, bx, by, bw, lights } = b;
  const r = pen.rnd;
  const tone = dressTone(dress);
  const Q = b.G;
  const holes: Pt[][] = [...lights];
  const after: (() => void)[] = [];
  const cxn = bx;
  const neckY = by + 6;
  const bare = (shape: Pt[], outline = 3): Pt[] => {
    holes.push(shape);
    after.push(() => pen.poly(shape, true, { passes: outline }));
    return shape;
  };
  const dots = (from: Pt, to: Pt, n: number, pale: boolean): void => {
    after.push(() => {
      for (let i = 0; i < n; i++) {
        const p = mix(from, to, i / Math.max(1, n - 1));
        if (pale) {
          pen.erase(oval(p[0], p[1], 4, 4, 6));
          pen.curve(oval(p[0], p[1], 3.4, 3.4, 6), true, { passes: 2, w: WIDTH.fine });
        } else pen.specks(p[0], p[1], 0.9, 5, { w: WIDTH.heavy });
      }
    });
  };
  let angle = -62;

  if (dress === 'suit' || dress === 'frock_coat') {
    const deep = dress === 'suit' ? 96 : 130;
    const open = dress === 'suit' ? 30 : 40;
    // The shirt front, the collar and the tie; then the lapels over them.
    const shirt = bare([Q(cxn - open, neckY), Q(cxn + open, neckY), Q(cxn + 4, neckY + deep), Q(cxn - 4, neckY + deep)]);
    after.push(() => {
      const knot: Pt[] = dress === 'suit' ? [Q(cxn - 9, neckY + 12), Q(cxn + 9, neckY + 12), Q(cxn + 6, neckY + 30), Q(cxn + 12, neckY + deep - 6), Q(cxn - 12, neckY + deep - 6), Q(cxn - 6, neckY + 30)] : [Q(cxn - 22, neckY + 10), Q(cxn + 22, neckY + 10), Q(cxn + 16, neckY + 44), Q(cxn, neckY + 36), Q(cxn - 16, neckY + 44)];
      pen.tone(knot, 0.88, { angle: -70 });
      pen.poly(knot, true, { passes: 3 });
      // Collar points; the frock coat's stand up to the jaw.
      for (const s of [-1, 1]) {
        const c: Pt[] = dress === 'suit' ? [Q(cxn + s * open, neckY - 2), Q(cxn + s * 4, neckY + 8), Q(cxn + s * 20, neckY + 28)] : [Q(cxn + s * (open - 4), neckY - 18), Q(cxn + s * 8, neckY + 6), Q(cxn + s * 26, neckY + 12)];
        pen.erase(c);
        pen.poly(c, true, { passes: 3 });
      }
      for (const s of [-1, 1]) {
        const lapel: Pt[] = [Q(cxn + s * open, neckY - 2), Q(cxn + s * (open + (dress === 'suit' ? 34 : 46)), neckY + deep * 0.42), Q(cxn + s * (open + 14), neckY + deep * 0.5), Q(cxn + s * 4, neckY + deep)];
        pen.poly(lapel, false, { passes: 3, w: WIDTH.line });
        if (dress === 'frock_coat') pen.hatch([...lapel], { ink: 'paper', gap: 5, angle: -30, w: WIDTH.fine });
      }
      void shirt;
    });
    dots(Q(cxn + 6, neckY + deep + 14), Q(cxn + 8, neckY + deep + 80), 2, tone > 0.7);
  } else if (dress === 'travelling_suit') {
    // Buttoned to the neck, with a strap, a tab and flapped pockets: fitted, practical, and one cannot say for what.
    const band = bare([Q(cxn - 34, neckY - 12), Q(cxn + 34, neckY - 12), Q(cxn + 38, neckY + 8), Q(cxn - 38, neckY + 8)], 3);
    void band;
    after.push(() => {
      pen.line(Q(cxn - 116 * bw, by + 40), Q(cxn + 60, 404), { passes: 3, w: WIDTH.bold });
      pen.line(Q(cxn - 104 * bw, by + 36), Q(cxn + 74, 404), { passes: 2 });
      for (const s of [-1, 1]) {
        const p: Pt[] = [Q(cxn + s * 46, neckY + 70), Q(cxn + s * 96, neckY + 66), Q(cxn + s * 96, neckY + 84), Q(cxn + s * 71, neckY + 94), Q(cxn + s * 46, neckY + 86)];
        pen.erase(p);
        pen.hatch(p, { gap: 3.4, angle: -30 });
        pen.poly(p, true, { passes: 3 });
        pen.specks((p[3] as Pt)[0], (p[3] as Pt)[1] - 8, 0.9, 4, { w: WIDTH.heavy });
      }
      pen.line(Q(cxn - 26, neckY + 20), Q(cxn - 30, 404), { passes: 1, w: WIDTH.fine });
      pen.line(Q(cxn + 26, neckY + 20), Q(cxn + 30, 404), { passes: 1, w: WIDTH.fine });
    });
    dots(Q(cxn, neckY + 20), Q(cxn + 2, neckY + 110), 4, false);
    angle = -48;
  } else if (dress === 'overcoat') {
    // The collar turned up to the jaw.
    for (const s of [-1, 1]) {
      const flap: Pt[] = [Q(cxn + s * 26, neckY - 48), Q(cxn + s * 78, neckY - 20), Q(cxn + s * 70, neckY + 46), Q(cxn + s * 6, neckY + 30)];
      after.push(() => {
        pen.erase(flap, 1);
        pen.tone(flap, 0.5, { angle: s > 0 ? -30 : -150 });
        pen.poly(flap, true, { passes: 4, w: WIDTH.bold });
      });
    }
    dots(Q(cxn - 26, neckY + 70), Q(cxn - 30, neckY + 150), 3, true);
    dots(Q(cxn + 26, neckY + 70), Q(cxn + 30, neckY + 150), 3, true);
    after.push(() => pen.line(Q(cxn + 2, neckY + 34), Q(cxn - 2, 404), { passes: 3 }));
  } else if (dress === 'uniform') {
    const band = bare([Q(cxn - 38, neckY - 22), Q(cxn + 38, neckY - 22), Q(cxn + 42, neckY + 8), Q(cxn - 42, neckY + 8)]);
    after.push(() => {
      for (const s of [-1, 1]) pen.tone([Q(cxn + s * 12, neckY - 18), Q(cxn + s * 34, neckY - 18), Q(cxn + s * 36, neckY + 4), Q(cxn + s * 12, neckY + 4)], 0.8, { angle: -80 });
      void band;
      pen.line(Q(cxn, neckY + 10), Q(cxn, 404), { passes: 2 });
    });
    for (const s of [-1, 1]) bare([Q(cxn + s * 62 * bw, by + 16), Q(cxn + s * 122 * bw, by + 30), Q(cxn + s * 118 * bw, by + 48), Q(cxn + s * 58 * bw, by + 32)]);
    dots(Q(cxn + 10, neckY + 28), Q(cxn + 10, neckY + 140), 5, true);
    after.push(() => pen.line(Q(cxn - 120 * bw, by + 50), Q(cxn + 50, 404), { passes: 3, w: WIDTH.bold }));
  } else if (dress === 'dress' || dress === 'apron') {
    // A high neck with a frill and a brooch; shoulders gathered into puffs.
    after.push(() => {
      const frill: Pt[] = [];
      for (let i = 0; i <= 10; i++) frill.push(Q(cxn - 36 + i * 7.2, neckY - 6 + (i % 2 === 0 ? 0 : 9)));
      pen.poly(frill, false, { passes: 3 });
      pen.curve(oval(Q(cxn, neckY + 20)[0], Q(cxn, neckY + 20)[1], 7, 9, 7), true, { passes: 3 });
      for (const s of [-1, 1]) pen.curve([Q(cxn + s * 60 * bw, by + 20), Q(cxn + s * 100 * bw, by + 4), Q(cxn + s * 136 * bw, by + 36), Q(cxn + s * 128 * bw, by + 90)], false, { passes: 3 });
    });
    if (dress === 'apron') {
      const bib = bare([Q(cxn - 44, neckY + 52), Q(cxn + 44, neckY + 52), Q(cxn + 60, 410), Q(cxn - 60, 410)]);
      for (const s of [-1, 1]) bare([Q(cxn + s * 44, neckY + 52), Q(cxn + s * 30, neckY + 52), Q(cxn + s * 52 * bw, by + 10), Q(cxn + s * 66 * bw, by + 13)], 2);
      after.push(() => pen.hatch(bib, { gap: 9, angle: -84, w: WIDTH.fine, skip: 0.3 }));
    }
    angle = -76;
  } else if (dress === 'blouse') {
    after.push(() => {
      // Gathers running down from a yoke, a small collar and its bow.
      for (let i = -5; i <= 5; i++) pen.line(Q(cxn + i * 14, neckY + 26 + Math.abs(i) * 2), Q(cxn + i * 24, 400), { passes: 1, w: WIDTH.fine, wob: 1.8 });
      pen.curve([Q(cxn - 70 * bw, by + 26), Q(cxn, neckY + 30), Q(cxn + 70 * bw, by + 26)], false, { passes: 3 });
      for (const s of [-1, 1]) {
        const loop: Pt[] = [Q(cxn, neckY + 8), Q(cxn + s * 26, neckY - 4), Q(cxn + s * 30, neckY + 18), Q(cxn, neckY + 12)];
        pen.erase(loop);
        pen.tone(loop, 0.7, { angle: -20 });
        pen.poly(loop, true, { passes: 3 });
        pen.curve([Q(cxn + s * 60 * bw, by + 20), Q(cxn + s * 104 * bw, by + 2), Q(cxn + s * 138 * bw, by + 40)], false, { passes: 3 });
      }
    });
  } else if (dress === 'robe') {
    // Black, with the two white bands at the throat, and folds that are left as bare lines.
    for (const s of [-1, 1]) bare([Q(cxn + s * 2, neckY), Q(cxn + s * 24, neckY), Q(cxn + s * 28, neckY + 64), Q(cxn + s * 3, neckY + 64)]);
    after.push(() => {
      for (let i = -3; i <= 3; i++) if (i !== 0) pen.line(Q(cxn + i * 30, neckY + 40), Q(cxn + i * 44, 404), { ink: 'paper', passes: 1, w: WIDTH.line, wob: 2 });
      pen.curve([Q(cxn - 60, neckY - 4), Q(cxn, neckY + 12), Q(cxn + 60, neckY - 4)], false, { passes: 3 });
    });
  } else if (dress === 'cassock') {
    bare([Q(cxn - 12, neckY - 16), Q(cxn + 12, neckY - 16), Q(cxn + 12, neckY + 4), Q(cxn - 12, neckY + 4)]);
    after.push(() => pen.poly([Q(cxn - 40, neckY + 6), Q(cxn - 38, neckY - 18), Q(cxn + 38, neckY - 18), Q(cxn + 40, neckY + 6)], false, { passes: 4, w: WIDTH.bold }));
    dots(Q(cxn, neckY + 20), Q(cxn, neckY + 150), 9, true);
  } else if (dress === 'leather') {
    // Bare shoulders and chest; the leather starts low, held by two straps.
    const chest = bare([Q(cxn - 150, by - 30), Q(cxn + 150, by - 30), Q(cxn + 150, neckY + 86), Q(cxn + 40, neckY + 100), Q(cxn - 40, neckY + 100), Q(cxn - 150, neckY + 86)], 0);
    after.push(() => {
      pen.curve([Q(cxn - 150 * bw, neckY + 80), Q(cxn - 40, neckY + 102), Q(cxn + 40, neckY + 102), Q(cxn + 150 * bw, neckY + 80)], false, { passes: 4, w: WIDTH.bold });
      for (const s of [-1, 1]) {
        const strap: Pt[] = [Q(cxn + s * 46, neckY + 98), Q(cxn + s * 70, neckY + 94), Q(cxn + s * 84 * bw, by + 18), Q(cxn + s * 62 * bw, by + 14)];
        pen.tone(strap, 0.92, { angle: -70 });
        pen.poly(strap, true, { passes: 3 });
        // Collarbones.
        pen.curve([Q(cxn + s * 12, neckY + 22), Q(cxn + s * 50, neckY + 14), Q(cxn + s * 100 * bw, by + 30)], false, { passes: 2, w: WIDTH.line });
        pen.specks(Q(cxn + s * 58, neckY + 92)[0], Q(cxn + s * 58, neckY + 92)[1], 1.2, 5, { ink: 'paper', w: WIDTH.heavy });
      }
      pen.hatch(chest, { ink: b.skinInk, gap: 6, angle: -66, skip: 0.2, w: WIDTH.fine });
      pen.line(Q(cxn, neckY + 30), Q(cxn + 1, neckY + 92), { passes: 2, w: WIDTH.fine });
      pen.poly([torso[0] as Pt, torso[1] as Pt, torso[2] as Pt], false, { passes: 3 });
      pen.poly([torso[5] as Pt, torso[6] as Pt, torso[7] as Pt], false, { passes: 3 });
    });
  } else if (dress === 'nightshirt' || dress === 'smock') {
    // Loose and pale: a slit at the neck, a few long folds.
    const wide = dress === 'smock' ? 60 : 34;
    const slit = bare([Q(cxn - wide, neckY - 4), Q(cxn + wide, neckY - 4), Q(cxn + 4, neckY + (dress === 'smock' ? 78 : 96)), Q(cxn - 4, neckY + (dress === 'smock' ? 78 : 96))], 3);
    after.push(() => {
      pen.hatch(slit, { ink: b.skinInk, gap: 5, angle: -70, w: WIDTH.fine });
      for (const dx of [-84, -40, 46, 90]) pen.curve([Q(cxn + dx * bw, by + 40), Q(cxn + dx * bw * 1.1 + r.gauss() * 4, by + 90), Q(cxn + dx * bw * 1.2, 404)], false, { passes: 2, w: WIDTH.fine, wob: 2 });
      if (dress === 'nightshirt') dots(Q(cxn + 2, neckY + 108), Q(cxn + 2, neckY + 150), 2, false);
      else {
        // Paint on it.
        for (let i = 0; i < 5; i++) pen.blot(cxn + r.range(-110, 110) * bw, by + r.range(60, 120), r.range(3, 7), i % 2 === 0 ? 'red' : i === 1 ? 'violet' : 'blot');
      }
    });
  } else if (dress === 'dressing_gown') {
    // A shawl collar crossing over, a cord, and stripes.
    for (const s of [-1, 1]) {
      const lap: Pt[] = [Q(cxn + s * 30, neckY - 6), Q(cxn + s * 62, neckY + 10), Q(cxn - s * 6, neckY + 150), Q(cxn - s * 30, neckY + 140)];
      after.push(() => {
        pen.erase(lap);
        pen.hatch(lap, { gap: 4.4, angle: s > 0 ? -30 : -150 });
        pen.poly(lap, true, { passes: 3 });
      });
    }
    after.push(() => {
      for (let i = -4; i <= 4; i++) pen.line(Q(cxn + i * 34, by + 30 + Math.abs(i) * 4), Q(cxn + i * 38, 404), { ink: 'paper', passes: 1, w: WIDTH.bold, wob: 1.5 });
    });
    angle = -84;
  } else if (dress === 'rags') {
    // Torn at the neck, patched, with holes.
    const tear: Pt[] = [];
    for (let i = 0; i <= 8; i++) tear.push(Q(cxn - 52 + i * 13, neckY - 4 + (i % 2 === 0 ? 0 : 20 + r.range(0, 22))));
    bare([...tear, Q(cxn + 52, neckY - 12), Q(cxn - 52, neckY - 12)], 2);
    for (const [dx, dy] of [[-70, 80], [50, 110]] as [number, number][]) bare(oval(Q(cxn + dx * bw, by + dy)[0], Q(cxn + dx * bw, by + dy)[1], 14, 10, 7, 0.4), 2);
    after.push(() => {
      const patch: Pt[] = [Q(cxn + 20, by + 50), Q(cxn + 76, by + 44), Q(cxn + 80, by + 96), Q(cxn + 24, by + 100)];
      pen.hatch(patch, { gap: 3, angle: 20 });
      pen.poly(patch, true, { passes: 2 });
      // Stitches round the patch.
      for (let i = 0; i < 4; i++) pen.line(mix(patch[i] as Pt, patch[(i + 1) % 4] as Pt, 0.3), [mix(patch[i] as Pt, patch[(i + 1) % 4] as Pt, 0.3)[0] + 6, mix(patch[i] as Pt, patch[(i + 1) % 4] as Pt, 0.3)[1] - 6], { passes: 2, w: WIDTH.fine });
    });
  } else if (dress === 'jumper' || dress === 'shirt') {
    // Both have a band close round the base of the neck: the jumper's deep and ribbed, the shirt's narrow.
    const knit = dress === 'jumper';
    const half = b.neckW + (knit ? 8 : 5);
    const deep = knit ? 17 : 9;
    /** How far the band dips at x, measured out from the middle. */
    const dip = (x: number): number => 9 - 17 * (x / half) * (x / half);
    const top: Pt[] = [];
    const bottom: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(-half, half, i / 8);
      top.push(Q(cxn + x, neckY + dip(x)));
      bottom.push(Q(cxn + x * 1.14, neckY + dip(x) + deep));
    }
    const band = [...top, ...bottom.reverse()];
    holes.push(band);
    b.late.push(() => {
      pen.erase(band);
      if (knit) {
        for (let i = 0; i <= 14; i++) {
          const x = lerp(-half, half, i / 14);
          pen.line(Q(cxn + x, neckY + dip(x) + 1), Q(cxn + x * 1.14, neckY + dip(x) + deep - 1), { passes: 1, w: WIDTH.fine, over: 0, wob: 0.6 });
        }
      }
      pen.poly(band, true, { passes: 3 });
    });
    if (knit) {
      after.push(() => {
        // The knit: ribs ruled down the chest, and the seam where each sleeve is set in.
        for (let i = -6; i <= 6; i++) pen.line(Q(cxn + i * 19 * bw, neckY + 30 + Math.abs(i) * 5), Q(cxn + i * 23 * bw, 404), { passes: 1, w: WIDTH.fine, wob: 1.6 });
        for (const s of [-1, 1]) pen.curve([Q(cxn + s * 96 * bw, by + 26), Q(cxn + s * 108 * bw, by + 70), Q(cxn + s * 100 * bw, 404)], false, { passes: 2, w: WIDTH.line });
      });
    } else {
      after.push(() => {
        // A short front laced shut, gathers under the band, and the cloth hanging in a few long folds.
        const y0 = neckY + deep + 8;
        const y1 = neckY + 104;
        for (const s of [-1, 1]) pen.line(Q(cxn + s * 8, y0), Q(cxn + s * 7, y1), { passes: 2, w: WIDTH.line });
        for (let i = 0; i < 5; i++) {
          const y = lerp(y0 + 8, y1 - 10, i / 4);
          pen.line(Q(cxn - 7, y - 6), Q(cxn + 7, y + 6), { passes: 1, w: WIDTH.fine, over: 1 });
          pen.line(Q(cxn + 7, y - 6), Q(cxn - 7, y + 6), { passes: 1, w: WIDTH.fine, over: 1 });
        }
        pen.line(Q(cxn - 9, y1), Q(cxn + 9, y1), { passes: 3 });
        for (let i = -4; i <= 4; i++) if (i !== 0) pen.line(Q(cxn + i * (half / 4.6), neckY + dip(i * (half / 4.6)) + deep + 3), Q(cxn + i * (half / 3.6), neckY + dip(i * (half / 4.6)) + deep + 20), { passes: 1, w: WIDTH.fine, over: 1 });
        for (const dx of [-86, -44, 48, 92]) pen.curve([Q(cxn + dx * bw, by + 40), Q(cxn + dx * bw * 1.1 + r.gauss() * 4, by + 90), Q(cxn + dx * bw * 1.2, 404)], false, { passes: 2, w: WIDTH.fine, wob: 2 });
      });
    }
    angle = knit ? -80 : -62;
  } else if (dress === 'tunic') {
    // A collar standing to the jaw and open a little at the throat, a yoke with its row of studs, and the shoulders gathered into puffs.
    const half = b.neckW + 4;
    const collar: Pt[] = [Q(cxn - half, neckY - 32), Q(cxn - 6, neckY - 25), Q(cxn, neckY - 4), Q(cxn + 6, neckY - 25), Q(cxn + half, neckY - 32), Q(cxn + half + 6, neckY + 8), Q(cxn, neckY + 17), Q(cxn - half - 6, neckY + 8)];
    holes.push(collar);
    b.late.push(() => {
      pen.erase(collar);
      pen.hatch(collar, { gap: 3.6, angle: -84, w: WIDTH.fine });
      pen.poly(collar, true, { passes: 3 });
      pen.line(Q(cxn, neckY - 4), Q(cxn, neckY + 17), { passes: 2 });
    });
    const yoke: Pt[] = [Q(cxn - 122 * bw, by + 36), Q(cxn - 56 * bw, neckY + 44), Q(cxn, neckY + 66), Q(cxn + 56 * bw, neckY + 44), Q(cxn + 122 * bw, by + 36)];
    after.push(() => {
      pen.curve(yoke, false, { passes: 3, w: WIDTH.bold });
      pen.curve(yoke.map((q) => [q[0], q[1] + 10] as Pt), false, { passes: 2 });
      for (const s of [-1, 1]) {
        pen.curve([Q(cxn + s * 62 * bw, by + 18), Q(cxn + s * 104 * bw, by), Q(cxn + s * 140 * bw, by + 36), Q(cxn + s * 130 * bw, by + 92)], false, { passes: 3 });
        for (const k of [0.3, 0.55, 0.8]) pen.curve([Q(cxn + s * (70 + 44 * k) * bw, by + 12 + k * 14), Q(cxn + s * (86 + 48 * k) * bw, by + 50 + k * 10), Q(cxn + s * (80 + 50 * k) * bw, by + 92)], false, { ink: 'paper', passes: 1, w: WIDTH.line, wob: 1.6 });
      }
      pen.line(Q(cxn, neckY + 78), Q(cxn + 1, 404), { ink: 'paper', passes: 1, w: WIDTH.line });
    });
    dots(Q(cxn - 104 * bw, by + 46), Q(cxn - 14 * bw, neckY + 66), 5, true);
    dots(Q(cxn + 14 * bw, neckY + 66), Q(cxn + 104 * bw, by + 46), 5, true);
    angle = -70;
  }

  // The cloth itself.
  pen.tone(torso, tone, { angle, holes, over: 4, wob: 1.4 });
  if (dress === 'travelling_suit') pen.scribble(torso, { angle: 30, gap: 9, holes, w: WIDTH.fine });
  if (dress === 'rags') pen.hatch(torso, { angle: 10, gap: 9, holes, len: 30, skip: 0.4 });
  if (dress === 'dress' || dress === 'apron') pen.hatch(torso, { angle: -20, gap: 11, holes, len: 140, skip: 0.3, w: WIDTH.fine });
  if (b.colour && tone > 0.2) pen.hatch(torso, { ink: 'red', angle: -34, gap: 8, holes, w: WIDTH.fine, len: 80, skip: 0.2 });
  // The line of the shoulders, gone over.
  if (dress !== 'leather') {
    pen.curve([torso[0] as Pt, torso[1] as Pt, torso[2] as Pt, mix(torso[2] as Pt, torso[3] as Pt, 0.5), torso[3] as Pt], false, { passes: 3, wob: 2.2 });
    pen.curve([torso[7] as Pt, torso[6] as Pt, torso[5] as Pt, mix(torso[5] as Pt, torso[4] as Pt, 0.5), torso[4] as Pt], false, { passes: 3, wob: 2.2 });
  }
  for (const draw of after) draw();
}
