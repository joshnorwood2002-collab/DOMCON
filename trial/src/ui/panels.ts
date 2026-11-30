// The three tabs beside the sheet, in plain but correct form: the File (the
// stage, the twelve voices and a point to place, the leaves so far), the
// Submission (ideas on offer, paragraphs in pencil, paragraphs in ink) and
// the Calendar (what K. has to see to and what is in his pockets). Each
// function builds its page afresh from the engine's state.

import type { Engine, Id } from '../contracts.ts';
import { button, el } from './dom.ts';
import { emblemBox } from './entries.ts';
import type { EntryContext } from './entries.ts';
import { countWord, leavesText, modifierText, monthText, remainingText, stageName } from './words.ts';

export interface PanelActions {
  /** Places a waiting point on a voice. */
  spendPoint(voice: Id): void;
  takeUpIdea(idea: Id): void;
  dropIdea(idea: Id): void;
  useItem(item: Id): void;
}

function section(title: string, ...children: (Node | null)[]): HTMLElement {
  const box = el('section', 'panel-section', el('h3', { class: 'panel-title', text: title }));
  for (const child of children) if (child) box.appendChild(child);
  return box;
}

function pips(now: number, max: number): HTMLElement {
  const row = el('span', { class: 'pips', aria: { hidden: 'true' } });
  for (let i = 0; i < max; i++) row.appendChild(el('span', i < now ? 'pip on' : 'pip'));
  return row;
}

// ---------------------------------------------------------------- File

export function filePanel(ctx: EntryContext, engine: Engine, actions: PanelActions): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-file');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The File' }));
  panel.appendChild(el('p', { class: 'typed panel-line', text: `Stage of the proceedings: ${stageName(engine.stage())}. ${leavesText(state.file.length)}.` }));

  const points = state.points;
  if (points > 0) {
    panel.appendChild(el('p', { class: 'panel-note', text: points === 1 ? 'A point to place.' : `${countWord(points).charAt(0).toUpperCase()}${countWord(points).slice(1)} points to place.` }));
  }

  for (const groupId of Object.keys(story.groups)) {
    const group = story.groups[groupId];
    if (!group) continue;
    const box = el('section', 'panel-section voices');
    box.appendChild(el('h3', 'panel-title', emblemBox(ctx, groupId), el('span', { text: group.name })));
    const list = el('ul', 'voice-list');
    for (const id of Object.keys(story.voices)) {
      const voice = story.voices[id];
      if (!voice || voice.group !== groupId) continue;
      const rating = Math.max(0, engine.rating(id));
      const max = Math.max(story.rules.maxRating, rating);
      const base = state.ratings[id] ?? 0;
      const row = el(
        'li',
        'voice-row',
        el('div', 'voice-top', el('span', { class: 'who', text: voice.name }), pips(rating, max), el('span', { class: 'sr', text: `${rating} of ${max}` })),
        el('p', { class: 'voice-about', text: voice.about }),
      );
      if (points > 0 && !voice.locked && base < story.rules.maxRating) {
        const place = button('small-button', 'Place the point', () => actions.spendPoint(id));
        place.setAttribute('aria-label', `Place the point on ${voice.name}`);
        row.appendChild(place);
      }
      list.appendChild(row);
    }
    box.appendChild(list);
    panel.appendChild(box);
  }

  const leaves = el('ol', 'leaves typed');
  for (const leaf of state.file) leaves.appendChild(el('li', { text: leaf.text }));
  panel.appendChild(section('The leaves so far', state.file.length > 0 ? leaves : el('p', { class: 'panel-empty', text: 'Nothing has been entered yet.' })));
  return panel;
}

// ---------------------------------------------------------------- Submission

export function submissionPanel(engine: Engine, actions: PanelActions): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-submission');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The Submission' }));

  const inked: Id[] = [];
  const pencilled: Id[] = [];
  const offered: Id[] = [];
  for (const id of Object.keys(story.ideas)) {
    const status = state.ideas[id]?.status;
    if (status === 'held') inked.push(id);
    else if (status === 'mulling') pencilled.push(id);
    else if (status === 'offered') offered.push(id);
  }
  const slots = engine.pencilSlots();
  panel.appendChild(el('p', { class: 'typed panel-line', text: `${remainingText(inked.length)} In pencil: ${slots.used} of ${slots.total}.` }));

  const ink = el('div', 'paragraphs');
  for (const id of inked) {
    const idea = story.ideas[id];
    if (!idea) continue;
    ink.appendChild(el('article', 'paragraph inked', el('h4', { class: 'who', text: idea.name }), el('p', { class: 'typed', text: idea.result })));
  }
  panel.appendChild(section('In ink', inked.length > 0 ? ink : el('p', { class: 'panel-empty', text: 'Nothing has been fair-copied.' })));

  const pencil = el('div', 'paragraphs');
  for (const id of pencilled) {
    const idea = story.ideas[id];
    if (!idea) continue;
    const costs = idea.during.map((m) => modifierText(story, m)).filter((t): t is string => t !== null);
    pencil.appendChild(
      el(
        'article',
        'paragraph pencilled',
        el('h4', { class: 'who', text: idea.name }),
        el('p', { class: 'pencil-text', text: idea.prompt }),
        el('p', { class: 'paragraph-cost', text: costs.length > 0 ? `While in pencil: ${costs.join(', ')}.` : 'While in pencil it costs nothing.' }),
        idea.endless ? el('p', { class: 'paragraph-cost', text: 'It cannot be fair-copied.' }) : null,
        button('small-button', 'Rub out', () => actions.dropIdea(id)),
      ),
    );
  }
  panel.appendChild(section('In pencil', pencilled.length > 0 ? pencil : el('p', { class: 'panel-empty', text: 'Nothing is in pencil.' })));

  const slips = el('div', 'paragraphs');
  const room = slots.used < slots.total;
  for (const id of offered) {
    const idea = story.ideas[id];
    if (!idea) continue;
    const costs = idea.during.map((m) => modifierText(story, m)).filter((t): t is string => t !== null);
    const take = button('small-button', 'Take up', () => actions.takeUpIdea(id));
    if (!room) {
      take.setAttribute('disabled', '');
      take.title = 'All the pencil places are taken.';
    }
    slips.appendChild(
      el(
        'article',
        'paragraph offered',
        el('h4', { class: 'who', text: idea.name }),
        el('p', { class: 'pencil-text', text: idea.prompt }),
        costs.length > 0 ? el('p', { class: 'paragraph-cost', text: `While in pencil: ${costs.join(', ')}.` }) : null,
        take,
        room ? null : el('span', { class: 'paragraph-cost', text: ' No pencil place is free.' }),
      ),
    );
  }
  panel.appendChild(section('Ideas not yet taken up', offered.length > 0 ? slips : el('p', { class: 'panel-empty', text: 'None at present.' })));
  return panel;
}

// ---------------------------------------------------------------- Calendar

export function calendarPanel(engine: Engine, actions: PanelActions): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-calendar');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The Calendar' }));
  const chapter = state.chapter === null ? undefined : story.chapters[state.chapter];
  if (chapter) panel.appendChild(el('p', { class: 'typed panel-line', text: `${monthText(chapter.month)}. ${chapter.name}: ${chapter.date}.` }));

  const open = el('ul', 'task-list');
  const done = el('ul', 'task-list done');
  for (const id of Object.keys(story.tasks)) {
    const task = story.tasks[id];
    const status = state.tasks[id];
    if (!task || !status) continue;
    const row = el('li', {}, el('span', { class: 'task-name', text: task.name }), status === 'open' ? el('p', { class: 'task-about', text: task.about }) : el('span', { class: 'sr', text: ' (seen to)' }));
    (status === 'open' ? open : done).appendChild(row);
  }
  panel.appendChild(section('To see to', open.childElementCount > 0 ? open : el('p', { class: 'panel-empty', text: 'Nothing at present.' })));
  if (done.childElementCount > 0) panel.appendChild(section('Seen to', done));

  const pockets = el('ul', 'pocket-list');
  const mayUse = engine.view().mode === 'choice' || engine.view().mode === 'explore';
  for (const id of Object.keys(story.items)) {
    const item = story.items[id];
    const count = state.items[id] ?? 0;
    if (!item || count <= 0) continue;
    const row = el('li', {}, el('span', { class: 'task-name', text: count > 1 ? `${item.name} (${count})` : item.name }), el('p', { class: 'task-about', text: item.about }));
    if (item.use && mayUse) row.appendChild(button('small-button', 'Use', () => actions.useItem(id)));
    pockets.appendChild(row);
  }
  panel.appendChild(section('In his pockets', pockets.childElementCount > 0 ? pockets : el('p', { class: 'panel-empty', text: 'Nothing.' })));
  return panel;
}
