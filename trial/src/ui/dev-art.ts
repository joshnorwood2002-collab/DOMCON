// A stand-in for the art module, for working on the interface before the
// drawings exist (or with them switched off). Every plate is a ruled page
// with its name on it, every anchor asked for gets a steady place in the lower
// half, and a portrait is the owner's drawing when the build carries one and a
// blank card otherwise. src/main.ts imports the real module; this one is kept
// for the workbench.

import type { Anchor, Art, FigureOnStage, Id, Look, SceneMood } from '../contracts.ts';

const COURT = new Set(['lumber_room', 'assembly', 'offices', 'sickroom', 'maids_room', 'studio', 'nave', 'altarpiece', 'side_pulpit']);

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function anchorFor(name: string): Anchor {
  const h = hash(name);
  return { x: 90 + (h % 820), y: 320 + ((h >>> 10) % 220), scale: 260 };
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function ruling(width: number, height: number, colour: string): string {
  let lines = '';
  for (let y = 40; y < height; y += 40) lines += `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${colour}" stroke-width="2"/>`;
  return lines;
}

export function createDevArt(drawings: Readonly<Record<string, string>> = {}): Art {
  const drawing = (id: string): string | undefined => (Object.prototype.hasOwnProperty.call(drawings, id) ? drawings[id] : undefined);
  const anchors = new Proxy({} as Record<Id, Readonly<Record<string, Anchor>>>, {
    get: (_plates, plate) =>
      typeof plate === 'string'
        ? new Proxy({} as Record<string, Anchor>, { get: (_names, name) => (typeof name === 'string' ? anchorFor(name) : undefined) })
        : undefined,
  });
  return {
    sceneAnchors: () => anchors,
    isCourt: (id) => COURT.has(id),
    scene(id: Id, figures: readonly FigureOnStage[], mood: SceneMood): string {
      const dark = mood.inverted || COURT.has(id);
      const paper = dark ? '#16130F' : '#E9E1CF';
      const ink = dark ? '#E9E1CF' : '#16130F';
      const people = figures
        .map((figure) => {
          const at = anchorFor(figure.anchor);
          return `<g stroke="${ink}" stroke-width="5" fill="none" stroke-linecap="round"><circle cx="${at.x}" cy="${at.y - 190}" r="26"/><path d="M${at.x} ${at.y - 164} L${at.x - 6} ${at.y - 10} M${at.x - 40} ${at.y - 120} L${at.x + 38} ${at.y - 126}"/></g>`;
        })
        .join('');
      return (
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600"><rect width="1000" height="600" fill="${paper}"/>` +
        ruling(1000, 600, dark ? '#4A4640' : '#CFC7B4') +
        `<text x="40" y="74" font-family="serif" font-style="italic" font-size="34" fill="${ink}">${escapeXml(id)}${mood.closeness > 0 ? ` (close ${mood.closeness.toFixed(1)})` : ''}</text>` +
        people +
        '</svg>'
      );
    },
    portrait(character: Id, _look: Look): string {
      const picture = drawing(character);
      const inner = picture
        ? `<image href="${escapeXml(picture)}" width="300" height="400" preserveAspectRatio="xMidYMid slice"/>`
        : ruling(300, 400, '#CFC7B4');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="#E9E1CF"/>${inner}</svg>`;
    },
    hasPortrait: (character) => drawing(character) !== undefined,
    emblem(group: Id): string {
      const marks: Record<string, string> = {
        bank: 'M20 20 H80 V80 H20 Z M20 40 H80 M20 60 H80',
        lodging: 'M34 30 a14 14 0 1 0 0.1 0 M46 38 L84 76 M70 62 L62 70 M78 70 L70 78',
        attic: 'M14 72 L50 22 L86 72 M26 72 V86 H74 V72',
      };
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${marks[group] ?? 'M20 50 H80'}" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    },
    cover(): string {
      const picture = drawing('k_figure');
      const inner = picture
        ? `<image href="${escapeXml(picture)}" width="480" height="880" preserveAspectRatio="xMidYMid slice"/>`
        : ruling(480, 880, '#CFC7B4') + '<path d="M240 250 a34 40 0 1 0 0.1 0 M240 330 L232 640 M190 380 L286 372 M232 640 L206 820 M232 640 L262 820" fill="none" stroke="#16130F" stroke-width="6" stroke-linecap="round"/>';
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 880"><rect width="480" height="880" fill="#E9E1CF"/>${inner}</svg>`;
    },
    lookVocabulary: () => ({}),
  };
}
