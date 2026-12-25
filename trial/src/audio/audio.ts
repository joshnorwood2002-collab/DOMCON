// The sound of the game, synthesised with the Web Audio API as it runs. There
// are no audio files. Nothing here touches Web Audio until unlock() has been
// called from a tap or a key press, and every call is safe when Web Audio is
// missing, blocked or suspended: the game must never fail because of sound.
//
// The file has four parts: the lists (which sounds exist, which plate has
// which room tone), the Synth (builds any one sound on any audio context), the
// beds (the continuous room tones), and createAudio() (the live engine). At
// the foot is renderAudio(), which renders every sound without playing it and
// measures it; scripts/audio-check.ts runs that in a real browser.

import type { AudioEngine } from '../contracts.ts';

// ================================================================ the lists

/** Sounds the script may ask for with `> sound`. The order is LOOK.md's. */
export const SCRIPT_CUES = [
  'knock', 'bell', 'door', 'door_slam', 'laugh', 'spoon', 'footsteps', 'stairs', 'crowd',
  'applause', 'shriek', 'gramophone', 'telephone', 'tram', 'plate', 'whip', 'match',
  'rain', 'harmonium', 'piano', 'clock', 'window', 'faint',
  // The town K. walks out into on an evening of his own.
  'fair_organ', 'ship_horn', 'castle_hum', 'leaves', 'train', 'violin', 'bounce',
] as const;

/** Sounds the interface plays itself. */
export const INTERFACE_CUES = ['type', 'pencil', 'page', 'stamp', 'dice'] as const;

export type CueName = (typeof SCRIPT_CUES)[number] | (typeof INTERFACE_CUES)[number];

export const CUE_NAMES: readonly CueName[] = [...SCRIPT_CUES, ...INTERFACE_CUES];

/** The kinds of room tone. */
export const FAMILIES = [
  'silence', 'lodging', 'bank', 'tenement', 'court', 'advocate', 'cathedral', 'night',
  // The town: each of its five places has an air of its own, named as its plate is.
  'streets', 'inn', 'fair', 'quay', 'landing',
] as const;
export type Family = (typeof FAMILIES)[number];

export interface Ambience {
  readonly family: Family;
  /** A Court plate: the air closes in and a pulse comes up as Breath falls. */
  readonly court: boolean;
}

const plain = (family: Family): Ambience => ({ family, court: false });
const court = (family: Family): Ambience => ({ family, court: true });

/**
 * Every plate of LOOK.md and its room tone. A Court plate inside the
 * advocate's house or the cathedral keeps that house's tone (the gas flame,
 * the harmonium) and takes the Court's closeness on top of it.
 */
export const PLATE_AMBIENCE: Readonly<Record<string, Ambience>> = {
  cover: plain('silence'),
  // The lodging, and the other quiet rooms where somebody sits alone.
  bedroom: plain('lodging'),
  bedroom_night: plain('lodging'),
  parlour: plain('lodging'),
  burstner: plain('lodging'),
  hall: plain('lodging'),
  dining_room: plain('lodging'),
  desk: plain('lodging'),
  mother: plain('lodging'),
  // The bank.
  office: plain('bank'),
  corridor: plain('bank'),
  calendar: plain('bank'),
  // The tenements of the suburb, and the tavern, which has the same voices.
  street: plain('tenement'),
  stairwell: plain('tenement'),
  usher_room: plain('tenement'),
  assembly_empty: plain('tenement'),
  painter_stair: plain('tenement'),
  tavern: plain('tenement'),
  // The Court.
  lumber_room: court('court'),
  assembly: court('court'),
  offices: court('court'),
  studio: court('court'),
  // The advocate's house.
  sickroom: court('advocate'),
  study: plain('advocate'),
  kitchen: plain('advocate'),
  maids_room: court('advocate'),
  // The cathedral.
  nave: court('cathedral'),
  altarpiece: court('cathedral'),
  side_pulpit: court('cathedral'),
  // The last night, and the dream, which is as quiet.
  square: plain('night'),
  bridge: plain('night'),
  quarry: plain('night'),
  dream: plain('night'),
  // The town on an evening of his own. None of it is the Court's, whatever is said of the hill.
  streets: plain('streets'),
  inn: plain('inn'),
  fair: plain('fair'),
  quay: plain('quay'),
  landing: plain('landing'),
};

const SILENCE: Ambience = plain('silence');

/** The room tone for a plate. Null, the cover and any name not in the list are silence. */
export function ambienceFor(id: string | null | undefined): Ambience {
  if (typeof id !== 'string') return SILENCE;
  return Object.hasOwn(PLATE_AMBIENCE, id) ? (PLATE_AMBIENCE[id] as Ambience) : SILENCE;
}

/**
 * The four notes on the upright piano, as MIDI numbers: A, the E below it, F,
 * the D below that. Two falling steps, the second lower than the first, and it
 * stops on the D without coming home. Heard in the first chapter and again at
 * the quarry; they never change.
 */
export const PIANO_NOTES: readonly number[] = [69, 64, 65, 62];

// ================================================================ levels

const MUSIC_LEVEL = 0.55;
const EFFECTS_LEVEL = 1;
const MASTER_LEVEL = 0.85;
/** Seconds over which one room tone gives way to the next. */
const CROSS_FADE = 1.1;
/** No more sounding voices than this at once; a cue that would exceed it is dropped. */
const MAX_VOICES = 90;
/** The same sound cannot start twice within this many seconds. */
const MIN_GAP: Partial<Record<CueName, number>> = {
  type: 0.03, pencil: 0.12, dice: 0.15, stamp: 0.15, page: 0.2,
  whip: 1.5, gramophone: 2, crowd: 1, applause: 1, rain: 1.5, tram: 1.5, faint: 4, piano: 2.3, harmonium: 1.5, shriek: 1.2,
};
const DEFAULT_GAP = 0.25;
/** Where the filter over everything sits when nobody is fainting. */
const OPEN_HZ = 18000;

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);
const hertz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

/** A small seeded generator, so that a measured sound is the same every time. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ================================================================ the synth

interface Shape {
  /** Seconds to full level. */
  attack?: number;
  /** Hold the level and let go at the end, where the default is to die away from the attack. */
  flat?: boolean;
  /** Seconds of letting go, for a flat sound. */
  release?: number;
  /** -1 left to 1 right. */
  pan?: number;
  /** Where the sound goes, if not straight to the synth's output. */
  out?: AudioNode;
}

interface ToneOptions extends Shape {
  type?: OscillatorType;
  /** Glide to this frequency over the note. */
  slideTo?: number;
  /** Cents. */
  detune?: number;
  /** A slow oscillator, already scaled to cents, that bends the pitch. */
  waver?: AudioNode;
  /**
   * The pitch drawn over the note, in place of `slideTo`: [seconds from its
   * start, multiple of the frequency] pairs, and the pitch glides from each to
   * the next. A note that is reached for, a horn as the steam comes up.
   */
  bend?: readonly (readonly [number, number])[];
}

interface NoiseOptions extends Shape {
  filter?: BiquadFilterType;
  freq?: number;
  q?: number;
  /** Sweep the filter to this frequency over the sound. */
  sweepTo?: number;
}

interface FilterSpec {
  type: BiquadFilterType;
  freq: number;
  q?: number;
  /** Decibels, for the kinds of filter that lift or lower a band. */
  gain?: number;
}

export interface SynthOptions {
  random?: () => number;
  /** A way to the speakers that the faint does not muffle. */
  direct?: AudioNode;
  /** The cut-off of the filter everything else passes through. */
  faintCutoff?: AudioParam;
}

/**
 * Builds sounds on any audio context. The live engine and the measurements
 * share it, so what is measured is what plays.
 */
export class Synth {
  voices = 0;
  private readonly ctx: BaseAudioContext;
  private readonly out: AudioNode;
  private readonly direct: AudioNode;
  private readonly faintCutoff: AudioParam | null;
  private readonly random: () => number;
  private readonly white: AudioBuffer;

  constructor(ctx: BaseAudioContext, out: AudioNode, options: SynthOptions = {}) {
    this.ctx = ctx;
    this.out = out;
    this.direct = options.direct ?? out;
    this.faintCutoff = options.faintCutoff ?? null;
    this.random = options.random ?? Math.random;
    this.white = whiteNoise(ctx, this.random);
  }

  private rand(low: number, high: number): number {
    return low + this.random() * (high - low);
  }

  /** Counts a voice and takes its nodes apart when it has finished. */
  private track(node: AudioScheduledSourceNode, chain: readonly AudioNode[], counted = true): void {
    if (counted) this.voices += 1;
    node.onended = () => {
      if (counted) this.voices -= 1;
      for (const link of [node, ...chain]) {
        try {
          link.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    };
  }

  private envelope(gain: AudioParam, at: number, duration: number, level: number, shape: Shape, defaultAttack: number): void {
    const attack = Math.max(0.001, Math.min(shape.attack ?? defaultAttack, duration * 0.5));
    gain.setValueAtTime(0.0001, at);
    gain.linearRampToValueAtTime(Math.max(0.0001, level), at + attack);
    if (shape.flat) {
      const release = Math.max(0.005, Math.min(shape.release ?? 0.05, duration - attack));
      gain.setValueAtTime(Math.max(0.0001, level), Math.max(at + attack, at + duration - release));
      gain.linearRampToValueAtTime(0.0001, at + duration);
    } else {
      gain.exponentialRampToValueAtTime(0.0001, at + duration);
    }
  }

  /** Sends a finished voice on its way, panned if asked. */
  private send(gain: GainNode, shape: Shape, chain: AudioNode[]): void {
    let last: AudioNode = gain;
    if (shape.pan && 'createStereoPanner' in this.ctx) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.min(1, Math.max(-1, shape.pan));
      gain.connect(panner);
      chain.push(panner);
      last = panner;
    }
    last.connect(shape.out ?? this.out);
  }

  tone(frequency: number, at: number, duration: number, level: number, options: ToneOptions = {}): void {
    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscillator.type = options.type ?? 'sine';
    oscillator.frequency.setValueAtTime(frequency, at);
    if (options.slideTo) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.slideTo), at + duration);
    for (const [after, ratio] of options.bend ?? []) {
      const pitch = Math.max(20, frequency * ratio);
      if (after <= 0) oscillator.frequency.setValueAtTime(pitch, at);
      else oscillator.frequency.exponentialRampToValueAtTime(pitch, at + after);
    }
    if (options.detune) oscillator.detune.value = options.detune;
    if (options.waver) options.waver.connect(oscillator.detune);
    this.envelope(gain.gain, at, duration, level, options, 0.004);
    const chain: AudioNode[] = [gain];
    oscillator.connect(gain);
    this.send(gain, options, chain);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
    this.track(oscillator, chain);
  }

  noise(at: number, duration: number, level: number, options: NoiseOptions = {}): void {
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = this.white;
    source.loop = true;
    filter.type = options.filter ?? 'lowpass';
    filter.frequency.setValueAtTime(options.freq ?? 2000, at);
    if (options.q !== undefined) filter.Q.value = options.q;
    if (options.sweepTo) filter.frequency.exponentialRampToValueAtTime(Math.max(40, options.sweepTo), at + duration);
    this.envelope(gain.gain, at, duration, level, options, 0.002);
    const chain: AudioNode[] = [filter, gain];
    source.connect(filter);
    filter.connect(gain);
    this.send(gain, options, chain);
    source.start(at, this.random() * 1.5);
    source.stop(at + duration + 0.02);
    this.track(source, chain);
  }

  /**
   * A row of filters that several voices share until `until`: the door a whip
   * is heard through, the horn of a gramophone, the wall in front of a piano.
   * Returns the node to send those voices to.
   */
  private through(at: number, until: number, filters: readonly FilterSpec[], level = 1, out?: AudioNode): AudioNode {
    const nodes: AudioNode[] = [];
    for (const spec of filters) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = spec.type;
      filter.frequency.value = spec.freq;
      if (spec.q !== undefined) filter.Q.value = spec.q;
      if (spec.gain !== undefined) filter.gain.value = spec.gain;
      nodes[nodes.length - 1]?.connect(filter);
      nodes.push(filter);
    }
    const gain = this.ctx.createGain();
    gain.gain.value = level;
    nodes[nodes.length - 1]?.connect(gain);
    nodes.push(gain);
    gain.connect(out ?? this.out);
    // A silent source whose only work is to say when the row can be taken apart.
    const sentinel = this.ctx.createOscillator();
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    sentinel.connect(mute);
    mute.connect(gain);
    sentinel.start(at);
    sentinel.stop(until + 0.1);
    this.track(sentinel, [mute, ...nodes], false);
    return nodes[0] as AudioNode;
  }

  /** A slow oscillator scaled to `cents`, to connect to the pitch of other voices. */
  private waver(at: number, until: number, rate: number, cents: number): AudioNode {
    const wave = this.ctx.createOscillator();
    const amount = this.ctx.createGain();
    wave.frequency.value = rate;
    amount.gain.value = cents;
    wave.connect(amount);
    wave.start(at);
    wave.stop(until + 0.05);
    this.track(wave, [amount], false);
    return amount;
  }

  // ---------------------------------------------------------------- parts
  // Small sounds that both a named cue and a room tone use.

  /** One knuckle on a door: a low thump with a woody click on top. */
  private thump(at: number, level: number, shape: Shape = {}): void {
    this.tone(205, at, 0.1, 0.5 * level, { ...shape, slideTo: 150 });
    this.tone(430, at, 0.06, 0.32 * level, { ...shape, type: 'triangle', slideTo: 300 });
    this.noise(at, 0.03, 0.65 * level, { ...shape, filter: 'bandpass', freq: 1900, q: 1.6 });
  }

  /** One strike on a small bell: partials that are not multiples of each other. */
  private strike(frequency: number, at: number, ring: number, level: number, shape: Shape = {}): void {
    const partials: readonly (readonly [number, number, number])[] = [[1, 1, 1], [2.01, 0.55, 0.75], [2.76, 0.42, 0.55], [4.07, 0.22, 0.35], [5.43, 0.12, 0.22]];
    for (const [ratio, share, life] of partials) this.tone(frequency * ratio, at, ring * life, level * share, { ...shape, attack: 0.002 });
    this.noise(at, 0.012, level * 0.35, { ...shape, filter: 'highpass', freq: 3000 });
  }

  /** One footfall on boards: the heel, then the sole. */
  private step(at: number, level: number, pitch: number, shape: Shape = {}): void {
    this.tone(230 * pitch, at, 0.07, 0.4 * level, { ...shape, type: 'triangle', slideTo: 150 * pitch });
    this.noise(at, 0.05, 0.35 * level, { ...shape, filter: 'bandpass', freq: 850 * pitch, q: 1.4 });
    this.noise(at + 0.07, 0.035, 0.2 * level, { ...shape, filter: 'bandpass', freq: 2300, q: 1.2 });
  }

  /** One syllable of a voice heard without its words. */
  private syllable(pitch: number, at: number, duration: number, level: number, shape: Shape = {}): void {
    const end = at + duration;
    const formant = this.rand(650, 1250);
    const mouth = this.through(at, end, [{ type: 'bandpass', freq: formant, q: 2.2 }], 1, shape.out);
    const nose = this.through(at, end, [{ type: 'bandpass', freq: formant * 2.3, q: 3 }], 0.45, shape.out);
    for (const out of [mouth, nose]) {
      this.tone(pitch, at, duration, level, { type: 'sawtooth', slideTo: pitch * this.rand(0.82, 1.12), attack: 0.03, pan: shape.pan, out });
    }
  }

  /** One key of a typewriter: the click, the type bar on the platen, a small ring of the frame. */
  typeKey(at: number, level: number, shape: Shape = {}): void {
    this.noise(at, 0.012, 0.5 * level, { ...shape, filter: 'highpass', freq: 2600 });
    this.noise(at + 0.004, 0.035, 0.6 * level, { ...shape, filter: 'bandpass', freq: 1400, q: 1.3 });
    this.tone(270, at + 0.004, 0.045, 0.3 * level, { ...shape, type: 'triangle', slideTo: 180 });
    this.tone(4200, at + 0.006, 0.05, 0.05 * level, shape);
  }

  /** One beat of a clock: `tock` is the lower of the two. */
  tick(at: number, tock: boolean, level: number, shape: Shape = {}): void {
    this.noise(at, 0.018, 0.5 * level, { ...shape, filter: 'bandpass', freq: tock ? 2300 : 3300, q: 5 });
    this.tone(tock ? 1450 : 2050, at, 0.03, 0.22 * level, shape);
    this.tone(tock ? 420 : 520, at, 0.04, 0.12 * level, { ...shape, type: 'triangle' });
  }

  /**
   * The four notes on the upright. `cutoff` is how much felt (and how much
   * wall) is in the way; the notes themselves are always PIANO_NOTES.
   */
  piano(at: number, level: number, cutoff: number, out?: AudioNode): void {
    const gap = 0.56;
    const end = at + gap * 3 + 2.6;
    const felt = this.through(at, end, [{ type: 'lowpass', freq: cutoff, q: 0.5 }], 1, out);
    const shares = [1, 0.5, 0.3, 0.14, 0.07];
    const lives = [1.7, 1.25, 0.9, 0.6, 0.4];
    PIANO_NOTES.forEach((midi, index) => {
      const when = at + index * gap;
      const frequency = hertz(midi);
      const long = index === PIANO_NOTES.length - 1 ? 1.45 : 1;
      shares.forEach((share, k) => {
        const partial = k + 1;
        // Stiff strings: the upper partials sit a little sharp.
        this.tone(frequency * partial * (1 + 0.0005 * partial * partial), when, (lives[k] as number) * long, 0.3 * level * share, { attack: 0.005, out: felt });
      });
      // The second string of the pair, a hair out of tune, as on an upright nobody has tuned.
      this.tone(frequency, when, 1.4 * long, 0.11 * level, { type: 'triangle', detune: 6, attack: 0.005, out: felt });
      this.noise(when, 0.03, 0.22 * level, { filter: 'lowpass', freq: 900, out: felt });
    });
  }

  /** A chord on reeds that do not agree with each other. */
  reeds(at: number, notes: readonly number[], duration: number, level: number, out?: AudioNode): void {
    const box = this.through(at, at + duration, [{ type: 'lowpass', freq: 1900, q: 0.6 }, { type: 'peaking', freq: 900, q: 1 }], 1, out);
    notes.forEach((midi, index) => {
      const frequency = hertz(midi);
      const shape = { flat: true, attack: 0.28 + index * 0.03, release: 0.6, out: box };
      this.tone(frequency, at, duration, level, { ...shape, type: 'sawtooth', detune: -9 - index * 2 });
      this.tone(frequency, at, duration, level, { ...shape, type: 'sawtooth', detune: 8 + index * 3 });
      this.tone(frequency * 2, at, duration, level * 0.3, { ...shape, type: 'square', detune: 4 });
    });
    // The bellows.
    this.noise(at, duration, level * 0.5, { filter: 'bandpass', freq: 2400, q: 0.6, flat: true, attack: 0.4, release: 0.6, out });
  }

  /**
   * A worn record of a waltz: a thin band of sound, pitch that will not hold
   * still, crackle. `bars` of three beats, starting at bar `from` of four.
   */
  gramophone(at: number, level: number, bars: number, from = 0, out?: AudioNode): void {
    const beat = 0.37;
    const length = bars * 3 * beat;
    const end = at + length + 0.5;
    const horn = this.through(at, end, [{ type: 'highpass', freq: 430, q: 0.7 }, { type: 'lowpass', freq: 2500, q: 0.8 }, { type: 'peaking', freq: 1300, q: 1.2 }], level, out);
    const wow = this.waver(at, end, 0.62, 22);
    const flutter = this.waver(at, end, 3.3, 6);
    const play = (midi: number, when: number, beats: number, share: number, type: OscillatorType): void => {
      for (const waver of [wow, flutter]) {
        this.tone(hertz(midi), when, beats * beat * 0.94, share * 0.5, { type, flat: true, attack: 0.03, release: 0.08, waver, out: horn });
      }
    };
    // The tune, one line a bar: [note, beat it starts on, beats it lasts].
    const tune: readonly (readonly (readonly [number, number, number])[])[] = [
      [[74, 0, 2], [71, 2, 1]],
      [[79, 0, 3]],
      [[78, 0, 1], [76, 1, 1], [72, 2, 1]],
      [[71, 0, 3]],
    ];
    // Under it: a bass note on the first beat and a chord on the other two.
    const under: readonly (readonly [number, readonly number[]])[] = [[55, [59, 62]], [55, [59, 62]], [54, [60, 62]], [55, [59, 62]]];
    for (let bar = 0; bar < bars; bar++) {
      const index = (from + bar) % tune.length;
      const start = at + bar * 3 * beat;
      for (const [midi, on, beats] of tune[index] ?? []) play(midi, start + on * beat, beats, 0.34, 'sawtooth');
      const [bass, chord] = under[index] ?? [55, []];
      play(bass, start, 1, 0.3, 'square');
      for (const on of [1, 2]) for (const midi of chord) play(midi, start + on * beat, 0.6, 0.13, 'square');
    }
    // The surface of the record: hiss, a tick once a turn, and dust.
    const surface = this.through(at, end, [{ type: 'lowpass', freq: 5200 }], level, out);
    this.noise(at, length + 0.4, 0.035, { filter: 'highpass', freq: 2800, flat: true, attack: 0.05, release: 0.2, out: surface });
    for (let turn = at + 0.1; turn < at + length; turn += 0.77) this.noise(turn, 0.012, 0.3, { filter: 'bandpass', freq: 1700, q: 1, out: surface });
    const specks = Math.round(length * 9);
    for (let i = 0; i < specks; i++) {
      this.noise(at + this.random() * length, 0.006, this.rand(0.08, 0.3), { filter: 'bandpass', freq: this.rand(2500, 4500), q: 0.8, out: surface });
    }
  }

  // ---------------------------------------------------------------- the named sounds

  /** One named sound, starting at time `at`. A name not in CUE_NAMES does nothing. */
  cue(name: string, at: number): void {
    switch (name as CueName) {
      case 'knock':
        // Three knuckles on a door, the last the firmest.
        this.thump(at, 0.8);
        this.thump(at + 0.17, 0.85);
        this.thump(at + 0.34, 1);
        break;

      case 'bell':
        // A small bell on a spring, pulled: it strikes, strikes again, and jangles out.
        this.strike(1870, at, 1.1, 0.26);
        this.strike(1870, at + 0.21, 1.2, 0.22);
        this.strike(1870, at + 0.36, 1.5, 0.15);
        this.strike(1870, at + 0.47, 1.6, 0.09);
        break;

      case 'door':
        // The latch, the hinge, the door coming to.
        this.noise(at, 0.03, 0.45, { filter: 'bandpass', freq: 2600, q: 2 });
        this.tone(310, at + 0.01, 0.05, 0.2, { type: 'triangle' });
        {
          const hinge = this.through(at, at + 0.6, [{ type: 'bandpass', freq: 1100, q: 3 }]);
          this.tone(233, at + 0.08, 0.36, 0.5, { type: 'sawtooth', slideTo: 322, flat: true, attack: 0.08, release: 0.12, out: hinge });
        }
        this.tone(190, at + 0.52, 0.11, 0.42, { slideTo: 140 });
        this.tone(380, at + 0.52, 0.06, 0.2, { type: 'triangle', slideTo: 260 });
        this.noise(at + 0.52, 0.045, 0.4, { filter: 'bandpass', freq: 1500, q: 1.2 });
        this.noise(at + 0.57, 0.02, 0.3, { filter: 'bandpass', freq: 2900, q: 2.5 });
        break;

      case 'door_slam':
        // The whole door against its frame, and the frame answering.
        this.tone(190, at, 0.3, 0.5, { slideTo: 95 });
        this.tone(340, at, 0.16, 0.5, { type: 'triangle', slideTo: 170 });
        this.noise(at, 0.3, 0.75, { filter: 'lowpass', freq: 3600, sweepTo: 320 });
        this.noise(at, 0.02, 0.5, { filter: 'highpass', freq: 2000 });
        this.noise(at + 0.09, 0.03, 0.3, { filter: 'bandpass', freq: 2700, q: 3 });
        this.noise(at + 0.15, 0.025, 0.18, { filter: 'bandpass', freq: 3100, q: 3 });
        this.tone(610, at + 0.02, 0.35, 0.07, { type: 'triangle' });
        break;

      case 'laugh': {
        // Not a recording of anybody: six falling syllables and the breath between them.
        let pitch = 300;
        for (let i = 0; i < 6; i++) {
          const when = at + i * 0.165 + (i > 3 ? (i - 3) * 0.02 : 0);
          const loud = 0.5 * (1 - i * 0.1);
          this.syllable(pitch, when, 0.1, loud);
          this.noise(when, 0.07, 0.07 * (1 - i * 0.1), { filter: 'bandpass', freq: 2100, q: 0.8, attack: 0.01 });
          pitch *= i === 0 ? 1.08 : 0.92;
        }
        break;
      }

      case 'spoon': {
        // A spoon going round a jar: a few bright pings, no two alike.
        const pings: readonly (readonly [number, number, number])[] = [[0, 3150, 1], [0.13, 3640, 0.7], [0.3, 2930, 0.85], [0.41, 3480, 0.55], [0.62, 3150, 0.9]];
        for (const [delay, frequency, loud] of pings) {
          this.tone(frequency, at + delay, 0.28, 0.2 * loud, { attack: 0.001 });
          this.tone(frequency * 2.42, at + delay, 0.12, 0.07 * loud, { attack: 0.001 });
          this.tone(frequency * 0.5, at + delay, 0.08, 0.05 * loud, { type: 'triangle' });
          this.noise(at + delay, 0.008, 0.12 * loud, { filter: 'highpass', freq: 4000 });
        }
        break;
      }

      case 'footsteps':
        for (let i = 0; i < 4; i++) this.step(at + i * 0.52, 1.3, i % 2 ? 0.94 : 1, { pan: -0.3 + i * 0.2 });
        break;

      case 'stairs':
        // Wooden stairs, climbed: quicker than a walk, hollow, each tread a little higher, one of them loose.
        for (let i = 0; i < 6; i++) {
          const when = at + i * 0.34;
          this.step(when, 0.75, 1 + i * 0.035);
          this.noise(when, 0.11, 0.3, { filter: 'bandpass', freq: 480 + i * 22, q: 5 });
        }
        {
          const tread = this.through(at, at + 1.4, [{ type: 'bandpass', freq: 1300, q: 4 }]);
          this.tone(410, at + 1.04, 0.2, 0.3, { type: 'sawtooth', slideTo: 520, flat: true, attack: 0.05, release: 0.08, out: tread });
        }
        break;

      case 'crowd': {
        // A full room that has all turned to its neighbour at once.
        const length = 2.4;
        this.noise(at, length, 0.36, { filter: 'bandpass', freq: 620, q: 0.5, flat: true, attack: 0.35, release: 0.9 });
        this.noise(at, length, 0.09, { filter: 'bandpass', freq: 2400, q: 0.7, flat: true, attack: 0.5, release: 0.9 });
        for (let i = 0; i < 26; i++) {
          const when = at + this.random() * (length - 0.4);
          const swell = Math.sin((Math.PI * (when - at)) / length);
          this.syllable(this.rand(105, 260), when, this.rand(0.09, 0.22), 0.3 * (0.4 + swell), { pan: this.rand(-0.8, 0.8) });
        }
        break;
      }

      case 'applause': {
        // Hands, a great many, and all of them on the right of the room.
        const length = 2.2;
        for (let i = 0; i < 80; i++) {
          const place = this.random();
          // Thick at once, thinning to a few who go on.
          const when = at + Math.pow(place, 1.5) * length;
          const loud = 0.95 * (1 - 0.6 * place) * this.rand(0.6, 1);
          this.noise(when, this.rand(0.012, 0.022), loud, { filter: 'bandpass', freq: this.rand(1000, 2700), q: 1.1, pan: this.rand(0.35, 0.95) });
        }
        this.noise(at, length, 0.16, { filter: 'bandpass', freq: 1500, q: 0.6, attack: 0.05, pan: 0.7 });
        break;
      }

      case 'shriek': {
        // "As if it came not from a man but from a tortured instrument": one
        // thin tone, unbroken and unchanging, bowed too hard, and then cut off.
        const length = 1.35;
        const body = this.through(at, at + length, [{ type: 'bandpass', freq: 3000, q: 1.6 }, { type: 'highpass', freq: 900 }]);
        const shape = { flat: true, attack: 0.025, release: 0.05, out: body };
        this.tone(1480, at, length, 0.28, { ...shape, type: 'sawtooth' });
        this.tone(1480, at, length, 0.2, { ...shape, type: 'sawtooth', detune: 11 });
        this.tone(2960, at, length, 0.1, { ...shape, type: 'square', detune: -7 });
        this.noise(at, length, 0.05, { filter: 'bandpass', freq: 5200, q: 2, flat: true, attack: 0.03, release: 0.05 });
        break;
      }

      case 'gramophone':
        this.gramophone(at, 0.7, 4);
        break;

      case 'telephone': {
        // Two gongs and a clapper going between them: two rings.
        for (const ring of [0, 1.25]) {
          for (let i = 0; i < 20; i++) {
            const last = i > 17;
            this.strike(i % 2 ? 1560 : 1245, at + ring + i * 0.043, last ? 0.9 : 0.16, last ? 0.12 : 0.15);
          }
        }
        break;
      }

      case 'tram': {
        // A tram going by in the street: the motor, the rails, the gong twice.
        const length = 2.8;
        this.noise(at, length, 0.5, { filter: 'bandpass', freq: 240, q: 0.6, sweepTo: 420, flat: true, attack: 0.9, release: 1.3, pan: -0.2 });
        this.noise(at, length, 0.09, { filter: 'bandpass', freq: 1900, q: 0.8, flat: true, attack: 1, release: 1.4 });
        const motor = this.through(at, at + length, [{ type: 'lowpass', freq: 1500 }]);
        this.tone(205, at, length, 0.16, { type: 'sawtooth', slideTo: 330, flat: true, attack: 0.8, release: 1.3, out: motor });
        this.tone(410, at, length, 0.06, { type: 'square', slideTo: 663, flat: true, attack: 0.8, release: 1.3, out: motor });
        // Wheel joints.
        for (const delay of [0.9, 1.02, 1.5, 1.62]) this.noise(at + delay, 0.04, 0.3, { filter: 'bandpass', freq: 900, q: 1.5 });
        this.strike(880, at + 0.75, 0.7, 0.2);
        this.strike(880, at + 1.02, 0.9, 0.2);
        this.tone(2900, at + 1.7, 0.5, 0.025, { slideTo: 3300, attack: 0.15 });
        break;
      }

      case 'plate': {
        // A plate put down too fast: the ring of it, then it rocking to rest on the table.
        const ring: readonly (readonly [number, number, number])[] = [[2150, 0.3, 0.22], [3320, 0.2, 0.15], [4760, 0.12, 0.09], [1180, 0.16, 0.1]];
        for (const [frequency, life, loud] of ring) this.tone(frequency, at, life, loud, { attack: 0.001 });
        this.noise(at, 0.015, 0.4, { filter: 'highpass', freq: 2500 });
        let when = at + 0.14;
        let gap = 0.1;
        for (let i = 0; i < 8; i++) {
          const loud = 0.2 * Math.pow(0.78, i);
          this.tone(1820 + i * 25, when, 0.05, loud, { attack: 0.001 });
          this.noise(when, 0.012, loud * 1.4, { filter: 'bandpass', freq: 3100, q: 1.5 });
          when += gap;
          gap *= 0.76;
        }
        break;
      }

      case 'whip': {
        // Once, and through a shut door: the rod through the air and what it lands on.
        const doorway = this.through(at, at + 0.4, [{ type: 'lowpass', freq: 1150, q: 0.7 }, { type: 'lowpass', freq: 1700 }]);
        // The air and the blow are one sound: the first rises straight into the second, with no gap between.
        this.noise(at, 0.106, 0.22, { filter: 'bandpass', freq: 500, q: 1.5, sweepTo: 1500, flat: true, attack: 0.095, release: 0.01, out: doorway });
        this.noise(at + 0.1, 0.09, 1.5, { filter: 'bandpass', freq: 900, q: 0.7, attack: 0.001, out: doorway });
        this.tone(330, at + 0.1, 0.07, 0.4, { type: 'triangle', slideTo: 210, out: doorway });
        break;
      }

      case 'match': {
        // The head along the box, then the flare.
        for (let i = 0; i < 7; i++) this.noise(at + i * 0.017, 0.025, 0.2 + this.random() * 0.14, { filter: 'bandpass', freq: 4200, q: 0.8 });
        this.noise(at, 0.13, 0.12, { filter: 'highpass', freq: 3000, flat: true, attack: 0.01, release: 0.02 });
        this.noise(at + 0.13, 0.7, 0.3, { filter: 'bandpass', freq: 2600, q: 0.5, sweepTo: 900, attack: 0.05 });
        this.noise(at + 0.13, 0.5, 0.12, { filter: 'bandpass', freq: 500, q: 0.8, attack: 0.08 });
        break;
      }

      case 'rain': {
        // Rain on a window: the fall of it, and the drops that reach the glass.
        const length = 3.2;
        this.noise(at, length, 0.11, { filter: 'highpass', freq: 2200, flat: true, attack: 0.5, release: 1.2 });
        this.noise(at, length, 0.1, { filter: 'bandpass', freq: 900, q: 0.4, flat: true, attack: 0.6, release: 1.2 });
        for (let i = 0; i < 70; i++) {
          const when = at + 0.1 + this.random() * (length - 0.9);
          const frequency = this.rand(1400, 4200);
          const pan = this.rand(-0.7, 0.7);
          this.tone(frequency, when, 0.03, this.rand(0.03, 0.11), { slideTo: frequency * 0.7, attack: 0.001, pan });
          this.noise(when, 0.008, 0.07, { filter: 'bandpass', freq: 2600, q: 1, pan });
        }
        break;
      }

      case 'harmonium':
        // An open fifth on D with the minor third on top.
        this.reeds(at, [50, 57, 62, 65], 2.8, 0.045);
        break;

      case 'piano':
        this.piano(at, 0.75, 1500);
        break;

      case 'clock':
        for (let i = 0; i < 4; i++) this.tick(at + i * 0.5, i % 2 === 1, 1);
        break;

      case 'window': {
        // The catch, the sash going up in its frame, the stop, and the street coming in.
        this.noise(at, 0.025, 0.4, { filter: 'bandpass', freq: 3000, q: 2.5 });
        this.tone(620, at, 0.04, 0.12, { type: 'triangle' });
        for (let i = 0; i < 9; i++) {
          this.noise(at + 0.12 + i * 0.05, 0.06, this.rand(0.18, 0.3), { filter: 'bandpass', freq: 600 + i * 45, q: 2.2, attack: 0.012 });
        }
        this.tone(215, at + 0.6, 0.09, 0.4, { slideTo: 150 });
        this.noise(at + 0.6, 0.04, 0.35, { filter: 'bandpass', freq: 1300, q: 1.2 });
        this.noise(at + 0.62, 0.035, 0.2, { filter: 'bandpass', freq: 3400, q: 3 });
        this.noise(at + 0.65, 1.5, 0.08, { filter: 'bandpass', freq: 1100, q: 0.4, flat: true, attack: 0.5, release: 0.8 });
        break;
      }

      case 'faint': {
        // A thin high tone that rises while everything else goes away behind a wall.
        const length = 4.2;
        const cutoff = this.faintCutoff;
        if (cutoff) {
          cutoff.cancelScheduledValues(at);
          cutoff.setValueAtTime(OPEN_HZ, at);
          cutoff.exponentialRampToValueAtTime(230, at + 2.2);
          cutoff.setValueAtTime(230, at + 3.1);
          cutoff.exponentialRampToValueAtTime(OPEN_HZ, at + length);
        }
        const shape = { flat: true, attack: 1.6, release: 0.9, out: this.direct };
        this.tone(1750, at, length - 0.3, 0.12, { ...shape, slideTo: 3500 });
        this.tone(1757, at, length - 0.3, 0.055, { ...shape, slideTo: 3520 });
        this.tone(5250, at, length - 0.3, 0.012, { ...shape, slideTo: 7000 });
        break;
      }

      case 'type':
        this.typeKey(at, 0.8);
        break;

      case 'pencil':
        // Two strokes of a pencil on ruled paper.
        this.noise(at, 0.12, 0.2, { filter: 'bandpass', freq: 2900, q: 0.9, sweepTo: 2300, flat: true, attack: 0.02, release: 0.05 });
        this.noise(at + 0.15, 0.17, 0.22, { filter: 'bandpass', freq: 2500, q: 0.9, sweepTo: 3300, flat: true, attack: 0.03, release: 0.08 });
        this.noise(at, 0.32, 0.05, { filter: 'bandpass', freq: 700, q: 1, attack: 0.02 });
        break;

      case 'page': {
        // A calendar leaf torn off along its perforation, and let go.
        for (let i = 0; i < 22; i++) {
          const when = at + 0.3 * Math.pow(i / 22, 0.8);
          this.noise(when, 0.016, this.rand(0.16, 0.34), { filter: 'highpass', freq: this.rand(1600, 2600) });
        }
        this.noise(at, 0.3, 0.12, { filter: 'bandpass', freq: 3200, q: 0.5, flat: true, attack: 0.02, release: 0.05 });
        this.noise(at + 0.33, 0.22, 0.16, { filter: 'bandpass', freq: 1100, q: 0.7, sweepTo: 600, attack: 0.03 });
        break;
      }

      case 'stamp':
        // The stamp comes down: a thud in the desk and the slap of the rubber on paper.
        this.tone(195, at, 0.16, 0.55, { slideTo: 110 });
        this.tone(370, at, 0.09, 0.5, { type: 'triangle', slideTo: 200 });
        this.noise(at, 0.045, 0.75, { filter: 'bandpass', freq: 1500, q: 0.8 });
        this.noise(at, 0.012, 0.4, { filter: 'highpass', freq: 3000 });
        this.noise(at + 0.07, 0.03, 0.12, { filter: 'bandpass', freq: 2600, q: 3 });
        break;

      case 'dice': {
        // Two dice, one after the other: each lands, hops and lies still.
        for (const [start, pan] of [[0, -0.25], [0.13, 0.25]] as const) {
          let when = at + start;
          let gap = 0.075;
          for (let i = 0; i < 4; i++) {
            const loud = 0.5 * Math.pow(0.62, i);
            const frequency = this.rand(1900, 2700);
            this.noise(when, 0.014, loud, { filter: 'bandpass', freq: this.rand(2600, 3900), q: 1.4, pan });
            this.tone(frequency, when, 0.03, loud * 0.5, { attack: 0.001, pan });
            this.tone(frequency * 0.25, when, 0.03, loud * 0.4, { type: 'triangle', pan });
            when += gap;
            gap *= 0.62;
          }
        }
        break;
      }

      default:
        break;
    }
  }

  // ---------------------------------------------------------------- what happens now and then in a room

  /**
   * Schedules whatever a room tone does between `from` and `to`: the piano
   * through the wall, the clock, the typewriters. `state.next` remembers when
   * each of them is due, so this can be called a little at a time (the live
   * engine) or once for a whole stretch (the measurements).
   */
  happenings(family: Family, state: HappeningState, from: number, to: number, out: AudioNode): void {
    const due = (key: string, first: () => number, action: (at: number) => number): void => {
      let next = state.next[key];
      if (next === undefined) next = state.since + first();
      let guard = 0;
      while (next < to && guard++ < 200) {
        next += Math.max(0.05, action(Math.max(next, from)));
      }
      state.next[key] = next;
    };
    switch (family) {
      case 'lodging':
        // Somebody on the other side of the wall has four notes and no more.
        due('piano', () => this.rand(5, 9), (at) => {
          this.piano(at, 0.35, 620, out);
          return this.rand(26, 58);
        });
        break;

      case 'bank':
        due('clock', () => 0.5, (at) => {
          state.count += 1;
          this.tick(at, state.count % 2 === 0, 0.45, { out, pan: 0.35 });
          return 1;
        });
        due('typing', () => this.rand(1, 3), (at) => {
          // A run of keys from a room down the corridor.
          const far = this.through(at, at + 4, [{ type: 'lowpass', freq: 2100 }, { type: 'highpass', freq: 500 }], 0.6, out);
          const keys = 4 + Math.floor(this.random() * 12);
          const pan = this.rand(-0.7, 0.1);
          let when = at;
          for (let i = 0; i < keys; i++) {
            this.typeKey(when, this.rand(0.6, 1), { out: far, pan });
            when += this.random() < 0.15 ? this.rand(0.28, 0.4) : this.rand(0.1, 0.2);
          }
          if (this.random() < 0.3) this.strike(2350, when + 0.1, 0.5, 0.2, { out: far, pan });
          return when - at + this.rand(1.5, 6);
        });
        break;

      case 'tenement':
        due('voices', () => this.rand(0.5, 2), (at) => {
          // Somebody says something from a window; a child answers higher up.
          const child = this.random() < 0.3;
          const pitch = child ? this.rand(330, 470) : this.rand(110, 240);
          const pan = this.rand(-0.8, 0.8);
          const far = this.through(at, at + 2, [{ type: 'lowpass', freq: 2400 }], this.rand(0.25, 0.6), out);
          const count = 2 + Math.floor(this.random() * 4);
          let when = at;
          for (let i = 0; i < count; i++) {
            const length = this.rand(0.09, 0.24);
            this.syllable(pitch * this.rand(0.9, 1.15), when, length, 0.3, { out: far, pan });
            when += length + this.rand(0.02, 0.1);
          }
          return when - at + this.rand(0.6, 3.2);
        });
        due('gramophone', () => this.rand(3, 6), (at) => {
          const far = this.through(at, at + 4, [{ type: 'lowpass', freq: 1900 }], 0.34, out);
          this.gramophone(at, 1, 2, this.random() < 0.5 ? 0 : 2, far);
          return this.rand(20, 44);
        });
        break;

      case 'advocate':
        due('sputter', () => this.rand(2, 6), (at) => {
          // The flame catches on something in the gas.
          this.noise(at, 0.05, 0.12, { filter: 'bandpass', freq: 1800, q: 1, out });
          this.noise(at + 0.03, 0.12, 0.06, { filter: 'highpass', freq: 4000, out });
          return this.rand(4, 11);
        });
        break;

      case 'cathedral':
        due('harmonium', () => this.rand(1.5, 3), (at) => {
          // Somebody is trying the instrument, one slow chord at a time, and never the next one that is expected.
          const chords: readonly (readonly number[])[] = [[50, 57, 62], [48, 57, 64], [50, 58, 65], [45, 57, 60], [50, 57, 65], [46, 58, 62]];
          const chord = chords[state.count % chords.length] ?? [50, 57, 62];
          state.count += 1;
          const length = this.rand(5, 7);
          this.reeds(at, chord, length, 0.028, out);
          return length + this.rand(2, 6);
        });
        due('stone', () => this.rand(6, 12), (at) => {
          // Something small put down a long way off.
          this.noise(at, 0.04, 0.2, { filter: 'bandpass', freq: 1200, q: 1.5, out, pan: this.rand(-0.6, 0.6) });
          this.tone(260, at, 0.08, 0.12, { type: 'triangle', slideTo: 190, out });
          return this.rand(14, 30);
        });
        break;

      default:
        break;
    }
  }
}

export interface HappeningState {
  /** The time the room tone began. */
  since: number;
  /** When each kind of happening is next due. */
  next: Record<string, number>;
  count: number;
}

function whiteNoise(ctx: BaseAudioContext, random: () => number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

// ================================================================ the beds

/** The continuous part of a room tone, and the way out of it. */
interface Bed {
  readonly ambience: Ambience;
  /** Where the room's happenings are sent, so that they share its filters and fade with it. */
  readonly input: AudioNode;
  readonly state: HappeningState;
  readonly synth: Synth;
  setCloseness(value: number, at: number, glide: number): void;
  fadeIn(at: number, seconds: number): void;
  /** Fades out and stops every source. */
  fadeOut(at: number, seconds: number): void;
}

/** The decay of a large stone room, made of noise: there is no recording of one here. */
function stoneRoom(ctx: BaseAudioContext, random: () => number): AudioBuffer {
  const seconds = 3.2;
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Darker as it dies: the high end of the echo goes first.
      const keep = 0.35 + 0.6 * t;
      smooth = smooth * keep + (random() * 2 - 1) * (1 - keep);
      data[i] = smooth * Math.pow(1 - t, 2.4) * (i < 400 ? i / 400 : 1);
    }
  }
  return buffer;
}

/** How far the Court's air has closed, as a filter cut-off. Wider for the houses that keep their own tone. */
function closedCutoff(ambience: Ambience, closeness: number): number {
  const [open, shut] = ambience.family === 'court' ? [2600, 430] : [8000, 1200];
  return open * Math.pow(shut / open, clamp01(closeness));
}

function buildBed(ctx: BaseAudioContext, out: AudioNode, ambience: Ambience, closeness: number, random: () => number): Bed {
  const sources: AudioScheduledSourceNode[] = [];
  const nodes: AudioNode[] = [];
  const keep = <T extends AudioNode>(node: T): T => {
    nodes.push(node);
    return node;
  };
  const fade = keep(ctx.createGain());
  fade.gain.value = 0;
  fade.connect(out);

  // Everything in the room goes through `mix`. In a Court plate a low-pass
  // stands between the room and the listener, and it closes as Breath falls.
  const mix = keep(ctx.createGain());
  let close: BiquadFilterNode | null = null;
  let pulseLevel: GainNode | null = null;
  let pulseRate: OscillatorNode | null = null;
  let roomEnd: AudioNode = mix;
  if (ambience.family === 'cathedral') {
    // Stone: most of what is heard has already been round the building once.
    const echo = keep(ctx.createConvolver());
    echo.buffer = stoneRoom(ctx, random);
    const wet = keep(ctx.createGain());
    wet.gain.value = 1.6;
    const sum = keep(ctx.createGain());
    mix.connect(sum);
    mix.connect(echo);
    echo.connect(wet);
    wet.connect(sum);
    roomEnd = sum;
  }
  if (ambience.court) {
    close = keep(ctx.createBiquadFilter());
    close.type = 'lowpass';
    close.Q.value = 0.7;
    close.frequency.value = closedCutoff(ambience, closeness);
    roomEnd.connect(close);
    close.connect(fade);
  } else {
    roomEnd.connect(fade);
  }

  const noise = whiteNoise(ctx, random);
  /** A layer of filtered noise that runs for as long as the room does. `swell` makes it come and go. */
  const air = (type: BiquadFilterType, freq: number, q: number, level: number, swell?: readonly [number, number]): BiquadFilterNode => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = keep(ctx.createBiquadFilter());
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = keep(ctx.createGain());
    gain.gain.value = level;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(mix);
    if (swell) {
      const wave = ctx.createOscillator();
      const depth = keep(ctx.createGain());
      wave.frequency.value = swell[0];
      depth.gain.value = level * swell[1];
      wave.connect(depth);
      depth.connect(gain.gain);
      wave.start();
      sources.push(wave);
    }
    source.start(0, random() * 1.5);
    sources.push(source);
    return filter;
  };
  const drone = (frequency: number, type: OscillatorType, level: number, to: AudioNode = mix): OscillatorNode => {
    const oscillator = ctx.createOscillator();
    const gain = keep(ctx.createGain());
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.value = level;
    oscillator.connect(gain);
    gain.connect(to);
    oscillator.start();
    sources.push(oscillator);
    return oscillator;
  };

  switch (ambience.family) {
    case 'lodging':
      // A quiet room: the house itself, and a little of the street through shut windows.
      air('lowpass', 420, 0.5, 0.2);
      air('bandpass', 1500, 0.5, 0.022, [0.09, 0.5]);
      break;
    case 'bank':
      // A big building at work a long way off.
      air('lowpass', 700, 0.5, 0.12);
      air('bandpass', 2200, 0.6, 0.012);
      break;
    case 'tenement':
      // A Sunday street: nothing in particular, coming and going.
      air('bandpass', 560, 0.4, 0.2, [0.11, 0.45]);
      air('bandpass', 1900, 0.6, 0.035, [0.07, 0.6]);
      break;
    case 'court':
      // Close, warm, used air, and something in the building that hums.
      air('lowpass', 1000, 0.5, 0.26);
      air('bandpass', 380, 1.2, 0.2, [0.05, 0.4]);
      drone(174.6, 'triangle', 0.02);
      drone(176.1, 'triangle', 0.018);
      drone(262.4, 'sine', 0.008);
      break;
    case 'advocate': {
      // A gas flame: a hiss with a flutter in it, and the small roar under the hiss.
      air('highpass', 3600, 0.7, 0.03, [9.5, 0.22]);
      air('bandpass', 5400, 2.5, 0.05, [0.23, 0.35]);
      air('bandpass', 360, 0.8, 0.1, [13, 0.12]);
      break;
    }
    case 'cathedral':
      // A large stone hush.
      air('lowpass', 330, 0.5, 0.2, [0.04, 0.3]);
      air('bandpass', 850, 0.5, 0.02, [0.06, 0.5]);
      break;
    case 'night':
      // Almost nothing: air moving over an empty square.
      air('bandpass', 430, 0.7, 0.05, [0.06, 0.7]);
      air('highpass', 5000, 0.5, 0.0025);
      break;
    case 'silence':
      break;
  }

  if (ambience.court) {
    // The pulse: a tone that is let through only at the top of a slow wave.
    // It does not pass the closing filter, and it is pitched for a phone
    // speaker: nothing in it lies under 150 Hz.
    pulseLevel = keep(ctx.createGain());
    pulseLevel.gain.value = 0;
    const gate = keep(ctx.createGain());
    gate.gain.value = 0;
    const shaper = keep(ctx.createWaveShaper());
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = x > 0 ? Math.pow(x, 7) : 0;
    }
    shaper.curve = curve;
    pulseRate = ctx.createOscillator();
    pulseRate.frequency.value = 0.62;
    pulseRate.connect(shaper);
    shaper.connect(gate.gain);
    pulseRate.start();
    sources.push(pulseRate);
    const body = keep(ctx.createBiquadFilter());
    body.type = 'lowpass';
    body.frequency.value = 900;
    drone(172, 'triangle', 0.6, body);
    drone(258.5, 'sine', 0.3, body);
    drone(344.6, 'triangle', 0.22, body);
    body.connect(gate);
    gate.connect(pulseLevel);
    pulseLevel.connect(fade);
  }

  const applyCloseness = (value: number, at: number, glide: number): void => {
    const c = clamp01(value);
    if (close) close.frequency.setTargetAtTime(closedCutoff(ambience, c), at, Math.max(0.01, glide));
    // Nothing until Breath has begun to go, then quickly more.
    if (pulseLevel) pulseLevel.gain.setTargetAtTime(0.36 * Math.pow(c, 1.6), at, Math.max(0.01, glide));
    if (pulseRate) pulseRate.frequency.setTargetAtTime(0.62 + 0.4 * c, at, Math.max(0.01, glide));
  };
  if (ambience.court) {
    const c = clamp01(closeness);
    if (pulseLevel) pulseLevel.gain.value = 0.36 * Math.pow(c, 1.6);
    if (pulseRate) pulseRate.frequency.value = 0.62 + 0.4 * c;
  }

  return {
    ambience,
    input: mix,
    state: { since: ctx.currentTime, next: {}, count: 0 },
    synth: new Synth(ctx, mix, { random }),
    setCloseness: applyCloseness,
    fadeIn(at, seconds) {
      fade.gain.setValueAtTime(0, at);
      fade.gain.linearRampToValueAtTime(1, at + seconds);
    },
    fadeOut(at, seconds) {
      fade.gain.cancelScheduledValues(at);
      fade.gain.setValueAtTime(fade.gain.value, at);
      fade.gain.linearRampToValueAtTime(0, at + seconds);
      for (const source of sources) {
        try {
          source.stop(at + seconds + 0.1);
        } catch {
          // Already stopped.
        }
      }
      const last = sources[0];
      const apart = (): void => {
        for (const node of [...sources, ...nodes]) {
          try {
            node.disconnect();
          } catch {
            // Already disconnected.
          }
        }
      };
      if (last) last.onended = apart;
      else apart();
    },
  };
}

// ================================================================ the way out

interface Output {
  music: GainNode;
  effects: GainNode;
  /** Past the faint's filter: only the faint's own tone goes here. */
  direct: GainNode;
  faint: BiquadFilterNode;
  master: GainNode;
  limiter: DynamicsCompressorNode;
}

/** Everything between the sounds and the speakers. The measurements use the same chain as the live game. */
function buildOutput(ctx: BaseAudioContext): Output {
  // A limiter: however many sounds pile up, the sum cannot clip.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 5;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.2;
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(limiter);
  limiter.connect(ctx.destination);
  const faint = ctx.createBiquadFilter();
  faint.type = 'lowpass';
  faint.frequency.value = OPEN_HZ;
  faint.Q.value = 0.5;
  faint.connect(master);
  const music = ctx.createGain();
  const effects = ctx.createGain();
  const direct = ctx.createGain();
  music.gain.value = MUSIC_LEVEL;
  effects.gain.value = EFFECTS_LEVEL;
  direct.gain.value = EFFECTS_LEVEL;
  music.connect(faint);
  effects.connect(faint);
  direct.connect(master);
  return { music, effects, direct, faint, master, limiter };
}

// ================================================================ the live engine

/** What the engine offers beyond the contract. The interface may use these if they are there. */
export interface GameAudio extends AudioEngine {
  /** How close the Court's air is: 0 open, 1 as close as it gets. Heard only in Court plates. */
  setCloseness(value: number): void;
  /** For tests: the state of the audio clock and the loudest sample going to the speakers just now. */
  probe(): { state: string; peak: number; voices: number; family: Family };
}

type ContextMaker = new () => AudioContext;

function contextMaker(): ContextMaker | null {
  const scope = globalThis as { AudioContext?: ContextMaker; webkitAudioContext?: ContextMaker };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

export function createAudio(): GameAudio {
  let ctx: AudioContext | null = null;
  let output: Output | null = null;
  let synth: Synth | null = null;
  let bed: Bed | null = null;
  let analyser: AnalyserNode | null = null;
  let scratch: Float32Array<ArrayBuffer> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let failed = false;
  let music = 1;
  let effects = 1;
  let suspended = false;
  let plate: string | null = null;
  let current: Ambience = SILENCE;
  let closeness = 0;
  let createdAt = 0;
  let scheduledTo = 0;
  const lastPlayed = new Map<string, number>();

  const safely = (action: () => void): void => {
    try {
      action();
    } catch {
      // Sound is never worth breaking the game for.
    }
  };

  /** Silent for any reason: the tab is hidden, or the player has turned everything down. */
  const quiet = (): boolean => suspended || (music <= 0 && effects <= 0);

  function ramp(node: GainNode | undefined, value: number, seconds: number): void {
    if (!ctx || !node) return;
    const now = ctx.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(value, now + seconds);
  }

  /** Schedules the room's happenings a little way ahead. */
  function lookAhead(): void {
    const context = ctx;
    const room = bed;
    if (!context || !room || context.state !== 'running' || quiet()) return;
    safely(() => {
      const now = context.currentTime;
      const from = Math.max(scheduledTo, now + 0.02);
      const to = now + 0.7;
      if (to <= from) return;
      // A crowded mix waits rather than piling up.
      if (room.synth.voices < MAX_VOICES) room.synth.happenings(room.ambience.family, room.state, from, to, room.input);
      scheduledTo = to;
    });
  }

  /** Runs or stops the audio clock to match. Stopped, it uses no processor time at all. */
  function sync(): void {
    const context = ctx;
    if (!context || context.state === 'closed') return;
    safely(() => {
      if (quiet()) {
        // At once: the level goes to nothing now, and then the clock stops.
        if (output) {
          output.master.gain.cancelScheduledValues(context.currentTime);
          output.master.gain.setValueAtTime(0, context.currentTime);
        }
        if (timer !== null) {
          clearInterval(timer);
          timer = null;
        }
        if (context.state === 'running') void context.suspend().catch(() => {});
      } else {
        if (context.state !== 'running') void context.resume().catch(() => {});
        if (output) {
          const now = context.currentTime;
          output.master.gain.cancelScheduledValues(now);
          output.master.gain.setValueAtTime(output.master.gain.value, now);
          output.master.gain.linearRampToValueAtTime(MASTER_LEVEL, now + 0.12);
        }
        if (timer === null) timer = setInterval(lookAhead, 200);
      }
    });
  }

  function applyAmbience(): void {
    const context = ctx;
    const out = output;
    if (!context || !out) return;
    const next = ambienceFor(plate);
    if (bed && next.family === current.family && next.court === current.court) return;
    const now = context.currentTime;
    if (bed) {
      const old = bed;
      safely(() => old.fadeOut(now, CROSS_FADE));
      bed = null;
    }
    current = next;
    if (next.family === 'silence') return;
    const room = buildBed(context, out.music, next, closeness, Math.random);
    room.fadeIn(now, CROSS_FADE);
    bed = room;
    scheduledTo = now;
  }

  /** Web Audio was there and then would not work: put everything back as it was before unlock(). */
  function discard(): void {
    const context = ctx;
    ctx = null;
    output = null;
    synth = null;
    bed = null;
    safely(() => void context?.close().catch(() => {}));
  }

  function start(): void {
    const Maker = contextMaker();
    if (!Maker) throw new Error('no Web Audio');
    const context = new Maker();
    ctx = context;
    createdAt = Date.now();
    output = buildOutput(context);
    output.music.gain.value = MUSIC_LEVEL * music;
    output.effects.gain.value = EFFECTS_LEVEL * effects;
    output.direct.gain.value = EFFECTS_LEVEL * effects;
    synth = new Synth(context, output.effects, { direct: output.direct, faintCutoff: output.faint.frequency });
    applyAmbience();
  }

  return {
    unlock() {
      if (failed) return;
      if (!ctx) {
        try {
          start();
        } catch {
          failed = true;
          discard();
          return;
        }
      }
      // Called on every press, not only the first: some browsers only start sound on a release or a
      // click, and phones stop it again after a call or a switch of application.
      sync();
    },

    setVolume(musicVolume, effectsVolume) {
      music = clamp01(musicVolume);
      effects = clamp01(effectsVolume);
      safely(() => {
        ramp(output?.music, MUSIC_LEVEL * music, 0.3);
        ramp(output?.effects, EFFECTS_LEVEL * effects, 0.05);
        ramp(output?.direct, EFFECTS_LEVEL * effects, 0.05);
      });
      sync();
    },

    setSuspended(value) {
      suspended = value === true;
      sync();
    },

    setAmbience(id) {
      plate = typeof id === 'string' ? id : null;
      safely(applyAmbience);
    },

    setCloseness(value) {
      closeness = clamp01(value);
      const context = ctx;
      const room = bed;
      if (!context || !room) return;
      safely(() => room.setCloseness(closeness, context.currentTime, 0.5));
    },

    cue(id) {
      const context = ctx;
      const voice = synth;
      if (!context || !voice || quiet() || effects <= 0) return;
      if (typeof id !== 'string' || !(CUE_NAMES as readonly string[]).includes(id)) return;
      // A context takes a moment to start, and the press that created it deserves its sound, so sounds
      // asked for in that moment are queued. One that stays stopped (blocked by the browser) gets nothing,
      // or everything queued would play at once when it finally started.
      if (context.state !== 'running' && Date.now() - createdAt > 400) return;
      const now = context.currentTime;
      const last = lastPlayed.get(id);
      if (last !== undefined && now - last < (MIN_GAP[id as CueName] ?? DEFAULT_GAP)) return;
      if (voice.voices >= MAX_VOICES) return;
      lastPlayed.set(id, now);
      safely(() => voice.cue(id, now + 0.01));
    },

    cues() {
      return CUE_NAMES;
    },

    probe() {
      const context = ctx;
      let peak = 0;
      safely(() => {
        // A stopped clock sends nothing to the speakers, whatever the analyser last saw.
        if (!context || !output || context.state !== 'running') return;
        if (!analyser) {
          analyser = context.createAnalyser();
          analyser.fftSize = 2048;
          output.limiter.connect(analyser);
          scratch = new Float32Array(analyser.fftSize);
        }
        if (scratch) {
          analyser.getFloatTimeDomainData(scratch);
          for (const sample of scratch) peak = Math.max(peak, Math.abs(sample));
        }
      });
      return { state: context ? context.state : failed ? 'failed' : 'locked', peak, voices: (synth?.voices ?? 0) + (bed?.synth.voices ?? 0), family: current.family };
    },
  };
}

// ================================================================ measuring

export interface AudioMeasurement {
  /** Loudest sample, where 1 is the most a speaker can be asked for. */
  peak: number;
  /** Root mean square over the part that sounds (from the start to the last audible sample). */
  rms: number;
  /** Seconds from the start of the sound until it has fallen below an audible floor for good. */
  length: number;
  /** Share of the energy above 150 Hz, 1000 Hz and 4000 Hz, each 0 to 1. */
  above150: number;
  above1k: number;
  above4k: number;
  /** How much the loudness comes and goes: the spread of the level in tenth-of-a-second frames over its mean. */
  swing: number;
  /** Share of the energy in the right-hand channel: 0.5 is the middle. */
  right: number;
  finite: boolean;
}

/** A limiter that has only just started turns everything down for a moment, so measured sounds begin after it settles. */
const SETTLE = 0.5;

/** Energy left after a steep high-pass at `cutoff`: two second-order sections, fourth-order Butterworth. */
function energyAbove(data: Float32Array, rate: number, cutoff: number, start: number, end: number): number {
  const w = (2 * Math.PI * cutoff) / rate;
  const cos = Math.cos(w);
  const sin = Math.sin(w);
  let stage = data.subarray(start, end);
  for (const q of [0.5412, 1.3066]) {
    const alpha = sin / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 + cos) / 2 / a0;
    const b1 = -(1 + cos) / a0;
    const a1 = (-2 * cos) / a0;
    const a2 = (1 - alpha) / a0;
    const next = new Float32Array(stage.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < stage.length; i++) {
      const x = stage[i] as number;
      const y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      next[i] = y;
    }
    stage = next;
  }
  let sum = 0;
  for (let i = 0; i < stage.length; i++) sum += (stage[i] as number) * (stage[i] as number);
  return sum;
}

export function measure(buffer: AudioBuffer, settle = SETTLE): AudioMeasurement {
  const rate = buffer.sampleRate;
  const start = Math.floor(settle * rate);
  let peak = 0;
  let lastLoud = start;
  let finite = true;
  const channels: Float32Array[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    channels.push(data);
    for (let i = 0; i < data.length; i++) {
      const value = data[i] as number;
      if (!Number.isFinite(value)) finite = false;
      const size = Math.abs(value);
      if (size > peak) peak = size;
      if (size > 0.002 && i > lastLoud) lastLoud = i;
    }
  }
  const end = Math.min(buffer.length, lastLoud + 1);
  const energies = channels.map((data) => {
    let sum = 0;
    for (let i = start; i < end; i++) sum += (data[i] as number) * (data[i] as number);
    return sum;
  });
  const total = energies.reduce((a, b) => a + b, 0);
  const share = (cutoff: number): number =>
    total > 0 ? Math.min(1, channels.reduce((sum, data) => sum + energyAbove(data, rate, cutoff, start, end), 0) / total) : 0;
  // The level in frames of a tenth of a second.
  const frame = Math.floor(rate / 10);
  const levels: number[] = [];
  for (let at = start; at + frame <= end; at += frame) {
    let sum = 0;
    for (const data of channels) for (let i = at; i < at + frame; i++) sum += (data[i] as number) * (data[i] as number);
    levels.push(Math.sqrt(sum / (frame * channels.length)));
  }
  const mean = levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length);
  const spread = Math.sqrt(levels.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, levels.length));
  return {
    peak,
    rms: Math.sqrt(total / Math.max(1, (end - start) * channels.length)),
    length: (end - start) / rate,
    above150: share(150),
    above1k: share(1000),
    above4k: share(4000),
    swing: mean > 0 ? spread / mean : 0,
    right: total > 0 && energies.length > 1 ? (energies[1] as number) / total : 0.5,
    finite,
  };
}

/** What renderAudio() renders, in order: every cue, every family, the Court at three closenesses, and a pile-up. */
export function renderNames(): string[] {
  return [
    ...CUE_NAMES.map((name) => `cue:${name}`),
    ...FAMILIES.map((family) => `ambience:${family}`),
    'ambience:court@0.5',
    'ambience:court@1',
    'ambience:advocate(court)@1',
    'ambience:cathedral(court)@1',
    'pile-up',
  ];
}

/**
 * Renders every cue, every room tone and a worst-case pile-up without playing
 * them, through the same chain as the live game, and measures each. `inspect`
 * receives the rendered sound itself. Needs a browser (OfflineAudioContext).
 */
export async function renderAudio(inspect?: (name: string, buffer: AudioBuffer) => void): Promise<Record<string, AudioMeasurement>> {
  const results: Record<string, AudioMeasurement> = {};
  const rate = 44100;
  const render = async (name: string, seconds: number, fill: (ctx: OfflineAudioContext, output: Output) => void): Promise<void> => {
    const offline = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
    fill(offline, buildOutput(offline));
    const buffer = await offline.startRendering();
    inspect?.(name, buffer);
    results[name] = measure(buffer);
  };
  const cueSynth = (ctx: OfflineAudioContext, output: Output, seed: number): Synth =>
    new Synth(ctx, output.effects, { random: seeded(seed), direct: output.direct, faintCutoff: output.faint.frequency });
  const room = (ctx: OfflineAudioContext, output: Output, ambience: Ambience, closeness: number, seconds: number): void => {
    const bed = buildBed(ctx, output.music, ambience, closeness, seeded(7));
    bed.fadeIn(0, 0.4);
    bed.synth.happenings(ambience.family, bed.state, 0, seconds - 1, bed.input);
  };

  for (const name of CUE_NAMES) {
    await render(`cue:${name}`, 6.5, (ctx, output) => cueSynth(ctx, output, 11).cue(name, SETTLE));
  }
  for (const family of FAMILIES) {
    await render(`ambience:${family}`, 16, (ctx, output) => room(ctx, output, { family, court: family === 'court' }, 0, 16));
  }
  await render('ambience:court@0.5', 16, (ctx, output) => room(ctx, output, court('court'), 0.5, 16));
  await render('ambience:court@1', 16, (ctx, output) => room(ctx, output, court('court'), 1, 16));
  await render('ambience:advocate(court)@1', 16, (ctx, output) => room(ctx, output, court('advocate'), 1, 16));
  await render('ambience:cathedral(court)@1', 16, (ctx, output) => room(ctx, output, court('cathedral'), 1, 16));
  // Everything at once over the busiest room: the limiter has to hold this.
  await render('pile-up', 6.5, (ctx, output) => {
    room(ctx, output, court('court'), 1, 6.5);
    const synth = cueSynth(ctx, output, 3);
    for (const name of CUE_NAMES) synth.cue(name, SETTLE);
  });
  return results;
}
