// The typographic conversions of docs/STORY-FORMAT.md: what a writer types on
// a plain keyboard, turned into what the player should see. Applied once, when
// the script is compiled, to every piece of text the player reads.
//
// Asterisk emphasis is deliberately left alone: the interface renders it.

const OPEN_DOUBLE = '\u201C';
const CLOSE_DOUBLE = '\u201D';
const OPEN_SINGLE = '\u2018';
const CLOSE_SINGLE = '\u2019'; // also the apostrophe
const EM_DASH = '\u2014';
const EN_DASH = '\u2013';
const ELLIPSIS = '\u2026';

/** True for the characters after which a quotation mark opens rather than closes. */
function opensAfter(prev: string): boolean {
  return prev === '' || /\s/.test(prev) || prev === '(' || prev === '[' || prev === '{' || prev === OPEN_DOUBLE || prev === OPEN_SINGLE;
}

function isDash(ch: string): boolean {
  return ch === '-' || ch === EM_DASH || ch === EN_DASH;
}

/**
 * Converts `--` to an em dash, `...` to an ellipsis, and straight quotation
 * marks to typographic ones.
 *
 * A straight quote opens at the start of the text and after whitespace, an
 * opening bracket or a dash; anywhere else it closes (which also makes it the
 * apostrophe). Three refinements keep ordinary prose right:
 *   - emphasis asterisks are looked through, so *"word"* opens and closes;
 *   - a quote straight after an opening quote also opens ("'No,' he said.");
 *   - after a dash a quote opens only when a word follows it, so that speech
 *     broken off with a dash ("But I--") still closes.
 */
export function typeset(text: string): string {
  const source = text.replace(/\.\.\./g, ELLIPSIS).replace(/--/g, EM_DASH);
  let out = '';
  for (let i = 0; i < source.length; i++) {
    const ch = source.charAt(i);
    if (ch !== '"' && ch !== "'") {
      out += ch;
      continue;
    }
    let back = out.length - 1;
    while (back >= 0 && out.charAt(back) === '*') back--;
    const prev = back >= 0 ? out.charAt(back) : '';
    let ahead = i + 1;
    while (ahead < source.length && source.charAt(ahead) === '*') ahead++;
    const next = source.charAt(ahead);
    const wordFollows = next !== '' && !/[\s.,;:!?)\]}]/.test(next);
    const opening = opensAfter(prev) || (isDash(prev) && wordFollows);
    if (ch === '"') out += opening ? OPEN_DOUBLE : CLOSE_DOUBLE;
    else out += opening ? OPEN_SINGLE : CLOSE_SINGLE;
  }
  return out;
}

/** True when the text begins with a quotation mark of any kind, straight or typographic. */
export function startsWithQuote(text: string): boolean {
  return /^\*{0,2}["'\u201C\u2018\u201E\u00AB]/.test(text);
}

/** Counts words the way a reader would: runs of letters or digits, with apostrophes and hyphens inside them. */
export function countWords(text: string): number {
  const words = text.match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu);
  return words ? words.length : 0;
}
