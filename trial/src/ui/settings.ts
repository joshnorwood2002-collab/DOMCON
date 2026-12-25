// The Settings page, reached from the cover and from the top bar: text size
// in four steps, pace, sound and its volume, less motion, the save as text
// (out into a box to be copied, in by pasting: there is no download, since
// the page may be shown in a frame that forbids one), and "Actual acquittal:
// destroy the file", which asks twice within the page before it erases
// everything, and says beforehand what everything is.

import { openDialog } from './dialog.ts';
import { button, clear, el } from './dom.ts';
import type { UiSettings } from './store.ts';

export interface SettingsDeps {
  /** The element dialogs are put in. */
  readonly host: HTMLElement;
  /** The settings in force. Read when the page opens. */
  readonly settings: Readonly<UiSettings>;
  /** Changes some settings, at once and for good. */
  change(patch: Partial<UiSettings>): void;
  /** The game in progress as text, or null when there is none. */
  exportSave(): string | null;
  /** True when the text is a save this version can resume. */
  canImport(text: string): boolean;
  /** Puts an imported save in place of the game in progress. */
  importSave(text: string): void;
  /** True when a game in progress would be lost by importing another. */
  hasGame(): boolean;
  /** Erases the save, the settings, the archive and whoever was last entered on the form of a new game. */
  destroy(): void;
  /** Set when the notebook is open: a button to shut it and go back to the cover. */
  readonly onShutNotebook?: () => void;
}

const SIZES: readonly { readonly value: number; readonly label: string }[] = [
  { value: -1, label: 'Small' },
  { value: 0, label: 'Usual' },
  { value: 1, label: 'Large' },
  { value: 2, label: 'Larger' },
];

let serial = 0;

/** A group of radio buttons under a legend. */
function radios<T extends string | number>(legend: string, name: string, options: readonly { readonly value: T; readonly label: string }[], current: T, pick: (value: T) => void): HTMLElement {
  const group = el('fieldset', 'set-group', el('legend', { class: 'set-legend', text: legend }));
  const row = el('div', 'set-options');
  for (const option of options) {
    const input = el('input');
    input.type = 'radio';
    input.name = name;
    input.value = String(option.value);
    input.checked = option.value === current;
    input.addEventListener('change', () => {
      if (input.checked) pick(option.value);
    });
    row.appendChild(el('label', 'set-option', input, el('span', { text: option.label })));
  }
  group.appendChild(row);
  return group;
}

function checkbox(label: string, checked: boolean, change: (on: boolean) => void): { row: HTMLLabelElement; input: HTMLInputElement } {
  const input = el('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => change(input.checked));
  return { row: el('label', 'set-option set-check', input, el('span', { text: label })), input };
}

function systemAsksForLessMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Opens the Settings page. */
export function openSettings(deps: SettingsDeps): void {
  const id = ++serial;
  const dialog = openDialog(deps.host, { label: 'Settings', className: 'sheet-dialog settings' });
  const box = dialog.box;
  const now = deps.settings;

  const done = button('small-button dialog-done', 'Done', () => dialog.shut());
  done.dataset['autofocus'] = 'yes';
  box.appendChild(el('div', 'dialog-head', el('h2', { class: 'panel-head', text: 'Settings' }), done));

  // ------------------------------------------------------------ reading

  box.appendChild(radios('Text size', `set-size-${id}`, SIZES, now.textSize, (value) => deps.change({ textSize: value })));
  box.appendChild(
    radios<UiSettings['pace']>(
      'Pace',
      `set-pace-${id}`,
      [
        { value: 'line', label: 'A line at a time' },
        { value: 'all', label: 'Everything up to the next choice' },
      ],
      now.pace,
      (value) => deps.change({ pace: value }),
    ),
  );

  // ------------------------------------------------------------ sound

  const volume = el('input');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.step = '5';
  volume.value = String(Math.round(now.effectsVolume * 100));
  volume.id = `set-volume-${id}`;
  volume.disabled = !now.soundOn;
  volume.addEventListener('input', () => {
    const v = Math.min(1, Math.max(0, Number(volume.value) / 100));
    // The rooms are kept a little under the one-off sounds, as they were set to begin with.
    deps.change({ effectsVolume: v, musicVolume: v * 0.875 });
  });
  const sound = checkbox('Sound', now.soundOn, (on) => {
    volume.disabled = !on;
    deps.change({ soundOn: on });
  });
  box.appendChild(
    el(
      'fieldset',
      'set-group',
      el('legend', { class: 'set-legend', text: 'Sound' }),
      sound.row,
      el('div', 'set-volume', el('label', { class: 'set-volume-label', text: 'Volume' }), volume),
      el('p', { class: 'set-note', text: 'Nothing is told by sound alone.' }),
    ),
  );
  box.querySelector<HTMLLabelElement>('.set-volume-label')?.setAttribute('for', volume.id);

  // ------------------------------------------------------------ motion

  const motion = checkbox('Less motion', now.reducedMotion, (on) => deps.change({ reducedMotion: on }));
  box.appendChild(
    el(
      'fieldset',
      'set-group',
      el('legend', { class: 'set-legend', text: 'Motion' }),
      motion.row,
      el('p', {
        class: 'set-note',
        text: systemAsksForLessMotion() ? 'This device already asks for less motion: stamps, dice and leaves keep still whatever is set here.' : 'Stamps, dice and calendar leaves keep still, and the file is read out at once.',
      }),
    ),
  );

  // ------------------------------------------------------------ the save as text

  const out = el('textarea', 'set-text');
  out.readOnly = true;
  out.rows = 4;
  out.hidden = true;
  out.setAttribute('aria-label', 'The file in progress, as text');
  out.spellcheck = false;
  const outNote = el('p', { class: 'set-note', role: 'status' });
  const selectAll = button('small-button', 'Select it all', () => {
    out.focus();
    out.select();
    outNote.textContent = 'Selected. Copy it, and keep it somewhere.';
    // Copying is tried as well, quietly: a frame may forbid it, and then the selection is what is left.
    try {
      void navigator.clipboard?.writeText(out.value).then(
        () => {
          outNote.textContent = 'Copied.';
        },
        () => undefined,
      );
    } catch {
      // The selection stands.
    }
  });
  selectAll.hidden = true;
  const exportButton = button('small-button export-save', 'Export the file as text', () => {
    const text = deps.exportSave();
    if (text === null) {
      out.hidden = true;
      selectAll.hidden = true;
      outNote.textContent = 'There is no file in progress.';
      return;
    }
    out.value = text;
    out.hidden = false;
    selectAll.hidden = false;
    outNote.textContent = 'This is the file in progress. Select it and copy it.';
  });

  const input = el('textarea', 'set-text import-text');
  input.rows = 4;
  input.spellcheck = false;
  input.setAttribute('aria-label', 'A file to import: paste its text here');
  input.placeholder = 'Paste a file here';
  const inNote = el('p', { class: 'set-note', role: 'status' });
  let importArmed = false;
  const importButton = button('small-button import-save', 'Import', () => {
    const text = input.value.trim();
    if (text === '') {
      inNote.textContent = 'Paste the text of a file first.';
      return;
    }
    if (!deps.canImport(text)) {
      importArmed = false;
      importButton.textContent = 'Import';
      inNote.textContent = 'That is not a file this notebook can read.';
      return;
    }
    // Importing over a game in progress loses it, so it is asked for twice.
    if (deps.hasGame() && !importArmed) {
      importArmed = true;
      importButton.textContent = 'Import: the file in progress is lost';
      inNote.textContent = 'There is a file in progress. Importing replaces it.';
      return;
    }
    dialog.shut();
    deps.importSave(text);
  });
  input.addEventListener('input', () => {
    importArmed = false;
    importButton.textContent = 'Import';
    inNote.textContent = '';
  });

  box.appendChild(
    el('fieldset', 'set-group', el('legend', { class: 'set-legend', text: 'The file as text' }), el('div', 'set-buttons', exportButton, selectAll), out, outNote, input, el('div', 'set-buttons', importButton), inNote),
  );

  // ------------------------------------------------------------ shutting the notebook

  const shutNotebook = deps.onShutNotebook;
  if (shutNotebook) {
    box.appendChild(
      el(
        'fieldset',
        'set-group',
        el('legend', { class: 'set-legend', text: 'The notebook' }),
        el(
          'div',
          'set-buttons',
          button('small-button shut-notebook', 'Shut the notebook', () => {
            dialog.shut();
            shutNotebook();
          }),
        ),
        el('p', { class: 'set-note', text: 'The file is kept as it stands. Resume takes it up again.' }),
      ),
    );
  }

  // ------------------------------------------------------------ actual acquittal

  const destroyBox = el('div', { class: 'set-destroy', role: 'group', aria: { label: 'Actual acquittal' } });
  function destroyStep(step: 0 | 1 | 2): void {
    clear(destroyBox);
    if (step === 0) {
      destroyBox.appendChild(button('small-button destroy', 'Actual acquittal: destroy the file', () => destroyStep(1)));
      return;
    }
    const leave = button('small-button destroy-leave', 'Leave it', () => {
      destroyStep(0);
      destroyBox.querySelector<HTMLElement>('button')?.focus();
    });
    const go =
      step === 1
        ? button('small-button destroy destroy-first', 'Destroy the file', () => destroyStep(2))
        : button('small-button destroy destroy-second', 'Yes: destroy it', () => {
            dialog.shut();
            deps.destroy();
          });
    destroyBox.append(
      el('p', {
        class: 'set-warning',
        role: 'alert',
        text:
          step === 1
            ? 'In an actual acquittal the file is destroyed: the game in progress, the settings, the archive of endings reached, and the accused last entered. Nothing remains.'
            : 'Asked a second time, as is required. It cannot be undone.',
      }),
      el('div', 'set-buttons', go, leave),
    );
    leave.focus();
  }
  destroyStep(0);
  box.appendChild(el('fieldset', 'set-group set-last', el('legend', { class: 'set-legend', text: 'Actual acquittal' }), destroyBox));

  dialog.focus();
}
