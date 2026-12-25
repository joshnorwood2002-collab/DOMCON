// The three tabs beside the sheet. The File: the stage and the leaf count,
// the twelve voices in their groups with a point to place, the three accounts
// of conduct as facing columns of stamps, the habit tallies, the doors, and
// every leaf so far. The Submission: the document itself, inked paragraphs
// typed and pencilled ones in violet, with the ideas on offer as slips at its
// foot. The Calendar: twelve leaves, those gone torn off; what K. has to see
// to; his pockets. Each function builds its page afresh from the engine.

import type { Engine, Id, IdeaDef, Story } from '../contracts.ts';
import { accountsBlock } from './conduct.ts';
import { button, el, svgBox } from './dom.ts';
import { emblemBox } from './entries.ts';
import type { EntryContext } from './entries.ts';
import { doorSvg, tallySvg, tickSvg } from './marks.ts';
import { CountWord, countWord, leavesText, modifierText, monthText, remainingText, signed, stageName } from './words.ts';

export interface PanelActions {
  /** Places a waiting point on a voice. */
  spendPoint(voice: Id): void;
  takeUpIdea(idea: Id): void;
  dropIdea(idea: Id): void;
  useItem(item: Id): void;
  /** Something on the panel was opened or shut: build it again. */
  redraw(): void;
}

/** What a panel remembers between one building and the next. */
export interface PanelMemory {
  /** Voices whose rating is laid out in its parts. */
  readonly made: Set<Id>;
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

const STAGES = 5;

function stageList(stage: number): HTMLElement {
  const list = el('ol', { class: 'stages typed', aria: { label: `Stage ${countWord(stage)} of ${countWord(STAGES)}` } });
  for (let n = 1; n <= STAGES; n++) {
    if (n > stage) {
      // What is to come is not in the file yet: a blank line.
      list.appendChild(el('li', { class: 'stage-row to-come', aria: { hidden: 'true' } }));
    } else if (n === stage) {
      list.appendChild(el('li', 'stage-row present', svgBox(tickSvg(`stage:${n}`), 'tick'), el('span', { text: stageName(n) }), el('span', { class: 'sr', text: ' (the present stage)' })));
    } else {
      list.appendChild(el('li', { class: 'stage-row passed', text: stageName(n) }));
    }
  }
  return list;
}

function voiceRow(engine: Engine, id: Id, actions: PanelActions, memory: PanelMemory): HTMLElement | null {
  const story = engine.story;
  const state = engine.state;
  const voice = story.voices[id];
  if (!voice) return null;
  const rating = Math.max(0, engine.rating(id));
  const max = Math.max(story.rules.maxRating, rating);
  const base = state.ratings[id] ?? 0;
  const row = el(
    'li',
    { class: 'voice-row', data: { voice: id } },
    el('div', 'voice-top', el('span', { class: 'who', text: voice.name }), pips(rating, max), el('span', { class: 'sr', text: `${countWord(rating)} of ${countWord(max)}` })),
    el('p', { class: 'voice-about', text: voice.about }),
  );

  const open = memory.made.has(id);
  const toggle = button('small-button made-toggle', 'Made of', () => {
    if (open) memory.made.delete(id);
    else memory.made.add(id);
    actions.redraw();
  });
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  toggle.setAttribute('aria-label', `${voice.name}: what its rating is made of`);
  const acts = el('div', 'voice-actions', toggle);
  if (state.points > 0) {
    if (!voice.locked && base < story.rules.maxRating) {
      const place = button('small-button place-point', 'Place the point', () => actions.spendPoint(id));
      place.setAttribute('aria-label', `Place the point on ${voice.name}`);
      acts.appendChild(place);
    } else {
      acts.appendChild(el('span', { class: 'voice-closed', text: voice.locked ? 'No point can be placed here.' : 'It can go no higher.' }));
    }
  }
  row.appendChild(acts);

  if (open) {
    const parts = el('ul', 'made typed');
    for (const part of engine.ratingParts(id)) {
      // The first part is where the voice stands by itself; the others are what is added and taken away.
      const amount = part.reason === 'Base' ? String(part.n) : signed(part.n);
      parts.appendChild(el('li', {}, el('span', { class: 'made-n', text: amount }), el('span', { text: part.reason === 'Base' ? 'By itself' : part.reason })));
    }
    parts.appendChild(el('li', 'made-sum', el('span', { class: 'made-n', text: String(rating) }), el('span', { text: 'As it stands' })));
    row.appendChild(parts);
  }
  return row;
}

function tallies(story: Story, counters: Readonly<Record<Id, number>>): HTMLElement {
  const list = el('ul', 'tallies');
  for (const counter of Object.values(story.counters)) {
    if (counter.kind !== 'habit') continue;
    const n = Math.max(0, counters[counter.id] ?? 0);
    const marks = el('span', { class: 'tally', aria: { hidden: 'true' } });
    if (n === 0) marks.appendChild(el('span', { class: 'tally-none', text: '—' }));
    for (let done = 0; done < Math.min(n, 100); done += 5) marks.appendChild(svgBox(tallySvg(Math.min(5, n - done), `${counter.id}:${done}`), 'tally-bundle'));
    list.appendChild(
      el(
        'li',
        { class: 'tally-row', data: { counter: counter.id } },
        el('div', 'tally-top', el('span', { class: 'who', text: counter.name }), marks, el('span', { class: 'sr', text: n === 0 ? ': none.' : `: ${countWord(n)}.` })),
        el('p', { class: 'task-about', text: counter.about }),
      ),
    );
  }
  return list;
}

function doors(seen: Readonly<Record<string, true>>, tried: Readonly<Record<string, true>>): HTMLElement {
  const keys = [...Object.keys(seen), ...Object.keys(tried).filter((key) => seen[key] !== true)];
  const offered = keys.length;
  const opened = keys.filter((key) => tried[key] === true).length;
  const box = el('div', 'doors');
  box.appendChild(el('p', { class: 'typed doors-line', text: `Doors offered: ${countWord(offered) === 'no' ? 'none' : countWord(offered)}. Doors tried: ${countWord(opened) === 'no' ? 'none' : countWord(opened)}.` }));
  if (offered > 0) {
    const row = el('div', { class: 'door-row', aria: { hidden: 'true' } });
    for (const key of keys.slice(0, 80)) row.appendChild(svgBox(doorSvg(tried[key] === true, key), `door-mark${tried[key] === true ? ' tried' : ''}`));
    box.appendChild(row);
  }
  return box;
}

function leaves(engine: Engine): HTMLElement {
  const story = engine.story;
  const file = engine.state.file;
  if (file.length === 0) return el('p', { class: 'panel-empty', text: 'Nothing has been entered yet.' });
  const box = el('div', 'leaf-groups');
  let chapter: Id | null | undefined;
  let list: HTMLOListElement | null = null;
  file.forEach((leaf, index) => {
    if (list === null || leaf.chapter !== chapter) {
      chapter = leaf.chapter;
      const name = chapter === null ? undefined : story.chapters[chapter]?.name;
      if (name) box.appendChild(el('h4', { class: 'who leaf-chapter', text: name }));
      list = el('ol', 'leaves typed');
      list.start = index + 1;
      // The numbers run on from one chapter to the next.
      list.style.counterReset = `leaf ${index}`;
      box.appendChild(list);
    }
    list.appendChild(el('li', { text: leaf.text }));
  });
  return box;
}

export function filePanel(ctx: EntryContext, engine: Engine, actions: PanelActions, memory: PanelMemory): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-file');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The File' }));

  const spine = el('span', { class: 'spine spine-large', aria: { hidden: 'true' } });
  spine.style.width = `${10 + Math.min(72, state.file.length) * 1.1}px`;
  panel.appendChild(
    el(
      'div',
      'file-top',
      el('p', { class: 'typed file-count' }, spine, el('span', { text: `${leavesText(state.file.length)}.` })),
      el('h3', { class: 'who stages-title', text: 'Stage of the proceedings' }),
      stageList(engine.stage()),
    ),
  );

  const points = state.points;
  if (points > 0) panel.appendChild(el('p', { class: 'panel-note', text: points === 1 ? 'A point to place.' : `${CountWord(points)} points to place.` }));

  for (const groupId of Object.keys(story.groups)) {
    const group = story.groups[groupId];
    if (!group) continue;
    const box = el('section', 'panel-section voices');
    box.appendChild(el('h3', 'panel-title', emblemBox(ctx, groupId), el('span', { text: group.name })));
    if (group.about) box.appendChild(el('p', { class: 'group-about', text: group.about }));
    const list = el('ul', 'voice-list');
    for (const id of Object.keys(story.voices)) {
      if (story.voices[id]?.group !== groupId) continue;
      const row = voiceRow(engine, id, actions, memory);
      if (row) list.appendChild(row);
    }
    box.appendChild(list);
    panel.appendChild(box);
  }

  panel.appendChild(section('The accounts', accountsBlock(story, state)));
  panel.appendChild(section('His habits', tallies(story, state.counters)));
  panel.appendChild(section('Doors', doors(state.doorsSeen, state.doorsTried)));
  panel.appendChild(section('The leaves so far', leaves(engine)));
  return panel;
}

// ---------------------------------------------------------------- Submission

function costs(story: Story, idea: IdeaDef): string {
  const list = idea.during.map((m) => modifierText(story, m)).filter((t): t is string => t !== null);
  return list.length > 0 ? `While it stays in pencil: ${list.join(', ')}.` : 'While it stays in pencil it costs nothing.';
}

export function submissionPanel(engine: Engine, actions: PanelActions): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-submission');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The Submission' }));

  const inked: IdeaDef[] = [];
  const pencilled: IdeaDef[] = [];
  const offered: IdeaDef[] = [];
  for (const idea of Object.values(story.ideas)) {
    const status = state.ideas[idea.id]?.status;
    if (status === 'held') inked.push(idea);
    else if (status === 'mulling') pencilled.push(idea);
    else if (status === 'offered') offered.push(idea);
  }
  const slots = engine.pencilSlots();

  const doc = el('article', { class: 'document', aria: { label: 'The document' } });
  doc.appendChild(el('p', { class: 'typed doc-head', text: 'SUBMISSION' }));
  inked.forEach((idea, index) => {
    doc.appendChild(el('section', { class: 'paragraph inked', data: { idea: idea.id } }, el('h4', { class: 'typed paragraph-name', text: `${index + 1}. ${idea.name}` }), el('p', { class: 'typed', text: idea.result })));
  });
  for (const idea of pencilled) {
    const rub = button('small-button rub-out', 'Rub out', () => actions.dropIdea(idea.id));
    rub.setAttribute('aria-label', `Rub it out: ${idea.name}`);
    doc.appendChild(
      el(
        'section',
        { class: 'paragraph pencilled', data: { idea: idea.id } },
        el('h4', { class: 'who paragraph-name', text: idea.name }),
        el('span', { class: 'sr', text: '(in pencil) ' }),
        el('p', { class: 'pencil-text', text: idea.prompt }),
        el('p', { class: 'paragraph-cost', text: costs(story, idea) }),
        idea.endless ? el('p', { class: 'paragraph-cost', text: 'It cannot be fair-copied.' }) : null,
        rub,
      ),
    );
  }
  if (inked.length === 0 && pencilled.length === 0) doc.appendChild(el('p', { class: 'doc-empty', text: 'Nothing has been written.' }));
  doc.appendChild(el('p', { class: 'typed doc-remains', text: remainingText(inked.length) }));
  panel.appendChild(doc);

  const room = slots.used < slots.total;
  panel.appendChild(
    el('p', {
      class: 'pencil-places',
      text: slots.used === 0 ? `Nothing is in pencil. There is room for ${countWord(slots.total)} paragraphs at once.` : `In pencil: ${countWord(slots.used)} of ${countWord(slots.total)} places.`,
    }),
  );

  const slips = el('div', 'slips-foot');
  for (const idea of offered) {
    const take = room ? button('small-button take-up', 'Take up', () => actions.takeUpIdea(idea.id)) : null;
    take?.setAttribute('aria-label', `Take up: ${idea.name}`);
    slips.appendChild(
      el(
        'article',
        { class: 'slip', data: { idea: idea.id } },
        el('h4', { class: 'who paragraph-name', text: idea.name }),
        el('p', { class: 'pencil-text', text: idea.prompt }),
        el('p', { class: 'paragraph-cost', text: costs(story, idea) }),
        take,
        room ? null : el('p', { class: 'paragraph-cost', text: 'No pencil place is free.' }),
      ),
    );
  }
  panel.appendChild(section('Ideas not yet taken up', offered.length > 0 ? slips : el('p', { class: 'panel-empty', text: 'None at present.' })));
  return panel;
}

// ---------------------------------------------------------------- Calendar

const MONTHS = 12;

function calendarLeaves(present: number): HTMLElement {
  const list = el('ol', { class: 'cal-leaves', aria: { label: 'The twelve months' } });
  for (let month = 1; month <= MONTHS; month++) {
    const state = month < present ? 'gone' : month === present ? 'present' : 'to-come';
    const said = state === 'gone' ? 'torn off' : state === 'present' ? 'the present month' : 'to come';
    list.appendChild(
      el(
        'li',
        { class: `cal-leaf ${state}`, data: { month: String(month) } },
        el('span', { class: 'cal-top', aria: { hidden: 'true' } }),
        el('span', { class: 'cal-number', text: String(month), aria: { hidden: 'true' } }),
        el('span', { class: 'sr', text: `Month ${countWord(month)}: ${said}.` }),
      ),
    );
  }
  return list;
}

export function calendarPanel(engine: Engine, actions: PanelActions): HTMLElement {
  const story = engine.story;
  const state = engine.state;
  const panel = el('div', 'panel panel-calendar');
  panel.appendChild(el('h2', { class: 'panel-head', text: 'The Calendar' }));
  const chapter = state.chapter === null ? undefined : story.chapters[state.chapter];
  panel.appendChild(calendarLeaves(chapter?.month ?? 0));
  if (chapter) panel.appendChild(el('p', { class: 'typed panel-line cal-line', text: `${monthText(chapter.month)}. ${chapter.name}: ${chapter.date}.` }));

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
  const mode = engine.view().mode;
  const mayUse = mode === 'choice' || mode === 'explore';
  for (const counter of Object.values(story.counters)) {
    // A purse is shown at all times, empty or not.
    if (counter.kind !== 'purse') continue;
    const n = state.counters[counter.id] ?? 0;
    pockets.appendChild(el('li', {}, el('span', { class: 'task-name', text: `${counter.name}: ${n === 0 ? 'none' : countWord(n)}` }), el('p', { class: 'task-about', text: counter.about })));
  }
  for (const id of Object.keys(story.items)) {
    const item = story.items[id];
    const count = state.items[id] ?? 0;
    if (!item || count <= 0) continue;
    const row = el('li', { data: { item: id } }, el('span', { class: 'task-name', text: count > 1 ? `${item.name} (${countWord(count)})` : item.name }), el('p', { class: 'task-about', text: item.about }));
    if (item.use && mayUse) {
      const use = button('small-button use-item', 'Use', () => actions.useItem(id));
      use.setAttribute('aria-label', `Use: ${item.name}`);
      row.appendChild(use);
    }
    pockets.appendChild(row);
  }
  panel.appendChild(section('In his pockets', pockets.childElementCount > 0 ? pockets : el('p', { class: 'panel-empty', text: 'Nothing.' })));
  return panel;
}
