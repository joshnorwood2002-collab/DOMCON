// Where the game keeps things between visits: the game in progress, the
// settings, the archive of endings reached, and the protagonist last made
// (src/ui/accused.ts reads and writes that one). One thing more is kept only
// for as long as the tab is open: the form of a new game as it was last left
// (accused.ts again). Storage may be missing or may throw (a private window,
// an embedded preview): every call here then falls back to memory, and the
// game carries on for as long as the page is open.

import type { Id, SaveStore, Settings } from '../contracts.ts';

export const SAVE_SLOT = 'matter-of-k.save';
export const SETTINGS_SLOT = 'matter-of-k.settings';
export const ARCHIVE_SLOT = 'matter-of-k.archive';
/** The protagonist last made on this device, with whom the form of a new game arrives filled in. */
export const ACCUSED_SLOT = 'matter-of-k.accused';
/**
 * The form of a new game as it stood when it was last left, until the file is
 * opened. It is kept for this visit only: a reload keeps it, and closing the
 * tab throws it away.
 */
export const DRAFT_SLOT = 'matter-of-k.draft';

/**
 * localStorage when it works, memory when it does not. The draft of the form
 * alone goes to sessionStorage, which lasts no longer than the tab.
 */
export function createSaveStore(): SaveStore {
  const memory = new Map<string, string>();
  const storage = (slot: string): Storage | null => {
    try {
      return slot === DRAFT_SLOT ? window.sessionStorage : window.localStorage;
    } catch {
      return null;
    }
  };
  return {
    read(slot) {
      const kept = memory.get(slot);
      if (kept !== undefined) return kept;
      try {
        return storage(slot)?.getItem(slot) ?? null;
      } catch {
        return null;
      }
    },
    write(slot, text) {
      try {
        const s = storage(slot);
        if (s) {
          s.setItem(slot, text);
          memory.delete(slot);
          return true;
        }
      } catch {
        // Full, or forbidden: keep it in memory below.
      }
      memory.set(slot, text);
      return false;
    },
    remove(slot) {
      memory.delete(slot);
      try {
        storage(slot)?.removeItem(slot);
      } catch {
        // Nothing to remove from a storage that cannot be reached.
      }
    },
  };
}

// ---------------------------------------------------------------- settings

/**
 * The settings as the interface keeps them: those of the contract, and one
 * more of its own. Sound can be switched off without losing where its volume
 * was set.
 */
export interface UiSettings extends Settings {
  soundOn: boolean;
}

export const DEFAULT_SETTINGS: Readonly<UiSettings> = {
  musicVolume: 0.7,
  effectsVolume: 0.8,
  pace: 'line',
  textSize: 0,
  reducedMotion: false,
  soundOn: true,
};

function unit(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

/** The saved settings, with anything missing or strange replaced by the default. */
export function loadSettings(store: SaveStore): UiSettings {
  const settings: UiSettings = { ...DEFAULT_SETTINGS };
  try {
    const raw: unknown = JSON.parse(store.read(SETTINGS_SLOT) ?? 'null');
    if (typeof raw === 'object' && raw !== null) {
      const bag = raw as Record<string, unknown>;
      settings.musicVolume = unit(bag['musicVolume'], settings.musicVolume);
      settings.effectsVolume = unit(bag['effectsVolume'], settings.effectsVolume);
      if (bag['pace'] === 'line' || bag['pace'] === 'all') settings.pace = bag['pace'];
      const size = bag['textSize'];
      if (typeof size === 'number' && Number.isInteger(size) && size >= -1 && size <= 2) settings.textSize = size;
      if (typeof bag['reducedMotion'] === 'boolean') settings.reducedMotion = bag['reducedMotion'];
      if (typeof bag['soundOn'] === 'boolean') settings.soundOn = bag['soundOn'];
    }
  } catch {
    // Not JSON: the defaults stand.
  }
  return settings;
}

export function saveSettings(store: SaveStore, settings: UiSettings): void {
  store.write(SETTINGS_SLOT, JSON.stringify(settings));
}

/** Actual acquittal: the game in progress, the settings, the archive, the protagonist remembered and the form half filled in are all destroyed. */
export function destroyEverything(store: SaveStore): void {
  for (const slot of [SAVE_SLOT, SETTINGS_SLOT, ARCHIVE_SLOT, ACCUSED_SLOT, DRAFT_SLOT]) store.remove(slot);
}

// ---------------------------------------------------------------- the archive

/** One ending reached on this device. */
export interface ArchiveEntry {
  readonly id: Id;
  /** The day the file was closed, as an ISO date. */
  readonly date: string;
  /** How many leaves the file had. */
  readonly leaves: number;
  /** Whose file it was, as the file had it: "Marta M." Files closed before the accused had a name of their own have none. */
  readonly who?: string;
  /** The ending's caption as it was printed for that accused ("She held herself in readiness."). Older files have none. */
  readonly about?: string;
}

/** The longest name of an accused the archive keeps. */
const WHO_MAX = 40;

/** The longest caption of an ending the archive keeps. */
const ABOUT_MAX = 160;

/** A name or a caption read from the archive: one line of plain text of at most `max` characters, or nothing. */
function lineOfText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const plain = v
    .slice(0, max * 8)
    .replace(/[{}\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return Array.from(plain).slice(0, max).join('').trim();
}

/** A name read from the archive: one line of plain text, or nothing. */
function whoseText(v: unknown): string {
  return lineOfText(v, WHO_MAX);
}

export function loadArchive(store: SaveStore): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  try {
    const raw: unknown = JSON.parse(store.read(ARCHIVE_SLOT) ?? '[]');
    if (!Array.isArray(raw)) return entries;
    for (const item of raw.slice(0, 500)) {
      if (typeof item !== 'object' || item === null) continue;
      const bag = item as Record<string, unknown>;
      const id = bag['id'];
      const date = bag['date'];
      const leaves = bag['leaves'];
      if (typeof id !== 'string' || !/^[a-z][a-z0-9_]*$/.test(id)) continue;
      const who = whoseText(bag['who']);
      const about = lineOfText(bag['about'], ABOUT_MAX);
      entries.push({
        id,
        date: typeof date === 'string' ? date.slice(0, 40) : '',
        leaves: typeof leaves === 'number' && Number.isFinite(leaves) ? Math.max(0, Math.trunc(leaves)) : 0,
        ...(who === '' ? {} : { who }),
        ...(about === '' ? {} : { about }),
      });
    }
  } catch {
    // Not JSON: no endings are remembered.
  }
  return entries;
}

export function addToArchive(store: SaveStore, entry: ArchiveEntry): ArchiveEntry[] {
  const entries = [...loadArchive(store), entry];
  store.write(ARCHIVE_SLOT, JSON.stringify(entries));
  return entries;
}

/** The endings reached before, each once, in the order they were first reached. */
export function endingsReached(entries: readonly ArchiveEntry[]): Id[] {
  const ids: Id[] = [];
  for (const entry of entries) if (!ids.includes(entry.id)) ids.push(entry.id);
  return ids;
}
