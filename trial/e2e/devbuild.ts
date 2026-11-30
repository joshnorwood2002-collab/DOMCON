// A workbench build for whoever is working on the interface: bundles the page
// into e2e/artifacts/dist/web without going through scripts/build.ts, so that
// it still works while the art module or a chapter of the script is half
// written. The script is parsed but not validated here; the real build
// (npm run build) is the one that checks it.
//
//   node e2e/devbuild.ts [story folder]          build once
//   node e2e/devbuild.ts [story folder] --serve  build and serve on http://127.0.0.1:5175

import * as esbuild from 'esbuild';
import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Story } from '../src/contracts.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEV_OUT = path.join(root, 'e2e', 'artifacts', 'dist', 'web');

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function drawings(): Promise<Record<string, string>> {
  const dir = path.join(root, 'portraits');
  const out: Record<string, string> = {};
  if (!existsSync(dir) || process.env['TRIAL_NO_DRAWINGS']) return out;
  for (const name of (await readdir(dir)).sort()) {
    const match = /^([a-z][a-z0-9_]*)\.(jpg|jpeg|png)$/.exec(name);
    if (!match) continue;
    const mime = match[2] === 'png' ? 'image/png' : 'image/jpeg';
    out[match[1] as string] = `data:${mime};base64,${(await readFile(path.join(dir, name))).toString('base64')}`;
  }
  return out;
}

/** Builds the page from the given script folder. Returns the folder it was written to. */
export async function devBuild(storyDir = path.join(root, 'story')): Promise<string> {
  const parsed = parseStory(await loadStoryDir(storyDir));
  const errors = parsed.diagnostics.filter((d) => d.severity === 'error');
  if (!parsed.story) throw new Error(`The script does not parse:\n${errors.map((d) => `  ${d.file}:${d.line}  ${d.message}`).join('\n')}`);
  const story: Story = parsed.story;
  const pictures = await drawings();
  const config = JSON.parse(await readFile(path.join(root, 'game.config.json'), 'utf8')) as Record<string, string>;
  const version = (JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;

  await rm(DEV_OUT, { recursive: true, force: true });
  await mkdir(DEV_OUT, { recursive: true });
  const template = await readFile(path.join(root, 'index.html'), 'utf8');
  await writeFile(
    path.join(DEV_OUT, 'index.html'),
    template
      .replaceAll('%TITLE%', escapeHtml(config['title'] ?? ''))
      .replaceAll('%TAGLINE%', escapeHtml(config['tagline'] ?? ''))
      .replaceAll('%DESCRIPTION%', escapeHtml(config['description'] ?? ''))
      .replaceAll('%THEME_COLOR%', escapeHtml(config['themeColor'] ?? ''))
      .replaceAll('%VERSION%', escapeHtml(version)),
  );
  if (existsSync(path.join(root, 'static'))) await cp(path.join(root, 'static'), DEV_OUT, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(root, 'src/main.ts')],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify: false,
    sourcemap: 'inline',
    legalComments: 'none',
    outfile: path.join(DEV_OUT, 'game.js'),
    logLevel: 'warning',
    plugins: [
      {
        name: 'content',
        setup(build) {
          build.onResolve({ filter: /^story:compiled$/ }, () => ({ path: 'story', namespace: 'content' }));
          build.onResolve({ filter: /^portraits:drawings$/ }, () => ({ path: 'drawings', namespace: 'content' }));
          build.onLoad({ filter: /^story$/, namespace: 'content' }, () => ({ contents: JSON.stringify(story), loader: 'json' }));
          build.onLoad({ filter: /^drawings$/, namespace: 'content' }, () => ({ contents: JSON.stringify(pictures), loader: 'json' }));
        },
      },
    ],
    define: {
      __VERSION__: JSON.stringify(version),
      __DEV__: 'true',
      __TITLE__: JSON.stringify(config['title'] ?? ''),
      __TAGLINE__: JSON.stringify(config['tagline'] ?? ''),
    },
  });
  return DEV_OUT;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/** A static file server for the folder, on the given port (0 picks a free one). */
export function devServe(dir: string, port = 0): Promise<{ url: string; close: () => Promise<void> }> {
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
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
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
      const actual = typeof address === 'object' && address ? address.port : port;
      resolve({ url: `http://127.0.0.1:${actual}/`, close: () => new Promise<void>((done) => server.close(() => done())) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const folder = args.find((a) => !a.startsWith('--'));
  const out = await devBuild(folder ? path.resolve(folder) : undefined);
  console.log(`built -> ${path.relative(root, out)}`);
  if (args.includes('--serve')) {
    const { url } = await devServe(out, 5175);
    console.log(`Serving at ${url}`);
  }
}
