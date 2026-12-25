// The picture: the plate of the place K. is in, as the art module draws it.
// It is full width and 5:3; when the sheet is scrolled it folds down to a
// 64-pixel strip that a tap opens again. While K. is looking around it stays
// open and carries a numbered mark at each thing that can be gone up to.

import type { Art, FigureOnStage, Id, SceneMood } from '../contracts.ts';
import { clear, el } from './dom.ts';
import { placeMarks } from './marklayout.ts';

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
/** The side of a mark's square, in pixels: each is a place to put a thumb. The stylesheet gives .mark the same. */
const MARK = 44;
/** The width a plate is taken to have while it cannot be measured (it is not showing): a phone's. */
const UNMEASURED = 360;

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
  /** The marks on the plate, each with the place it points at in the picture's own units (1000 by 600). */
  let dots: { readonly dot: HTMLButtonElement; readonly x: number; readonly y: number }[] = [];

  /**
   * Puts every mark where it points on the plate as it is now. Two things
   * that stand close together in the drawing would have their marks on top
   * of each other, so the places are worked out in pixels (src/ui/marklayout.ts
   * moves such marks apart) and then set as percentages of the plate.
   */
  function arrange(): void {
    if (dots.length === 0) return;
    const width = plateBox.clientWidth > 0 ? plateBox.clientWidth : UNMEASURED;
    const height = plateBox.clientHeight > 0 ? plateBox.clientHeight : width * 0.6;
    const places = placeMarks(
      dots.map((mark) => ({ x: (mark.x / 1000) * width, y: (mark.y / 600) * height })),
      width,
      height,
      MARK,
    );
    dots.forEach(({ dot }, index) => {
      const at = places[index];
      if (!at) return;
      dot.style.left = `${((at.x / width) * 100).toFixed(2)}%`;
      dot.style.top = `${((at.y / height) * 100).toFixed(2)}%`;
    });
  }
  // The plate changes size with the page (a phone turned, a window dragged, a tab that had put the
  // picture away): marks that had room at one size may not have it at another, so they are arranged again.
  if (typeof ResizeObserver === 'function') new ResizeObserver(arrange).observe(plateBox);
  else window.addEventListener('resize', arrange);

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
      dots = [];
      if (marks.length === 0 || artId === null) return;
      let anchors: Readonly<Record<string, { readonly x: number; readonly y: number }>> | undefined;
      try {
        anchors = art.sceneAnchors()[artId];
      } catch {
        anchors = undefined;
      }
      for (const mark of marks) {
        const at = anchors?.[mark.anchor];
        if (!at) continue;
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
        marksBox.appendChild(dot);
        dots.push({ dot, x: at.x, y: at.y });
      }
      arrange();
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
