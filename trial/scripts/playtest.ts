// The bot from the command line: plays the script many times and says what
// it found. A writer runs it after the checker to learn what no reading of
// the script can tell: whether every ending can be reached, whether any node
// or option is never reached, and whether a player can get stuck.
//
//   node scripts/playtest.ts [--runs N] [--fixture] [--strict] [--max-steps N]
//   node scripts/playtest.ts --seed N --policy P [--build B] [--before a,b]
//
//   --runs N        how many games to play (default 200)
//   --fixture       play src/story/fixtures/sample.docket instead of story/
//   --strict        also fail when an ending or a node was never reached
//   --max-steps N   give a run up after this many steps (default 20000)
//   --seed N --policy P
//                   play one run again and print everything that happens in it.
//                   P is random, explorer, first or last. The report of a sweep
//                   prints this command for every run that got stuck or errored.
//   --build B       the build for that one run (default: the first)
//   --before a,b    endings to pretend earlier games reached, for that one run
//
// Exit status: 0 healthy; 1 a run errored or got stuck (with --strict, also
// when an ending or a node was never reached); 2 the script does not compile,
// or the arguments make no sense.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameEvent, Notice, Speaker, Story } from '../src/contracts.ts';
import { playThrough, sweep } from '../src/engine/bot.ts';
import type { BotPolicy, BotRun, RunRef, SweepReport } from '../src/engine/bot.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POLICIES: readonly BotPolicy[] = ['random', 'explorer', 'first', 'last'];
/** Long lists are cut here: past this many, the count says more than the names. */
const SHOW = 40;

interface Args {
  runs: number;
  fixture: boolean;
  strict: boolean;
  maxSteps: number | undefined;
  seed: number | undefined;
  policy: BotPolicy | undefined;
  build: string | undefined;
  before: string[];
}

class UsageError extends Error {}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { runs: 200, fixture: false, strict: false, maxSteps: undefined, seed: undefined, policy: undefined, build: undefined, before: [] };
  const whole = (flag: string, text: string | undefined, min: number): number => {
    const n = Number(text);
    if (text === undefined || !Number.isInteger(n) || n < min) throw new UsageError(`${flag} needs a whole number of at least ${min}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case '--runs':
        args.runs = whole(flag, argv[++i], 1);
        break;
      case '--max-steps':
        args.maxSteps = whole(flag, argv[++i], 1);
        break;
      case '--seed':
        args.seed = whole(flag, argv[++i], 0);
        break;
      case '--policy': {
        const policy = POLICIES.find((p) => p === argv[i + 1]);
        if (!policy) throw new UsageError(`--policy needs one of: ${POLICIES.join(', ')}`);
        args.policy = policy;
        i++;
        break;
      }
      case '--build': {
        const build = argv[++i];
        if (build === undefined) throw new UsageError('--build needs the id of a build');
        args.build = build;
        break;
      }
      case '--before':
        args.before = (argv[++i] ?? '').split(',').filter((id) => id !== '');
        break;
      case '--fixture':
        args.fixture = true;
        break;
      case '--strict':
        args.strict = true;
        break;
      default:
        throw new UsageError(`unknown argument "${flag}"`);
    }
  }
  if ((args.seed === undefined) !== (args.policy === undefined)) throw new UsageError('--seed and --policy go together: both, to replay one run, or neither');
  return args;
}

/** Compiles the script, or prints why it cannot be compiled and returns null. */
async function compile(fixture: boolean): Promise<{ story: Story; from: string } | null> {
  const fixturePath = path.join(root, 'src/story/fixtures/sample.docket');
  const from = fixture ? path.relative(root, fixturePath) : 'story/';
  const files = fixture ? [{ name: 'sample.docket', text: await readFile(fixturePath, 'utf8') }] : await loadStoryDir(path.join(root, 'story'));
  if (files.length === 0) {
    console.error(`There are no .docket files in ${from}: nothing to play.`);
    return null;
  }
  const { story, diagnostics } = parseStory(files);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (!story || errors.length > 0) {
    console.error(`The script in ${from} has ${errors.length} error(s) and cannot be played:`);
    for (const d of errors.slice(0, SHOW)) console.error(`  ${d.file}:${d.line}  ${d.message}`);
    if (errors.length > SHOW) console.error(`  ...and ${errors.length - SHOW} more`);
    console.error('Run "npm run lint-story" for the full list.');
    return null;
  }
  return { story, from };
}

// ---------------------------------------------------------------- one run, in full

function speakerName(story: Story, who: Speaker): string {
  switch (who.kind) {
    case 'narrator':
      return '';
    case 'k':
      return 'K.: ';
    case 'file':
      return 'THE FILE: ';
    case 'character':
      return `${story.characters[who.id]?.name ?? who.id}: `;
    case 'voice':
      return `${(story.voices[who.id]?.name ?? who.id).toUpperCase()}: `;
  }
}

function noticeText(story: Story, n: Notice): string {
  const signed = (delta: number): string => (delta > 0 ? `+${delta}` : String(delta));
  switch (n.kind) {
    case 'meter':
      return `${story.meters[n.id]?.name ?? n.id} ${signed(n.delta)}`;
    case 'counter':
      return `${story.counters[n.id]?.name ?? n.id} ${signed(n.delta)}`;
    case 'voice':
      return `${story.voices[n.id]?.name ?? n.id} ${signed(n.delta)} ${n.habit ? 'from habit' : 'for good'}`;
    case 'item':
      return `${n.gained ? 'got' : 'lost'}: ${story.items[n.id]?.name ?? n.id}`;
    case 'point':
      return 'a point to place';
    case 'idea':
      return `paragraph ${n.what === 'matured' ? 'fair-copied' : 'offered'}: ${story.ideas[n.id]?.name ?? n.id}`;
    case 'task':
      return `task ${n.what}: ${story.tasks[n.id]?.name ?? n.id}`;
  }
}

function eventText(story: Story, e: GameEvent): string {
  switch (e.t) {
    case 'line':
      return `    ${speakerName(story, e.who)}${e.text}`;
    case 'echo':
      return `    K.: ${e.action ? `[${e.text}]` : e.text}`;
    case 'check': {
      const r = e.result;
      const mods = r.mods.map((m) => ` ${m.n >= 0 ? '+' : '-'} ${Math.abs(m.n)} (${m.reason})`).join('');
      const kind = r.forced ? 'roll' : r.final ? 'hearing' : 'application';
      const k = `${story.voices[r.voice]?.name ?? r.voice} ${r.rating}${mods} + die ${r.dice[0]} = ${r.total}`;
      const court = `the Court ${r.difficulty} + die ${r.dice[1]} = ${r.against}`;
      return `      [${kind}: ${k} against ${court}${r.matched ? ', the dice match' : ''}: ${r.success ? 'PASSED' : 'FAILED'}]`;
    }
    case 'coincidence':
      return `      [coincidence: ${e.text}]`;
    case 'notice':
      return `      [${noticeText(story, e.notice)}]`;
    case 'chapter': {
      const chapter = story.chapters[e.id];
      return `\n  ==== ${chapter ? `${chapter.number}. ${chapter.name} (month ${chapter.month}; ${chapter.date})` : e.id} ====`;
    }
    case 'place':
      return `      [now in: ${story.locations[e.id]?.name ?? e.id} (${e.id})]`;
    case 'sound':
      return `      [sound: ${e.cue}]`;
    case 'ending':
      return `\n  THE END: ${story.endings[e.id]?.name ?? e.id} (${e.id})`;
  }
}

function summary(run: BotRun): string {
  const where = `chapter ${run.where.chapter ?? '-'}, location ${run.where.location ?? '-'}${run.where.node ? `, in node ${run.where.node}` : ''}`;
  const how =
    run.stopped === 'ended'
      ? `reached the ending ${run.ending}`
      : run.stopped === 'stuck'
        ? `got STUCK (${run.error})`
        : run.stopped === 'error'
          ? `stopped on an ERROR: ${run.error}`
          : 'was still going at the step limit';
  return `The run ${how} after ${run.steps} steps and ${run.lines} lines (${run.checksPassed} checks passed, ${run.checksFailed} failed).\nIt stopped at: ${where}.\nLast action: ${run.lastAction ?? '-'}`;
}

function replay(story: Story, args: Args, seed: number, policy: BotPolicy): number {
  if (args.build !== undefined && !Object.hasOwn(story.builds, args.build)) throw new UsageError(`there is no build "${args.build}" (there are: ${Object.keys(story.builds).join(', ')})`);
  console.log(`Replaying seed ${seed}, policy ${policy}${args.build ? `, build ${args.build}` : ''}${args.before.length > 0 ? `, after ${args.before.join(', ')}` : ''}\n`);
  const run = playThrough(story, {
    seed,
    policy,
    before: args.before,
    ...(args.build === undefined ? {} : { build: args.build }),
    ...(args.maxSteps === undefined ? {} : { maxSteps: args.maxSteps }),
    trace: (action, events) => {
      console.log(`  > ${action}`);
      for (const e of events) console.log(eventText(story, e));
    },
  });
  console.log(`\n${summary(run)}`);
  return run.stopped === 'error' || run.stopped === 'stuck' ? 1 : 0;
}

// ---------------------------------------------------------------- the report of a sweep

function listed(title: string, items: readonly string[]): string[] {
  if (items.length === 0) return [`  ${title}: none`];
  const shown = items.slice(0, SHOW).map((item) => `    ${item}`);
  if (items.length > SHOW) shown.push(`    ...and ${items.length - SHOW} more`);
  return [`  ${title} (${items.length}):`, ...shown];
}

function runLines(title: string, runs: readonly RunRef[], fixture: boolean): string[] {
  if (runs.length === 0) return [];
  const out = ['', `${title} (${runs.length})`];
  for (const run of runs.slice(0, SHOW)) {
    const where = `${run.where.location ?? 'nowhere'}${run.where.node ? `, in ${run.where.node}` : ''}`;
    out.push(`  seed ${run.seed}, ${run.policy}, ${run.build ?? 'no build'}: after ${run.steps} steps at ${where}`);
    if (run.error) out.push(`    ${run.error}`);
    if (run.lastAction) out.push(`    last: ${run.lastAction}`);
    const extras = [fixture ? '--fixture' : '', run.build ? `--build ${run.build}` : '', run.before.length > 0 ? `--before ${run.before.join(',')}` : ''].filter((x) => x !== '');
    out.push(`    replay: node scripts/playtest.ts --seed ${run.seed} --policy ${run.policy}${extras.length > 0 ? ` ${extras.join(' ')}` : ''}`);
  }
  if (runs.length > SHOW) out.push(`  ...and ${runs.length - SHOW} more`);
  return out;
}

export function formatReport(story: Story, report: SweepReport, from: string, fixture: boolean): string {
  const out: string[] = [];
  out.push(`Playtest of ${from} (script version ${story.version}): ${report.runs} runs`);
  out.push(`  finished ${report.finished}, stuck ${report.stuck.length}, errors ${report.errored.length}, still going at the step limit ${report.stepLimit.length}`);
  out.push('', 'Endings');
  const widest = Math.max(1, ...Object.keys(report.endings).map((id) => id.length));
  for (const [id, count] of Object.entries(report.endings)) {
    const share = report.runs === 0 ? 0 : (100 * count) / report.runs;
    out.push(`  ${id.padEnd(widest)}  ${String(count).padStart(6)}  ${share.toFixed(1).padStart(5)}%${count === 0 ? '   NEVER REACHED' : ''}`);
  }
  if (Object.keys(report.endings).length === 0) out.push('  (the story declares no endings)');
  out.push('', 'Lines read per finished run');
  out.push(
    report.finished === 0
      ? '  (no run finished)'
      : `  average ${report.lines.average.toFixed(1)}, from ${report.lines.min} to ${report.lines.max}, spread ${report.lines.spread.toFixed(1)}`,
  );
  out.push('', 'Never reached');
  out.push(...listed('endings', report.endingsNeverReached));
  out.push(...listed('locations', report.locationsNeverVisited));
  out.push(
    ...listed(
      'nodes',
      report.nodesNeverEntered.map((id) => {
        const source = story.nodes[id]?.source;
        return source ? `${id}  (${source.file}:${source.line})` : id;
      }),
    ),
  );
  out.push(
    ...listed(
      'options',
      report.optionsNeverPicked.map((o) => {
        const source = story.nodes[o.node]?.source;
        return `${o.key}  "${o.label}"${source ? `  (in the node at ${source.file}:${source.line})` : ''}`;
      }),
    ),
  );
  out.push(...runLines('STUCK: runs that went round in circles with nothing changing', report.stuck, fixture));
  out.push(...runLines('ERRORS: runs the engine could not carry on with', report.errored, fixture));
  out.push(...runLines('Runs still going at the step limit (not a failure by itself)', report.stepLimit, fixture));
  return out.join('\n');
}

/** What the report means for the exit status, and why. */
export function verdict(report: SweepReport, strict: boolean): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (report.errored.length > 0) reasons.push(`${report.errored.length} run(s) errored`);
  if (report.stuck.length > 0) reasons.push(`${report.stuck.length} run(s) got stuck`);
  if (strict && report.endingsNeverReached.length > 0) reasons.push(`${report.endingsNeverReached.length} ending(s) never reached`);
  if (strict && report.nodesNeverEntered.length > 0) reasons.push(`${report.nodesNeverEntered.length} node(s) never entered`);
  return { ok: reasons.length === 0, reasons };
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const compiled = await compile(args.fixture);
  if (!compiled) return 2;
  const { story, from } = compiled;
  if (args.seed !== undefined && args.policy !== undefined) return replay(story, args, args.seed, args.policy);
  const report = sweep(story, { runs: args.runs, ...(args.maxSteps === undefined ? {} : { maxSteps: args.maxSteps }) });
  console.log(formatReport(story, report, from, args.fixture));
  const result = verdict(report, args.strict);
  console.log(result.ok ? '\nHealthy.' : `\nFAILED: ${result.reasons.join('; ')}.`);
  return result.ok ? 0 : 1;
}

// Run only when executed directly, so tests can import the helpers above.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (status) => {
      process.exitCode = status;
    },
    (error: unknown) => {
      if (error instanceof UsageError) {
        console.error(`playtest: ${error.message}`);
        console.error('usage: node scripts/playtest.ts [--runs N] [--fixture] [--strict] [--max-steps N] | --seed N --policy P [--build B] [--before a,b]');
      } else {
        console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      }
      process.exitCode = 2;
    },
  );
}
