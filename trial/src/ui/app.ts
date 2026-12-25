// The interface as a whole: the cover and the open notebook, and the passing
// between them. It keeps the settings, saves the game after every move, keeps
// the archive of endings reached, and hands key presses to whichever screen is
// showing. It talks to the engine, the art and the sound only through the
// contracts; src/main.ts hands in the two functions that turn a game into
// text and back.

import type { Art, AudioEngine, Disposition, Engine, GameState, Id, Protagonist, SaveStore, Settings } from '../contracts.ts';
import { openArchive } from './archive.ts';
import { buildCover } from './cover.ts';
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

/** A protagonist as the form a new game begins with hands them over. */
export interface Made {
  readonly who: Protagonist;
  /** Their starting character in the player's own proportions, or null for the story's ready-made one. */
  readonly disposition: Disposition | null;
}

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
      ...(inGame ? { onShutNotebook: showCover } : {}),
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
    const build = Object.keys(story.builds)[0];
    if (build === undefined) return;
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
    openGame().resume(saved.revised ? 'Resumed. The script has been revised since this page was written: whatever was being said is over, and K. is where he was.' : 'Resumed.');
  }

  /** The file of a finished game is closed: it goes into the archive and the notebook is shut. */
  function closeFile(ending: Id): void {
    addToArchive(store, { id: ending, date: new Date().toISOString().slice(0, 10), leaves: engine.state.file.length });
    store.remove(SAVE_SLOT);
    showCover();
  }

  function resumeLine(state: GameState): string {
    const chapter = state.chapter === null ? undefined : story.chapters[state.chapter];
    const parts = chapter ? [monthText(chapter.month), chapter.name] : [];
    parts.push(leavesText(state.file.length));
    return parts.join(' · ');
  }

  function showCover(): void {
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
        onBegin: () => begin(),
        onResume: resume,
        onArchive: () => openArchive(deps.root, story, loadArchive(store)),
        onSettings: showSettings,
      }),
    );
    // Coming back to the cover, the focus has nowhere to be: it goes to the first thing on it.
    if (shownBefore) stage.querySelector<HTMLElement>('.cover-button')?.focus({ preventScroll: true });
    shownBefore = true;
  }

  return { start: showCover, begin, settings };
}
