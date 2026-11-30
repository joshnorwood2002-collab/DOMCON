// Tests for the two parts that touch the disk: the loader, and the checker
// as the writers run it (node scripts/lint-story.ts), exit code and all.
//
// The scripts used here have no places, no looks and no sounds, so they come
// out the same whether or not the art and the sound exist yet.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadStoryDir } from './load.ts';
import { parseStory } from './parse.ts';

const LINT = fileURLToPath(new URL('../../scripts/lint-story.ts', import.meta.url));
const made: string[] = [];

after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function folder(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'docket-'));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

function lint(...args: string[]): { code: number | null; out: string; err: string; lines: string[] } {
  const run = spawnSync(process.execPath, [LINT, ...args], { encoding: 'utf8' });
  return { code: run.status, out: run.stdout, err: run.stderr, lines: run.stdout.split('\n').filter((line) => line !== '') };
}

const DECLARATIONS = `RULES
  PENCIL_SLOTS: 3
GROUP head "The Head"
VOICE reason "Reason" IN head
ENDING out "Out"
BUILD plain "Plain"
  RATINGS: reason 2
START -> a.begin
`;

const CLEAN = `NODE a.begin
  NARRATOR: Somebody must have been telling lies about you.
  END out
`;

test('loadStoryDir: every .docket file directly in the folder, sorted by name', async () => {
  const dir = folder({
    'b-nodes.docket': 'NODE a.b\n  EXIT\n',
    'a-declarations.docket': '// first\n',
    '10-late.docket': '// 10\n',
    '2-early.docket': '// 2\n',
    'notes.txt': 'not a script',
    'draft.docket.bak': 'not a script either',
    'deeper/c.docket': 'NODE a.c\n  EXIT\n',
  });
  mkdirSync(path.join(dir, 'folder.docket'));
  const files = await loadStoryDir(dir);
  assert.deepEqual(files.map((file) => file.name), ['10-late.docket', '2-early.docket', 'a-declarations.docket', 'b-nodes.docket']);
  assert.equal(files[3]?.text, 'NODE a.b\n  EXIT\n');
  assert.deepEqual(await loadStoryDir(folder({})), []);
  await assert.rejects(loadStoryDir(path.join(dir, 'missing')));
});

test('loadStoryDir: what it loads is what parseStory takes', async () => {
  const files = await loadStoryDir(folder({ '1.docket': DECLARATIONS, '2.docket': CLEAN }));
  const { story, diagnostics } = parseStory(files);
  assert.deepEqual(diagnostics, []);
  assert.equal(story?.nodes['a.begin']?.source.file, '2.docket');
});

test('lint-story: a clean script exits 0 with a one-line summary', () => {
  const dir = folder({ '1.docket': DECLARATIONS, '2.docket': CLEAN });
  const run = lint(dir);
  assert.equal(run.code, 0, run.out + run.err);
  assert.match(run.lines[run.lines.length - 1] ?? '', /^2 files in .+: 0 errors, 0 warnings: clean$/);
  assert.ok(run.lines.every((line) => !/ {2}(error|warning) {2}/.test(line)), run.out);
});

test('lint-story: problems are printed as file:line, severity and message, errors first, and the exit code is 1', () => {
  const dir = folder({
    '1.docket': DECLARATIONS,
    '2.docket': 'NODE a.begin\n  ROLL reason 14 "Try"\n    PASS\n    FAIL\n  NARRATOR: Hello.\n  CLERK: Who?\n  END out\n',
    '3.docket': 'NODE a.other\n  -> a.nowhere\n',
  });
  const run = lint(dir);
  assert.equal(run.code, 1);
  const problems = run.lines.filter((line) => / {2}(error|warning) {2}/.test(line));
  assert.deepEqual(
    problems.map((line) => /^(\S+) {2}(error|warning) {2}(.{20})/.exec(line)?.slice(1)),
    [
      ['2.docket:6', 'error', 'Nobody called CLERK '],
      ['3.docket:2', 'error', 'There is no node cal'],
      ['2.docket:2', 'warning', 'A difficulty of 14 i'],
    ],
  );
  assert.match(run.out, /the whole-story checks .* run once these errors are fixed/);
  assert.match(run.lines[run.lines.length - 1] ?? '', /^3 files in .+: 2 errors, 1 warning: not fit to build$/);
});

test('lint-story: --strict turns what cannot be reached into an error', () => {
  const dir = folder({ '1.docket': DECLARATIONS, '2.docket': CLEAN, '3.docket': 'NODE a.island\n  END out\n' });
  const lenient = lint(dir);
  assert.equal(lenient.code, 0, lenient.out);
  assert.match(lenient.out, /^3\.docket:1 {2}warning {2}The node "a\.island" can never be reached from START/m);
  assert.match(lenient.lines[lenient.lines.length - 1] ?? '', /: 0 errors, 1 warning: fit to build, with warnings$/);
  const strict = lint(dir, '--strict');
  assert.equal(strict.code, 1);
  assert.match(strict.out, /^3\.docket:1 {2}error {2}The node "a\.island" can never be reached from START/m);
  assert.match(strict.lines[strict.lines.length - 1] ?? '', /\(strict\): 1 error, 0 warnings: not fit to build$/);
  // The order of the arguments does not matter.
  assert.equal(lint('--strict', dir).code, 1);
});

test('lint-story: --stats prints the statistics, when the script compiles', () => {
  const dir = folder({ '1.docket': DECLARATIONS, '2.docket': CLEAN });
  const run = lint(dir, '--stats');
  assert.equal(run.code, 0, run.out);
  for (const heading of ['WORDS', 'CHAPTERS', 'COUNTS', 'VOICES', 'HABITS', 'FLAGS', 'LONGEST LINES']) assert.match(run.out, new RegExp(`^${heading}$`, 'm'));
  assert.match(run.out, /NARRATOR {2}Somebody must have been telling lies about you\./);
  const broken = lint(folder({ '1.docket': DECLARATIONS, '2.docket': 'NODE a.begin\n  NARRATOR: Hello.\n' }), '--stats');
  assert.equal(broken.code, 1);
  assert.match(broken.out, /no statistics, because the script has errors/);
  assert.doesNotMatch(broken.out, /^WORDS$/m);
});

test('lint-story: a script still written to the first draft of the rules is told what has gone, line by line', () => {
  const dir = folder({
    '1.docket': DECLARATIONS.replace('PENCIL_SLOTS: 3', 'XP_PER_POINT: 100'),
    '2.docket': 'IDEA joke "A Joke"\n  PROMPT: Suppose it is.\n  MINUTES: 10\n  RESULT: It is not.\nCHAPTER one "One"\n  NUMBER: 1\n  WEEK: 2\n',
    '3.docket': 'NODE a.begin\n  > chapter one\n  > clock 09:00\n  > xp 20\n  > offer joke\n  END out\n',
  });
  const run = lint(dir);
  assert.equal(run.code, 1);
  const problems = run.lines.filter((line) => / {2}(error|warning) {2}/.test(line));
  assert.deepEqual(
    problems.map((line) => /^(\S+) {2}(error|warning) {2}(.{24})/.exec(line)?.slice(1)),
    [
      ['1.docket:2', 'error', 'The rule XP_PER_POINT ha'],
      ['2.docket:3', 'error', 'MINUTES no longer exists'],
      ['2.docket:7', 'error', 'WEEK no longer exists: t'],
      ['3.docket:3', 'error', '"clock" no longer exists'],
      ['3.docket:4', 'error', '"xp" no longer exists: t'],
    ],
  );
  assert.match(run.lines[run.lines.length - 1] ?? '', /^3 files in .+: 5 errors, 0 warnings: not fit to build$/);
});

test('lint-story: a folder with no script, a folder that is not there, and options it does not know', () => {
  const empty = lint(folder({ 'notes.txt': 'nothing' }));
  assert.equal(empty.code, 1);
  assert.match(empty.err, /no \.docket files in .+: there is no script to check/);
  const missing = lint(path.join(tmpdir(), 'docket-no-such-folder'));
  assert.equal(missing.code, 1);
  assert.match(missing.err, /cannot read the script folder/);
  const unknown = lint('--strickt');
  assert.equal(unknown.code, 1);
  assert.match(unknown.err, /unknown option: --strickt/);
  assert.match(unknown.out, /usage: node scripts\/lint-story\.ts \[folder\] \[--strict\] \[--stats\] \[--anchors\] \[--looks\] \[--cues\]/);
  assert.equal(lint('--help').code, 0);
});

test('lint-story: --anchors, --looks and --cues list what there is, or say that it is not there yet', () => {
  const run = lint('--anchors', '--looks', '--cues');
  assert.match(run.out, /^PICTURES AND THEIR ANCHORS$/m);
  assert.match(run.out, /^LOOK KEYS AND VALUES$/m);
  assert.match(run.out, /^SOUNDS$/m);
  // 0 when the art and the sound could be listed; 1, with a note saying why, when they could not.
  if (run.code === 0) assert.doesNotMatch(run.out, /^note: /m);
  else {
    assert.equal(run.code, 1);
    assert.match(run.out, /^note: (anchors and looks|sound names) are not checked: src\/(art\/index|audio\/audio)\.ts (does not exist yet|could not be loaded)/m);
  }
  assert.equal(run.err, '');
});
