// Standing people for plates: thin, long, hatched, with a small dark head and
// large hands, after the owner's standing figure. A body is a spine and eight
// limb segments held in one of about a dozen poses; people are told apart by
// build, hat, beard, dress and what they carry, all read from the Look.
// The cover's figure is the same man drawn very large.

import type { Look } from '../contracts.ts';
import type { Ink, Pt, Rng } from './pen.ts';
import { Pen, WIDTH, clamp, grow, hull, makeRng, mix, oval, strip } from './pen.ts';

export interface FigureSpec {
  /** Where the feet are, and the height of a standing adult there. */
  x: number;
  y: number;
  scale: number;
  /** The character id: seeds the hand, so the same person is always drawn the same. */
  character: string;
  look: Look;
  /** A pose forced by the place; otherwise the look's pose. */
  pose?: string;
  /** -1 faces the left of the page, 1 the right. */
  facing?: -1 | 1;
  /** Drawn on a Court page: a band of bare paper is left round the figure. */
  court?: boolean;
  /** No face at all: K. */
  faceless?: boolean;
}

interface Pose {
  /** Lean of the spine forward from upright, in radians. */
  lean: number;
  /** Extra forward tilt of the head. */
  nod: number;
  /** Each limb: the angle of its upper half from straight down (positive = forward), then how far the lower half bends on from that. */
  backArm: readonly [number, number];
  frontArm: readonly [number, number];
  backLeg: readonly [number, number];
  frontLeg: readonly [number, number];
  /** The whole figure turned on its side. */
  lying?: boolean;
}

const POSES: Readonly<Record<string, Pose>> = {
  standing: { lean: 0.02, nod: 0.05, backArm: [-0.05, 0.1], frontArm: [0.07, 0.14], backLeg: [-0.05, 0], frontLeg: [0.07, 0] },
  // Variants of standing, chosen by the character's seed.
  standing_pocket: { lean: 0.03, nod: 0.08, backArm: [-0.12, 0.2], frontArm: [0.28, -0.75], backLeg: [-0.04, 0], frontLeg: [0.1, 0.06] },
  standing_clasped: { lean: 0.05, nod: 0.12, backArm: [0.18, 0.55], frontArm: [0.2, 0.3], backLeg: [-0.06, 0], frontLeg: [0.05, 0] },
  sitting: { lean: 0.06, nod: 0.1, backArm: [0.3, 0.95], frontArm: [0.38, 0.9], backLeg: [1.46, -1.42], frontLeg: [1.52, -1.4] },
  bowed: { lean: 0.62, nod: 0.5, backArm: [0.08, 0.3], frontArm: [0.22, 0.35], backLeg: [-0.08, 0], frontLeg: [0.04, 0.05] },
  kneeling: { lean: 0.14, nod: 0.2, backArm: [0.55, 1.05], frontArm: [0.66, 1.0], backLeg: [0.06, -1.6], frontLeg: [0.16, -1.66] },
  leaning: { lean: -0.16, nod: 0.26, backArm: [0.28, 1.5], frontArm: [0.3, 1.38], backLeg: [0.2, 0], frontLeg: [0.36, -0.3] },
  arms_out: { lean: 0, nod: -0.05, backArm: [-1.85, -0.25], frontArm: [1.85, 0.25], backLeg: [-0.12, 0], frontLeg: [0.12, 0] },
  carrying: { lean: -0.07, nod: 0.02, backArm: [0.42, 1.2], frontArm: [0.55, 1.1], backLeg: [-0.06, 0], frontLeg: [0.1, 0.05] },
  lying: { lean: 0, nod: -0.1, backArm: [-0.05, 0.1], frontArm: [0.3, 0.9], backLeg: [0, 0], frontLeg: [0.12, -0.2], lying: true },
  // Poses a prop asks for.
  holding_up: { lean: 0.02, nod: 0.05, backArm: [-0.07, 0.16], frontArm: [1.0, 1.25], backLeg: [-0.05, 0], frontLeg: [0.07, 0] },
  with_cane: { lean: 0.06, nod: 0.1, backArm: [-0.07, 0.16], frontArm: [0.42, 0.25], backLeg: [-0.05, 0], frontLeg: [0.07, 0] },
};

interface Dress {
  /** Height of the hem, as a fraction of the figure's height (0 = the floor, 0.5 = the hips). */
  hem: number;
  /** How far the skirts stand out at the hem. */
  flare: number;
  tone: number;
  sleeves: 'long' | 'bare' | 'wide';
  legs: 'trousers' | 'bare' | 'skirt';
  front: 'lapel' | 'buttons' | 'wrap' | 'plain' | 'apron' | 'belt' | 'collar' | 'blouse' | 'open';
  ragged?: boolean;
}

const DRESSES: Readonly<Record<string, Dress>> = {
  nightshirt: { hem: 0.15, flare: 0.8, tone: 0.1, sleeves: 'wide', legs: 'bare', front: 'plain' },
  suit: { hem: 0.44, flare: 0.25, tone: 0.62, sleeves: 'long', legs: 'trousers', front: 'lapel' },
  travelling_suit: { hem: 0.41, flare: 0.3, tone: 0.5, sleeves: 'long', legs: 'trousers', front: 'belt' },
  frock_coat: { hem: 0.27, flare: 0.5, tone: 0.86, sleeves: 'long', legs: 'trousers', front: 'lapel' },
  overcoat: { hem: 0.13, flare: 0.75, tone: 0.76, sleeves: 'long', legs: 'trousers', front: 'buttons' },
  uniform: { hem: 0.42, flare: 0.2, tone: 0.7, sleeves: 'long', legs: 'trousers', front: 'belt' },
  dress: { hem: 0.015, flare: 1.5, tone: 0.5, sleeves: 'long', legs: 'skirt', front: 'plain' },
  apron: { hem: 0.015, flare: 1.4, tone: 0.5, sleeves: 'long', legs: 'skirt', front: 'apron' },
  blouse: { hem: 0.015, flare: 1.3, tone: 0.62, sleeves: 'wide', legs: 'skirt', front: 'blouse' },
  robe: { hem: 0.0, flare: 1.25, tone: 0.9, sleeves: 'wide', legs: 'skirt', front: 'collar' },
  cassock: { hem: 0.0, flare: 0.75, tone: 0.93, sleeves: 'long', legs: 'skirt', front: 'collar' },
  leather: { hem: 0.4, flare: 0.15, tone: 0.95, sleeves: 'bare', legs: 'trousers', front: 'open' },
  smock: { hem: 0.3, flare: 0.8, tone: 0.12, sleeves: 'wide', legs: 'bare', front: 'plain' },
  dressing_gown: { hem: 0.08, flare: 0.9, tone: 0.4, sleeves: 'wide', legs: 'bare', front: 'wrap' },
  rags: { hem: 0.24, flare: 0.6, tone: 0.5, sleeves: 'long', legs: 'trousers', front: 'plain', ragged: true },
  jumper: { hem: 0.47, flare: 0.1, tone: 0.58, sleeves: 'long', legs: 'trousers', front: 'plain' },
  tunic: { hem: 0.36, flare: 0.4, tone: 0.82, sleeves: 'wide', legs: 'trousers', front: 'collar' },
  shirt: { hem: 0.43, flare: 0.22, tone: 0.1, sleeves: 'wide', legs: 'trousers', front: 'plain' },
};

const UP_PROPS = new Set(['candle', 'lamp', 'snuffbox', 'crayon', 'rod']);
const FRONT_PROPS = new Set(['tub', 'tray', 'papers']);

/** Draws one person on the pen's page. */
export function drawFigure(pen: Pen, f: FigureSpec): void {
  const look = f.look;
  const r: Rng = makeRng('figure/' + f.character);
  const build = look['build'] ?? 'medium';
  const age = look['age'] ?? 'middle';
  const turn = look['turn'] ?? 'three_quarter';
  const medium = look['medium'] ?? 'pen';
  const dress = DRESSES[look['dress'] ?? 'suit'] ?? (DRESSES['suit'] as Dress);
  const dressName = look['dress'] ?? 'suit';
  const prop = look['prop'] ?? 'none';
  const hat = look['head'] ?? 'bare';
  const hair = look['hair'] ?? 'short';
  const beard = look['face'] ?? 'clean';
  const skin = look['skin'] ?? 'paper';
  const ground = look['ground'] ?? 'none';
  const eyes = look['eyes'] ?? 'plain';
  const extra = look['extra'] ?? 'none';
  const facing = f.facing ?? 1;
  const ink: Ink = medium === 'pencil' ? 'graphite' : medium === 'red' ? 'red' : r.chance(0.25) ? 'blueBlack' : 'ink';

  // Which pose: the place's, else the look's, else what the prop asks, else one of the ways of standing.
  let poseName = f.pose ?? look['pose'] ?? 'standing';
  if (poseName === 'standing' && f.pose === undefined) {
    if (UP_PROPS.has(prop)) poseName = 'holding_up';
    else if (FRONT_PROPS.has(prop)) poseName = 'carrying';
    else if (prop === 'cane') poseName = 'with_cane';
    else if (prop === 'none' || prop === 'cigar') poseName = r.pick(['standing', 'standing', 'standing_pocket', 'standing_clasped']);
  }
  const pose = POSES[poseName] ?? (POSES['standing'] as Pose);

  // Build.
  const S = f.scale * (build === 'tall' ? 1.07 : build === 'small' ? 0.83 : build === 'bent' ? 0.95 : 1) * r.range(0.98, 1.02);
  const wide = (build === 'stout' ? 1.5 : build === 'slight' ? 0.82 : build === 'small' ? 0.95 : build === 'tall' ? 0.95 : 1) * (turn === 'front' ? 1.12 : turn === 'profile' ? 0.72 : 1);
  const headK = build === 'small' ? 1.16 : build === 'stout' ? 1.06 : 1;
  // The old stoop; the young hold themselves a little too straight.
  const lean = pose.lean + (build === 'bent' ? 0.3 : 0) + (age === 'old' ? 0.08 : age === 'young' ? -0.03 : 0);
  const nod = pose.nod + (build === 'bent' ? 0.25 : 0) + (age === 'old' ? 0.08 : 0);

  const prevUnit = pen.unit;
  const prevInk = pen.ink;
  // The pen does not grow with the figure: a big figure is drawn with a slightly broader point and many more strokes.
  pen.unit = clamp(Math.sqrt(f.scale / 250), 0.75, 2.2);
  pen.ink = ink;
  const u = pen.unit;

  // ---- the skeleton, in the figure's own space: x forward (the way it faces), y up, 1 = its height.
  type V = readonly [number, number];
  const dir = (a: number): V => [Math.sin(a), -Math.cos(a)];
  const add = (p: V, d: V, len: number): V => [p[0] + d[0] * len, p[1] + d[1] * len];
  const hip: V = [0, 0.52];
  const up: V = [Math.sin(lean), Math.cos(lean)];
  const fwd: V = [Math.cos(lean), -Math.sin(lean)];
  const neck: V = add(hip, up, 0.325);
  const headUp: V = [Math.sin(lean + nod), Math.cos(lean + nod)];
  const chin: V = add(neck, headUp, 0.05);
  const headC: V = add(chin, headUp, 0.055 * headK);
  const sw = 0.068 * wide;
  const hw = 0.05 * wide;
  const limb = (from: V, angles: readonly [number, number], l0: number, l1: number): [V, V, V] => {
    const mid = add(from, dir(angles[0]), l0);
    return [from, mid, add(mid, dir(angles[0] + angles[1]), l1)];
  };
  // Shoulders slope down from the neck; the far one is a little foreshortened.
  const shoulderB = add(add(neck, fwd, -sw), up, -0.03);
  const shoulderF = add(add(neck, fwd, sw * (turn === 'front' ? 1 : 0.86)), up, -0.03);
  const hipB = add(hip, fwd, -hw * 0.9);
  const hipF = add(hip, fwd, hw * 0.9);
  const armB = limb(add(add(shoulderB, up, -0.012), fwd, sw * 0.12), pose.backArm, 0.172, 0.155);
  const armF = limb(add(add(shoulderF, up, -0.012), fwd, -sw * 0.12), pose.frontArm, 0.172, 0.155);
  const legB = limb(add(hip, fwd, -hw * 0.45), pose.backLeg, 0.26, 0.26);
  const legF = limb(add(hip, fwd, hw * 0.45), pose.frontLeg, 0.26, 0.26);

  // ---- onto the page: turned to face its way, laid down if lying, and the lowest point put on the floor.
  const all: V[] = [...armB, ...armF, ...legB, ...legF, hip, neck, add(headC, headUp, 0.06)];
  let place: (p: V) => Pt;
  if (pose.lying) {
    // Laid along the floor, head away from the way it faces.
    place = (p) => [f.x - facing * (p[1] - 0.5) * S, f.y - (p[0] + 0.06) * S];
  } else {
    let low = Infinity;
    for (const p of all) if (p[1] < low) low = p[1];
    const footX = (legB[2][0] + legF[2][0]) / 2;
    const baseX = poseName === 'sitting' ? hip[0] : poseName === 'kneeling' ? legF[1][0] : footX;
    place = (p) => [f.x + facing * (p[0] - baseX) * S, f.y - (p[1] - low) * S];
  }
  const P = place;
  const seg = (a: V, b: V, w0: number, w1: number): Pt[] => strip(P(a), P(b), w0 * S, w1 * S);

  // ---- the parts, as shapes.
  const thick = wide > 1.2 ? 1.25 : wide < 0.9 ? 0.88 : 1;
  const sleeveW = (dress.sleeves === 'wide' ? 0.052 : dress.sleeves === 'bare' ? 0.03 : 0.04) * thick;
  const armShapes = (a: [V, V, V]): Pt[][] => [seg(a[0], a[1], sleeveW, sleeveW * 0.92), seg(a[1], a[2], sleeveW * 0.95, sleeveW * (dress.sleeves === 'wide' ? 1.15 : 0.74))];
  const handOf = (a: [V, V, V]): Pt[] => {
    const d0: V = [a[2][0] - a[1][0], a[2][1] - a[1][1]];
    const len = Math.hypot(d0[0], d0[1]) || 1;
    const tip = add(a[2], [d0[0] / len, d0[1] / len], 0.062);
    const m = mix(P(a[2]), P(tip), 0.5);
    const ang = Math.atan2(P(tip)[1] - P(a[2])[1], P(tip)[0] - P(a[2])[0]);
    return oval(m[0], m[1], 0.036 * S, 0.021 * S, 9, ang);
  };
  const legW = (dress.legs === 'bare' ? 0.028 : 0.044) * thick;
  const legShapes = (l: [V, V, V]): Pt[][] => [seg(l[0], l[1], legW * 1.15, legW), seg(l[1], l[2], legW, legW * 0.72)];
  const footOf = (l: [V, V, V]): Pt[] => {
    const a = P(l[2]);
    const flat = pose.lying;
    const toe: Pt = flat ? [a[0] + facing * 0.012 * S, a[1] - 0.06 * S] : [a[0] + facing * 0.062 * S, a[1] + 0.004 * S];
    const heel: Pt = flat ? [a[0] - facing * 0.01 * S, a[1] + 0.01 * S] : [a[0] - facing * 0.018 * S, a[1] + 0.004 * S];
    const top: Pt = flat ? [a[0] - facing * 0.024 * S, a[1] - 0.02 * S] : [a[0] + facing * 0.004 * S, a[1] - 0.03 * S];
    return [heel, top, toe];
  };
  // The trunk: shoulders to hips, and the skirts of the coat on down to the hem.
  const belly = build === 'stout' ? 0.05 : 0.012;
  const waistB = add(mix(shoulderB as Pt, hipB as Pt, 0.62) as V, fwd, -0.004);
  const waistF = add(mix(shoulderF as Pt, hipF as Pt, 0.62) as V, fwd, belly);
  const hemT = clamp((0.52 - dress.hem) / 0.52, 0, 1);
  const along = (l: [V, V, V], t: number): V => (t <= 0.5 ? (mix(l[0] as Pt, l[1] as Pt, t * 2) as V) : (mix(l[1] as Pt, l[2] as Pt, t * 2 - 1) as V));
  const flare = dress.flare * 0.05 * (0.6 + wide * 0.4);
  const backmost = legB;
  const frontmost = legF;
  const hemB = add(along(backmost, hemT), [-1, 0], flare * hemT + hw * 0.5);
  const hemF = add(along(frontmost, hemT), [1, 0], flare * hemT + hw * 0.5);
  const kneeB = add(along(backmost, Math.min(hemT, 0.5)), [-1, 0], flare * 0.5 * hemT + hw * 0.55);
  const kneeF = add(along(frontmost, Math.min(hemT, 0.5)), [1, 0], flare * 0.5 * hemT + hw * 0.55);
  const neckB = add(neck, fwd, -0.022);
  const neckF = add(neck, fwd, 0.022);
  const trunkV: V[] = [neckB, add(mix(neckB as Pt, shoulderB as Pt, 0.6) as V, up, 0.008), shoulderB, add(mix(shoulderB as Pt, waistB as Pt, 0.5) as V, fwd, -0.006), waistB, add(hipB, fwd, -0.006)];
  if (hemT > 0.02) trunkV.push(kneeB, hemB, hemF, kneeF);
  trunkV.push(add(hipF, fwd, 0.006 + belly * 0.6), waistF, add(mix(shoulderF as Pt, waistF as Pt, 0.5) as V, fwd, 0.004 + belly * 0.4), shoulderF, add(mix(neckF as Pt, shoulderF as Pt, 0.6) as V, up, 0.008), neckF);
  const trunk = trunkV.map(P);
  const neckShape = seg(add(neck, up, -0.01), chin, 0.03 * headK, 0.028 * headK);
  const hc = P(headC);
  const headTurn = Math.atan2(P(add(headC, headUp, 1))[0] - hc[0], -(P(add(headC, headUp, 1))[1] - hc[1]));
  const hrx = 0.037 * S * headK * (turn === 'profile' ? 1.08 : 1);
  const hry = 0.056 * S * headK;
  const head = oval(hc[0], hc[1], hrx, hry, 12, headTurn);

  const backArmShapes = armShapes(armB);
  const frontArmShapes = armShapes(armF);
  const handB = handOf(armB);
  const handF = handOf(armF);
  const backLegShapes = legShapes(legB);
  const frontLegShapes = legShapes(legF);
  const feet = [footOf(legB), footOf(legF)];
  const everything: Pt[][] = [...backArmShapes, ...frontArmShapes, handB, handF, ...backLegShapes, ...frontLegShapes, ...feet, trunk, neckShape, grow(head, 0.012 * S)];

  // ---- red in the ground, for those who belong to the Court.
  if (ground !== 'none') {
    const top = P(add(headC, headUp, 0.12));
    const aura = oval(hc[0], (hc[1] + P(hip)[1]) / 2, 0.2 * S, 0.3 * S, 10);
    if (ground === 'flames') {
      for (const side of [-1, 1]) {
        const plume: Pt[] = [[hc[0] + side * 0.03 * S, hc[1]], [hc[0] + side * 0.26 * S, top[1] - 0.16 * S], [hc[0] + side * 0.34 * S, top[1] + 0.02 * S], [hc[0] + side * 0.1 * S, hc[1] + 0.1 * S]];
        pen.hatch(plume, { ink: 'red', angle: side > 0 ? -50 : -130, gap: 2.6, w: WIDTH.line, over: 5 });
      }
    } else if (ground === 'violet') {
      pen.hatch(aura, { ink: 'violet', angle: -52, gap: 3, w: WIDTH.fine, over: 5, skip: 0.1 });
      pen.hatch(aura, { ink: 'deepViolet', angle: -28, gap: 7, w: WIDTH.fine, over: 3, skip: 0.2 });
    } else pen.hatch(aura, { ink: ground === 'red' ? 'red' : ink, angle: -55, gap: ground === 'red' ? 3.4 : 4.5, w: WIDTH.fine, over: 5, skip: 0.1 });
  }

  pen.eraseAll(everything, f.court ? 2.6 / u + 1 : 1.6 / u);

  // ---- drawing, far side first. Every part leaves alone whatever is in front of it.
  const sleeveTone = dress.sleeves === 'bare' ? 0.12 : dress.front === 'blouse' ? 0.08 : dress.tone;
  const legTone = dress.legs === 'bare' ? 0.08 : dress.legs === 'skirt' ? dress.tone : Math.min(0.9, dress.tone * 1.05 + 0.1);
  // Strokes run down the body, leaning with the way it faces.
  const ang = facing > 0 ? -74 : -106;
  const part = (shape: Pt[], tone: number, holes: Pt[][], angle = ang): void => {
    pen.tone(shape, tone, { angle, holes, over: 2.5 });
    pen.poly(shape, true, { passes: 2, w: WIDTH.line, mask: holes });
  };
  const frontOfTrunk: Pt[][] = [...backArmShapes, handB];
  // The front arm and leg are the far ones: behind the trunk.
  for (const s of frontLegShapes) part(s, legTone, dress.legs === 'skirt' || hemT > 0.5 ? [trunk] : [trunk, ...backLegShapes], ang - 8);
  for (const s of frontArmShapes) part(s, sleeveTone, [trunk, head], ang + 14);
  for (const s of backLegShapes) part(s, legTone, hemT > 0.02 ? [trunk] : [], ang + 6);
  // Shoes: dark wedges. Bare feet: an outline.
  for (const foot of feet) {
    if (dress.legs === 'bare') pen.poly(foot, true, { passes: 2, w: WIDTH.line });
    else if (dress.legs !== 'skirt' || pose.lying || poseName === 'sitting') {
      pen.scribble(foot, { gap: 1.5, angle: 0, w: WIDTH.line });
      pen.poly(foot, true, { passes: 2, w: WIDTH.line });
    }
  }
  // The neck: long, bare, shaded on the far side.
  pen.poly([neckShape[3] as Pt, neckShape[2] as Pt], false, { passes: 2, mask: [head] });
  pen.poly([neckShape[0] as Pt, neckShape[1] as Pt], false, { passes: 2, mask: [head] });
  pen.hatch(neckShape, { gap: 2.4, angle: ang + 20, holes: [head] });

  // The trunk and the skirts of the coat.
  const holes: Pt[][] = [...frontOfTrunk];
  const chestTop = mix(P(neckB), P(neckF), 0.5);
  const sternum = P(add(mix(neck as Pt, hip as Pt, 0.42) as V, fwd, 0.01));
  const front: Pt[] = [];
  if (dress.front === 'lapel') front.push(P(add(neckB, fwd, 0.004)), P(add(neckF, fwd, -0.002)), sternum);
  else if (dress.front === 'open') front.push(P(add(neckB, fwd, -0.015)), P(add(neckF, fwd, 0.015)), P(add(mix(neck as Pt, hip as Pt, 0.55) as V, fwd, 0.012)));
  else if (dress.front === 'apron') {
    const a0 = add(mix(neck as Pt, hip as Pt, 0.25) as V, fwd, -sw * 0.25);
    const a1 = add(mix(neck as Pt, hip as Pt, 0.25) as V, fwd, sw * 0.75);
    front.push(P(a0), P(a1), P(add(waistF, fwd, -0.004)), P(add(kneeF, [-1, 0], 0.012)), P(add(hemF, [-1, 0], 0.02)), P(add(mix(hemB as Pt, hemF as Pt, 0.3) as V, [0, 1], 0.02)), P(add(mix(hipB as Pt, hipF as Pt, 0.3) as V, [0, 0], 0)));
  } else if (dress.front === 'blouse') front.push(P(add(shoulderB, up, -0.008)), P(neckB), P(neckF), P(add(shoulderF, up, -0.008)), P(waistF), P(waistB));
  else if (dress.front === 'collar') front.push(P(add(neckB, fwd, -0.012)), P(add(neckF, fwd, 0.012)), P(add(add(neck, up, -0.035), fwd, 0.03)), P(add(add(neck, up, -0.035), fwd, -0.03)));
  if (front.length > 0) holes.push(front);
  if (dress.front === 'belt') {
    const b0 = add(waistB, up, -0.02);
    const b1 = add(waistF, up, -0.02);
    holes.push(seg(b0, b1, 0.022, 0.022));
  }
  pen.tone(trunk, dress.tone, { angle: ang, holes, over: 3 });
  if (dress.tone > 0.7 && f.scale > 320) pen.hatch(trunk, { angle: ang + 100, gap: 4, holes, w: WIDTH.fine });
  if (medium === 'colour' && dress.tone > 0.2) pen.hatch(trunk, { ink: 'red', angle: ang - 30, gap: 5, holes, w: WIDTH.fine });
  // The outline, gone over; a ragged hem for rags.
  pen.poly(trunk, true, { passes: 3, w: WIDTH.line, mask: frontOfTrunk });
  if (dress.ragged && hemT > 0.02) {
    const a = P(hemB);
    const b = P(hemF);
    const tatters: Pt[] = [];
    for (let i = 0; i <= 8; i++) tatters.push([a[0] + ((b[0] - a[0]) * i) / 8, a[1] + (i % 2 === 0 ? 0 : 0.035 * S * r.range(0.5, 1.2))]);
    pen.poly(tatters, false, { passes: 2 });
    pen.specks(sternum[0], sternum[1] + 0.08 * S, 0.03 * S, 6, { w: WIDTH.bold });
  }
  // What is on the front of it.
  if (front.length > 0) pen.poly(front, true, { passes: 2, w: WIDTH.fine, mask: frontOfTrunk });
  if (dress.front === 'lapel') pen.specks(mix(chestTop, sternum, 0.35)[0], mix(chestTop, sternum, 0.35)[1], 0.006 * S, 4, { w: WIDTH.bold });
  if (dress.front === 'buttons' || dressName === 'uniform' || dressName === 'cassock') {
    const n = dressName === 'cassock' ? 9 : 4;
    const end = dressName === 'cassock' ? P(mix(hemB as Pt, hemF as Pt, 0.55) as V) : P(add(hip, fwd, 0.012));
    const start = P(add(add(neck, up, -0.05), fwd, 0.012));
    for (let i = 0; i < n; i++) {
      const q = mix(start, end, i / (n - 1));
      pen.specks(q[0], q[1], 0.002 * S, 2, { ink: dress.tone > 0.6 ? 'paper' : ink, w: WIDTH.bold });
    }
  }
  if (dress.front === 'wrap') {
    pen.line(P(add(shoulderB, fwd, 0.03)), P(add(hipF, fwd, -0.01)), { passes: 2 });
    pen.line(P(add(waistB, up, -0.03)), P(add(waistF, up, -0.03)), { passes: 3, w: WIDTH.bold });
  }
  if (dressName === 'travelling_suit') {
    // Pleats, pockets and a strap: a garment that looks practical without one knowing what it is for.
    pen.line(P(add(shoulderB, fwd, 0.035)), P(add(hipB, fwd, 0.03)), { passes: 1, w: WIDTH.fine });
    pen.line(P(add(shoulderF, fwd, -0.035)), P(add(hipF, fwd, -0.03)), { passes: 1, w: WIDTH.fine });
    const pk = P(add(mix(waistF as Pt, hipF as Pt, 0.5) as V, fwd, -0.03));
    pen.poly([[pk[0] - 0.02 * S, pk[1]], [pk[0] + 0.02 * S, pk[1]], [pk[0] + 0.02 * S, pk[1] + 0.035 * S], [pk[0] - 0.02 * S, pk[1] + 0.035 * S]], true, { passes: 1, w: WIDTH.fine });
  }
  if (dressName === 'smock') {
    for (let i = 0; i < 3; i++) {
      const q = mix(sternum, P(hip), r.range(0, 1.2));
      pen.fill(oval(q[0] + r.gauss() * 0.03 * S, q[1], 0.008 * S * r.range(0.6, 1.6), 0.006 * S, 6), i === 1 ? 'red' : 'blot', 0.6);
    }
  }
  if (dress.legs === 'skirt' && hemT > 0.6) {
    // Folds of a long skirt.
    for (let i = 1; i <= 3; i++) pen.line(mix(P(hipB), P(hipF), i / 4), mix(P(hemB), P(hemF), i / 4 + r.range(-0.05, 0.05)), { passes: 1, w: WIDTH.fine, wob: 1.6, mask: [...frontOfTrunk, ...(front.length > 0 && dress.front === 'apron' ? [front] : [])] });
  }

  // The near arm, over the trunk; then the hands, drawn large.
  for (const s of backArmShapes) part(s, sleeveTone, [handB], ang - 16);
  const drawHand = (h: Pt[], a: [V, V, V]): void => {
    pen.curve(h, true, { passes: 2, w: WIDTH.line });
    const wrist = P(a[2]);
    const c = mix(h[0] as Pt, h[Math.floor(h.length / 2)] as Pt, 0.5);
    const tip: Pt = [c[0] + (c[0] - wrist[0]) * 0.9, c[1] + (c[1] - wrist[1]) * 0.9];
    // Fingers: three lines from the knuckles to the tips.
    for (const k of [-0.5, 0, 0.5]) {
      const nx = -(tip[1] - wrist[1]) * 0.22 * k;
      const ny = (tip[0] - wrist[0]) * 0.22 * k;
      pen.line([c[0] + nx, c[1] + ny], [tip[0] + nx * 1.3, tip[1] + ny * 1.3], { passes: 1, w: WIDTH.fine, over: 0, wob: 0.5 });
    }
  };
  drawHand(handF, armF);
  drawHand(handB, armB);

  // ---- the head: small and dark.
  const hx = (dx: number, dy: number): Pt => {
    // A place on the head: dx toward the face (-1 to 1), dy up (-1 chin to 1 crown).
    const c = Math.cos(headTurn);
    const s = Math.sin(headTurn);
    const lx = dx * hrx * facing;
    const ly = -dy * hry;
    return [hc[0] + lx * c - ly * s, hc[1] + lx * s + ly * c];
  };
  const faceShift = turn === 'front' ? 0 : turn === 'profile' ? 0.42 : 0.2;
  const skinInk: Ink = skin === 'violet' ? 'violet' : skin === 'blue' ? 'blueBlack' : skin === 'graphite' ? 'graphite' : skin === 'red' ? 'red' : ink;
  const skinTone = f.faceless ? 0.7 : skin === 'paper' ? 0.2 : skin === 'violet' ? 0.75 : skin === 'red' ? 0.55 : 0.8;
  pen.tone(head, skinTone, { ink: skinInk, angle: ang + 15, gap: 0.7 });
  if (medium === 'colour' && skin === 'paper') pen.hatch(head, { ink: 'violet', gap: 2.2, angle: ang - 30 });
  pen.curve(head, true, { passes: 3, w: WIDTH.line });
  if (!f.faceless) {
    // Sockets, a nose and a mouth: at this size a face is four dabs.
    const eyeW = Math.max(WIDTH.bold, (hrx * 0.42) / u);
    const e0 = hx(faceShift - 0.36, 0.12);
    const e1 = hx(faceShift + 0.4, 0.12);
    if (turn !== 'profile') pen.line(hx(faceShift - 0.6, 0.14), e0, { passes: 2, w: eyeW, over: 0, wob: 0.3 });
    pen.line(e1, hx(faceShift + 0.72, 0.14), { passes: 2, w: eyeW, over: 0, wob: 0.3 });
    pen.line(hx(faceShift + 0.05, 0.2), hx(faceShift + (turn === 'profile' ? 0.75 : 0.12), -0.22), { passes: 2, w: WIDTH.fine, over: 0, wob: 0.3 });
    pen.line(hx(faceShift - 0.2, -0.5), hx(faceShift + 0.34, -0.5), { passes: 2, w: WIDTH.line, over: 0, wob: 0.3, ink: medium === 'colour' ? 'maroon' : ink });
    // What is done to the eyes, and what is worn on the face: each is one more mark at this size.
    const sockets: Pt[] = turn === 'profile' ? [hx(faceShift + 0.56, 0.13)] : [hx(faceShift - 0.48, 0.13), hx(faceShift + 0.56, 0.13)];
    const dark: Ink = medium === 'red' ? 'blueBlack' : ink;
    if (eyes === 'staring') {
      for (const c of sockets) {
        const ring = oval(c[0], c[1], hrx * 0.3, hrx * 0.3, 8);
        pen.erase(ring);
        pen.curve(ring, true, { passes: 2, w: WIDTH.fine, wob: 0.3 });
        pen.specks(c[0], c[1], hrx * 0.03, 3, { w: WIDTH.bold });
      }
    } else if (eyes === 'hollow') {
      for (const c of sockets) {
        const pit = oval(c[0], c[1], hrx * 0.32, hrx * 0.26, 8);
        pen.scribble(pit, { ink: dark, gap: 0.7, angle: ang, w: WIDTH.line, over: 0.5 });
        pen.curve(pit, true, { ink: dark, passes: 2, w: WIDTH.line, wob: 0.3 });
      }
    } else if (eyes === 'shadowed') {
      const band: Pt[] = [hx(turn === 'profile' ? -0.1 : -0.95, 0.36), hx(0.97, 0.36), hx(0.97, -0.08), hx(turn === 'profile' ? -0.1 : -0.95, -0.08)];
      pen.hatch(band, { gap: 1.1, angle: ang - 20, over: 0.5 });
      pen.hatch(band, { gap: 1.6, angle: ang + 50, over: 0.5 });
    }
    if (extra === 'spectacles') {
      for (const c of sockets) pen.curve(oval(c[0], c[1], hrx * 0.36, hrx * 0.34, 8), true, { ink: dark, passes: 2, w: WIDTH.fine, wob: 0.3 });
      if (sockets.length === 2) pen.line(hx(faceShift - 0.14, 0.16), hx(faceShift + 0.22, 0.16), { ink: dark, passes: 2, w: WIDTH.fine, over: 0, wob: 0.3 });
      pen.line(hx(faceShift + 0.9, 0.16), hx(turn === 'front' ? 1 : faceShift - 1.0, 0.2), { ink: dark, passes: 1, w: WIDTH.fine, over: 0, wob: 0.3 });
    } else if (extra === 'stripes') {
      for (const c of sockets) {
        for (const d of [-0.2, 0, 0.2]) pen.line([c[0] + d * hrx, c[1] + hrx * 0.3], [c[0] + d * hrx * 1.1, c[1] + hrx * 0.8], { ink: 'red', passes: 2, w: WIDTH.bold, over: 0, wob: 0.3 });
      }
    }
  }
  if (extra === 'earring') {
    // It hangs at the ear on the side the head is turned away from.
    const lobe = hx(turn === 'front' ? -1.02 : faceShift - 0.95, -0.36);
    const ring = oval(lobe[0], lobe[1] + hrx * 0.2, hrx * 0.16, hrx * 0.2, 7);
    pen.erase(ring, 1);
    pen.curve(ring, true, { ink: medium === 'red' ? 'blueBlack' : ink, passes: 3, w: WIDTH.line, wob: 0.3 });
  }
  // Hair: a scribbled mass on the crown and down the back of the head.
  const hairShape: Pt[] =
    hair === 'curls'
      ? [hx(-1.3, -0.25), hx(-1.32, 0.8), hx(-0.5, 1.42), hx(0.6, 1.38), hx(1.18, 0.8), hx(0.85, 0.45), hx(0.2, 0.62), hx(-0.4, 0.45), hx(-0.6, -0.15)]
      : hair === 'tousled'
        ? [hx(-1.3, -0.1), hx(-1.25, 0.85), hx(-0.4, 1.42), hx(0.7, 1.32), hx(1.22, 0.7), hx(1.02, 0.18), hx(0.66, 0.5), hx(0.3, 0.22), hx(-0.1, 0.52), hx(-0.6, 0)]
        : hair === 'bob'
          ? [hx(-1.22, -0.98), hx(-1.3, 0.3), hx(-0.8, 1.08), hx(0.3, 1.18), hx(1.0, 0.75), hx(1.08, -0.15), hx(0.82, -0.2), hx(0.72, 0.36), hx(0.1, 0.66), hx(-0.5, 0.3), hx(-0.52, -0.92)]
          : hair === 'quiff'
            ? [hx(-1.05, -0.1), hx(-1.0, 0.8), hx(-0.3, 1.3), hx(0.7, 1.56), hx(1.32, 1.12), hx(0.95, 0.5), hx(0.2, 0.66), hx(-0.5, 0.42), hx(-0.7, -0.1)]
            : hair === 'plait'
              ? [hx(-1.08, -0.1), hx(-1.04, 0.78), hx(-0.3, 1.1), hx(0.6, 1.0), hx(0.93, 0.5), hx(0.3, 0.6), hx(-0.45, 0.44), hx(-0.68, -0.1)]
              : hair === 'bald'
      ? [hx(-1, 0.25), hx(-0.95, -0.1), hx(-0.7, -0.05), hx(-0.75, 0.3)]
      : hair === 'cropped'
        ? [hx(-1, 0.1), hx(-0.9, 0.7), hx(-0.3, 1.02), hx(0.5, 0.95), hx(0.85, 0.55), hx(0.3, 0.66), hx(-0.5, 0.5), hx(-0.7, 0.05)]
        : hair === 'long'
          ? [hx(-1.25, -1.5), hx(-1.3, 0.3), hx(-0.8, 1.05), hx(0.3, 1.18), hx(1.0, 0.7), hx(1.05, -0.2), hx(0.75, 0.3), hx(0.1, 0.62), hx(-0.5, 0.3), hx(-0.6, -1.4)]
          : hair === 'scribble'
            ? [hx(-1.35, -0.2), hx(-1.3, 0.8), hx(-0.5, 1.4), hx(0.6, 1.35), hx(1.2, 0.75), hx(0.6, 0.6), hx(-0.2, 0.55), hx(-0.6, 0)]
            : hair === 'parted'
              ? [hx(-1.05, -0.1), hx(-1.0, 0.75), hx(-0.2, 1.1), hx(0.75, 0.9), hx(0.95, 0.4), hx(0.2, 0.7), hx(-0.5, 0.4), hx(-0.7, -0.1)]
              : [hx(-1.1, -0.2), hx(-1.05, 0.8), hx(-0.3, 1.12), hx(0.6, 1.02), hx(0.95, 0.5), hx(0.3, 0.58), hx(-0.45, 0.42), hx(-0.65, -0.2)];
  const hairInk: Ink = age === 'old' ? 'graphite' : ink;
  pen.scribble(hairShape, { ink: hairInk, gap: hair === 'cropped' || age === 'old' ? 2 : 1.3, angle: ang + 30, w: WIDTH.line, over: hair === 'scribble' ? 4 : 1.5 });
  if (hair !== 'bald' && hair !== 'cropped') pen.scribble(hairShape, { ink: hairInk, gap: 1.8, angle: ang - 50, w: WIDTH.line, over: hair === 'scribble' ? 5 : 1.5 });
  if (hair === 'bun') {
    const bun = oval(hx(-1.05, 0.75)[0], hx(-1.05, 0.75)[1], hrx * 0.5, hrx * 0.5, 8);
    pen.scribble(bun, { ink: hairInk, gap: 1.2, w: WIDTH.line });
    pen.curve(bun, true, { passes: 2 });
  }
  if (hair === 'parted') pen.line(hx(0.1, 1.05), hx(0.3, 0.6), { ink: 'paper', passes: 1, w: WIDTH.fine, over: 0 });
  if (hair === 'curls') {
    // Loops at the edge of the mass, so that it is not mistaken for a hat.
    for (let i = 0; i < 9; i++) {
      const q = hx(-1.3 + (2.5 * i) / 8, 0.75 + 0.68 * Math.sin((Math.PI * i) / 8));
      pen.curve(oval(q[0], q[1], hrx * 0.2, hrx * 0.17, 6, i), true, { ink: hairInk, passes: 1, w: WIDTH.fine });
    }
  }
  if (hair === 'bob') pen.line(hx(0.12, 1.12), hx(0.16, 0.66), { ink: 'paper', passes: 1, w: WIDTH.fine, over: 0 });
  if (hair === 'plait') {
    // The plait down the back: a rope of small turns, tied at the end.
    for (let i = 0; i < 6; i++) {
      const q = hx(-1.02 - 0.05 * i + (i % 2 === 0 ? 0.1 : -0.1), -0.1 - 0.5 * i);
      const turnOf = oval(q[0], q[1], hrx * 0.24, hrx * 0.3, 6, i % 2 === 0 ? 0.5 : -0.5);
      pen.erase(turnOf);
      pen.scribble(turnOf, { ink: hairInk, gap: 1.1, angle: ang + (i % 2 === 0 ? 30 : -50), w: WIDTH.line, over: 0.5 });
      pen.curve(turnOf, true, { ink: hairInk, passes: 2, w: WIDTH.fine, wob: 0.3 });
    }
  }
  // Beards.
  if (beard !== 'clean') {
    const jaw: Pt[] =
      beard === 'long_beard'
        ? [hx(faceShift - 0.7, -0.4), hx(faceShift + 0.8, -0.4), hx(faceShift + 0.5, -1.9), hx(faceShift - 0.1, -2.3), hx(faceShift - 0.5, -1.5)]
        : beard === 'full_beard'
          ? [hx(faceShift - 0.85, -0.25), hx(faceShift + 0.9, -0.3), hx(faceShift + 0.6, -1.25), hx(faceShift - 0.4, -1.3)]
          : beard === 'goatee'
            ? [hx(faceShift - 0.1, -0.75), hx(faceShift + 0.4, -0.75), hx(faceShift + 0.2, -1.4)]
            : beard === 'whiskers'
              ? [hx(-0.95, 0.1), hx(-0.5, 0), hx(-0.35, -0.8), hx(-0.9, -0.7)]
              : beard === 'moustache'
                ? [hx(faceShift - 0.35, -0.3), hx(faceShift + 0.5, -0.3), hx(faceShift + 0.6, -0.46), hx(faceShift - 0.4, -0.46)]
                : [hx(faceShift - 0.7, -0.4), hx(faceShift + 0.8, -0.4), hx(faceShift + 0.5, -1.02), hx(faceShift - 0.4, -1.02)];
    if (beard === 'stubble') pen.hatch(jaw, { gap: 2.2, angle: -80, len: 3, skip: 0.3, w: WIDTH.fine });
    else pen.scribble(jaw, { ink: hairInk, gap: 1.3, angle: -75, w: WIDTH.line, over: 2 });
    if (beard === 'whiskers' && turn !== 'profile') pen.scribble([hx(0.95, 0.1), hx(0.6, 0), hx(0.5, -0.8), hx(0.9, -0.7)], { ink: hairInk, gap: 1.3, angle: -75, w: WIDTH.line });
  }
  // Hats.
  if (hat !== 'bare') {
    const brimY = 0.52;
    const brim = (w: number, drop = 0): void => pen.line(hx(-w, brimY - drop), hx(w + faceShift * 0.5, brimY - drop * 0.5), { passes: 3, w: WIDTH.bold });
    let crown: Pt[] = [];
    let tone = 0.9;
    if (hat === 'bowler') crown = [hx(-0.95, brimY), hx(-0.9, 1.15), hx(-0.4, 1.5), hx(0.4, 1.5), hx(0.9, 1.15), hx(0.95, brimY)];
    else if (hat === 'top_hat') crown = [hx(-0.9, brimY), hx(-1.0, 2.2), hx(1.0, 2.2), hx(0.9, brimY)];
    else if (hat === 'cap') crown = [hx(-1.05, brimY), hx(-1.15, 0.95), hx(-0.3, 1.25), hx(0.9, 1.05), hx(1.0, brimY)];
    else if (hat === 'peaked_cap') crown = [hx(-1.0, brimY), hx(-1.2, 1.25), hx(0.2, 1.45), hx(1.15, 1.2), hx(0.95, brimY)];
    else if (hat === 'panama') {
      crown = [hx(-0.9, brimY), hx(-0.85, 1.35), hx(0, 1.25), hx(0.85, 1.35), hx(0.9, brimY)];
      tone = 0.1;
    } else if (hat === 'shawl') {
      crown = [hx(-1.25, -1.6), hx(-1.3, 0.4), hx(-0.6, 1.2), hx(0.5, 1.2), hx(1.1, 0.5), hx(0.9, -0.2), hx(0.75, 0.3), hx(0, 0.75), hx(-0.6, 0.3), hx(-0.7, -1.0), hx(0.3, -1.7)];
      tone = 0.5;
    } else if (hat === 'kerchief') {
      crown = [hx(-1.15, -0.3), hx(-1.2, 0.5), hx(-0.5, 1.15), hx(0.5, 1.15), hx(1.05, 0.5), hx(0.6, 0.55), hx(-0.3, 0.6), hx(-0.75, -0.3)];
      tone = 0.12;
    } else if (hat === 'hood') {
      // Up over the head with a point to it, and down onto the shoulders.
      crown = [hx(-1.3, -1.7), hx(-1.38, 0.4), hx(-0.9, 1.25), hx(-0.1, 1.6), hx(0.7, 1.2), hx(1.12, 0.5), hx(1.0, -0.4), hx(0.8, 0.3), hx(0.05, 0.8), hx(-0.55, 0.3), hx(-0.62, -1.0), hx(0.45, -1.75)];
      tone = 0.86;
    } else if (hat === 'coif') {
      crown = [hx(-1.1, -0.4), hx(-1.12, 0.5), hx(-0.5, 1.1), hx(0.5, 1.1), hx(1.02, 0.5), hx(0.62, 0.5), hx(-0.3, 0.56), hx(-0.7, -0.36)];
      tone = 0.34;
    }
    pen.erase(crown, f.court ? 1.5 : 0);
    pen.tone(crown, tone, { angle: ang + 10, gap: 0.8 });
    pen.poly(crown, true, { passes: 3 });
    if (hat === 'bowler') brim(1.45, 0.05);
    else if (hat === 'top_hat') brim(1.5);
    else if (hat === 'panama') {
      brim(1.9, 0.1);
      pen.line(hx(-0.9, brimY + 0.2), hx(0.9, brimY + 0.2), { passes: 3, w: WIDTH.bold });
    } else if (hat === 'cap' || hat === 'peaked_cap') {
      pen.line(hx(0.3, brimY), hx(1.7, brimY - 0.12), { passes: 3, w: WIDTH.bold });
      if (hat === 'peaked_cap') pen.line(hx(-1.0, brimY + 0.22), hx(0.95, brimY + 0.22), { ink: 'paper', passes: 1, w: WIDTH.line, over: 0 });
    } else if (hat === 'kerchief') pen.curve([hx(-1.0, -0.3), hx(-1.5, -0.7), hx(-1.2, -1.0)], false, { passes: 2 });
    else if (hat === 'coif') {
      // The strap under the chin, and a cord hanging from the ear.
      pen.curve([hx(-0.85, -0.3), hx(-0.4, -0.95), hx(faceShift + 0.2, -1.04)], false, { passes: 3, w: WIDTH.line });
      pen.curve([hx(-0.95, -0.3), hx(-1.15, -1.0), hx(-0.9, -1.7)], false, { passes: 2, w: WIDTH.fine });
    }
  }

  // ---- what is carried, in or near the front hand.
  if (prop !== 'none') {
    const h = P(add(armF[2], dir(pose.frontArm[0] + pose.frontArm[1]), 0.04));
    const hb = P(add(armB[2], dir(pose.backArm[0] + pose.backArm[1]), 0.04));
    const floorY = f.y;
    const k = 0.01 * S;
    const box = (cx: number, cy: number, w: number, hgt: number, tone: number, tilt = 0): Pt[] => {
      const q = oval(cx, cy, w * 0.7071, hgt * 0.7071, 4, Math.PI / 4 + tilt);
      pen.erase(q, f.court ? 1.2 : 0);
      pen.tone(q, tone, { angle: -40, gap: 0.8 });
      pen.poly(q, true, { passes: 3 });
      return q;
    };
    if (prop === 'cane') pen.line([h[0], h[1] - 3 * k], [h[0] + facing * 5 * k, floorY], { passes: 3, w: WIDTH.bold });
    else if (prop === 'rod') pen.line([h[0] - facing * 4 * k, h[1] + 5 * k], [h[0] + facing * 14 * k, h[1] - 30 * k], { passes: 3, w: WIDTH.line });
    else if (prop === 'notebook') box(h[0] + facing * 2 * k, h[1] + k, 5 * k, 7 * k, 0.2);
    else if (prop === 'book') box(hb[0], hb[1] - 6 * k, 6 * k, 8 * k, 0.8, 0.2);
    else if (prop === 'briefcase') {
      box(h[0], h[1] + 7 * k, 13 * k, 9 * k, 0.8);
      pen.line([h[0] - 2 * k, h[1] + 2 * k], [h[0] + 2 * k, h[1] + 2 * k], { passes: 2 });
    } else if (prop === 'handbag') {
      box(h[0], h[1] + 6 * k, 7 * k, 6 * k, 0.7);
      pen.curve([[h[0] - 3 * k, h[1] + 3 * k], [h[0], h[1] - k], [h[0] + 3 * k, h[1] + 3 * k]], false, { passes: 2 });
    } else if (prop === 'hat') {
      const q = box(h[0] + facing * 2 * k, h[1] + 4 * k, 8 * k, 5 * k, 0.9);
      pen.line(mix(q[2] as Pt, q[3] as Pt, -0.3), mix(q[2] as Pt, q[3] as Pt, 1.3), { passes: 3, w: WIDTH.bold });
    } else if (prop === 'stocking') pen.curve([h, [h[0] + k, h[1] + 8 * k], [h[0] - k, h[1] + 15 * k], [h[0] + 3 * k, h[1] + 17 * k]], false, { passes: 3, w: WIDTH.bold });
    else if (prop === 'snuffbox') box(h[0] + facing * k, h[1] - k, 3.4 * k, 2.4 * k, 0.6);
    else if (prop === 'crayon') pen.line([h[0], h[1] + k], [h[0] + facing * 3 * k, h[1] - 5 * k], { ink: 'red', passes: 3, w: WIDTH.bold });
    else if (prop === 'papers') {
      const m = mix(h, hb, 0.5);
      box(m[0] + facing * 3 * k, m[1] - 2 * k, 9 * k, 11 * k, 0.05, 0.15);
      box(m[0] + facing * 4 * k, m[1] - k, 9 * k, 11 * k, 0.05, -0.05);
    } else if (prop === 'tub') {
      const m = mix(h, hb, 0.5);
      const cx = m[0] + facing * 3 * k;
      const t: Pt[] = [[cx - 13 * k, m[1] - 3 * k], [cx + 13 * k, m[1] - 3 * k], [cx + 10 * k, m[1] + 8 * k], [cx - 10 * k, m[1] + 8 * k]];
      pen.erase(t, f.court ? 1.2 : 0);
      pen.tone(t, 0.4, { angle: -85, gap: 0.9 });
      pen.poly(t, true, { passes: 3 });
      pen.line(mix(t[0] as Pt, t[3] as Pt, 0.5), mix(t[1] as Pt, t[2] as Pt, 0.5), { passes: 2 });
    } else if (prop === 'tray') {
      const m = mix(h, hb, 0.5);
      const cx = m[0] + facing * 4 * k;
      pen.line([cx - 11 * k, m[1]], [cx + 11 * k, m[1]], { passes: 4, w: WIDTH.bold });
      box(cx + 3 * k, m[1] - 2.5 * k, 3.5 * k, 4 * k, 0.1);
      box(cx - 4 * k, m[1] - 2 * k, 5 * k, 3 * k, 0.1);
    } else if (prop === 'cigar') {
      const m = hx(faceShift + 0.3, -0.5);
      pen.line(m, [m[0] + facing * 5 * k, m[1] + k], { passes: 3, w: WIDTH.bold });
      pen.curve([[m[0] + facing * 5 * k, m[1]], [m[0] + facing * 7 * k, m[1] - 6 * k], [m[0] + facing * 4 * k, m[1] - 11 * k], [m[0] + facing * 8 * k, m[1] - 17 * k]], false, { passes: 1, w: WIDTH.fine, ink: 'graphite' });
    } else if (prop === 'candle' || prop === 'lamp') {
      const top: Pt = [h[0], h[1] - (prop === 'candle' ? 9 : 4) * k];
      if (prop === 'candle') {
        const stick = strip([h[0], h[1] + k], top, 2.2 * k);
        pen.erase(stick);
        pen.poly(stick, true, { passes: 2 });
      } else {
        const body = box(h[0], h[1] - 2 * k, 5 * k, 7 * k, 0.5);
        pen.curve([body[0] as Pt, [h[0], h[1] - 10 * k], body[1] as Pt], false, { passes: 2 });
      }
      const flame: Pt[] = [[top[0], top[1] - 5 * k], [top[0] + 1.6 * k, top[1] - 1.4 * k], [top[0], top[1]], [top[0] - 1.6 * k, top[1] - 1.4 * k]];
      pen.fill(flame, 'gaslight', 0.9);
      pen.curve([...flame, flame[0] as Pt], false, { passes: 2, w: WIDTH.fine });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        pen.line([top[0] + Math.cos(a) * 5 * k, top[1] - 2 * k + Math.sin(a) * 5 * k], [top[0] + Math.cos(a) * 9 * k, top[1] - 2 * k + Math.sin(a) * 9 * k], { passes: 1, w: WIDTH.fine, ink: f.court ? 'red' : ink });
      }
    }
  }
  // A lying figure's far outline tends to vanish into bedclothes: a line under it.
  if (pose.lying) {
    const all2 = hull(everything.flat());
    let lo: Pt = all2[0] as Pt;
    let hi: Pt = all2[0] as Pt;
    for (const q of all2) {
      if (q[0] < lo[0]) lo = q;
      if (q[0] > hi[0]) hi = q;
    }
    pen.line([lo[0], f.y + 1], [hi[0], f.y + 1], { passes: 2, w: WIDTH.fine });
  }

  pen.unit = prevUnit;
  pen.ink = prevInk;
}
