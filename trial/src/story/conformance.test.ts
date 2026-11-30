// Conformance tests for the story language: an independent, black-box check
// that what src/story/ builds is what docs/STORY-FORMAT.md, src/contracts.ts
// and the final rules say. They were written from the documents alone, before
// the implementation was read, and use only the public API: parseStory,
// validateStory, loadStoryDir, storyStats, formatStats and the lint-story
// script. Every story a test needs is written here in the script format and
// compiled, so a failure always comes with the script that caused it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { Diagnostic, Expr, NodeDef, Op, OptionDef, Story } from '../contracts.ts';
import { loadStoryDir } from './load.ts';
import { BORROWED_TERMS } from './originality.ts';
import { parseStory } from './parse.ts';
import { formatStats, storyStats } from './stats.ts';
import { validateStory } from './validate.ts';

// ---------------------------------------------------------------- writing scripts

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const FIXTURES = path.join(HERE, 'fixtures');
const FILE_NAME = 'conf.docket';

/**
 * A script fragment written inline: the common indentation of the test file is
 * taken off, so that what is left is indented exactly as the format wants.
 * Raw, so that `\"` reaches the parser as the two characters the writer types.
 */
function d(strings: TemplateStringsArray, ...values: unknown[]): string {
  let text = '';
  strings.raw.forEach((part, i) => {
    text += part + (i < values.length ? String(values[i]) : '');
  });
  const lines = text.split('\n');
  if (lines[0]?.trim() === '') lines.shift();
  if (lines.length > 0 && lines[lines.length - 1]?.trim() === '') lines.pop();
  const depth = (line: string): number => line.length - line.trimStart().length;
  const used = lines.filter((line) => line.trim() !== '').map(depth);
  const cut = used.length > 0 ? Math.min(...used) : 0;
  return lines.map((line) => line.slice(Math.min(cut, depth(line)))).join('\n');
}

/** One level deeper: a node's body under its header, a location's lines under its own. */
function indent(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.trim() === '' ? '' : `  ${line}`))
    .join('\n');
}

/** Declarations every test story has, so that a test only writes what it is about. */
const BASE = d`
  GROUP head "The Head"
    ABOUT: What thinks.

  VOICE reason "Reason" IN head
    ABOUT: Adds things up.

  VOICE pride "Pride" IN head
    ABOUT: Knows your rank.

  VOICE watcher "The Watcher" IN head LOCKED UNROLLED
    ABOUT: Says who is looking.

  METER breath "Breath" BASE 2 VOICE reason
    ABOUT: How much air is left.

  COUNTER defiance "Defiance" CONDUCT
    ABOUT: How often he said no.

  COUNTER rank "Rank" HABIT
    ABOUT: Times he said who he was.

  COUNTER visits
    ABOUT: Bookkeeping.

  ITEM apple "An apple"
    ABOUT: Bought yesterday.

  IDEA joke "A Joke"
    PROMPT: Suppose it is a joke.
    RESULT: It is not a joke.

  CHARACTER clerk "The Clerk"
    ROLE: Information

  TASK errand "Find the office"
    ABOUT: Somebody must know.

  ENDING out "Out"
    ABOUT: He left.

  CHAPTER one "The Corridor"
    NUMBER: 1
    MONTH: 1
    DATE: A Sunday morning
`;

interface Parts {
  /** A RULES block, put first. */
  rules?: string;
  /** More declarations, at the left margin. */
  decl?: string;
  /** The RATINGS of the one BUILD (it must rate every voice a test adds). */
  ratings?: string;
  /** The START line; '' leaves it out. */
  start?: string;
  /** More lines of the location t.hall. */
  hall?: string;
  /** How the starting node finishes, after the lines every test story begins with (PRELUDE). */
  begin?: string;
  /** The body of t.bench, the node the hall's one spot opens: where most tests put what they are about. */
  bench?: string;
  /** More text at the left margin, after everything else. */
  more?: string;
}

/**
 * How every test story begins. The checker warns about anything declared and
 * never used (an item nobody gives, a chapter nothing begins), so the base
 * story uses all it declares: here, and in the node t.last.
 */
const PRELUDE = '> chapter one\n> move t.hall\n> give apple\n> offer joke\n> task errand';

/** An end for the starting node that sets the two flags the tests like to read, so that reading them is not itself a mistake. */
const SETS = '> set dark\n> set lit\nEXIT';

/** A small complete story. With no parts given it has no problems of any kind. */
function script(p: Parts = {}): string {
  const out: string[] = [];
  if (p.rules) out.push(p.rules, '');
  out.push(BASE, '');
  if (p.decl) out.push(p.decl, '');
  out.push('BUILD plain "Plain"', '  ABOUT: Nothing special.', `  RATINGS: ${p.ratings ?? 'reason 3, pride 3, watcher 0'}`, '');
  out.push(p.start ?? 'START -> t.begin', '');
  out.push('LOCATION t.hall "The hall"', '  ART hall', '  ABOUT: A hall with a bench.', '  SPOT bench "A bench" -> t.bench', '  SPOT door "The man at the door" AS clerk -> t.last');
  if (p.hall) out.push(indent(p.hall));
  out.push('', 'NODE t.begin', indent(`${PRELUDE}\n${p.begin ?? 'EXIT'}`));
  out.push('', 'NODE t.last', '  CLERK: Good day.', '  END out');
  out.push('', 'NODE t.bench', indent(p.bench ?? 'NARRATOR: A bench.\nEXIT'), '');
  if (p.more) out.push(p.more, '');
  return out.join('\n');
}

// ---------------------------------------------------------------- reading results

function must<T>(value: T | null | undefined, what = 'value'): T {
  assert.ok(value !== null && value !== undefined, `${what} is missing`);
  return value;
}

/** Compares as JSON, so that a property left out and one set to undefined count as the same thing. */
function same(actual: unknown, expected: unknown, message?: string): void {
  assert.deepEqual(JSON.parse(JSON.stringify(actual ?? null)), JSON.parse(JSON.stringify(expected ?? null)), message);
}

const errorsIn = (found: readonly Diagnostic[]): Diagnostic[] => found.filter((x) => x.severity === 'error');
const warningsIn = (found: readonly Diagnostic[]): Diagnostic[] => found.filter((x) => x.severity === 'warning');
const show = (found: readonly Diagnostic[]): string[] => found.map((x) => `${x.severity} ${x.file}:${x.line} ${x.message}`);

function parse(text: string, name = FILE_NAME): { story: Story | null; diagnostics: Diagnostic[] } {
  return parseStory([{ name, text }]);
}

/** Compiles a script that is supposed to compile. */
function compile(text: string): Story {
  const { story, diagnostics } = parse(text);
  assert.deepEqual(show(errorsIn(diagnostics)), [], 'the script should compile without errors');
  return must(story, 'the story');
}

/** Everything the checker says about a script: the parser's findings, then the validator's when there is a story to validate. */
function lint(text: string, env: Parameters<typeof validateStory>[1] = {}, strict = false): Diagnostic[] {
  const { story, diagnostics } = parse(text);
  return story ? [...diagnostics, ...validateStory(story, env, { strict })] : diagnostics;
}

/** 1-based number of the first line that contains the words. */
function lineOf(text: string, needle: string): number {
  const at = text.split('\n').findIndex((line) => line.includes(needle));
  assert.ok(at >= 0, `test bug: "${needle}" is not in the script`);
  return at + 1;
}

/** The script has no errors (warnings are allowed). */
function accepts(text: string, env: Parameters<typeof validateStory>[1] = {}): void {
  assert.deepEqual(show(errorsIn(lint(text, env))), [], 'expected no errors');
}

/**
 * The script is refused. With `where`, some error must be reported on the line
 * containing those words (or, given two, between the two lines); with
 * `message`, that error must say so.
 */
function refuses(text: string, where?: string | readonly [string, string], message?: RegExp): Diagnostic[] {
  const errors = errorsIn(lint(text));
  assert.ok(errors.length > 0, 'expected an error and found none');
  let hits = errors;
  if (where !== undefined) {
    const from = lineOf(text, typeof where === 'string' ? where : where[0]);
    const to = typeof where === 'string' ? from : lineOf(text, where[1]);
    hits = errors.filter((x) => x.file === FILE_NAME && x.line >= from && x.line <= to);
    assert.ok(hits.length > 0, `expected an error on lines ${from} to ${to}; found only:\n${show(errors).join('\n')}`);
  }
  if (message) assert.ok(hits.some((x) => message.test(x.message)), `expected an error matching ${message}; found:\n${show(hits).join('\n')}`);
  return hits;
}

/** A body for t.bench that the checker must refuse somewhere inside that node. */
function refusesBench(bench: string, message?: RegExp, more: Parts = {}): void {
  const text = script({ begin: SETS, ...more, bench });
  const errors = errorsIn(lint(text));
  const from = lineOf(text, 'NODE t.bench');
  const hits = errors.filter((x) => x.file === FILE_NAME && x.line >= from);
  assert.ok(hits.length > 0, `expected an error in t.bench; found:\n${show(errors).join('\n') || '(nothing)'}\n--- body ---\n${bench}`);
  if (message) assert.ok(hits.some((x) => message.test(x.message)), `expected an error matching ${message}; found:\n${show(hits).join('\n')}`);
}

/** A body for t.bench that the checker must let through. */
function acceptsBench(bench: string, more: Parts = {}): Story {
  const text = script({ begin: SETS, ...more, bench });
  assert.deepEqual(show(errorsIn(lint(text))), [], `expected no errors for the body:\n${bench}`);
  return must(parse(text).story);
}

function benchOf(story: Story): NodeDef {
  return must(story.nodes['t.bench'], 'node t.bench');
}

function opsOf<K extends Op['op']>(node: NodeDef, kind: K): Extract<Op, { op: K }>[] {
  return node.ops.filter((op): op is Extract<Op, { op: K }> => op.op === kind);
}

/** Every option of a node, in the order the choice ops come. */
function optionsOf(node: NodeDef): OptionDef[] {
  return opsOf(node, 'choice').flatMap((op) => [...op.options]);
}

function optionCalled(node: NodeDef, label: string): OptionDef {
  return must(
    optionsOf(node).find((o) => o.label === label),
    `the option "${label}"`,
  );
}

/** "Every stored index is a real op." */
function assertRealIndexes(node: NodeDef): void {
  const real = (index: number | undefined, what: string): void => {
    assert.ok(typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < node.ops.length, `${node.id}: ${what} is ${String(index)}, and the node has ${node.ops.length} ops`);
  };
  node.ops.forEach((op, at) => {
    if (op.op === 'jf' || op.op === 'jmp') real(op.to, `${op.op} at ${at}`);
    if (op.op === 'roll') {
      real(op.pass, `roll at ${at}: pass`);
      real(op.fail, `roll at ${at}: fail`);
    }
    if (op.op === 'choice') {
      real(op.next, `choice at ${at}: next`);
      for (const option of op.options) {
        if (option.check) {
          real(option.pass, `${option.key}: pass`);
          real(option.fail, `${option.key}: fail`);
          assert.equal(option.to, undefined, `${option.key}: a check option has no "to"`);
        } else {
          real(option.to, `${option.key}: to`);
          assert.equal(option.pass, undefined, `${option.key}: a plain option has no "pass"`);
          assert.equal(option.fail, undefined, `${option.key}: a plain option has no "fail"`);
        }
      }
    }
  });
}

interface World {
  flags?: readonly string[];
  /** Values of voices, meters, counters and the engine's numbers; 0 when not given. */
  nums?: Readonly<Record<string, number>>;
  /** Labels of the options to pick, in order. */
  picks?: readonly string[];
  /** Outcomes of the checks, in order: true passes. */
  rolls?: readonly boolean[];
}

/**
 * Runs a node's ops the way the contract says an engine must, far enough to
 * see what the compiler meant: which lines are reached and how the node is
 * left. It tests the shape of the compiled node by its meaning, not by
 * counting indexes. `end` is 'exit', 'return', 'goto:<node>', 'end:<ending>',
 * 'choice' (waiting, with no pick left) or 'off' (ran past the last op, which
 * a compiled node must never do).
 */
function play(node: NodeDef, world: World = {}): { said: string[]; end: string } {
  const flags = new Set(world.flags ?? []);
  const nums: Record<string, number> = { ...(world.nums ?? {}) };
  const picks = [...(world.picks ?? [])];
  const rolls = [...(world.rolls ?? [])];
  const chosen = new Set<string>();
  const said: string[] = [];
  const value = (e: Expr): number | boolean => {
    switch (e.k) {
      case 'flag':
        return flags.has(e.id);
      case 'num':
        return e.v;
      case 'var':
        return nums[e.id] ?? 0;
      case 'not':
        return !truthy(e.e);
      case 'and':
        return truthy(e.a) && truthy(e.b);
      case 'or':
        return truthy(e.a) || truthy(e.b);
      case 'cmp': {
        const a = Number(value(e.a));
        const b = Number(value(e.b));
        return e.op === '<' ? a < b : e.op === '<=' ? a <= b : e.op === '>' ? a > b : e.op === '>=' ? a >= b : e.op === '==' ? a === b : a !== b;
      }
      case 'call':
        return flags.has(`${e.fn}(${e.arg})`);
    }
  };
  const truthy = (e: Expr): boolean => {
    const v = value(e);
    return typeof v === 'number' ? v > 0 : v;
  };
  const outcome = (): boolean => must(rolls.shift(), 'an outcome for the check (test bug: give more rolls)');
  let pc = 0;
  for (let steps = 0; steps < 5000; steps++) {
    const op = node.ops[pc];
    if (!op) return { said, end: 'off' };
    switch (op.op) {
      case 'line': {
        const rating = op.gate ? (nums[op.gate.voice] ?? 0) : 0;
        if (!op.gate || (op.gate.below ? rating < op.gate.threshold : rating >= op.gate.threshold)) said.push(op.text);
        pc++;
        break;
      }
      case 'fx':
        if (op.fx.fx === 'set') flags.add(op.fx.flag);
        if (op.fx.fx === 'unset') flags.delete(op.fx.flag);
        if (op.fx.fx === 'add') nums[op.fx.counter] = Math.max(0, (nums[op.fx.counter] ?? 0) + op.fx.n);
        pc++;
        break;
      case 'jf':
        pc = truthy(op.cond) ? pc + 1 : op.to;
        break;
      case 'jmp':
        pc = op.to;
        break;
      case 'choice': {
        const open = op.options.filter((o) => (!o.cond || truthy(o.cond)) && !(o.once && chosen.has(o.key)));
        if (open.length === 0) {
          pc = op.next;
          break;
        }
        const want = picks.shift();
        if (want === undefined) return { said, end: 'choice' };
        const picked = must(
          open.find((o) => o.label === want),
          `"${want}" among the options on offer (${open.map((o) => o.label).join(' | ')})`,
        );
        chosen.add(picked.key);
        pc = picked.check ? must(outcome() ? picked.pass : picked.fail, 'pass/fail index') : must(picked.to, 'to index');
        break;
      }
      case 'roll':
        pc = outcome() ? op.pass : op.fail;
        break;
      case 'goto':
        return { said, end: `goto:${op.node}` };
      case 'exit':
        return { said, end: 'exit' };
      case 'return':
        return { said, end: 'return' };
      case 'end':
        return { said, end: `end:${op.ending}` };
    }
  }
  return { said, end: 'runaway' };
}

const flag = (id: string): Expr => ({ k: 'flag', id });
const not = (e: Expr): Expr => ({ k: 'not', e });

// ---------------------------------------------------------------- temporary folders

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'docket-conformance-'));
  tempDirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

// ================================================================ the basics

test('basics: the base story of these tests has no problems at all, and neither has the fixture', async () => {
  const text = script();
  const { story, diagnostics } = parse(text);
  assert.deepEqual(show(diagnostics), []);
  assert.deepEqual(show(validateStory(must(story), {}, { strict: true })), []);
  assert.equal(must(story).start, 't.begin');

  const fixture = parseStory(await loadStoryDir(FIXTURES));
  assert.deepEqual(show(errorsIn(fixture.diagnostics)), []);
  assert.deepEqual(show(errorsIn(validateStory(must(fixture.story), {}, { strict: true }))), []);
});

test('basics: a script with an error gives no story, and the error names its file and line', () => {
  const second = d`
    // a second file
    NODE t.other
      NOBODY: Hello.
      EXIT
  `;
  const { story, diagnostics } = parseStory([
    { name: 'a.docket', text: script() },
    { name: 'b.docket', text: second },
  ]);
  assert.equal(story, null);
  const errors = errorsIn(diagnostics);
  assert.ok(
    errors.some((x) => x.file === 'b.docket' && x.line === 3),
    show(errors).join('\n'),
  );
  assert.ok(!errors.some((x) => x.file === 'a.docket'), 'the sound file is not blamed');
});

test('basics: a tab character anywhere is an error', () => {
  refuses(script({ bench: 'NARRATOR: One.\n\tNARRATOR: Tabbed.\nEXIT' }), 'Tabbed');
  refuses(script({ bench: 'NARRATOR: A tab\tin the text.\nEXIT' }), 'in the text');
});

test('basics: indentation is exactly two spaces a level', () => {
  const good = script();
  refuses(good.replace('  NARRATOR: A bench.', '   NARRATOR: A bench.'), 'A bench.');
  refuses(good.replace('  NARRATOR: A bench.', ' NARRATOR: A bench.'), 'A bench.');
  refuses(good.replace('  NARRATOR: A bench.', '    NARRATOR: A bench.'), 'A bench.');
  refuses(good.replace('  ABOUT: What thinks.', '      ABOUT: What thinks.'), 'What thinks.');
});

test('basics: a comment is a whole line; // after other content is part of the text', () => {
  const story = acceptsBench(d`
    // at the depth of the body
    NARRATOR: One. // not a comment
    CHOICE
      // between options
      * "Go."
        // inside a body
        EXIT
  `);
  const lines = opsOf(benchOf(story), 'line');
  assert.equal(lines.length, 1);
  assert.equal(must(lines[0]).text, 'One. // not a comment');
});

test('basics: blank lines and comments mean nothing, to the story or to its version', () => {
  const plain = script();
  const spaced = `// a heading\n\n\n${plain.replaceAll('\n', '\n\n')}\n// the end\n`;
  const a = compile(plain);
  const b = compile(spaced);
  assert.equal(a.version, b.version);
  assert.deepEqual(Object.keys(a.nodes), Object.keys(b.nodes));
  same(benchOf(a).ops, benchOf(b).ops);
});

test('basics: ids are lowercase letters, digits and underscores, starting with a letter', () => {
  accepts(script({ decl: 'COUNTER a2_b\n  ABOUT: Fine.' }));
  for (const bad of ['Tally', '2fast', 'my-tally', '_tally', 'tälly']) {
    refuses(script({ decl: `COUNTER ${bad}\n  ABOUT: Not an id.` }), `COUNTER ${bad}`);
  }
});

test('basics: nodes and locations have two-part ids, everything else one part, and there is no shorthand', () => {
  refuses(script({ more: 'NODE lonely\n  EXIT' }), 'NODE lonely');
  refuses(script({ more: 'NODE t.a.b\n  EXIT' }), 'NODE t.a.b');
  refuses(script({ more: 'LOCATION yard "Yard"\n  ART yard\n  ABOUT: A yard.\n  WAY door "In" -> t.hall' }), 'LOCATION yard');
  refuses(script({ decl: 'ITEM a.b "A thing"\n  ABOUT: Two parts.' }), 'ITEM a.b');
  // Inside t.begin, "bench" does not mean t.bench.
  refuses(script({ begin: '-> bench' }), '-> bench');
});

test('basics: declaring the same id twice is an error, whatever kind the two are and whichever file they are in', () => {
  refuses(script({ decl: 'COUNTER visits\n  ABOUT: Again.' }), ['COUNTER visits', 'Again.']);
  refuses(script({ decl: 'COUNTER reason "Reason" CONDUCT\n  ABOUT: Clashes with the voice.' }), ['COUNTER reason', 'Clashes']);
  refuses(script({ decl: 'CHARACTER pride "Pride"\n  ROLE: Clashes with the voice' }), ['CHARACTER pride', 'Clashes']);
  refuses(script({ decl: 'METER defiance "Defiance" BASE 2\n  ABOUT: Clashes with the counter.' }), ['METER defiance', 'Clashes']);
  refuses(script({ decl: 'GROUP clerk "Clerks"\n  ABOUT: Clashes with the character.' }), ['GROUP clerk', 'Clashes']);
  refuses(script({ decl: 'ITEM apple "Another apple"\n  ABOUT: Twice.' }), ['ITEM apple "Another', 'Twice.']);
  // The format does not say whether two different kinds of thing may share an
  // id. As built: voices, groups, meters, counters and characters share one set
  // of names (they meet as speakers and in conditions); the other kinds are
  // always told apart by where they are written, and may share.
  accepts(script({ decl: 'TASK apple "See to the apple"\n  ABOUT: An item and a task of one name.', bench: '> task apple\nIF has(apple) and task(apple)\n  NARRATOR: Both.\nEXIT' }));
  refuses(script({ more: 'NODE t.bench\n  EXIT' }));
  refuses(script({ more: 'LOCATION t.hall "Another hall"\n  ART hall\n  ABOUT: Twice.\n  SPOT bench "A bench" -> t.bench' }));

  const twice = parseStory([
    { name: 'a.docket', text: script() },
    { name: 'b.docket', text: 'ITEM apple "Another apple"\n  ABOUT: Declared in two files.\n' },
  ]);
  assert.equal(twice.story, null);
  assert.ok(errorsIn(twice.diagnostics).length > 0);
});

test('basics: everything is global: files may refer to each other, and tables keep the order of declaration', () => {
  const first = script({ decl: 'TASK zeta "Zeta"\n  ABOUT: Declared in the first file.', bench: '-> t.other' });
  const second = d`
    TASK alpha "Alpha"
      ABOUT: Declared in the second file.

    NODE t.other
      > task zeta
      > task alpha
      -> t.begin
  `;
  const forwards = parseStory([
    { name: 'a.docket', text: first },
    { name: 'b.docket', text: second },
  ]);
  assert.deepEqual(show(errorsIn(forwards.diagnostics)), []);
  assert.deepEqual(Object.keys(must(forwards.story).tasks), ['errand', 'zeta', 'alpha']);
  assert.deepEqual(Object.keys(must(forwards.story).nodes), ['t.begin', 't.last', 't.bench', 't.other']);

  const backwards = parseStory([
    { name: 'b.docket', text: second },
    { name: 'a.docket', text: first },
  ]);
  assert.deepEqual(show(errorsIn(backwards.diagnostics)), []);
  assert.deepEqual(Object.keys(must(backwards.story).tasks), ['alpha', 'errand', 'zeta']);
  assert.deepEqual(Object.keys(must(backwards.story).nodes), ['t.other', 't.begin', 't.last', 't.bench']);
  assert.equal(must(must(backwards.story).nodes['t.other']).source.file, 'b.docket');
  assert.equal(must(must(backwards.story).nodes['t.other']).source.line, 4);
});

test('basics: loadStoryDir reads the .docket files of a folder, and only those, in file-name order', async () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, 'b.docket'), 'second\n');
  writeFileSync(path.join(dir, 'a.docket'), 'first\n');
  writeFileSync(path.join(dir, 'c.docket'), 'third\n');
  writeFileSync(path.join(dir, 'notes.txt'), 'not a script\n');
  writeFileSync(path.join(dir, 'a.docket.bak'), 'not a script either\n');
  mkdirSync(path.join(dir, 'z.docket'));
  const files = await loadStoryDir(dir);
  assert.deepEqual(
    files.map((f) => f.name),
    ['a.docket', 'b.docket', 'c.docket'],
  );
  assert.deepEqual(
    files.map((f) => f.text),
    ['first\n', 'second\n', 'third\n'],
  );
});

test('basics: RULES and START are written once', () => {
  refuses(script({ rules: 'RULES\n  MAX_RATING: 6\n\nRULES\n  PENCIL_SLOTS: 2' }));
  refuses(script({ decl: 'START -> t.bench' }));
  refuses(script({ start: '' }));
  refuses(script({ start: 'START -> t.nowhere' }), 'START -> t.nowhere');
});

// ================================================================ text

test('text: dashes, ellipses, quotation marks and apostrophes are converted in a line; asterisks are left as typed', () => {
  const story = acceptsBench(d`
    NARRATOR: He said "wait" -- and then... nothing. It's *late*, isn't it?
    EXIT
  `);
  assert.equal(must(opsOf(benchOf(story), 'line')[0]).text, 'He said “wait” — and then… nothing. It’s *late*, isn’t it?');
});

test('text: the same conversions apply to labels, check titles and modifier reasons', () => {
  const story = acceptsBench(d`
    ROLL reason 3 "Don't fall..."
      MOD +1 IF dark "He's \"dressed\" -- barely"
      PASS
        NARRATOR: Up.
      FAIL
        NARRATOR: Down.
    CHOICE
      * "It's \"nothing\" -- really..."
        EXIT
      * [Don't look -- not yet.]
        EXIT
      * CHECK pride 3 "I'm *somebody*."
        PASS
          EXIT
        FAIL
          EXIT
  `);
  const node = benchOf(story);
  const roll = must(opsOf(node, 'roll')[0]);
  assert.equal(roll.check.title, 'Don’t fall…');
  assert.equal(must(roll.check.mods[0]).reason, 'He’s “dressed” — barely');
  const [said, done, check] = optionsOf(node);
  assert.equal(must(said).label, 'It’s “nothing” — really…');
  assert.equal(must(done).label, 'Don’t look — not yet.');
  assert.equal(must(check).label, 'I’m *somebody*.');
  assert.equal(must(must(check).check).title, 'I’m *somebody*.');
});

test('text: names and descriptions of everything declared are converted too', () => {
  const story = compile(
    script({
      decl: d`
        GROUP attic "The \"Attic\""
          ABOUT: It's upstairs -- or so they say...

        ITEM pen "K.'s pen"
          ABOUT: It's "his".

        CHARACTER usher "The \"Usher\""
          ROLE: It's his door

        TASK chore "Don't forget"
          ABOUT: He'd promised...

        ENDING stay "He Didn't Leave"
          ABOUT: It's over -- for now.

        CHAPTER two "It's Later"
          NUMBER: 2
          MONTH: 2
          DATE: K.'s second Sunday -- early
      `,
      hall: d`
        SPOT lamp "The clerk's lamp" -> t.bench
        WAY door "The \"other\" door" -> t.room
      `,
      more: d`
        LOCATION t.room "K.'s room"
          ART room
          ABOUT: It's his -- for now...
          WAY door "Back" -> t.hall
      `,
    }),
  );
  assert.equal(must(story.groups['attic']).name, 'The “Attic”');
  assert.equal(must(story.groups['attic']).about, 'It’s upstairs — or so they say…');
  assert.equal(must(story.items['pen']).name, 'K.’s pen');
  assert.equal(must(story.items['pen']).about, 'It’s “his”.');
  assert.equal(must(story.characters['usher']).name, 'The “Usher”');
  assert.equal(must(story.characters['usher']).role, 'It’s his door');
  assert.equal(must(story.tasks['chore']).name, 'Don’t forget');
  assert.equal(must(story.tasks['chore']).about, 'He’d promised…');
  assert.equal(must(story.endings['stay']).name, 'He Didn’t Leave');
  assert.equal(must(story.endings['stay']).about, 'It’s over — for now.');
  assert.equal(must(story.chapters['two']).name, 'It’s Later');
  assert.equal(must(story.chapters['two']).date, 'K.’s second Sunday — early');
  const hall = must(story.locations['t.hall']);
  assert.equal(must(hall.spots[2]).label, 'The clerk’s lamp');
  assert.equal(must(hall.ways[0]).label, 'The “other” door');
  assert.equal(must(story.locations['t.room']).name, 'K.’s room');
  assert.equal(must(story.locations['t.room']).about, 'It’s his — for now…');
});

test("text: a COINCIDENCE's TEXT and an IDEA's PROMPT, RESULT and ENTRY are converted as well", () => {
  const story = compile(
    script({
      decl: d`
        IDEA plan "The Plan -- Revised"
          PROMPT: He'd write it all... someday.
          RESULT: It's done -- "done".
          ENTRY: The accused's "plan" was filed -- late.

        COINCIDENCE
          TEXT: A clerk's door opened -- "wrongly" -- and closed... *quietly*.
      `,
    }),
  );
  const plan = must(story.ideas['plan']);
  assert.equal(plan.name, 'The Plan — Revised');
  assert.equal(plan.prompt, 'He’d write it all… someday.');
  assert.equal(plan.result, 'It’s done — “done”.');
  assert.equal(plan.entry, 'The accused’s “plan” was filed — late.');
  assert.equal(must(story.coincidences[0]).text, 'A clerk’s door opened — “wrongly” — and closed… *quietly*.');
});

// ================================================================ what a node compiles to

test('compile: NARRATOR, K and FILE are built in; other speakers are a character or a voice', () => {
  const story = acceptsBench(d`
    NARRATOR: One.
    K: Two.
    FILE: The accused said three.
    CLERK: Four.
    REASON: Five.
    WATCHER: Six.
    EXIT
  `);
  same(
    opsOf(benchOf(story), 'line').map((op) => op.who),
    [{ kind: 'narrator' }, { kind: 'k' }, { kind: 'file' }, { kind: 'character', id: 'clerk' }, { kind: 'voice', id: 'reason' }, { kind: 'voice', id: 'watcher' }],
  );
});

test('compile: [n] gates a line at n or more, [<n] below n, and a line with no gate has none', () => {
  const story = acceptsBench(d`
    REASON [5]: Strong.
    REASON [<3]: Weak.
    REASON: Always.
    WATCHER [1]: An unrolled voice may still be gated.
    EXIT
  `);
  const lines = opsOf(benchOf(story), 'line');
  same(must(lines[0]).gate, { voice: 'reason', threshold: 5, below: false });
  same(must(lines[1]).gate, { voice: 'reason', threshold: 3, below: true });
  assert.equal(must(lines[2]).gate, undefined);
  same(must(lines[3]).gate, { voice: 'watcher', threshold: 1, below: false });
  // The boundary: 5 shows the first, 3 does not show the second.
  assert.deepEqual(play(benchOf(story), { nums: { reason: 5, watcher: 1 } }).said, ['Strong.', 'Always.', 'An unrolled voice may still be gated.']);
  assert.deepEqual(play(benchOf(story), { nums: { reason: 4 } }).said, ['Always.']);
  assert.deepEqual(play(benchOf(story), { nums: { reason: 3 } }).said, ['Always.']);
  assert.deepEqual(play(benchOf(story), { nums: { reason: 2 } }).said, ['Weak.', 'Always.']);
});

test('compile: every kind of effect line becomes the effect the contract describes, in order', () => {
  const story = acceptsBench(d`
    > set dark
    > unset dark
    > add defiance 2
    > add defiance -1
    > hurt breath 1
    > heal breath 2
    > point 1
    > give apple
    > take apple
    > offer joke
    > faircopy
    > task errand
    > done errand
    > raise reason 1
    > raise pride -1
    > move t.hall
    > chapter one
    > sound lamp
    EXIT
  `);
  same(
    opsOf(benchOf(story), 'fx').map((op) => op.fx),
    [
      { fx: 'set', flag: 'dark' },
      { fx: 'unset', flag: 'dark' },
      { fx: 'add', counter: 'defiance', n: 2 },
      { fx: 'add', counter: 'defiance', n: -1 },
      { fx: 'hurt', meter: 'breath', n: 1 },
      { fx: 'heal', meter: 'breath', n: 2 },
      { fx: 'point', n: 1 },
      { fx: 'give', item: 'apple' },
      { fx: 'take', item: 'apple' },
      { fx: 'offer', idea: 'joke' },
      { fx: 'faircopy' },
      { fx: 'task', task: 'errand' },
      { fx: 'done', task: 'errand' },
      { fx: 'raise', voice: 'reason', n: 1 },
      { fx: 'raise', voice: 'pride', n: -1 },
      { fx: 'move', location: 't.hall' },
      { fx: 'chapter', chapter: 'one' },
      { fx: 'sound', cue: 'lamp' },
    ],
  );
  assert.deepEqual(
    benchOf(story).ops.map((op) => op.op),
    [...Array<string>(18).fill('fx'), 'exit'],
  );
});

test('compile: conditions name flags, voices, meters, counters, the six engine numbers and the six questions', () => {
  const conditions: [string, Expr][] = [
    ['dark', flag('dark')],
    ['!dark', not(flag('dark'))],
    ['dark and lit', { k: 'and', a: flag('dark'), b: flag('lit') }],
    ['dark or lit', { k: 'or', a: flag('dark'), b: flag('lit') }],
    ['reason >= 5', { k: 'cmp', op: '>=', a: { k: 'var', kind: 'voice', id: 'reason' }, b: { k: 'num', v: 5 } }],
    ['breath <= 1', { k: 'cmp', op: '<=', a: { k: 'var', kind: 'meter', id: 'breath' }, b: { k: 'num', v: 1 } }],
    ['defiance > 2', { k: 'cmp', op: '>', a: { k: 'var', kind: 'counter', id: 'defiance' }, b: { k: 'num', v: 2 } }],
    ['visits < 4', { k: 'cmp', op: '<', a: { k: 'var', kind: 'counter', id: 'visits' }, b: { k: 'num', v: 4 } }],
    ['leaves == 12', { k: 'cmp', op: '==', a: { k: 'var', kind: 'special', id: 'leaves' }, b: { k: 'num', v: 12 } }],
    ['stage != 3', { k: 'cmp', op: '!=', a: { k: 'var', kind: 'special', id: 'stage' }, b: { k: 'num', v: 3 } }],
    ['doors_tried >= 1', { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'doors_tried' }, b: { k: 'num', v: 1 } }],
    ['doors_untried >= 3', { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'doors_untried' }, b: { k: 'num', v: 3 } }],
    ['month >= 8', { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'month' }, b: { k: 'num', v: 8 } }],
    ['inked >= 2', { k: 'cmp', op: '>=', a: { k: 'var', kind: 'special', id: 'inked' }, b: { k: 'num', v: 2 } }],
    ['reason > pride', { k: 'cmp', op: '>', a: { k: 'var', kind: 'voice', id: 'reason' }, b: { k: 'var', kind: 'voice', id: 'pride' } }],
    ['before_out', flag('before_out')],
    ['seen(t.begin)', { k: 'call', fn: 'seen', arg: 't.begin' }],
    ['has(apple)', { k: 'call', fn: 'has', arg: 'apple' }],
    ['idea(joke)', { k: 'call', fn: 'idea', arg: 'joke' }],
    ['mulling(joke)', { k: 'call', fn: 'mulling', arg: 'joke' }],
    ['task(errand)', { k: 'call', fn: 'task', arg: 'errand' }],
    ['done(errand)', { k: 'call', fn: 'done', arg: 'errand' }],
    // In a boolean position a number stands for "above zero": it stays the number.
    ['defiance', { k: 'var', kind: 'counter', id: 'defiance' }],
    ['!breath', not({ k: 'var', kind: 'meter', id: 'breath' })],
    ['inked', { k: 'var', kind: 'special', id: 'inked' }],
  ];
  const body = `${conditions.map(([source], i) => `IF ${source}\n  NARRATOR: Line ${i}.`).join('\n')}\nEXIT`;
  const story = acceptsBench(body);
  const compiled = opsOf(benchOf(story), 'jf').map((op) => op.cond);
  assert.equal(compiled.length, conditions.length);
  conditions.forEach(([source, expected], i) => same(compiled[i], expected, `IF ${source}`));
});

test('compile: "!" binds tightest, then comparisons, then "and", then "or"; brackets override', () => {
  const a = flag('dark');
  const b = flag('lit');
  const c: Expr = { k: 'cmp', op: '>', a: { k: 'var', kind: 'counter', id: 'defiance' }, b: { k: 'num', v: 2 } };
  const conditions: [string, Expr][] = [
    ['dark or lit and defiance > 2', { k: 'or', a, b: { k: 'and', a: b, b: c } }],
    ['dark and lit or defiance > 2', { k: 'or', a: { k: 'and', a, b }, b: c }],
    ['(dark or lit) and defiance > 2', { k: 'and', a: { k: 'or', a, b }, b: c }],
    ['!dark and lit', { k: 'and', a: not(a), b }],
    ['!(dark and lit)', not({ k: 'and', a, b })],
    ['!dark or !lit', { k: 'or', a: not(a), b: not(b) }],
    ['!seen(t.begin) and !has(apple)', { k: 'and', a: not({ k: 'call', fn: 'seen', arg: 't.begin' }), b: not({ k: 'call', fn: 'has', arg: 'apple' }) }],
  ];
  const body = `${conditions.map(([source], i) => `IF ${source}\n  NARRATOR: Line ${i}.`).join('\n')}\nEXIT`;
  const compiled = opsOf(benchOf(acceptsBench(body)), 'jf').map((op) => op.cond);
  conditions.forEach(([source, expected], i) => same(compiled[i], expected, `IF ${source}`));
});

test('compile: IF, ELIF and ELSE take the first branch that holds and then carry on after the block', () => {
  const story = acceptsBench(d`
    NARRATOR: start
    IF dark
      NARRATOR: A
    ELIF lit
      NARRATOR: B
    ELSE
      NARRATOR: C
    NARRATOR: after
    EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  assert.equal(opsOf(node, 'jf').length, 2, 'one jf for the IF and one for the ELIF');
  assert.ok(opsOf(node, 'jmp').length >= 2, 'the first two branches jump over the rest');
  assert.deepEqual(play(node), { said: ['start', 'C', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark'] }), { said: ['start', 'A', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['lit'] }), { said: ['start', 'B', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark', 'lit'] }), { said: ['start', 'A', 'after'], end: 'exit' });
});

test('compile: an IF with no ELSE falls to the next line, unless the branch taken went somewhere else', () => {
  const story = acceptsBench(d`
    IF dark
      NARRATOR: A
      -> t.begin
    IF lit
      IF defiance >= 2
        NARRATOR: nested
        END out
      NARRATOR: B
    NARRATOR: after
    EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  assert.deepEqual(play(node), { said: ['after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark', 'lit'] }), { said: ['A'], end: 'goto:t.begin' });
  assert.deepEqual(play(node, { flags: ['lit'] }), { said: ['B', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['lit'], nums: { defiance: 2 } }), { said: ['nested'], end: 'end:out' });
  assert.deepEqual(play(node, { nums: { defiance: 2 } }), { said: ['after'], end: 'exit' });
});

test('compile: a CHOICE is one choice op; its options keep their words, and their bodies follow it', () => {
  const story = acceptsBench(d`
    NARRATOR: before
    CHOICE
      * "One." ONCE
        NARRATOR: one
        LOOP
      * [Two.] DOOR TAG rank IF dark
        NARRATOR: two
      * "Three."
        NARRATOR: three
        -> t.begin
    NARRATOR: after
    EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  assert.equal(opsOf(node, 'choice').length, 1);
  const at = node.ops.findIndex((op) => op.op === 'choice');
  const choice = must(opsOf(node, 'choice')[0]);
  same(
    choice.options.map((o) => ({ key: o.key, label: o.label, action: o.action, once: o.once, door: o.door, tag: o.tag ?? null, cond: o.cond ?? null })),
    [
      { key: 't.bench#o1', label: 'One.', action: false, once: true, door: false, tag: null, cond: null },
      { key: 't.bench#o2', label: 'Two.', action: true, once: false, door: true, tag: 'rank', cond: flag('dark') },
      { key: 't.bench#o3', label: 'Three.', action: false, once: false, door: false, tag: null, cond: null },
    ],
  );
  for (const option of choice.options) {
    const to = must(option.to);
    assert.ok(to > at && to < choice.next, `${option.key} starts between the choice op and what follows the block`);
    assert.equal(option.check, undefined);
    assert.equal(option.final ?? false, false);
  }
  same(node.ops[choice.next], { op: 'line', who: { kind: 'narrator' }, text: 'after' });
  // LOOP is a jump back to the choice op itself.
  assert.ok(opsOf(node, 'jmp').some((op) => op.to === at));

  assert.deepEqual(play(node, { picks: ['One.', 'Three.'] }), { said: ['before', 'one', 'three'], end: 'goto:t.begin' });
  assert.deepEqual(play(node, { picks: ['One.'] }), { said: ['before', 'one'], end: 'choice' });
  // A body that does not finish by going somewhere carries on after the whole block.
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Two.'] }), { said: ['before', 'two', 'after'], end: 'exit' });
  // The condition keeps the second option off the menu.
  assert.throws(() => play(node, { picks: ['Two.'] }));
});

test('compile: when no option is available at all the story carries on after the CHOICE', () => {
  const story = acceptsBench(d`
    CHOICE
      * "One." ONCE
        NARRATOR: one
        LOOP
      * "Two." IF dark
        NARRATOR: two
        LOOP
    NARRATOR: after
    EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  assert.deepEqual(play(node, { picks: ['One.'] }), { said: ['one', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Two.', 'One.', 'Two.'] }), { said: ['two', 'one', 'two'], end: 'choice' });
});

test('compile: LOOP goes to the nearest enclosing CHOICE, and options are numbered through the node', () => {
  const story = acceptsBench(d`
    CHOICE
      * "Outer one."
        CHOICE
          * "Inner one." ONCE
            NARRATOR: inner one
            LOOP
          * "Inner two."
            IF dark
              NARRATOR: dark
              LOOP
            NARRATOR: inner two
        NARRATOR: after inner
        LOOP
      * "Outer two."
        EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  assert.equal(opsOf(node, 'choice').length, 2);
  const outerAt = node.ops.findIndex((op) => op.op === 'choice' && op.options.some((o) => o.label === 'Outer one.'));
  const innerAt = node.ops.findIndex((op) => op.op === 'choice' && op.options.some((o) => o.label === 'Inner one.'));
  assert.ok(outerAt >= 0 && innerAt > outerAt);
  const jumps = opsOf(node, 'jmp').map((op) => op.to);
  assert.equal(jumps.filter((to) => to === innerAt).length, 2, 'two LOOPs go back to the inner choice');
  assert.equal(jumps.filter((to) => to === outerAt).length, 1, 'one LOOP goes back to the outer choice');

  assert.deepEqual(play(node, { picks: ['Outer one.', 'Inner one.', 'Inner two.', 'Outer two.'] }), { said: ['inner one', 'inner two', 'after inner'], end: 'exit' });
  // The LOOP inside the IF belongs to the inner choice, not the outer one.
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Outer one.', 'Inner two.', 'Inner one.'] }), { said: ['dark', 'inner one'], end: 'choice' });

  // Keys count the node's options from 1, in the order they are written.
  assert.deepEqual(
    ['Outer one.', 'Inner one.', 'Inner two.', 'Outer two.'].map((label) => optionCalled(node, label).key),
    ['t.bench#o1', 't.bench#o2', 't.bench#o3', 't.bench#o4'],
  );
});

test('compile: a CHECK option points at its PASS and FAIL bodies; both fall into its tail, and the tail to what follows the CHOICE', () => {
  const story = acceptsBench(d`
    NARRATOR: before
    CHOICE
      * CHECK reason 3 "Argue." TAG rank
        MOD +2 IF dark "It is dark"
        MOD -1 IF !lit "No lamp"
        PASS
          NARRATOR: passed
        FAIL
          NARRATOR: failed
          > hurt breath 1
        NARRATOR: tail
      * CHECK pride 9 [Stare.] FINAL DOOR IF dark
        PASS
          NARRATOR: stared
          LOOP
        FAIL
          NARRATOR: blinked
      * "Leave."
        EXIT
    NARRATOR: after
    EXIT
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  const argue = optionCalled(node, 'Argue.');
  same(argue.check, {
    key: 't.bench#c1',
    voice: 'reason',
    difficulty: 3,
    title: 'Argue.',
    mods: [
      { n: 2, cond: flag('dark'), reason: 'It is dark' },
      { n: -1, cond: not(flag('lit')), reason: 'No lamp' },
    ],
  });
  assert.equal(argue.key, 't.bench#o1');
  assert.equal(argue.action, false);
  assert.equal(argue.tag, 'rank');
  assert.equal(argue.final ?? false, false);
  assert.equal(argue.to, undefined);
  assert.notEqual(argue.pass, argue.fail);

  const stare = optionCalled(node, 'Stare.');
  same(stare.check, { key: 't.bench#c2', voice: 'pride', difficulty: 9, title: 'Stare.', mods: [] });
  assert.equal(stare.key, 't.bench#o2');
  assert.equal(stare.action, true);
  assert.equal(stare.final, true);
  assert.equal(stare.door, true);
  assert.equal(stare.once, false);
  same(stare.cond, flag('dark'));

  assert.deepEqual(play(node, { picks: ['Argue.'], rolls: [true] }), { said: ['before', 'passed', 'tail', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { picks: ['Argue.'], rolls: [false] }), { said: ['before', 'failed', 'tail', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Stare.'], rolls: [false] }), { said: ['before', 'blinked', 'after'], end: 'exit' });
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Stare.', 'Leave.'], rolls: [true] }), { said: ['before', 'stared'], end: 'exit' });
});

test('compile: a ROLL carries on after its block, and checks are numbered with CHECK options in document order', () => {
  const story = acceptsBench(d`
    ROLL reason 5 "Stay upright"
      MOD -2 IF dark "The lamps are down"
      PASS
        NARRATOR: up
      FAIL
        NARRATOR: down
        -> t.begin
    NARRATOR: after
    CHOICE
      * CHECK pride 1 "Bluff."
        PASS
          ROLL reason 2 "Keep it up"
            PASS
              NARRATOR: kept
            FAIL
              NARRATOR: dropped
          NARRATOR: after inner
        FAIL
          NARRATOR: no
      * CHECK reason 4 "Think."
        PASS
          EXIT
        FAIL
          EXIT
    ROLL pride 7 "Last"
      PASS
        EXIT
      FAIL
        END out
  `);
  const node = benchOf(story);
  assertRealIndexes(node);
  const rolls = opsOf(node, 'roll');
  const first = must(rolls.find((op) => op.check.title === 'Stay upright'));
  same(first.check, { key: 't.bench#c1', voice: 'reason', difficulty: 5, title: 'Stay upright', mods: [{ n: -2, cond: flag('dark'), reason: 'The lamps are down' }] });
  assert.equal(must(optionCalled(node, 'Bluff.').check).key, 't.bench#c2');
  assert.equal(must(rolls.find((op) => op.check.title === 'Keep it up')).check.key, 't.bench#c3');
  assert.equal(must(optionCalled(node, 'Think.').check).key, 't.bench#c4');
  assert.equal(must(rolls.find((op) => op.check.title === 'Last')).check.key, 't.bench#c5');
  // Options are counted separately from checks.
  assert.deepEqual(
    optionsOf(node).map((o) => o.key),
    ['t.bench#o1', 't.bench#o2'],
  );

  assert.deepEqual(play(node, { rolls: [true] }), { said: ['up', 'after'], end: 'choice' });
  assert.deepEqual(play(node, { rolls: [false] }), { said: ['down'], end: 'goto:t.begin' });
  assert.deepEqual(play(node, { rolls: [true, true, false, false], picks: ['Bluff.'] }), { said: ['up', 'after', 'dropped', 'after inner'], end: 'end:out' });
  assert.deepEqual(play(node, { rolls: [true, false, true], picks: ['Bluff.'] }), { said: ['up', 'after', 'no'], end: 'exit' });
});

test('compile: every stored index is a real op, also for a menu at the very end of a node, and in the fixture', async () => {
  const story = acceptsBench(d`
    NARRATOR: hub
    CHOICE
      * "Ask." ONCE
        NARRATOR: asked
        LOOP
      * CHECK reason 3 "Press him."
        PASS
          LOOP
        FAIL
          LOOP
      * "Go."
        EXIT
  `);
  assertRealIndexes(benchOf(story));
  assert.deepEqual(play(benchOf(story), { picks: ['Ask.', 'Press him.', 'Go.'], rolls: [false] }), { said: ['hub', 'asked'], end: 'exit' });

  // An outcome with nothing under it still has somewhere real to point.
  const bare = benchOf(
    acceptsBench(d`
      ROLL reason 3 "Try"
        PASS
        FAIL
          NARRATOR: failed
      CHOICE
        * CHECK pride 3 "Bluff."
          PASS
            NARRATOR: bluffed
          FAIL
          NARRATOR: tail
      EXIT
    `),
  );
  assertRealIndexes(bare);
  assert.deepEqual(play(bare, { rolls: [true, false], picks: ['Bluff.'] }), { said: ['tail'], end: 'exit' });
  assert.deepEqual(play(bare, { rolls: [false, true], picks: ['Bluff.'] }), { said: ['failed', 'bluffed', 'tail'], end: 'exit' });

  const fixture = must(parseStory(await loadStoryDir(FIXTURES)).story);
  for (const node of Object.values(fixture.nodes)) assertRealIndexes(node);
  assert.equal(must(optionCalled(must(fixture.nodes['test.clerk']), 'Read the notice on the wall behind him.').check).key, 'test.clerk#c2');
  assert.equal(must(opsOf(must(fixture.nodes['test.breathe']), 'roll')[0]).check.key, 'test.breathe#c1');
});

// ================================================================ what declarations compile to

test('declarations: voices carry their group, LOCKED, UNROLLED, CAPPED and GROWS (a counter or an engine number)', () => {
  const story = compile(
    script({
      decl: d`
        METER nerve "Nerve" BASE 3
          ABOUT: How much more of this he can take.

        VOICE accused "The Accused" IN head LOCKED
          ABOUT: Knows how things are done.
          GROWS: leaves / 12

        VOICE keeper "The Keeper" IN head LOCKED UNROLLED
          ABOUT: Says not now.
          GROWS: visits / 2

        VOICE proud "The Proud" IN head
          ABOUT: Knows your rank.
          CAPPED: nerve

        VOICE loose "The Loose" IN head UNROLLED
          ABOUT: Only speaks, but takes points.
          GROWS: doors_untried / 1
      `,
      ratings: 'reason 3, pride 3, watcher 0, accused 0, keeper 0, proud 6, loose 1',
    }),
  );
  assert.deepEqual(Object.keys(story.voices), ['reason', 'pride', 'watcher', 'accused', 'keeper', 'proud', 'loose']);
  same(story.voices['reason'], { id: 'reason', name: 'Reason', group: 'head', about: 'Adds things up.', locked: false, unrolled: false });
  same(story.voices['watcher'], { id: 'watcher', name: 'The Watcher', group: 'head', about: 'Says who is looking.', locked: true, unrolled: true });
  same(story.voices['accused'], { id: 'accused', name: 'The Accused', group: 'head', about: 'Knows how things are done.', locked: true, unrolled: false, grows: { kind: 'special', id: 'leaves', per: 12 } });
  same(must(story.voices['keeper']).grows, { kind: 'counter', id: 'visits', per: 2 });
  assert.equal(must(story.voices['proud']).cap, 'nerve');
  assert.equal(must(story.voices['proud']).locked, false);
  same(story.voices['loose'], { id: 'loose', name: 'The Loose', group: 'head', about: 'Only speaks, but takes points.', locked: false, unrolled: true, grows: { kind: 'special', id: 'doors_untried', per: 1 } });
  same(story.groups['head'], { id: 'head', name: 'The Head', about: 'What thinks.' });
  same(must(story.builds['plain']).ratings, { reason: 3, pride: 3, watcher: 0, accused: 0, keeper: 0, proud: 6, loose: 1 });
});

test('declarations: meters and the four kinds of counter', () => {
  const story = compile(
    script({
      decl: d`
        METER nerve "Nerve" BASE 3
          ABOUT: Nerve.
          ZERO -> t.faint

        COUNTER money "Kronen" PURSE
          ABOUT: In his pocket.

        COUNTER use "Use" CONDUCT
          ABOUT: People treated as staff.

        COUNTER haste "Haste" HABIT
          ABOUT: Times he left early.
          FEEDS: use

        COUNTER named "A Named Tally"
          ABOUT: Named, and still bookkeeping.
      `,
      more: 'NODE t.faint\n  NARRATOR: Down.\n  RETURN',
    }),
  );
  same(story.meters['breath'], { id: 'breath', name: 'Breath', about: 'How much air is left.', base: 2, voice: 'reason' });
  same(story.meters['nerve'], { id: 'nerve', name: 'Nerve', about: 'Nerve.', base: 3, zero: 't.faint' });
  same(story.counters['defiance'], { id: 'defiance', name: 'Defiance', about: 'How often he said no.', kind: 'conduct' });
  same(story.counters['rank'], { id: 'rank', name: 'Rank', about: 'Times he said who he was.', kind: 'habit' });
  same(story.counters['money'], { id: 'money', name: 'Kronen', about: 'In his pocket.', kind: 'purse' });
  same(story.counters['haste'], { id: 'haste', name: 'Haste', about: 'Times he left early.', kind: 'habit', feeds: 'use' });
  same(story.counters['named'], { id: 'named', name: 'A Named Tally', about: 'Named, and still bookkeeping.', kind: 'hidden' });
  // A bookkeeping counter with no name gets one made from its id.
  const visits = must(story.counters['visits']);
  assert.equal(visits.kind, 'hidden');
  assert.equal(visits.name.toLowerCase().replaceAll(' ', '_'), 'visits');
  assert.deepEqual(Object.keys(story.counters), ['defiance', 'rank', 'visits', 'money', 'use', 'haste', 'named']);
});

test('declarations: items, ideas, characters, tasks, endings, chapters and builds', () => {
  const story = compile(
    script({
      decl: d`
        ITEM badge "A badge"
          ABOUT: It was on the floor.
          BONUS: pride +1, breath -1, set wearing_badge
          USE: heal breath 1, add visits -2, set used_badge

        IDEA plan "A Plan"
          PROMPT: Suppose there is a plan.
          WHILE: reason -1
          RESULT: There is no plan.
          AFTER: pride +1, breath +1, set knows_plan
          ENTRY: The accused submitted a plan.

        IDEA life "A Life"
          PROMPT: Write everything down.
          ENDLESS: yes
          WHILE: reason +1, breath -1

        CHARACTER usher "The Usher"
          ROLE: Door
          LOOK: build=stout head=cap

        CHARACTER nobody "Nobody"
      `,
    }),
  );
  same(story.items['apple'], { id: 'apple', name: 'An apple', about: 'Bought yesterday.', bonus: [] });
  same(story.items['badge'], {
    id: 'badge',
    name: 'A badge',
    about: 'It was on the floor.',
    bonus: [
      { m: 'voice', id: 'pride', n: 1 },
      { m: 'meter', id: 'breath', n: -1 },
      { m: 'flag', id: 'wearing_badge' },
    ],
    use: [
      { fx: 'heal', meter: 'breath', n: 1 },
      { fx: 'add', counter: 'visits', n: -2 },
      { fx: 'set', flag: 'used_badge' },
    ],
  });
  same(story.ideas['joke'], { id: 'joke', name: 'A Joke', prompt: 'Suppose it is a joke.', endless: false, during: [], result: 'It is not a joke.', after: [] });
  same(story.ideas['plan'], {
    id: 'plan',
    name: 'A Plan',
    prompt: 'Suppose there is a plan.',
    endless: false,
    during: [{ m: 'voice', id: 'reason', n: -1 }],
    result: 'There is no plan.',
    after: [
      { m: 'voice', id: 'pride', n: 1 },
      { m: 'meter', id: 'breath', n: 1 },
      { m: 'flag', id: 'knows_plan' },
    ],
    entry: 'The accused submitted a plan.',
  });
  const life = must(story.ideas['life']);
  assert.equal(life.endless, true);
  same(life.during, [
    { m: 'voice', id: 'reason', n: 1 },
    { m: 'meter', id: 'breath', n: -1 },
  ]);
  same(life.after, []);
  assert.equal(life.result, '');
  assert.equal(life.entry, undefined);
  same(story.characters['clerk'], { id: 'clerk', name: 'The Clerk', role: 'Information', look: {} });
  same(story.characters['usher'], { id: 'usher', name: 'The Usher', role: 'Door', look: { build: 'stout', head: 'cap' } });
  same(story.characters['nobody'], { id: 'nobody', name: 'Nobody', role: '', look: {} });
  same(story.tasks['errand'], { id: 'errand', name: 'Find the office', about: 'Somebody must know.' });
  same(story.endings['out'], { id: 'out', name: 'Out', about: 'He left.' });
  same(story.chapters['one'], { id: 'one', name: 'The Corridor', number: 1, date: 'A Sunday morning', month: 1 });
  same(story.builds['plain'], { id: 'plain', name: 'Plain', about: 'Nothing special.', ratings: { reason: 3, pride: 3, watcher: 0 } });
});

test('declarations: RULES has five keys, each optional, with the documented defaults', () => {
  same(compile(script()).rules, { maxRating: 6, attemptsPerPoint: 4, pointsPerChapter: 1, pencilSlots: 3, leavesPerStage: 12 });
  same(compile(script({ rules: 'RULES\n  PENCIL_SLOTS: 2\n  ATTEMPTS_PER_POINT: 0' })).rules, { maxRating: 6, attemptsPerPoint: 0, pointsPerChapter: 1, pencilSlots: 2, leavesPerStage: 12 });
  same(compile(script({ rules: 'RULES\n  MAX_RATING: 8\n  ATTEMPTS_PER_POINT: 2\n  POINTS_PER_CHAPTER: 3\n  PENCIL_SLOTS: 5\n  LEAVES_PER_STAGE: 7' })).rules, {
    maxRating: 8,
    attemptsPerPoint: 2,
    pointsPerChapter: 3,
    pencilSlots: 5,
    leavesPerStage: 7,
  });
});

test('declarations: a location keeps its pictures, ENTER lines, spots and ways in order, each with its key', () => {
  const text = script({
    begin: SETS,
    hall: 'WAY arch "The yard" -> t.yard',
    more: d`
      LOCATION t.yard "The yard"
        ART yard_night IF dark
        ART yard
        ABOUT: A yard.
        ENTER -> t.bench
        ENTER -> t.begin IF dark
        SPOT gate "The gate" -> t.bench
        SPOT man "A man" AS clerk -> t.bench ONCE IF !dark
        SPOT man "Nobody" -> t.begin ONCE
        WAY door "Inside" -> t.hall
        WAY arch "Out" -> t.hall IF dark and lit
    `,
  });
  const story = compile(text);
  const yard = must(story.locations['t.yard']);
  assert.equal(yard.id, 't.yard');
  assert.equal(yard.name, 'The yard');
  assert.equal(yard.about, 'A yard.');
  same(yard.art, [{ id: 'yard_night', cond: flag('dark') }, { id: 'yard' }]);
  same(yard.enter, [
    { key: 't.yard#e1', node: 't.bench' },
    { key: 't.yard#e2', node: 't.begin', cond: flag('dark') },
  ]);
  same(yard.spots, [
    { key: 't.yard#s1', anchor: 'gate', label: 'The gate', node: 't.bench', once: false },
    { key: 't.yard#s2', anchor: 'man', label: 'A man', character: 'clerk', node: 't.bench', cond: not(flag('dark')), once: true },
    { key: 't.yard#s3', anchor: 'man', label: 'Nobody', node: 't.begin', once: true },
  ]);
  same(yard.ways, [
    { key: 't.yard#w1', anchor: 'door', label: 'Inside', to: 't.hall' },
    { key: 't.yard#w2', anchor: 'arch', label: 'Out', to: 't.hall', cond: { k: 'and', a: flag('dark'), b: flag('lit') } },
  ]);
  same(yard.source, { file: FILE_NAME, line: lineOf(text, 'LOCATION t.yard') });
  const hall = must(story.locations['t.hall']);
  same(hall.spots, [
    { key: 't.hall#s1', anchor: 'bench', label: 'A bench', node: 't.bench', once: false },
    { key: 't.hall#s2', anchor: 'door', label: 'The man at the door', character: 'clerk', node: 't.last', once: false },
  ]);
  same(hall.ways, [{ key: 't.hall#w1', anchor: 'arch', label: 'The yard', to: 't.yard' }]);
  same(hall.enter, []);
  same(must(story.nodes['t.bench']).source, { file: FILE_NAME, line: lineOf(text, 'NODE t.bench') });
});

test('declarations: coincidences are keyed coincidence#1, #2, ... in order of declaration across all files', () => {
  const first = script({
    begin: SETS,
    decl: d`
      COINCIDENCE IF dark
        TEXT: Somebody carried a lamp past.

      COINCIDENCE
        TEXT: A door opened and closed again.
    `,
  });
  const second = d`
    COINCIDENCE IF defiance >= 2 and !lit
      TEXT: A child began to count aloud.
  `;
  const { story, diagnostics } = parseStory([
    { name: 'a.docket', text: first },
    { name: 'b.docket', text: second },
  ]);
  assert.deepEqual(show(errorsIn(diagnostics)), []);
  same(must(story).coincidences, [
    { key: 'coincidence#1', text: 'Somebody carried a lamp past.', cond: flag('dark') },
    { key: 'coincidence#2', text: 'A door opened and closed again.' },
    { key: 'coincidence#3', text: 'A child began to count aloud.', cond: { k: 'and', a: { k: 'cmp', op: '>=', a: { k: 'var', kind: 'counter', id: 'defiance' }, b: { k: 'num', v: 2 } }, b: not(flag('lit')) } },
  ]);
  same(compile(script()).coincidences, []);
});

// ================================================================ the version

/** FNV-1a, 32 bits, as eight hex digits: written here from the definition, not borrowed from the code under test. */
function fnv(text: string): string {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

test('version: eight hex digits of FNV-1a over the JSON of the story without its version and source positions', () => {
  // The base story is plain ASCII, so there is no question of how characters become bytes.
  const story = compile(script());
  assert.match(story.version, /^[0-9a-f]{8}$/);
  const { version: _version, ...rest } = story;
  const isPosition = (value: unknown): boolean => typeof value === 'object' && value !== null && 'file' in value && 'line' in value;
  const json = JSON.stringify(rest, (key: string, value: unknown) => (key === 'source' && isPosition(value) ? undefined : value));
  assert.equal(story.version, fnv(json));
});

test('version: where the script is written does not change it; what it says does', () => {
  const plain = script();
  const a = parse(plain, 'one.docket');
  const b = parse(`// moved down a line\n${plain}`, 'two.docket');
  assert.equal(must(a.story).version, must(b.story).version);
  assert.notEqual(must(must(a.story).nodes['t.bench']).source.line, must(must(b.story).nodes['t.bench']).source.line);

  const differently = [
    script({ bench: 'NARRATOR: A bench!\nEXIT' }),
    script({ bench: 'NARRATOR: A bench.\n-> t.begin' }),
    script({ rules: 'RULES\n  PENCIL_SLOTS: 2' }),
    script({ hall: 'WAY door "A door" -> t.hall' }),
    script({ decl: 'COINCIDENCE\n  TEXT: A door opened.' }),
    script().replace('BASE 2', 'BASE 3'),
    script().replace('NUMBER: 1', 'NUMBER: 2'),
  ].map((text) => compile(text).version);
  assert.equal(new Set([must(a.story).version, ...differently]).size, differently.length + 1);
});

test('version: something that merely happens to be called "source" or "version" is still part of what is hashed', () => {
  for (const id of ['source', 'version']) {
    const one = compile(script({ decl: `COUNTER ${id} "Tally" CONDUCT\n  ABOUT: One thing.` }));
    const other = compile(script({ decl: `COUNTER ${id} "Tally" CONDUCT\n  ABOUT: Another thing.` }));
    assert.notEqual(one.version, other.version, `a counter called ${id}`);
  }
});

// ================================================================ flow

test('flow: a node body that can fall off the end is an error', () => {
  acceptsBench('NARRATOR: Somewhere.\nEXIT');
  acceptsBench('NARRATOR: Somewhere.\n-> t.begin');
  acceptsBench('NARRATOR: Somewhere.\nEND out');
  refusesBench('NARRATOR: Nowhere.');
  refusesBench('> set dark');
  // One branch goes somewhere, the other does not.
  refusesBench(d`
    IF dark
      EXIT
    NARRATOR: And then?
  `);
  refusesBench(d`
    IF dark
      EXIT
    ELSE
      NARRATOR: And then?
  `);
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        EXIT
      FAIL
        NARRATOR: And then?
  `);
  // Every path ends: nothing more is needed.
  acceptsBench(d`
    IF dark
      EXIT
    ELIF lit
      -> t.begin
    ELSE
      END out
  `);
  acceptsBench(d`
    ROLL reason 3 "Try"
      PASS
        EXIT
      FAIL
        -> t.begin
  `);
});

test('flow: a statement that can never be reached is an error', () => {
  refusesBench('EXIT\nNARRATOR: Too late.\nEXIT');
  refusesBench('-> t.begin\nEXIT');
  refusesBench('END out\nNARRATOR: After the end.\nEXIT');
  refusesBench(d`
    IF dark
      EXIT
    ELSE
      -> t.begin
    NARRATOR: Neither branch comes here.
    EXIT
  `);
  refusesBench(d`
    IF dark
      EXIT
      NARRATOR: Inside the branch, after its exit.
    EXIT
  `);
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        EXIT
      FAIL
        EXIT
    NARRATOR: Neither outcome comes here.
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * "Again." ONCE
        LOOP
        NARRATOR: After the loop.
      * "Go."
        EXIT
  `);
  // An IF with no ELSE can always be skipped, so what follows it is reached.
  acceptsBench(d`
    IF dark
      EXIT
    NARRATOR: Reached when it is not dark.
    EXIT
  `);
});

test('flow: LOOP belongs inside a CHOICE option, at any depth, and nowhere else', () => {
  refusesBench('NARRATOR: Round again.\nLOOP');
  refusesBench(d`
    IF dark
      LOOP
    EXIT
  `);
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        LOOP
      FAIL
        EXIT
  `);
  // After the block the option is over: this LOOP is outside it.
  refusesBench(d`
    CHOICE
      * "Go." ONCE
        NARRATOR: Gone.
    LOOP
  `);
  const story = acceptsBench(d`
    CHOICE
      * "Ask." ONCE
        IF dark
          NARRATOR: In the dark.
          LOOP
        ROLL reason 3 "Try"
          PASS
            NARRATOR: Passed.
            LOOP
          FAIL
            NARRATOR: Failed.
        LOOP
      * "Go."
        EXIT
  `);
  const node = benchOf(story);
  const at = node.ops.findIndex((op) => op.op === 'choice');
  assert.equal(opsOf(node, 'jmp').filter((op) => op.to === at).length, 3);
  assert.deepEqual(play(node, { flags: ['dark'], picks: ['Ask.', 'Go.'] }), { said: ['In the dark.'], end: 'exit' });
  assert.deepEqual(play(node, { picks: ['Ask.', 'Go.'], rolls: [false] }), { said: ['Failed.'], end: 'exit' });
});

test('flow: PASS and FAIL must both be present, on a CHECK and on a ROLL', () => {
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        NARRATOR: Yes.
    EXIT
  `);
  refusesBench(d`
    ROLL reason 3 "Try"
      FAIL
        NARRATOR: No.
    EXIT
  `);
  refusesBench(d`
    ROLL reason 3 "Try"
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        PASS
          NARRATOR: Yes.
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        FAIL
          NARRATOR: No.
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        NARRATOR: Neither.
    EXIT
  `);
  // The order PASS then FAIL is what the format shows; twice the same is not both.
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        NARRATOR: Yes.
      PASS
        NARRATOR: Yes again.
    EXIT
  `);
});

test('flow: MOD lines come first; one after PASS or FAIL is an error', () => {
  refusesBench(d`
    ROLL reason 3 "Try"
      PASS
        NARRATOR: Yes.
      MOD +1 IF dark "Too late"
      FAIL
        NARRATOR: No.
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        PASS
          NARRATOR: Yes.
        FAIL
          NARRATOR: No.
        MOD +1 IF dark "Much too late"
    EXIT
  `);
  acceptsBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        MOD +1 IF dark "In time"
        MOD -2 IF lit "Also in time"
        PASS
          NARRATOR: Yes.
        FAIL
          NARRATOR: No.
    EXIT
  `);
});

test('flow: a CHOICE with no options is an error', () => {
  refusesBench('CHOICE\nEXIT');
  refusesBench('NARRATOR: Well?\nCHOICE');
});

test('flow: a CHOICE that can never be left is an error', () => {
  refusesBench(d`
    CHOICE
      * "Again."
        LOOP
  `);
  refusesBench(d`
    CHOICE
      * "Again."
        NARRATOR: Round.
        LOOP
      * "Once more." ONCE
        LOOP
      * "If it is dark." IF dark
        LOOP
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * "Again."
        LOOP
      * CHECK reason 3 "Try."
        PASS
          LOOP
        FAIL
          LOOP
    EXIT
  `);
});

test('flow: a CHOICE whose options all loop can still be left when none of them is always available', () => {
  acceptsBench(d`
    CHOICE
      * "Once." ONCE
        LOOP
      * "If it is dark." IF dark
        LOOP
      * CHECK reason 3 "Try."
        PASS
          LOOP
        FAIL
          LOOP
    EXIT
  `);
  // And something leading out makes an always-available loop harmless.
  acceptsBench(d`
    CHOICE
      * "Again."
        LOOP
      * "Out, if it is dark." IF dark
        EXIT
  `);
  acceptsBench(d`
    CHOICE
      * "Again."
        LOOP
      * CHECK reason 3 "Try."
        PASS
          EXIT
        FAIL
          LOOP
  `);
  acceptsBench(d`
    CHOICE
      * "Again."
        LOOP
      * "On." ONCE
        NARRATOR: Falls out of the choice.
    EXIT
  `);
});

test('flow: a CHOICE with no always-available option can fall through, so the node must go on after it', () => {
  // ONCE, IF and CHECK options are none of them always available.
  refusesBench(d`
    CHOICE
      * "Once." ONCE
        EXIT
  `);
  refusesBench(d`
    CHOICE
      * "If it is dark." IF dark
        EXIT
  `);
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        PASS
          EXIT
        FAIL
          EXIT
  `);
  refusesBench(d`
    CHOICE
      * "Once." ONCE
        EXIT
      * "If it is dark." IF dark
        -> t.begin
      * CHECK reason 3 "Try."
        PASS
          EXIT
        FAIL
          END out
  `);
  const story = acceptsBench(d`
    CHOICE
      * "Once." ONCE
        EXIT
      * "If it is dark." IF dark
        -> t.begin
      * CHECK reason 3 "Try."
        PASS
          EXIT
        FAIL
          END out
    NARRATOR: Nothing was on offer.
    -> t.begin
  `);
  assertRealIndexes(benchOf(story));
});

test('flow: a CHOICE can fall through when any one option body can', () => {
  refusesBench(d`
    CHOICE
      * "Yes."
        EXIT
      * "No."
        NARRATOR: And then?
  `);
  refusesBench(d`
    CHOICE
      * "Yes."
        EXIT
      * CHECK reason 3 "Try."
        PASS
          EXIT
        FAIL
          NARRATOR: And then?
  `);
  // The tail of a check option is part of its body.
  refusesBench(d`
    CHOICE
      * "Yes."
        EXIT
      * CHECK reason 3 "Try."
        PASS
          NARRATOR: Yes.
        FAIL
          EXIT
        NARRATOR: The tail, which goes nowhere.
  `);
  acceptsBench(d`
    CHOICE
      * "Yes."
        NARRATOR: Good.
      * "No."
        NARRATOR: That changes nothing.
    NARRATOR: He goes on as if you had said the other thing.
    EXIT
  `);
});

test('flow: a CHOICE that cannot fall through ends the node; anything written after it can never be reached', () => {
  acceptsBench(d`
    CHOICE
      * "Ask." ONCE
        LOOP
      * "Go."
        EXIT
  `);
  refusesBench(d`
    CHOICE
      * "Ask." ONCE
        LOOP
      * "Go."
        EXIT
    NARRATOR: Nobody gets here.
    EXIT
  `);
  refusesBench(d`
    CHOICE
      * "Go."
        EXIT
      * CHECK reason 3 "Try."
        PASS
          -> t.begin
        FAIL
          LOOP
    EXIT
  `);
});

test('flow: the tail of a CHECK option is unreachable when both PASS and FAIL go somewhere', () => {
  refusesBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        PASS
          LOOP
        FAIL
          EXIT
        NARRATOR: Neither outcome comes here.
    EXIT
  `);
  acceptsBench(d`
    CHOICE
      * CHECK reason 3 "Try."
        PASS
          LOOP
        FAIL
          NARRATOR: Failed.
        NARRATOR: Only a failure comes here.
        LOOP
    EXIT
  `);
});

test('flow: a line that is not valid where it stands is an error', () => {
  const at = (bench: string, needle: string): void => void refuses(script({ begin: SETS, bench }), needle);
  at('PASS\n  NARRATOR: Yes.\nEXIT', 'PASS');
  at('MOD +1 IF dark "Loose"\nEXIT', 'MOD +1');
  at('* "An option with no choice."\n  EXIT\nEXIT', 'An option with no choice');
  at('ELSE\n  NARRATOR: No IF.\nEXIT', 'ELSE');
  at('ELIF dark\n  NARRATOR: No IF.\nEXIT', 'ELIF dark');
  at('IF dark\n  NARRATOR: Yes.\nELSE\n  NARRATOR: No.\nELIF lit\n  NARRATOR: Late.\nEXIT', 'ELIF lit');
  at('SPOT lamp "A lamp" -> t.begin\nEXIT', 'SPOT lamp');
  at('CHOICE\n  NARRATOR: Not an option.\n  * "Go."\n    EXIT', 'Not an option');
  at('ABOUT: Nodes have no details.\nEXIT', 'Nodes have no details');
  at('JUMP t.begin', 'JUMP t.begin');
  refuses(script({ decl: 'WIDGET thing "A thing"\n  ABOUT: No such declaration.' }), 'WIDGET thing');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  WEIGHT: 3' }), 'WEIGHT: 3');
  refuses(script({ decl: 'TASK chore "A chore"\n  ROLE: Tasks have no role' }), 'Tasks have no role');
  refuses(script({ hall: 'NARRATOR: Places do not speak.' }), 'Places do not speak');
  refuses(script({ more: 'NARRATOR: At the margin.' }), 'At the margin');
});

test('flow: RETURN belongs to a node that a meter\'s ZERO line leads to, and such a node finishes with RETURN, END or a goto', () => {
  // The format says "only" and "must"; the engine treats a stray RETURN as an
  // EXIT, so the checker warns rather than refuses. These tests hold it to that.
  const meter = (zero: string): string => `METER nerve "Nerve" BASE 3\n  ABOUT: Nerve.\n  ZERO -> ${zero}`;
  const quiet = (text: string): void => assert.deepEqual(show(lint(text, {}, true)), []);
  quiet(script({ decl: meter('t.faint'), more: 'NODE t.faint\n  NARRATOR: Down.\n  RETURN' }));
  quiet(script({ decl: meter('t.faint'), more: 'NODE t.faint\n  IF nerve <= 1\n    END out\n  IF defiance > 2\n    -> t.begin\n  RETURN' }));
  // A node the ZERO node goes on to is still part of the interruption.
  quiet(script({ decl: meter('t.faint'), more: 'NODE t.faint\n  NARRATOR: Down.\n  -> t.wake\n\nNODE t.wake\n  NARRATOR: Up.\n  RETURN' }));
  refuses(script({ decl: meter('t.nowhere') }), 'ZERO -> t.nowhere');
  refuses(script({ decl: meter('t.hall') }), 'ZERO -> t.hall');

  const stray = script({ bench: 'NARRATOR: Not a collapse.\nRETURN' });
  const strayFound = lint(stray);
  assert.deepEqual(show(errorsIn(strayFound)), []);
  assert.deepEqual(
    warningsIn(strayFound).map((x) => x.line),
    [lineOf(stray, 'RETURN')],
    show(strayFound).join('\n'),
  );

  const abandons = script({ decl: meter('t.faint'), more: 'NODE t.faint\n  NARRATOR: Down.\n  EXIT' });
  const abandonsFound = lint(abandons);
  assert.deepEqual(show(errorsIn(abandonsFound)), []);
  assert.deepEqual(
    warningsIn(abandonsFound).map((x) => x.line),
    [lineOf(abandons, 'NARRATOR: Down.') + 1],
    show(abandonsFound).join('\n'),
  );
});

test('flow: an EXIT the story can reach before any "> move" has said where K. is gets a warning', () => {
  const text = script({ start: 'START -> t.early', more: 'NODE t.early\n  IF defiance > 1\n    NARRATOR: Too soon.\n    EXIT\n  -> t.begin' });
  const found = lint(text);
  assert.deepEqual(show(errorsIn(found)), []);
  assert.deepEqual(
    warningsIn(found).map((x) => x.line),
    [lineOf(text, 'NARRATOR: Too soon.') + 1],
    show(found).join('\n'),
  );
  // Once a move has happened on every way there, an EXIT is in order.
  assert.deepEqual(show(lint(script({ start: 'START -> t.early', more: 'NODE t.early\n  NARRATOR: On.\n  -> t.begin' }))), []);
});

// ================================================================ names and references

test('names: nothing may be declared with a built-in name or one of the engine\'s numbers', () => {
  for (const id of ['leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked', 'narrator', 'k', 'file']) {
    refuses(script({ decl: `COUNTER ${id} "Taken" CONDUCT\n  ABOUT: A reserved name.` }), `COUNTER ${id} `);
    refuses(script({ decl: `CHARACTER ${id} "Taken"\n  ROLE: A reserved name` }), `CHARACTER ${id} `);
    refuses(script({ decl: `ITEM ${id} "Taken"\n  ABOUT: A reserved name.` }), `ITEM ${id} `);
  }
  refuses(script({ decl: 'VOICE leaves "Leaves" IN head\n  ABOUT: Reserved.', ratings: 'reason 3, pride 3, watcher 0, leaves 2' }), 'VOICE leaves');
  refuses(script({ decl: 'METER stage "Stage" BASE 3\n  ABOUT: Reserved.' }), 'METER stage');
  refuses(script({ decl: 'TASK month "Month"\n  ABOUT: Reserved.' }), 'TASK month');
});

test('names: nothing may be declared with the name of a keyword', () => {
  for (const id of ['if', 'elif', 'else', 'choice', 'loop', 'exit', 'end', 'return', 'check', 'roll', 'pass', 'fail', 'mod', 'and', 'or']) {
    refuses(script({ decl: `CHARACTER ${id} "Taken"\n  ROLE: A keyword` }), `CHARACTER ${id} `);
  }
});

test('names: a speaker that is not built in must be a declared character or voice; the closest known name is suggested', () => {
  const hits = refuses(script({ bench: 'CLERC: Yes?\nEXIT' }), 'CLERC: Yes?');
  assert.ok(
    hits.some((x) => /clerk/i.test(x.message)),
    show(hits).join('\n'),
  );
  refuses(script({ bench: 'APPLE: An item does not speak.\nEXIT' }), 'APPLE:');
  refuses(script({ bench: 'HEAD: A group does not speak.\nEXIT' }), 'HEAD:');
  refuses(script({ bench: 'DEFIANCE: A counter does not speak.\nEXIT' }), 'DEFIANCE:');
});

test('names: gates are for voices only, with a threshold from 1 to 12', () => {
  for (const ok of ['REASON [1]', 'REASON [12]', 'REASON [<1]', 'REASON [<12]', 'WATCHER [6]']) acceptsBench(`${ok}: Gated.\nEXIT`);
  for (const bad of ['REASON [0]', 'REASON [13]', 'REASON [<0]', 'REASON [<13]', 'REASON [-1]', 'REASON [2.5]', 'REASON []']) {
    refuses(script({ bench: `${bad}: Gated.\nEXIT` }), `${bad}: Gated.`);
  }
  for (const who of ['CLERK', 'NARRATOR', 'K', 'FILE']) {
    refuses(script({ bench: `${who} [3]: Gated.\nEXIT` }), `${who} [3]: Gated.`);
    acceptsBench(`${who}: Not gated.\nEXIT`);
  }
});

test('names: a CHECK or ROLL needs a voice that exists and is not UNROLLED; an unrolled voice only ever speaks', () => {
  const roll = (voice: string): string => `ROLL ${voice} 3 "Try"\n  PASS\n    NARRATOR: Yes.\n  FAIL\n    NARRATOR: No.\nEXIT`;
  const check = (voice: string): string => `CHOICE\n  * CHECK ${voice} 3 "Try."\n    PASS\n      EXIT\n    FAIL\n      EXIT\n  * "Go."\n    EXIT`;
  acceptsBench(roll('reason'));
  acceptsBench(check('pride'));
  refuses(script({ bench: roll('watcher') }), 'ROLL watcher');
  refuses(script({ bench: check('watcher') }), 'CHECK watcher');
  refuses(script({ bench: roll('clerk') }), 'ROLL clerk');
  refuses(script({ bench: check('breath') }), 'CHECK breath');
  const hits = refuses(script({ bench: check('reson') }), 'CHECK reson');
  assert.ok(
    hits.some((x) => x.message.includes('reason')),
    show(hits).join('\n'),
  );
  // UNROLLED without LOCKED is just as unrollable.
  const loose = { decl: 'VOICE loose "Loose" IN head UNROLLED\n  ABOUT: Speaks.', ratings: 'reason 3, pride 3, watcher 0, loose 2' };
  refuses(script({ ...loose, bench: roll('loose') }), 'ROLL loose');
  accepts(script({ ...loose, bench: 'LOOSE [2]: Speaking is allowed.\nWATCHER: And here.\nEXIT' }));
});

test('names: a difficulty is a whole number from 0 to 99', () => {
  const roll = (n: string): string => `ROLL reason ${n} "Try"\n  PASS\n    NARRATOR: Yes.\n  FAIL\n    NARRATOR: No.\nEXIT`;
  const check = (n: string): string => `CHOICE\n  * CHECK reason ${n} "Try."\n    PASS\n      EXIT\n    FAIL\n      EXIT\n  * "Go."\n    EXIT`;
  for (const ok of ['0', '1', '9', '99']) {
    const rolled = must(opsOf(benchOf(acceptsBench(roll(ok))), 'roll')[0]);
    assert.equal(rolled.check.difficulty, Number(ok));
    assert.equal(must(optionCalled(benchOf(acceptsBench(check(ok))), 'Try.').check).difficulty, Number(ok));
  }
  for (const bad of ['100', '-1', '2.5', 'three', '']) {
    refuses(script({ bench: roll(bad) }), `ROLL reason ${bad}`);
    refuses(script({ bench: check(bad) }), `CHECK reason ${bad}`);
  }
});

test('names: TAG must name a counter whose kind is HABIT', () => {
  const tagged = (words: string): string => `CHOICE\n  * "Go." ${words}\n    EXIT\n  * "Stay."\n    EXIT`;
  assert.equal(optionCalled(benchOf(acceptsBench(tagged('TAG rank'))), 'Go.').tag, 'rank');
  refuses(script({ bench: tagged('TAG defiance') }), 'TAG defiance');
  refuses(script({ bench: tagged('TAG visits') }), 'TAG visits');
  refuses(script({ bench: tagged('TAG reason') }), 'TAG reason');
  const hits = refuses(script({ bench: tagged('TAG rnak') }), 'TAG rnak');
  assert.ok(
    hits.some((x) => x.message.includes('rank')),
    show(hits).join('\n'),
  );
  refuses(script({ decl: 'COUNTER money "Kronen" PURSE\n  ABOUT: Money.', bench: tagged('TAG money') }), 'TAG money');
});

test('names: the words after an option label come in the order ONCE, DOOR, TAG, IF', () => {
  const plain = (words: string): string => `CHOICE\n  * "Go." ${words}\n    EXIT\n  * "Stay."\n    EXIT`;
  const all = optionCalled(benchOf(acceptsBench(plain('ONCE DOOR TAG rank IF dark'))), 'Go.');
  same({ once: all.once, door: all.door, tag: all.tag, cond: all.cond }, { once: true, door: true, tag: 'rank', cond: flag('dark') });
  for (const ok of ['ONCE', 'DOOR', 'ONCE DOOR', 'ONCE TAG rank', 'DOOR IF dark', 'ONCE IF dark and lit']) acceptsBench(plain(ok));
  for (const bad of ['DOOR ONCE', 'TAG rank ONCE', 'TAG rank DOOR', 'IF dark ONCE', 'IF dark DOOR', 'IF dark TAG rank', 'ONCE ONCE', 'TAG', 'IF']) {
    refuses(script({ begin: SETS, bench: plain(bad) }), `* "Go." ${bad}`);
  }
});

test('names: a CHECK takes its label, then FINAL, DOOR, TAG, IF in that order', () => {
  const check = (words: string): string => `CHOICE\n  * CHECK reason 3 "Go." ${words}\n    PASS\n      EXIT\n    FAIL\n      EXIT\n  * "Stay."\n    EXIT`;
  const all = optionCalled(benchOf(acceptsBench(check('FINAL DOOR TAG rank IF dark'))), 'Go.');
  same({ final: all.final, door: all.door, tag: all.tag, cond: all.cond, once: all.once }, { final: true, door: true, tag: 'rank', cond: flag('dark'), once: false });
  for (const ok of ['FINAL', 'DOOR', 'FINAL TAG rank', 'DOOR IF dark', 'TAG rank IF lit']) acceptsBench(check(ok));
  for (const bad of ['DOOR FINAL', 'TAG rank FINAL', 'TAG rank DOOR', 'IF dark FINAL', 'IF dark TAG rank']) {
    refuses(script({ begin: SETS, bench: check(bad) }), `"Go." ${bad}`);
  }
  // ONCE is not among a check's words: a failed check locks by itself, and FINAL is the word for one attempt.
  for (const bad of ['ONCE', 'ONCE FINAL', 'FINAL ONCE']) refuses(script({ begin: SETS, bench: check(bad) }), `"Go." ${bad}`);
  // The label comes after the voice and the difficulty, never before.
  refuses(script({ bench: 'CHOICE\n  * CHECK "Go." reason 3\n    PASS\n      EXIT\n    FAIL\n      EXIT\n  * "Stay."\n    EXIT' }), 'CHECK "Go."');
});

test('names: a VOICE header is VOICE id "Name" IN group [LOCKED] [UNROLLED]', () => {
  const voice = (header: string, detail = ''): Parts => ({ decl: `${header}\n  ABOUT: An extra voice.${detail}`, ratings: 'reason 3, pride 3, watcher 0, extra 2' });
  const plain = must(compile(script(voice('VOICE extra "Extra" IN head'))).voices['extra']);
  same({ locked: plain.locked, unrolled: plain.unrolled }, { locked: false, unrolled: false });
  const locked = must(compile(script(voice('VOICE extra "Extra" IN head LOCKED'))).voices['extra']);
  same({ locked: locked.locked, unrolled: locked.unrolled }, { locked: true, unrolled: false });
  const unrolled = must(compile(script(voice('VOICE extra "Extra" IN head UNROLLED'))).voices['extra']);
  same({ locked: unrolled.locked, unrolled: unrolled.unrolled }, { locked: false, unrolled: true });
  refuses(script(voice('VOICE extra "Extra" IN head UNROLLED LOCKED')), 'VOICE extra');
  refuses(script(voice('VOICE extra "Extra" IN nowhere')), 'VOICE extra');
  refuses(script(voice('VOICE extra "Extra" IN reason')), 'VOICE extra');
  refuses(script(voice('VOICE extra "Extra"')), 'VOICE extra');
  refuses(script(voice('VOICE extra IN head')), 'VOICE extra');
  refuses(script(voice('VOICE extra "Extra" IN head LOCKED LOCKED')), 'VOICE extra');
});

test('names: GROWS names a counter or an engine number and a divisor of at least 1; CAPPED names a meter', () => {
  const voice = (detail: string): Parts => ({ decl: `VOICE extra "Extra" IN head\n  ABOUT: An extra voice.\n  ${detail}`, ratings: 'reason 3, pride 3, watcher 0, extra 2' });
  for (const ok of ['GROWS: visits / 1', 'GROWS: defiance / 3', 'GROWS: leaves / 12', 'GROWS: stage / 1', 'GROWS: doors_tried / 2', 'GROWS: doors_untried / 2', 'GROWS: inked / 1', 'GROWS: month / 4', 'CAPPED: breath']) {
    accepts(script(voice(ok)));
  }
  same(must(compile(script(voice('GROWS: inked / 3'))).voices['extra']).grows, { kind: 'special', id: 'inked', per: 3 });
  for (const bad of ['GROWS: visits / 0', 'GROWS: visits / -1', 'GROWS: visits / 1.5', 'GROWS: visits', 'GROWS: breath / 2', 'GROWS: reason / 2', 'GROWS: nothing / 2', 'CAPPED: defiance', 'CAPPED: reason', 'CAPPED: nothing', 'CAPPED: leaves']) {
    refuses(script(voice(bad)), bad);
  }
});

test('names: a counter may go without a name only when it is bookkeeping', () => {
  accepts(script({ decl: 'COUNTER tally\n  ABOUT: Bookkeeping.' }));
  accepts(script({ decl: 'COUNTER tally "Tally"\n  ABOUT: Bookkeeping with a name.' }));
  for (const kind of ['CONDUCT', 'HABIT', 'PURSE']) {
    accepts(script({ decl: `COUNTER tally "Tally" ${kind}\n  ABOUT: Named.` }));
    refuses(script({ decl: `COUNTER tally ${kind}\n  ABOUT: Not named.` }), `COUNTER tally ${kind}`);
  }
  refuses(script({ decl: 'COUNTER tally "Tally" SECRET\n  ABOUT: No such kind.' }), 'COUNTER tally');
});

test('names: FEEDS names another counter; a counter may not feed itself, nor may feeding go round in a circle', () => {
  const counter = (id: string, feeds: string): string => `COUNTER ${id} "Tally ${id}" CONDUCT\n  ABOUT: Feeds ${feeds}.\n  FEEDS: ${feeds}`;
  const last = 'COUNTER cc "Tally cc" CONDUCT\n  ABOUT: The end of the line.';
  // Later declarations may be fed (the fixture's rank feeds use, declared after it), and a chain is fine.
  const story = compile(script({ decl: [counter('aa', 'bb'), counter('bb', 'cc'), last].join('\n\n') }));
  assert.equal(must(story.counters['aa']).feeds, 'bb');
  assert.equal(must(story.counters['bb']).feeds, 'cc');
  assert.equal(must(story.counters['cc']).feeds, undefined);
  accepts(script({ decl: [counter('aa', 'cc'), counter('bb', 'cc'), last].join('\n\n') }));

  refuses(script({ decl: counter('aa', 'aa') }), ['COUNTER aa', 'BUILD plain']);
  refuses(script({ decl: [counter('aa', 'bb'), counter('bb', 'aa')].join('\n\n') }), ['COUNTER aa', 'BUILD plain']);
  refuses(script({ decl: [counter('aa', 'bb'), counter('bb', 'cc'), counter('cc', 'aa')].join('\n\n') }), ['COUNTER aa', 'BUILD plain']);
  // A circle that the first counter merely leads into is still a circle.
  refuses(script({ decl: [counter('aa', 'bb'), counter('bb', 'cc'), counter('cc', 'bb')].join('\n\n') }), ['COUNTER aa', 'BUILD plain']);
  refuses(script({ decl: counter('aa', 'nothing') }), 'FEEDS: nothing');
  refuses(script({ decl: counter('aa', 'breath') }), 'FEEDS: breath');
  refuses(script({ decl: counter('aa', 'leaves') }), 'FEEDS: leaves');
});

test('names: an IDEA needs a PROMPT, and a RESULT unless it is ENDLESS; MINUTES is gone', () => {
  accepts(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: No plan.' }));
  accepts(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  ENDLESS: yes' }));
  accepts(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  ENDLESS: yes\n  WHILE: reason +1' }));
  refuses(script({ decl: 'IDEA plan "A Plan"\n  RESULT: No plan.' }), ['IDEA plan', 'No plan.']);
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.' }), ['IDEA plan', 'A plan.']);
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  WHILE: reason -1\n  AFTER: pride +1' }), ['IDEA plan', 'AFTER']);
  refuses(script({ decl: 'IDEA plan "A Plan"\n  ENDLESS: yes' }), ['IDEA plan', 'ENDLESS']);
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  MINUTES: 30\n  RESULT: No plan.' }), 'MINUTES: 30', /> faircopy/);
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: No plan.\n  WHILE: nothing -1' }), 'WHILE: nothing');
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: No plan.\n  AFTER: defiance +1' }), 'AFTER: defiance');
});

test('names: a CHAPTER needs NUMBER and MONTH (1 to 12); WEEK is gone', () => {
  const chapter = (...details: string[]): string => ['CHAPTER two "Two"', ...details.map((x) => `  ${x}`)].join('\n');
  for (const month of [1, 2, 11, 12]) {
    assert.equal(must(compile(script({ decl: chapter('NUMBER: 2', `MONTH: ${month}`, 'DATE: Later') })).chapters['two']).month, month);
  }
  refuses(script({ decl: chapter('MONTH: 2', 'DATE: Later') }), ['CHAPTER two', 'DATE: Later']);
  refuses(script({ decl: chapter('NUMBER: 2', 'DATE: Later') }), ['CHAPTER two', 'DATE: Later']);
  for (const bad of ['0', '13', '-1', '1.5', 'May']) {
    refuses(script({ decl: chapter('NUMBER: 2', `MONTH: ${bad}`, 'DATE: Later') }), `MONTH: ${bad}`);
  }
  refuses(script({ decl: chapter('NUMBER: 2', 'MONTH: 2', 'WEEK: 3', 'DATE: Later') }), 'WEEK: 3');
  refuses(script({ decl: chapter('NUMBER: 2', 'WEEK: 3', 'DATE: Later') }), ['CHAPTER two', 'DATE: Later']);
});

test('names: a COINCIDENCE stands at the left margin with exactly one TEXT line', () => {
  accepts(script({ begin: SETS, decl: 'COINCIDENCE IF dark\n  TEXT: A lamp went past.' }));
  refuses(script({ decl: 'COINCIDENCE' }), 'COINCIDENCE');
  refuses(script({ decl: 'COINCIDENCE\n  ABOUT: Not a text.' }), ['COINCIDENCE', 'Not a text']);
  refuses(script({ decl: 'COINCIDENCE\n  TEXT: A lamp went past.\n  TEXT: And another.' }), ['COINCIDENCE', 'And another']);
  refuses(script({ decl: 'COINCIDENCE\n  TEXT:' }), ['COINCIDENCE', 'TEXT:']);
  refuses(script({ decl: 'COINCIDENCE IF has(nothing)\n  TEXT: A lamp went past.' }), 'COINCIDENCE IF has(nothing)');
  refuses(script({ bench: 'COINCIDENCE\n  TEXT: Inside a node.\nEXIT' }), ['COINCIDENCE', 'Inside a node']);
});

test('names: RULES has only its five keys; an old one is reported as removed', () => {
  refuses(script({ rules: 'RULES\n  SPEED: 3' }), 'SPEED: 3');
  refuses(script({ rules: 'RULES\n  max_rating: 6' }), 'max_rating');
  for (const old of ['XP_PER_POINT', 'IDEA_SLOTS', 'SECONDS_PER_LINE']) {
    refuses(script({ rules: `RULES\n  ${old}: 3` }), `${old}: 3`, /removed/i);
  }
});

test('names: "> xp" and "> clock" are gone, and the error says so', () => {
  refuses(script({ bench: '> xp 5\nEXIT' }), '> xp 5', /no longer|removed|gone/i);
  refuses(script({ bench: '> clock 2\nEXIT' }), '> clock 2', /no longer|removed|gone/i);
});

test('names: "> point" needs a number of at least 1, "> faircopy" takes nothing, and an unknown effect is an error', () => {
  same(
    opsOf(benchOf(acceptsBench('> point 3\n> faircopy\nEXIT')), 'fx').map((op) => op.fx),
    [{ fx: 'point', n: 3 }, { fx: 'faircopy' }],
  );
  // The contract: hurt and heal take a positive n, add and raise may be negative.
  acceptsBench('> hurt breath 1\n> heal breath 1\n> add defiance -3\n> raise reason -2\nEXIT');
  const wrong = ['> hurt breath 0', '> hurt breath -1', '> heal breath 0', '> heal breath -1', '> hurt breath', '> add defiance', '> add defiance 1.5', '> raise reason', '> give', '> set', '> set two words', '> move'];
  for (const bad of [...wrong, '> point 0', '> point -1', '> point', '> point one', '> point 1.5', '> faircopy joke', '> faircopy 1', '> dance 2', '> sets dark', '>']) {
    const text = script({ bench: `NARRATOR: Before.\n${bad}\nEXIT` });
    const line = lineOf(text, 'NARRATOR: Before.') + 1;
    const errors = errorsIn(lint(text));
    assert.ok(
      errors.some((x) => x.line === line),
      `"${bad}" should be an error on line ${line}; found:\n${show(errors).join('\n')}`,
    );
  }
});

test('names: an effect must name the right kind of thing', () => {
  const bad = ['> give nothing', '> take errand', '> offer apple', '> task joke', '> done nothing', '> raise clerk 1', '> raise breath 1', '> move t.nowhere', '> move t.bench', '> chapter nine', '> chapter out', '> add breath 1', '> add reason 1', '> add leaves 1', '> hurt defiance 1', '> heal reason 1', '> hurt nothing 1'];
  for (const effect of bad) refuses(script({ bench: `${effect}\nEXIT` }), effect);
  const hits = refuses(script({ bench: '> give aple\nEXIT' }), '> give aple');
  assert.ok(
    hits.some((x) => x.message.includes('apple')),
    show(hits).join('\n'),
  );
  // The same words in an item's USE line are checked the same way.
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  USE: heal defiance 1' }), 'USE: heal defiance');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  USE: xp 5' }), 'USE: xp 5');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  BONUS: defiance +1' }), 'BONUS: defiance');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  BONUS: nothing +1' }), 'BONUS: nothing');
});

test('names: a BUILD must rate every voice, each from 0 to MAX_RATING', () => {
  accepts(script({ ratings: 'reason 0, pride 6, watcher 0' }));
  refuses(script({ ratings: 'reason 3, pride 3' }), 'RATINGS: reason 3, pride 3');
  refuses(script({ ratings: 'reason 3, pride 7, watcher 0' }), 'pride 7');
  refuses(script({ ratings: 'reason -1, pride 3, watcher 0' }), 'reason -1');
  refuses(script({ ratings: 'reason 2.5, pride 3, watcher 0' }), 'reason 2.5');
  refuses(script({ ratings: 'reason 3, pride 3, watcher 0, nobody 2' }), 'nobody 2');
  refuses(script({ ratings: 'reason 3, pride 3, watcher 0, breath 2' }), 'breath 2');
  // The ceiling is the script's own MAX_RATING, wherever RULES is written.
  accepts(script({ rules: 'RULES\n  MAX_RATING: 8', ratings: 'reason 8, pride 7, watcher 0' }));
  refuses(script({ rules: 'RULES\n  MAX_RATING: 8', ratings: 'reason 9, pride 7, watcher 0' }), 'reason 9');
  refuses(script({ rules: 'RULES\n  MAX_RATING: 4', ratings: 'reason 5, pride 3, watcher 0' }), 'reason 5');
  refuses(script({ more: 'RULES\n  MAX_RATING: 4', ratings: 'reason 5, pride 3, watcher 0' }), 'reason 5');
  // A second build is held to the same rule.
  refuses(script({ decl: 'BUILD other "Other"\n  ABOUT: Forgets a voice.\n  RATINGS: reason 2, watcher 1' }), ['BUILD other', 'RATINGS: reason 2, watcher 1']);
});

test('names: a flag may not share a name with a voice, meter, counter, engine number or built-in', () => {
  for (const id of ['reason', 'watcher', 'breath', 'defiance', 'visits', 'leaves', 'stage', 'doors_tried', 'doors_untried', 'month', 'inked', 'narrator', 'k', 'file']) {
    refuses(script({ bench: `> set ${id}\nEXIT` }), `> set ${id}`);
    refuses(script({ bench: `> unset ${id}\nEXIT` }), `> unset ${id}`);
  }
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  BONUS: set reason' }), 'BONUS: set reason');
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: None.\n  AFTER: set breath' }), 'AFTER: set breath');
  // Declared after it is used as a flag, the clash is still a clash.
  refuses(script({ bench: '> set tally\nEXIT', more: 'COUNTER tally\n  ABOUT: Declared late.' }));
});

test('names: a before_ flag must name an ending, cannot be set by the script, and counts as set by the game', () => {
  const text = script({ bench: 'IF before_out\n  NARRATOR: You have been here before.\nEXIT' });
  assert.deepEqual(show(lint(text, {}, true)), [], 'reading before_<ending> is neither an unset flag nor anything else');
  refuses(script({ bench: 'IF before_nothing\n  NARRATOR: No such ending.\nEXIT' }), 'IF before_nothing');
  refuses(script({ bench: 'IF before_\n  NARRATOR: No ending at all.\nEXIT' }), 'IF before_');
  refuses(script({ bench: '> set before_out\nEXIT' }), '> set before_out');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  BONUS: set before_out' }), 'BONUS: set before_out');
  refuses(script({ decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: None.\n  AFTER: set before_out' }), 'AFTER: set before_out');
  refuses(script({ decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  USE: set before_out' }), 'USE: set before_out');
});

test('names: both sides of a comparison must be numbers; a number alone is true when above zero', () => {
  for (const ok of ['reason > pride', '2 < defiance', 'breath == visits', 'leaves >= stage', 'defiance', '!reason', 'breath and inked', 'defiance >= 1 and dark']) {
    acceptsBench(`IF ${ok}\n  NARRATOR: Yes.\nEXIT`);
  }
  for (const bad of ['dark > 2', '2 > dark', 'dark == lit', 'has(apple) == 1', 'seen(t.begin) > 0', 'before_out >= 1', 'apple > 1', 'reason >', '> 2', 'reason = 2', 'reason => 2']) {
    refuses(script({ begin: SETS, bench: `IF ${bad}\n  NARRATOR: Yes.\nEXIT` }), `IF ${bad}`);
  }
});

test('names: an unknown id is an error that suggests the closest known one', () => {
  const suggests = (parts: Parts, needle: string, known: string): void => {
    const hits = refuses(script(parts), needle);
    assert.ok(
      hits.some((x) => x.message.includes(known)),
      `expected "${known}" to be suggested:\n${show(hits).join('\n')}`,
    );
  };
  suggests({ bench: 'NARRATOR: On.\n-> t.bensh' }, '-> t.bensh', 't.bench');
  suggests({ bench: 'IF has(appel)\n  NARRATOR: Yes.\nEXIT' }, 'has(appel)', 'apple');
  suggests({ bench: 'IF seen(t.begni)\n  NARRATOR: Yes.\nEXIT' }, 'seen(t.begni)', 't.begin');
  suggests({ bench: 'IF mulling(jokes)\n  NARRATOR: Yes.\nEXIT' }, 'mulling(jokes)', 'joke');
  suggests({ bench: 'IF done(erand)\n  NARRATOR: Yes.\nEXIT' }, 'done(erand)', 'errand');
  suggests({ bench: '> move t.hell\nEXIT' }, '> move t.hell', 't.hall');
  suggests({ bench: '> chapter onne\nEXIT' }, '> chapter onne', 'one');
  suggests({ bench: 'END oute' }, 'END oute', 'out');
  suggests({ hall: 'WAY door "A door" -> t.hal' }, 'WAY door', 't.hall');
  suggests({ hall: 'SPOT lamp "A lamp" AS clerc -> t.bench' }, 'SPOT lamp', 'clerk');
  // The questions take the kind of thing they ask about, and no other.
  for (const bad of ['has(joke)', 'idea(apple)', 'mulling(errand)', 'task(joke)', 'done(apple)', 'seen(t.hall)', 'seen(bench)', 'has()', 'knows(apple)']) {
    refuses(script({ bench: `IF ${bad}\n  NARRATOR: Yes.\nEXIT` }), `IF ${bad}`);
  }
});

test('names: the order on a SPOT line is anchor, label, AS, ->, ONCE, IF; a SPOT opens a node and a WAY leads to a location', () => {
  const hall = (line: string): Parts => ({ begin: SETS, hall: line });
  for (const ok of ['SPOT lamp "A lamp" -> t.bench', 'SPOT lamp "A lamp" AS clerk -> t.bench', 'SPOT lamp "A lamp" -> t.bench ONCE', 'SPOT lamp "A lamp" AS clerk -> t.bench ONCE IF dark', 'WAY door "A door" -> t.hall', 'WAY door "A door" -> t.hall IF dark', 'ENTER -> t.bench', 'ENTER -> t.bench IF dark and !lit', 'ART hall_dim IF dark']) {
    accepts(script(hall(ok)));
  }
  for (const bad of [
    'SPOT lamp "A lamp" -> t.bench IF dark ONCE',
    'SPOT lamp "A lamp" ONCE -> t.bench',
    'SPOT lamp "A lamp" -> t.bench AS clerk',
    'SPOT "A lamp" lamp -> t.bench',
    'SPOT lamp "A lamp"',
    'SPOT lamp "A lamp" AS nobody -> t.bench',
    'SPOT lamp "A lamp" AS reason -> t.bench',
    'SPOT lamp "A lamp" -> t.hall',
    'SPOT lamp "A lamp" -> t.nowhere',
    'WAY door "A door" -> t.bench',
    'WAY door "A door" -> t.nowhere',
    'WAY door "A door" -> t.hall ONCE',
    'WAY door "A door" AS clerk -> t.hall',
    'ENTER -> t.hall',
    'ENTER -> t.nowhere',
    'ENTER t.bench',
  ]) {
    refuses(script(hall(bad)), bad);
  }
});

// ================================================================ validateStory

test('validate: a node or location that cannot be reached from START is a warning, and an error with strict', () => {
  const text = script({
    more: d`
      NODE t.orphan
        NARRATOR: Nobody comes here.
        -> t.further

      NODE t.further
        NARRATOR: Nor here: the only way in is from a node nobody reaches.
        EXIT

      LOCATION t.attic "The attic"
        ART attic
        ABOUT: Nobody comes up here.
        SPOT trunk "A trunk" -> t.bench
  `,
  });
  const story = compile(text);
  const lax = validateStory(story);
  assert.deepEqual(show(errorsIn(lax)), []);
  for (const id of ['t.orphan', 't.further', 't.attic']) {
    assert.ok(
      warningsIn(lax).some((x) => x.message.includes(id)),
      `a warning about ${id}:\n${show(lax).join('\n')}`,
    );
  }
  assert.equal(warningsIn(lax).length, 3, show(lax).join('\n'));
  assert.equal(must(warningsIn(lax).find((x) => x.message.includes('t.orphan'))).line, lineOf(text, 'NODE t.orphan'));
  assert.equal(must(warningsIn(lax).find((x) => x.message.includes('t.attic'))).file, FILE_NAME);

  const strict = validateStory(story, {}, { strict: true });
  for (const id of ['t.orphan', 't.further', 't.attic']) {
    assert.ok(
      errorsIn(strict).some((x) => x.message.includes(id)),
      `an error about ${id}:\n${show(strict).join('\n')}`,
    );
  }
  assert.equal(errorsIn(strict).length, 3);
  assert.equal(warningsIn(strict).length, 0);
});

test('validate: gotos, moves anywhere in a reachable node, ENTER lines, spots, ways and ZERO nodes all make things reachable', () => {
  const text = script({
    decl: 'METER nerve "Nerve" BASE 3\n  ABOUT: Nerve.\n  ZERO -> t.faint',
    hall: 'WAY arch "The yard" -> t.yard IF seen(t.bench)',
    bench: d`
      IF defiance > 5
        CHOICE
          * "Down." ONCE
            > move t.cellar
            EXIT
      -> t.next
    `,
    more: d`
      LOCATION t.yard "The yard"
        ART yard
        ABOUT: A yard.
        ENTER -> t.arrive IF seen(t.gate)
        SPOT gate "The gate" -> t.gate ONCE
        WAY door "Inside" -> t.hall

      LOCATION t.cellar "The cellar"
        ART cellar
        ABOUT: A cellar.
        SPOT barrel "A barrel" -> t.barrel
        WAY stairs "Up" -> t.loft IF seen(t.barrel)

      LOCATION t.loft "The loft"
        ART loft
        ABOUT: A loft.
        WAY stairs "Down" -> t.cellar

      NODE t.next
        EXIT

      NODE t.arrive
        EXIT

      NODE t.gate
        EXIT

      NODE t.barrel
        EXIT

      NODE t.faint
        NARRATOR: Down.
        IF nerve <= 0
          -> t.carried
        RETURN

      NODE t.carried
        END out
    `,
  });
  assert.deepEqual(show(lint(text, {}, true)), []);
});

test('validate: a flag that is read and never set is an error, wherever it is read', () => {
  const reads: [string, Parts][] = [
    ['IF ghost', { bench: 'IF ghost\n  NARRATOR: Yes.\nEXIT' }],
    ['"Go." IF !ghost', { bench: 'CHOICE\n  * "Go." IF !ghost\n    EXIT\nEXIT' }],
    ['MOD +1 IF ghost', { bench: 'ROLL reason 3 "Try"\n  MOD +1 IF ghost "A ghost"\n  PASS\n    EXIT\n  FAIL\n    EXIT' }],
    ['SPOT lamp', { hall: 'SPOT lamp "A lamp" -> t.bench IF ghost' }],
    ['WAY door', { hall: 'WAY door "A door" -> t.hall IF ghost or seen(t.bench)' }],
    ['ENTER -> t.bench', { hall: 'ENTER -> t.bench IF ghost' }],
    ['ART hall_dim', { hall: 'ART hall_dim IF ghost' }],
    ['COINCIDENCE IF ghost', { decl: 'COINCIDENCE IF ghost\n  TEXT: A lamp went past.' }],
  ];
  for (const [needle, parts] of reads) {
    const text = script(parts);
    const story = compile(text);
    const errors = errorsIn(validateStory(story));
    assert.ok(
      errors.some((x) => x.message.includes('ghost') && x.line === lineOf(text, needle)),
      `${needle}: expected an error about "ghost" on line ${lineOf(text, needle)}; found:\n${show(errors).join('\n') || '(nothing)'}`,
    );
  }
  // Unsetting is not setting.
  const text = script({ begin: '> unset ghost\nEXIT', bench: 'IF ghost\n  NARRATOR: Yes.\nEXIT' });
  assert.ok(errorsIn(validateStory(compile(text))).some((x) => x.message.includes('ghost')));
});

test('validate: a flag set by "> set", by an item\'s BONUS or USE, or by an idea\'s WHILE or AFTER counts as set', () => {
  const read = 'IF ghost\n  NARRATOR: Yes.\nEXIT';
  const setters: Parts[] = [
    { begin: '> set ghost\nEXIT' },
    { decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  BONUS: set ghost' },
    { decl: 'ITEM pen "A pen"\n  ABOUT: A pen.\n  USE: set ghost' },
    { decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  WHILE: set ghost\n  RESULT: None.' },
    { decl: 'IDEA plan "A Plan"\n  PROMPT: A plan.\n  RESULT: None.\n  AFTER: set ghost' },
  ];
  for (const parts of setters) {
    // (A pen nobody is given and a plan nobody is offered are warned about; that is not what is being tested.)
    const found = lint(script({ ...parts, bench: read }), {}, true);
    assert.deepEqual(show(errorsIn(found)), []);
    assert.deepEqual(show(found.filter((x) => x.message.includes('ghost'))), []);
  }
});

test('validate: a flag that is set and never read is a warning, and stays one', () => {
  const text = script({ begin: '> set forgotten\nEXIT' });
  for (const strict of [false, true]) {
    const found = lint(text, {}, strict);
    assert.deepEqual(show(errorsIn(found)), []);
    assert.equal(warningsIn(found).length, 1, show(found).join('\n'));
    const warning = must(warningsIn(found)[0]);
    assert.ok(warning.message.includes('forgotten'));
    assert.equal(warning.line, lineOf(text, '> set forgotten'));
  }
  // Read anywhere, it is in order.
  assert.deepEqual(show(lint(script({ begin: '> set forgotten\nEXIT', hall: 'SPOT lamp "A lamp" -> t.bench IF forgotten' }))), []);
});

test('validate: every location needs a SPOT or WAY with no IF and no ONCE', () => {
  const yard = (...lines: string[]): Parts => ({
    begin: SETS,
    hall: 'WAY arch "The yard" -> t.yard',
    more: ['LOCATION t.yard "The yard"', '  ART yard', '  ABOUT: A yard.', ...lines.map((x) => `  ${x}`)].join('\n'),
  });
  const always = (parts: Parts): Diagnostic[] => {
    const text = script(parts);
    const story = compile(text);
    return errorsIn(validateStory(story)).filter((x) => x.line === lineOf(text, 'LOCATION t.yard') || x.message.includes('t.yard'));
  };
  assert.equal(always(yard('SPOT gate "The gate" -> t.bench')).length, 0);
  assert.equal(always(yard('WAY door "Inside" -> t.hall')).length, 0);
  assert.equal(always(yard('SPOT gate "The gate" -> t.bench ONCE', 'WAY arch "Out" -> t.hall IF dark', 'WAY door "Inside" -> t.hall')).length, 0);
  assert.ok(always(yard('SPOT gate "The gate" -> t.bench ONCE')).length > 0, 'a ONCE spot is not always there');
  assert.ok(always(yard('SPOT gate "The gate" -> t.bench IF dark')).length > 0, 'a spot with a condition is not always there');
  assert.ok(always(yard('WAY door "Inside" -> t.hall IF dark')).length > 0, 'a way with a condition is not always there');
  assert.ok(always(yard('SPOT gate "The gate" -> t.bench ONCE', 'SPOT gate "The gate again" -> t.bench IF dark', 'WAY door "Inside" -> t.hall IF !dark')).length > 0);
  assert.ok(always(yard('ENTER -> t.bench')).length > 0, 'an ENTER line is not something to do');
});

test('validate: with the art\'s anchors known, every ART id must exist and every anchor must be in every picture the place lists', () => {
  const text = script({ begin: '> set dark\nEXIT', hall: 'ART hall_dim IF dark\nSPOT lamp "A lamp" AS clerk -> t.bench ONCE\nWAY arch "An arch" -> t.hall' });
  const story = compile(text);
  const point = { x: 1, y: 1, scale: 1 };
  const full = { bench: point, door: point, lamp: point, arch: point };
  const errors = (anchors: Record<string, Record<string, unknown>>): Diagnostic[] => errorsIn(validateStory(story, { anchors }));

  assert.deepEqual(show(validateStory(story)), [], 'without the art nothing is said about pictures');
  assert.deepEqual(show(validateStory(story, { anchors: { hall: full, hall_dim: full, unused: {} } })), []);

  const noDim = errors({ hall: full });
  assert.ok(
    noDim.some((x) => x.message.includes('hall_dim') && x.line === lineOf(text, 'ART hall_dim')),
    show(noDim).join('\n'),
  );
  assert.ok(errors({ hall_dim: full }).some((x) => /\bhall\b/.test(x.message)));

  // Each anchor in turn is missing from just one of the two pictures.
  for (const [anchor, needle] of [
    ['bench', 'SPOT bench'],
    ['lamp', 'SPOT lamp'],
    ['arch', 'WAY arch'],
  ] as const) {
    for (const picture of ['hall', 'hall_dim']) {
      const { [anchor]: _dropped, ...rest } = full;
      const found = errors({ hall: full, hall_dim: full, [picture]: rest });
      assert.equal(found.length, 1, `${anchor} missing from ${picture}:\n${show(found).join('\n')}`);
      assert.ok(must(found[0]).message.includes(anchor));
      assert.equal(must(found[0]).line, lineOf(text, needle));
    }
  }
});

test('validate: with the art\'s vocabulary known, a LOOK key or value it does not know is a warning', () => {
  const look = (words: string): string => script({ decl: `CHARACTER usher "The Usher"\n  ROLE: Door\n  LOOK: ${words}`, hall: 'SPOT post "The usher" AS usher -> t.bench' });
  const looks = { build: ['slight', 'stout'], head: ['bare', 'cap'] };
  assert.deepEqual(show(lint(look('build=stout head=cap'), { looks })), []);
  assert.deepEqual(show(lint(look('build=huge hat=tall'))), [], 'without the art nothing is said about looks');
  same(must(compile(look('build=huge hat=tall')).characters['usher']).look, { build: 'huge', hat: 'tall' });

  const text = look('build=huge head=cap hat=tall');
  const found = lint(text, { looks });
  assert.deepEqual(show(errorsIn(found)), []);
  assert.equal(warningsIn(found).length, 2, show(found).join('\n'));
  assert.ok(warningsIn(found).some((x) => x.message.includes('huge')));
  assert.ok(warningsIn(found).some((x) => x.message.includes('hat')));
  assert.ok(warningsIn(found).every((x) => x.line === lineOf(text, 'LOOK:') || x.line === lineOf(text, 'CHARACTER usher')));
});

test('validate: with the sounds known, an unknown one is a warning', () => {
  const text = script({ bench: '> sound lamp\n> sound door_slam\nEXIT' });
  assert.deepEqual(show(lint(text)), [], 'without the sound nothing is said about cues');
  assert.deepEqual(show(lint(text, { cues: ['lamp', 'door_slam', 'bell'] })), []);
  const found = lint(text, { cues: ['lamp'] });
  assert.deepEqual(show(errorsIn(found)), []);
  assert.equal(warningsIn(found).length, 1, show(found).join('\n'));
  assert.ok(must(warningsIn(found)[0]).message.includes('door_slam'));
  assert.equal(must(warningsIn(found)[0]).line, lineOf(text, '> sound door_slam'));
  assert.equal(warningsIn(lint(text, { cues: [] })).length, 2);
});

test('validate: a line of more than 600 characters and a label of more than 160 are warnings', () => {
  const words = (length: number): string => {
    const text = 'abc '.repeat(Math.ceil(length / 4) + 1).slice(0, length - 1);
    return `${text.trimEnd().padEnd(length - 1, 'x')}.`;
  };
  assert.equal(words(600).length, 600);
  assert.equal(words(161).length, 161);
  const body = (line: number, label: number): string => `NARRATOR: ${words(line)}\nCHOICE\n  * "${words(label)}"\n    EXIT`;
  assert.deepEqual(show(lint(script({ bench: body(600, 160) }))), []);

  const longLine = script({ bench: body(601, 160) });
  const lineFound = lint(longLine);
  assert.deepEqual(show(errorsIn(lineFound)), []);
  assert.equal(warningsIn(lineFound).length, 1, show(lineFound).join('\n').slice(0, 400));
  assert.equal(must(warningsIn(lineFound)[0]).line, lineOf(longLine, 'NARRATOR: abc'));

  const longLabel = script({ bench: body(600, 161) });
  const labelFound = lint(longLabel);
  assert.deepEqual(show(errorsIn(labelFound)), []);
  assert.equal(warningsIn(labelFound).length, 1, show(labelFound).join('\n').slice(0, 400));
  assert.equal(must(warningsIn(labelFound)[0]).line, lineOf(longLabel, '* "abc'));
});

test('validate: a line of a CHARACTER or of K that begins with a quotation mark is a warning', () => {
  for (const who of ['CLERK', 'K']) {
    const text = script({ bench: `${who}: "Good morning," and nothing more.\nEXIT` });
    const found = lint(text);
    assert.deepEqual(show(errorsIn(found)), []);
    assert.equal(warningsIn(found).length, 1, `${who}:\n${show(found).join('\n')}`);
    assert.equal(must(warningsIn(found)[0]).line, lineOf(text, `${who}: "Good`));
    // A quotation further in is nobody's business.
    assert.deepEqual(show(lint(script({ bench: `${who}: He said "good morning" and nothing more.\nEXIT` }))), []);
  }
  assert.deepEqual(show(lint(script({ bench: 'NARRATOR: "Good morning," somebody says behind you.\nEXIT' }))), []);
});

test('validate: the originality guard is an error: no voice, group, idea, meter or counter may take a name or an id from the other game', () => {
  const term = must(BORROWED_TERMS[0], 'a borrowed term');
  const id = must(
    BORROWED_TERMS.find((x) => x.includes(' ')),
    'a borrowed term of two words',
  )
    .toLowerCase()
    .replaceAll(' ', '_');
  const guarded = (text: string, needle: string): void => {
    const errors = errorsIn(validateStory(compile(text)));
    assert.ok(
      errors.some((x) => x.line === lineOf(text, needle)),
      `expected the guard to refuse line ${lineOf(text, needle)}; found:\n${show(errors).join('\n') || '(nothing)'}`,
    );
  };
  const extra = 'reason 3, pride 3, watcher 0, extra 2';
  guarded(script({ decl: `VOICE extra "${term}" IN head\n  ABOUT: Somebody else's voice.`, ratings: extra }), 'VOICE extra');
  guarded(script({ decl: `VOICE extra "${term.toUpperCase()}" IN head\n  ABOUT: Shouting does not make it ours.`, ratings: extra }), 'VOICE extra');
  guarded(script({ decl: `VOICE ${id} "Our Own Name" IN head\n  ABOUT: The id is borrowed.`, ratings: `reason 3, pride 3, watcher 0, ${id} 2` }), `VOICE ${id}`);
  guarded(script({ decl: `GROUP extra "${term}"\n  ABOUT: A borrowed group.` }), 'GROUP extra');
  guarded(script({ decl: `IDEA extra "${term}"\n  PROMPT: A borrowed idea.\n  RESULT: Still borrowed.` }), 'IDEA extra');
  guarded(script({ decl: `METER extra "${term}" BASE 2\n  ABOUT: A borrowed meter.` }), 'METER extra');
  guarded(script({ decl: `COUNTER extra "${term}" CONDUCT\n  ABOUT: A borrowed counter.` }), 'COUNTER extra');
  // The word itself is not forbidden: people may say it.
  assert.deepEqual(show(lint(script({ bench: `NARRATOR: There is a certain ${term.toLowerCase()} to it.\nEXIT` }))), []);
});

test('validate: a difficulty far outside the usual range is a warning, not an error', () => {
  const roll = (n: number): string => script({ bench: `ROLL reason ${n} "Try"\n  PASS\n    NARRATOR: Yes.\n  FAIL\n    NARRATOR: No.\nEXIT` });
  for (const usual of [1, 3, 5, 7, 9]) assert.deepEqual(show(lint(roll(usual))), []);
  const text = roll(40);
  const found = lint(text);
  assert.deepEqual(show(errorsIn(found)), []);
  assert.equal(warningsIn(found).length, 1, show(found).join('\n'));
  assert.equal(must(warningsIn(found)[0]).line, lineOf(text, 'ROLL reason 40'));
});

// ================================================================ storyStats

test('stats: the fixture, counted by hand', async () => {
  const story = must(parseStory(await loadStoryDir(FIXTURES)).story);
  const stats = storyStats(story);
  const c = stats.counts;
  same(
    { nodes: c.nodes, locations: c.locations, spots: c.spots, ways: c.ways, options: c.options, doors: c.doors, tagged: c.tagged, checks: c.checks, chosenChecks: c.chosenChecks, rolls: c.rolls, gatedLines: c.gatedLines, fileLines: c.fileLines },
    { nodes: 8, locations: 2, spots: 4, ways: 2, options: 14, doors: 1, tagged: 1, checks: 3, chosenChecks: 2, rolls: 1, gatedLines: 4, fileLines: 2 },
  );
  same(
    { characters: c.characters, voices: c.voices, ideas: c.ideas, items: c.items, tasks: c.tasks, endings: c.endings, coincidences: c.coincidences },
    { characters: 2, voices: 5, ideas: 2, items: 2, tasks: 1, endings: 2, coincidences: 3 },
  );
  same(stats.habits, [{ id: 'rank', name: 'Rank', options: 1 }]);
  assert.deepEqual(
    stats.voices.map((v) => v.id),
    ['reason', 'pride', 'lungs', 'accused', 'doorkeeper'],
  );
  const voice = (id: string): (typeof stats.voices)[number] => must(stats.voices.find((v) => v.id === id));
  same(
    { checks: voice('pride').checks, chosen: voice('pride').chosenChecks, rolls: voice('pride').rolls, difficulties: voice('pride').difficulties, lines: voice('pride').lines, gated: voice('pride').gatedLines },
    { checks: 1, chosen: 1, rolls: 0, difficulties: [3], lines: 1, gated: 0 },
  );
  same({ checks: voice('lungs').checks, chosen: voice('lungs').chosenChecks, rolls: voice('lungs').rolls, easiest: voice('lungs').easiest, hardest: voice('lungs').hardest, gated: voice('lungs').gatedLines }, { checks: 1, chosen: 0, rolls: 1, easiest: 2, hardest: 2, gated: 1 });
  same({ checks: voice('doorkeeper').checks, easiest: voice('doorkeeper').easiest, median: voice('doorkeeper').median, lines: voice('doorkeeper').lines }, { checks: 0, easiest: null, median: null, lines: 1 });
  // No fixture node belongs to a chapter by its id, so everything is "other".
  assert.equal(must(stats.chapters[stats.chapters.length - 1]).id, 'other');
  assert.equal(must(stats.chapters[stats.chapters.length - 1]).fileLines, 2);
  assert.equal(c.flags, stats.flags.length);
});

test('stats: coincidences, options carrying each habit, DOOR options and FILE lines per chapter', () => {
  const story = compile(
    script({
      begin: SETS,
      decl: d`
        COUNTER haste "Haste" HABIT
          ABOUT: Times he left early.

        COUNTER oration "Oration" HABIT
          ABOUT: Speeches. No option carries it.

        CHAPTER two "The Office"
          NUMBER: 2
          MONTH: 2
          DATE: Later

        COINCIDENCE
          TEXT: A door opened.

        COINCIDENCE IF dark
          TEXT: A lamp went past.
      `,
      bench: '-> one.a',
      more: d`
        NODE one.a
          FILE: The accused arrived.
          CHOICE
            * "I am the senior clerk." TAG rank
              FILE: The accused stated his rank.
            * CHECK pride 3 "Stand up when you speak to me." DOOR TAG rank
              PASS
                NARRATOR: He stands.
              FAIL
                FILE: The accused raised his voice.
            * [Leave at once.] ONCE DOOR TAG haste
              -> two.a
          -> two.a

        NODE two.a
          FILE: The accused left.
          CHOICE
            * [Go back.] DOOR
              -> one.a
            * [Stop.]
              END out
      `,
    }),
  );
  const stats = storyStats(story);
  assert.equal(stats.counts.coincidences, 2);
  assert.equal(stats.counts.doors, 3);
  assert.equal(stats.counts.tagged, 3);
  assert.equal(stats.counts.options, 5);
  assert.equal(stats.counts.fileLines, 4);
  same(stats.habits, [
    { id: 'rank', name: 'Rank', options: 2 },
    { id: 'haste', name: 'Haste', options: 1 },
    { id: 'oration', name: 'Oration', options: 0 },
  ]);
  same(
    stats.chapters.map((x) => ({ id: x.id, number: x.number, nodes: x.nodes, fileLines: x.fileLines, options: x.options, checks: x.checks })),
    [
      { id: 'one', number: 1, nodes: 1, fileLines: 3, options: 3, checks: 1 },
      { id: 'two', number: 2, nodes: 1, fileLines: 1, options: 2, checks: 0 },
      { id: 'other', number: null, nodes: 3, fileLines: 0, options: 0, checks: 0 },
    ],
  );
  const printed = formatStats(stats);
  assert.equal(typeof printed, 'string');
  for (const word of ['Rank', 'Haste', 'Oration']) assert.ok(printed.includes(word), `the printed stats name the habit ${word}`);
  assert.match(printed, /coincidence/i);
  assert.match(printed, /door/i);
});

// ================================================================ the lint-story script

function runLint(...args: string[]): { status: number | null; output: string } {
  const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'lint-story.ts'), ...args], { cwd: ROOT, encoding: 'utf8' });
  return { status: run.status, output: `${run.stdout}\n${run.stderr}` };
}

/**
 * Scripts for the checker's own tests. They have no places, no looks and no
 * sounds, so they come out the same whether or not the art and the sound
 * exist yet (the checker tests against those when it can load them).
 */
const BARE = 'GROUP head "The Head"\n  ABOUT: What thinks.\n\nVOICE reason "Reason" IN head\n  ABOUT: Adds things up.\n\nENDING out "Out"\n  ABOUT: He left.\n\nBUILD plain "Plain"\n  ABOUT: Plain.\n  RATINGS: reason 2\n\nSTART -> a.begin\n\nNODE a.begin\n  NARRATOR: Somebody must have been telling lies about him.\n  END out\n';

function folderOf(files: Readonly<Record<string, string>>): string {
  const dir = tempDir();
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  return dir;
}

test('lint-story: a clean script passes, strictly too, and --stats prints the numbers', () => {
  const dir = folderOf({ 'a.docket': BARE });
  const plain = runLint(dir, '--strict');
  assert.equal(plain.status, 0, plain.output);
  assert.doesNotMatch(plain.output, /\b(error|warning) {2}/);
  const stats = runLint(dir, '--strict', '--stats');
  assert.equal(stats.status, 0, stats.output);
  assert.ok(stats.output.length > plain.output.length, 'the stats are printed');
  assert.match(stats.output, /coincidence/i);
});

test('lint-story: refuses a folder with an error, naming the file and the line', () => {
  const dir = folderOf({ 'a.docket': BARE, 'zz-extra.docket': '// one more node\nNODE a.extra\n  NOBODY: Hello.\n  END out\n' });
  const run = runLint(dir);
  assert.notEqual(run.status, 0, run.output);
  assert.match(run.output, /zz-extra\.docket:3\b.*error/, run.output);
  assert.doesNotMatch(run.output, /^a\.docket:\d+ +error/m, 'the sound file is not blamed');
});

test('lint-story: an unreachable node is let through with a warning, and refused with --strict', () => {
  const dir = folderOf({ 'a.docket': BARE, 'zz-extra.docket': 'NODE a.orphan\n  NARRATOR: Nobody comes here.\n  END out\n' });
  const lax = runLint(dir);
  assert.equal(lax.status, 0, lax.output);
  assert.match(lax.output, /zz-extra\.docket:1\b.*warning.*a\.orphan/, lax.output);
  const strict = runLint(dir, '--strict');
  assert.notEqual(strict.status, 0, strict.output);
  assert.match(strict.output, /zz-extra\.docket:1\b.*error.*a\.orphan/, strict.output);
});

test('lint-story: an empty folder, a missing folder and an unknown option are refused', () => {
  assert.notEqual(runLint(tempDir()).status, 0);
  assert.notEqual(runLint(path.join(tempDir(), 'missing')).status, 0);
  assert.notEqual(runLint(folderOf({ 'a.docket': BARE }), '--stricter').status, 0);
});

test('lint-story: the fixture has nothing wrong with it but pictures and sounds the game does not have', () => {
  // The fixture names pictures, anchors and a sound of its own invention. With
  // no art and no sound to check against it is clean; once they can be loaded,
  // the only things said about it are that those pictures, anchors and sounds
  // are not the game's. Either way nothing else is wrong with it.
  const run = runLint(FIXTURES, '--strict', '--stats');
  const problems = run.output.split('\n').filter((line) => /^\S+:\d+ {2}(error|warning) {2}/.test(line));
  const others = problems.filter((line) => !/picture|anchor|sound/i.test(line));
  assert.deepEqual(others, []);
  assert.equal(run.status, problems.some((line) => / {2}error {2}/.test(line)) ? 1 : 0);
  assert.match(run.output, /Rank/, 'the stats are printed whether or not the pictures exist');
});

test('lint-story: --anchors, --looks and --cues list what the art and the sound know, or say that they are not there', () => {
  for (const flagName of ['--anchors', '--looks', '--cues']) {
    const run = runLint(flagName);
    const lines = run.output.split('\n').filter((line) => line.trim() !== '');
    assert.ok(lines.length >= 1, `${flagName} prints a heading`);
    if (run.status !== 0) assert.match(run.output, /^note: /m, `${flagName} failed without saying why:\n${run.output}`);
    else assert.ok(lines.length >= 2, `${flagName} lists something:\n${run.output}`);
    // Listing is all it does: nothing is checked.
    assert.doesNotMatch(run.output, / {2}(error|warning) {2}/);
  }
});
