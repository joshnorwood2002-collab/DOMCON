// The checks that need the whole compiled story at once: what can be reached
// from START, which flags are read but never set, whether every place has
// something to do in it, whether the pictures have the anchors the script
// names. parse.ts has already checked each line by itself.
//
// Everything here works from the compiled Story alone. When the story came
// from parse.ts in this same run, the parser's notes (originsOf) are used to
// point at the exact line; otherwise a problem is reported at the node or
// location it is in.

import type { Diagnostic, Effect, Expr, Id, Modifier, NodeDef, Op, SourceRef, Story } from '../contracts.ts';
import { borrowedTerm } from './originality.ts';
import { closest, originsOf } from './parse.ts';
import { startsWithQuote } from './text.ts';

/** What the art and the sound offer. Each registry is optional: without it, the checks that need it are skipped. */
export interface ValidateEnv {
  /** Art id -> anchor name -> anything. */
  readonly anchors?: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /** Look key -> the values it may take. */
  readonly looks?: Readonly<Record<string, readonly string[]>>;
  /** The names of the sounds. */
  readonly cues?: readonly string[];
}

/** A line of speech longer than this is a wall of text on a phone. */
export const LONG_LINE = 600;
/** An option label longer than this no longer reads as a choice. */
export const LONG_LABEL = 160;

// ================================================================ walking the story

/** Finds where things were written, as precisely as is known. */
function locator(story: Story): { at(key: string, otherwise?: SourceRef): SourceRef; op(node: NodeDef, pc: number): SourceRef; nowhere: SourceRef } {
  const origins = originsOf(story);
  // A story with no notes (one loaded from JSON) can still name the file its first node is in.
  const nowhere: SourceRef = { file: story.nodes[story.start]?.source.file ?? 'story', line: 1 };
  return {
    nowhere,
    at: (key, otherwise) => origins?.at[key] ?? otherwise ?? nowhere,
    op: (node, pc) => ({ file: node.source.file, line: origins?.ops[node.id]?.[pc] ?? node.source.line }),
  };
}

interface Visitor {
  /** Every condition in the story, whole. */
  cond?(e: Expr, where: SourceRef): void;
  /** Every effect: the `>` lines of nodes and the USE lists of items. */
  effect?(fx: Effect, where: SourceRef): void;
  /** Every entry of an item's BONUS and an idea's WHILE and AFTER. */
  modifier?(m: Modifier, where: SourceRef): void;
}

/** Calls the visitor for every condition, effect and modifier, wherever in the story it is written. */
function walkStory(story: Story, visitor: Visitor): void {
  const where = locator(story);
  for (const node of Object.values(story.nodes)) {
    node.ops.forEach((op, pc) => {
      const here = where.op(node, pc);
      if (op.op === 'jf') visitor.cond?.(op.cond, here);
      else if (op.op === 'fx') visitor.effect?.(op.fx, here);
      else if (op.op === 'roll') op.check.mods.forEach((mod, i) => visitor.cond?.(mod.cond, where.at(`${op.check.key}#m${i + 1}`, here)));
      else if (op.op === 'choice') {
        for (const option of op.options) {
          const line = where.at(option.key, here);
          if (option.cond) visitor.cond?.(option.cond, line);
          option.check?.mods.forEach((mod, i) => visitor.cond?.(mod.cond, where.at(`${option.check?.key ?? ''}#m${i + 1}`, line)));
        }
      }
    });
  }
  for (const location of Object.values(story.locations)) {
    location.art.forEach((art, i) => art.cond && visitor.cond?.(art.cond, where.at(`${location.id}#a${i + 1}`, location.source)));
    for (const enter of location.enter) if (enter.cond) visitor.cond?.(enter.cond, where.at(enter.key, location.source));
    for (const spot of location.spots) if (spot.cond) visitor.cond?.(spot.cond, where.at(spot.key, location.source));
    for (const way of location.ways) if (way.cond) visitor.cond?.(way.cond, where.at(way.key, location.source));
  }
  for (const item of Object.values(story.items)) {
    const declared = where.at(`item:${item.id}`);
    for (const m of item.bonus) visitor.modifier?.(m, where.at(`item:${item.id}.bonus`, declared));
    for (const fx of item.use ?? []) visitor.effect?.(fx, where.at(`item:${item.id}.use`, declared));
  }
  for (const idea of Object.values(story.ideas)) {
    const declared = where.at(`idea:${idea.id}`);
    for (const m of idea.during) visitor.modifier?.(m, where.at(`idea:${idea.id}.while`, declared));
    for (const m of idea.after) visitor.modifier?.(m, where.at(`idea:${idea.id}.after`, declared));
  }
}

function flagsIn(e: Expr, found: (id: Id) => void): void {
  switch (e.k) {
    case 'flag':
      found(e.id);
      break;
    case 'not':
      flagsIn(e.e, found);
      break;
    case 'and':
    case 'or':
    case 'cmp':
      flagsIn(e.a, found);
      flagsIn(e.b, found);
      break;
    default:
      break;
  }
}

/** Where one flag is set, unset and read. */
export interface FlagUse {
  readonly id: Id;
  /** `> set`, and the `set flag` entries of items and ideas. */
  readonly sets: SourceRef[];
  readonly unsets: SourceRef[];
  readonly reads: SourceRef[];
}

/** Every flag the script mentions (those in nodes first, then in places, items and ideas), with every place it is set, unset and read. */
export function flagUses(story: Story): Map<Id, FlagUse> {
  const flags = new Map<Id, FlagUse>();
  const use = (id: Id): FlagUse => {
    let entry = flags.get(id);
    if (!entry) {
      entry = { id, sets: [], unsets: [], reads: [] };
      flags.set(id, entry);
    }
    return entry;
  };
  walkStory(story, {
    cond: (e, where) => flagsIn(e, (id) => use(id).reads.push(where)),
    effect: (fx, where) => {
      if (fx.fx === 'set') use(fx.flag).sets.push(where);
      else if (fx.fx === 'unset') use(fx.flag).unsets.push(where);
    },
    modifier: (m, where) => {
      if (m.m === 'flag') use(m.id).sets.push(where);
    },
  });
  return flags;
}

/**
 * The ops of a node that play can actually arrive at. A CHOICE that always
 * has something to offer is never passed by, so the guard op the compiler
 * places after one is not counted, and neither is anything else unreachable.
 */
function liveOps(ops: readonly Op[]): Set<number> {
  const live = new Set<number>();
  const todo = [0];
  while (todo.length > 0) {
    const pc = todo.pop() ?? 0;
    const op = ops[pc];
    if (!op || live.has(pc)) continue;
    live.add(pc);
    switch (op.op) {
      case 'line':
      case 'fx':
        todo.push(pc + 1);
        break;
      case 'jf':
        todo.push(pc + 1, op.to);
        break;
      case 'jmp':
        todo.push(op.to);
        break;
      case 'roll':
        todo.push(op.pass, op.fail);
        break;
      case 'choice':
        for (const option of op.options) {
          if (option.to !== undefined) todo.push(option.to);
          if (option.pass !== undefined) todo.push(option.pass);
          if (option.fail !== undefined) todo.push(option.fail);
        }
        if (!op.options.some((option) => !option.check && !option.once && option.cond === undefined)) todo.push(op.next);
        break;
      default:
        break;
    }
  }
  return live;
}

/** Object.hasOwn, spelled the long way so that the checks also run where it does not exist yet. */
function has(record: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function didYouMean(word: string, known: Iterable<string>): string {
  const near = closest(word, known);
  return near ? ` Did you mean "${near}"?` : '';
}

function quote(text: string): string {
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

// ================================================================ the checks

/**
 * Whole-story checks. Returns errors (which stop the build) and warnings
 * (which do not). With `strict`, a node or location that cannot be reached is
 * an error rather than a warning.
 */
export function validateStory(story: Story, env: ValidateEnv = {}, options: { strict?: boolean } = {}): Diagnostic[] {
  const out: Diagnostic[] = [];
  const where = locator(story);
  const error = (at: SourceRef, message: string): void => void out.push({ severity: 'error', file: at.file, line: at.line, message });
  const warning = (at: SourceRef, message: string): void => void out.push({ severity: 'warning', file: at.file, line: at.line, message });
  const nodes = Object.values(story.nodes);
  const locations = Object.values(story.locations);

  // ---------------------------------------------------------------- what can be reached from START
  const reachedNodes = new Set<Id>();
  const reachedLocations = new Set<Id>();
  const todo: { node?: Id; location?: Id }[] = [{ node: story.start }];
  // A meter can run out anywhere, so its ZERO node is always within reach.
  for (const meter of Object.values(story.meters)) if (meter.zero !== undefined) todo.push({ node: meter.zero });
  // An item can be used wherever K. happens to be standing.
  for (const item of Object.values(story.items)) for (const fx of item.use ?? []) if (fx.fx === 'move') todo.push({ location: fx.location });
  while (todo.length > 0) {
    const next = todo.pop();
    if (next?.node !== undefined && !reachedNodes.has(next.node)) {
      reachedNodes.add(next.node);
      for (const op of story.nodes[next.node]?.ops ?? []) {
        if (op.op === 'goto') todo.push({ node: op.node });
        else if (op.op === 'fx' && op.fx.fx === 'move') todo.push({ location: op.fx.location });
      }
    }
    if (next?.location !== undefined && !reachedLocations.has(next.location)) {
      reachedLocations.add(next.location);
      const location = story.locations[next.location];
      for (const enter of location?.enter ?? []) todo.push({ node: enter.node });
      for (const spot of location?.spots ?? []) todo.push({ node: spot.node });
      for (const way of location?.ways ?? []) todo.push({ location: way.to });
    }
  }
  const unreachable = options.strict ? error : warning;
  for (const node of nodes) {
    if (!reachedNodes.has(node.id)) {
      unreachable(node.source, `The node "${node.id}" can never be reached from START: no ->, SPOT, ENTER or ZERO that the story can get to leads to it.`);
    }
  }
  for (const location of locations) {
    if (!reachedLocations.has(location.id)) {
      unreachable(location.source, `The location "${location.id}" can never be reached from START: no "> move" and no WAY that the story can get to leads to it.`);
    }
  }

  // ---------------------------------------------------------------- flags
  const flags = flagUses(story);
  const everSet = [...flags.values()].filter((flag) => flag.sets.length > 0).map((flag) => flag.id);
  for (const flag of flags.values()) {
    // The game sets these itself, one for each ending reached before.
    if (flag.id.startsWith('before_')) continue;
    const firstRead = flag.reads[0];
    const firstSet = flag.sets[0];
    const firstUnset = flag.unsets[0];
    if (firstRead && !firstSet) {
      let hint = didYouMean(flag.id, everSet);
      if (story.items[flag.id]) hint = ` "${flag.id}" is an item: to test whether it is carried write has(${flag.id}).`;
      else if (story.ideas[flag.id]) hint = ` "${flag.id}" is an idea: to test whether it is held write idea(${flag.id}), or mulling(${flag.id}) while it is turned over.`;
      else if (story.tasks[flag.id]) hint = ` "${flag.id}" is a task: to test it write task(${flag.id}) while it is open or done(${flag.id}) once it is completed.`;
      const more = flag.reads.length > 1 ? ` (It is read in ${flag.reads.length - 1} other place${flag.reads.length === 2 ? '' : 's'} too.)` : '';
      error(firstRead, `The flag "${flag.id}" is read here, but nothing ever sets it, so it can never be true.${hint}${more}`);
    } else if (firstSet && !firstRead) {
      warning(firstSet, `The flag "${flag.id}" is set here, but nothing ever reads it.${didYouMean(flag.id, [...flags.values()].filter((other) => other.reads.length > 0).map((other) => other.id))}`);
    } else if (firstUnset && !firstSet) {
      warning(firstUnset, `The flag "${flag.id}" is unset here, but nothing ever sets it.${didYouMean(flag.id, everSet)}`);
    }
  }

  // ---------------------------------------------------------------- places
  for (const location of locations) {
    const alwaysThere = location.spots.some((spot) => !spot.cond && !spot.once) || location.ways.some((way) => !way.cond);
    if (!alwaysThere) {
      error(location.source, `The location "${location.id}" has no SPOT or WAY that is always there, so the player could be left in it with nothing to do. Give it at least one SPOT or WAY with no IF and no ONCE.`);
    }
    if (!env.anchors) continue;
    const pictures = env.anchors;
    const known: string[] = [];
    location.art.forEach((art, i) => {
      if (has(pictures, art.id)) known.push(art.id);
      else error(where.at(`${location.id}#a${i + 1}`, location.source), `There is no picture called "${art.id}".${didYouMean(art.id, Object.keys(pictures))} Run "npm run lint-story -- --anchors" for the list.`);
    });
    for (const place of [...location.spots, ...location.ways]) {
      for (const id of known) {
        const anchors = pictures[id] ?? {};
        if (has(anchors, place.anchor)) continue;
        const names = Object.keys(anchors);
        error(
          where.at(place.key, location.source),
          `The picture "${id}" has no anchor called "${place.anchor}", and "${place.label}" needs it in every picture of "${location.id}".${didYouMean(place.anchor, names)} Its anchors are ${names.length > 0 ? names.join(', ') : '(none)'}.`,
        );
      }
    }
  }

  // ---------------------------------------------------------------- looks and sounds
  if (env.looks) {
    const vocabulary = env.looks;
    for (const character of Object.values(story.characters)) {
      const at = where.at(`character:${character.id}.look`, where.at(`character:${character.id}`));
      for (const [key, value] of Object.entries(character.look)) {
        const values = has(vocabulary, key) ? vocabulary[key] : undefined;
        if (!values) {
          warning(at, `The art does not know the LOOK key "${key}" (on ${character.id}), so it will be ignored.${didYouMean(key, Object.keys(vocabulary))} Run "npm run lint-story -- --looks" for the list.`);
        } else if (!values.includes(value)) {
          warning(at, `The art does not know "${value}" for the LOOK key "${key}" (on ${character.id}), so it will be ignored.${didYouMean(value, values)} It knows ${values.join(', ')}.`);
        }
      }
    }
  }
  if (env.cues) {
    const cues = env.cues;
    walkStory(story, {
      effect: (fx, at) => {
        if (fx.fx === 'sound' && !cues.includes(fx.cue)) {
          warning(at, `There is no sound called "${fx.cue}", so nothing will be heard.${didYouMean(fx.cue, cues)} Run "npm run lint-story -- --cues" for the list.`);
        }
      },
    });
  }

  // ---------------------------------------------------------------- the text itself
  for (const node of nodes) {
    node.ops.forEach((op, pc) => {
      const here = where.op(node, pc);
      if (op.op === 'line') {
        if (op.text.length > LONG_LINE) {
          warning(here, `This line is ${op.text.length} characters long (in "${node.id}"). Over ${LONG_LINE} it fills the screen: break it into two or three lines.`);
        }
        if ((op.who.kind === 'character' || op.who.kind === 'k') && startsWithQuote(op.text)) {
          warning(here, `Speech needs no quotation marks: the interface sets it off by itself. This line begins with one (in "${node.id}": ${quote(op.text)}).`);
        }
      } else if (op.op === 'choice') {
        for (const option of op.options) {
          if (option.label.length > LONG_LABEL) {
            warning(where.at(option.key, here), `This option's label is ${option.label.length} characters long (in "${node.id}"). Over ${LONG_LABEL} it no longer reads as a choice: shorten it, and say the rest in the lines beneath.`);
          }
        }
      }
    });
  }

  // ---------------------------------------------------------------- the game stays its own
  const named: { kind: string; id: Id; name: string }[] = [
    ...Object.values(story.groups).map((d) => ({ kind: 'group', id: d.id, name: d.name })),
    ...Object.values(story.voices).map((d) => ({ kind: 'voice', id: d.id, name: d.name })),
    ...Object.values(story.ideas).map((d) => ({ kind: 'idea', id: d.id, name: d.name })),
    ...Object.values(story.meters).map((d) => ({ kind: 'meter', id: d.id, name: d.name })),
    ...Object.values(story.counters).map((d) => ({ kind: 'counter', id: d.id, name: d.name })),
  ];
  for (const thing of named) {
    const borrowed = borrowedTerm(thing.id) ?? borrowedTerm(thing.name);
    if (borrowed === null) continue;
    const which = borrowedTerm(thing.id) !== null ? `the id "${thing.id}"` : `the name "${thing.name}"`;
    error(where.at(`${thing.kind}:${thing.id}`), `The ${thing.kind} with ${which} takes "${borrowed}" from another game. This game has its own voices and its own words for things: choose a name that belongs to the Court, the Bank or K. himself.`);
  }

  // ---------------------------------------------------------------- interruptions
  // RETURN means something only in a conversation that a meter's ZERO started.
  const interrupting = new Set<Id>();
  const zeroOf = new Map<Id, Id>();
  const spread: Id[] = [];
  for (const meter of Object.values(story.meters)) {
    if (meter.zero === undefined) continue;
    zeroOf.set(meter.zero, meter.id);
    spread.push(meter.zero);
  }
  while (spread.length > 0) {
    const id = spread.pop();
    if (id === undefined || interrupting.has(id)) continue;
    interrupting.add(id);
    for (const op of story.nodes[id]?.ops ?? []) if (op.op === 'goto') spread.push(op.node);
  }
  for (const node of nodes) {
    const live = liveOps(node.ops);
    const meter = zeroOf.get(node.id);
    node.ops.forEach((op, pc) => {
      if (!live.has(pc)) return;
      if (op.op === 'return' && !interrupting.has(node.id)) {
        warning(where.op(node, pc), `RETURN carries on with whatever a meter running out interrupted, and "${node.id}" is not a node that any meter's ZERO line leads to. Here it would only behave as EXIT: write EXIT, or ->.`);
      } else if (op.op === 'exit' && meter !== undefined) {
        warning(where.op(node, pc), `"${node.id}" is the ZERO node of the meter "${meter}": it interrupts whatever was happening. EXIT here abandons what was interrupted; finish with RETURN to carry on with it (or END, or -> to somewhere else).`);
      }
    });
  }

  // ---------------------------------------------------------------- K. must be somewhere before a conversation can end
  // Leaving a conversation means looking around the place K. is in. Follow
  // every path from START for as long as no "> move" has happened; an EXIT (or
  // a RETURN, which is an EXIT when nothing was interrupted) met on the way
  // would leave him nowhere. Conditions are not weighed: every branch counts.
  const nowhere = new Set<string>();
  const paths: { node: Id; pc: number }[] = [{ node: story.start, pc: 0 }];
  while (paths.length > 0) {
    const at = paths.pop();
    if (!at || nowhere.has(`${at.node}@${at.pc}`)) continue;
    nowhere.add(`${at.node}@${at.pc}`);
    const node = story.nodes[at.node];
    const op = node?.ops[at.pc];
    if (!node || !op) continue;
    const on = (...pcs: (number | undefined)[]): void => {
      for (const pc of pcs) if (pc !== undefined) paths.push({ node: node.id, pc });
    };
    switch (op.op) {
      case 'line':
        on(at.pc + 1);
        break;
      case 'fx':
        if (op.fx.fx !== 'move') on(at.pc + 1);
        break;
      case 'jf':
        on(at.pc + 1, op.to);
        break;
      case 'jmp':
        on(op.to);
        break;
      case 'roll':
        on(op.pass, op.fail);
        break;
      case 'choice':
        for (const option of op.options) on(option.to, option.pass, option.fail);
        if (!op.options.some((option) => !option.check && !option.once && option.cond === undefined)) on(op.next);
        break;
      case 'goto':
        paths.push({ node: op.node, pc: 0 });
        break;
      case 'exit':
      case 'return':
        warning(where.op(node, at.pc), `The story can get from START to this ${op.op === 'exit' ? 'EXIT' : 'RETURN'} (in "${node.id}") without any "> move" having said where K. is, and a conversation cannot end with K. nowhere: the game would stop. Put a "> move" and a location before it.`);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- declared and never used
  const used = { ending: new Set<Id>(), idea: new Set<Id>(), item: new Set<Id>(), task: new Set<Id>(), chapter: new Set<Id>(), character: new Set<Id>() };
  walkStory(story, {
    effect: (fx) => {
      if (fx.fx === 'offer') used.idea.add(fx.idea);
      else if (fx.fx === 'give') used.item.add(fx.item);
      else if (fx.fx === 'task') used.task.add(fx.task);
      else if (fx.fx === 'chapter') used.chapter.add(fx.chapter);
    },
  });
  for (const node of nodes) {
    for (const op of node.ops) {
      if (op.op === 'end') used.ending.add(op.ending);
      else if (op.op === 'line' && op.who.kind === 'character') used.character.add(op.who.id);
    }
  }
  for (const location of locations) for (const spot of location.spots) if (spot.character !== undefined) used.character.add(spot.character);
  const never = (kind: keyof typeof used, ids: readonly Id[], what: string): void => {
    for (const id of ids) if (!used[kind].has(id)) warning(where.at(`${kind}:${id}`), `The ${kind} "${id}" is declared, but ${what}.`);
  };
  never('ending', Object.keys(story.endings), 'no node ever finishes with END and its id, so it can never be reached');
  never('idea', Object.keys(story.ideas), 'nothing ever offers it (> offer), so K. can never take it up');
  never('item', Object.keys(story.items), 'nothing ever gives it to K. (> give)');
  never('task', Object.keys(story.tasks), 'nothing ever opens it (> task)');
  never('chapter', Object.keys(story.chapters), 'nothing ever begins it (> chapter)');
  never('character', Object.keys(story.characters), 'never speaks a line and never stands at a SPOT');
  for (const group of Object.values(story.groups)) {
    if (!Object.values(story.voices).some((voice) => voice.group === group.id)) {
      warning(where.at(`group:${group.id}`), `The group "${group.id}" has no voices in it.`);
    }
  }

  // ---------------------------------------------------------------- making a character by hand
  const open = Object.values(story.groups).filter((group) => Object.values(story.voices).some((voice) => voice.group === group.id && !voice.locked)).length;
  const { customPoints, customMin, customMax } = story.rules;
  if (open > 0 && (customPoints < open * customMin || customPoints > open * customMax)) {
    warning(
      where.at('rules'),
      `A character made by hand shares CUSTOM_POINTS (${customPoints}) among ${open} group${open === 1 ? '' : 's'}, each given from ${customMin} to ${customMax}: that allows ${open * customMin} to ${open * customMax} points in all, so ${customPoints} cannot be shared out exactly. Change CUSTOM_POINTS, CUSTOM_MIN or CUSTOM_MAX in RULES.`,
    );
  }

  return out.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
}
