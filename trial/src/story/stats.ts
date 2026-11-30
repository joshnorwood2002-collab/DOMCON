// Numbers about a compiled story, for the people writing it: how long each
// chapter is, how the checks are spread across the voices and how hard they
// are, how often each voice gets to interject, how often each of K.'s habits
// is on offer, how much the file notes, which flags exist. Nothing here
// judges; `npm run lint-story -- --stats` prints it and the writers decide.

import type { Id, Speaker, Story } from '../contracts.ts';
import { countWords } from './text.ts';
import { flagUses } from './validate.ts';

/** One chapter's share of the script. The chapter "other" collects nodes whose id does not begin with a chapter id. */
export interface ChapterStats {
  readonly id: Id;
  readonly name: string;
  /** The chapter's NUMBER, or null for "other". */
  readonly number: number | null;
  readonly nodes: number;
  readonly words: number;
  readonly lines: number;
  readonly options: number;
  readonly checks: number;
  /** Lines the FILE speaks: the leaves the script itself can add in this chapter. */
  readonly fileLines: number;
}

/** One of K.'s habits (a HABIT counter), and how many options carry it as their TAG. */
export interface HabitStats {
  readonly id: Id;
  readonly name: string;
  readonly options: number;
}

export interface VoiceStats {
  readonly id: Id;
  readonly name: string;
  /** Lines the voice speaks, gated or not. */
  readonly lines: number;
  /** Of those, the ones shown only at (or below) a certain rating. */
  readonly gatedLines: number;
  /** Checks on this voice: the ones the player chooses and the ones he does not. */
  readonly checks: number;
  readonly chosenChecks: number;
  readonly rolls: number;
  /** Every difficulty asked of the voice, lowest first. */
  readonly difficulties: readonly number[];
  readonly easiest: number | null;
  readonly hardest: number | null;
  readonly median: number | null;
}

export interface FlagStats {
  readonly id: Id;
  readonly sets: number;
  readonly unsets: number;
  readonly reads: number;
}

export interface LongLine {
  readonly node: Id;
  readonly speaker: string;
  readonly length: number;
  readonly text: string;
}

export interface StoryStats {
  readonly words: {
    /** Everything the player can read. */
    readonly total: number;
    /** Lines, option labels, check titles and modifier reasons. */
    readonly inNodes: number;
    /** Names, descriptions, ideas, places, coincidences: everything written outside a node. */
    readonly elsewhere: number;
  };
  /** In chapter order, with "other" last when any node falls outside the chapters. */
  readonly chapters: readonly ChapterStats[];
  readonly counts: {
    readonly nodes: number;
    readonly locations: number;
    readonly spots: number;
    readonly ways: number;
    readonly lines: number;
    readonly options: number;
    /** Options marked DOOR. */
    readonly doors: number;
    /** Options marked with a TAG. */
    readonly tagged: number;
    /** All checks: chosen and not. */
    readonly checks: number;
    readonly chosenChecks: number;
    readonly rolls: number;
    readonly gatedLines: number;
    readonly fileLines: number;
    readonly flags: number;
    readonly characters: number;
    readonly voices: number;
    readonly ideas: number;
    readonly items: number;
    readonly tasks: number;
    readonly endings: number;
    readonly coincidences: number;
  };
  /** In declaration order. */
  readonly voices: readonly VoiceStats[];
  /** Every HABIT counter, in declaration order, including those no option carries. */
  readonly habits: readonly HabitStats[];
  /** Those mentioned in nodes first, then in places, items and ideas. */
  readonly flags: readonly FlagStats[];
  /** The ten longest lines, longest first. */
  readonly longestLines: readonly LongLine[];
}

function speakerName(who: Speaker): string {
  switch (who.kind) {
    case 'narrator':
      return 'NARRATOR';
    case 'k':
      return 'K';
    case 'file':
      return 'FILE';
    default:
      return who.id.toUpperCase();
  }
}

function median(sorted: readonly number[]): number | null {
  if (sorted.length === 0) return null;
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

export function storyStats(story: Story): StoryStats {
  interface ChapterTally {
    id: Id;
    name: string;
    number: number | null;
    nodes: number;
    words: number;
    lines: number;
    options: number;
    checks: number;
    fileLines: number;
  }
  const chapters = new Map<Id, ChapterTally>();
  for (const chapter of Object.values(story.chapters).sort((a, b) => a.number - b.number)) {
    chapters.set(chapter.id, { id: chapter.id, name: chapter.name, number: chapter.number, nodes: 0, words: 0, lines: 0, options: 0, checks: 0, fileLines: 0 });
  }
  const other: ChapterTally = { id: 'other', name: 'Outside the chapters', number: null, nodes: 0, words: 0, lines: 0, options: 0, checks: 0, fileLines: 0 };

  interface VoiceTally {
    lines: number;
    gatedLines: number;
    chosenChecks: number;
    rolls: number;
    difficulties: number[];
  }
  const voices = new Map<Id, VoiceTally>();
  for (const id of Object.keys(story.voices)) voices.set(id, { lines: 0, gatedLines: 0, chosenChecks: 0, rolls: 0, difficulties: [] });

  const habits = new Map<Id, number>();
  for (const counter of Object.values(story.counters)) if (counter.kind === 'habit') habits.set(counter.id, 0);

  const longest: LongLine[] = [];
  let spots = 0;
  let ways = 0;
  let doors = 0;
  let tagged = 0;
  let gatedLines = 0;

  for (const node of Object.values(story.nodes)) {
    const chapter = chapters.get(node.id.split('.')[0] ?? '') ?? other;
    chapter.nodes++;
    for (const op of node.ops) {
      if (op.op === 'line') {
        chapter.lines++;
        chapter.words += countWords(op.text);
        longest.push({ node: node.id, speaker: speakerName(op.who), length: op.text.length, text: op.text });
        if (op.who.kind === 'file') chapter.fileLines++;
        if (op.gate) gatedLines++;
        if (op.who.kind === 'voice') {
          const voice = voices.get(op.who.id);
          if (voice) {
            voice.lines++;
            if (op.gate) voice.gatedLines++;
          }
        }
      } else if (op.op === 'choice') {
        for (const option of op.options) {
          chapter.options++;
          // A chosen check's title is its label, so the label is counted once.
          chapter.words += countWords(option.label);
          if (option.door) doors++;
          if (option.tag !== undefined) {
            tagged++;
            // The parser lets only a habit be a tag; a story from elsewhere is counted as it stands.
            habits.set(option.tag, (habits.get(option.tag) ?? 0) + 1);
          }
          if (!option.check) continue;
          chapter.checks++;
          for (const mod of option.check.mods) chapter.words += countWords(mod.reason);
          const voice = voices.get(option.check.voice);
          if (voice) {
            voice.chosenChecks++;
            voice.difficulties.push(option.check.difficulty);
          }
        }
      } else if (op.op === 'roll') {
        chapter.checks++;
        chapter.words += countWords(op.check.title);
        for (const mod of op.check.mods) chapter.words += countWords(mod.reason);
        const voice = voices.get(op.check.voice);
        if (voice) {
          voice.rolls++;
          voice.difficulties.push(op.check.difficulty);
        }
      }
    }
  }

  let elsewhere = 0;
  const read = (...texts: readonly string[]): void => {
    for (const text of texts) elsewhere += countWords(text);
  };
  for (const d of Object.values(story.groups)) read(d.name, d.about);
  for (const d of Object.values(story.voices)) read(d.name, d.about);
  for (const d of Object.values(story.meters)) read(d.name, d.about);
  // A hidden counter's name and description are bookkeeping the player never sees.
  for (const d of Object.values(story.counters)) if (d.kind !== 'hidden') read(d.name, d.about);
  for (const d of Object.values(story.items)) read(d.name, d.about);
  for (const d of Object.values(story.ideas)) read(d.name, d.prompt, d.result, d.entry ?? '');
  for (const d of Object.values(story.characters)) read(d.name, d.role);
  for (const d of Object.values(story.tasks)) read(d.name, d.about);
  for (const d of Object.values(story.endings)) read(d.name, d.about);
  for (const d of Object.values(story.chapters)) read(d.name, d.date);
  for (const d of Object.values(story.builds)) read(d.name, d.about);
  for (const d of story.coincidences) read(d.text);
  for (const location of Object.values(story.locations)) {
    read(location.name, location.about);
    spots += location.spots.length;
    ways += location.ways.length;
    for (const spot of location.spots) read(spot.label);
    for (const way of location.ways) read(way.label);
  }

  const chapterList: ChapterTally[] = [...chapters.values()];
  if (other.nodes > 0) chapterList.push(other);
  const sum = (pick: (chapter: ChapterTally) => number): number => chapterList.reduce((total, chapter) => total + pick(chapter), 0);
  const inNodes = sum((chapter) => chapter.words);

  const voiceList: VoiceStats[] = [...voices.entries()].map(([id, tally]) => {
    const difficulties = [...tally.difficulties].sort((a, b) => a - b);
    return {
      id,
      name: story.voices[id]?.name ?? id,
      lines: tally.lines,
      gatedLines: tally.gatedLines,
      checks: tally.chosenChecks + tally.rolls,
      chosenChecks: tally.chosenChecks,
      rolls: tally.rolls,
      difficulties,
      easiest: difficulties[0] ?? null,
      hardest: difficulties[difficulties.length - 1] ?? null,
      median: median(difficulties),
    };
  });

  const flags: FlagStats[] = [...flagUses(story).values()].map((flag) => ({ id: flag.id, sets: flag.sets.length, unsets: flag.unsets.length, reads: flag.reads.length }));
  const chosenChecks = voiceList.reduce((total, voice) => total + voice.chosenChecks, 0);
  const rolls = voiceList.reduce((total, voice) => total + voice.rolls, 0);

  return {
    words: { total: inNodes + elsewhere, inNodes, elsewhere },
    chapters: chapterList,
    counts: {
      nodes: Object.keys(story.nodes).length,
      locations: Object.keys(story.locations).length,
      spots,
      ways,
      lines: sum((chapter) => chapter.lines),
      options: sum((chapter) => chapter.options),
      doors,
      tagged,
      checks: chosenChecks + rolls,
      chosenChecks,
      rolls,
      gatedLines,
      fileLines: sum((chapter) => chapter.fileLines),
      flags: flags.length,
      characters: Object.keys(story.characters).length,
      voices: Object.keys(story.voices).length,
      ideas: Object.keys(story.ideas).length,
      items: Object.keys(story.items).length,
      tasks: Object.keys(story.tasks).length,
      endings: Object.keys(story.endings).length,
      coincidences: story.coincidences.length,
    },
    voices: voiceList,
    habits: [...habits.entries()].map(([id, options]) => ({ id, name: story.counters[id]?.name ?? id, options })),
    flags,
    longestLines: longest.sort((a, b) => b.length - a.length).slice(0, 10),
  };
}

// ================================================================ as a table

/** Lays rows out in columns. Columns listed in `right` are right-aligned (numbers). */
function table(head: readonly string[], rows: readonly (readonly (string | number)[])[], right: readonly number[]): string[] {
  const cells = [head.map(String), ...rows.map((row) => row.map(String))];
  const widths = head.map((_, column) => Math.max(...cells.map((row) => (row[column] ?? '').length)));
  const lay = (row: readonly string[]): string =>
    row
      .map((cell, column) => (right.includes(column) ? cell.padStart(widths[column] ?? 0) : cell.padEnd(widths[column] ?? 0)))
      .join('  ')
      .trimEnd();
  const headLine = lay(cells[0] ?? []);
  return [`  ${headLine}`, `  ${'-'.repeat(headLine.length)}`, ...cells.slice(1).map((row) => `  ${lay(row)}`)];
}

/** How the difficulties asked of a voice are spread, as a compact line: "1 3x2 5 7". */
function spread(difficulties: readonly number[]): string {
  const counts = new Map<number, number>();
  for (const d of difficulties) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts.entries()].map(([d, n]) => (n > 1 ? `${d}x${n}` : String(d))).join(' ');
}

/** The statistics as text for a terminal. */
export function formatStats(stats: StoryStats): string {
  const out: string[] = [];
  const c = stats.counts;
  out.push('WORDS');
  out.push(`  ${stats.words.total} in all: ${stats.words.inNodes} in nodes, ${stats.words.elsewhere} in names, descriptions, places and coincidences`);
  out.push('');
  out.push('CHAPTERS');
  out.push(
    ...table(
      ['#', 'chapter', 'name', 'nodes', 'words', 'lines', 'options', 'checks', 'FILE lines'],
      stats.chapters.map((ch) => [ch.number ?? '-', ch.id, ch.name, ch.nodes, ch.words, ch.lines, ch.options, ch.checks, ch.fileLines]),
      [0, 3, 4, 5, 6, 7, 8],
    ),
  );
  out.push('');
  out.push('COUNTS');
  out.push(`  nodes ${c.nodes}   locations ${c.locations}   spots ${c.spots}   ways ${c.ways}`);
  out.push(`  lines ${c.lines}   gated voice lines ${c.gatedLines}   FILE lines ${c.fileLines}`);
  out.push(`  options ${c.options}   DOOR options ${c.doors}   tagged with a habit ${c.tagged}`);
  out.push(`  checks ${c.checks}: ${c.chosenChecks} chosen, ${c.rolls} rolled`);
  out.push(`  characters ${c.characters}   voices ${c.voices}   ideas ${c.ideas}   items ${c.items}   tasks ${c.tasks}   endings ${c.endings}   coincidences ${c.coincidences}   flags ${c.flags}`);
  out.push('');
  out.push('VOICES');
  out.push(
    ...table(
      ['voice', 'lines', 'gated', 'checks', 'chosen', 'rolled', 'easiest', 'median', 'hardest', 'difficulties'],
      stats.voices.map((v) => [v.id, v.lines, v.gatedLines, v.checks, v.chosenChecks, v.rolls, v.easiest ?? '-', v.median ?? '-', v.hardest ?? '-', spread(v.difficulties) || '-']),
      [1, 2, 3, 4, 5, 6, 7, 8],
    ),
  );
  out.push('');
  out.push('HABITS');
  if (stats.habits.length === 0) out.push('  (none)');
  else out.push(...table(['habit', 'name', 'options'], stats.habits.map((h) => [h.id, h.name, h.options]), [2]));
  out.push('');
  out.push('FLAGS');
  if (stats.flags.length === 0) out.push('  (none)');
  else out.push(...table(['flag', 'set', 'unset', 'read'], stats.flags.map((f) => [f.id, f.sets, f.unsets, f.reads]), [1, 2, 3]));
  out.push('');
  out.push('LONGEST LINES');
  if (stats.longestLines.length === 0) out.push('  (none)');
  else {
    out.push(
      ...table(
        ['chars', 'node', 'speaker', 'begins'],
        stats.longestLines.map((l) => [l.length, l.node, l.speaker, l.text.length > 70 ? `${l.text.slice(0, 67)}...` : l.text]),
        [0],
      ),
    );
  }
  return out.join('\n');
}
