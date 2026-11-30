// The writers' checker: reads the script, reports every problem with its file
// and line, and exits with 1 when the script is not fit to build.
//
//   node scripts/lint-story.ts [folder] [--strict] [--stats] [--anchors] [--looks] [--cues]
//
//   folder      where the .docket files are (default: the story/ folder beside scripts/)
//   --strict    a node or location that cannot be reached is an error, not a warning
//   --stats     also print word counts, checks per voice, options per habit, FILE lines
//               per chapter, coincidences, flags and the longest lines
//   --anchors   list every picture and the anchors it has, and stop
//   --looks     list the keys and values a CHARACTER's LOOK may use, and stop
//   --cues      list the names "> sound" understands, and stop
//
// The art and the sound are other people's modules and may not exist yet, or
// may not load. The checker carries on without them and says so: a writer
// must be able to check a script on any day of the project.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Art, AudioEngine, Diagnostic } from '../src/contracts.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';
import { formatStats, storyStats } from '../src/story/stats.ts';
import { validateStory } from '../src/story/validate.ts';
import type { ValidateEnv } from '../src/story/validate.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FLAGS = ['--strict', '--stats', '--anchors', '--looks', '--cues', '--help'];

interface Registries {
  env: ValidateEnv;
  /** One line for each registry that could not be loaded. */
  missing: string[];
}

function firstLine(problem: unknown): string {
  const text = problem instanceof Error ? problem.message : String(problem);
  return text.split('\n')[0] ?? text;
}

/**
 * Loads a module that may not be there. The path is worked out at run time on
 * purpose: a fixed import would stop this script from even starting (and from
 * passing the type check) until every other part of the game exists.
 */
async function optional(file: string): Promise<Record<string, unknown>> {
  return (await import(pathToFileURL(path.join(root, file)).href)) as Record<string, unknown>;
}

function whyNot(file: string, problem: unknown): string {
  return existsSync(path.join(root, file)) ? `${file} could not be loaded (${firstLine(problem)})` : `${file} does not exist yet`;
}

async function loadRegistries(): Promise<Registries> {
  const missing: string[] = [];
  let anchors: ValidateEnv['anchors'];
  let looks: ValidateEnv['looks'];
  let cues: ValidateEnv['cues'];
  try {
    const create = (await optional('src/art/index.ts'))['createArt'];
    if (typeof create !== 'function') throw new Error('it does not export createArt()');
    const art = (create as () => Art)();
    anchors = art.sceneAnchors();
    looks = art.lookVocabulary();
  } catch (problem) {
    missing.push(`anchors and looks are not checked: ${whyNot('src/art/index.ts', problem)}`);
  }
  try {
    const create = (await optional('src/audio/audio.ts'))['createAudio'];
    if (typeof create !== 'function') throw new Error('it does not export createAudio()');
    cues = (create as () => AudioEngine)().cues();
  } catch (problem) {
    missing.push(`sound names are not checked: ${whyNot('src/audio/audio.ts', problem)}`);
  }
  return { env: { ...(anchors ? { anchors } : {}), ...(looks ? { looks } : {}), ...(cues ? { cues } : {}) }, missing };
}

/** Prints what the art and the sound offer. Returns false when something asked for could not be listed. */
function printRegistries(args: readonly string[], registries: Registries): boolean {
  let complete = true;
  const { anchors, looks, cues } = registries.env;
  if (args.includes('--anchors')) {
    console.log('PICTURES AND THEIR ANCHORS');
    if (!anchors) complete = false;
    for (const [id, names] of Object.entries(anchors ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
      console.log(`  ${id}: ${Object.keys(names).join(', ') || '(no anchors)'}`);
    }
  }
  if (args.includes('--looks')) {
    console.log('LOOK KEYS AND VALUES');
    if (!looks) complete = false;
    for (const [key, values] of Object.entries(looks ?? {})) console.log(`  ${key}= ${values.join(', ')}`);
  }
  if (args.includes('--cues')) {
    console.log('SOUNDS');
    if (!cues) complete = false;
    for (const cue of [...(cues ?? [])].sort()) console.log(`  ${cue}`);
  }
  for (const line of registries.missing) console.log(`note: ${line}`);
  return complete;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg.startsWith('--') && !FLAGS.includes(arg));
  const folders = args.filter((arg) => !arg.startsWith('--'));
  if (unknown.length > 0 || folders.length > 1 || args.includes('--help')) {
    if (unknown.length > 0) console.error(`unknown option: ${unknown.join(', ')}`);
    if (folders.length > 1) console.error(`one folder at a time, please: ${folders.join(', ')}`);
    console.log('usage: node scripts/lint-story.ts [folder] [--strict] [--stats] [--anchors] [--looks] [--cues]');
    return args.includes('--help') && unknown.length === 0 && folders.length <= 1 ? 0 : 1;
  }

  const registries = await loadRegistries();
  if (args.includes('--anchors') || args.includes('--looks') || args.includes('--cues')) {
    return printRegistries(args, registries) ? 0 : 1;
  }

  const strict = args.includes('--strict');
  // A folder named on the command line is where the caller says it is; the default is this game's own script.
  const dir = folders[0] !== undefined ? path.resolve(folders[0]) : path.join(root, 'story');
  const shownDir = path.relative(process.cwd(), dir) || '.';
  let files;
  try {
    files = await loadStoryDir(dir);
  } catch (problem) {
    console.error(`cannot read the script folder ${shownDir}: ${firstLine(problem)}`);
    return 1;
  }
  if (files.length === 0) {
    console.error(`no .docket files in ${shownDir}: there is no script to check`);
    return 1;
  }

  const parsed = parseStory(files);
  const diagnostics: Diagnostic[] = [...parsed.diagnostics];
  if (parsed.story) diagnostics.push(...validateStory(parsed.story, registries.env, { strict }));
  const order = new Map(files.map((file, index) => [file.name, index]));
  const sorted = (severity: Diagnostic['severity']): Diagnostic[] =>
    diagnostics.filter((d) => d.severity === severity).sort((a, b) => (order.get(a.file) ?? 0) - (order.get(b.file) ?? 0) || a.line - b.line);
  const errors = sorted('error');
  const warnings = sorted('warning');
  for (const d of [...errors, ...warnings]) console.log(`${d.file}:${d.line}  ${d.severity}  ${d.message}`);

  if (args.includes('--stats')) {
    if (parsed.story) {
      if (diagnostics.length > 0) console.log('');
      console.log(formatStats(storyStats(parsed.story)));
      console.log('');
    } else {
      console.log('note: no statistics, because the script has errors and could not be compiled');
    }
  }

  for (const line of registries.missing) console.log(`note: ${line}`);
  if (!parsed.story && errors.length > 0) console.log('note: the whole-story checks (reachability, flags, anchors) run once these errors are fixed');
  const verdict = errors.length > 0 ? 'not fit to build' : warnings.length > 0 ? 'fit to build, with warnings' : 'clean';
  console.log(`${plural(files.length, 'file')} in ${shownDir}${strict ? ' (strict)' : ''}: ${plural(errors.length, 'error')}, ${plural(warnings.length, 'warning')}: ${verdict}`);
  return errors.length > 0 ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (problem: unknown) => {
    console.error(problem instanceof Error ? (problem.stack ?? problem.message) : problem);
    process.exitCode = 1;
  },
);
