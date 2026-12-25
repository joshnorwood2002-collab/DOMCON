// The words and small sums the interface shows that are not in the script:
// the names of the difficulties, the stamps, the stages, how a notice reads,
// which pictures are drawn the Court's way. Pure functions over the contracts,
// so they can be tested without a browser.

import type { CheckResult, CheckView, Id, Modifier, Notice, Story } from '../contracts.ts';

/**
 * Prints the protagonist's words into a text read straight from the story
 * (a name, an ABOUT), where they still stand in braces: Engine.tell, as a
 * rule. The functions below that read names from the story take one.
 */
export type Tell = (text: string) => string;

/** Leaves a text as it is: for a story that is known to name nobody. */
const asWritten: Tell = (text) => text;

/**
 * The interface's own words for the protagonist, as the script would write
 * them: handed to Engine.tell, which prints "K.", "his", "M.", "her", "T.",
 * "their". Nothing in the interface names the protagonist outright.
 */
export const OWN = {
  /** The speaker's label on what the protagonist says, and their side of the dice. */
  letter: '{K}.',
  /** The name as the file has it. */
  name: '{Josef} {K}.',
  /** How strangers address them. */
  addressed: '{Herr} {K}.',
  /** The paragraphs at the foot of the page. */
  mayDo: 'What {K}. may do',
  habits: '{His} habits',
  pockets: 'In {his} pockets',
} as const;

/** A real minus sign, so that "−1" does not read as a hyphen. */
const MINUS = '−';

export function signed(n: number): string {
  return n < 0 ? `${MINUS}${Math.abs(n)}` : `+${n}`;
}

/**
 * The difficulty a script gives a check that is not meant to be passable
 * (docs/STORY-FORMAT.md): no voice reaches it, whatever is clipped to it.
 */
export const BEYOND_REACH = 99;

/**
 * The name a difficulty goes by. An even number takes the name of the odd one
 * below it. The one that cannot be reached has a name of its own: what is
 * reserved to higher officials can be had with luck, and this cannot.
 */
export function difficultyName(difficulty: number): string {
  if (difficulty >= BEYOND_REACH) return 'Reserved to the Highest Court';
  if (difficulty >= 9) return 'Reserved to Higher Officials';
  if (difficulty >= 7) return 'Unheard-of';
  if (difficulty >= 5) return 'Irregular';
  if (difficulty >= 3) return 'Customary';
  return 'A Formality';
}

/** A chance as a whole per cent. Only an exact 0 or 1 is shown as 0% or 100%. */
export function percent(chance: number): string {
  if (chance <= 0) return '0%';
  if (chance >= 1) return '100%';
  return `${Math.min(99, Math.max(1, Math.round(chance * 100)))}%`;
}

/**
 * A chance as it stands under a choice, before the player commits. One that
 * is exactly nothing is said in a word as well as in a figure: "0%" by itself
 * can be taken for a small chance rounded down, and there is none. The check
 * may be tried all the same.
 */
export function chanceText(chance: number): string {
  return chance <= 0 ? `nil (${percent(chance)})` : percent(chance);
}

/**
 * The two kinds of check. A Hearing is held once; an Application can be made
 * again. A roll K. did not choose is entered as a Hearing: it is held once
 * and it is granted or refused.
 */
export function checkKind(check: { readonly final: boolean; readonly forced?: boolean }): 'APPLICATION' | 'HEARING' {
  return check.final || check.forced === true ? 'HEARING' : 'APPLICATION';
}

export function stampWord(result: CheckResult): 'GRANTED' | 'REFUSED' | 'ADJOURNED' {
  if (result.success) return 'GRANTED';
  return result.final || result.forced ? 'REFUSED' : 'ADJOURNED';
}

const STAGES = ['Arrest', 'Examination', 'In the Offices', 'Passed Upward', 'The Verdict Forming'] as const;

/** The name of a stage of the proceedings, 1 to 5. */
export function stageName(stage: number): string {
  return STAGES[Math.min(STAGES.length, Math.max(1, Math.trunc(stage))) - 1] ?? STAGES[0];
}

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function leavesText(n: number): string {
  return `${n} ${n === 1 ? 'leaf' : 'leaves'}`;
}

export function monthText(month: number): string {
  return `Month ${month} of twelve`;
}

/** A voice's name as it is set on the page: capitals. */
export function voiceName(story: Story, id: Id, tell: Tell = asWritten): string {
  return tell(story.voices[id]?.name ?? id).toUpperCase();
}

/**
 * The one typed line under a choice that is a check: its kind, the voice, the
 * difficulty's name and the chance; for an Application that was refused and
 * cannot be made again yet, "adjourned" where the chance would stand.
 */
export function checkLine(story: Story, check: Pick<CheckView, 'voice' | 'difficulty' | 'chance' | 'final' | 'locked'>, tell: Tell = asWritten): string {
  return `${checkKind(check)} · ${voiceName(story, check.voice, tell)} · ${difficultyName(check.difficulty)} · ${check.locked ? 'adjourned' : chanceText(check.chance)}`;
}

/**
 * What a small notice says, or null for the ones that are not shown: the
 * accounts of conduct, the habit tallies (the option itself carried the
 * word) and the script's own bookkeeping.
 */
export function noticeText(story: Story, notice: Notice, tell: Tell = asWritten): string | null {
  switch (notice.kind) {
    case 'meter': {
      if (notice.delta === 0) return null;
      return `${tell(story.meters[notice.id]?.name ?? notice.id)} ${signed(notice.delta)}`;
    }
    case 'counter': {
      const counter = story.counters[notice.id];
      if (!counter || counter.kind !== 'purse' || notice.delta === 0) return null;
      return `${tell(counter.name)} ${signed(notice.delta)}`;
    }
    case 'item': {
      const name = tell(story.items[notice.id]?.name ?? notice.id);
      return notice.gained ? `Pocketed: ${name}` : `Gone: ${name}`;
    }
    case 'point':
      return 'A point to place';
    case 'idea': {
      const name = tell(story.ideas[notice.id]?.name ?? notice.id);
      return notice.what === 'offered' ? `For the Submission: ${name}` : `Fair-copied: ${name}`;
    }
    case 'task': {
      const name = tell(story.tasks[notice.id]?.name ?? notice.id);
      return notice.what === 'opened' ? `To see to: ${name}` : `Seen to: ${name}`;
    }
    case 'voice': {
      if (notice.delta === 0) return null;
      if (notice.habit) return `${voiceName(story, notice.id, tell)} grows from habit`;
      return `${voiceName(story, notice.id, tell)} ${signed(notice.delta)}`;
    }
  }
}

/** What a paragraph or a thing changes, in words: "The Ledger −1". Flags are the script's business and say nothing. */
export function modifierText(story: Story, modifier: Modifier, tell: Tell = asWritten): string | null {
  switch (modifier.m) {
    case 'voice':
      return `${tell(story.voices[modifier.id]?.name ?? modifier.id)} ${signed(modifier.n)}`;
    case 'meter':
      return `${tell(story.meters[modifier.id]?.name ?? modifier.id)} at most ${signed(modifier.n)}`;
    case 'flag':
      return null;
  }
}

const FRACTIONS = ['half', 'quarter', 'eighth', 'sixteenth', 'thirty-second', 'sixty-fourth'];

/** How much of the Submission remains to be written: it halves with every paragraph in ink and never reaches nothing. */
export function remainingText(inked: number): string {
  if (inked <= 0) return 'All of it remains to be written.';
  const fraction = FRACTIONS[inked - 1];
  if (fraction !== undefined) return `One ${fraction} remains to be written.`;
  const parts = 2 ** Math.min(inked, 30);
  return `One part in ${parts.toLocaleString('en-GB')} remains to be written.`;
}

const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const TEENS = ['thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];

/** A small count in words ("no", "one" ... "ninety-nine"); figures beyond that. */
export function countWord(n: number): string {
  const small = NUMBER_WORDS[n];
  if (small !== undefined) return small;
  if (!Number.isInteger(n) || n < 0 || n > 99) return String(n);
  if (n < 20) return TEENS[n - 13] ?? String(n);
  const tens = TENS[Math.floor(n / 10)] ?? '';
  return n % 10 === 0 ? tens : `${tens}-${NUMBER_WORDS[n % 10] ?? ''}`;
}

/** The same, to begin a sentence with. */
export function CountWord(n: number): string {
  const word = countWord(n);
  return word.charAt(0).toUpperCase() + word.slice(1);
}

// ---------------------------------------------------------------- the picture's mood

/** The ordinary places that are drawn the Court's way once the file has reached a stage (docs/LOOK.md, "The inversion"). */
const INVERTED_FROM: Readonly<Record<string, number>> = {
  corridor: 2,
  hall: 3,
  office: 4,
  bedroom: 5,
  bedroom_night: 5,
};

export function isInverted(plate: Id, stage: number): boolean {
  const from = Object.prototype.hasOwnProperty.call(INVERTED_FROM, plate) ? INVERTED_FROM[plate] : undefined;
  return from !== undefined && stage >= from;
}

/** How close the air is, 0 to 1, from the Breath K. has left. Only the Court's own plates are ever close. */
export function closeness(isCourt: boolean, breath: number): number {
  if (!isCourt) return 0;
  return Math.min(1, Math.max(0, (6 - breath) / 5));
}

// ---------------------------------------------------------------- a steady hand

/** A small seeded generator for the interface's own drawings (dice, blots), so that they are the same every time. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
