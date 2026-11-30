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
/** The least distance, in pixels, between the centres of two marks: each is a place to put a thumb, 44 pixels across. */
const MARK_APART = 44;
const MARK_EDGE = 22;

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
      const placed: { mark: PictureMark; x: number; y: number }[] = [];
      for (const mark of marks) {
        const at = anchors?.[mark.anchor];
        if (!at) continue;
        // Two marks at the very same anchor start a hair apart, so that there is a direction to push them in.
        placed.push({ mark, x: (at.x / 1000) * width + placed.length * 0.37, y: (at.y / 600) * height + placed.length * 0.21 });
      }
      const keepIn = (p: { x: number; y: number }): void => {
        p.x = Math.min(width - MARK_EDGE, Math.max(MARK_EDGE, p.x));
        p.y = Math.min(height - MARK_EDGE, Math.max(MARK_EDGE, p.y));
      };
      placed.forEach(keepIn);
      // Marks that would lie on top of each other are eased apart, a little at a time, each pair sharing the move.
      for (let pass = 0; pass < 60; pass++) {
        let moved = false;
        for (let i = 0; i < placed.length; i++) {
          for (let k = i + 1; k < placed.length; k++) {
            const a = placed[i];
            const b = placed[k];
            if (!a || !b) continue;
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let d = Math.hypot(dx, dy);
            if (d >= MARK_APART) continue;
            if (d < 0.01) {
              dx = 1;
              dy = 0;
              d = 1;
            }
            const push = (MARK_APART - d) / 2 + 0.5;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            b.x += (dx / d) * push;
            b.y += (dy / d) * push;
            keepIn(a);
            keepIn(b);
            moved = true;
          }
        }
        if (!moved) break;
      }
      for (const { mark, x, y } of placed) {
        const dot = el(
          'button',
          {
            class: `mark${mark.way ? ' way' : ''}${mark.used ? ' before' : ''}`,
            type: 'button',
            aria: { label: `${mark.n}: ${mark.label}` },
            onclick: (event) => {
              event.stopPropagation();
              mark.pick();
            },
          },
          el('span', { class: 'mark-dot', text: String(mark.n), aria: { hidden: 'true' } }),
        );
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
