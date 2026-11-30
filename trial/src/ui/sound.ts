// The interface's hold on the sound: it unlocks it on the first tap or key,
// keeps the volumes at what the settings say, silences everything while the
// page is hidden, and never lets a failure in the sound stop the game.

import type { AudioEngine, Id } from '../contracts.ts';
import type { UiSettings } from './store.ts';

export interface Sound {
  /** A one-off sound, the script's or the interface's own. */
  cue(id: Id): void;
  /** The room tone for a plate; null for silence. */
  ambience(plate: Id | null): void;
  /** How close the Court's air is, 0 to 1. */
  closeness(value: number): void;
  /** Call when the settings change. Sound switched off is both volumes at nothing. */
  volumes(settings: Readonly<UiSettings>): void;
}

export function bindSound(audio: AudioEngine, settings: Readonly<UiSettings>): Sound {
  const safely = (work: () => void): void => {
    try {
      work();
    } catch {
      // Nothing is ever told by sound alone, so a sound that fails is simply not heard.
    }
  };
  let ambience: Id | null | undefined;
  let close = -1;

  const unlock = (): void => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    safely(() => audio.unlock());
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);

  document.addEventListener('visibilitychange', () => safely(() => audio.setSuspended(document.hidden)));
  const volumes = (now: Readonly<UiSettings>): void => safely(() => audio.setVolume(now.soundOn ? now.musicVolume : 0, now.soundOn ? now.effectsVolume : 0));
  volumes(settings);

  return {
    cue: (id) => safely(() => audio.cue(id)),
    ambience(plate) {
      if (plate === ambience) return;
      ambience = plate;
      safely(() => audio.setAmbience(plate));
    },
    closeness(value) {
      if (value === close) return;
      close = value;
      // Not in the contract: the sound module offers it, and it is used when it is there.
      const extra = audio as AudioEngine & { setCloseness?: (v: number) => void };
      safely(() => extra.setCloseness?.(value));
    },
    volumes,
  };
}
