// Shared setup for the browser tests: builds the page once into
// e2e/artifacts/dist, serves it from a local port, opens pages with the
// game's test hook switched on, and plays by clicking as a player would.

import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, serveDirectory } from '../scripts/build.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ARTIFACTS = path.join(here, 'artifacts');
// Test builds go to their own folder so they never disturb the release build in dist/.
process.env['TRIAL_DIST'] ??= path.join(ARTIFACTS, 'dist');

export interface Harness {
  browser: Browser;
  url: string;
  close(): Promise<void>;
}

let built: Promise<string> | null = null;

/** Builds the page once per test process, serves it, and starts a browser. */
export async function startHarness(): Promise<Harness> {
  built ??= buildGame({ zip: false });
  const server = await serveDirectory(await built);
  const browser = await chromium.launch();
  return {
    browser,
    url: server.url,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

export const PHONE: BrowserContextOptions = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
export const DESKTOP: BrowserContextOptions = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

export interface GamePage {
  page: Page;
  context: BrowserContext;
  /** Console errors and uncaught exceptions seen so far. */
  errors: string[];
  /** Requests made to anywhere other than the local server. */
  externalRequests: string[];
}

/** Opens a page of the game in a context of its own (so its storage is its own) and waits until it can be used. */
export async function openGame(harness: Harness, options: BrowserContextOptions = DESKTOP, query = 'e2e&seed=1', before?: (context: BrowserContext) => Promise<void>): Promise<GamePage> {
  const context = await harness.browser.newContext(options);
  if (before) await before(context);
  const page = await context.newPage();
  const errors: string[] = [];
  const externalRequests: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(harness.url) && !url.startsWith('data:') && !url.startsWith('blob:')) externalRequests.push(url);
  });
  await page.goto(`${harness.url}?${query}`);
  await ready(page);
  return { page, context, errors, externalRequests };
}

export async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.documentElement.classList.contains('game-ready'), undefined, { timeout: 15_000 });
}

/** Reads a value out of the running game through its test hook: `g` is window.__matterOfK. */
export function game<T>(page: Page, expression: string): Promise<T> {
  return page.evaluate(`(() => { const g = window.__matterOfK; return (${expression}); })()`) as Promise<T>;
}

/** How many nodes of the script the game has entered. */
export function seenCount(page: Page): Promise<number> {
  return game<number>(page, 'Object.keys(g.state().seen).length');
}

/** The text on the sheet so far. */
export function sheetText(page: Page): Promise<string> {
  return page.locator('.sheet .page').innerText();
}

export type Step = 'continue' | 'choice' | 'spot' | 'nothing';

/**
 * One step of play, by clicking: the Continue button while lines are waiting;
 * otherwise a numbered paragraph at the foot of the page (`turn` chooses which,
 * so that a run does not go round in circles), or, every third time K. is
 * looking around, the matching mark on the picture instead.
 */
export async function playStep(page: Page, turn: number): Promise<Step> {
  const more = page.locator('.sheet .continue:visible');
  if ((await more.count()) > 0) {
    await more.first().click();
    return 'continue';
  }
  const open = page.locator('.sheet .choices .choice:not(.locked)');
  const n = await open.count();
  if (n === 0) return 'nothing';
  const marks = page.locator('.picture:not(.folded) .mark');
  const marked = await marks.count();
  if (marked > 0 && turn % 3 === 2) {
    await marks.nth(turn % marked).click();
    return 'spot';
  }
  await open.nth(turn % n).click();
  return 'choice';
}

/** True when nothing on the page is wider than the page: it never scrolls sideways. */
export function fitsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth || document.body.scrollWidth > root.clientWidth) return false;
    for (const scroller of document.querySelectorAll<HTMLElement>('.sheet, .view-panel, .cover')) {
      if (scroller.scrollWidth > scroller.clientWidth + 1) return false;
    }
    return true;
  });
}
