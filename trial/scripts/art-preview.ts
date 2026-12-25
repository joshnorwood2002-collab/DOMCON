// Renders the code-drawn art to PNG files so that it can be LOOKED at.
//
//   node scripts/art-preview.ts                  every plate, the heads and the cover
//   node scripts/art-preview.ts --only id,id     only these plates
//   node scripts/art-preview.ts --heads          only the sheet of heads, the cover figure and the marks
//   node scripts/art-preview.ts --self           only the sheets of protagonists: thirty made-up ones, one look on
//                                                 twenty-four face words, and the newer hair and headgear at each turn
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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const onlyAt = args.indexOf('--only');
  const only = onlyAt >= 0 ? new Set((args[onlyAt + 1] ?? '').split(',')) : null;
  const headsOnly = args.includes('--heads');
  const selfOnly = args.includes('--self');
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
    const selves = SELVES.map((s) => made(s.face, s.look));
    const page = sheet(selves, 6, 300, 400);
    shots.push({ name: 'self', svg: page.svg, width: page.width, height: page.height });
    const phone = sheet(selves, 10, 56, 75, 6);
    shots.push({ name: 'self.phone', svg: phone.svg, width: phone.width, height: phone.height });
    // One look on twenty-four face words: the sheet a player chooses a face from.
    const words = Array.from({ length: 24 }, (_, i) => String(i + 1));
    for (const [name, look] of [['plain', 'age=young hair=short dress=shirt'], ['bob', 'age=young hair=bob dress=blouse'], ['turned', 'hair=parted dress=suit turn=three_quarter']] as const) {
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
