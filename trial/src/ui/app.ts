// The interface as a whole: the cover and the open notebook, and the passing
// between them. It keeps the settings, saves the game after every move, keeps
// the archive of endings reached, and hands key presses to whichever screen is
// showing. It talks to the engine, the art and the sound only through the
// contracts; src/main.ts hands in the two functions that turn a game into
// text and back.

import type { Art, AudioEngine, Engine, GameState, Id, SaveStore, Settings } from '../contracts.ts';
import { clear, el } from './dom.ts';
import { buildCover } from './cover.ts';
import { createGameScreen } from './game.ts';
import type { GameScreen } from './game.ts';
import { createPortraits } from './portraits.ts';
import { bindSound } from './sound.ts';
import { SAVE_SLOT, addToArchive, endingsReached, loadArchive, loadSettings } from './store.ts';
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

export interface Interface {
  /** Shows the cover. Call once, when the page is ready. */
  start(): void;
  /** The settings in force. The settings page (not built yet) changes them through here. */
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

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (game?.key(event)) event.preventDefault();
  });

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
    });
    game = screen;
    clear(stage);
    stage.appendChild(screen.root);
    return screen;
  }

  function begin(): void {
    const build = Object.keys(story.builds)[0];
    if (build === undefined) return;
    const events = engine.start({ build, seed: deps.seed(), before: endingsReached(loadArchive(store)) });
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
        onBegin: begin,
        onResume: resume,
      }),
    );
  }

  return { start: showCover, settings };
}
