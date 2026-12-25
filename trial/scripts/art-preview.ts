// Renders the code-drawn art to PNG files so that it can be LOOKED at.
//
//   node scripts/art-preview.ts                  every plate, the heads and the cover
//   node scripts/art-preview.ts --only id,id     only these plates
//   node scripts/art-preview.ts --heads          only the sheet of heads, the cover figure and the marks
//   node scripts/art-preview.ts --self           only the sheets of protagonists: thirty made-up ones, one look on
//                                                 thirty-two face words, and the newer hair and headgear at each turn
//   node scripts/art-preview.ts --faces          only the sheets that try the range of a protagonist's face: the office's
//                                                 sheets of sixteen at the size of a thumb, every measure of a face at its
//                                                 least and its most, and the extreme heads under every hair, hat and beard
//
// Each plate is drawn at 1000x600 and at 360x216 (a phone), in its own manner,
// the other manner ("inverted"), and in the Court's manner at closeness 0 and
// 1, with two or three people standing at its anchors. Files go to
// e2e/artifacts/art/, with an index.html that shows them all. Nothing is
// bundled: the SVG text is built here under Node and Chromium only takes its
// picture.

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import type { Appearance, FigureOnStage, Look } from '../src/contracts.ts';
import { CATALOGUE, LOOK_VOCABULARY } from '../src/art/catalogue.ts';
import { drawFigure } from '../src/art/figure.ts';
import type { Features } from '../src/art/head.ts';
import { FEATURE_RANGE, SETTLED, drawHeadWith, featuresOf } from '../src/art/head.ts';
import { createArt } from '../src/art/index.ts';
import { Pen, rect } from '../src/art/pen.ts';
import { PLATES } from '../src/art/plates/index.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'e2e', 'artifacts', 'art');

/** A small cast to stand in the plates: different builds, dress and props. */
const CAST: readonly { id: string; look: Look }[] = [
  { id: 'k', look: { build: 'slight', hair: 'cropped', dress: 'suit' } },
  { id: 'willem', look: { build: 'stout', age: 'middle', hair: 'cropped', dress: 'travelling_suit', prop: 'book' } },
  { id: 'leni', look: { build: 'slight', age: 'young', hair: 'long', dress: 'apron', prop: 'candle', ground: 'red' } },
  { id: 'magistrate', look: { build: 'stout', age: 'old', hair: 'bald', face: 'whiskers', dress: 'frock_coat', prop: 'notebook', skin: 'blue', ground: 'red' } },
];

/** Looks for the sheet of heads: the cast of the game, more or less, so that every kind of value is seen somewhere. */
const HEADS: readonly { id: string; look: string }[] = [
  { id: 'grubach', look: 'build=stout age=old hair=bun dress=apron prop=stocking medium=pencil' },
  { id: 'burstner', look: 'build=slight age=young hair=bun dress=blouse turn=three_quarter' },
  { id: 'lanz', look: 'build=tall age=middle hair=cropped face=moustache dress=uniform' },
  { id: 'franz', look: 'build=slight age=young hair=cropped dress=travelling_suit' },
  { id: 'inspector', look: 'build=medium age=middle hair=short head=bowler dress=suit skin=graphite' },
  { id: 'kaminer', look: 'build=medium age=young hair=scribble dress=suit' },
  { id: 'washerwoman', look: 'build=medium age=young hair=long dress=apron prop=tub ground=hatch' },
  { id: 'magistrate', look: 'build=stout age=old hair=bald face=whiskers dress=frock_coat prop=notebook skin=blue ground=red' },
  { id: 'berthold', look: 'build=small age=young hair=scribble face=goatee dress=suit ground=red' },
  { id: 'whipper', look: 'build=tall age=middle hair=cropped dress=leather prop=rod turn=profile ground=red' },
  { id: 'titorelli', look: 'build=slight age=middle hair=scribble dress=smock prop=crayon ground=flames medium=colour' },
  { id: 'chaplain', look: 'build=medium age=young hair=short face=clean dress=cassock skin=violet ground=red medium=colour' },
  { id: 'sexton', look: 'build=bent age=old hair=bald dress=overcoat prop=snuffbox medium=pencil' },
  { id: 'gentleman', look: 'build=stout age=middle head=top_hat face=clean dress=frock_coat ground=red' },
  { id: 'uncle', look: 'build=stout age=old hair=scribble head=panama face=stubble dress=overcoat prop=cigar turn=profile' },
  { id: 'huld', look: 'build=bent age=old hair=bald face=long_beard dress=nightshirt pose=lying medium=pencil' },
  { id: 'leni', look: 'build=slight age=young hair=long dress=apron prop=candle ground=red' },
  { id: 'block', look: 'build=small age=old hair=short face=full_beard dress=rags prop=candle pose=bowed' },
  { id: 'deputy', look: 'build=tall age=middle hair=parted face=moustache dress=frock_coat' },
  { id: 'mother', look: 'build=bent age=old hair=bun head=shawl dress=dress medium=pencil' },
  { id: 'policeman', look: 'build=tall age=middle head=peaked_cap face=moustache dress=uniform' },
  { id: 'elsa', look: 'build=medium age=young hair=scribble dress=dress turn=three_quarter' },
  { id: 'k', look: 'build=slight hair=cropped dress=suit' },
  { id: 'nobody', look: '' },
];

/**
 * Thirty protagonists a player might make, for the sheet that is looked at
 * before anything about them is changed: a different face word each, every
 * kind of hair and headgear, each turn of the head, every wash and ground,
 * every medium, and women, men and people who are neither in no order.
 */
const SELVES: readonly { face: string; look: string }[] = [
  { face: 'k', look: 'build=slight age=young hair=cropped dress=suit' },
  { face: 'anna', look: 'build=slight age=young hair=bob dress=blouse' },
  { face: '3', look: 'age=young hair=curls dress=jumper turn=three_quarter' },
  { face: 'marta', look: 'age=middle hair=plait dress=dress ground=hatch' },
  { face: '7', look: 'age=young hair=tousled dress=shirt eyes=hollow ground=red' },
  { face: 'otto', look: 'build=stout age=middle hair=quiff face=moustache dress=frock_coat extra=spectacles' },
  { face: '11', look: 'build=tall age=young hair=bob dress=tunic turn=three_quarter skin=violet ground=violet medium=colour' },
  { face: 'ruth', look: 'age=old hair=bun dress=dress extra=spectacles medium=pencil' },
  { face: '14', look: 'age=young hair=curls dress=shirt medium=red' },
  { face: 'lev', look: 'build=slight age=young hair=tousled dress=overcoat turn=profile' },
  { face: '19', look: 'age=middle head=hood dress=overcoat eyes=shadowed ground=hatch' },
  { face: 'ilse', look: 'build=small age=young hair=plait dress=apron turn=three_quarter' },
  { face: '23', look: 'build=tall age=middle hair=bald dress=jumper eyes=staring' },
  { face: 'jan', look: 'age=young hair=quiff dress=suit turn=three_quarter extra=earring' },
  { face: '28', look: 'age=middle hair=cropped head=coif dress=tunic skin=graphite' },
  { face: 'edda', look: 'age=young hair=long dress=dress extra=stripes ground=red' },
  { face: '31', look: 'build=stout age=old hair=curls face=full_beard dress=tunic skin=blue ground=red' },
  { face: 'noa', look: 'build=slight age=young hair=bob dress=jumper turn=profile extra=earring' },
  { face: '36', look: 'age=young hair=short dress=shirt skin=red medium=red' },
  { face: 'felix', look: 'age=middle hair=parted face=goatee dress=suit extra=spectacles turn=three_quarter' },
  { face: '40', look: 'age=young hair=tousled dress=jumper eyes=staring turn=three_quarter medium=pencil' },
  { face: 'mina', look: 'build=slight age=middle hair=plait dress=blouse turn=profile ground=violet' },
  { face: '44', look: 'build=bent age=old hair=scribble face=whiskers dress=rags eyes=hollow' },
  { face: 'sasha', look: 'age=young hair=curls head=bowler dress=overcoat' },
  { face: '49', look: 'age=young head=hood dress=smock turn=three_quarter skin=violet medium=colour' },
  { face: 'greta', look: 'build=stout age=middle hair=bob dress=apron extra=spectacles ground=hatch' },
  { face: '52', look: 'build=small age=young hair=quiff dress=travelling_suit turn=profile eyes=shadowed' },
  { face: 'pavel', look: 'build=tall age=middle hair=short face=stubble dress=shirt eyes=shadowed ground=flames' },
  { face: '57', look: 'age=young hair=bun head=kerchief dress=apron extra=earring' },
  { face: 'vera', look: 'build=slight age=young hair=plait head=coif dress=tunic turn=three_quarter ground=red' },
];

function parseLook(text: string): Look {
  const look: Record<string, string> = {};
  for (const pair of text.split(/\s+/)) {
    const [key, value] = pair.split('=');
    if (key && value) look[key] = value;
  }
  return look;
}

interface Shot {
  name: string;
  svg: string;
  width: number;
  height: number;
}

function sheet(cells: readonly string[], columns: number, cellW: number, cellH: number, gap = 12): { svg: string; width: number; height: number } {
  const rows = Math.ceil(cells.length / columns);
  const width = columns * (cellW + gap) + gap;
  const height = rows * (cellH + gap) + gap;
  let body = '';
  cells.forEach((cell, i) => {
    const x = gap + (i % columns) * (cellW + gap);
    const y = gap + Math.floor(i / columns) * (cellH + gap);
    body += `<div style="position:absolute;left:${x}px;top:${y}px;width:${cellW}px;height:${cellH}px">${cell.replace('<svg ', `<svg width="${cellW}" height="${cellH}" `)}</div>`;
  });
  return { svg: `<div style="position:relative;width:${width}px;height:${height}px;background:#8d8676">${body}</div>`, width, height };
}

/** A sheet of cards with a word under each. */
function labelled(cells: readonly { svg: string; label: string }[], columns: number, cellW: number, cellH: number): { svg: string; width: number; height: number } {
  const gap = 8;
  const text = 14;
  const rows = Math.ceil(cells.length / columns);
  const width = columns * (cellW + gap) + gap;
  const height = rows * (cellH + text + gap) + gap;
  let body = '';
  cells.forEach((cell, i) => {
    const x = gap + (i % columns) * (cellW + gap);
    const y = gap + Math.floor(i / columns) * (cellH + text + gap);
    body += `<div style="position:absolute;left:${x}px;top:${y}px;width:${cellW}px;height:${cellH}px">${cell.svg.replace('<svg ', `<svg width="${cellW}" height="${cellH}" `)}</div>`;
    body += `<div style="position:absolute;left:${x}px;top:${y + cellH}px;width:${cellW}px;height:${text}px;font:11px/14px sans-serif;color:#fff;overflow:hidden;white-space:nowrap">${cell.label}</div>`;
  });
  return { svg: `<div style="position:relative;width:${width}px;height:${height}px;background:#5d584e">${body}</div>`, width, height };
}

/** Heads at the ends of what a face word can choose, to try everything that is fitted to a head on. */
const EXTREMES: readonly { name: string; ft: Partial<Features> }[] = [
  { name: 'middling', ft: {} },
  { name: 'long narrow', ft: { wide: 0.9, crown: 0.95, cheek: 0.94, jaw: 0.92, chin: 0.86, forehead: 1.16, long: 1.14, chinLen: 0.12, noseLen: 0.1, neck: 0.78, neckLen: 0.14, hairline: -0.1 } },
  { name: 'round broad', ft: { wide: 1.1, crown: 1.03, cheek: 1.12, jaw: 1.18, chin: 1.27, forehead: 0.88, long: 0.88, chinLen: -0.1, noseLen: -0.1, neck: 1.12, neckLen: -0.12, hairline: 0.1, ear: 1.24, earOut: 1.45 } },
  { name: 'square', ft: { wide: 1.07, crown: 1.05, cheek: 1.02, jaw: 1.26, chin: 1.36, jawDrop: 0.12, forehead: 0.93, long: 0.95, brow: 1.55, browMeet: true, nose: 1.32, mouth: 1.26, neck: 1.12, jut: 0.09 } },
  { name: 'heart', ft: { wide: 1.05, crown: 1.08, cheek: 1.1, jaw: 0.78, chin: 0.64, jawDrop: -0.06, forehead: 1.12, long: 0.97, chinLen: 0.05, eye: 1.28, lid: -1, eyeGap: 0.06, lip: 1.75, neck: 0.8, jut: -0.09, soft: true } },
  { name: 'heavy jaw', ft: { wide: 1.02, crown: 0.92, cheek: 1.0, jaw: 1.26, chin: 1.2, jawDrop: 0.1, forehead: 0.88, long: 1.08, hairline: 0.1, eye: 0.8, lid: 1, bags: 1.8, noseBend: 1, noseOut: 0.09, slope: 0.07 } },
  { name: 'gaunt', ft: { wide: 0.93, crown: 0.94, cheek: 1.12, jaw: 0.8, chin: 0.78, forehead: 1.06, long: 1.1, hollow: 1, shade: 1.6, reach: 0.3, socket: 1.7, noseBend: -1, noseOut: -0.07, earOut: 1.45, ear: 1.2, cant: 0.045 } },
  { name: 'lantern', ft: { wide: 0.94, crown: 0.98, cheek: 0.95, jaw: 1.08, chin: 1.2, jawDrop: 0.06, forehead: 0.92, long: 1.14, chinLen: 0.12, noseLen: 0.1, mouth: 0.8, lip: 0.6, corners: 0.05, browTilt: 0.07, cant: -0.045, jut: 0.09 } },
];

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? new Set((args[onlyAt + 1] ?? '').split(',')) : null;
  const headsOnly = args.includes('--heads');
  const facesOnly = args.includes('--faces');
  const selfOnly = args.includes('--self') || facesOnly;
  const art = createArt();
  const anchors = art.sceneAnchors();
  const drawn = new Set(PLATES.map((p) => p.id));
  const shots: Shot[] = [];
  const report: string[] = [];

  if (!headsOnly && !selfOnly) {
    for (const entry of CATALOGUE) {
      if (only ? !only.has(entry.id) : !drawn.has(entry.id)) continue;
      const figures: FigureOnStage[] = entry.people.slice(0, 3).map((anchor, i) => {
        const who = CAST[(i + (entry.court ? 2 : 0)) % CAST.length] as { id: string; look: Look };
        return { anchor, character: who.id, look: who.look };
      });
      const court = art.isCourt(entry.id);
      const variants: [string, { inverted: boolean; closeness: number }, readonly FigureOnStage[]][] = [
        ['own', { inverted: false, closeness: 0.3 }, figures],
        ['empty', { inverted: false, closeness: 0.3 }, []],
        [court ? 'close0' : 'inverted', { inverted: true, closeness: 0 }, figures],
        ['close1', { inverted: true, closeness: 1 }, figures],
      ];
      for (const [label, mood, people] of variants) {
        const t0 = performance.now();
        const svg = art.scene(entry.id, people, mood);
        const ms = performance.now() - t0;
        const strokes = (svg.match(/M/g) ?? []).length;
        report.push(`${entry.id.padEnd(16)} ${label.padEnd(9)} ${(svg.length / 1024).toFixed(0).padStart(4)} KB  ${String(strokes).padStart(5)} pen-downs  ${ms.toFixed(1).padStart(6)} ms  ${(svg.match(/<path/g) ?? []).length} paths`);
        shots.push({ name: `${entry.id}.${label}`, svg, width: 1000, height: 600 });
        shots.push({ name: `${entry.id}.${label}.phone`, svg, width: 360, height: 216 });
      }
      void anchors;
    }
  }
  if (!only && (selfOnly || !headsOnly)) {
    // The protagonist: what a player can make of themselves.
    const made = (face: string, look: string): string => art.self({ face, drawing: null, look: parseLook(look) } satisfies Appearance);
    // ---- the range of a protagonist's face.
    // The office's sheets as a player first sees them: sixteen heads in one look, each the size of a thumb. One row is one sheet.
    const SHEETS: readonly (readonly [string, string, number])[] = [
      ['plain', 'age=young hair=short dress=shirt', 1],
      ['plain, second sheet', 'age=young hair=short dress=shirt', 17],
      ['bob', 'age=young hair=bob dress=blouse', 1],
      ['bun and blouse', 'hair=bun dress=blouse', 1],
      ['turned', 'hair=parted dress=suit turn=three_quarter', 1],
      ['profile', 'age=young hair=tousled dress=jumper turn=profile', 1],
      ['bowler and beard', 'head=bowler face=full_beard dress=overcoat', 1],
      ['old, bald, spectacles', 'age=old hair=bald dress=frock_coat extra=spectacles', 33],
      ['kerchief, violet', 'head=kerchief dress=apron skin=violet ground=hatch', 49],
      ['curls, turned, stout', 'build=stout hair=curls dress=jumper turn=three_quarter', 65],
    ];
    const thumbs = SHEETS.flatMap(([, look, from]) => Array.from({ length: 16 }, (_, i) => made(String(from + i), look)));
    const thumbSheet = sheet(thumbs, 16, 80, 107, 6);
    shots.push({ name: 'self.thumbs', svg: thumbSheet.svg, width: thumbSheet.width, height: thumbSheet.height });
    // The same sheets as the form lays them out on a phone: four across.
    for (const [name, look, from] of [SHEETS[0], SHEETS[3], SHEETS[4], SHEETS[5]] as (readonly [string, string, number])[]) {
      const four = sheet(Array.from({ length: 16 }, (_, i) => made(String(from + i), look)), 4, 80, 107, 8);
      shots.push({ name: `self.sheet.${name.replace(/[^a-z]+/g, '-')}`, svg: four.svg, width: four.width, height: four.height });
    }
    // Every measure of a face at its least and at its most, everything else left in the middle, at each turn of the head.
    const middle: Features = { ...SETTLED, soft: false };
    for (const turn of LOOK_VOCABULARY['turn'] ?? []) {
      const cells: { svg: string; label: string }[] = [];
      for (const [measure, [lo, hi]] of Object.entries(FEATURE_RANGE) as [keyof Features, readonly [number, number]][]) {
        for (const v of [lo, hi]) cells.push({ svg: drawHeadWith('range', { age: 'middle', hair: 'cropped', dress: 'shirt', turn }, false, { ...middle, [measure]: v }), label: `${measure} ${v}` });
      }
      for (const flag of ['browMeet', 'soft'] as const) cells.push({ svg: drawHeadWith('range', { hair: 'cropped', dress: 'shirt', turn }, false, { ...middle, brow: 1.3, [flag]: true }), label: flag });
      const page = labelled(cells, 12, 150, 200);
      shots.push({ name: `self.range.${turn}`, svg: page.svg, width: page.width, height: page.height });
    }
    // The extreme heads under everything that is fitted to a head, at each turn.
    const fitted: readonly (readonly [string, readonly string[]])[] = [
      ['hair', (LOOK_VOCABULARY['hair'] ?? []).map((v) => `hair=${v}`)],
      ['head', [...(LOOK_VOCABULARY['head'] ?? []).filter((v) => v !== 'bare').map((v) => `head=${v}`), 'extra=spectacles', 'extra=earring hair=bun', 'extra=stripes hair=bald']],
      ['beard', [...(LOOK_VOCABULARY['face'] ?? []).map((v) => `face=${v}`), 'age=old build=stout face=whiskers', 'age=old build=slight extra=spectacles', 'build=stout head=bowler face=moustache', 'build=small hair=long extra=earring', 'build=tall hair=plait head=coif']],
    ];
    for (const turn of LOOK_VOCABULARY['turn'] ?? []) {
      for (const [name, looks] of fitted) {
        const cells = EXTREMES.flatMap((e, row) => looks.map((look) => ({ svg: drawHeadWith('fit' + row, { ...parseLook(`dress=shirt ${look}`), turn }, false, { ...middle, ...e.ft }), label: `${e.name}: ${look}` })));
        const page = labelled(cells, looks.length, 140, 187);
        shots.push({ name: `self.fit.${name}.${turn}`, svg: page.svg, width: page.width, height: page.height });
      }
    }
    // What each dress of the wardrobe puts at a protagonist's neck, and a clean-shaven chin on soft faces and hard.
    const dresses = ['suit', 'frock_coat', 'overcoat', 'travelling_suit', 'shirt', 'jumper', 'tunic', 'blouse', 'dress', 'apron', 'smock', 'rags'];
    const necks = labelled(
      [...dresses.map((d) => ({ svg: made('e2e', `hair=bun dress=${d}`), label: `e2e ${d}` })), ...dresses.map((d, i) => ({ svg: made(String(i + 3), `age=young hair=bob dress=${d} turn=${i % 2 ? 'three_quarter' : 'front'}`), label: `${i + 3} ${d}` }))],
      6,
      225,
      300,
    );
    shots.push({ name: 'self.necks', svg: necks.svg, width: necks.width, height: necks.height });
    const chins = labelled(
      Array.from({ length: 16 }, (_, i) => ({ svg: made(String(i + 1), 'hair=bun dress=blouse face=clean'), label: `${i + 1} clean ${featuresOf(String(i + 1)).soft ? 'soft' : 'hard'}` })).concat(
        ['stubble', 'goatee'].flatMap((b) => [1, 2, 3, 4].map((i) => ({ svg: made(String(i), `hair=bun dress=blouse face=${b}`), label: `${i} ${b}` }))),
      ),
      8,
      225,
      300,
    );
    shots.push({ name: 'self.chins', svg: chins.svg, width: chins.width, height: chins.height });
  }
  if (!only && (selfOnly || !headsOnly) && !facesOnly) {
    const made = (face: string, look: string): string => art.self({ face, drawing: null, look: parseLook(look) } satisfies Appearance);
    const selves = SELVES.map((s) => made(s.face, s.look));
    const page = sheet(selves, 6, 300, 400);
    shots.push({ name: 'self', svg: page.svg, width: page.width, height: page.height });
    const phone = sheet(selves, 10, 56, 75, 6);
    shots.push({ name: 'self.phone', svg: phone.svg, width: phone.width, height: phone.height });
    // One look on thirty-two face words: two of the sheets a player chooses a face from.
    const words = Array.from({ length: 32 }, (_, i) => String(i + 1));
    for (const [name, look] of [['plain', 'age=young hair=short dress=shirt'], ['bob', 'age=young hair=bob dress=blouse'], ['turned', 'hair=parted dress=suit turn=three_quarter'], ['profile', 'age=young hair=cropped dress=shirt turn=profile'], ['old', 'age=old hair=bald face=moustache dress=suit']] as const) {
      const faces = sheet(words.map((w) => made(w, look)), 8, 225, 300);
      shots.push({ name: `self.faces.${name}`, svg: faces.svg, width: faces.width, height: faces.height });
    }
    // Everything a protagonist brought to the vocabulary, at each turn of the head.
    const turns = LOOK_VOCABULARY['turn'] ?? [];
    const rows: [string, string[]][] = [
      ['hair', ['hair=curls', 'hair=tousled', 'hair=bob', 'hair=plait', 'hair=quiff']],
      ['head', ['head=hood', 'head=coif', 'extra=spectacles', 'extra=earring hair=bob', 'extra=stripes']],
      ['eyes', ['eyes=staring', 'eyes=hollow', 'eyes=shadowed', 'skin=red', 'medium=red hair=curls']],
      ['dress', ['dress=jumper', 'dress=tunic', 'dress=shirt', 'ground=violet hair=bob', 'ground=red hair=tousled dress=jumper']],
    ];
    for (const [name, looks] of rows) {
      const cells = turns.flatMap((turn) => looks.map((look, i) => made(name + i, `age=young dress=shirt ${look} turn=${turn}`)));
      const grid = sheet(cells, looks.length, 240, 320);
      shots.push({ name: `self.${name}`, svg: grid.svg, width: grid.width, height: grid.height });
    }
    // The same things on people standing, as they are met in a room.
    const standing: Look[] = rows.flatMap(([, looks]) => looks.map((look) => parseLook(`age=young dress=shirt ${look}`)));
    const pen = new Pen('figures/self');
    const w = standing.length * 110 + 40;
    pen.rule(40, 34, 0, w, 400);
    standing.forEach((look, i) => drawFigure(pen, { x: 75 + i * 110, y: 370, scale: 300, character: 'self' + i, look, facing: i % 2 === 0 ? 1 : -1 }));
    shots.push({ name: 'self.figures', svg: pen.svg(w, 400), width: w, height: 400 });
  }
  if (!only && !selfOnly) {
    const cards = HEADS.map((h) => art.portrait(h.id, parseLook(h.look)));
    const big = sheet(cards, 6, 300, 400);
    shots.push({ name: 'heads', svg: big.svg, width: big.width, height: big.height });
    const small = sheet(cards, 12, 56, 75, 6);
    shots.push({ name: 'heads.phone', svg: small.svg, width: small.width, height: small.height });
    // One sheet for each key of the vocabulary: every value, everything else left alone.
    for (const [key, values] of Object.entries(LOOK_VOCABULARY)) {
      const row = sheet(values.map((v) => art.portrait('sample', { [key]: v })), Math.min(values.length, 6), 240, 320);
      shots.push({ name: `look.${key}`, svg: row.svg, width: row.width, height: row.height });
    }
    shots.push({ name: 'cover-figure', svg: art.cover(), width: 480, height: 880 });
    const marks = sheet(['bank', 'lodging', 'attic'].map((g) => art.emblem(g)), 3, 100, 100);
    shots.push({ name: 'emblems', svg: marks.svg, width: marks.width, height: marks.height });
    const tiny = sheet(['bank', 'lodging', 'attic'].map((g) => art.emblem(g)), 3, 20, 20, 4);
    shots.push({ name: 'emblems.small', svg: tiny.svg, width: tiny.width, height: tiny.height });
    // People standing in rows, to judge the figures by themselves: every pose, every dress, every hat, everything carried.
    const rows: [string, Look[]][] = [
      ['pose', LOOK_VOCABULARY['pose']!.map((v) => ({ pose: v, dress: v === 'lying' ? 'nightshirt' : 'suit' }))],
      ['dress', LOOK_VOCABULARY['dress']!.map((v) => ({ dress: v }))],
      ['prop', LOOK_VOCABULARY['prop']!.map((v) => ({ prop: v, dress: 'overcoat' }))],
      ['head', [...LOOK_VOCABULARY['head']!.map((v) => ({ head: v })), ...LOOK_VOCABULARY['build']!.map((v) => ({ build: v, dress: 'frock_coat' })), ...LOOK_VOCABULARY['face']!.map((v) => ({ face: v, hair: 'bald' }))]],
    ];
    for (const [name, looks] of rows) {
      for (const court of [false, true]) {
        const pen = new Pen('figures/' + name);
        const w = looks.length * 120 + 40;
        pen.rule(40, 34, 0, w, 400);
        if (court) pen.tone(rect(10, 10, w - 20, 380), 0.85, { angle: -50 });
        looks.forEach((look, i) => {
          drawFigure(pen, { x: 80 + i * 120 + (look['pose'] === 'lying' ? 40 : 0), y: 370, scale: 300, character: 'sheet' + i, look, facing: i % 2 === 0 ? 1 : -1, court });
        });
        shots.push({ name: `figures.${name}${court ? '.court' : ''}`, svg: pen.svg(w, 400), width: w, height: 400 });
      }
    }
  }

  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const shot of shots) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    const inner = shot.svg.startsWith('<svg') ? shot.svg.replace('<svg ', `<svg width="${shot.width}" height="${shot.height}" `) : shot.svg;
    await page.setContent(`<!doctype html><html><body style="margin:0;background:#E9E1CF">${inner}</body></html>`);
    await page.screenshot({ path: path.join(outDir, shot.name + '.png') });
  }
  await browser.close();
  const index = `<!doctype html><meta charset="utf-8"><title>Art preview</title><body style="background:#777;font:14px sans-serif;color:#fff">${shots
    .map((s) => `<h3>${s.name}</h3><img src="${s.name}.png" width="${s.width}" height="${s.height}">`)
    .join('\n')}</body>`;
  await writeFile(path.join(outDir, 'index.html'), index);
  console.log(report.join('\n'));
  console.log(`${shots.length} pictures written to ${path.relative(root, outDir)}/`);
}

await main();
