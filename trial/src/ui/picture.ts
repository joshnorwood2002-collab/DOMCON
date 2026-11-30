// The picture: the plate of the place K. is in, as the art module draws it.
// It is full width and 5:3; when the sheet is scrolled it folds down to a
// 64-pixel strip that a tap opens again. While K. is looking around it stays
// open and carries a numbered mark at each thing that can be gone up to.

import type { Art, FigureOnStage, Id, SceneMood } from '../contracts.ts';
import { clear, el } from './dom.ts';

export interface Plate {
  readonly art: Id;
  /** The place's description: what a screen reader is told the picture shows. */
  readonly about: string;
  readonly figures: readonly FigureOnStage[];
  readonly mood: SceneMood;
}

export interface PictureMark {
  readonly n: number;
  readonly anchor: string;
  readonly label: string;
  readonly way: boolean;
  readonly used: boolean;
  pick(): void;
}

export interface Picture {
  readonly root: HTMLElement;
  /** Shows a plate. Nothing is redrawn when it is the one already showing. */
  show(plate: Plate): void;
  /** The numbered marks, placed at their anchors. An empty list removes them. */
  setMarks(marks: readonly PictureMark[]): void;
  /** Opens the picture and keeps it open through the scrolling that follows at once. */
  open(): void;
  /** While pinned (K. is looking around) the picture does not fold. */
  pin(pinned: boolean): void;
  /** Tell the picture the sheet was scrolled: it folds once the page has moved. */
  sheetScrolled(scrollTop: number): void;
}

/** How long after opening the picture ignores scrolling, so that bringing a new line into view does not shut it at once. */
const HOLD_MS = 900;
const KEEP = 10;
/** The least distance, in pixels, between the centres of two marks. */
const MARK_APART = 30;

export function createPicture(art: Art): Picture {
  const plateBox = el('div', { class: 'plate', role: 'img' });
  const drawing = el('div', 'plate-drawing');
  const marksBox = el('div', 'plate-marks');
  plateBox.append(drawing, marksBox);
  const opener = el('button', { class: 'picture-open', type: 'button', aria: { label: 'Open the picture' } });
  const root = el('div', 'picture empty', plateBox, opener);

  const drawn = new Map<string, string>();
  let showing = '';
  let artId: Id | null = null;
  let pinned = false;
  let heldUntil = 0;

  function setFolded(folded: boolean): void {
    root.classList.toggle('folded', folded);
    opener.hidden = !folded;
  }
  setFolded(false);

  function open(): void {
    heldUntil = Date.now() + HOLD_MS;
    setFolded(false);
  }
  opener.addEventListener('click', (event) => {
    event.stopPropagation();
    open();
  });

  return {
    root,
    show(plate) {
      const key = JSON.stringify([plate.art, plate.figures.map((f) => [f.anchor, f.character]), plate.mood.inverted, Math.round(plate.mood.closeness * 10)]);
      plateBox.setAttribute('aria-label', plate.about);
      artId = plate.art;
      if (key === showing) return;
      let svg = drawn.get(key);
      if (svg === undefined) {
        try {
          svg = art.scene(plate.art, plate.figures, plate.mood);
        } catch {
          // A plate that cannot be drawn leaves the page bare rather than stopping the game.
          svg = '';
        }
        drawn.set(key, svg);
        if (drawn.size > KEEP) {
          const oldest = drawn.keys().next().value;
          if (oldest !== undefined) drawn.delete(oldest);
        }
      }
      showing = key;
      drawing.innerHTML = svg;
      root.classList.toggle('empty', svg === '');
    },
    setMarks(marks) {
      clear(marksBox);
      if (marks.length === 0 || artId === null) return;
      let anchors: Readonly<Record<string, { readonly x: number; readonly y: number }>> | undefined;
      try {
        anchors = art.sceneAnchors()[artId];
      } catch {
        anchors = undefined;
      }
      // Positions are worked out in pixels of the plate as it is now, so that two marks
      // at neighbouring anchors can be moved apart, and then set as percentages.
      const width = plateBox.clientWidth > 0 ? plateBox.clientWidth : 360;
      const height = width * 0.6;
      const placed: { x: number; y: number }[] = [];
      for (const mark of marks) {
        const at = anchors?.[mark.anchor];
        if (!at) continue;
        let x = (at.x / 1000) * width;
        let y = (at.y / 600) * height;
        for (let tries = 0; tries < 8; tries++) {
          const hit = placed.find((p) => Math.hypot(p.x - x, p.y - y) < MARK_APART);
          if (!hit) break;
          const dx = x - hit.x;
          const dy = y - hit.y;
          const d = Math.hypot(dx, dy);
          if (d < 1) {
            x = hit.x + MARK_APART + 1;
          } else {
            x = hit.x + (dx / d) * (MARK_APART + 1);
            y = hit.y + (dy / d) * (MARK_APART + 1);
          }
          x = Math.min(width - 16, Math.max(16, x));
          y = Math.min(height - 16, Math.max(16, y));
        }
        placed.push({ x, y });
        const dot = el('button', {
          class: `mark${mark.way ? ' way' : ''}${mark.used ? ' before' : ''}`,
          type: 'button',
          text: String(mark.n),
          aria: { label: `${mark.n}: ${mark.label}` },
          onclick: (event) => {
            event.stopPropagation();
            mark.pick();
          },
        });
        dot.style.left = `${((x / width) * 100).toFixed(2)}%`;
        dot.style.top = `${((y / height) * 100).toFixed(2)}%`;
        marksBox.appendChild(dot);
      }
    },
    open,
    pin(next) {
      pinned = next;
      if (pinned) setFolded(false);
    },
    sheetScrolled(scrollTop) {
      if (pinned || root.classList.contains('folded')) return;
      if (Date.now() < heldUntil) return;
      if (scrollTop > 12) setFolded(true);
    },
  };
}
