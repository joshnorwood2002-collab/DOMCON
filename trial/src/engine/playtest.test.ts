// The command-line playtest: that its report says what a writer needs, that
// its verdict follows the rules for the exit status, and that the command
// itself runs against the fixture and refuses arguments it does not know.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { bracesInFixedTexts, formatReport, verdict } from '../../scripts/playtest.ts';
import { sweep } from './bot.ts';
import { choice, corridorStory, end, exit, fx, go, makeStory, opt, say } from './testkit.ts';

const script = fileURLToPath(new URL('../../scripts/playtest.ts', import.meta.url));

function run(...args: string[]): { status: number | null; out: string; err: string } {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

test('a healthy sweep passes, strictly or not', () => {
  // Long enough for the corridor's rare second ending to turn up (see bot.test.ts), or a strict playtest would rightly complain.
  const report = sweep(corridorStory(), { runs: 4000 });
  assert.deepEqual(verdict(report, false), { ok: true, reasons: [] });
  assert.deepEqual(verdict(report, true), { ok: true, reasons: [] });
  const text = formatReport(corridorStory(), report, 'a test', false);
  assert.match(text, /4000 runs/);
  assert.match(text, /finished 4000, stuck 0, errors 0/);
  assert.match(text, /walked_out\s+\d+\s+[\d.]+%/);
  assert.match(text, /carried_out\s+\d+\s+[\d.]+%\n/);
  assert.match(text, /nodes: none/);
});

test('a short sweep that misses a rare ending passes, but not strictly', () => {
  const report = sweep(corridorStory(), { runs: 60 });
  assert.deepEqual(report.endingsNeverReached, ['carried_out']);
  assert.equal(verdict(report, false).ok, true);
  assert.deepEqual(verdict(report, true), { ok: false, reasons: ['1 ending(s) never reached'] });
});

test('stuck runs and errors fail the playtest and are printed with the command that replays them', () => {
  const story = makeStory({
    endings: ['out'],
    locations: { 'a.hall': { spots: ['a.desk'], ways: [{ to: 'b.cell', label: 'A side door' }] }, 'b.cell': { spots: ['b.wall'] } },
    nodes: {
      'a.begin': [fx('move a.hall'), exit()],
      'a.desk': [choice(opt('Sign out', [end('out')]), opt('Open the trapdoor', [go('a.cellar')]), opt('Not yet', [exit()]))],
      'b.wall': [say('It is a wall.'), exit()],
    },
  });
  const report = sweep(story, { runs: 40 });
  const result = verdict(report, false);
  assert.equal(result.ok, false);
  assert.equal(result.reasons.length, 2);
  const text = formatReport(story, report, 'a test', false);
  assert.match(text, /STUCK/);
  assert.match(text, /ERRORS/);
  const stuck = report.stuck[0];
  assert.ok(stuck);
  assert.ok(text.includes(`replay: node scripts/playtest.ts --seed ${stuck.seed} --policy ${stuck.policy} --build plain`));
  assert.match(text, /a\.cellar/);
});

test('a text shown with a brace still in it fails the playtest, and the run is printed with the command that replays it', () => {
  const story = makeStory({
    endings: ['out'],
    nodes: { 'a.begin': [say('{She} rang, and {K}. answered.'), choice(opt('Leave {her} to it', [end('out')]))] },
  });
  const report = sweep(story, { runs: 12 });
  assert.equal(report.finished, 12, 'the runs themselves are healthy');
  assert.deepEqual(verdict(report, false), { ok: false, reasons: ['12 run(s) showed a text with a brace still in it'] });
  const text = formatReport(story, report, 'a test', false);
  assert.match(text, /BRACES: runs in which a text reached the player with a brace still in it \(12\)/);
  assert.match(text, /after "start as plain", in the node a\.begin: "\{She\} rang, and K\. answered\."/);
  assert.ok(text.includes('replay: node scripts/playtest.ts --seed 1 --policy explorer --build plain\n'), 'the story\u2019s own protagonist needs no --cast');
  // The second round of the builds is played by somebody else, and says so.
  assert.match(text, /seed 3, explorer, plain, played by a "she": /);
  assert.ok(text.includes('replay: node scripts/playtest.ts --seed 3 --policy explorer --build plain --before out --cast she\n'));
  assert.ok(text.includes('--cast they\n'));
  // Written as the format has it, the same story is healthy for everybody.
  const sound = makeStory({ endings: ['out'], nodes: { 'a.begin': [say('{He} rang, and {K}. answered.'), choice(opt('Leave {him} to it', [end('out')]))] } });
  const clean = sweep(sound, { runs: 12 });
  assert.deepEqual(verdict(clean, true), { ok: true, reasons: [] });
  assert.doesNotMatch(formatReport(sound, clean, 'a test', false), /BRACES/);
});

test('the texts a story keeps are read for all three casts, since no run shows every one of them', () => {
  const story = makeStory({ endings: ['out'], tasks: ['find'], characters: ['usher'], nodes: { 'a.begin': [end('out')] } });
  assert.deepEqual(bracesInFixedTexts(story), []);
  const named = (name: string, about: string): typeof story => ({
    ...story,
    endings: { out: { id: 'out', name, about } },
    characters: { usher: { id: 'usher', name: '{Herr} {K}.\u2019s usher', role: 'Shows {him} out', look: {} } },
  });
  assert.deepEqual(bracesInFixedTexts(named('{K}. Goes', '{He} went, {a man|a woman|somebody} alone.')), []);
  assert.deepEqual(bracesInFixedTexts(named('{k}. Goes', '{She} went after {leaves} leaves.')), [
    'the name of the ending out: "{k}. Goes"',
    'the about of the ending out: "{She} went after {leaves} leaves."',
  ]);
});

test('content never reached fails only a strict playtest, and is listed with where it is written', () => {
  const story = makeStory({
    endings: ['out', 'acquitted'],
    locations: { 'a.hall': {} },
    nodes: {
      'a.begin': [fx('move a.hall'), go('a.desk')],
      'a.desk': [choice(opt('Sign out', [end('out')]), opt('Produce the acquittal', [go('a.acquittal')], { if: 'acquitted' }))],
      'a.acquittal': [end('acquitted')],
    },
  });
  const report = sweep(story, { runs: 10 });
  assert.equal(verdict(report, false).ok, true);
  const strict = verdict(report, true);
  assert.equal(strict.ok, false);
  assert.deepEqual(strict.reasons, ['1 ending(s) never reached', '1 node(s) never entered']);
  const text = formatReport(story, report, 'a test', false);
  assert.match(text, /acquitted\s+0\s+0\.0%\s+NEVER REACHED/);
  assert.match(text, /a\.acquittal {2}\(testkit:0\)/);
  assert.match(text, /a\.desk#o2 {2}"Produce the acquittal"/);
});

test('the command plays the fixture and exits 0', () => {
  const result = run('--fixture', '--runs', '60');
  assert.equal(result.status, 0, result.err);
  assert.match(result.out, /Playtest of src\/story\/fixtures\/sample\.docket/);
  assert.match(result.out, /60 runs/);
  assert.match(result.out, /Healthy\./);
});

test('the command replays one run in full', () => {
  const result = run('--fixture', '--seed', '3', '--policy', 'first');
  assert.equal(result.status, 0, result.err);
  assert.match(result.out, /Replaying seed 3, policy first/);
  assert.match(result.out, /> start as thinker/);
  assert.match(result.out, /The Clerk: Yes\?/);
  // The settled rules, as a writer reads them in a replay: both sides of a check, the points, the pencil and the ink.
  assert.match(result.out, /==== 1\. The Corridor \(month 1; A Sunday morning\) ====/);
  assert.match(result.out, /\[application: Pride 3 [^\]]*\+ die \d = \d+ against the Court 3 \+ die \d = \d+[^\]]*: (PASSED|FAILED)\]/);
  assert.match(result.out, /\[hearing: Reason \d [^\]]*against the Court 6 \+ die \d = \d+[^\]]*: (PASSED|FAILED)\]/);
  assert.match(result.out, /\[a point to place\]/);
  assert.match(result.out, /> place a point on reason/);
  assert.match(result.out, /> take up the paragraph all_a_joke/);
  assert.match(result.out, /\[paragraph fair-copied: It Is All a Joke\]/);
  assert.match(result.out, /THE FILE: The accused submitted that the matter was a joke\./);
  assert.match(result.out, /THE END: Walked Out/);
  assert.match(result.out, /reached the ending walked_out after \d+ steps/);
  // The same seed prints the same game.
  assert.equal(run('--fixture', '--seed', '3', '--policy', 'first').out, result.out);
});

test('the command replays a run as somebody else, and every text is printed for them', () => {
  // A run in which the usher comes out to call the accused in.
  const own = run('--fixture', '--seed', '2', '--policy', 'explorer');
  const result = run('--fixture', '--seed', '2', '--policy', 'explorer', '--cast', 'she');
  assert.equal(result.status, 0, result.err);
  const played = /Replaying seed 2, policy explorer, played by (\S+) (\p{Lu})\. \(she, Herr\)\n/u.exec(result.out);
  assert.ok(played, result.out.slice(0, 200));
  const letter = played[2] ?? '';
  // The usher asks for the accused by their letter, and what they say is set down under it.
  assert.match(own.out, /The Usher: K\.\? He will see you now\./);
  assert.notEqual(letter, 'K', 'somebody else');
  assert.ok(result.out.includes(`The Usher: ${letter}.? He will see you now.`), 'a line of the script');
  assert.ok(result.out.includes(`\n    ${letter}.: `), 'what the player says');
  assert.doesNotMatch(result.out, /[{}]/);
  assert.doesNotMatch(result.out, /with a brace still in it/);
  // The game itself is the same game: the dice do not know who is playing.
  const rolls = (out: string): string[] => out.split('\n').filter((line) => /\[(application|hearing|roll): /.test(line));
  assert.deepEqual(rolls(result.out), rolls(own.out));
  assert.equal(run('--fixture', '--seed', '2', '--policy', 'explorer', '--cast', 'she').out, result.out);
  assert.equal(run('--fixture', '--seed', '2', '--policy', 'explorer', '--cast', 'own').out, own.out);
});

test('the command refuses arguments it does not understand, with exit status 2', () => {
  for (const args of [
    ['--bogus'],
    ['--runs'],
    ['--runs', 'many'],
    ['--runs', '0'],
    ['--seed', '3'],
    ['--policy', 'explorer'],
    ['--seed', '3', '--policy', 'clever'],
    ['--fixture', '--seed', '3', '--policy', 'first', '--build', 'nobody'],
    ['--fixture', '--seed', '3', '--policy', 'first', '--cast', 'it'],
    ['--fixture', '--cast', 'she'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, args.join(' '));
    assert.match(result.err, /^playtest: /);
    assert.equal(result.out, '');
  }
});
