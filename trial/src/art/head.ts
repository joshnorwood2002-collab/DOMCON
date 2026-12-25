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
// faces differ only in their outline and a few lengths; a protagonist's face
// word chooses a great deal more (see Features and FEATURE_RANGE): the shape
// of the head, long or round or square or narrowing to the chin; the eyes,
// their lids and the dark under them; the brows; the nose, hooked or snub;
// the mouth; the ears, the neck, and how much of the face is in shadow. None
// of it leans on any other part, so that a sheet of sixteen is sixteen
// people and anybody can find their own.
//
// The shape of a protagonist's head is not drawn differently: the space the
// head is drawn in is stretched and narrowed (see warp), and the hair, the
// hat, the beard, the spectacles and the ears, which are all placed in that
// space, go with it. The cast is drawn in the space as it always was, and
// with the settled features, and so is the same as it always was.

import type { Look } from '../contracts.ts';
import { LOOK_DEFAULTS, LOOK_VOCABULARY } from './catalogue.ts';
import type { Ink, LineStyle, Pt } from './pen.ts';
import { Pen, WIDTH, clamp, dist, grow, inside, lerp, makeRng, mix, oval, rect, smooth, strip } from './pen.ts';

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
 * What tells one drawn face from another. For the cast every one of these is
 * 1 (a multiplier), 0 (something added) or false, which leaves their faces
 * exactly as they were first drawn. A protagonist's are chosen by the face
 * word, each within the range FEATURE_RANGE gives it.
 *
 * The shape of the head is not drawn feature by feature: it is a bending of
 * the whole head (see `warp` in drawHead), so that the hair, the hat, the
 * beard, the spectacles and the ears, which are all set down in the head's
 * own measure, sit on whatever head they are given.
 */
export interface Features {
  // ---- the shape of the head
  /** The breadth of the whole head. */
  wide: number;
  /** The breadth of the skull at the crown and the temples. */
  crown: number;
  /** The breadth of the face at the cheekbones. */
  cheek: number;
  /** The breadth of the jaw at its angle. */
  jaw: number;
  /** The breadth of the chin: below 1 it comes to a point, above 1 it is square. */
  chin: number;
  /** How low the angle of the jaw sits, added. */
  jawDrop: number;
  /** The height of the forehead and of the skull over it. */
  forehead: number;
  /** The length of the face from the eyes down. */
  long: number;
  /** The length of the chin, added. */
  chinLen: number;
  /** How low the hair begins on the brow, added. */
  hairline: number;
  // ---- the eyes
  /** The size of the eyes. */
  eye: number;
  /** How far apart they are, added. */
  eyeGap: number;
  /** How far their outer corners are lifted (or, below 0, let fall), added. */
  eyeTilt: number;
  /** The upper lid: 1 heavy and half shut, -1 held wide. */
  lid: number;
  /** The dark under the eye. */
  bags: number;
  /** The dark of the socket between the brow and the inner corner. */
  socket: number;
  // ---- the brows
  /** Their weight. */
  brow: number;
  /** How far they arch, added. */
  arch: number;
  /** Their set, added: above 0 the inner ends are drawn down (stern), below 0 lifted (worried). */
  browTilt: number;
  /** How far above the eyes they ride, added. */
  browUp: number;
  /** How far out toward the temple they run, added. */
  browLen: number;
  /** Brows that meet over the nose. */
  browMeet: boolean;
  // ---- the nose
  /** Its breadth. */
  nose: number;
  /** Its length, added. */
  noseLen: number;
  /** Its line: 1 hooked, 0 straight, -1 snub. */
  noseBend: number;
  /** How far it stands out from the face when the head is turned, added. */
  noseOut: number;
  // ---- the mouth
  /** The fullness of the lips. */
  lip: number;
  /** The width of the mouth. */
  mouth: number;
  /** The set of its corners, added: above 0 drawn down, below 0 lifted. */
  corners: number;
  // ---- the ears and the neck
  /** The size of the ears. */
  ear: number;
  /** How far they stand out from the head. */
  earOut: number;
  /** How low they sit, added. */
  earY: number;
  /** The breadth of the neck. */
  neck: number;
  /** The length of the neck, added. */
  neckLen: number;
  // ---- how the face is shaded
  /** The weight of the shadow on the side of the face away from the light. */
  shade: number;
  /** How far that shadow reaches across the face, added. */
  reach: number;
  /** How hollow the cheeks are: 0 full, 1 hatched in under the cheekbones. */
  hollow: number;
  /** A soft face: lashes at the corners of the eyes, and no shadow hatched onto the chin. */
  soft: boolean;
  // ---- how the head is carried, and its line from the side
  /** How far the head is canted on the neck, added (radians). */
  cant: number;
  /** How far the forehead slopes back in profile, added. */
  slope: number;
  /** How far the chin juts (or, below 0, recedes) in profile, added. */
  jut: number;
}

type Measure = { [K in keyof Features]: Features[K] extends number ? K : never }[keyof Features];

export const SETTLED: Features = {
  wide: 1, crown: 1, cheek: 1, jaw: 1, chin: 1, jawDrop: 0, forehead: 1, long: 1, chinLen: 0, hairline: 0,
  eye: 1, eyeGap: 0, eyeTilt: 0, lid: 0, bags: 1, socket: 1,
  brow: 1, arch: 0, browTilt: 0, browUp: 0, browLen: 0, browMeet: false,
  nose: 1, noseLen: 0, noseBend: 0, noseOut: 0,
  lip: 1, mouth: 1, corners: 0,
  ear: 1, earOut: 1, earY: 0, neck: 1, neckLen: 0,
  shade: 1, reach: 0, hollow: 0, soft: false,
  cant: 0, slope: 0, jut: 0,
};

/** The least and the most of every measure of a face: no face word gives anything outside these. */
export const FEATURE_RANGE: Readonly<Record<Measure, readonly [number, number]>> = {
  wide: [0.9, 1.1], crown: [0.92, 1.08], cheek: [0.92, 1.12], jaw: [0.78, 1.26], chin: [0.64, 1.36], jawDrop: [-0.06, 0.12],
  forehead: [0.88, 1.16], long: [0.88, 1.14], chinLen: [-0.1, 0.12], hairline: [-0.1, 0.1],
  eye: [0.8, 1.28], eyeGap: [-0.05, 0.06], eyeTilt: [-0.04, 0.05], lid: [-1, 1], bags: [0, 1.8], socket: [0.4, 1.7],
  brow: [0.35, 1.55], arch: [-0.03, 0.08], browTilt: [-0.07, 0.07], browUp: [-0.03, 0.06], browLen: [-0.12, 0.06],
  nose: [0.72, 1.32], noseLen: [-0.1, 0.1], noseBend: [-1, 1], noseOut: [-0.07, 0.09],
  lip: [0.6, 1.75], mouth: [0.8, 1.26], corners: [-0.04, 0.05],
  ear: [0.8, 1.24], earOut: [0.7, 1.45], earY: [-0.06, 0.08], neck: [0.78, 1.12], neckLen: [-0.12, 0.14],
  shade: [0.45, 1.6], reach: [-0.2, 0.3], hollow: [0, 1],
  cant: [-0.045, 0.045], slope: [-0.04, 0.07], jut: [-0.09, 0.09],
};

/**
 * The shapes a head may have, as a sketchbook of portraits has them. Each is
 * the breadth of the head at four heights and its two lengths: wide, crown,
 * cheek, jaw, chin, jawDrop, forehead, long, chinLen.
 */
const SHAPES: readonly (readonly [number, number, number, number, number, number, number, number, number])[] = [
  /* oval      */ [1.0, 1.0, 1.0, 1.0, 1.0, 0, 1.0, 1.0, 0],
  /* long      */ [0.92, 0.98, 0.97, 0.96, 0.92, 0, 1.1, 1.1, 0.05],
  /* round     */ [1.08, 1.0, 1.08, 1.14, 1.22, 0.02, 0.93, 0.91, -0.07],
  /* square    */ [1.04, 1.02, 1.0, 1.2, 1.32, 0.09, 0.97, 0.97, -0.02],
  /* heart     */ [1.03, 1.06, 1.07, 0.85, 0.7, -0.04, 1.08, 0.98, 0.03],
  /* heavy jaw */ [1.0, 0.93, 1.0, 1.22, 1.14, 0.07, 0.92, 1.05, 0.02],
  /* gaunt     */ [0.97, 0.95, 1.1, 0.86, 0.84, -0.02, 1.02, 1.05, 0.04],
  /* lantern   */ [0.95, 0.97, 0.96, 1.04, 1.12, 0.04, 0.95, 1.09, 0.1],
];

/** How many heads the office draws on a sheet: the face words "1" to "16" are its first sheet, "17" to "32" its second. */
const SHEET = 16;

/**
 * The features a face word chooses: the same word, the same face.
 *
 * Nothing leans on anything else: the breadth of a jaw says nothing about the
 * fullness of the lips under it, nor the weight of a brow about the eyes
 * below, so that every kind of face comes up for everybody. The words the
 * office itself uses are numbers, sixteen to a sheet, and on any one sheet
 * each measure is dealt out evenly from its least to its most (and each shape
 * of head twice), so that a sheet never holds sixteen of one person.
 */
export function featuresOf(word: string): Features {
  const f = makeRng('face/' + word);
  const office = /^[1-9][0-9]{0,3}$/.test(word) ? Number(word) - 1 : -1;
  const page = Math.floor(office / SHEET);
  const place = office % SHEET;
  /** A number from 0 to 1 for one measure: dealt from the sheet's pack for one of the office's heads, drawn at random for any other word. */
  const deal = (measure: string): number => {
    const own = f.next();
    if (office < 0) return own;
    const pack = Array.from({ length: SHEET }, (_, i) => i);
    const shuffle = makeRng('sheet/' + page + '/' + measure);
    for (let i = SHEET - 1; i > 0; i--) {
      const j = shuffle.int(0, i);
      const t = pack[i] as number;
      pack[i] = pack[j] as number;
      pack[j] = t;
    }
    return ((pack[place] as number) + own) / SHEET;
  };
  const within = (measure: Measure, v: number): number => clamp(v, FEATURE_RANGE[measure][0], FEATURE_RANGE[measure][1]);
  /** A measure anywhere in its range, dealt evenly. */
  const any = (measure: Measure): number => lerp(FEATURE_RANGE[measure][0], FEATURE_RANGE[measure][1], deal(measure));
  /** A measure that keeps nearer the middle of its range, drawn at random. */
  const mild = (measure: Measure): number => lerp(FEATURE_RANGE[measure][0], FEATURE_RANGE[measure][1], (f.next() + f.next()) / 2);
  const shape = SHAPES[Math.min(SHAPES.length - 1, Math.floor(deal('shape') * SHAPES.length))] as (typeof SHAPES)[number];
  const near = (measure: Measure, v: number, by: number): number => within(measure, v + f.range(-by, by));
  const lid = any('lid');
  const brow = any('brow');
  return {
    wide: near('wide', shape[0], 0.025),
    crown: near('crown', shape[1], 0.025),
    cheek: near('cheek', shape[2], 0.025),
    jaw: near('jaw', shape[3], 0.04),
    chin: near('chin', shape[4], 0.05),
    jawDrop: near('jawDrop', shape[5], 0.02),
    forehead: near('forehead', shape[6], 0.04),
    long: near('long', shape[7], 0.03),
    chinLen: near('chinLen', shape[8], 0.03),
    hairline: any('hairline'),
    eye: any('eye'),
    eyeGap: any('eyeGap'),
    eyeTilt: any('eyeTilt'),
    lid,
    bags: any('bags'),
    socket: any('socket'),
    brow,
    arch: mild('arch'),
    browTilt: any('browTilt'),
    browUp: mild('browUp'),
    browLen: mild('browLen'),
    // Only a brow with some weight to it meets over the nose.
    browMeet: brow > 1.05 && f.chance(0.4),
    nose: any('nose'),
    noseLen: any('noseLen'),
    noseBend: any('noseBend'),
    noseOut: mild('noseOut'),
    lip: any('lip'),
    mouth: any('mouth'),
    corners: any('corners'),
    ear: any('ear'),
    earOut: any('earOut'),
    earY: mild('earY'),
    neck: any('neck'),
    neckLen: any('neckLen'),
    shade: any('shade'),
    reach: any('reach'),
    hollow: any('hollow'),
    soft: deal('soft') < 0.45,
    cant: any('cant'),
    slope: mild('slope'),
    jut: any('jut'),
  };
}

// The heights (in half-face-widths from the bridge of the nose) between which a protagonist's head is lengthened: see warp.
const CROWN = -1.7;
const BROW = -0.45;
const UNDER = 1.9;
const SHOULDER = 2.9;

/** From 0 to 1 without a corner at either end. */
function ease(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

/** The kinds of hair that are drawn by drawNewHair: those a protagonist brought with them. */
const NEW_HAIR: ReadonlySet<string> = new Set(['curls', 'tousled', 'bob', 'plait', 'quiff']);

/**
 * A portrait card for a character, drawn from the look. `varied` gives the
 * face the wider range of features a protagonist's has; the cast is drawn
 * without it.
 */
export function drawHead(character: string, look: Look, faceless = false, varied = false): string {
  return drawHeadWith(character, look, faceless, varied ? featuresOf(character) : SETTLED);
}

/**
 * The same card with the features given outright: SETTLED for the cast,
 * featuresOf(word) for a protagonist, anything within FEATURE_RANGE for a
 * sheet that tries the extremes.
 */
export function drawHeadWith(character: string, look: Look, faceless: boolean, ft: Features): string {
  const varied = ft !== SETTLED;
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
  // The person: proportions that belong to the id and to nothing else.
  const who = makeRng('person/' + character);
  const jawW = who.range(-0.12, 0.13);
  const chinL0 = who.range(-0.08, 0.14) + ft.chinLen;
  const eyeGap = who.range(-0.03, 0.04) + ft.eyeGap;
  const noseL = who.range(-0.05, 0.08) + ft.noseLen;
  // Under a long nose the mouth sits low, and the chin must leave it room.
  const chinL = varied ? Math.max(chinL0, noseL * 0.6 - 0.1) : chinL0;
  const mouthW = who.range(0.3, 0.4) * ft.mouth;
  const browTilt0 = who.range(-0.02, 0.07);
  // The set of the brows: a person's own, and what the face word adds to it, short of a brow that lies on the eye.
  const browTilt = varied ? Math.min(browTilt0 + ft.browTilt, 0.1) : browTilt0;
  const hairLine = who.range(-0.06, 0.06) + ft.hairline;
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
  // How far a protagonist's crown is lifted and chin let down by the lengths of the face (see warp); nothing for the cast.
  const dCrown = (ft.forehead - 1) * (BROW - CROWN);
  const dChin = (ft.long - 1) * UNDER;
  if (varied) {
    // A long head is let down a little and a long face taken up, so that the card stays filled the same; and the head is canted as that person carries it.
    cy += (0.5 * dCrown - 0.25 * (dChin + ft.chinLen)) * hw;
    tilt += ft.cant * flip;
  }
  /** A place on the head as the cast has it: x and y in half-face-widths from the bridge of the nose. */
  const H0 = (x: number, y: number): Pt => {
    const X = x * hw * flip;
    const Y = y * hw;
    const py = neckLen * hw;
    const dx = X;
    const dy = Y - py;
    return G([cx + dx * Math.cos(tilt) - dy * Math.sin(tilt), cy + py + dx * Math.sin(tilt) + dy * Math.cos(tilt)]);
  };
  /**
   * The shape of a protagonist's head: every place on it is moved before it
   * is put on the card, and since the hair, the hat, the beard, the spectacles
   * and the ears are all places on the head, they go where the head goes.
   *
   * Lengths: above the brows everything is stretched by `forehead`, which is
   * taken back again above the crown, so that the top of a tall hat stays on
   * the card; from the eyes to under the chin by `long`, which is taken back
   * again by the shoulders, so that what hangs there (a shawl, a plait) stays
   * on them.
   *
   * Breadths: the whole head by `wide`; and at each height by the breadth of
   * the skull, the cheekbones, the jaw or the chin there. That second
   * breadth has its full grip on the outline of the face, less on what is in
   * the middle of it (a narrow jaw does not make a small mouth), and none on
   * what stands well clear of the face at that height (the fall of long hair,
   * a hood, the neck under a pointed chin), which would otherwise be pinched
   * in wherever the face is.
   *
   * In profile there are no breadths: the forehead slopes and the chin juts.
   */
  const warp = (x: number, y: number): XY => {
    let wy = y;
    if (y < BROW) wy = y > CROWN ? BROW + (y - BROW) * ft.forehead : y > CROWN - 1 ? y - dCrown * (y - CROWN + 1) : y;
    else if (y > 0) wy = y <= UNDER ? y * ft.long : y < SHOULDER ? y + (dChin * (SHOULDER - y)) / (SHOULDER - UNDER) : y;
    if (profile) {
      const front = x <= -0.4 ? 1 : x < 0.4 ? (0.4 - x) / 0.8 : 0;
      const brow = y >= -0.5 ? 0 : y > -1.2 ? (-0.5 - y) / 0.7 : 1;
      const chin = y <= 1.15 ? 0 : y < 1.55 ? (y - 1.15) / 0.4 : y <= UNDER ? 1 : y < 2.4 ? (2.4 - y) / (2.4 - UNDER) : 0;
      return [x + front * (ft.slope * brow - ft.jut * chin), wy];
    }
    const c = quarter ? -0.15 : 0;
    const k = quarter ? 0.85 : 1;
    const a = Math.abs(x - c);
    // Half the breadth of the face itself at this height, as the pattern has it: the grip is measured against that.
    const r = y <= 0.1 ? 1 : y < 0.6 ? 1 - (y - 0.1) * 0.2 : y < 1.15 ? 0.9 - (y - 0.6) * 0.33 : y < 1.6 ? 0.72 - (y - 1.15) * 0.75 : 0.38;
    const u = a / r;
    const grip = u <= 0.3 ? 0.55 : u < 0.75 ? 0.25 + u : a <= r + 0.1 ? 1 : a < r + 0.6 ? (r + 0.6 - a) / 0.5 : 0;
    const local =
      y <= -1.2
        ? ft.crown
        : y < 0.1
          ? lerp(ft.crown, ft.cheek, ease((y + 1.2) / 1.3))
          : y <= 0.6
            ? ft.cheek
            : y < 1.15
              ? lerp(ft.cheek, ft.jaw, ease((y - 0.6) / 0.55))
              : y < 1.45
                ? lerp(ft.jaw, ft.chin, ease((y - 1.15) / 0.3))
                : y <= UNDER
                  ? ft.chin
                  : y < 2.4
                    ? lerp(ft.chin, 1, (y - UNDER) / (2.4 - UNDER))
                    : 1;
    const whole = y <= 1.4 ? ft.wide : y < 2.4 ? lerp(ft.wide, 1, y - 1.4) : 1;
    return [c + (x - c) * (1 + (whole - 1) * k) * (1 + (local - 1) * grip * k), wy];
  };
  /** A place on the head: x and y in half-face-widths from the bridge of the nose. */
  const H = varied
    ? (x: number, y: number): Pt => {
        const w = warp(x, y);
        return H0(w[0], w[1]);
      }
    : H0;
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
      if (varied) {
        // A square jaw has its angle low; from the side a broad one stands further back.
        py += ft.jawDrop * (y < 1.3 ? 1 : 0.4);
        if (profile && y < 1.3) px += (ft.jaw - 1) * 0.25;
      }
    }
    if (part === 'cheek') {
      px *= 1 + stoutK * 0.55 + (age === 'old' && faceSide ? -0.04 : 0);
    }
    if (part === 'chin') {
      py += chinL + (build === 'stout' ? -0.04 : 0) + (pose === 'bowed' ? -0.12 : 0) + (pose === 'kneeling' ? 0.08 : 0);
      px *= 1 + stoutK * 0.8 + jawW * 0.5;
    }
    if (part === 'skull' && pose === 'bowed' && y < -1) py -= 0.1;
    return [px, py] as XY;
  });
  // The line of a protagonist's nose and lips from the side: how far each place on it has moved from where the cast has it.
  // (The cast's are all nothing, which leaves their noses where they were.)
  const bend = ft.noseBend;
  const hook = bend > 0 ? bend : 0;
  const snub = bend < 0 ? -bend : 0;
  const lipK = ft.lip - 1;
  const side = {
    /** The bridge, the middle of the ridge and the tip: x. */
    bridgeX: -0.03 * hook,
    ridgeX: -0.5 * ft.noseOut - 0.1 * hook + 0.06 * snub,
    tipX: -ft.noseOut + 0.02 * hook + 0.05 * snub,
    /** How far the tip, the foot of the nose and the mouth have gone down. */
    tipY: varied ? noseL + 0.07 * hook - 0.08 * snub : 0,
    footY: varied ? noseL - 0.01 * hook : 0,
    mouthY: varied ? noseL * 0.6 : 0,
  };
  if (varied && profile) {
    const move = (i: number, dx: number, dy: number): void => {
      const p = rim[i] as XY;
      rim[i] = [p[0] + dx, p[1] + dy];
    };
    move(5, side.bridgeX, 0);
    move(6, side.ridgeX, side.tipY * 0.45);
    move(7, side.tipX, side.tipY);
    move(8, 0, side.footY);
    move(9, -0.05 * lipK, side.footY * 0.8 + side.mouthY * 0.2);
    move(10, 0, side.mouthY);
    move(11, -0.06 * lipK, side.mouthY + 0.03 * lipK);
    move(12, 0, side.mouthY * 0.7 + 0.03 * lipK);
  }
  const headShape = smooth(Hs(rim), 3, true);
  /** How far left the face goes at a height, as the outline is set down (before it is bent): what is drawn on the face keeps inside this. */
  const faceEdge = (y: number): number => {
    for (let i = 3; i < 8; i++) {
      const a = rim[i] as XY;
      const b = rim[i + 1] as XY;
      if (y <= b[1]) return y <= a[1] ? a[0] : lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1] || 1));
    }
    return 0;
  };
  // Features sit lower on a bowed head, higher on one that looks up.
  const fy = pose === 'bowed' ? 0.2 : pose === 'kneeling' ? -0.14 : 0;
  /** Where a feature of the full face goes when the head is turned. */
  const fx = (x: number): number => (quarter ? (x < 0 ? x * 0.6 : x * 0.88) - 0.21 : x);
  const F = (x: number, y: number): XY => [fx(x), y + fy];

  // ---- shoulders and neck, on the card.
  // The shoulders of a protagonist go down with a long face and a long neck, as far as the card has room for.
  const base0 = H0(0, neckLen);
  const drop = varied && !lying ? clamp((ft.neckLen + 0.5 * (dChin + ft.chinLen)) * hw, -10, Math.max(2, Math.min(13, 346 - base0[1]))) : 0;
  const base: Pt = varied ? [base0[0], base0[1] + drop] : H(0, neckLen);
  const by = lying ? 170 + neckLen * hw : base[1];
  const bx = lying ? 150 : base[0];
  const bw = (build === 'stout' ? 1.2 : build === 'slight' ? 0.82 : build === 'small' ? 0.86 : build === 'tall' ? 1.02 : 1) * (profile ? 0.82 : 1);
  const shoulderY = by + (build === 'bent' ? 8 : build === 'slight' ? 34 : 26);
  const rise = pose === 'leaning' ? 14 : pose === 'carrying' ? -16 : 0;
  const S = (x: number, y: number): Pt => (lying ? G([x, y]) : [x, y]);
  const neckW0 = hw * (build === 'stout' ? 0.82 : build === 'slight' ? 0.54 : 0.66) * (profile ? 0.92 : 1) * ft.neck;
  // Full face, a protagonist's neck is never broader than the jaw it comes down from.
  const neckW = varied && !profile && !quarter ? Math.min(neckW0, Math.abs((H((rim[10] as XY)[0], (rim[10] as XY)[1])[0] - H((rim[6] as XY)[0], (rim[6] as XY)[1])[0]) / 2) * 0.97) : neckW0;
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
  let neckTop0 = profile ? H(-0.3, 1.5) : quarter ? H(-0.4, 1.5) : H(-0.6, 1.3);
  let neckTop1 = profile ? H(0.8, 0.6) : quarter ? H(0.74, 0.9) : H(0.6, 1.3);
  if (varied && !profile && !quarter && !lying) {
    // Full face, each side of a protagonist's neck goes straight up to where it meets the jaw, whatever shape the jaw is.
    const meet = (x: number): Pt | null => {
      let y = -Infinity;
      for (let i = 0; i < headShape.length; i++) {
        const a = headShape[i] as Pt;
        const b = headShape[(i + 1) % headShape.length] as Pt;
        if (a[0] === b[0] || (a[0] - x) * (b[0] - x) > 0) continue;
        y = Math.max(y, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
      }
      return y === -Infinity ? null : [x, y - 5];
    };
    neckTop0 = meet(na[0] + (na[0] < nb[0] ? 2 : -2)) ?? neckTop0;
    neckTop1 = meet(nb[0] + (na[0] < nb[0] ? -2 : 2)) ?? neckTop1;
  }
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
  drawDress(pen, dress, { torso, nl, nr, sl, sr, bx, by, bw, flip, colour, lights, lying, G: S, skinInk: skinInkOf(skin, ink), build, neckW, late, own: varied });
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
  const ear = (x: number, y: number, side: number, big = 1, out = 1): void => {
    const e: XY[] = [[x, y - 0.36 * big], [x + side * 0.2 * big * out, y - 0.42 * big], [x + side * 0.27 * big * out, y - 0.1 * big], [x + side * 0.2 * big * out, y + 0.26 * big], [x + side * 0.04, y + 0.4 * big]];
    const shape = Hs(e);
    pen.erase(shape, ground === 'none' ? 0 : 5);
    skinTone(pen, shape, skin, ink, 0.9, []);
    curve(e, { passes: 3 });
    curve([[x + side * 0.06, y - 0.24 * big], [x + side * 0.17 * big * out, y - 0.22 * big], [x + side * 0.14 * big * out, y + 0.1 * big], [x + side * 0.05, y + 0.16 * big]], { passes: 2, w: WIDTH.fine });
  };
  const earBig = (age === 'old' ? 1.15 : 1) * ft.ear;
  const earY = fy * 0.5 + ft.earY;
  if (!profile && !quarter && !earsHidden) {
    ear(-0.98 * (1 + stoutK * 0.5), 0.08 + earY, -1, earBig, ft.earOut);
    ear(0.98 * (1 + stoutK * 0.5), 0.08 + earY, 1, earBig, ft.earOut);
  }
  /** Where an eye is and how wide: a protagonist's large or wide-set eyes are kept inside the face, the far one of a turned head above all. */
  const eyeAt = (s: number): { ex: number; w: number } => {
    const far = quarter && s < 0;
    let at = 0.46 + eyeGap;
    let w = (far ? 0.21 : 0.28) * ft.eye;
    if (varied) {
      const k = far ? 0.6 : quarter ? 0.88 : 1;
      const room = (far ? -0.21 - (faceEdge(-0.12 + fy) + 0.06) : quarter ? 0.86 : -faceEdge(-0.12 + fy) - 0.1) / k;
      if (at + w / k > room) at = Math.max(0.4, room - w / k);
      if (at + w / k > room) w = Math.max(0.12, (room - at) * k);
    }
    return { ex: fx(s * at), w };
  };
  const eyeHoles: Pt[][] = [];
  if (!faceless) {
    if (profile) eyeHoles.push(Hs([[-0.74, -0.13 + fy], [-0.5, -0.24 + fy], [-0.34, -0.12 + fy], [-0.5, -0.04 + fy]]));
    else for (const s of [-1, 1]) {
      const { ex, w } = eyeAt(s);
      eyeHoles.push(Hs([[ex - w, -0.09 + fy], [ex, (staring ? -0.31 : -0.24) + fy], [ex + w, -0.1 + fy], [ex, (staring ? 0.07 : 0.0) + fy]]));
    }
  }
  // A hollow eye has no white to leave.
  if (hollow) eyeHoles.length = 0;
  skinTone(pen, headShape, skin, ink, faceless ? 1.5 : 1, eyeHoles, [H(0, 0.1 + fy), H(0, 1.0 + fy)]);
  if (colour && skin === 'paper') pen.scribble(headShape, { ink: 'violet', angle: -70, gap: 6, holes: eyeHoles, w: WIDTH.fine });
  // The shadow side of the face: the side away from where it is turned.
  // How far a protagonist's shadow comes across the face, and how low the angle of the jaw it follows is.
  const reach = ft.reach;
  const jd = ft.jawDrop;
  const shade: XY[] = profile
    ? [[-0.1 - reach * 0.6, -0.5], [0.5, 0.4], [0.42, 1.05 + jd], [0.0, 1.45 + jd * 0.4], [-0.6, 1.74], [-0.45 - reach * 0.4, 1.2], [-0.2 - reach * 0.6, 0.4]]
    : quarter
      ? [[0.5 - reach * 0.5, -0.9], [1.0, -0.2], [0.82, 0.5], [0.62, 1.05 + jd], [0.3, 1.5 + jd * 0.4], [-0.12, 1.76], [0.2 - reach * 0.7, 1.1], [0.42 - reach * 0.8, 0.3]]
      : [[0.62 - reach * 0.6, -0.9], [1.0, -0.5], [0.98, 0.05], [0.9, 0.6], [0.72 * (1 + jawW), 1.15 + jd], [0.4, 1.58 + chinL], [0.34 - reach, 1.0], [0.6 - reach * 1.2, 0.3]];
  const shadeTone = ((pencil ? 0.3 : 0.36) + (age === 'old' ? 0.1 : 0) + (faceless ? 0.25 : 0)) * ft.shade;
  pen.tone(Hs(shade), varied ? Math.min(shadeTone, 0.54) : shadeTone, { angle: flip > 0 ? -62 : -118, over: 3, holes: eyeHoles });
  if (!faceless && !varied) {
    // Modelling: the brow under the hair, the far cheek, the temple. Lighter than the shadow side, and laid another way.
    const browBand: XY[] = profile ? [[-0.8, -1.0], [-0.1, -0.95], [0.0, -0.55], [-0.86, -0.56]] : [F(-0.85, -0.98), F(0.85, -0.98), F(0.9, -0.62), F(-0.9, -0.62)];
    pen.hatch(Hs(browBand), { angle: -28, gap: 3.6, over: 2, w: WIDTH.fine, fade: [H(0, -1.0), H(0, -0.5)] });
    if (!profile) pen.hatch(Hs([F(-0.98, -0.1), F(-0.66, 0.1), F(-0.56, 0.9), F(-0.74, 1.12), F(-0.9, 0.6)]), { angle: -112, gap: 3.4, over: 2, w: WIDTH.fine });
    if (!ft.soft) pen.hatch(Hs(profile ? [[-0.72, 1.24], [-0.4, 1.2], [-0.3, 1.6], [-0.7, 1.7]] : [F(-0.3, 1.36), F(0.34, 1.36), F(0.3, 1.66 + chinL), F(-0.26, 1.66 + chinL)]), { angle: -70, gap: 3.2, over: 2, w: WIDTH.fine });
  }
  if (!faceless && varied) {
    // A protagonist's modelling is as heavy as the face is shaded: a lightly drawn face has none of it, a heavily drawn one all.
    // Nothing is hatched onto the chin: at the size of a card it reads as a beard nobody asked for.
    const browBand: XY[] = profile ? [[-0.8, -1.0], [-0.1, -0.95], [0.0, -0.55], [-0.86, -0.56]] : [F(-0.85, -0.98), F(0.85, -0.98), F(0.9, -0.62), F(-0.9, -0.62)];
    if (ft.shade > 0.75) pen.hatch(Hs(browBand), { angle: -28, gap: 3.6 / Math.min(ft.shade, 1.3), over: 2, w: WIDTH.fine, fade: [H(0, -1.0), H(0, -0.5)] });
    // The cheek on the side of the light, modelled as the cast's is: on a face that is heavily shaded, and more closely on one whose cheeks are hollow.
    const deep = ft.hollow > 0.65 && age !== 'old' ? (ft.hollow - 0.65) / 0.35 : 0;
    if (!profile && (ft.shade > 0.95 || deep > 0)) pen.hatch(Hs([F(-0.98, -0.1), F(-0.66, 0.1), F(-0.56, 0.9), F(-0.74, 1.12), F(-0.9, 0.6)]), { angle: -112, gap: 3.4 / Math.max(Math.min(ft.shade, 1.3), 0.85 + deep * 0.5), over: 2, w: WIDTH.fine });
    // The hollowest cheeks have the line of the cheekbone over them.
    if (deep > 0.45) {
      if (profile) curve([[-0.7, 0.36], [-0.4, 0.3], [-0.12, 0.42]], { passes: 2, w: WIDTH.fine });
      else {
        curve([F(-0.94, 0.3), F(-0.7, 0.36), F(-0.5, 0.52)], { passes: 2, w: WIDTH.fine });
        curve([F(0.94, 0.3), F(0.7, 0.36), F(0.5, 0.52)], { passes: 2, w: WIDTH.fine });
      }
    }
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
      curve([[-0.86 + side.bridgeX, -0.1 + fy], [-1.04 + side.ridgeX, 0.3 + fy + side.tipY * 0.45], [-1.18 + side.tipX, 0.56 + fy + side.tipY]], light);
      curve([[-0.5, 0.3 + fy], [-0.2, 0.5 + fy], [-0.3, 0.8 + fy]], light);
    } else {
      const nx = fx(0) - 0.04 + (quarter ? -0.1 : 0);
      curve([[nx, -0.1 + fy], [nx - 0.02, tipY - 0.3], [nx - 0.04, tipY - 0.02]], light);
      curve([F(-0.2, 1.2 + noseL * 0.6), F(0.2, 1.2 + noseL * 0.6)].map(([x, y]) => [x, y + fy] as XY), light);
      curve([F(-0.5, -0.8 + fy), F(0, -0.86 + fy), F(0.3, -0.8 + fy)], { ...light, passes: 1 });
    }
  }
  if (quarter && !earsHidden) ear(0.66, 0.14 + earY, 1, earBig, varied ? 1 + (ft.earOut - 1) * 0.5 : 1);
  if (profile && !earsHidden) ear(0.24, 0.14 + earY, 1, earBig * 1.05);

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

  /** How far the eye is open: half its height. A protagonist's lid shuts it a little or holds it wide, never so wide that it reaches the brow. */
  function eyeOpen(): number {
    const young = age === 'young' ? 1.1 : 1;
    if (!varied) return 0.13 * young * ft.eye * (staring ? 1.5 : 1);
    return clamp(0.13 * young * ft.eye * (1 - 0.3 * ft.lid), 0.088, 0.18) * (staring ? 1.35 : 1);
  }

  function eye(ex: number, ey: number, w: number, s: number, far: boolean): void {
    const young = age === 'young' ? 1.1 : 1;
    const h = eyeOpen();
    const closed = pose === 'bowed';
    // The slant of a protagonist's eye: its outer corner lifted or let fall.
    const slant = varied ? (-s * ft.eyeTilt) / w : 0;
    const E = (pts: readonly XY[]): readonly XY[] => (slant === 0 ? pts : pts.map(([x, y]) => [x, y + slant * (x - ex)] as XY));
    const line = (pts: readonly XY[], style: LineStyle): void => curve(E(pts), style);
    const upper: XY[] = [[ex - w, ey + 0.03], [ex - w * 0.45, ey - h], [ex + w * 0.3, ey - h * 1.02], [ex + w, ey + 0.02]];
    if (closed) {
      line([[ex - w, ey - 0.02], [ex, ey + 0.07], [ex + w, ey - 0.01]], { passes: 4, w: WIDTH.bold });
      line(upper, { passes: 2, w: WIDTH.fine });
      return;
    }
    if (hollow) {
      // The whole socket blacked in from the lid to the cheek, and one speck of paper left for the eye to look out of.
      const dark: Ink = redPen ? 'blueBlack' : ink;
      const socket = smooth(Hs(E([[ex - w * 1.22, ey + 0.02], [ex - w * 0.5, ey - h * 1.3], [ex + w * 0.4, ey - h * 1.35], [ex + w * 1.22, ey], [ex + w * 0.5, ey + h * 1.15], [ex - w * 0.4, ey + h * 1.2]])), 3, true);
      pen.hatch(Hs([[ex - w * 1.5, ey - h * 1.9], [ex + w * 1.5, ey - h * 1.9], [ex + w * 1.35, ey + h * 2.6], [ex - w * 1.35, ey + h * 2.6]]), { gap: pencil ? 2.8 : 2.2, angle: -62, over: 2 });
      pen.scribble(socket, { ink: dark, gap: 1.1, angle: -28, w: WIDTH.line, over: 1 });
      pen.scribble(socket, { ink: dark, gap: 1.5, angle: -104, w: WIDTH.line, over: 1 });
      pen.curve(socket, true, { ink: dark, passes: 3, w: WIDTH.bold, wob: 1.2 });
      const glint = H(ex + (far ? -0.03 : 0.04), ey - 0.02);
      pen.specks(glint[0], glint[1], 0.5, 3, { ink: 'paper', w: WIDTH.bold });
      return;
    }
    // The lid: dark, gone over until it is nearly a bar.
    line(upper, { passes: 5, w: WIDTH.bold, wob: 1.3 });
    line([[ex - w * 1.08, ey + 0.05], [ex - w * 0.5, ey - h * 0.92], [ex + w * 0.3, ey - h * 0.9], [ex + w * 1.1, ey + 0.05]], { passes: 2, w: WIDTH.line, wob: 1.3 });
    // The fold above it: a heavy lid has it higher, and the lid itself is hatched.
    const fold = varied && ft.lid > 0 ? 0.04 * ft.lid : 0;
    line([[ex - w * 0.95, ey - h * 0.9 - 0.02 - fold], [ex, ey - h - 0.09 - fold], [ex + w * 0.95, ey - h * 0.7 - fold]], { passes: 2, w: WIDTH.fine });
    if (fold > 0.014 && !staring) pen.hatch(Hs(E([[ex - w * 0.9, ey - h * 0.6], [ex, ey - h - 0.012], [ex + w * 0.9, ey - h * 0.5], [ex + w * 0.9, ey - h * 0.7 - fold], [ex, ey - h - 0.085 - fold], [ex - w * 0.9, ey - h * 0.9 - 0.015 - fold]])), { gap: 2.6, angle: -72, over: 0.5, w: WIDTH.fine });
    line([[ex - w, ey + 0.03], [ex - w * 0.2, ey + h * 0.85], [ex + w, ey + 0.02]], { passes: 2, w: WIDTH.fine });
    if (ft.soft && !far) {
      // Lashes: the lid carried out past the corner of the eye and flicked up.
      for (const [k, up] of [[0.72, 0.09], [0.9, 0.11], [1.04, 0.1]] as const) {
        line([[ex + s * w * k, ey - h * (1.1 - k) * 0.9 + 0.01], [ex + s * w * (k + 0.16), ey - h * (1.1 - k) * 0.9 - up]], { passes: 2, w: WIDTH.line, wob: 0.5, over: 0 });
      }
    }
    if (staring) {
      // Held open: the iris a ring inside a ring with white all round it, the lower lid as firm as the upper, and the creases an open eye makes.
      const ring = varied ? Math.min(0.1 * young * ft.eye, h * 0.62) : 0.1 * young * ft.eye;
      const gazeX = ex + (quarter || far ? -0.03 : 0);
      pen.curve(Hs(oval(gazeX, ey - 0.01, ring, ring, 10)), true, { passes: 3, w: WIDTH.line, wob: 0.6 });
      pen.curve(Hs(oval(gazeX, ey - 0.01, ring * 0.52, ring * 0.52, 8)), true, { passes: 2, w: WIDTH.fine, wob: 0.4 });
      const dot = H(gazeX, ey - 0.01);
      pen.specks(dot[0], dot[1], 0.6, 6, { w: WIDTH.heavy });
      line([[ex - w, ey + 0.03], [ex - w * 0.2, ey + h * 0.88], [ex + w, ey + 0.02]], { passes: 3, w: WIDTH.line, wob: 1.1 });
      line([[ex - w * 1.2, ey + 0.04], [ex, ey + h * 1.5], [ex + w * 1.2, ey + 0.02]], { passes: 2, w: WIDTH.fine });
      line([[ex - w * 1.15, ey - 0.03], [ex, ey - h * 1.5], [ex + w * 1.15, ey - 0.04]], { passes: 2, w: WIDTH.fine });
      pen.hatch(Hs([[ex - w, ey + h * 1.1], [ex + w, ey + h * 1.1], [ex + w * 0.7, ey + h * 1.9], [ex - w * 0.7, ey + h * 1.9]]), { gap: pencil ? 3.2 : 2.8, angle: -38, over: 1.5 });
      return;
    }
    // The iris hangs from the lid; the stare comes from leaving white all round the pupil.
    const gaze = quarter || far ? -0.03 : 0;
    const ix = ex + gaze;
    const iy = ey - 0.02 + (pose === 'kneeling' ? -0.035 : 0);
    const ir = 0.112 * young * (1 + (ft.eye - 1) * 0.35);
    const round: XY[] = oval(ix, iy, ir, ir, 9).map((p) => [p[0], p[1]] as XY);
    // Under a heavy lid, or in a narrow eye, a protagonist's iris is cut off by the lids it does not fit between.
    const iris = Hs(
      varied
        ? round.map(([x, y]) => {
            const t = clamp((x - ex) / w, -1, 1);
            const lift = slant * (x - ex);
            const top = ey + 0.03 - (h + 0.03) * (1 - t * t * t * t) + lift + 0.008;
            const bottom = ey + 0.025 + (h * 0.85 - 0.025) * (1 - t * t) + lift - 0.004;
            return [x, clamp(y, top, Math.max(top, bottom))] as XY;
          })
        : round,
    );
    pen.curve(iris, true, { passes: 3, w: WIDTH.line, wob: 0.7 });
    // (A narrow eye's is left more open, or the eye closes up into a blot.)
    pen.hatch(iris, { gap: varied && h < 0.11 ? 2.3 : 1.6, angle: -40, w: WIDTH.fine, over: 0 });
    const pupil = H(ix, iy);
    pen.specks(pupil[0], pupil[1], 1, 8, { w: WIDTH.heavy });
    // The socket, hatched from the brow down into the inner corner.
    const inner = -s;
    const socket: XY[] = [[ex + inner * w * 1.1, ey - 0.2], [ex - inner * w * 0.2, ey - h - 0.1], [ex + inner * w * 0.6, ey + 0.03], [ex + inner * w * 1.15, ey + 0.22]];
    pen.hatch(Hs(socket), { gap: (pencil ? 2.4 : 1.8) / ft.socket, angle: -64, over: 2 });
    // And the dark under the eye, which is what makes these faces look unslept.
    if (!varied) pen.hatch(Hs([[ex - w, ey + 0.06], [ex + w, ey + 0.05], [ex + w * 0.7, ey + 0.2], [ex - w * 0.7, ey + 0.21]]), { gap: pencil ? 3 : 2.5, angle: -38, over: 1.5 });
    else if (ft.bags > 0.3) {
      // A protagonist may have slept: the dark is as deep as the face word says, and the best rested have none.
      // (Under a heavy lid it is the lighter, the lid being dark enough.)
      const bags = ft.bags * (1 - 0.25 * Math.max(ft.lid, 0));
      const deep = 0.13 + 0.06 * Math.min(bags, 1.4);
      // (Under a narrow eye it begins a little lower, so that the eye keeps its own shape.)
      const top = h < 0.11 ? 0.085 : 0.06;
      const under = Hs(E([[ex - w, ey + top], [ex + w, ey + top - 0.01], [ex + w * 0.7, ey + deep + top - 0.06], [ex - w * 0.7, ey + deep + top - 0.05]]));
      pen.hatch(under, { gap: (pencil ? 3 : 2.5) / lerp(0.6, 1.4, bags / 1.8), angle: -38, over: 1.5 });
      if (bags > 1.35) pen.hatch(under, { gap: 4.2, angle: -96, over: 1, w: WIDTH.fine });
    }
    if (age !== 'young') curve([[ex - w * 0.8, ey + 0.16], [ex, ey + 0.24], [ex + w * 0.8, ey + 0.15]], { passes: age === 'old' ? 3 : 1, w: WIDTH.fine });
    if (age === 'old') curve([[ex - w * 0.7, ey + 0.26], [ex, ey + 0.34], [ex + w * 0.6, ey + 0.25]], { passes: 2, w: WIDTH.fine });
  }

  function browAt(pts: readonly XY[], heavy: number): void {
    // A heavy brow: a lens of scribble with its top edge insisted on. A protagonist's may be so light that it is hardly more than its line.
    const thin = ft.brow < 0.62;
    const top = Hs(pts);
    const under = Hs(pts.map(([x, y], i) => [x, y + (i === 0 || i === pts.length - 1 ? 0.02 : 0.09 * heavy * ft.brow)] as XY));
    const lens = [...top, ...under.reverse()];
    pen.scribble(lens, { angle: -72, gap: (pencil ? 1.9 : 1.4) * (thin ? 1.5 : 1), w: WIDTH.line, over: thin ? 1 : 2, ink: age === 'old' ? hairInk : ink });
    if (ft.brow > 1.25) pen.scribble(lens, { angle: -34, gap: pencil ? 2.6 : 2, w: WIDTH.line, over: 2, ink: age === 'old' ? hairInk : ink });
    pen.curve(top, false, { passes: thin ? 2 : 3, w: thin ? WIDTH.line : WIDTH.bold, wob: 1.2 });
  }

  function mouthAt(mx: number, my: number, w: number, profileMouth: boolean, wf = w): void {
    const lipInk: Ink = colour ? 'maroon' : ink;
    if (profileMouth) {
      // From the side: the line between the lips going back to the corner, which a protagonist's mouth has nearer or further and lifted or drawn down.
      const back = varied ? -0.86 + 0.39 * clamp(ft.mouth, 0.85, 1.2) : -0.47;
      const turn = varied ? ft.corners * 1.2 : 0;
      curve([[-0.86, my], [varied ? lerp(-0.86, back, 0.66) : -0.6, my - 0.02], [back, my + 0.06 + turn]], { passes: 4, w: WIDTH.bold });
      pen.hatch(Hs([[-0.99 - 0.05 * lipK, 0.92 + fy + side.footY * 0.8 + side.mouthY * 0.2], [-0.6, my - 0.04], [-0.6, my + 0.06], [-0.95 - 0.06 * lipK, 1.14 + fy + side.mouthY + 0.03 * lipK], [-0.85, my]]), { ink: lipInk, gap: colour ? 1.5 : 2.4, angle: -30 });
      curve([[back, my - 0.02 + turn], [varied ? back + 0.05 : -0.42, my + 0.12 + turn]], { passes: 2, w: WIDTH.fine });
      return;
    }
    // The corners of a protagonist's mouth are drawn down or lifted; turned, the far half of it is the shorter (wf).
    const stern = 0.03 + ft.corners;
    const line: XY[] = [[mx - wf, my + stern], [mx - wf * 0.4, my + 0.035], [mx, my], [mx + w * 0.4, my + 0.035], [mx + w, my + stern]];
    const upper: XY[] = [[mx - wf, my + stern], [mx - wf * 0.28, my - 0.1 * ft.lip], [mx, my - 0.06 * ft.lip], [mx + w * 0.28, my - 0.1 * ft.lip], [mx + w, my + stern]];
    const lower: XY[] = [[mx - wf * 0.82, my + 0.05], [mx - wf * 0.3, my + 0.15 * ft.lip], [mx + w * 0.3, my + 0.15 * ft.lip], [mx + w * 0.82, my + 0.05]];
    pen.hatch(Hs([...upper, ...[...line].reverse()]), { ink: lipInk, gap: colour ? 1.3 : 2.2, angle: -50, over: 1 });
    pen.hatch(Hs([...line, ...[...lower].reverse()]), { ink: lipInk, gap: colour ? 1.5 : 3, angle: -50, over: 1 });
    if (colour) pen.hatch(Hs([...upper, ...[...lower].reverse()]), { ink: 'maroon', gap: 1.8, angle: 20, over: 1 });
    curve(upper, { passes: 2, w: WIDTH.fine });
    curve(lower, { passes: 2, w: WIDTH.fine });
    curve(line, { passes: 4, w: WIDTH.bold, wob: 1.1 });
    // The corners, turned down; the hollow under the lip.
    const tick = ft.corners < -0.012 ? -0.04 : 0.07;
    curve([[mx - wf, my + stern], [mx - wf - 0.04, varied ? my + stern + tick : my + 0.1]], { passes: 2, w: WIDTH.fine });
    curve([[mx + w, my + stern], [mx + w + 0.04, varied ? my + stern + tick : my + 0.1]], { passes: 2, w: WIDTH.fine });
    if (!varied) {
      if (!ft.soft) pen.hatch(Hs([[mx - w * 0.5, my + 0.2], [mx + w * 0.5, my + 0.2], [mx + w * 0.3, my + 0.32], [mx - w * 0.3, my + 0.32]]), { gap: 2.6, angle: -60, over: 1 });
    } else if (!ft.soft) {
      // On a protagonist the shadow of the lower lip is a few level strokes close under it: anything hatched lower down the chin reads as a beard.
      const y0 = my + 0.15 * ft.lip + 0.025;
      pen.hatch(Hs([[mx - wf * 0.42, y0], [mx + w * 0.42, y0], [mx + w * 0.26, y0 + 0.06], [mx - wf * 0.26, y0 + 0.06]]), { gap: 2.2, angle: -8, over: 0.5, w: WIDTH.fine });
    }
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
    // A protagonist's brows ride above the eyes as the face word has them, and clear of an eye that is held wide.
    const up = varied ? ft.browUp + Math.max(0, eyeOpen() - 0.15) * 0.9 : 0;
    for (const s of [-1, 1]) {
      const far = quarter && s < 0;
      const { ex, w } = eyeAt(s);
      eye(ex, ey, w, s, far);
      const b0 = fx(s * (ft.browMeet ? 0.05 : 0.13));
      const b1 = fx(s * 0.5);
      const b2 = fx(s * (0.84 + ft.browLen));
      browAt([[b0, ey - 0.2 + browTilt - up], [b1, ey - 0.32 - ft.arch - up], [b2, ey - 0.2 - browTilt * 0.5 - up]], 1 + (age === 'old' ? 0.3 : 0));
    }
    if (ft.browMeet) {
      // Brows that meet: the pen carried across the bridge of the nose.
      const yb = ey - 0.2 + browTilt - up;
      pen.scribble(Hs([[fx(-0.07), yb - 0.01], [fx(0.07), yb - 0.01], [fx(0.07), yb + 0.05 * ft.brow], [fx(-0.07), yb + 0.05 * ft.brow]]), { angle: -72, gap: pencil ? 2.2 : 1.7, w: WIDTH.line, over: 1, ink: age === 'old' ? hairInk : ink });
    }
    // The nose: long, the shadow side gone over, the nostrils insisted on.
    const tipY = 0.62 + noseL + fy;
    const nx = fx(0);
    const shadowSide = 1;
    const nw = ft.nose;
    // Turned, the far side of a protagonist's broad nose is the narrower, and the whole of it stops short of the far cheek.
    const nwf = varied && quarter ? 1 + (nw - 1) * 0.4 : nw;
    const lead0 = quarter ? -0.2 + side.tipX * 0.6 : 0;
    const lead = varied && quarter ? Math.max(lead0, faceEdge(tipY) + 0.1 - nx + 0.27 * nwf) : lead0;
    const farTip = varied && quarter ? Math.max(nx - 0.3 + side.tipX * 0.7, faceEdge(tipY) + 0.07) : nx - 0.3 + side.tipX * 0.7;
    curve([[fx(shadowSide * 0.13), ey - 0.14], [nx + shadowSide * 0.1 * nw + lead * 0.3, lerp(ey, tipY, 0.55)], [nx + shadowSide * 0.2 * nw + lead * 0.5, tipY - 0.07]], { passes: 3, w: WIDTH.line });
    if (quarter) {
      // Turned, the nose shows its profile on the far side: hooked, straight or snub.
      const tip = 0.06 * hook - 0.06 * snub;
      curve([[fx(-0.13) + side.bridgeX, ey - 0.16], [nx - 0.14 + side.ridgeX * 0.7, lerp(ey, tipY, 0.5)], [farTip, tipY - 0.04 + tip], [varied ? Math.min(farTip + 0.08, nx - 0.22 + side.tipX * 0.4) : nx - 0.22 + side.tipX * 0.4, tipY + 0.1 + tip * 0.5], [nx - 0.04, tipY + 0.1]], { passes: 3, w: WIDTH.line });
    } else curve([[fx(-0.12), ey - 0.1], [nx - 0.1 * nw, lerp(ey, tipY, 0.55)], [nx - 0.19 * nw, tipY - 0.07]], { passes: 2, w: WIDTH.fine });
    // Full face, a hooked nose hangs below its nostrils and hides them; a snub one shows them.
    const droop = 0.07 * hook - 0.03 * snub;
    const ball: XY[] = [[nx - 0.2 * nwf + lead, tipY - 0.07], [nx - 0.27 * nwf + lead, tipY + 0.06], [nx - 0.12 * nwf + lead * 0.8, tipY + 0.13], [nx + lead * 0.6, tipY + 0.1 + droop], [nx + 0.13 * nw, tipY + 0.14], [nx + 0.28 * nw, tipY + 0.05], [nx + 0.2 * nw, tipY - 0.08]];
    curve(ball, { passes: 3, w: WIDTH.line });
    for (const s of quarter ? [1, -0.4] : [-1, 1]) {
      const n = Hs(oval(nx + s * 0.13 * nw + lead * 0.5, tipY + 0.07 - 0.02 * snub, 0.065, 0.04 * (1 - 0.4 * hook + 0.45 * snub), 7).map((p) => [p[0], p[1]] as XY));
      pen.scribble(n, { gap: 1, angle: -20, w: WIDTH.line, over: 0.5 });
      pen.curve(n, true, { passes: 2, w: WIDTH.line, wob: 0.6 });
    }
    pen.hatch(Hs([[nx + 0.1, ey + 0.05], [nx + 0.3, lerp(ey, tipY, 0.6)], [nx + 0.34, tipY + 0.08], [nx + 0.16, tipY - 0.05]]), { gap: 2.3 / (varied ? clamp(ft.shade, 0.7, 1.3) : 1), angle: -66, over: 2 });
    // From the nose to the mouth.
    const my = 1.02 + noseL * 0.6 + fy;
    curve([[nx - 0.05 + lead * 0.4, tipY + 0.16], [nx - 0.06 + lead * 0.3, my - 0.12]], { passes: 1, w: WIDTH.fine });
    curve([[nx + 0.06 + lead * 0.4, tipY + 0.16], [nx + 0.06 + lead * 0.3, my - 0.12]], { passes: 1, w: WIDTH.fine });
    if (age !== 'young') {
      // The cast's far fold was drawn where a full face has it, and stays there; a protagonist's keeps inside the cheek.
      if (varied && quarter) {
        const edge = faceEdge(my - 0.1) + 0.1;
        curve([[Math.max(nx - 0.3, edge + 0.05), tipY - 0.02], [Math.max(nx - 0.42, edge), my - 0.2], [Math.max(nx - 0.38, edge + 0.03), my + 0.08]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
      } else curve([[nx - 0.3 + lead, tipY], [nx - 0.46 + lead, my - 0.2], [nx - 0.5 + lead * 0.6, my + 0.1]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
      curve([[nx + 0.3, tipY], [nx + 0.48, my - 0.2], [nx + 0.52, my + 0.1]], { passes: age === 'old' ? 3 : 2, w: WIDTH.fine });
    }
    if (!varied) mouthAt(nx + lead * 0.25, my, mouthW * (quarter ? 0.86 : 1), false);
    else if (quarter) {
      // Turned, the far half of a protagonist's mouth is the shorter, and stops short of the cheek.
      const mx = nx + lead * 0.25;
      mouthAt(mx, my, mouthW * 0.92, false, Math.max(0.1, Math.min(mouthW * 0.62, mx - faceEdge(my) - 0.1)));
    } else mouthAt(nx, my, Math.min(mouthW, -faceEdge(my) - 0.14), false);
    // The crease over the chin, which on a protagonist keeps under a full lip and off a short chin.
    const crease = varied ? Math.min(0.06 * Math.max(0, lipK), 1.74 + chinL - 0.14 - (my + 0.42)) : 0;
    curve([[nx - 0.2 + lead * 0.2, my + 0.42 + crease], [nx + lead * 0.2, my + 0.36 + crease], [nx + 0.2 + lead * 0.2, my + 0.42 + crease]], { passes: 2, w: WIDTH.fine });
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
      // How far a protagonist's eye is open, against the cast's.
      const k = varied ? clamp(eyeOpen() / 0.13, 0.62, 1.4) : 1;
      curve([[-0.76, ey + 0.01], [-0.56, ey - 0.12 * k], [-0.33, ey + 0.01]], { passes: 4, w: WIDTH.bold });
      curve([[-0.74, ey + 0.02], [-0.55, ey + 0.09 * k], [-0.36, ey + 0.02]], { passes: 2, w: WIDTH.fine });
      if (pose !== 'bowed') {
        const iris = Hs(oval(-0.62, ey - 0.01, 0.06, 0.085 * Math.min(k, 1.15), 8).map((p) => [p[0], p[1]] as XY));
        pen.scribble(iris, { gap: 1, w: WIDTH.line, over: 0.4 });
        pen.curve(iris, true, { passes: 2, wob: 0.6 });
      }
      if (ft.soft && pose !== 'bowed') {
        // Lashes, flicked forward from the lid.
        for (const [x, up] of [[-0.74, 0.07], [-0.68, 0.1]] as const) curve([[x, ey - 0.05 * k], [x - 0.08, ey - 0.05 * k - up]], { passes: 2, w: WIDTH.line, wob: 0.5, over: 0 });
      }
      // The dark under the eye of a protagonist who has not slept.
      if (varied && ft.bags > 1 && pose !== 'bowed') {
        const deep = 0.05 * ft.bags;
        pen.hatch(Hs([[-0.76, ey + 0.08], [-0.36, ey + 0.07], [-0.42, ey + 0.11 + deep], [-0.7, ey + 0.12 + deep]]), { gap: 4 / ft.bags, angle: -38, over: 1, w: WIDTH.fine });
      }
    }
    const up = varied ? ft.browUp + Math.max(0, eyeOpen() - 0.15) * 0.9 : 0;
    curve([[-0.74, ey - 0.12], [-0.52, ey - 0.22 - up], [-0.3, ey - 0.1]], { passes: 2, w: WIDTH.fine });
    pen.hatch(Hs([[-0.8, ey - 0.2], [-0.34, ey - 0.26], [-0.24, ey + 0.14], [-0.62, ey + 0.2]]), { gap: 2.2 / ft.socket, angle: -60, over: 2 });
    browAt([[-0.94, ey - 0.26 + browTilt - up], [-0.6, ey - 0.36 - ft.arch - up], [-0.24 + ft.browLen, ey - 0.24 - up - (varied ? browTilt * 0.5 : 0)]], 1.1);
    if (age !== 'young') curve([[-0.66, ey + 0.16], [-0.46, ey + 0.22], [-0.3, ey + 0.14]], { passes: 2, w: WIDTH.fine });
    else if (varied && ft.bags > 1.1) pen.hatch(Hs([[-0.72, ey + 0.08], [-0.36, ey + 0.07], [-0.4, ey + 0.2], [-0.66, ey + 0.2]]), { gap: 2.8, angle: -38, over: 1 });
    // The wing of the nose and the nostril, which go where a protagonist's nose goes.
    const wx = side.tipX * 0.5;
    const wy = side.footY;
    curve([[-0.9 + wx, 0.48 + fy + wy], [-0.76 + wx * 0.6, 0.56 + fy + wy], [-0.78 + wx * 0.6, 0.72 + fy + wy], [-0.9 + wx, 0.76 + fy + wy]], { passes: 3 });
    const n = Hs(oval(-0.97 + wx, 0.7 + fy + wy - 0.02 * snub, 0.075, 0.04 * (1 - 0.3 * hook + 0.4 * snub), 7, 0.3).map((p) => [p[0], p[1]] as XY));
    pen.scribble(n, { gap: 1, w: WIDTH.line, over: 0.5 });
    pen.curve(n, true, { passes: 2, wob: 0.6 });
    if (age !== 'young') curve([[-0.74, 0.7 + fy + wy], [-0.58, 0.95 + fy + side.mouthY], [-0.56, 1.2 + fy + side.mouthY]], { passes: 2, w: WIDTH.fine });
    mouthAt(0, 1.02 + fy + side.mouthY, 0, true);
    // The line of the jaw back to the ear.
    const back = (ft.jaw - 1) * 0.25;
    curve([[-0.5, 1.7 + chinL], [0.0, 1.42 + jd * 0.4], [0.36 + back, 1.0 + jd], [0.42 + back, 0.5]], { passes: 3 });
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
      const at = eyeAt(s);
      const rx = Math.max(far ? 0.25 : 0.33, at.w * 1.16);
      const x = at.ex;
      lens.push({ x, rx });
      // Round rims stay round: over a protagonist's large eyes they are larger every way.
      const ry = varied ? 0.31 * (1 + (rx / (far ? 0.25 : 0.33) - 1) * 0.7) : 0.31;
      pen.curve(Hs(oval(x, ey, rx, ry, 12)), true, wire);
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
    // It hangs from the lobe, wherever a protagonist's ear has put that.
    const lobe = earY + (earBig - (age === 'old' ? 1.15 : 1)) * 0.36;
    const at = profile ? H(0.3, 0.6 + lobe) : quarter ? H(0.74, 0.6 + lobe) : H(1.1 * (1 + stoutK * 0.5), 0.52 + lobe);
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
      // On a protagonist whose hair begins low the fringe stops at the brows.
      const fl = varied ? Math.min(hl, -0.92) : hl;
      const fringe = Hs([[-0.8, hl - 0.1], [0.8, hl - 0.1], [0.74, fl + 0.34], [0.3, fl + 0.26], [-0.1, fl + 0.36], [-0.5, fl + 0.26], [-0.78, fl + 0.36]]);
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
        const tipX = lerp(xa, xb, hr.range(0.35, 0.65));
        const tipY = hl + hr.range(0.24, 0.5);
        // On a protagonist whose hair begins low the locks stop at the brows.
        const tip: XY = [tipX, varied ? Math.min(tipY, -0.56) : tipY];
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
      if (varied && profile) {
        sideCloth(sh, halo);
        return;
      }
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

  /**
   * A protagonist's kerchief or shawl from the side: cloth over the top and
   * the back of the head, the face clear of it in front, tied (or pinned)
   * under the chin. (The cast's is the full-face cloth moved over, and stays.)
   */
  function sideCloth(sh: boolean, halo: number): void {
    const out: XY[] = sh
      ? [[-0.84, -1.02], [-0.6, -1.8], [0.2, -2.02], [1.08, -1.68], [1.5, -0.7], [1.58, 0.6], [1.48, 2.0], [1.66, 3.35], [-0.2, 3.35], [-0.44, 2.16 + chinL]]
      : [[-0.86, -1.0], [-0.56, -1.74], [0.25, -1.86], [1.0, -1.56], [1.4, -0.9], [1.42, -0.1], [1.12, 0.62], [0.62, 0.9]];
    const edge: XY[] = sh
      ? [[-0.3, 1.84 + chinL], [0.08, 1.2], [0.04, 0.3], [-0.1, -0.4], [-0.44, -0.96]]
      : [[0.4, 0.74], [0.22, 0.2], [0.06, -0.36], [-0.12, -0.74], [-0.44, -0.98]];
    const cloth = smooth(Hs([...out, ...edge]), 2, true);
    pen.erase(cloth, halo);
    if (sh) {
      // Wool: woven two ways, and a pin where it closes under the chin.
      pen.scribble(cloth, { angle: -86, gap: 3.4, over: 4, wob: 1.6, w: WIDTH.fine });
      pen.scribble(cloth, { angle: -4, gap: 5, over: 4, wob: 1.6, w: WIDTH.fine });
      for (let i = 0; i < 3; i++) curve([[0.5 + i * 0.3, -1.5 + i * 0.3], [1.0 + i * 0.16, 0.2 + i * 0.4], [0.9 + i * 0.2, 2.2 + i * 0.3]], { passes: 1, w: WIDTH.fine, ink: 'paper' });
    } else {
      pen.hatch(cloth, { angle: -66, gap: 7, w: WIDTH.fine, len: 30 });
      // A printed pattern.
      const c = H(0.5, -0.9);
      for (let i = 0; i < 22; i++) {
        const q = mix(cloth[r.int(0, cloth.length - 1)] as Pt, c, r.range(0.15, 0.6));
        pen.specks(q[0], q[1], 0.8, 2, { w: WIDTH.bold });
      }
      // The band of it along the jaw to the knot under the chin.
      const band = Hs([[0.4, 0.74], [0.62, 0.9], [0.14, 1.36], [-0.42, 1.94 + chinL], [-0.6, 1.8 + chinL], [-0.04, 1.12]]);
      pen.erase(band, 1);
      pen.hatch(band, { gap: 5, angle: -60, w: WIDTH.fine });
      pen.poly(band, true, { passes: 2 });
    }
    pen.curve(Hs(out), false, { passes: 3, wob: 2 });
    pen.curve(Hs(edge), false, { passes: 3, wob: 1.6 });
    if (sh) {
      const pin = H(-0.36, 2.02 + chinL);
      pen.erase(oval(pin[0], pin[1], 9, 9, 8));
      pen.curve(oval(pin[0], pin[1], 7, 7, 8), true, { passes: 3 });
      pen.specks(pin[0], pin[1], 1.5, 5, { w: WIDTH.heavy });
    } else {
      const k = H(-0.5, 1.9 + chinL);
      const knot: Pt[] = [[k[0] - 6, k[1] - 6], [k[0] + 8, k[1] - 5], [k[0] + 30, k[1] + 26], [k[0] + 10, k[1] + 22], [k[0] + 2, k[1] + 8], [k[0] - 12, k[1] + 30], [k[0] - 28, k[1] + 20]];
      pen.erase(knot, 1);
      pen.poly(knot, true, { passes: 3 });
      pen.hatch(knot, { gap: 4, angle: -70 });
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
  /** The bust is a protagonist's own, and not one of the cast's. */
  own: boolean;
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
  } else if (dress === 'blouse' && b.own) {
    // A protagonist's blouse: a soft round collar lying flat in two pale lobes, small buttons down the front, and the cloth
    // gathered from the yoke. (The cast's has a dark bow at the collar, which at the size of a card is a bow tie.)
    const half = b.neckW + 9;
    for (const s of [-1, 1]) {
      const lobe = smooth([Q(cxn + s * 2, neckY + 9), Q(cxn + s * half * 0.5, neckY + 1), Q(cxn + s * half, neckY + 1), Q(cxn + s * (half + 9), neckY + 13), Q(cxn + s * (half * 0.62), neckY + 31), Q(cxn + s * 9, neckY + 27)], 3, true);
      holes.push(lobe);
      b.late.push(() => {
        pen.erase(lobe);
        pen.curve(lobe, true, { passes: 3, wob: 1.2 });
      });
    }
    after.push(() => {
      for (let i = -5; i <= 5; i++) if (i !== 0) pen.line(Q(cxn + i * 14, neckY + 34 + Math.abs(i) * 2), Q(cxn + i * 24, 400), { passes: 1, w: WIDTH.fine, wob: 1.8 });
      pen.curve([Q(cxn - 70 * bw, by + 26), Q(cxn, neckY + 36), Q(cxn + 70 * bw, by + 26)], false, { passes: 2 });
      for (const s of [-1, 1]) {
        pen.line(Q(cxn + s * 6, neckY + 30), Q(cxn + s * 7, 404), { passes: 1, w: WIDTH.fine });
        pen.curve([Q(cxn + s * 60 * bw, by + 20), Q(cxn + s * 104 * bw, by + 2), Q(cxn + s * 138 * bw, by + 40)], false, { passes: 3 });
      }
    });
    dots(Q(cxn, neckY + 40), Q(cxn, neckY + 96), 3, true);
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
