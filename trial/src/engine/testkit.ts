// Small stories built by hand, for the engine's tests.
//
// The real compiler lives in src/story and is tested there. The engine's own
// tests should not depend on it, and should be able to say exactly what they
// mean in a few lines, so this file is a second, much smaller way to make a
// Story: nodes are written as nested lists of statements (the same shapes the
// script has: lines, effects, IF, CHOICE, ROLL), conditions and effects are
// written as the script writes them ('defiance >= 2 and !dark', 'hurt breath
// 1'), and makeStory flattens the lot into ops with jumps.
//
// It also has the three helpers a test needs to play by label instead of by
// key: pick (an option), use (a spot) and walk (a way).

import type {
  AddressDef,
  Appearance,
  BuildDef,
  CheckDef,
  CheckMod,
  CoincidenceDef,
  CounterDef,
  CreationRules,
  Disposition,
  DispositionDef,
  Effect,
  Engine,
  Expr,
  GameEvent,
  Id,
  Modifier,
  Op,
  OptionDef,
  Particulars,
  Protagonist,
  Rules,
  Speaker,
  Story,
  VoiceDef,
} from '../contracts.ts';
import { rollDie, seedRng } from './rng.ts';

// ---------------------------------------------------------------- statements

/** A condition: written as the script writes it, or already parsed. */
export type Cond = string | Expr;

export interface Gate {
  /** Shown only when the voice's rating is at least this. */
  readonly min?: number;
  /** Shown only when the voice's rating is below this. */
  readonly below?: number;
}

export interface OptionFlags {
  readonly once?: boolean;
  readonly door?: boolean;
  readonly tag?: Id;
  readonly if?: Cond;
}

export interface CheckParts extends OptionFlags {
  readonly pass?: readonly Stmt[];
  readonly fail?: readonly Stmt[];
  /** What follows either outcome. */
  readonly after?: readonly Stmt[];
  /** Each is [n, condition, reason]. */
  readonly mods?: readonly (readonly [number, Cond, string?])[];
  readonly final?: boolean;
}

type OptionSpec =
  | { readonly kind: 'plain'; readonly label: string; readonly body: readonly Stmt[]; readonly flags: OptionFlags }
  | { readonly kind: 'check'; readonly label: string; readonly voice: Id; readonly difficulty: number; readonly parts: CheckParts };

export type Stmt =
  | { readonly s: 'line'; readonly who: string; readonly text: string; readonly gate?: Gate }
  | { readonly s: 'fx'; readonly text: string }
  | { readonly s: 'op'; readonly op: Op }
  | { readonly s: 'loop' }
  | { readonly s: 'if'; readonly cond: Cond; readonly then: readonly Stmt[]; readonly otherwise?: readonly Stmt[] }
  | { readonly s: 'choice'; readonly options: readonly OptionSpec[] }
  | { readonly s: 'roll'; readonly voice: Id; readonly difficulty: number; readonly title: string; readonly parts: CheckParts };

/** A line of narration. */
export const say = (text: string): Stmt => ({ s: 'line', who: 'narrator', text });
/** A line by 'narrator', 'k', 'file', a character or a voice (whichever the id turns out to be). */
export const says = (who: string, text: string, gate?: Gate): Stmt => (gate ? { s: 'line', who, text, gate } : { s: 'line', who, text });
/** An effect, written as the script writes it without the `>`: 'set dark', 'hurt breath 1', 'faircopy'. */
export const fx = (text: string): Stmt => ({ s: 'fx', text });
export const go = (node: Id): Stmt => ({ s: 'op', op: { op: 'goto', node } });
export const exit = (): Stmt => ({ s: 'op', op: { op: 'exit' } });
export const ret = (): Stmt => ({ s: 'op', op: { op: 'return' } });
export const end = (ending: Id): Stmt => ({ s: 'op', op: { op: 'end', ending } });
/** Inside an option: offer the same choice again. */
export const loop = (): Stmt => ({ s: 'loop' });
export const when = (cond: Cond, then: readonly Stmt[], otherwise?: readonly Stmt[]): Stmt =>
  otherwise ? { s: 'if', cond, then, otherwise } : { s: 'if', cond, then };
export const choice = (...options: OptionSpec[]): Stmt => ({ s: 'choice', options });
/** An option. A label in [square brackets] is something K. does; anything else is something he says. */
export const opt = (label: string, body: readonly Stmt[] = [], flags: OptionFlags = {}): OptionSpec => ({ kind: 'plain', label, body, flags });
/** An option that is a check. */
export const check = (label: string, voice: Id, difficulty: number, parts: CheckParts = {}): OptionSpec => ({
  kind: 'check',
  label,
  voice,
  difficulty,
  parts,
});
/** A check the player does not choose. */
export const roll = (voice: Id, difficulty: number, title: string, parts: CheckParts = {}): Stmt => ({ s: 'roll', voice, difficulty, title, parts });

// ---------------------------------------------------------------- the story spec

export interface SpotSpec {
  readonly node: Id;
  readonly label?: string;
  readonly anchor?: string;
  readonly as?: Id;
  readonly once?: boolean;
  readonly if?: Cond;
}

export interface WaySpec {
  readonly to: Id;
  readonly label?: string;
  readonly anchor?: string;
  readonly if?: Cond;
}

export interface LocationSpec {
  /** Art ids, plain or [id, condition]. Defaults to one picture named after the place. */
  readonly art?: readonly (Id | readonly [Id, Cond])[];
  /** ENTER lines: a node id, or [node id, condition]. */
  readonly enter?: readonly (Id | readonly [Id, Cond])[];
  /** A bare node id is a spot labelled with that id on an anchor of its own. */
  readonly spots?: readonly (Id | SpotSpec)[];
  readonly ways?: readonly (Id | WaySpec)[];
}

export interface StorySpec {
  readonly version?: string;
  readonly rules?: Partial<Rules>;
  /**
   * Defaults to two open voices, `reason` in group `head` and `lungs` in group
   * `body`. `grows` is written 'leaves / 2'; `cap` names the meter the voice
   * can never be rated above.
   */
  readonly voices?: Readonly<Record<Id, { readonly group?: Id; readonly locked?: boolean; readonly unrolled?: boolean; readonly cap?: Id; readonly grows?: string }>>;
  /** `group` names a group of voices whose score in the game is added to what the meter can hold. */
  readonly meters?: Readonly<Record<Id, { readonly base: number; readonly voice?: Id; readonly group?: Id; readonly zero?: Id }>>;
  /**
   * Counter ids (all 'conduct', so that their changes are announced), or
   * id -> kind, or id -> { kind, feeds } for a counter whose gains another
   * counter gains too.
   */
  readonly counters?: readonly Id[] | Readonly<Record<Id, CounterDef['kind'] | { readonly kind?: CounterDef['kind']; readonly feeds?: Id }>>;
  /** `bonus` is written 'pride +1, breath +1, set wearing_badge'; `use` is written 'heal breath 1, add money -2'. */
  readonly items?: Readonly<Record<Id, { readonly bonus?: string; readonly use?: string }>>;
  /** `entry` is what the file notes when the paragraph is fair-copied. */
  readonly ideas?: Readonly<Record<Id, { readonly endless?: boolean; readonly during?: string; readonly after?: string; readonly entry?: string }>>;
  readonly characters?: readonly Id[];
  readonly tasks?: readonly Id[];
  readonly endings?: readonly Id[];
  /** Chapter id -> month. */
  readonly chapters?: Readonly<Record<Id, number>>;
  /** Coincidences in order: the sentence, or [sentence, condition]. Their keys are coincidence#1, coincidence#2... */
  readonly coincidences?: readonly (string | readonly [string, Cond])[];
  /** Defaults to one build, `plain`, with every voice at 3. */
  readonly builds?: Readonly<Record<Id, Readonly<Record<Id, number>>>>;
  /** Build id -> the score it gives each group of voices. A build left out has no scores. */
  readonly scores?: Readonly<Record<Id, Readonly<Record<Id, number>>>>;
  /** Who the script is written about. Whatever is left out is Josef K.'s: "Herr", "he", face `k`, an empty look. */
  readonly protagonist?: Partial<Particulars> & { readonly appearance?: Partial<Appearance> };
  /** Address id -> [the word before the letter, what is said for "sir"]. Defaults to herr: Herr, sir. */
  readonly addresses?: Readonly<Record<Id, readonly [string, string]>>;
  /** The rules by which a player makes their own character. Left out, the story has none. */
  readonly creation?: CreationRules;
  /** Disposition id -> its scores, and its signature when it has one. */
  readonly dispositions?: Readonly<Record<Id, Disposition | Readonly<Record<Id, number>>>>;
  readonly locations?: Readonly<Record<Id, LocationSpec>>;
  readonly nodes: Readonly<Record<Id, readonly Stmt[]>>;
  /** Defaults to the first node. */
  readonly start?: Id;
}

/** The numbers the format's own example gives (docs/STORY-FORMAT.md, RULES). */
export const DEFAULT_RULES: Rules = {
  maxRating: 6,
  attemptsPerPoint: 4,
  pointsPerChapter: 1,
  pencilSlots: 3,
  leavesPerStage: 12,
};

const SPECIALS = ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked'];

interface Names {
  readonly voices: ReadonlySet<Id>;
  readonly meters: ReadonlySet<Id>;
  readonly counters: ReadonlySet<Id>;
  readonly characters: ReadonlySet<Id>;
}

// ---------------------------------------------------------------- the little parsers

/** Parses a condition as the script writes it. Names are voices, meters, counters or specials when they are declared as such, and flags otherwise. */
function parseCond(source: Cond, names: Names): Expr {
  if (typeof source !== 'string') return source;
  const tokens = source.match(/>=|<=|==|!=|[<>!()]|[a-z][a-z0-9_.]*|-?\d+/g) ?? [];
  let i = 0;
  const peek = (): string | undefined => tokens[i];
  const take = (): string => {
    const t = tokens[i++];
    if (t === undefined) throw new Error(`testkit: condition "${source}" stops short`);
    return t;
  };
  const atom = (): Expr => {
    const t = take();
    if (t === '(') {
      const e = or();
      if (take() !== ')') throw new Error(`testkit: condition "${source}" is missing a closing bracket`);
      return e;
    }
    if (/^-?\d+$/.test(t)) return { k: 'num', v: Number(t) };
    if (!/^[a-z]/.test(t)) throw new Error(`testkit: condition "${source}" has "${t}" where a name was expected`);
    if (peek() === '(') {
      take();
      const arg = take();
      if (take() !== ')') throw new Error(`testkit: condition "${source}" is missing a closing bracket`);
      if (t !== 'seen' && t !== 'has' && t !== 'idea' && t !== 'mulling' && t !== 'task' && t !== 'done') {
        throw new Error(`testkit: condition "${source}" calls "${t}", which does not exist`);
      }
      return { k: 'call', fn: t, arg };
    }
    if (names.voices.has(t)) return { k: 'var', kind: 'voice', id: t };
    if (names.meters.has(t)) return { k: 'var', kind: 'meter', id: t };
    if (names.counters.has(t)) return { k: 'var', kind: 'counter', id: t };
    if (SPECIALS.includes(t)) return { k: 'var', kind: 'special', id: t };
    return { k: 'flag', id: t };
  };
  const comparison = (): Expr => {
    const a = atom();
    const op = peek();
    if (op === '<' || op === '<=' || op === '>' || op === '>=' || op === '==' || op === '!=') {
      take();
      return { k: 'cmp', op, a, b: atom() };
    }
    return a;
  };
  const unary = (): Expr => {
    if (peek() === '!') {
      take();
      return { k: 'not', e: unary() };
    }
    return comparison();
  };
  const and = (): Expr => {
    let e = unary();
    while (peek() === 'and') {
      take();
      e = { k: 'and', a: e, b: unary() };
    }
    return e;
  };
  function or(): Expr {
    let e = and();
    while (peek() === 'or') {
      take();
      e = { k: 'or', a: e, b: and() };
    }
    return e;
  }
  const expr = or();
  if (i < tokens.length) throw new Error(`testkit: condition "${source}" has something left over: "${tokens.slice(i).join(' ')}"`);
  return expr;
}

/** Parses one effect as the script writes it, without the `>`. */
export function parseEffect(source: string): Effect {
  const [word, a = '', b = ''] = source.trim().split(/\s+/);
  const n = (text: string, fallback: number): number => (text === '' ? fallback : Number(text));
  switch (word) {
    case 'set':
      return { fx: 'set', flag: a };
    case 'unset':
      return { fx: 'unset', flag: a };
    case 'add':
      return { fx: 'add', counter: a, n: n(b, 1) };
    case 'hurt':
      return { fx: 'hurt', meter: a, n: n(b, 1) };
    case 'heal':
      return { fx: 'heal', meter: a, n: n(b, 1) };
    case 'point':
      return { fx: 'point', n: n(a, 1) };
    case 'give':
      return { fx: 'give', item: a };
    case 'take':
      return { fx: 'take', item: a };
    case 'offer':
      return { fx: 'offer', idea: a };
    case 'task':
      return { fx: 'task', task: a };
    case 'done':
      return { fx: 'done', task: a };
    case 'raise':
      return { fx: 'raise', voice: a, n: n(b, 1) };
    case 'move':
      return { fx: 'move', location: a };
    case 'chapter':
      return { fx: 'chapter', chapter: a };
    case 'faircopy':
      return { fx: 'faircopy' };
    case 'sound':
      return { fx: 'sound', cue: a };
    default:
      throw new Error(`testkit: "${source}" is not an effect`);
  }
}

function parseModifiers(source: string | undefined, names: Names): Modifier[] {
  if (!source) return [];
  return source.split(',').map((part): Modifier => {
    const [a = '', b = ''] = part.trim().split(/\s+/);
    if (a === 'set') return { m: 'flag', id: b };
    if (names.voices.has(a)) return { m: 'voice', id: a, n: Number(b) };
    if (names.meters.has(a)) return { m: 'meter', id: a, n: Number(b) };
    throw new Error(`testkit: modifier "${part.trim()}" names neither a voice nor a meter`);
  });
}

// ---------------------------------------------------------------- flattening

/**
 * Turns a node written as nested statements into the flat list of ops with
 * jumps that the engine runs. Keys are spelled as the contract spells them:
 * a node's options are #o1, #o2... and its checks (CHECK options and ROLLs
 * together) #c1, #c2..., in the order they are written.
 */
function compileNode(id: Id, body: readonly Stmt[], names: Names): Op[] {
  const ops: Op[] = [];
  let options = 0;
  let checks = 0;
  // A slot whose real op is not known until what follows it has been laid out.
  const hold = (): number => ops.push({ op: 'exit' }) - 1;
  const speaker = (who: string): Speaker => {
    if (who === 'narrator' || who === 'k' || who === 'file') return { kind: who };
    if (names.voices.has(who)) return { kind: 'voice', id: who };
    if (names.characters.has(who)) return { kind: 'character', id: who };
    throw new Error(`testkit: node ${id} has a line by "${who}", who is neither a voice nor a character`);
  };
  const checkDef = (voice: Id, difficulty: number, title: string, parts: CheckParts): CheckDef => ({
    key: `${id}#c${++checks}`,
    voice,
    difficulty,
    title,
    mods: (parts.mods ?? []).map(([n, cond, reason]): CheckMod => ({ n, cond: parseCond(cond, names), reason: reason ?? `${n} if ${String(cond)}` })),
  });
  /** Lays out PASS, FAIL and what follows both; returns where each outcome starts. */
  const outcomes = (parts: CheckParts, loopTo: number | null): { pass: number; fail: number } => {
    const pass = ops.length;
    block(parts.pass ?? [], loopTo);
    const skip = hold();
    const fail = ops.length;
    block(parts.fail ?? [], loopTo);
    ops[skip] = { op: 'jmp', to: ops.length };
    block(parts.after ?? [], loopTo);
    return { pass, fail };
  };
  function block(stmts: readonly Stmt[], loopTo: number | null): void {
    for (const stmt of stmts) one(stmt, loopTo);
  }
  function one(stmt: Stmt, loopTo: number | null): void {
    switch (stmt.s) {
      case 'line': {
        const who = speaker(stmt.who);
        if (!stmt.gate) {
          ops.push({ op: 'line', who, text: stmt.text });
          return;
        }
        if (who.kind !== 'voice') throw new Error(`testkit: node ${id} gates a line that is not a voice's`);
        const below = stmt.gate.below !== undefined;
        ops.push({ op: 'line', who, text: stmt.text, gate: { voice: who.id, threshold: stmt.gate.below ?? stmt.gate.min ?? 0, below } });
        return;
      }
      case 'fx':
        ops.push({ op: 'fx', fx: parseEffect(stmt.text) });
        return;
      case 'op':
        ops.push(stmt.op);
        return;
      case 'loop':
        if (loopTo === null) throw new Error(`testkit: node ${id} has a loop() outside a choice`);
        ops.push({ op: 'jmp', to: loopTo });
        return;
      case 'if': {
        const test = hold();
        block(stmt.then, loopTo);
        const cond = parseCond(stmt.cond, names);
        if (!stmt.otherwise) {
          ops[test] = { op: 'jf', cond, to: ops.length };
          return;
        }
        const skip = hold();
        ops[test] = { op: 'jf', cond, to: ops.length };
        block(stmt.otherwise, loopTo);
        ops[skip] = { op: 'jmp', to: ops.length };
        return;
      }
      case 'choice': {
        const at = hold();
        const leaving: number[] = [];
        const defs: OptionDef[] = [];
        for (const spec of stmt.options) {
          const flags = spec.kind === 'plain' ? spec.flags : spec.parts;
          const shared = {
            key: `${id}#o${++options}`,
            label: spec.label.replace(/^\[(.*)\]$/, '$1'),
            action: spec.label.startsWith('['),
            once: flags.once === true,
            door: flags.door === true,
            ...(flags.tag === undefined ? {} : { tag: flags.tag }),
            ...(flags.if === undefined ? {} : { cond: parseCond(flags.if, names) }),
          };
          if (spec.kind === 'plain') {
            defs.push({ ...shared, to: ops.length });
            block(spec.body, at);
          } else {
            const def = checkDef(spec.voice, spec.difficulty, shared.label, spec.parts);
            defs.push({ ...shared, check: def, final: spec.parts.final === true, ...outcomes(spec.parts, at) });
          }
          // An option that does not go anywhere carries on after the whole choice.
          leaving.push(hold());
        }
        for (const slot of leaving) ops[slot] = { op: 'jmp', to: ops.length };
        ops[at] = { op: 'choice', options: defs, next: ops.length };
        return;
      }
      case 'roll': {
        const at = hold();
        const def = checkDef(stmt.voice, stmt.difficulty, stmt.title, stmt.parts);
        ops[at] = { op: 'roll', check: def, ...outcomes(stmt.parts, loopTo) };
        return;
      }
    }
  }
  block(body, null);
  return ops;
}

// ---------------------------------------------------------------- makeStory

const title = (id: Id): string => id.replace(/[._]/g, ' ');
const pair = <T>(entry: Id | readonly [Id, T]): readonly [Id, T | undefined] => (typeof entry === 'string' ? [entry, undefined] : entry);

/** Builds a Story from a spec. Anything the spec leaves out gets a plain default, so a test states only what it is about. */
export function makeStory(spec: StorySpec): Story {
  const voiceSpecs = spec.voices ?? { reason: { group: 'head' }, lungs: { group: 'body' } };
  const counterSpecs: Record<Id, { kind: CounterDef['kind']; feeds?: Id }> = {};
  if (Array.isArray(spec.counters)) for (const id of spec.counters as readonly Id[]) counterSpecs[id] = { kind: 'conduct' };
  else {
    for (const [id, c] of Object.entries((spec.counters ?? {}) as Readonly<Record<Id, CounterDef['kind'] | { readonly kind?: CounterDef['kind']; readonly feeds?: Id }>>)) {
      counterSpecs[id] = typeof c === 'string' ? { kind: c } : { kind: c.kind ?? 'conduct', ...(c.feeds === undefined ? {} : { feeds: c.feeds }) };
    }
  }
  const names: Names = {
    voices: new Set(Object.keys(voiceSpecs)),
    meters: new Set(Object.keys(spec.meters ?? {})),
    counters: new Set(Object.keys(counterSpecs)),
    characters: new Set(spec.characters ?? []),
  };
  const table = <S, T>(source: Readonly<Record<Id, S>> | undefined, make: (id: Id, s: S) => T): Record<Id, T> => {
    const out: Record<Id, T> = {};
    for (const [id, s] of Object.entries(source ?? {})) out[id] = make(id, s);
    return out;
  };
  const listed = <T>(ids: readonly Id[] | undefined, make: (id: Id) => T): Record<Id, T> => {
    const out: Record<Id, T> = {};
    for (const id of ids ?? []) out[id] = make(id);
    return out;
  };

  const voices = table(voiceSpecs, (id, v): VoiceDef => {
    const base = {
      id,
      name: title(id),
      group: v.group ?? 'head',
      about: '',
      locked: v.locked === true,
      unrolled: v.unrolled === true,
      ...(v.cap === undefined ? {} : { cap: v.cap }),
    };
    if (v.grows === undefined) return base;
    const [of = '', per = '1'] = v.grows.split('/').map((part) => part.trim());
    return { ...base, grows: { kind: names.counters.has(of) ? 'counter' : 'special', id: of, per: Number(per) } };
  });
  const groups = listed([...new Set(Object.values(voices).map((v) => v.group))], (id) => ({ id, name: title(id), about: '' }));
  const builds = table(spec.builds ?? { plain: Object.fromEntries(Object.keys(voices).map((id) => [id, 3])) }, (id, ratings): BuildDef => {
    const scores = spec.scores?.[id];
    return { id, name: title(id), about: '', ratings, ...(scores === undefined ? {} : { scores }) };
  });
  const addresses = table(spec.addresses ?? { herr: ['Herr', 'sir'] }, (id, [name, sir]): AddressDef => ({ id, name, sir }));
  const protagonist: Protagonist = {
    forename: spec.protagonist?.forename ?? 'Josef',
    letter: spec.protagonist?.letter ?? 'K',
    address: spec.protagonist?.address ?? Object.keys(addresses)[0] ?? 'herr',
    pronouns: spec.protagonist?.pronouns ?? 'he',
    appearance: { face: 'k', drawing: null, look: {}, ...spec.protagonist?.appearance },
  };
  const isDisposition = (d: Disposition | Readonly<Record<Id, number>>): d is Disposition => typeof d['scores'] === 'object';
  const nodeIds = Object.keys(spec.nodes);
  const start = spec.start ?? nodeIds[0];
  if (start === undefined) throw new Error('testkit: a story needs at least one node');

  return {
    version: spec.version ?? 'test-1',
    rules: { ...DEFAULT_RULES, ...spec.rules },
    groups,
    voices,
    meters: table(spec.meters, (id, m) => ({
      id,
      name: title(id),
      about: '',
      base: m.base,
      ...(m.voice === undefined ? {} : { voice: m.voice }),
      ...(m.group === undefined ? {} : { group: m.group }),
      ...(m.zero === undefined ? {} : { zero: m.zero }),
    })),
    counters: table(counterSpecs, (id, c): CounterDef => ({ id, name: title(id), about: '', kind: c.kind, ...(c.feeds === undefined ? {} : { feeds: c.feeds }) })),
    items: table(spec.items, (id, item) => ({
      id,
      name: title(id),
      about: '',
      bonus: parseModifiers(item.bonus, names),
      ...(item.use === undefined ? {} : { use: item.use.split(',').map(parseEffect) }),
    })),
    ideas: table(spec.ideas, (id, idea) => ({
      id,
      name: title(id),
      prompt: '',
      endless: idea.endless === true,
      during: parseModifiers(idea.during, names),
      result: '',
      after: parseModifiers(idea.after, names),
      ...(idea.entry === undefined ? {} : { entry: idea.entry }),
    })),
    characters: listed(spec.characters, (id) => ({ id, name: title(id), role: '', look: {} })),
    tasks: listed(spec.tasks, (id) => ({ id, name: title(id), about: '' })),
    endings: listed(spec.endings, (id) => ({ id, name: title(id), about: '' })),
    chapters: table(spec.chapters, (id, month) => ({ id, name: title(id), number: Object.keys(spec.chapters ?? {}).indexOf(id) + 1, date: '', month })),
    builds,
    protagonist,
    addresses,
    creation: spec.creation ?? null,
    dispositions: table(spec.dispositions, (id, d): DispositionDef => ({ id, name: title(id), about: '', scores: isDisposition(d) ? d.scores : d, signature: isDisposition(d) ? d.signature : null })),
    coincidences: (spec.coincidences ?? []).map((entry, i): CoincidenceDef => {
      const [text, cond] = typeof entry === 'string' ? [entry, undefined] : entry;
      return { key: `coincidence#${i + 1}`, text, ...(cond === undefined ? {} : { cond: parseCond(cond, names) }) };
    }),
    locations: table(spec.locations, (id, loc) => {
      // ENTER lines are #e1, #e2..., spots #s1... and ways #w1..., each counted by itself, as the contract spells them.
      const count = { e: 0, s: 0, w: 0 };
      const key = (kind: 'e' | 's' | 'w'): string => `${id}#${kind}${++count[kind]}`;
      return {
        id,
        name: title(id),
        about: '',
        art: (loc.art ?? [id.replace('.', '_')]).map((entry) => {
          const [art, cond] = pair(entry);
          return cond === undefined ? { id: art } : { id: art, cond: parseCond(cond, names) };
        }),
        enter: (loc.enter ?? []).map((entry) => {
          const [node, cond] = pair(entry);
          return { key: key('e'), node, ...(cond === undefined ? {} : { cond: parseCond(cond, names) }) };
        }),
        spots: (loc.spots ?? []).map((entry) => {
          const s: SpotSpec = typeof entry === 'string' ? { node: entry } : entry;
          return {
            key: key('s'),
            anchor: s.anchor ?? s.label ?? s.node,
            label: s.label ?? s.node,
            node: s.node,
            once: s.once === true,
            ...(s.as === undefined ? {} : { character: s.as }),
            ...(s.if === undefined ? {} : { cond: parseCond(s.if, names) }),
          };
        }),
        ways: (loc.ways ?? []).map((entry) => {
          const w: WaySpec = typeof entry === 'string' ? { to: entry } : entry;
          return {
            key: key('w'),
            anchor: w.anchor ?? w.label ?? w.to,
            label: w.label ?? w.to,
            to: w.to,
            ...(w.if === undefined ? {} : { cond: parseCond(w.if, names) }),
          };
        }),
        source: { file: 'testkit', line: 0 },
      };
    }),
    nodes: table(spec.nodes, (id, body) => ({ id, ops: compileNode(id, body, names), source: { file: 'testkit', line: 0 } })),
    start,
  };
}

// ---------------------------------------------------------------- dice to order

/** What a test wants of one check: K.'s die and the Court's. */
export type Roll = (k: number, court: number) => boolean;

/** Exactly these two dice: K.'s, then the Court's. */
export const dice = (k: number, court: number): Roll => (x, y) => x === k && y === court;
/**
 * K.'s die is ahead of the Court's by exactly this much (negative when it is
 * behind). A check passes when the lead is at least the difficulty less what
 * K. brings to it, so this is the one number that decides a roll.
 */
export const lead = (by: number): Roll => (x, y) => x - y === by;

/**
 * A seed whose first checks roll what is asked for, in order. The dice cannot
 * be loaded, so a test that needs a particular roll looks for a game in which
 * it happens. Only the dice of checks are counted: in a story with
 * coincidences a matched roll draws one more number, which this does not
 * know about, so ask for unmatched rolls there or for one roll only.
 */
export function seedFor(...rolls: Roll[]): number {
  for (let seed = 1; seed < 2_000_000; seed++) {
    let state = seedRng(seed);
    let ok = true;
    for (const wanted of rolls) {
      const k = rollDie(state);
      const court = rollDie(k.state);
      state = court.state;
      if (!wanted(k.die, court.die)) {
        ok = false;
        break;
      }
    }
    if (ok) return seed;
  }
  throw new Error('testkit: no seed found that rolls what was asked for');
}

// ---------------------------------------------------------------- playing by label

/** Picks the option with this label (as written, without quotes or brackets). */
export function pick(engine: Engine, label: string): GameEvent[] {
  const view = engine.view();
  const option = view.mode === 'choice' ? view.options.find((o) => o.label === label) : undefined;
  if (!option) throw new Error(`testkit: no option labelled "${label}" is on offer (${view.mode}: ${labels(engine).join(' | ')})`);
  return engine.choose(option.key);
}

/** Uses the spot with this label. */
export function use(engine: Engine, label: string): GameEvent[] {
  const view = engine.view();
  const spot = view.mode === 'explore' ? view.place.spots.find((s) => s.label === label) : undefined;
  if (!spot) throw new Error(`testkit: no spot labelled "${label}" is here (${view.mode}: ${labels(engine).join(' | ')})`);
  return engine.interact(spot.key);
}

/** Takes the way with this label. */
export function walk(engine: Engine, label: string): GameEvent[] {
  const view = engine.view();
  const way = view.mode === 'explore' ? view.place.ways.find((w) => w.label === label) : undefined;
  if (!way) throw new Error(`testkit: no way labelled "${label}" leads from here (${view.mode}: ${labels(engine).join(' | ')})`);
  return engine.travel(way.key);
}

/** Does whatever has this label right now: picks the option, uses the spot or takes the way. */
export function act(engine: Engine, label: string): GameEvent[] {
  const view = engine.view();
  if (view.mode === 'choice') return pick(engine, label);
  if (view.mode === 'explore' && view.place.ways.some((w) => w.label === label)) return walk(engine, label);
  return use(engine, label);
}

/** The labels of everything that can be picked, used or taken right now. */
export function labels(engine: Engine): string[] {
  const view = engine.view();
  if (view.mode === 'choice') return view.options.map((o) => o.label);
  if (view.mode === 'explore') return [...view.place.spots.map((s) => s.label), ...view.place.ways.map((w) => w.label)];
  return [];
}

/** The text of every line among the events, in order. */
export function lines(events: readonly GameEvent[]): string[] {
  return events.flatMap((e) => (e.t === 'line' ? [e.text] : []));
}

/** The events boiled down to short strings, so that a test can compare a whole stretch at a glance. */
export function brief(events: readonly GameEvent[]): string[] {
  return events.map((e) => {
    switch (e.t) {
      case 'line':
        return `line ${e.text}`;
      case 'echo':
        return `echo ${e.text}`;
      case 'check':
        return `check ${e.result.key} ${e.result.success ? 'pass' : 'fail'}`;
      case 'coincidence':
        return `coincidence ${e.text}`;
      case 'chapter':
        return `chapter ${e.id}`;
      case 'place':
        return `place ${e.id}`;
      case 'sound':
        return `sound ${e.cue}`;
      case 'ending':
        return `ending ${e.id}`;
      case 'notice': {
        const n = e.notice;
        switch (n.kind) {
          case 'meter':
          case 'counter':
            return `${n.kind} ${n.id} ${n.delta > 0 ? '+' : ''}${n.delta}`;
          case 'voice':
            return `voice ${n.id} ${n.delta > 0 ? '+' : ''}${n.delta}${n.habit ? ' by habit' : ''}`;
          case 'item':
            return `item ${n.id} ${n.gained ? 'gained' : 'lost'}`;
          case 'point':
            return 'point';
          case 'idea':
          case 'task':
            return `${n.kind} ${n.id} ${n.what}`;
        }
      }
    }
  });
}

// ---------------------------------------------------------------- a whole small story

/**
 * The fixture story (src/story/fixtures/sample.docket) written out by hand:
 * one corridor, one office, two endings and a little of everything. The
 * engine's tests use it where a few lines of story are not enough, without
 * having to wait for, or trust, the real compiler.
 */
export function corridorStory(): Story {
  return makeStory({
    version: 'corridor-1',
    rules: { maxRating: 6, attemptsPerPoint: 2, pointsPerChapter: 1, pencilSlots: 2, leavesPerStage: 2 },
    voices: {
      reason: { group: 'head' },
      pride: { group: 'head', cap: 'nerve' },
      lungs: { group: 'body' },
      accused: { group: 'attic', locked: true, grows: 'leaves / 2' },
      doorkeeper: { group: 'attic', locked: true, unrolled: true, grows: 'doors_untried / 1' },
    },
    meters: { breath: { base: 1, voice: 'lungs', zero: 'test.faint' }, nerve: { base: 3 } },
    counters: { defiance: 'conduct', money: 'purse', visits: 'hidden', rank: { kind: 'habit', feeds: 'use' }, use: 'conduct' },
    items: { apple: { use: 'heal breath 1' }, badge: { bonus: 'pride +1, set wearing_badge' } },
    ideas: {
      all_a_joke: { during: 'reason -1', after: 'pride +1, nerve +1, set knows_no_joke', entry: 'The accused submitted that the matter was a joke.' },
      whole_life: { endless: true, during: 'reason +1, nerve -1' },
    },
    characters: ['clerk', 'usher'],
    tasks: ['find_office'],
    endings: ['walked_out', 'carried_out'],
    chapters: { one: 1, two: 2 },
    coincidences: [
      ['Somebody carried a lamp past the far end of the corridor and did not stop.', 'dark'],
      'A door opened, a clerk looked out, and the door closed again.',
      'Below in the yard a child began to count aloud and lost its place.',
    ],
    builds: {
      thinker: { reason: 4, pride: 3, lungs: 2, accused: 0, doorkeeper: 0 },
      walker: { reason: 2, pride: 2, lungs: 5, accused: 0, doorkeeper: 0 },
    },
    start: 'test.begin',
    locations: {
      'test.corridor': {
        art: [['corridor_dim', 'dark'], 'corridor'],
        enter: [['test.usher_calls', 'talked_clerk']],
        spots: [
          { anchor: 'bench', label: 'The man on the bench', as: 'clerk', node: 'test.clerk' },
          { anchor: 'floor', label: 'Something on the floor', node: 'test.badge', once: true, if: '!has(badge)' },
          { anchor: 'self', label: 'Stand and breathe', node: 'test.breathe' },
        ],
        ways: [{ anchor: 'door', label: 'The office door', to: 'test.office', if: 'door_open' }],
      },
      'test.office': {
        art: ['office'],
        enter: ['test.office_arrive'],
        spots: [{ anchor: 'desk', label: 'The desk', node: 'test.desk' }],
        ways: [{ anchor: 'door', label: 'Back to the corridor', to: 'test.corridor' }],
      },
    },
    nodes: {
      'test.begin': [
        fx('chapter one'),
        fx('move test.corridor'),
        fx('add money 5'),
        fx('give apple'),
        fx('task find_office'),
        say('You have been told to come, and not told where.'),
        when('before_walked_out', [say('You have been here before. The benches have not.')]),
        says('reason', 'Then the first question is where. Ask somebody who is sitting down.', { min: 3 }),
        says('lungs', 'Five flights. You counted them with your chest.', { below: 3 }),
        exit(),
      ],
      'test.clerk': [
        when('seen(test.usher_calls)', [says('clerk', 'He has called you. I should go in if I were you.'), exit()]),
        says('clerk', 'Yes?'),
        choice(
          opt(
            'Where is the office?',
            [
              says('clerk', 'Which office?'),
              says('k', 'The one I was summoned to.'),
              says('clerk', 'Then it is that door. It is always that door.'),
              fx('set talked_clerk'),
              fx('point 1'),
              loop(),
            ],
            { once: true },
          ),
          opt('Is this a joke?', [says('clerk', 'I am not in a position to say.'), fx('offer all_a_joke'), loop()], {
            once: true,
            if: '!idea(all_a_joke) and !mulling(all_a_joke)',
          }),
          check('I am not accustomed to waiting in corridors.', 'pride', 3, {
            tag: 'rank',
            mods: [
              [1, 'wearing_badge', 'You are wearing a badge'],
              [-1, 'breath <= 1', 'You are short of breath'],
            ],
            pass: [
              says('clerk', 'No. I can see that.'),
              says('file', 'The accused stated that he was not accustomed to waiting.'),
              fx('add defiance 1'),
              fx('set clerk_impressed'),
              loop(),
            ],
            fail: [says('clerk', 'Nobody is.'), fx('hurt nerve 1'), loop()],
          }),
          check('[Read the notice on the wall behind him.]', 'reason', 6, {
            final: true,
            pass: [say('It is a list of names. Yours is on it, spelled correctly.'), fx('raise reason 1')],
            fail: [say('The print swims. You are sure it said something.')],
            after: [says('clerk', 'Was there anything else?'), loop()],
          }),
          opt(
            '[Go through the door behind him without being asked.]',
            [
              say('Nobody stops you. The door was never locked.'),
              says('accused', 'You see. One simply goes in. The others are still sitting.', { min: 1 }),
              fx('set door_open'),
              fx('done find_office'),
              fx('move test.office'),
              exit(),
            ],
            { once: true, door: true, if: '!door_open' },
          ),
          opt('Should I write it all down?', [says('clerk', 'Many do.'), fx('offer whole_life'), loop()], { once: true }),
          opt('[Leave him to his bench.]', [
            when('doors_untried >= 1', [says('doorkeeper', 'You did not try the door. I only mention it.', { min: 1 })]),
            exit(),
          ]),
        ),
      ],
      'test.badge': [
        say('A small enamel badge. Somebody will be missing it.'),
        choice(
          opt('[Pin it to your lapel.]', [fx('give badge'), says('pride', 'Better. Now you are somebody\'s colleague.')]),
          opt('[Leave it where it is.]', [say('It stays on the floor, looking up.')]),
        ),
        exit(),
      ],
      'test.breathe': [
        fx('add visits 1'),
        roll('lungs', 2, 'Get your breath back', {
          mods: [[-2, 'dark', 'The lamps have been turned down']],
          pass: [say('The air goes in. It is not good air, but it goes in.'), fx('heal breath 1')],
          fail: [say('You breathe in and there is less of you than before.'), fx('hurt breath 1')],
        }),
        when('visits >= 3 and !dark', [say('Somebody turns the lamps down. Office hours, apparently.'), fx('set dark'), fx('sound lamp')]),
        exit(),
      ],
      'test.faint': [
        say('The corridor tilts. Two people you have never seen take you under the arms.'),
        fx('add defiance -1'),
        when('nerve <= 1', [say('They carry you to the stairs, and down them, and that is that.'), end('carried_out')]),
        fx('heal breath 2'),
        fx('hurt nerve 1'),
        say('They set you on the bench and you are, more or less, yourself.'),
        ret(),
      ],
      'test.usher_calls': [
        says('usher', '{K}.? He will see you now. The door is open.'),
        when('clerk_impressed', [says('usher', 'The clerk speaks well of you. That is unusual.')]),
        fx('set door_open'),
        fx('done find_office'),
        exit(),
      ],
      'test.office_arrive': [fx('chapter two'), fx('unset dark'), say('There is a desk. Nobody is at it.'), exit()],
      'test.desk': [
        say('A file lies open on the desk. It is yours.'),
        choice(
          opt('[Sit down at it and write the joke out in ink.]', [fx('faircopy'), say('It takes a page. It reads worse in ink.'), loop()], {
            once: true,
            if: 'mulling(all_a_joke)',
          }),
          opt(
            '[Read it.]',
            [
              when(
                'reason >= 4',
                [say('You read it. It describes this moment, including the reading.')],
                [when('knows_no_joke', [say('You read what you can. It is not a joke.')], [say('The handwriting defeats you.')])],
              ),
              loop(),
            ],
            { once: true },
          ),
          opt('[Eat the apple.]', [fx('take apple'), fx('heal breath 1'), say('You eat it standing up, like a man with a train to catch.'), loop()], {
            once: true,
            if: 'has(apple)',
          }),
          opt('I am leaving.', [
            say('Nobody stops you. Nobody was ever going to.'),
            when('stage >= 2 and month >= 2 and inked >= 0', [says('file', 'The accused left of his own accord.')]),
            end('walked_out'),
          ]),
          opt('[Step back from the desk.]', [exit()]),
        ),
      ],
    },
  });
}
