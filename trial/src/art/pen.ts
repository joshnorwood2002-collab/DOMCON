// The pen: everything in the game that is drawn by code is drawn with this.
//
// It imitates ballpoint on ruled paper. No line is straight, every outline is
// gone over two or three times, tone is hatching and scribble and never a flat
// fill, and the only way to make something light is to leave the paper bare.
// A Pen gathers strokes by ink and width and writes them out as a few <path>
// elements with very long path data, never one element per stroke.
//
// It is pure text-building: no document, no canvas, no filters, and the same
// seed always gives the same drawing.

// ---------------------------------------------------------------- colour and width

/** The colours of docs/LOOK.md, exactly. */
export const PALETTE = {
  paper: '#E9E1CF',
  ruling: '#CFC7B4',
  ink: '#16130F',
  blueBlack: '#1D2033',
  graphite: '#4A4640',
  violet: '#6E63B5',
  deepViolet: '#3B3470',
  red: '#C8242B',
  stampRed: '#A32B1E',
  maroon: '#5A1420',
  blot: '#D9623A',
  gaslight: '#D9A441',
} as const;

export type Ink = keyof typeof PALETTE;

/**
 * Stroke widths, in drawing units, before the pen's own `unit` multiplies
 * them. LOOK.md gives no widths, so these are the house widths: use the names.
 */
export const WIDTH = {
  /** Ruling and the faintest pencil. */
  hair: 0.9,
  /** Hatching. */
  fine: 1.3,
  /** Ordinary outlines. */
  line: 1.9,
  /** Outlines that are insisted on: brows, lids, the near edge of a table. */
  bold: 2.8,
  /** Scribbled darks. */
  heavy: 3.8,
} as const;

// ---------------------------------------------------------------- randomness

export interface Rng {
  /** 0 up to but not including 1. */
  next(): number;
  range(lo: number, hi: number): number;
  /** A whole number from lo to hi inclusive. */
  int(lo: number, hi: number): number;
  /** Roughly normal, mean 0, standard deviation 1, never beyond about 3. */
  gauss(): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** A new, independent stream named by a label: adding strokes to one part of a drawing then leaves the rest alone. */
  fork(label: string): Rng;
}

function hashString(text: string): number {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A seeded random stream. The same seed always gives the same numbers. */
export function makeRng(seed: string | number): Rng {
  const key = String(seed);
  let a = hashString(key);
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng: Rng = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    gauss: () => (next() + next() + next() + next() - 2) * 1.73,
    chance: (p) => next() < p,
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
    fork: (label) => makeRng(key + '/' + label),
  };
  return rng;
}

// ---------------------------------------------------------------- geometry

export type Pt = readonly [number, number];

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function mix(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** A rectangle as a polygon, clockwise from the top left. */
export function rect(x: number, y: number, w: number, h: number): Pt[] {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}

/** A rough ellipse as a polygon of n points. */
export function oval(cx: number, cy: number, rx: number, ry: number, n = 14, turn = 0): Pt[] {
  const out: Pt[] = [];
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    out.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return out;
}

/** A four-sided strip along a line, w0 wide at a and w1 wide at b: a limb, a plank, a table leg. */
export function strip(a: Pt, b: Pt, w0: number, w1 = w0): Pt[] {
  const d = dist(a, b) || 1;
  const nx = -(b[1] - a[1]) / d;
  const ny = (b[0] - a[0]) / d;
  return [
    [a[0] + (nx * w0) / 2, a[1] + (ny * w0) / 2],
    [b[0] + (nx * w1) / 2, b[1] + (ny * w1) / 2],
    [b[0] - (nx * w1) / 2, b[1] - (ny * w1) / 2],
    [a[0] - (nx * w0) / 2, a[1] - (ny * w0) / 2],
  ];
}

/** The convex outline round a set of points: what to leave bare behind a thing made of several parts. */
export function hull(points: readonly Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2] as Pt, lower[lower.length - 1] as Pt, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i] as Pt;
    while (upper.length >= 2 && cross(upper[upper.length - 2] as Pt, upper[upper.length - 1] as Pt, q) <= 0) upper.pop();
    upper.push(q);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function centroid(poly: readonly Pt[]): Pt {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p[0];
    y += p[1];
  }
  const n = poly.length || 1;
  return [x / n, y / n];
}

/** Grows (or with a negative amount shrinks) a polygon about its middle. Rough, and good enough for a pen. */
export function grow(poly: readonly Pt[], amount: number): Pt[] {
  const c = centroid(poly);
  return poly.map((p) => {
    const d = dist(c, p) || 1;
    const k = (d + amount) / d;
    return [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k] as Pt;
  });
}

/** The area of a polygon. */
export function area(poly: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) sum += (poly[j] as Pt)[0] * (poly[i] as Pt)[1] - (poly[i] as Pt)[0] * (poly[j] as Pt)[1];
  return Math.abs(sum) / 2;
}

export function inside(poly: readonly Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Pt;
    const b = poly[j] as Pt;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/** Cuts a polygon down to the part inside an upright rectangle. */
export function clipToRect(poly: readonly Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  let out: Pt[] = [...poly];
  const cut = (keep: (p: Pt) => boolean, cross: (a: Pt, b: Pt) => Pt): void => {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i] as Pt;
      const b = src[(i + 1) % src.length] as Pt;
      const ka = keep(a);
      const kb = keep(b);
      if (ka) out.push(a);
      if (ka !== kb) out.push(cross(a, b));
    }
  };
  const atX = (x: number) => (a: Pt, b: Pt): Pt => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y: number) => (a: Pt, b: Pt): Pt => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  cut((p) => p[0] >= x0, atX(x0));
  cut((p) => p[0] <= x1, atX(x1));
  cut((p) => p[1] >= y0, atY(y0));
  cut((p) => p[1] <= y1, atY(y1));
  return out;
}

/** Points along a smooth curve through the given points (Catmull-Rom), for when a curve has to become a polygon. */
export function smooth(points: readonly Pt[], per = 4, closed = false): Pt[] {
  const n = points.length;
  if (n < 3) return [...points];
  const out: Pt[] = [];
  const at = (i: number): Pt => (closed ? (points[((i % n) + n) % n] as Pt) : (points[clamp(i, 0, n - 1)] as Pt));
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  if (!closed) out.push(points[n - 1] as Pt);
  return out;
}

// ---------------------------------------------------------------- the pen

export interface Style {
  /** Which pen. Default: the Pen's own ink. */
  ink?: Ink;
  /** Width in drawing units before the pen's unit: use WIDTH.fine and so on. */
  w?: number;
  /** Opacity, 0 to 1: how hard the pen was pressed. Keep to a few values. */
  o?: number;
}

export interface LineStyle extends Style {
  /** How many times the line is gone over. Default 2. */
  passes?: number;
  /** How far each pass wanders, in units. Default 1.7. */
  wob?: number;
  /** How far the ends may run on past where they were meant to stop. Default 3. */
  over?: number;
  /** Polygons the line is not drawn inside: something stands in front of it. */
  mask?: readonly (readonly Pt[])[];
}

export interface HatchStyle extends Style {
  /** Direction of the strokes in degrees, 0 = level, -55 = leaning the way a right hand leans. Default -55. */
  angle?: number;
  /** Distance between strokes in units. Default 7. */
  gap?: number;
  /** Polygons left bare inside the hatched one: lights, halos, things in front. */
  holes?: readonly (readonly Pt[])[];
  /** Longest single stroke; longer runs are broken into several. Default 150. */
  len?: number;
  /** How far strokes may run past the edge. Default 2. */
  over?: number;
  /** Fraction of strokes left out, 0 to 1. Default 0.04. */
  skip?: number;
  /** How far strokes wander sideways. Default 0.7. */
  wob?: number;
  /** Thins the strokes out from the first point (all there) toward the second (almost none): shading that dies away. */
  fade?: readonly [Pt, Pt];
}

interface Layer {
  /** Path data of the shapes rubbed back to bare paper before this layer's strokes. */
  erase: string;
  halo: number;
  buckets: Map<string, string[]>;
}

const HATCH_ANGLE = -55;

function fmt(n: number): string {
  const v = Math.round(n * 10) / 10;
  return v === 0 ? '0' : String(v);
}

function pt(p: Pt): string {
  return fmt(p[0]) + ' ' + fmt(p[1]);
}

export interface PenOptions {
  /** Multiplies every width and wobble: 1 for plates (1000 units wide); heads and marks choose their own. */
  unit?: number;
  /** The ink used when a stroke names none. */
  ink?: Ink;
  /** Multiplies hatching density (1 = as asked; above 1 = closer strokes). */
  density?: number;
}

export class Pen {
  readonly rnd: Rng;
  unit: number;
  ink: Ink;
  /** Hatching density multiplier: the Court's closeness raises it. */
  density: number;
  /** How many strokes have been made so far. */
  strokes = 0;
  private layers: Layer[] = [{ erase: '', halo: 0, buckets: new Map() }];
  private ruleGap = 0;
  private ruleTop = 0;
  private ruleSpan: readonly [number, number] = [0, 0];
  private ruleKey = '';

  constructor(seed: string | number, options: PenOptions = {}) {
    this.rnd = makeRng(seed);
    this.unit = options.unit ?? 1;
    this.ink = options.ink ?? 'ink';
    this.density = options.density ?? 1;
  }

  // ------------------------------------------------------------ putting ink down

  /** Adds ready-made path data in a style. For the kit's own use and for odd cases. */
  raw(d: string, style: Style = {}, count = 1): void {
    const ink = style.ink ?? this.ink;
    const w = Math.round((style.w ?? WIDTH.line) * this.unit * 100) / 100;
    const o = style.o ?? 1;
    const key = ink + '|' + w + '|' + o;
    const layer = this.layers[this.layers.length - 1] as Layer;
    let bucket = layer.buckets.get(key);
    if (!bucket) {
      bucket = [];
      layer.buckets.set(key, bucket);
    }
    bucket.push(d);
    this.strokes += count;
  }

  /** A shape filled with a colour: only for blots, stains and flames. Never for tone. */
  fill(poly: readonly Pt[], ink: Ink, o = 1): void {
    if (poly.length < 3) return;
    const layer = this.layers[this.layers.length - 1] as Layer;
    const key = 'fill|' + ink + '|' + o;
    let bucket = layer.buckets.get(key);
    if (!bucket) {
      bucket = [];
      layer.buckets.set(key, bucket);
    }
    bucket.push(this.smoothClosed(poly));
    this.strokes += 1;
  }

  private smoothClosed(poly: readonly Pt[]): string {
    const n = poly.length;
    const mid = (i: number): Pt => mix(poly[i % n] as Pt, poly[(i + 1) % n] as Pt, 0.5);
    let d = 'M' + pt(mid(0));
    for (let i = 1; i <= n; i++) d += 'Q' + pt(poly[i % n] as Pt) + ' ' + pt(mid(i));
    return d + 'Z';
  }

  /** One pass of the pen through some points: bowed between corners when `soft` is false, one flowing curve when true. */
  private pass(points: readonly Pt[], soft: boolean, wob: number, over: number, drift = 0): string {
    const r = this.rnd;
    const n = points.length;
    if (n < 2) return '';
    // The whole pass sits a little off the line it restates, and each point wanders from that.
    const dx = r.gauss() * drift;
    const dy = r.gauss() * drift;
    const p: Pt[] = points.map((q) => [q[0] + dx + r.gauss() * wob, q[1] + dy + r.gauss() * wob] as Pt);
    // The ends run on, or stop short.
    if (over !== 0) {
      const a = p[0] as Pt;
      const b = p[1] as Pt;
      const d0 = dist(a, b) || 1;
      const e0 = r.range(-0.3, 1) * over;
      p[0] = [a[0] - ((b[0] - a[0]) / d0) * e0, a[1] - ((b[1] - a[1]) / d0) * e0];
      const y = p[n - 1] as Pt;
      const x = p[n - 2] as Pt;
      const d1 = dist(x, y) || 1;
      const e1 = r.range(-0.3, 1) * over;
      p[n - 1] = [y[0] + ((y[0] - x[0]) / d1) * e1, y[1] + ((y[1] - x[1]) / d1) * e1];
    }
    let d = 'M' + pt(p[0] as Pt);
    if (soft && n > 2) {
      d += 'Q' + pt(p[1] as Pt) + ' ' + pt(n === 3 ? (p[2] as Pt) : mix(p[1] as Pt, p[2] as Pt, 0.5));
      for (let i = 2; i < n - 1; i++) d += 'T' + pt(i === n - 2 ? (p[n - 1] as Pt) : mix(p[i] as Pt, p[i + 1] as Pt, 0.5));
      return d;
    }
    for (let i = 1; i < n; i++) {
      const a = p[i - 1] as Pt;
      const b = p[i] as Pt;
      const len = dist(a, b);
      if (len < 9 * this.unit) {
        d += 'L' + pt(b);
        continue;
      }
      const bow = r.gauss() * Math.min(len * 0.018, wob * 2.2);
      const t = r.range(0.35, 0.65);
      const c: Pt = [lerp(a[0], b[0], t) - ((b[1] - a[1]) / len) * bow, lerp(a[1], b[1], t) + ((b[0] - a[0]) / len) * bow];
      d += 'Q' + pt(c) + ' ' + pt(b);
    }
    return d;
  }

  /** Breaks a run of points where it passes behind the mask polygons. */
  private unmasked(points: readonly Pt[], mask: readonly (readonly Pt[])[]): Pt[][] {
    const step = 6 * this.unit;
    const runs: Pt[][] = [];
    let run: Pt[] = [];
    let last: Pt | null = null;
    const flush = (): void => {
      if (last) run.push(last);
      if (run.length > 1) runs.push(run);
      run = [];
      last = null;
    };
    // Of each visible run only its ends and its corners are kept.
    const visit = (q: Pt, corner: boolean): void => {
      if (mask.some((m) => inside(m, q[0], q[1]))) flush();
      else if (run.length === 0 || corner) {
        run.push(q);
        last = null;
      } else last = q;
    };
    visit(points[0] as Pt, true);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i] as Pt;
      const b = points[i + 1] as Pt;
      const n = Math.max(1, Math.ceil(dist(a, b) / step));
      for (let k = 1; k <= n; k++) visit(mix(a, b, k / n), k === n);
    }
    flush();
    return runs;
  }

  private restate(points: readonly Pt[], soft: boolean, style: LineStyle): void {
    const passes = style.passes ?? 2;
    const wob = (style.wob ?? 1.7) * this.unit;
    const over = (style.over ?? 3) * this.unit;
    const runs = style.mask && style.mask.length > 0 ? this.unmasked(points, style.mask) : [points];
    for (const run of runs) {
      if (run.length < 2) continue;
      let d = '';
      for (let k = 0; k < passes; k++) {
        // Later passes are a little wilder, and sometimes only go part of the way.
        let pts = run;
        if (k > 0 && run.length > 3 && this.rnd.chance(0.35)) {
          const from = this.rnd.int(0, Math.floor(run.length / 3));
          const to = run.length - this.rnd.int(0, Math.floor(run.length / 3));
          if (to - from >= 2) pts = run.slice(from, to);
        }
        d += this.pass(pts, soft, wob * 0.55, over, k === 0 ? wob * 0.3 : wob * 1.1);
      }
      this.raw(d, style, passes);
    }
  }

  /** A straight line, as straight as a hand makes it, gone over `passes` times. Long lines wander on the way. */
  line(a: Pt, b: Pt, style: LineStyle = {}): void {
    const len = dist(a, b);
    const pieces = clamp(Math.round(len / (110 * this.unit)), 1, 5);
    const points: Pt[] = [a];
    for (let i = 1; i < pieces; i++) points.push(mix(a, b, i / pieces));
    points.push(b);
    this.restate(points, false, style);
  }

  /** An outline with corners, open or closed. */
  poly(points: readonly Pt[], closed = true, style: LineStyle = {}): void {
    if (points.length < 2) return;
    if (!closed) {
      this.restate(points, false, style);
      return;
    }
    // A closed outline is started from a different corner each time it is gone over.
    const passes = style.passes ?? 2;
    for (let k = 0; k < passes; k++) {
      const s = this.rnd.int(0, points.length - 1);
      const loop = points.slice(s).concat(points.slice(0, s + 1));
      this.restate(loop, false, { ...style, passes: 1, wob: (style.wob ?? 1.7) * (k === 0 ? 0.5 : 1.5) });
    }
  }

  /** A flowing curve through the points, open or closed. */
  curve(points: readonly Pt[], closed = false, style: LineStyle = {}): void {
    if (points.length < 2) return;
    if (!closed) {
      this.restate(points, true, style);
      return;
    }
    const passes = style.passes ?? 2;
    for (let k = 0; k < passes; k++) {
      const s = this.rnd.int(0, points.length - 1);
      const loop = points.slice(s).concat(points.slice(0, s + 2));
      this.restate(loop, true, { ...style, passes: 1, over: 0 });
    }
  }

  // ------------------------------------------------------------ tone

  /** The runs of each scan line that lie inside the polygon and outside the holes. */
  private scan(
    poly: readonly Pt[],
    holes: readonly (readonly Pt[])[],
    angle: number,
    gap: number,
    exact: boolean,
    phase = 0,
  ): { rows: [number, number][][]; v: number[]; c: number; s: number } {
    const rad = (angle * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const turn = (ring: readonly Pt[]): Pt[] => ring.map((p) => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c] as Pt);
    const outer = turn(poly);
    const inner = holes.map(turn);
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of outer) {
      if (p[1] < lo) lo = p[1];
      if (p[1] > hi) hi = p[1];
    }
    const cuts = (ring: readonly Pt[], v: number): number[] => {
      const xs: number[] = [];
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i] as Pt;
        const b = ring[j] as Pt;
        if (a[1] > v !== b[1] > v) xs.push(a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]));
      }
      return xs.sort((x, y) => x - y);
    };
    const rows: [number, number][][] = [];
    const vs: number[] = [];
    let v = exact ? Math.ceil((lo - phase) / gap) * gap + phase : lo + gap * this.rnd.range(0.2, 0.8);
    for (; v < hi; v += exact ? gap : gap * this.rnd.range(0.6, 1.4)) {
      const xs = cuts(outer, v);
      let runs: [number, number][] = [];
      for (let i = 0; i + 1 < xs.length; i += 2) runs.push([xs[i] as number, xs[i + 1] as number]);
      for (const ring of inner) {
        const hs = cuts(ring, v);
        for (let i = 0; i + 1 < hs.length; i += 2) {
          const h0 = hs[i] as number;
          const h1 = hs[i + 1] as number;
          const next: [number, number][] = [];
          for (const run of runs) {
            if (h1 <= run[0] || h0 >= run[1]) next.push(run);
            else {
              if (h0 > run[0]) next.push([run[0], h0]);
              if (h1 < run[1]) next.push([h1, run[1]]);
            }
          }
          runs = next;
        }
      }
      rows.push(runs);
      vs.push(v);
    }
    return { rows, v: vs, c, s };
  }

  /**
   * Parallel strokes across a polygon, as a hand makes them: none quite
   * parallel, some pressed harder than others, some run together without the
   * pen being lifted.
   */
  hatch(poly: readonly Pt[], style: HatchStyle = {}): void {
    if (poly.length < 3) return;
    const r = this.rnd;
    const u = this.unit;
    const gap = Math.max(1.2 * u, ((style.gap ?? 7) * u) / this.density);
    const maxLen = (style.len ?? 150) * u;
    const over = (style.over ?? 2) * u;
    const wob = (style.wob ?? 0.7) * u;
    const skip = style.skip ?? 0.04;
    const { rows, v, c, s } = this.scan(poly, style.holes ?? [], style.angle ?? HATCH_ANGLE, gap, false);
    const fade = style.fade;
    const fx = fade ? fade[1][0] - fade[0][0] : 0;
    const fy = fade ? fade[1][1] - fade[0][1] : 0;
    const fl = fx * fx + fy * fy || 1;
    // Two pressures: most strokes firm, some light. (A small patch of hatching is all one pressure.)
    const light = rows.length > 14 ? 0.3 : 0;
    const d = ['', ''];
    const count = [0, 0];
    let last: { end: Pt; which: number } | null = null;
    for (let i = 0; i < rows.length; i++) {
      const vv = v[i] as number;
      const reverse = i % 2 === 1;
      for (const run of rows[i] as [number, number][]) {
        let a = run[0] - r.range(-0.5, 1) * over;
        const end = run[1] + r.range(-0.5, 1) * over;
        if (end - a < 1.5 * u) continue;
        while (a < end) {
          let b = a + maxLen * r.range(0.45, 1.25);
          if (end - b < maxLen * 0.3) b = end;
          let leave = skip;
          if (fade) {
            const um = (a + b) / 2;
            const t = (((um * c - vv * s - fade[0][0]) * fx + (um * s + vv * c - fade[0][1]) * fy) / fl);
            leave = Math.max(skip, clamp(t, 0, 1) * 0.94);
            if (b - a > 60 * u) b = a + (b - a) * (1 - clamp(t, 0, 1) * 0.5);
          }
          if (r.chance(leave)) last = null;
          else {
            // Each stroke leans a little off the rest.
            const tilt = r.gauss() * Math.min(gap * 0.45, (b - a) * 0.035);
            const va = vv + r.gauss() * wob - tilt;
            const vb = vv + r.gauss() * wob + tilt;
            let pa: Pt = [a * c - va * s, a * s + va * c];
            let pb: Pt = [b * c - vb * s, b * s + vb * c];
            if (reverse) [pa, pb] = [pb, pa];
            const which: number = r.chance(light) ? 1 : 0;
            let seg: string;
            // Now and then the pen is not lifted between one stroke and the next.
            if (last && last.which === which && dist(last.end, pa) < gap * 2.6 && r.chance(gap < 4.5 * u ? 0.8 : 0.6)) seg = 'L' + pt(pa);
            else {
              seg = 'M' + pt(pa);
              count[which] = (count[which] as number) + 1;
            }
            if (b - a > 40 * u) {
              const vm = (va + vb) / 2 + r.gauss() * Math.min(2.5 * u, (b - a) * 0.014);
              const um = lerp(a, b, r.range(0.35, 0.65));
              seg += 'Q' + pt([um * c - vm * s, um * s + vm * c]) + ' ' + pt(pb);
            } else seg += 'L' + pt(pb);
            d[which] += seg;
            last = { end: pb, which };
          }
          a = b + r.range(-0.05, 0.03) * maxLen;
        }
      }
    }
    const w = style.w ?? WIDTH.fine;
    const o = style.o ?? 1;
    if ((count[0] as number) > 0) this.raw(d[0] as string, { ink: style.ink, w, o }, count[0]);
    if ((count[1] as number) > 0) this.raw(d[1] as string, { ink: style.ink, w, o: Math.round(o * 62) / 100 }, count[1]);
  }

  /** Two sets of strokes crossed: middle tone. */
  cross(poly: readonly Pt[], style: HatchStyle = {}): void {
    const angle = style.angle ?? HATCH_ANGLE;
    this.hatch(poly, style);
    this.hatch(poly, { ...style, angle: angle + this.rnd.range(34, 58), gap: (style.gap ?? 7) * 1.35 });
  }

  /**
   * A mass of scribble: the pen goes back and forth across the polygon without
   * lifting, as for hair or a black coat. One pass; call it twice at different
   * angles for something nearly black.
   */
  scribble(poly: readonly Pt[], style: HatchStyle = {}): void {
    if (poly.length < 3) return;
    const r = this.rnd;
    const u = this.unit;
    const gap = Math.max(1 * u, ((style.gap ?? 4) * u) / this.density);
    const over = (style.over ?? 2) * u;
    const wob = (style.wob ?? 1) * u;
    const { rows, v, c, s } = this.scan(poly, style.holes ?? [], style.angle ?? HATCH_ANGLE, gap, false);
    // Each run that is still being scribbled is a pen that has not been lifted, with its own line so far.
    type Going = { run: [number, number]; forward: boolean; d: string };
    let open: Going[] = [];
    let d = '';
    let count = 0;
    for (let i = 0; i < rows.length; i++) {
      const vv = v[i] as number;
      const next: Going[] = [];
      for (const run of rows[i] as [number, number][]) {
        if (run[1] - run[0] < 1.2 * u) continue;
        const a = run[0] - r.range(-0.6, 1) * over;
        const b = run[1] + r.range(-0.6, 1) * over;
        const tilt = r.gauss() * Math.min(gap * 0.4, (b - a) * 0.03);
        const va = vv + r.gauss() * wob * 0.5 - tilt;
        const vb = vv + r.gauss() * wob * 0.5 + tilt;
        const pa: Pt = [a * c - va * s, a * s + va * c];
        const pb: Pt = [b * c - vb * s, b * s + vb * c];
        // Carry on from a run just above that overlaps this one, if there is one.
        const k = open.findIndex((g) => g.run[0] < run[1] && g.run[1] > run[0] && Math.abs((g.forward ? g.run[1] : g.run[0]) - (g.forward ? run[1] : run[0])) < gap * 7);
        if (k >= 0 && !r.chance(0.07)) {
          const prev = open.splice(k, 1)[0] as Going;
          next.push({ run, forward: !prev.forward, d: prev.d + (prev.forward ? 'L' + pt(pb) + 'L' + pt(pa) : 'L' + pt(pa) + 'L' + pt(pb)) });
        } else {
          next.push({ run, forward: true, d: 'M' + pt(pa) + 'L' + pt(pb) });
        }
        count++;
      }
      for (const g of open) d += g.d;
      open = next;
    }
    for (const g of open) d += g.d;
    if (count > 0) this.raw(d, { ink: style.ink, w: style.w ?? WIDTH.fine, o: style.o }, Math.ceil(count / 2));
  }

  /**
   * Tone by number: 0 is bare paper, about 0.25 one set of strokes, 0.5 crossed,
   * 0.75 crossed and scribbled, 1 as black as a ballpoint goes. This is the
   * ordinary way to shade anything.
   */
  tone(poly: readonly Pt[], level: number, style: HatchStyle = {}): void {
    if (level <= 0.03 || poly.length < 3) return;
    const angle = style.angle ?? HATCH_ANGLE;
    const t = clamp(level, 0, 1);
    const k = style.gap ?? 1;
    if (t < 0.3) {
      this.hatch(poly, { ...style, gap: k * lerp(16, 6.5, t / 0.3) });
      return;
    }
    if (t < 0.55) {
      // Middle tone: the strokes closed up, and a looser set laid across them, never at a neat right angle.
      const g = k * lerp(6.5, 4.4, (t - 0.3) / 0.25);
      this.hatch(poly, { ...style, gap: g });
      this.hatch(poly, { ...style, angle: angle + 38 + this.rnd.range(-6, 6), gap: g * 1.9, skip: 0.12 });
      return;
    }
    if (t < 0.78) {
      // Dark: the pen goes back and forth without lifting, then again another way.
      const g = k * lerp(4.6, 3.3, (t - 0.55) / 0.23);
      this.scribble(poly, { ...style, gap: g });
      this.scribble(poly, { ...style, angle: angle + 44 + this.rnd.range(-8, 8), gap: g * 1.8 });
      return;
    }
    // As black as a ballpoint goes: paper still shows between the strokes.
    const g = k * lerp(3.6, 2.5, (t - 0.78) / 0.22);
    const w = style.w ?? WIDTH.line;
    this.scribble(poly, { ...style, gap: g, w });
    this.scribble(poly, { ...style, angle: angle + 52 + this.rnd.range(-8, 8), gap: g * 1.45, w });
    if (t > 0.9) this.scribble(poly, { ...style, angle: angle - 34, gap: g * 2.2, w });
  }

  // ------------------------------------------------------------ bare paper

  /**
   * Rubs a shape back to bare paper (the ruling returns), so that whatever is
   * drawn next stands in front of whatever was drawn before. `halo` leaves a
   * band of bare paper that much wider all round, as round a head on a hatched
   * ground.
   */
  erase(poly: readonly Pt[], halo = 0): void {
    this.eraseAll([poly], halo);
  }

  /** Rubs several shapes back to bare paper at once. */
  eraseAll(polys: readonly (readonly Pt[])[], halo = 0): void {
    let d = '';
    for (const poly of polys) {
      if (poly.length < 3) continue;
      d += 'M' + poly.map(pt).join('L') + 'Z';
    }
    if (d === '') return;
    const h = Math.round(halo * this.unit * 10) / 10;
    let layer = this.layers[this.layers.length - 1] as Layer;
    if (layer.buckets.size > 0 || (layer.erase !== '' && layer.halo !== h)) {
      layer = { erase: '', halo: h, buckets: new Map() };
      this.layers.push(layer);
    }
    layer.erase += d;
    layer.halo = h;
    if (this.ruleGap > 0) {
      for (const poly of polys) {
        // Small things are not worth ruling again: nobody can see a rule through a chair leg.
        if (poly.length < 3 || area(poly) < 3500) continue;
        const { rows, v } = this.scan(poly, [], 0, this.ruleGap, true, this.ruleTop);
        let rd = '';
        for (let i = 0; i < rows.length; i++) {
          for (const run of rows[i] as [number, number][]) {
            const x0 = Math.max(run[0], this.ruleSpan[0]);
            const x1 = Math.min(run[1], this.ruleSpan[1]);
            if (x1 - x0 > 1) rd += 'M' + fmt(x0) + ' ' + fmt(v[i] as number) + 'H' + fmt(x1);
          }
        }
        if (rd !== '') {
          const bucket = layer.buckets.get(this.ruleKey) ?? [];
          bucket.push(rd);
          layer.buckets.set(this.ruleKey, bucket);
        }
      }
    }
  }

  /** Rules the page: level lines `gap` apart from `top` down, between x0 and x1. Call it first. */
  rule(gap: number, top: number, x0: number, x1: number, bottom: number): void {
    this.ruleGap = gap;
    this.ruleTop = top;
    this.ruleSpan = [x0, x1];
    this.ruleKey = 'ruling|' + Math.round(WIDTH.hair * this.unit * 100) / 100 + '|1';
    let d = '';
    for (let y = top; y <= bottom; y += gap) d += 'M' + fmt(x0) + ' ' + fmt(y) + 'H' + fmt(x1);
    const layer = this.layers[0] as Layer;
    layer.buckets.set(this.ruleKey, [d]);
  }

  // ------------------------------------------------------------ accidents

  /** A blot of the orange-red that gets on everything: a soft stain with a darker middle and a few spatters. */
  blot(x: number, y: number, r: number, ink: Ink = 'blot'): void {
    const g = this.rnd;
    const blob = (cx: number, cy: number, rad: number, o: number): void => {
      const n = 9;
      const ring: Pt[] = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const rr = rad * g.range(0.55, 1.25);
        ring.push([cx + Math.cos(a) * rr * 1.15, cy + Math.sin(a) * rr]);
      }
      this.fill(ring, ink, o);
    };
    blob(x, y, r, 0.3);
    blob(x + g.gauss() * r * 0.25, y + g.gauss() * r * 0.25, r * 0.7, 0.35);
    blob(x + g.gauss() * r * 0.3, y + g.gauss() * r * 0.3, r * 0.4, 0.45);
    const spatters = g.int(2, 5);
    for (let i = 0; i < spatters; i++) {
      const a = g.range(0, Math.PI * 2);
      const far = r * g.range(1.3, 2.6);
      blob(x + Math.cos(a) * far, y + Math.sin(a) * far, r * g.range(0.08, 0.22), 0.5);
    }
  }

  /** A thumb smudge: graphite dragged across the paper. */
  smudge(x: number, y: number, r: number, ink: Ink = 'graphite'): void {
    const g = this.rnd;
    const lean = g.range(-0.6, 0.2);
    for (let i = 0; i < 4; i++) {
      this.fill(oval(x + g.gauss() * r * 0.3, y + g.gauss() * r * 0.2, r * g.range(0.6, 1.2), r * g.range(0.3, 0.6), 8, lean), ink, 0.05);
    }
  }

  /** Specks of ink flicked off the pen. */
  specks(x: number, y: number, spread: number, count: number, style: Style = {}): void {
    const g = this.rnd;
    let d = '';
    for (let i = 0; i < count; i++) {
      const px = x + g.gauss() * spread;
      const py = y + g.gauss() * spread;
      d += 'M' + fmt(px) + ' ' + fmt(py) + 'l' + fmt(g.range(-1, 1) * this.unit) + ' ' + fmt(g.range(0.2, 1.2) * this.unit);
    }
    this.raw(d, { ink: style.ink, w: style.w ?? WIDTH.bold, o: style.o }, count);
  }

  // ------------------------------------------------------------ lettering

  /**
   * Capitals, figures and a little punctuation, printed by hand: for a name
   * on a door, a number on a calendar. `size` is the height of a letter.
   * Returns the x where the writing stopped.
   */
  letters(text: string, x: number, y: number, size: number, style: LineStyle = {}): number {
    let cx = x;
    const r = this.rnd;
    for (const ch of text.toUpperCase()) {
      const glyph = GLYPHS[ch];
      if (ch === ' ' || !glyph) {
        cx += size * 0.5;
        continue;
      }
      const lift = r.gauss() * size * 0.03;
      for (const strokeText of glyph.split(' ')) {
        const points: Pt[] = [];
        for (let i = 0; i + 1 < strokeText.length; i += 2) {
          points.push([cx + (Number(strokeText[i]) / 4) * size * 0.56, y + lift - (Number(strokeText[i + 1]) / 6) * size]);
        }
        if (points.length >= 2) this.restate(points, false, { passes: 2, wob: size * 0.03 / this.unit, over: size * 0.04 / this.unit, w: WIDTH.line, ...style });
      }
      cx += size * (ch === 'I' || ch === '1' || ch === '.' || ch === ',' || ch === ':' ? 0.6 : ch === 'M' || ch === 'W' ? 0.86 : 0.76);
    }
    return cx;
  }

  // ------------------------------------------------------------ writing it out

  /** The finished drawing: a complete <svg> element on paper. */
  svg(width: number, height: number, extra = ''): string {
    const out: string[] = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet">`);
    out.push(`<rect width="${width}" height="${height}" fill="${PALETTE.paper}"/>`);
    for (const layer of this.layers) {
      if (layer.erase !== '') {
        const halo = layer.halo > 0 ? ` stroke="${PALETTE.paper}" stroke-width="${layer.halo * 2}" stroke-linejoin="round"` : '';
        out.push(`<path d="${layer.erase}" fill="${PALETTE.paper}"${halo}/>`);
      }
      for (const [key, parts] of layer.buckets) {
        const bits = key.split('|');
        if (bits[0] === 'fill') {
          const o = bits[2] === '1' ? '' : ` fill-opacity="${bits[2]}"`;
          out.push(`<path d="${parts.join('')}" fill="${PALETTE[bits[1] as Ink]}"${o}/>`);
        } else {
          const o = bits[2] === '1' ? '' : ` stroke-opacity="${bits[2]}"`;
          out.push(`<path d="${parts.join('')}" fill="none" stroke="${PALETTE[bits[0] as Ink]}" stroke-width="${bits[1]}" stroke-linecap="round" stroke-linejoin="round"${o}/>`);
        }
      }
    }
    if (extra !== '') out.push(extra);
    out.push('</svg>');
    return out.join('');
  }
}

/**
 * The hand-printed alphabet: each letter is a few pen strokes on a grid 4 wide
 * and 6 high, written as pairs of digits (x then y, y upward from the line).
 */
const GLYPHS: Readonly<Record<string, string>> = {
  A: '002640 1232', B: '000636453404 3443413000', C: '4536160501103041', D: '00062644422000', E: '46060040 0333', F: '460600 0333',
  G: '45160501104143 2343', H: '0006 4640 0343', I: '2026 1030 1636', J: '3646411001', K: '0006 460340', L: '060040', M: '0006234640',
  N: '00064046', O: '1605011041453616', P: '00063645342303', Q: '1605011041453616 2241', R: '00063645342303 2340', S: '45360615043342411001',
  T: '0646 2620', U: '0601104146', V: '062046', W: '0610233046', X: '0046 0640', Y: '062346 2320', Z: '06460040',
  '0': '1605011041453616', '1': '152620 1030', '2': '05163645340040', '3': '051636453423 2342411001', '4': '3630 360343',
  '5': '4606043443411001', '6': '361605011041423303', '7': '064620', '8': '16364533130516 1302011030414233', '9': '104145361605041343',
  '.': '2021', ',': '2010', ':': '2021 2425', '-': '1333', "'": '2624',
};
