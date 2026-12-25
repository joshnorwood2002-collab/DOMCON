// The three accounts the Court keeps of how the accused behaves, as the file shows
// them: pairs of facing columns of small stamps, one stamp for every entry,
// and never a number. Used on the File tab and again after the Reading.

import type { CounterDef, GameState, Story } from '../contracts.ts';
import { el, svgBox } from './dom.ts';
import { smallStampSvg } from './marks.ts';
import { countWord } from './words.ts';
import type { Tell } from './words.ts';

/** The accounts of conduct in pairs, in the order the script declares them: Protest facing Deference, and so on. */
export function conductPairs(story: Story): [CounterDef, CounterDef][] {
  const conduct = Object.values(story.counters).filter((counter) => counter.kind === 'conduct');
  const pairs: [CounterDef, CounterDef][] = [];
  for (let i = 0; i + 1 < conduct.length; i += 2) {
    const left = conduct[i];
    const right = conduct[i + 1];
    if (left && right) pairs.push([left, right]);
  }
  return pairs;
}

/** No more stamps than this are struck in one column: a long column says "many" well enough. */
const MOST = 60;

/** A count in words, for those who cannot see the stamps: "no stamps", "one stamp", "four stamps". */
function stampsInWords(n: number): string {
  if (n <= 0) return 'no stamps';
  return `${countWord(n)} ${n === 1 ? 'stamp' : 'stamps'}`;
}

function column(counter: CounterDef, n: number, side: 'left' | 'right', tell: Tell): HTMLElement {
  const stamps = el('span', { class: 'account-stamps', aria: { hidden: 'true' } });
  for (let i = 0; i < Math.min(n, MOST); i++) stamps.appendChild(svgBox(smallStampSvg(`${counter.id}:${i}`), 'small-stamp'));
  return el(
    'div',
    { class: `account-side account-${side}`, data: { counter: counter.id } },
    el('span', { class: 'who account-name', text: tell(counter.name) }),
    el('span', { class: 'sr', text: `: ${stampsInWords(n)}. ` }),
    stamps,
  );
}

/** The three accounts, each as two facing columns. `tell` prints the protagonist's words into their names (Engine.tell). */
export function accountsBlock(story: Story, state: Readonly<GameState>, tell: Tell): HTMLElement {
  const block = el('div', 'accounts');
  for (const [left, right] of conductPairs(story)) {
    block.appendChild(
      el(
        'div',
        { class: 'account', role: 'group', aria: { label: `${tell(left.name)} and ${tell(right.name)}` } },
        column(left, state.counters[left.id] ?? 0, 'left', tell),
        column(right, state.counters[right.id] ?? 0, 'right', tell),
      ),
    );
  }
  return block;
}
