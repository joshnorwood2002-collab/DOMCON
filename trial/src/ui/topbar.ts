// The thin bar across the top (on a wide page, the foot of the right-hand
// column): the month and the chapter; Breath and Standing as pips with their
// names; the file's spine, which thickens with every leaf, with its count and
// the stage the proceedings have reached; and the way into Settings.

import type { Engine, Id } from '../contracts.ts';
import { clear, el, fitText, svgBox } from './dom.ts';
import { settingsSvg } from './marks.ts';
import { leavesText, monthText, stageName } from './words.ts';

/** What the bar is showing. It follows the page, not the engine: a change appears when its line does. */
export interface Shown {
  chapter: Id | null;
  meters: Record<Id, number>;
  leaves: number;
}

export interface TopBar {
  readonly root: HTMLElement;
  update(shown: Readonly<Shown>): void;
}

export function createTopBar(engine: Engine, onSettings: () => void): TopBar {
  const story = engine.story;
  const when = el('span', 'bar-when');
  const spine = el('span', { class: 'spine', aria: { hidden: 'true' } });
  const leaves = el('span', 'bar-leaves');
  const file = el('span', { class: 'bar-file', role: 'img' }, spine, leaves);
  const meters = el('div', 'bar-meters');
  const settings = el('button', { class: 'bar-settings', type: 'button', aria: { label: 'Settings' }, onclick: onSettings }, svgBox(settingsSvg(), 'bar-settings-mark'));
  const root = el('header', 'topbar', settings, el('div', 'bar-main', when, el('div', 'bar-low', meters, file)));

  return {
    root,
    update(shown) {
      const chapter = shown.chapter === null ? undefined : story.chapters[shown.chapter];
      when.textContent = chapter ? `${monthText(chapter.month)} · ${engine.tell(chapter.name)}` : '';
      fitText(when);

      const stage = stageName(engine.stage());
      // One hairline per leaf, up to a width the bar can spare.
      spine.style.width = `${7 + Math.min(72, shown.leaves) * 0.55}px`;
      leaves.textContent = `${leavesText(shown.leaves)} · ${stage}`;
      file.setAttribute('aria-label', `The file: ${leavesText(shown.leaves)}. Stage: ${stage}.`);

      clear(meters);
      for (const id of Object.keys(story.meters)) {
        const def = story.meters[id];
        if (!def) continue;
        const name = engine.tell(def.name);
        const max = Math.max(1, engine.meterMax(id));
        const now = Math.min(max, Math.max(0, shown.meters[id] ?? 0));
        // At two or less the accused is short of breath (docs/DESIGN.md): the name is then set in red as well.
        const pips = el('span', { class: 'pips', aria: { hidden: 'true' } });
        for (let i = 0; i < max; i++) pips.appendChild(el('span', i < now ? 'pip on' : 'pip'));
        meters.appendChild(
          el('span', { class: `meter${id === 'breath' && now <= 2 ? ' low' : ''}`, role: 'img', aria: { label: `${name}: ${now} of ${max}` } }, el('span', { class: 'meter-name', text: name, aria: { hidden: 'true' } }), pips),
        );
      }
    },
  };
}
