// The art, as the rest of the game sees it: createArt() gives the Art of
// src/contracts.ts. Everything is SVG text made by pure functions; nothing
// here touches a document, so the script checker can load it under Node.

import type { Anchor, Appearance, Art, FigureOnStage, Id, Look, SceneMood } from '../contracts.ts';
import { CATALOGUE, LOOK_VOCABULARY, WARDROBE, anchorNames, catalogueEntry } from './catalogue.ts';
import type { CatalogueEntry } from './catalogue.ts';
import { drawFigure } from './figure.ts';
import { CARD_H, CARD_W, drawHead } from './head.ts';
import { PALETTE, Pen, WIDTH } from './pen.ts';
import type { Plate } from './plate.ts';
import { PLATE_W, descriptionText, renderPlate } from './plate.ts';
import { PLATES } from './plates/index.ts';

export const COVER_W = 480;
export const COVER_H = 880;

/** The character id of K., who has no face on his own card or on the cover. */
const K = 'k';

/** How the id of one of the owner's drawn faces begins: face_01, face_02 and so on. */
const FACE = 'face_';

/**
 * A plate nobody has drawn yet: a ruled page with its description written on
 * it, and its anchors set out in two rows (things across the middle, people
 * along the front), so that the rest of the game can be built meanwhile.
 */
function unfinished(entry: CatalogueEntry): Plate {
  const anchors: Record<string, Anchor> = {};
  entry.things.forEach((name, i) => {
    anchors[name] = { x: Math.round((PLATE_W * (i + 1)) / (entry.things.length + 1)), y: 400, scale: 200 };
  });
  entry.people.forEach((name, i) => {
    anchors[name] = { x: Math.round((PLATE_W * (i + 1)) / (entry.people.length + 1)), y: 560, scale: 300 };
  });
  return {
    id: entry.id,
    anchors,
    draw(st) {
      st.view({ vp: [500, 280] });
      st.extra = descriptionText(entry.id, entry.description, st.court);
      if (!st.court) st.pen.letters(entry.id.replace(/_/g, ' '), 70, 66, 24);
    },
  };
}

function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The three marks of the voices' groups, drawn in pen: a ruled square, a key, a gable. */
function drawEmblem(group: Id): string {
  const pen = new Pen('emblem/' + group, { unit: 1.5 });
  if (group === 'bank') {
    pen.poly([[22, 22], [78, 22], [78, 78], [22, 78]], true, { passes: 3, w: WIDTH.bold });
    for (const y of [36, 50, 64]) pen.line([24, y], [76, y], { passes: 1, w: WIDTH.line, over: 1 });
    pen.line([36, 24], [36, 76], { passes: 1, w: WIDTH.line, ink: 'stampRed', over: 1 });
  } else if (group === 'lodging') {
    const bow: [number, number][] = [];
    for (let i = 0; i < 10; i++) bow.push([30 + Math.cos((i / 10) * Math.PI * 2) * 14, 34 + Math.sin((i / 10) * Math.PI * 2) * 14]);
    pen.curve(bow, true, { passes: 3, w: WIDTH.bold });
    pen.curve(bow.map(([x, y]) => [30 + (x - 30) * 0.45, 34 + (y - 34) * 0.45] as [number, number]), true, { passes: 2, w: WIDTH.line });
    pen.line([40, 44], [78, 82], { passes: 3, w: WIDTH.bold });
    pen.line([66, 70], [74, 62], { passes: 2, w: WIDTH.bold, over: 1 });
    pen.line([73, 77], [82, 68], { passes: 2, w: WIDTH.bold, over: 1 });
  } else {
    // The attic: a gable, with its little window.
    pen.poly([[14, 80], [50, 20], [86, 80]], false, { passes: 3, w: WIDTH.bold });
    pen.line([10, 80], [90, 80], { passes: 2, w: WIDTH.bold });
    pen.poly([[43, 58], [57, 58], [57, 72], [43, 72]], true, { passes: 2, w: WIDTH.line });
    pen.hatch([[22, 78], [50, 30], [78, 78]], { gap: 5, holes: [[[41, 56], [59, 56], [59, 74], [41, 74]]] });
  }
  return pen.svg(100, 100);
}

/**
 * Makes the art. `drawings` maps a character id to a data URL of the owner's
 * own drawing of that person (the build supplies it; in the public repository
 * and under Node there are none, and everybody is drawn by code).
 */
export function createArt(drawings: Readonly<Record<string, string>> = {}): Art {
  const drawn = new Map<string, Plate>();
  for (const plate of PLATES) drawn.set(plate.id, plate);
  const plateFor = (id: Id): { plate: Plate; entry: CatalogueEntry } | undefined => {
    const entry = catalogueEntry(id);
    if (!entry) return undefined;
    return { plate: drawn.get(id) ?? unfinished(entry), entry };
  };
  const anchors: Record<Id, Readonly<Record<string, Anchor>>> = {};
  for (const entry of CATALOGUE) {
    const plate = drawn.get(entry.id) ?? unfinished(entry);
    const own: Record<string, Anchor> = {};
    // Exactly the catalogue's names, in the catalogue's order; a drawn plate that has lost one gets the stand-in place.
    const fallback = unfinished(entry).anchors;
    for (const name of anchorNames(entry)) own[name] = plate.anchors[name] ?? (fallback[name] as Anchor);
    anchors[entry.id] = own;
  }
  const image = (url: string, w: number, h: number): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet"><rect width="${w}" height="${h}" fill="${PALETTE.paper}"/><image href="${escapeAttr(url)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/></svg>`;
  // The drawn faces a player may take, in the order of their ids. Own keys only: "constructor" is nobody's face.
  const faces: readonly Id[] = Object.keys(drawings)
    .filter((id) => id.startsWith(FACE) && typeof drawings[id] === 'string' && drawings[id] !== '')
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  return {
    sceneAnchors: () => anchors,
    isCourt: (id) => catalogueEntry(id)?.court ?? false,
    scene(id: Id, figures: readonly FigureOnStage[], mood: SceneMood): string {
      const found = plateFor(id) ?? { plate: unfinished({ id, court: false, description: id, things: [], people: [] }), entry: undefined };
      const plate: Plate = { ...found.plate, anchors: anchors[id] ?? found.plate.anchors };
      return renderPlate(plate, found.entry?.court ?? false, figures, mood);
    },
    portrait(character: Id, look: Look): string {
      const url = drawings[character];
      if (url) return image(url, CARD_W, CARD_H);
      return drawHead(character, look, character === K);
    },
    hasPortrait: () => true,
    emblem: drawEmblem,
    cover(): string {
      const url = drawings['k_figure'];
      if (url) return image(url, COVER_W, COVER_H);
      const pen = new Pen('cover-figure');
      pen.rule(44, 40, 0, COVER_W, COVER_H);
      drawFigure(pen, {
        x: 236,
        y: 846,
        scale: 760,
        character: K,
        look: { build: 'slight', hair: 'cropped', dress: 'overcoat', turn: 'three_quarter' },
        pose: 'standing',
        facing: -1,
        faceless: true,
      });
      const acc = pen.rnd.fork('accidents');
      pen.blot(52, 300, 20);
      pen.blot(70, 190, 9);
      pen.smudge(acc.range(300, 400), acc.range(500, 700), 50);
      return pen.svg(COVER_W, COVER_H);
    },
    lookVocabulary: () => LOOK_VOCABULARY,
    faces: () => faces,
    self(appearance: Appearance): string {
      // Whatever arrives here was typed by a player or read from a save: nothing in it is taken on trust.
      const drawing = typeof appearance.drawing === 'string' && faces.includes(appearance.drawing) ? drawings[appearance.drawing] : undefined;
      if (drawing) return image(drawing, CARD_W, CARD_H);
      const face = typeof appearance.face === 'string' ? appearance.face : '';
      const look: Record<string, string> = {};
      if (appearance.look && typeof appearance.look === 'object') {
        for (const [key, value] of Object.entries(appearance.look)) if (typeof value === 'string') look[key] = value;
      }
      return drawHead(face, look, false, true);
    },
    wardrobe: () => WARDROBE,
  };
}
