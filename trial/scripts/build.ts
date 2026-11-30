// Builds the game into one self-contained static folder and zips it.
//
//   node scripts/build.ts            dist/web/ and dist/zips/<slug>-v<version>.zip, minified
//   node scripts/build.ts --serve    dev server on http://127.0.0.1:5174, rebuilds on change
//
// The script in story/*.docket is compiled and checked first. A script with
// errors stops the build, so a broken story can never be shipped.

import * as esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createArt } from '../src/art/index.ts';
import { createAudio } from '../src/audio/audio.ts';
import type { Story } from '../src/contracts.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';
import { validateStory } from '../src/story/validate.ts';

export interface GameConfig {
  title: string;
  slug: string;
  tagline: string;
  description: string;
  themeColor: string;
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// TRIAL_DIST lets tests build into their own folder without disturbing dist/.
// It is read when a build starts, not when this file loads.
const distRoot = (): string => (process.env['TRIAL_DIST'] ? path.resolve(process.env['TRIAL_DIST']) : path.join(root, 'dist'));

export async function loadConfig(): Promise<GameConfig> {
  return JSON.parse(await readFile(path.join(root, 'game.config.json'), 'utf8')) as GameConfig;
}

async function readVersion(): Promise<string> {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { version: string };
  return pkg.version;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Reads, compiles and checks the script. Throws, listing every error, when it is not fit to ship. */
export async function compileStory(storyDir = path.join(root, 'story')): Promise<Story> {
  const files = await loadStoryDir(storyDir);
  const parsed = parseStory(files);
  const diagnostics = [...parsed.diagnostics];
  if (parsed.story) {
    const art = createArt();
    diagnostics.push(...validateStory(parsed.story, { anchors: art.sceneAnchors(), looks: art.lookVocabulary(), cues: createAudio().cues() }));
  }
  const errors = diagnostics.filter((d) => d.severity === 'error');
  if (errors.length > 0 || !parsed.story) {
    const shown = errors.slice(0, 40).map((d) => `  ${d.file}:${d.line}  ${d.message}`);
    const more = errors.length > shown.length ? `\n  ...and ${errors.length - shown.length} more` : '';
    throw new Error(`The script has ${errors.length} error(s):\n${shown.join('\n')}${more}\nRun "npm run lint-story" for the full list.`);
  }
  return parsed.story;
}

/**
 * The owner's sketchbook drawings, when they are present: every
 * portraits/<character id>.jpg (or .png) as a data URL, keyed by the id. The
 * folder is empty in the public repository, and then so is this.
 */
export async function loadDrawings(dir = path.join(root, 'portraits')): Promise<Record<string, string>> {
  const drawings: Record<string, string> = {};
  if (!existsSync(dir)) return drawings;
  for (const name of (await readdir(dir)).sort()) {
    const match = /^([a-z][a-z0-9_]*)\.(jpg|jpeg|png)$/.exec(name);
    if (!match) continue;
    const mime = match[2] === 'png' ? 'image/png' : 'image/jpeg';
    drawings[match[1] as string] = `data:${mime};base64,${(await readFile(path.join(dir, name))).toString('base64')}`;
  }
  return drawings;
}

/** Hands the compiled script and the drawings to the bundle as the modules 'story:compiled' and 'portraits:drawings'. */
function contentPlugin(story: Story, drawings: Record<string, string>): esbuild.Plugin {
  return {
    name: 'content',
    setup(build) {
      build.onResolve({ filter: /^story:compiled$/ }, () => ({ path: 'story', namespace: 'content' }));
      build.onResolve({ filter: /^portraits:drawings$/ }, () => ({ path: 'drawings', namespace: 'content' }));
      build.onLoad({ filter: /^story$/, namespace: 'content' }, () => ({ contents: JSON.stringify(story), loader: 'json' }));
      build.onLoad({ filter: /^drawings$/, namespace: 'content' }, () => ({ contents: JSON.stringify(drawings), loader: 'json' }));
    },
  };
}

function buildOptions(story: Story, drawings: Record<string, string>, config: GameConfig, version: string, dev: boolean): esbuild.BuildOptions {
  return {
    entryPoints: [path.join(root, 'src/main.ts')],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: !dev,
    sourcemap: dev ? 'inline' : false,
    legalComments: 'none',
    outfile: path.join(distRoot(), 'web', 'game.js'),
    logLevel: 'warning',
    plugins: [contentPlugin(story, drawings)],
    define: {
      __VERSION__: JSON.stringify(version),
      __DEV__: JSON.stringify(dev),
      __TITLE__: JSON.stringify(config.title),
      __TAGLINE__: JSON.stringify(config.tagline),
    },
  };
}

async function writeStatic(config: GameConfig, version: string): Promise<void> {
  const out = path.join(distRoot(), 'web');
  await mkdir(out, { recursive: true });
  const template = await readFile(path.join(root, 'index.html'), 'utf8');
  const html = template
    .replaceAll('%TITLE%', escapeHtml(config.title))
    .replaceAll('%TAGLINE%', escapeHtml(config.tagline))
    .replaceAll('%DESCRIPTION%', escapeHtml(config.description))
    .replaceAll('%THEME_COLOR%', escapeHtml(config.themeColor))
    .replaceAll('%VERSION%', escapeHtml(version));
  await writeFile(path.join(out, 'index.html'), html);
  const staticDir = path.join(root, 'static');
  if (existsSync(staticDir)) await cp(staticDir, out, { recursive: true });
}

/** Builds dist/web. Returns the folder. */
export async function buildGame(options: { dev?: boolean; zip?: boolean } = {}): Promise<string> {
  const config = await loadConfig();
  const version = await readVersion();
  const story = await compileStory();
  const out = path.join(distRoot(), 'web');
  await rm(out, { recursive: true, force: true });
  await writeStatic(config, version);
  // TRIAL_NO_DRAWINGS builds as the public repository does, with every head drawn by code.
  const drawings = process.env['TRIAL_NO_DRAWINGS'] ? {} : await loadDrawings();
  await esbuild.build(buildOptions(story, drawings, config, version, options.dev ?? false));
  if (options.zip) {
    const zips = path.join(distRoot(), 'zips');
    await mkdir(zips, { recursive: true });
    const zipPath = path.join(zips, `${config.slug}-v${version}.zip`);
    await rm(zipPath, { force: true });
    // -X drops extra file attributes so the archive is reproducible; hosts
    // expect index.html at the archive root, so zip from inside the folder.
    execFileSync('zip', ['-r', '-X', '-q', zipPath, '.'], { cwd: out });
  }
  return out;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/** Minimal static file server, used by the dev command and the browser tests. */
export function serveDirectory(dir: string, port = 0): Promise<{ url: string; close: () => Promise<void> }> {
  const base = path.resolve(dir);
  const server = http.createServer((req, res) => {
    void (async () => {
      try {
        const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
        const file = path.resolve(base, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
        if (file !== base && !file.startsWith(base + path.sep)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        const body = await readFile(file);
        res.writeHead(200, {
          'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
          'cache-control': 'no-store',
        });
        res.end(body);
      } catch {
        res.writeHead(404).end('Not found');
      }
    })();
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        url: `http://127.0.0.1:${actualPort}/`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--serve')) {
    // The script is compiled once per start: restart the server after editing story files.
    await buildGame({ dev: true });
    const config = await loadConfig();
    const version = await readVersion();
    const context = await esbuild.context(buildOptions(await compileStory(), await loadDrawings(), config, version, true));
    await context.watch();
    const { url } = await serveDirectory(path.join(distRoot(), 'web'), 5174);
    console.log(`Serving at ${url} (code rebuilds on change; restart after editing the story)`);
    return;
  }
  const out = await buildGame({ zip: true });
  console.log(`built -> ${path.relative(root, out)}`);
}

// Run only when executed directly, so tests can import the helpers above.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
