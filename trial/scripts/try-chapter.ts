// One command for somebody writing a chapter: checks a story folder, plays it
// many times, and reports only what concerns the chapter in hand.
//
//   node scripts/try-chapter.ts <story folder> <prefix[,prefix]> [--runs N] [--read SEED]
//
//   <prefix>     the first part of the chapter's node ids ("arrest"), or several
//                separated by commas ("interim,evening,common")
//   --runs N     how many games the bot plays (default 300)
//   --read SEED  also print one whole game as the player would read it
//
// It prints: every error in the folder (an error anywhere stops the story
// compiling); the warnings in the chapter's own file; whether any game got
// stuck or threw, or showed a text with a brace still in it (the games are
// played by the story's own protagonist and by others, in turn); which of
// the chapter's nodes and options no game reached; and the chapter's size:
// words, checks by voice, file lines, habits, doors.
//
// Exit status: 0 when the chapter is clean, no game got stuck or threw, and
// every text was printed without a brace left in it.

import path from 'node:path';
import type { Diagnostic, GameEvent, Op, Speaker, Story } from '../src/contracts.ts';
import { playThrough, sweep } from '../src/engine/bot.ts';
import { createEngine } from '../src/engine/engine.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';
import { validateStory, type ValidateEnv } from '../src/story/validate.ts';

function words(text: string): number {
  return text.split(/\s+/).filter((w) => w !== '').length;
}

/** The art and the sound, when they exist yet, so that anchors, looks and sound names are checked too. */
async function registries(): Promise<ValidateEnv> {
  const env: { anchors?: ValidateEnv['anchors']; looks?: ValidateEnv['looks']; cues?: ValidateEnv['cues'] } = {};
  try {
    const art = (await import('../src/art/index.ts')).createArt();
    env.anchors = art.sceneAnchors();
    env.looks = art.lookVocabulary();
  } catch {
    console.log('note: anchors and looks are not checked (the art is not there yet)');
  }
  try {
    env.cues = (await import('../src/audio/audio.ts')).createAudio().cues();
  } catch {
    console.log('note: sound names are not checked (the sound is not there yet)');
  }
  return env;
}

/** The game is read here as its own protagonist's, so the names the story keeps are printed for that one. */
function teller(story: Story): (text: string) => string {
  const engine = createEngine(story);
  return (text) => engine.tell(text);
}

function speakerName(story: Story, tell: (text: string) => string, who: Speaker): string {
  if (who.kind === 'narrator') return '';
  if (who.kind === 'k') return `${story.protagonist.letter}.`;
  if (who.kind === 'file') return 'FILE';
  if (who.kind === 'voice') return tell(story.voices[who.id]?.name ?? who.id).toUpperCase();
  return tell(story.characters[who.id]?.name ?? who.id);
}

function show(story: Story, tell: (text: string) => string, event: GameEvent): string | null {
  switch (event.t) {
    case 'line': {
      const name = speakerName(story, tell, event.who);
      const gate = event.gate ? ` [${event.gate.below ? '<' : ''}${event.gate.threshold}]` : '';
      return name === '' ? `    ${event.text}` : `  ${name}${gate}: ${event.text}`;
    }
    case 'echo':
      return event.action ? `  > [${event.text}]` : `  > ${story.protagonist.letter}.: "${event.text}"`;
    case 'check': {
      const r = event.result;
      return `    (${r.final ? 'HEARING' : r.forced ? 'ROLL' : 'APPLICATION'} ${r.voice} ${r.difficulty}: ${r.total} against ${r.against} -> ${r.success ? 'GRANTED' : r.final || r.forced ? 'REFUSED' : 'ADJOURNED'}${r.matched ? ', dice matched' : ''})`;
    }
    case 'coincidence':
      return `    ~ ${event.text}`;
    case 'chapter':
      return `\n=== ${tell(story.chapters[event.id]?.name ?? event.id)} ===`;
    case 'place':
      return `    @ ${tell(story.locations[event.id]?.name ?? event.id)}`;
    case 'ending':
      return `\n*** ENDING: ${tell(story.endings[event.id]?.name ?? event.id)} ***`;
    case 'notice': {
      const n = event.notice;
      if (n.kind === 'meter') return `    (${n.id} ${n.delta > 0 ? '+' : ''}${n.delta})`;
      if (n.kind === 'idea') return `    (idea ${n.id}: ${n.what})`;
      if (n.kind === 'item') return `    (${n.gained ? 'has' : 'no longer has'} ${n.id})`;
      return null;
    }
    default:
      return null;
  }
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const positional = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] ?? '').match(/^--(runs|read)$/));
  const folder = positional[0];
  const prefixes = (positional[1] ?? '').split(',').filter((p) => p !== '');
  if (!folder || prefixes.length === 0) {
    console.error('usage: node scripts/try-chapter.ts <story folder> <prefix[,prefix]> [--runs N] [--read SEED]');
    return 2;
  }
  const flagValue = (name: string): number | undefined => {
    const at = argv.indexOf(name);
    return at >= 0 ? Number(argv[at + 1]) : undefined;
  };
  const runs = flagValue('--runs') ?? 300;
  const readSeed = flagValue('--read');
  const mine = (id: string): boolean => prefixes.some((p) => id.startsWith(p + '.'));

  const files = await loadStoryDir(path.resolve(folder));
  const myFiles = new Set(files.filter((f) => f.text.split('\n').some((l) => prefixes.some((p) => l.startsWith(`NODE ${p}.`)))).map((f) => f.name));
  const parsed = parseStory(files);
  const diagnostics: Diagnostic[] = [...parsed.diagnostics];
  if (parsed.story) diagnostics.push(...validateStory(parsed.story, await registries()));
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning' && myFiles.has(d.file));
  console.log(`\nYour file(s): ${[...myFiles].join(', ') || '(none found with NODE ' + prefixes[0] + '. in it)'}`);
  console.log(`\nERRORS (${errors.length}; any error stops the story compiling)`);
  for (const d of errors) console.log(`  ${d.file}:${d.line}  ${d.message}`);
  console.log(`\nWARNINGS IN YOUR FILE(S) (${warnings.length})`);
  for (const d of warnings) console.log(`  ${d.file}:${d.line}  ${d.message}`);
  const story = parsed.story;
  if (!story || errors.length > 0) return 1;

  // ---- size of the chapter
  let total = 0;
  let fileLines = 0;
  let doors = 0;
  const checks: Record<string, number[]> = {};
  const gated: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const myNodes = Object.values(story.nodes).filter((n) => mine(n.id));
  const noteCheck = (voice: string, difficulty: number): void => {
    (checks[voice] ??= []).push(difficulty);
  };
  for (const node of myNodes) {
    for (const op of node.ops as readonly Op[]) {
      if (op.op === 'line') {
        total += words(op.text);
        if (op.who.kind === 'file') fileLines++;
        if (op.who.kind === 'voice') gated[op.who.id] = (gated[op.who.id] ?? 0) + 1;
      } else if (op.op === 'choice') {
        for (const option of op.options) {
          total += words(option.label);
          if (option.door) doors++;
          if (option.tag) tags[option.tag] = (tags[option.tag] ?? 0) + 1;
          if (option.check) noteCheck(option.check.voice, option.check.difficulty);
        }
      } else if (op.op === 'roll') {
        noteCheck(op.check.voice, op.check.difficulty);
      }
    }
  }
  console.log(`\nSIZE  ${myNodes.length} nodes, ${total} words, ${fileLines} FILE lines, ${doors} doors`);
  console.log(`  checks by voice (difficulties): ${Object.entries(checks).map(([v, ds]) => `${v} ${ds.join('/')}`).join('; ') || 'none'}`);
  console.log(`  voice lines: ${Object.entries(gated).map(([v, n]) => `${v} ${n}`).join(', ') || 'none'}`);
  console.log(`  habit tags: ${Object.entries(tags).map(([t, n]) => `${t} ${n}`).join(', ') || 'none'}`);

  // ---- the bot
  const report = sweep(story, { runs });
  const bad = [...report.stuck, ...report.errored, ...report.stepLimit];
  console.log(`\nPLAYED ${report.runs} games: ${report.finished} finished, ${report.stuck.length} stuck, ${report.errored.length} threw, ${report.stepLimit.length} still going at the step limit`);
  for (const run of bad.slice(0, 12)) {
    console.log(`  seed ${run.seed} (${run.policy}): at ${run.where.node ?? run.where.location ?? 'nowhere'} in "${run.where.chapter ?? '-'}"; last did: ${run.lastAction ?? '-'}${run.error ? `; ${run.error}` : ''}`);
  }
  // A brace is a fault of the text it stands in, whatever chapter the run was in when it stopped.
  console.log(`  ${report.braces.length} game(s) showed a text with a brace still in it${report.braces.length > 0 ? ' (a word of the protagonist\'s or a number that was not printed):' : ''}`);
  for (const run of report.braces.slice(0, 12)) console.log(`  seed ${run.seed} (${run.policy}, played by ${run.cast === 'own' ? "the story's own protagonist" : `a "${run.cast}"`}): ${run.error ?? ''}`);
  console.log(`  endings: ${Object.entries(report.endings).map(([id, n]) => `${id} ${n}`).join(', ')}`);
  const deadNodes = report.nodesNeverEntered.filter(mine);
  const deadOptions = report.optionsNeverPicked.filter((o) => mine(o.node));
  console.log(`\nNEVER REACHED IN YOUR CHAPTER: ${deadNodes.length} nodes, ${deadOptions.length} options`);
  for (const id of deadNodes) console.log(`  node ${id}`);
  for (const o of deadOptions) console.log(`  option ${o.key}  "${o.label}"`);

  if (readSeed !== undefined && Number.isInteger(readSeed)) {
    console.log(`\n================ ONE GAME, AS READ (seed ${readSeed}) ================`);
    const tell = teller(story);
    playThrough(story, {
      seed: readSeed,
      policy: 'explorer',
      trace: (_action, events) => {
        for (const event of events) {
          const text = show(story, tell, event);
          if (text !== null) console.log(text);
        }
      },
    });
  }
  return bad.length > 0 || report.braces.length > 0 || warnings.length > 0 ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(2);
  },
);
