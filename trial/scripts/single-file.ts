// Packs the build into one self-contained HTML page with the styles and the
// script inlined: a whole document, for wherever only a single file can be
// shared or hosted. It asks for nothing from outside itself.
//
//   node scripts/single-file.ts [output.html]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, loadConfig } from './build.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function attribute(text: string): string {
  return escapeHtml(text).replace(/"/g, '&quot;');
}

/**
 * What a host that indexes its pages should know about this one: what it is,
 * what one does in it, how it looks, and what else it might be called.
 */
const SEARCH =
  "In the Matter of K. is a narrative role-playing game after Franz Kafka's The Trial, played in the browser. " +
  'You make your own accused on a form (a name, a drawn portrait, points placed on twelve inner voices), ' +
  'are arrested on the morning of a thirtieth birthday, and play the year that follows: you read, choose what is said and done, ' +
  "roll dice against the Court, and on free evenings walk out into a town from Kafka's other stories. There are six endings. " +
  'It looks like a ruled pocket notebook with ballpoint drawings. ' +
  'Also: Kafka game, The Trial RPG, interactive fiction, text adventure, character creation, a game in the manner of Disco Elysium.';

export async function buildSingleFile(output: string): Promise<number> {
  const config = await loadConfig();
  const dist = await buildGame({ zip: false });
  const css = await readFile(path.join(dist, 'game.css'), 'utf8');
  // A closing script tag inside the bundle would end the inline script early.
  const js = (await readFile(path.join(dist, 'game.js'), 'utf8')).replace(/<\/script/gi, '<\\/script');
  const html = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(config.title)}</title>`,
    `<meta name="claude:search" content="${attribute(SEARCH)}">`,
    `<meta name="description" content="${attribute(config.description)}">`,
    `<meta name="theme-color" content="${attribute(config.themeColor)}">`,
    '<style>',
    // One deliberate look: ink and paper, whatever theme the host uses.
    `:root { color-scheme: dark; background: ${config.themeColor}; }`,
    'html, body { height: 100%; margin: 0; }',
    css.replace(/<\/style/gi, '<\\/style'),
    '</style>',
    '</head>',
    '<body>',
    '<div id="app"></div>',
    `<noscript>${escapeHtml(config.title)} needs JavaScript to run.</noscript>`,
    '<script>',
    js,
    '</script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, html);
  return html.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = path.resolve(process.argv[2] ?? path.join(root, 'dist', 'single', 'in-the-matter-of-k.html'));
  const size = await buildSingleFile(output);
  console.log(`wrote ${path.relative(process.cwd(), output)} (${Math.round(size / 1024)} KB)`);
}
