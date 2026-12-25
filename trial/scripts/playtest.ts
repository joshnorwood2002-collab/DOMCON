// The bot from the command line: plays the script many times and says what
// it found. A writer runs it after the checker to learn what no reading of
// the script can tell: whether every ending can be reached, whether any node
// or option is never reached, and whether a player can get stuck.
//
//   node scripts/playtest.ts [--runs N] [--fixture] [--strict] [--max-steps N]
//   node scripts/playtest.ts --seed N --policy P [--build B] [--before a,b] [--cast C] [--route E]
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
//   --cast C        who plays that one run: own (the story's own protagonist,
//                   the default), she or they (somebody else, made up from the
//                   seed exactly as the sweep made them up)
//   --route E       that one run is guided towards the ending E, as the routes
//                   in scripts/routes.ts say, or along the tour of that name
//
// Before it wanders, a sweep of story/ plays the routes of scripts/routes.ts:
// an ending of this game takes a year of decisions that agree with one
// another, and a route is how a player who wants one plays. An ending a
// route reached counts as reached. Then it plays the tours of the same file:
// guided games that are after no ending, only after what a wanderer seldom
// sees (the fourth evening spent in one place of the town).
//
// A sweep is played by all three casts in turn, and reads every text it is
// shown: one that reaches the player with a brace still in it (a word of the
// protagonist's or a number that was not printed) fails the playtest.
//
// Exit status: 0 healthy; 1 a run errored, got stuck or showed a text with a
// brace in it (with --strict, also when an ending or a node was never
// reached); 2 the script does not compile, or the arguments make no sense.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameEvent, Notice, Protagonist, Speaker, Story } from '../src/contracts.ts';
import { CASTS, castFor, playThrough, sweep } from '../src/engine/bot.ts';
import type { BotCast, BotGuide, BotPolicy, BotRun, RunRef, SweepReport } from '../src/engine/bot.ts';
import { ROUTES, TOURS } from './routes.ts';
import { createEngine } from '../src/engine/engine.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';

/** Every guide a single run can be replayed with: the routes by their endings, the tours by their names. */
const GUIDES: Readonly<Record<string, BotGuide>> = { ...TOURS, ...ROUTES };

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
  cast: BotCast | undefined;
  route: string | undefined;
}

class UsageError extends Error {}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { runs: 200, fixture: false, strict: false, maxSteps: undefined, seed: undefined, policy: undefined, build: undefined, before: [], cast: undefined, route: undefined };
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
      case '--cast': {
        const cast = CASTS.find((c) => c === argv[i + 1]);
        if (!cast) throw new UsageError(`--cast needs one of: ${CASTS.join(', ')}`);
        args.cast = cast;
        i++;
        break;
      }
      case '--route': {
        const route = argv[++i];
        if (route === undefined) throw new UsageError('--route needs the id of an ending or the name of a tour');
        args.route = route;
        break;
      }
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
  if (args.cast !== undefined && args.seed === undefined) throw new UsageError('--cast goes with --seed and --policy, to replay one run: a sweep is played by every cast in turn');
  if (args.route !== undefined && args.seed === undefined) throw new UsageError('--route goes with --seed and --policy, to replay one run: a sweep plays every route');
  if (args.route !== undefined && (args.fixture || !Object.hasOwn(GUIDES, args.route))) throw new UsageError(`there is no route to "${args.route}" and no tour of that name (there are: ${Object.keys(GUIDES).join(', ')}; the fixture has none)`);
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

/**
 * A replay is read as the player would read it. The events come printed for
 * their protagonist already; the names the story keeps (of a character, an
 * item, a place) are printed here, the way the screen prints them.
 */
interface Reader {
  readonly story: Story;
  /** A text that is always the same, with the protagonist's words printed. */
  readonly tell: (text: string) => string;
  /** The protagonist's letter with its full stop. */
  readonly initial: string;
}

function reader(story: Story, who: Protagonist | undefined): Reader {
  const engine = createEngine(story);
  const tidy = engine.tidy(who ?? story.protagonist);
  return { story, tell: (text) => engine.tell(text, tidy), initial: `${tidy.letter}.` };
}

function speakerName({ story, tell, initial }: Reader, who: Speaker): string {
  switch (who.kind) {
    case 'narrator':
      return '';
    case 'k':
      return `${initial}: `;
    case 'file':
      return 'THE FILE: ';
    case 'character':
      return `${tell(story.characters[who.id]?.name ?? who.id)}: `;
    case 'voice':
      return `${tell(story.voices[who.id]?.name ?? who.id).toUpperCase()}: `;
  }
}

function noticeText({ story, tell }: Reader, n: Notice): string {
  const signed = (delta: number): string => (delta > 0 ? `+${delta}` : String(delta));
  switch (n.kind) {
    case 'meter':
      return `${tell(story.meters[n.id]?.name ?? n.id)} ${signed(n.delta)}`;
    case 'counter':
      return `${tell(story.counters[n.id]?.name ?? n.id)} ${signed(n.delta)}`;
    case 'voice':
      return `${tell(story.voices[n.id]?.name ?? n.id)} ${signed(n.delta)} ${n.habit ? 'from habit' : 'for good'}`;
    case 'item':
      return `${n.gained ? 'got' : 'lost'}: ${tell(story.items[n.id]?.name ?? n.id)}`;
    case 'point':
      return 'a point to place';
    case 'idea':
      return `paragraph ${n.what === 'matured' ? 'fair-copied' : 'offered'}: ${tell(story.ideas[n.id]?.name ?? n.id)}`;
    case 'task':
      return `task ${n.what}: ${tell(story.tasks[n.id]?.name ?? n.id)}`;
  }
}

function eventText(told: Reader, e: GameEvent): string {
  const { story, tell } = told;
  switch (e.t) {
    case 'line':
      return `    ${speakerName(told, e.who)}${e.text}`;
    case 'echo':
      return `    ${told.initial}: ${e.action ? `[${e.text}]` : e.text}`;
    case 'check': {
      const r = e.result;
      const mods = r.mods.map((m) => ` ${m.n >= 0 ? '+' : '-'} ${Math.abs(m.n)} (${m.reason})`).join('');
      const kind = r.forced ? 'roll' : r.final ? 'hearing' : 'application';
      const k = `${tell(story.voices[r.voice]?.name ?? r.voice)} ${r.rating}${mods} + die ${r.dice[0]} = ${r.total}`;
      const court = `the Court ${r.difficulty} + die ${r.dice[1]} = ${r.against}`;
      return `      [${kind}: ${k} against ${court}${r.matched ? ', the dice match' : ''}: ${r.success ? 'PASSED' : 'FAILED'}]`;
    }
    case 'coincidence':
      return `      [coincidence: ${e.text}]`;
    case 'notice':
      return `      [${noticeText(told, e.notice)}]`;
    case 'chapter': {
      const chapter = story.chapters[e.id];
      return `\n  ==== ${chapter ? `${chapter.number}. ${tell(chapter.name)} (month ${chapter.month}; ${tell(chapter.date)})` : e.id} ====`;
    }
    case 'place':
      return `      [now in: ${tell(story.locations[e.id]?.name ?? e.id)} (${e.id})]`;
    case 'sound':
      return `      [sound: ${e.cue}]`;
    case 'ending':
      return `\n  THE END: ${tell(story.endings[e.id]?.name ?? e.id)} (${e.id})`;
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
  const braces = run.braces === null ? '' : `\nA text was shown with a brace still in it, ${run.braces}`;
  return `The run ${how} after ${run.steps} steps and ${run.lines} lines (${run.checksPassed} checks passed, ${run.checksFailed} failed).\nIt stopped at: ${where}.\nLast action: ${run.lastAction ?? '-'}${braces}`;
}

/** Who a made-up protagonist is, in a line: "Anna F. (she, Fraulein), with bank 4, lodging 2, attic 1 and the signature ledger". */
function castLine(story: Story, played: { who?: Protagonist; disposition?: BotRun['disposition'] }): string {
  const { who, disposition } = played;
  if (!who) return '';
  const scores = disposition ? Object.entries(disposition.scores).map(([group, score]) => `${group} ${score}`) : [];
  const made = disposition ? `, with ${scores.join(', ')} and ${disposition.signature === null ? 'no signature' : `the signature ${disposition.signature}`}` : '';
  return `${who.forename} ${who.letter}. (${who.pronouns}, ${story.addresses[who.address]?.name ?? who.address})${made}`;
}

function replay(story: Story, args: Args, seed: number, policy: BotPolicy): number {
  if (args.build !== undefined && !Object.hasOwn(story.builds, args.build)) throw new UsageError(`there is no build "${args.build}" (there are: ${Object.keys(story.builds).join(', ')})`);
  const cast = castFor(story, args.cast ?? 'own', seed);
  const told = reader(story, cast.who);
  console.log(
    `Replaying seed ${seed}, policy ${policy}${args.build ? `, build ${args.build}` : ''}${args.before.length > 0 ? `, after ${args.before.join(', ')}` : ''}${cast.who ? `, played by ${castLine(story, cast)}` : ''}${args.route ? (Object.hasOwn(ROUTES, args.route) ? `, guided towards ${args.route}` : `, on the tour "${args.route}"`) : ''}\n`,
  );
  const run = playThrough(story, {
    seed,
    policy,
    before: args.before,
    ...cast,
    ...(args.route === undefined ? {} : { guide: GUIDES[args.route] as BotGuide }),
    ...(args.build === undefined ? {} : { build: args.build }),
    ...(args.maxSteps === undefined ? {} : { maxSteps: args.maxSteps }),
    trace: (action, events) => {
      console.log(`  > ${action}`);
      for (const e of events) console.log(eventText(told, e));
    },
  });
  console.log(`\n${summary(run)}`);
  return run.stopped === 'error' || run.stopped === 'stuck' || run.braces !== null ? 1 : 0;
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
    out.push(`  seed ${run.seed}, ${run.policy}, ${run.build ?? 'no build'}${run.cast === 'own' ? '' : `, played by a "${run.cast}"`}: after ${run.steps} steps at ${where}`);
    if (run.error) out.push(`    ${run.error}`);
    if (run.lastAction) out.push(`    last: ${run.lastAction}`);
    const extras = [fixture ? '--fixture' : '', run.build ? `--build ${run.build}` : '', run.before.length > 0 ? `--before ${run.before.join(',')}` : '', run.cast === 'own' ? '' : `--cast ${run.cast}`, run.route ? `--route ${run.route}` : ''].filter(
      (x) => x !== '',
    );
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
    const route = report.routes[id];
    const byRoute = route === undefined ? '' : route.run === null ? `   its route failed ${route.tries} times` : `   by its route (try ${route.tries}, played by ${route.run.cast})`;
    out.push(`  ${id.padEnd(widest)}  ${String(count).padStart(6)}  ${share.toFixed(1).padStart(5)}%${byRoute}${count === 0 && route?.run == null ? '   NEVER REACHED' : ''}`);
  }
  if (Object.keys(report.endings).length === 0) out.push('  (the story declares no endings)');
  const tours = Object.entries(report.tours);
  if (tours.length > 0) out.push('', `Tours: ${tours.map(([name, games]) => `${name} (${games} game${games === 1 ? '' : 's'})`).join(', ')}`);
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
  out.push(...runLines('BRACES: runs in which a text reached the player with a brace still in it', report.braces, fixture));
  return out.join('\n');
}

/**
 * The texts the screen reads straight from the story (the names and
 * descriptions of voices, things, paragraphs, people, tasks, chapters,
 * endings, builds and dispositions), printed for each of the three kinds of
 * protagonist: every one that would still have a brace in it, with where it
 * is. No play-through shows all of these, so they are read here.
 */
export function bracesInFixedTexts(story: Story): string[] {
  const engine = createEngine(story);
  const kept: Readonly<Record<string, Readonly<Record<string, object>>>> = {
    group: story.groups,
    voice: story.voices,
    meter: story.meters,
    counter: story.counters,
    item: story.items,
    idea: story.ideas,
    character: story.characters,
    task: story.tasks,
    ending: story.endings,
    chapter: story.chapters,
    build: story.builds,
    disposition: story.dispositions,
    location: story.locations,
  };
  /** What a definition holds that is text for the player. (Ids, anchors and conditions are not, and cannot have a brace in them.) */
  const TEXTS: readonly string[] = ['name', 'about', 'role', 'prompt', 'result', 'entry', 'date'];
  const found: string[] = [];
  for (const [kind, defs] of Object.entries(kept)) {
    for (const [id, def] of Object.entries(defs)) {
      for (const [field, text] of Object.entries(def)) {
        if (typeof text !== 'string' || !TEXTS.includes(field)) continue;
        for (const cast of CASTS) {
          const printed = engine.tell(text, castFor(story, cast, 1).who);
          if (!printed.includes('{') && !printed.includes('}')) continue;
          found.push(`the ${field} of the ${kind} ${id}: "${printed}"`);
          break;
        }
      }
    }
  }
  return found;
}

/** What the report means for the exit status, and why. */
export function verdict(report: SweepReport, strict: boolean): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (report.errored.length > 0) reasons.push(`${report.errored.length} run(s) errored`);
  if (report.stuck.length > 0) reasons.push(`${report.stuck.length} run(s) got stuck`);
  if (report.braces.length > 0) reasons.push(`${report.braces.length} run(s) showed a text with a brace still in it`);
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
  const unknownRoutes = args.fixture ? [] : Object.keys(ROUTES).filter((id) => !Object.hasOwn(story.endings, id));
  if (unknownRoutes.length > 0) {
    console.error(`scripts/routes.ts has a route to an ending the story does not have: ${unknownRoutes.join(', ')}`);
    return 2;
  }
  const clash = Object.keys(TOURS).filter((name) => Object.hasOwn(ROUTES, name) || Object.hasOwn(story.endings, name));
  if (clash.length > 0) {
    console.error(`scripts/routes.ts has a tour named like an ending: ${clash.join(', ')}`);
    return 2;
  }
  const report = sweep(story, { runs: args.runs, ...(args.maxSteps === undefined ? {} : { maxSteps: args.maxSteps }), ...(args.fixture ? {} : { routes: ROUTES, tours: TOURS }) });
  console.log(formatReport(story, report, from, args.fixture));
  const result = verdict(report, args.strict);
  const fixedTexts = bracesInFixedTexts(story);
  if (fixedTexts.length > 0) {
    console.log(`\nBRACES: texts the story keeps that would be shown with a brace still in them (${fixedTexts.length})`);
    for (const line of fixedTexts.slice(0, SHOW)) console.log(`  ${line}`);
    if (fixedTexts.length > SHOW) console.log(`  ...and ${fixedTexts.length - SHOW} more`);
    result.reasons.push(`${fixedTexts.length} text(s) the story keeps would be shown with a brace still in them`);
  }
  console.log(result.reasons.length === 0 ? '\nHealthy.' : `\nFAILED: ${result.reasons.join('; ')}.`);
  return result.reasons.length === 0 ? 0 : 1;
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
        console.error('usage: node scripts/playtest.ts [--runs N] [--fixture] [--strict] [--max-steps N] | --seed N --policy P [--build B] [--before a,b] [--cast C] [--route E]');
      } else {
        console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      }
      process.exitCode = 2;
    },
  );
}
