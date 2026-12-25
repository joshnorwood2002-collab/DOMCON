// The entry of the page: makes the engine, the art (with the owner's
// drawings), the sound and the interface, and wires them together.
//
//   ?seed=N   fixes the dice of a new game, and whom the office enters on
//             the form it begins with (otherwise the seed is random)
//   ?e2e      exposes window.__matterOfK for the browser tests (its begin()
//             starts a game without the form, as anybody the test names)

import story from 'story:compiled';
import drawings from 'portraits:drawings';
import { createArt } from './art/index.ts';
import { createAudio } from './audio/audio.ts';
import type { Engine, GameState, Story, View } from './contracts.ts';
import { createEngine } from './engine/engine.ts';
import { loadState, serializeState } from './engine/save.ts';
import { createInterface } from './ui/app.ts';
import type { Made } from './ui/app.ts';
import { createSaveStore } from './ui/store.ts';
import './ui/styles.css';
import './ui/creation.css';

declare global {
  interface Window {
    /** The test hook, present only with ?e2e in the address. */
    __matterOfK?: { engine: Engine; story: Story; view: () => View; state: () => GameState; begin: (made?: Made) => void };
  }
}

function boot(): void {
  const params = new URLSearchParams(window.location.search);
  const asked = Number(params.get('seed'));
  const fixedSeed = params.has('seed') && Number.isFinite(asked) ? Math.trunc(asked) >>> 0 : null;

  let root = document.getElementById('app');
  if (!root) {
    root = document.createElement('div');
    root.id = 'app';
    document.body.appendChild(root);
  }

  const engine = createEngine(story);
  const ui = createInterface({
    root,
    engine,
    art: createArt(drawings),
    audio: createAudio(),
    store: createSaveStore(),
    seed: () => fixedSeed ?? Math.floor(Math.random() * 0x100000000) >>> 0,
    title: __TITLE__,
    tagline: __TAGLINE__,
    version: __VERSION__,
    writeSave: serializeState,
    readSave: (text) => loadState(story, text),
  });

  if (params.has('e2e')) {
    window.__matterOfK = { engine, story, view: () => engine.view(), state: () => engine.state, begin: (made) => ui.begin(made) };
  }

  ui.start();
  document.documentElement.classList.add('game-ready');
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();
