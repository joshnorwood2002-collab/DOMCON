// The notebook open: the top bar, the picture, the sheet and the four tabs,
// and the play between them. On a phone they are stacked; on a wide page the
// stylesheet lays the same pieces out in columns (the sheet with its margin,
// and at the right the picture, the strap with the speaker's card, the meters
// and the spine). Every move the player makes goes through `run`:
// the engine is called, the game is saved, and what happened is handed to the
// sheet to be shown a line at a time. The bar and the picture follow the page
// rather than the engine, so that a change appears when its line does.

import type { Art, Engine, FigureOnStage, GameEvent, Id, PlaceView, Settings } from '../contracts.ts';
import { button, clear, el, fitText } from './dom.ts';
import { optionList, placeEntries, placeList } from './choices.ts';
import type { Numbered, PlaceEntry } from './choices.ts';
import type { EntryContext } from './entries.ts';
import { accountsBlock } from './conduct.ts';
import { calendarPanel, filePanel, submissionPanel } from './panels.ts';
import type { PanelActions, PanelMemory } from './panels.ts';
import { createPicture } from './picture.ts';
import type { Portraits } from './portraits.ts';
import { startReading } from './reading.ts';
import type { Reading } from './reading.ts';
import { createSheet } from './sheet.ts';
import type { Sound } from './sound.ts';
import { createStrap } from './strap.ts';
import { createTopBar } from './topbar.ts';
import type { Shown } from './topbar.ts';
import { closeness, isInverted } from './words.ts';

export interface GameDeps {
  readonly engine: Engine;
  readonly art: Art;
  readonly sound: Sound;
  readonly portraits: Portraits;
  readonly settings: Readonly<Settings>;
  /** Writes the game in progress to storage. Called after every call that changes it. */
  save(): void;
  /** The player has closed the file of a finished game. */
  onClosed(ending: Id): void;
  /** The player asked for the Settings page. */
  onSettings(): void;
}

export interface GameScreen {
  readonly root: HTMLElement;
  /** Plays the opening of a game the engine has just started. Call once the screen is in the document. */
  begin(events: readonly GameEvent[]): void;
  /** Shows a loaded game where it was left. `note` is a graphite line to put under the restored page. */
  resume(note: string): void;
  /** A key was pressed while this screen was showing. Returns true when it was used. */
  key(event: KeyboardEvent): boolean;
  /** The settings were changed: take up the new pace, and fit the names to the new size of type. */
  settingsChanged(): void;
}

type TabName = 'sheet' | 'file' | 'submission' | 'calendar';
const TABS: readonly { readonly name: TabName; readonly label: string }[] = [
  { name: 'sheet', label: 'Sheet' },
  { name: 'file', label: 'File' },
  { name: 'submission', label: 'Submission' },
  { name: 'calendar', label: 'Calendar' },
];

/** The meter the Court's air takes from. The script calls it this; without it no plate is ever close. */
const BREATH = 'breath';

export function createGameScreen(deps: GameDeps): GameScreen {
  const { engine, art, sound } = deps;
  const story = engine.story;
  /** Prints the protagonist's words into a text read straight from the story. */
  const tell = (text: string): string => engine.tell(text);
  // The cards are this game's from here on: its protagonist's words, and its protagonist's own portrait.
  deps.portraits.follow(engine);
  const ctx: EntryContext = { story, art, portraits: deps.portraits, tell };

  const shown: Shown = { chapter: null, meters: {}, leaves: 0 };
  const topbar = createTopBar(engine, deps.onSettings);
  const picture = createPicture(art);
  const strap = createStrap(deps.portraits);
  const sheet = createSheet(ctx, { onEvent, onSettled });
  sheet.setPace(deps.settings.pace);
  const memory: PanelMemory = { made: new Set() };

  const side = el('div', 'side', topbar.root, picture.root, strap.root);
  const sheetView = el('section', { class: 'view view-sheet', id: 'tab-sheet', role: 'tabpanel', aria: { labelledby: 'tabname-sheet' } }, sheet.root);
  const panelView = el('section', { class: 'view view-panel', id: 'tab-panel', role: 'tabpanel', hidden: true });
  // Reachable from the keyboard, so that the arrow keys can scroll it.
  panelView.tabIndex = 0;
  const tabButtons = new Map<TabName, HTMLButtonElement>();
  const tabStrip = el('nav', { class: 'tabs', role: 'tablist', aria: { label: 'The notebook' } });
  for (const item of TABS) {
    const b = el(
      'button',
      { class: 'tab', id: `tabname-${item.name}`, type: 'button', role: 'tab', onclick: () => selectTab(item.name) },
      el('span', { class: 'tab-label', text: item.label }),
      el('span', { class: 'tab-mark', hidden: true }),
    );
    tabButtons.set(item.name, b);
    tabStrip.appendChild(b);
  }
  // The arrow keys go from tab to tab, as in any strip of tabs.
  tabStrip.addEventListener('keydown', (event) => {
    const at = TABS.findIndex((item) => item.name === tab);
    const to =
      event.key === 'ArrowRight' ? (at + 1) % TABS.length : event.key === 'ArrowLeft' ? (at + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1;
    const next = TABS[to];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    selectTab(next.name);
    tabButtons.get(next.name)?.focus();
  });
  const root = el('main', 'screen game', side, tabStrip, sheetView, panelView);

  let tab: TabName = 'sheet';
  let numbered: Numbered | null = null;
  /** The place the picture is showing. */
  let placeId: Id | null = null;
  let reading: Reading | null = null;
  /** Where the end of a game has got to: the ending named, the file being read out, the file read. */
  let end: 'no' | 'named' | 'reading' | 'read' = 'no';

  sheet.root.addEventListener('scroll', () => picture.sheetScrolled(sheet.root.scrollTop), { passive: true });
  // Names in the bar are sized to fit, so they are fitted again when the page changes width.
  let refitting = 0;
  window.addEventListener('resize', () => {
    if (!root.isConnected) return;
    topbar.update(shown);
    window.clearTimeout(refitting);
    refitting = window.setTimeout(() => {
      sheet.refit();
      for (const name of strap.root.querySelectorAll<HTMLElement>('.fit')) fitText(name);
    }, 120);
  });
  sheet.root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (end === 'reading' && !target?.closest('button')) reading?.skip();
  });

  // ------------------------------------------------------------ the picture

  function breathNow(): number {
    return shown.meters[BREATH] ?? engine.state.meters[BREATH] ?? 6;
  }

  function showPlate(id: Id, artId: Id, about: string, figures: readonly FigureOnStage[]): void {
    const court = art.isCourt(artId);
    const close = story.meters[BREATH] ? closeness(court, breathNow()) : 0;
    picture.show({ art: artId, about, figures, mood: { inverted: isInverted(artId, engine.stage()), closeness: close } });
    sound.closeness(close);
    sound.ambience(artId);
    if (id !== placeId) {
      placeId = id;
      picture.open();
    }
  }

  function figuresOf(place: PlaceView): FigureOnStage[] {
    const figures: FigureOnStage[] = [];
    for (const spot of place.spots) {
      if (spot.character === undefined) continue;
      figures.push({ anchor: spot.anchor, character: spot.character, look: story.characters[spot.character]?.look ?? {} });
    }
    return figures;
  }

  /** The place the engine says the accused is in now, when it says so. */
  function livePlace(): PlaceView | null {
    const view = engine.view();
    return view.mode === 'choice' || view.mode === 'explore' ? view.place : null;
  }

  /** Shows a place by id. The one the accused is in comes with the people standing in it; one only passed through is shown empty. */
  function showPlace(id: Id): void {
    const live = livePlace();
    if (live && live.id === id) {
      showPlate(id, live.art, live.about, figuresOf(live));
      return;
    }
    const def = story.locations[id];
    const plate = def?.art.find((a) => a.cond === undefined) ?? def?.art[0];
    if (def && plate) showPlate(id, plate.id, tell(def.about), []);
  }

  // ------------------------------------------------------------ following the page

  function onEvent(event: GameEvent): void {
    switch (event.t) {
      case 'line':
        if (event.who.kind === 'character') strap.show(event.who.id);
        else if (event.who.kind === 'k') strap.showSelf();
        if (event.who.kind === 'file') {
          shown.leaves++;
          topbar.update(shown);
          sound.cue('type');
        } else if (event.who.kind === 'voice') {
          sound.cue('pencil');
        }
        break;
      case 'echo':
        strap.showSelf();
        break;
      case 'check':
        sound.cue('dice');
        window.setTimeout(() => sound.cue('stamp'), 520);
        break;
      case 'chapter':
        shown.chapter = event.id;
        topbar.update(shown);
        sound.cue('page');
        break;
      case 'place':
        strap.show(null);
        showPlace(event.id);
        // Open, and held open through the scrolling that brings this very line into view: a new place is looked at first.
        picture.open();
        break;
      case 'sound':
        sound.cue(event.cue);
        break;
      case 'notice':
        if (event.notice.kind === 'meter') {
          shown.meters[event.notice.id] = Math.max(0, (shown.meters[event.notice.id] ?? 0) + event.notice.delta);
          topbar.update(shown);
          if (placeId !== null && event.notice.id === BREATH) showPlace(placeId);
        }
        break;
      case 'ending':
        picture.open();
        break;
      default:
        break;
    }
  }

  /**
   * Sets the bar back to how things stood before a batch of events, so that
   * each change can appear with its own line as the batch is read.
   */
  function rewind(events: readonly GameEvent[]): void {
    const state = engine.state;
    shown.leaves = state.file.length;
    for (const id of Object.keys(story.meters)) shown.meters[id] = state.meters[id] ?? 0;
    for (const event of events) {
      if (event.t === 'line' && event.who.kind === 'file') shown.leaves--;
      else if (event.t === 'notice' && event.notice.kind === 'meter') shown.meters[event.notice.id] = (shown.meters[event.notice.id] ?? 0) - event.notice.delta;
    }
    shown.leaves = Math.max(0, shown.leaves);
    topbar.update(shown);
  }

  /** Makes the bar, the picture and the tabs agree with the engine. */
  function sync(): void {
    const state = engine.state;
    shown.chapter = state.chapter;
    shown.leaves = state.file.length;
    for (const id of Object.keys(story.meters)) shown.meters[id] = state.meters[id] ?? 0;
    topbar.update(shown);
    // With nowhere to be (the game has ended) the last picture stays exactly as it was.
    const live = livePlace();
    if (live) showPlate(live.id, live.art, live.about, figuresOf(live));
    else if (placeId === null && state.location !== null) showPlace(state.location);
    markTabs();
  }

  function onSettled(): void {
    sync();
    showWaiting();
  }

  // ------------------------------------------------------------ what the game is waiting for

  function clearWaiting(): void {
    numbered = null;
    sheet.setFoot(null);
    picture.setMarks([]);
    picture.pin(false);
  }

  function showWaiting(): void {
    const view = engine.view();
    switch (view.mode) {
      case 'choice': {
        picture.setMarks([]);
        picture.pin(false);
        numbered = optionList(story, tell, view.options, (key) => run(() => engine.choose(key)));
        sheet.setFoot(numbered.node);
        break;
      }
      case 'explore': {
        const entries = placeEntries(view.place);
        const go = (entry: PlaceEntry): void => run(() => (entry.way ? engine.travel(entry.key) : engine.interact(entry.key)));
        numbered = placeList(view.place, entries, go);
        picture.pin(true);
        picture.setMarks(entries.map((entry) => ({ n: entry.n, anchor: entry.anchor, label: entry.label, way: entry.way, used: entry.used, pick: () => go(entry) })));
        sheet.setFoot(numbered.node);
        break;
      }
      case 'ended':
        showEnd();
        break;
      case 'unstarted':
        clearWaiting();
        break;
    }
  }

  /** One move by the player. Whatever was still waiting to be read is shown first. */
  function run(call: () => GameEvent[]): void {
    if (end !== 'no') return;
    sheet.flush();
    let events: GameEvent[];
    try {
      events = call();
    } catch (error) {
      // The engine refuses a move by throwing and leaves the game as it was.
      console.error(error);
      sheet.note('That cannot be done just now.');
      showWaiting();
      return;
    }
    deps.save();
    clearWaiting();
    selectTab('sheet');
    rewind(events);
    sheet.play(events);
    keepFocus();
  }

  /**
   * The thing that was pressed (a choice, a mark, a button on a tab) is gone
   * from the page: the focus goes to the sheet, where Space and Enter bring
   * the next line and Tab leads to whatever now stands at its foot.
   */
  function keepFocus(): void {
    if (!root.isConnected) return;
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && root.contains(at) && at.getClientRects().length > 0) return;
    sheet.root.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------ the end

  function showEnd(): void {
    if (end !== 'no') return;
    end = 'named';
    clearWaiting();
    picture.open();
    sheet.setFoot(button('continue', 'The Reading', beginReading));
  }

  function beginReading(): void {
    if (end !== 'named') return;
    end = 'reading';
    // The typing can be skipped: by this button, by a tap on the page, by Space or Enter.
    sheet.setFoot(button('continue skip-reading', 'Skip the typing', () => reading?.skip()));
    reading = startReading({
      sheet,
      leaves: engine.state.file,
      cue: (id) => sound.cue(id),
      onDone: () => {
        end = 'read';
        reading = null;
        // After the file, the three accounts, as the file keeps them.
        sheet.append(el('div', 'e end-accounts', el('h3', { class: 'e-place', text: 'The accounts' }), accountsBlock(story, engine.state, tell)));
        const ending = engine.state.ending;
        sheet.setFoot(button('continue close-file', 'Close the file', () => ending !== null && deps.onClosed(ending)));
        keepFocus();
      },
    });
    keepFocus();
  }

  // ------------------------------------------------------------ the tabs

  function markTabs(): void {
    const state = engine.state;
    const marks: Record<TabName, string | null> = { sheet: null, file: null, submission: null, calendar: null };
    if (state.points > 0) marks.file = 'a point to place';
    const slots = engine.pencilSlots();
    if (slots.used < slots.total && Object.keys(story.ideas).some((id) => state.ideas[id]?.status === 'offered')) marks.submission = 'an idea to take up';
    for (const { name, label } of TABS) {
      const b = tabButtons.get(name);
      const mark = b?.querySelector<HTMLElement>('.tab-mark');
      if (!b || !mark) continue;
      const text = marks[name];
      mark.hidden = text === null;
      b.setAttribute('aria-label', text === null ? label : `${label}: ${text}`);
    }
  }

  const actions: PanelActions = {
    spendPoint(voice) {
      if (engine.spendPoint(voice)) changedFromPanel();
    },
    takeUpIdea(idea) {
      if (engine.takeUpIdea(idea)) changedFromPanel();
    },
    dropIdea(idea) {
      if (engine.dropIdea(idea)) changedFromPanel();
    },
    useItem(item) {
      run(() => engine.useItem(item));
    },
    redraw: renderPanel,
  };

  /** Something was changed from a tab: save it, and let everything that shows a number catch up. */
  function changedFromPanel(): void {
    deps.save();
    if (!sheet.pending()) {
      sync();
      if (end === 'no') showWaiting();
    }
    markTabs();
    renderPanel();
  }

  function renderPanel(): void {
    if (tab === 'sheet') return;
    // The button that was pressed is about to be built again: remember which it was, so that the focus can go back to it.
    const at = document.activeElement instanceof HTMLElement && panelView.contains(document.activeElement) ? document.activeElement : null;
    const holder = at?.closest<HTMLElement>('[data-voice], [data-idea], [data-item]') ?? null;
    const where = holder ? (['voice', 'idea', 'item'] as const).map((key) => (holder.dataset[key] !== undefined ? `[data-${key}="${holder.dataset[key]}"]` : '')).join('') : '';
    const kind = at?.className ?? '';

    const scroll = panelView.scrollTop;
    clear(panelView);
    panelView.appendChild(tab === 'file' ? filePanel(ctx, engine, actions, memory) : tab === 'submission' ? submissionPanel(engine, actions) : calendarPanel(engine, actions));
    panelView.scrollTop = scroll;

    if (at) {
      const again = where ? panelView.querySelector<HTMLElement>(where) : null;
      const target = (again ? (Array.from(again.querySelectorAll('button')).find((b) => b.className === kind) ?? again.querySelector('button')) : null) ?? panelView;
      target.focus({ preventScroll: true });
    }
  }

  function selectTab(next: TabName): void {
    const changed = next !== tab;
    tab = next;
    for (const [name, b] of tabButtons) {
      b.classList.toggle('current', name === tab);
      b.setAttribute('aria-selected', name === tab ? 'true' : 'false');
      b.setAttribute('aria-controls', name === 'sheet' ? 'tab-sheet' : 'tab-panel');
      // One stop for the Tab key in the strip; the arrow keys do the rest.
      b.tabIndex = name === tab ? 0 : -1;
    }
    root.classList.toggle('on-panel', tab !== 'sheet');
    sheetView.hidden = tab !== 'sheet';
    panelView.hidden = tab === 'sheet';
    if (tab !== 'sheet') {
      panelView.setAttribute('aria-labelledby', `tabname-${tab}`);
      if (changed) clear(panelView);
      renderPanel();
      if (changed) panelView.scrollTop = 0;
    } else {
      clear(panelView);
    }
  }
  selectTab('sheet');

  return {
    root,
    begin(events) {
      rewind(events);
      // The first picture is on the page before the first tap: the notebook does not open on a blank.
      const first = events.find((event) => event.t === 'place');
      if (first && first.t === 'place') showPlace(first.id);
      sheet.play(events);
    },
    resume(note) {
      sheet.restore(engine.state.record);
      sheet.note(note);
      // Whoever spoke last in the place the accused is in has their card under the strap again.
      let speaker: Id | null = null;
      let self = false;
      for (const event of engine.state.record) {
        if (event.t === 'place') {
          speaker = null;
          self = false;
        } else if (event.t === 'line' && event.who.kind === 'character') {
          speaker = event.who.id;
          self = false;
        } else if (event.t === 'echo' || (event.t === 'line' && event.who.kind === 'k')) {
          self = true;
        }
      }
      if (self) strap.showSelf();
      else strap.show(speaker);
      sync();
      showWaiting();
      sheet.root.scrollTop = sheet.root.scrollHeight;
      picture.open();
    },
    key(event) {
      if (tab !== 'sheet') return false;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const onControl = target !== null && target.closest('button, a, input, select, textarea') !== null;
      if (event.key === ' ' || event.key === 'Enter') {
        // A focused button takes its own Space and Enter.
        if (onControl) return false;
        if (sheet.pending()) return sheet.advance();
        if (end === 'reading' && reading) {
          reading.skip();
          return true;
        }
        return false;
      }
      if (/^[1-9]$/.test(event.key) && !sheet.pending() && numbered && end === 'no') {
        numbered.pick(Number(event.key));
        return true;
      }
      return false;
    },
    settingsChanged() {
      sheet.setPace(deps.settings.pace);
      topbar.update(shown);
      sheet.refit();
    },
  };
}
