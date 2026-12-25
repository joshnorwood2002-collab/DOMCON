// The interface as a whole: the cover, the form on which the accused is
// entered, and the open notebook, and the passing between them. It keeps the
// settings, saves the game after every move, keeps the archive of endings
// reached, remembers the protagonist last made, and hands key presses to
// whichever screen is showing. It talks to the engine, the art and the sound only through the
// contracts; src/main.ts hands in the two functions that turn a game into
// text and back.

import type { Art, AudioEngine, Engine, GameState, Id, SaveStore, Settings } from '../contracts.ts';
import { enterSomebody, firstBuild, forgetDraft, keepDraft, recall, recallDraft, remember, whose } from './accused.ts';
import type { Made } from './accused.ts';
import { openArchive } from './archive.ts';
import { buildCover } from './cover.ts';
import { SETTLE_MS, buildCreation } from './creation.ts';
import { dialogOpen } from './dialog.ts';
import { clear, el } from './dom.ts';
import { createGameScreen } from './game.ts';
import type { GameScreen } from './game.ts';
import { createPortraits } from './portraits.ts';
import { openSettings } from './settings.ts';
import { bindSound } from './sound.ts';
import { DEFAULT_SETTINGS, SAVE_SLOT, addToArchive, destroyEverything, endingsReached, loadArchive, loadSettings, saveSettings } from './store.ts';
import type { UiSettings } from './store.ts';
import { leavesText, monthText } from './words.ts';

export interface InterfaceDeps {
  /** The element the game is built in. */
  readonly root: HTMLElement;
  readonly engine: Engine;
  readonly art: Art;
  readonly audio: AudioEngine;
  readonly store: SaveStore;
  /** A seed for the dice of a new game. */
  seed(): number;
  readonly title: string;
  readonly tagline: string;
  readonly version: string;
  /** Turns a game in progress into text, and text back into a game (null when it cannot be resumed). */
  writeSave(state: GameState): string;
  readSave(text: string): { state: GameState; revised: boolean } | null;
}

export type { Made } from './accused.ts';

export interface Interface {
  /** Shows the cover. Call once, when the page is ready. */
  start(): void;
  /**
   * Begins a new game at once, without the form: as the protagonist given,
   * or, with none, as the story's own. The game in progress, if any, is lost.
   */
  begin(made?: Made): void;
  /** The settings in force. */
  readonly settings: Readonly<Settings>;
}

/** Puts the settings that are about looks onto the page, where the stylesheet reads them. */
export function applySettings(settings: Readonly<Settings>): void {
  const page = document.documentElement;
  page.dataset['text'] = String(settings.textSize);
  if (settings.reducedMotion) page.dataset['motion'] = 'less';
  else delete page.dataset['motion'];
}

export function createInterface(deps: InterfaceDeps): Interface {
  const { engine, store } = deps;
  const story = engine.story;
  const settings = loadSettings(store);
  applySettings(settings);
  const sound = bindSound(deps.audio, settings);

  deps.root.classList.add('app');
  const stage = el('div', 'stage');
  const portraits = createPortraits(story, deps.art, deps.root);
  deps.root.replaceChildren(portraits.keep, stage);

  let game: GameScreen | null = null;
  /** False until the cover has been shown once: the page does not take the focus as it loads. */
  let shownBefore = false;

  // ---- a press that outlives the screen it was made on
  //
  // When the form opens, is left, or hands over to the game, what lies under
  // the finger is something else from one moment to the next: the tabs of the
  // notebook are where the foot of the form was. A second quick press is
  // meant for what was there before. So the new screen takes no press from a
  // finger or a mouse until it has been seen (settle). The keyboard presses
  // whatever has the focus, wherever it lies, so a key is let rest only where
  // it was a key that brought the new screen, and the focus has landed on
  // something that the same key would press: that key, pressed again before
  // the screen has been seen, does nothing. It is the second press of a
  // double press that is let rest, and no other: one press, of that one key.
  // Somebody who reads on by the keyboard as fast as the keys can be pressed
  // is not kept waiting, and a key pressed after a finger or a mouse brought
  // the screen is a press of its own. A key held down through the change
  // repeats into nothing until it is let go.
  /** Enter or Space, while what its press does is being done: so a change of screen knows the key that made it. */
  let answering: string | null = null;
  /** The key that brought the screen now showing, while a second press of it would still be the tail of the first. */
  let quietKey: string | null = null;
  /** Until this moment (by performance.now) one more press of `quietKey` does nothing. */
  let quietUntil = 0;
  /** The keys that were down when the screen last changed, or whose press was let rest, until each is let go. */
  const heldOver = new Set<string>();
  /** The keys that are down. */
  const down = new Set<string>();
  /** A key whose press was let rest: its release is let rest with it. */
  let rested: string | null = null;
  const presses = (event: KeyboardEvent): boolean => event.key === 'Enter' || event.key === ' ';
  /** A press of Enter or Space is about to be answered: whatever it presses is pressed before this turn of the page's work is over. */
  function answer(key: string): void {
    answering = key;
    window.setTimeout(() => {
      if (answering === key) answering = null;
    }, 0);
  }
  document.addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat) heldOver.delete(event.key);
      down.add(event.key);
      if (!presses(event)) return;
      const second = !event.repeat && event.key === quietKey && performance.now() < quietUntil;
      if (second) {
        // One press is let rest, and no more.
        quietKey = null;
        // Held down, the second press repeats into nothing as well.
        heldOver.add(event.key);
      }
      if (second || (event.repeat && heldOver.has(event.key))) {
        rested = event.key;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // Enter presses a button as it goes down.
      answer(event.key);
    },
    true,
  );
  document.addEventListener(
    'keyup',
    (event) => {
      down.delete(event.key);
      heldOver.delete(event.key);
      if (rested === event.key) {
        rested = null;
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // Space presses a button as it comes up.
      if (presses(event)) answer(event.key);
    },
    true,
  );
  window.addEventListener('blur', () => {
    // A key let go while the window was away is never heard of again.
    down.clear();
    heldOver.clear();
  });

  /** How many times a screen has been let settle: the last of them is the one that ends it. */
  let settles = 0;
  /** True while the screen in the stage takes no press. */
  let settling = false;
  document.addEventListener(
    'mousedown',
    (event) => {
      // A press that falls through a screen that takes none lands on nothing: it must not take the focus from where it was just put.
      if (settling) event.preventDefault();
    },
    true,
  );

  /**
   * The screen in the stage has just replaced another under a press. For a
   * short while it takes no press from a finger or a mouse. With `keys`, if
   * it was Enter or Space that brought it, one more press of that key within
   * the same while is let rest too.
   */
  function settle(keys: boolean): void {
    const screen = stage.firstElementChild;
    const mine = ++settles;
    settling = true;
    if (screen instanceof HTMLElement) screen.style.pointerEvents = 'none';
    window.setTimeout(() => {
      if (screen instanceof HTMLElement) screen.style.pointerEvents = '';
      if (mine === settles) settling = false;
    }, SETTLE_MS);
    for (const key of down) heldOver.add(key);
    quietKey = keys ? answering : null;
    quietUntil = quietKey === null ? 0 : performance.now() + SETTLE_MS;
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    // While Settings, the Archive or a portrait is open, the keys are theirs.
    if (dialogOpen()) return;
    if (game?.key(event)) event.preventDefault();
  });

  function changeSettings(patch: Partial<UiSettings>): void {
    Object.assign(settings, patch);
    applySettings(settings);
    sound.volumes(settings);
    saveSettings(store, settings);
    game?.settingsChanged();
  }

  function showSettings(): void {
    const inGame = game !== null;
    openSettings({
      host: deps.root,
      settings,
      change: changeSettings,
      exportSave: () => (game !== null ? deps.writeSave(engine.state) : savedGame() !== null ? store.read(SAVE_SLOT) : null),
      canImport: (text) => deps.readSave(text) !== null,
      importSave(text) {
        const loaded = deps.readSave(text);
        if (!loaded) return;
        // Written out again in this version's own hand, and left on the cover to be resumed.
        store.write(SAVE_SLOT, deps.writeSave(loaded.state));
        showCover();
      },
      hasGame: () => game !== null || savedGame() !== null,
      destroy() {
        destroyEverything(store);
        Object.assign(settings, DEFAULT_SETTINGS);
        applySettings(settings);
        sound.volumes(settings);
        game?.settingsChanged();
        showCover();
      },
      ...(inGame ? { onShutNotebook: () => showCover() } : {}),
    });
  }

  function save(): void {
    store.write(SAVE_SLOT, deps.writeSave(engine.state));
  }

  function savedGame(): { state: GameState; revised: boolean } | null {
    const text = store.read(SAVE_SLOT);
    return text === null ? null : deps.readSave(text);
  }

  function openGame(): GameScreen {
    const screen = createGameScreen({
      engine,
      art: deps.art,
      sound,
      portraits,
      settings,
      save,
      onClosed: closeFile,
      onSettings: showSettings,
    });
    game = screen;
    clear(stage);
    stage.appendChild(screen.root);
    return screen;
  }

  function begin(made?: Made): void {
    const build = firstBuild(story);
    if (build === null) return;
    const events = engine.start({
      build,
      seed: deps.seed(),
      before: endingsReached(loadArchive(store)),
      ...(made ? { who: made.who } : {}),
      ...(made?.disposition ? { disposition: made.disposition } : {}),
    });
    save();
    openGame().begin(events);
  }

  function resume(): void {
    const saved = savedGame();
    if (!saved) {
      showCover();
      return;
    }
    engine.load(saved.state);
    // Told after the load, so that it is said of whoever this file is about.
    openGame().resume(saved.revised ? engine.tell('Resumed. The script has been revised since this page was written: whatever was being said is over, and {K}. is where {he} was.') : 'Resumed.');
  }

  /**
   * The form a new game begins with. It arrives filled in: with the
   * protagonist made on this device the last time, or with somebody the
   * office has entered. A form that was left unfinished in this tab (by
   * going back to the cover, or by loading the page again) comes back as it
   * was left, on the leaf it was left on. Nothing is begun, and the game in
   * progress is not touched, until the form is completed.
   */
  function showForm(): void {
    const build = firstBuild(story);
    if (build === null) return;
    const seed = deps.seed();
    const office = enterSomebody(engine, deps.art.wardrobe(), seed);
    const remembered = recall(store, engine, office);
    const entered = remembered ?? office;
    const form = buildCreation({
      engine,
      art: deps.art,
      build,
      entered,
      // Somebody remembered was made by hand; the office's own entry is only supposed.
      supposed: remembered === null,
      draft: recallDraft(store, engine, entered),
      seed,
      onBack: () => showCover(true),
      onDraft: (draft) => keepDraft(store, draft),
      onDone(made) {
        try {
          begin(made);
        } catch {
          // The engine refuses a character its rules do not allow: the form stays, and says so.
          return 'The file could not be opened as it stands.';
        }
        remember(store, made);
        forgetDraft(store);
        // The button that was pressed is gone, and the tabs of the notebook lie where it was.
        settle(true);
        // The focus goes to the sheet, where the first line is and where Space and Enter bring the next.
        stage.querySelector<HTMLElement>('.sheet')?.focus({ preventScroll: true });
        return null;
      },
    });
    game = null;
    clear(stage);
    stage.appendChild(form.root);
    // Whatever lies under the press that opened the form is not pressed by the tail of it.
    settle(false);
    form.focus();
  }

  /** The file of a finished game is closed: it goes into the archive and the notebook is shut. */
  function closeFile(ending: Id): void {
    const caption = story.endings[ending]?.about ?? '';
    addToArchive(store, {
      id: ending,
      date: new Date().toISOString().slice(0, 10),
      leaves: engine.state.file.length,
      who: whose(engine, engine.state.who),
      // The caption is kept as it was printed for this accused: the archive may be opened when somebody else is on the form.
      ...(caption === '' ? {} : { about: engine.tell(caption, engine.state.who) }),
    });
    store.remove(SAVE_SLOT);
    showCover();
  }

  function resumeLine(state: GameState): string {
    const chapter = state.chapter === null ? undefined : story.chapters[state.chapter];
    // Whose file it is, first.
    const parts = [whose(engine, state.who)];
    if (chapter) parts.push(monthText(chapter.month), engine.tell(chapter.name, state.who));
    parts.push(leavesText(state.file.length));
    return parts.join(' · ');
  }

  /** Shows the cover. Coming back from the form, the focus returns to Begin, where it was. */
  function showCover(fromForm = false): void {
    game = null;
    sound.ambience(null);
    const saved = savedGame();
    clear(stage);
    stage.appendChild(
      buildCover({
        title: deps.title,
        tagline: deps.tagline,
        version: deps.version,
        art: deps.art,
        resume: saved ? resumeLine(saved.state) : null,
        onBegin: showForm,
        onResume: resume,
        // A file closed before captions were kept is told about the script's own protagonist, whose file it then was.
        onArchive: () => openArchive(deps.root, story, loadArchive(store), (text) => engine.tell(text, engine.tidy({}))),
        onSettings: showSettings,
      }),
    );
    // Coming back to the cover, the focus has nowhere to be: it goes to the first thing on it.
    if (shownBefore) stage.querySelector<HTMLElement>(fromForm ? '.cover-begin' : '.cover-button')?.focus({ preventScroll: true });
    // "Back to the cover" was pressed where the cover now has buttons of its own, and the focus is on Begin.
    if (fromForm) settle(true);
    shownBefore = true;
  }

  return { start: () => showCover(), begin, settings };
}
