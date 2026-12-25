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

/**
 * Builds the page. The script is being written while these tests run, and a
 * chapter caught half-saved stops the build: so it is tried again, twice, a
 * little later, before the failure is believed.
 */
async function buildPatiently(): Promise<string> {
  let failure: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 20_000));
    try {
      return await buildGame({ zip: false });
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Builds the page once per test process, serves it, and starts a browser. */
export async function startHarness(): Promise<Harness> {
  built ??= buildPatiently();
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
export const PHONE_390: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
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
    for (const scroller of document.querySelectorAll<HTMLElement>('.sheet, .view-panel, .cover, .sheet-dialog, .side, .creation-page, .creation-side')) {
      if (scroller.scrollWidth > scroller.clientWidth + 1) return false;
    }
    return true;
  });
}

// ---------------------------------------------------------------- from the cover into a game

/**
 * Begins a new game as the story's own protagonist, Josef K., and waits for
 * the first line. It goes through the test hook and not through the form a
 * player fills in: the tests of the game itself are about what comes after.
 */
export async function begin(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
  await page.evaluate(() => window.__matterOfK?.begin());
  await page.locator('.sheet .page .e').first().waitFor();
}

/** Somebody a test plays as: what the form would have handed over. */
export interface Accused {
  forename: string;
  letter: string;
  address: string;
  pronouns: 'he' | 'she' | 'they';
  /** A face drawn by code is chosen by any short word; the look is in the art's vocabulary. */
  face?: string;
  look?: Record<string, string>;
  /** Scores for the groups of voices and a signature voice; left out, the story's ready-made character. */
  disposition?: { scores: Record<string, number>; signature: string | null };
}

export const MARTA: Accused = { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' };
export const ROBIN: Accused = { forename: 'Robin', letter: 'T', address: 'doktor', pronouns: 'they' };

/** Begins a new game as somebody else, through the test hook, and waits for the first line. */
export async function beginAs(page: Page, accused: Accused): Promise<void> {
  await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
  await page.evaluate((a) => {
    window.__matterOfK?.begin({
      who: {
        forename: a.forename,
        letter: a.letter,
        address: a.address,
        pronouns: a.pronouns,
        appearance: { face: a.face ?? 'e2e', drawing: null, look: a.look ?? {} },
      },
      disposition: a.disposition ?? null,
    });
  }, accused);
  await page.locator('.sheet .page .e').first().waitFor();
}

// ---------------------------------------------------------------- through the form, as a player does

/** The heading of a leaf of the form a new game begins with ("Particulars of the accused"). */
export function leafHeading(page: Page, title: string | RegExp) {
  return page.getByRole('heading', { name: title });
}

/**
 * Presses Begin on the cover and waits for the form's first leaf. With a game
 * in progress Begin has to be pressed twice: the second press is made here.
 */
export async function openForm(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
  await page.getByRole('button', { name: /^Begin/ }).click();
  const again = page.getByRole('button', { name: /^Begin again/ });
  if ((await again.count()) > 0) await again.click();
  await leafHeading(page, /Particulars of the accused/).waitFor();
}

/** Fills in the form's first leaf: the forename, the letter, the form of address and how the file is to refer to them. */
export async function fillParticulars(page: Page, accused: Pick<Accused, 'forename' | 'letter' | 'address' | 'pronouns'>): Promise<void> {
  await page.getByRole('textbox', { name: 'Forename' }).fill(accused.forename);
  await page.getByRole('textbox', { name: 'Surname' }).fill(accused.letter);
  const address = await game<string>(page, `g.story.addresses[${JSON.stringify(accused.address)}].name`);
  await page.getByRole('radiogroup', { name: 'Form of address' }).getByRole('radio', { name: address, exact: true }).check();
  await page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { name: accused.pronouns, exact: true }).check();
}

/** Turns to the form's next leaf and waits for its heading to have the focus. */
export async function nextLeaf(page: Page): Promise<void> {
  const before = await page.locator('.creation').getAttribute('data-leaf');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.waitForFunction((was) => document.querySelector('.creation')?.getAttribute('data-leaf') !== was && document.activeElement?.classList.contains('creation-title') === true, before);
}

/** On the second leaf: waits until every head on the sheet has been drawn. */
export async function headsDrawn(page: Page): Promise<void> {
  await page.waitForFunction(() => document.querySelectorAll('.head-card').length > 0 && document.querySelector('.head-card[data-stale]') === null);
}

/** On the second leaf: chooses the nth head drawn by the office, counting from 1. */
export async function pickHead(page: Page, n: number): Promise<void> {
  await page.getByRole('radio', { name: `Head ${n}`, exact: true }).check();
}

/** On the second leaf: opens a question of the wardrobe and gives it an answer, both in the art's own words ("hair", "bun"). */
export async function dress(page: Page, key: string, value: string): Promise<void> {
  const group = page.locator(`.wardrobe-group[data-key="${key}"]`);
  const toggle = group.locator('.wardrobe-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await group.locator(`input[type="radio"][value="${value}"]`).check();
}

/** A disposition for the third leaf: a ready-made one by its name, or scores for the groups of voices and a voice singled out, by their ids. */
export type Placing = { readonly readyMade: string } | { readonly scores: Readonly<Record<string, number>>; readonly signature: string | null };

/** On the third leaf: chooses a ready-made disposition, or places the points with the plus and minus buttons and singles a voice out. */
export async function setDisposition(page: Page, placing: Placing): Promise<void> {
  if ('readyMade' in placing) {
    await page.getByRole('radiogroup', { name: /^Ready-made/ }).locator('label', { has: page.locator('.disposition-name', { hasText: placing.readyMade }) }).getByRole('radio').check();
    return;
  }
  for (const [group, wanted] of Object.entries(placing.scores)) {
    const row = page.locator(`.creation-group[data-group="${group}"]`);
    for (let presses = 0; presses < 40; presses++) {
      const now = Number(await row.locator('.creation-score-n').innerText());
      if (now === wanted) break;
      await row.getByRole('button', { name: now < wanted ? /one point more$/ : /one point fewer$/ }).click();
    }
  }
  if (placing.signature !== null) await page.locator(`.voice-pick[data-voice="${placing.signature}"]`).getByRole('radio').check();
}

/** Presses the form's last button and waits for the first line of the game. */
export async function openTheFile(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open the file', exact: true }).click();
  await page.locator('.sheet .page .e').first().waitFor();
}

/**
 * Begins a new game from the cover as a player does: through the form. With
 * nobody given, whoever the office has entered is taken as they stand (Next
 * on every leaf, then Open the file); otherwise the form is filled in.
 */
export async function beginThroughForm(page: Page, accused?: Accused): Promise<void> {
  await openForm(page);
  if (accused) await fillParticulars(page, accused);
  await nextLeaf(page);
  if (accused?.face !== undefined && /^[1-9][0-9]*$/.test(accused.face)) await pickHead(page, Number(accused.face));
  for (const [key, value] of Object.entries(accused?.look ?? {})) await dress(page, key, value);
  // A story without rules for making a character has no third leaf.
  if ((await page.getByRole('button', { name: 'Next', exact: true }).count()) > 0) {
    await nextLeaf(page);
    if (accused?.disposition) await setDisposition(page, accused.disposition);
  }
  await openTheFile(page);
}

/** The first line of the game, read on the sheet: Continue is pressed until the sheet has got as far as saying something. */
export async function firstLine(page: Page): Promise<string> {
  for (let taps = 0; taps < 5 && (await page.locator('.sheet .page .e-narr').count()) === 0; taps++) await page.locator('.sheet .continue:visible').first().click();
  return page.locator('.sheet .page .e-narr').first().innerText();
}

/** Reloads the page and takes the game up again from the cover. */
export async function reloadAndResume(page: Page): Promise<void> {
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
}

/** Clicks Continue until the game is waiting for the player (a choice, a place to look around, or the end). */
export async function readOn(page: Page, most = 400): Promise<void> {
  for (let i = 0; i < most; i++) {
    const more = page.locator('.sheet .continue:visible:not(.close-file):not(.skip-reading)', { hasText: 'Continue' });
    if ((await more.count()) === 0) return;
    await more.first().click();
  }
}

/** The pace is set to "everything up to the next choice", in storage, before the page is opened. */
export async function fastPace(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    try {
      if (window.localStorage.getItem('matter-of-k.settings') === null) window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ pace: 'all', reducedMotion: true }));
    } catch {
      // No storage: the usual pace stands.
    }
  });
}

/**
 * Changes the saved game as a writer of saves might, and resumes it. `change`
 * runs in the page, with the saved state and the page's own compiled script.
 * The game must have been begun, so that there is a save to change.
 */
export async function doctorAndResume(page: Page, change: string): Promise<void> {
  await page.evaluate(`(() => {
    const g = window.__matterOfK;
    const saved = JSON.parse(window.localStorage.getItem('matter-of-k.save'));
    const state = saved.state;
    const story = g.story;
    ${change}
    window.localStorage.setItem('matter-of-k.save', JSON.stringify(saved));
  })()`);
  await reloadAndResume(page);
}

/** The keys of the script's doors ("not now" options), for doctored saves. */
export const DOOR_KEYS = `Object.values(story.nodes).flatMap((node) => node.ops.flatMap((op) => (op.op === 'choice' ? op.options.filter((o) => o.door).map((o) => o.key) : [])))`;

// ---------------------------------------------------------------- playing like a bot

export interface BotResult {
  /** Clicks made. */
  readonly steps: number;
  /** The ending reached, or null when the clicks ran out first. */
  readonly ending: string | null;
  /** What was seen on the way, by class: a voice's note, a file line, and so on. */
  readonly saw: Record<string, number>;
}

/**
 * Plays by clicking, at random under a fixed seed, inside the page: Continue
 * while lines wait, otherwise one of the numbered paragraphs (one not picked
 * before, when there is one) or, now and then, a mark on the picture. Stops
 * at an ending, when `until` (an expression over g, the test hook) holds, or
 * after `most` clicks.
 */
export async function botPlay(page: Page, seed: number, most: number, until = 'false'): Promise<BotResult> {
  let random = seed >>> 0;
  let steps = 0;
  const saw: Record<string, number> = {};
  while (steps < most) {
    const chunk = await page.evaluate(
      `(() => {
        const g = window.__matterOfK;
        let random = ${random};
        const next = (n) => {
          random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
          return n <= 1 ? 0 : Math.floor((random / 4294967296) * n);
        };
        const saw = {};
        const note = (name, selector) => { const n = document.querySelectorAll(selector).length; if (n > 0) saw[name] = Math.max(saw[name] || 0, n); };
        let steps = 0;
        let stop = '';
        const visible = (node) => node.getClientRects().length > 0;
        while (steps < ${Math.min(250, most - steps)}) {
          note('door', '.sheet .choice.door');
          note('tag', '.sheet .choice .tag');
          note('checkLine', '.sheet .choice .check-line');
          note('mark', '.picture .mark');
          if (g.state().ending !== null) { stop = 'ending'; break; }
          if (${until}) { stop = 'until'; break; }
          const more = Array.from(document.querySelectorAll('.sheet .continue')).find((b) => visible(b) && b.textContent === 'Continue');
          if (more) { more.click(); steps++; continue; }
          const open = Array.from(document.querySelectorAll('.sheet .choices .choice:not(.locked)'));
          if (open.length === 0) { stop = 'nothing'; break; }
          const fresh = open.filter((b) => !b.classList.contains('before'));
          const marks = Array.from(document.querySelectorAll('.picture:not(.folded) .mark')).filter(visible);
          if (marks.length > 0 && next(4) === 0) { marks[next(marks.length)].click(); steps++; continue; }
          // A check, when one is offered, is taken more often than not: a test wants to see the dice.
          const checks = fresh.filter((b) => b.querySelector('.check-line'));
          const pool = checks.length > 0 && next(3) !== 0 ? checks : fresh.length > 0 && next(8) !== 0 ? fresh : open;
          pool[next(pool.length)].click();
          steps++;
        }
        note('voice', '.sheet .e-voice');
        note('file', '.sheet .e-file');
        note('check', '.sheet .e-check .stamp');
        note('coincidence', '.sheet .e-coin');
        return { random, steps, stop, saw, ending: g.state().ending };
      })()`,
    ) as { random: number; steps: number; stop: string; saw: Record<string, number>; ending: string | null };
    random = chunk.random;
    steps += chunk.steps;
    for (const [name, n] of Object.entries(chunk.saw)) saw[name] = Math.max(saw[name] ?? 0, n);
    if (chunk.stop === 'ending') return { steps, ending: chunk.ending, saw };
    if (chunk.stop !== '') break;
  }
  return { steps, ending: null, saw };
}

// ---------------------------------------------------------------- measuring the page

/** Controls that can be pressed and can be seen, with where they are. */
export function controlBoxes(page: Page): Promise<{ name: string; x: number; y: number; w: number; h: number }[]> {
  return page.evaluate(() => {
    const out: { name: string; x: number; y: number; w: number; h: number }[] = [];
    const view = { w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
    for (const node of document.querySelectorAll<HTMLElement>('button, label.set-option, input[type="range"], textarea')) {
      if (node.closest('[inert]') || node.closest('[hidden]')) continue;
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Only what is on the screen now: the rest is reached by scrolling, and is measured when it is.
      let x0 = Math.max(0, r.left);
      let y0 = Math.max(0, r.top);
      let x1 = Math.min(view.w, r.right);
      let y1 = Math.min(view.h, r.bottom);
      for (let up = node.parentElement; up; up = up.parentElement) {
        const o = getComputedStyle(up);
        if (o.overflowY === 'visible' && o.overflowX === 'visible') continue;
        const c = up.getBoundingClientRect();
        x0 = Math.max(x0, c.left);
        y0 = Math.max(y0, c.top);
        x1 = Math.min(x1, c.right);
        y1 = Math.min(y1, c.bottom);
      }
      if (x1 - x0 < 2 || y1 - y0 < 2) continue;
      const whole = x1 - x0 >= r.width - 1 && y1 - y0 >= r.height - 1;
      out.push({ name: `${node.tagName.toLowerCase()}.${node.className.toString().split(' ')[0] ?? ''} "${(node.getAttribute('aria-label') ?? node.textContent ?? '').trim().slice(0, 30)}"${whole ? '' : ' (part)'}`, x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return out;
  });
}

/** Pairs of controls that lie on top of each other, and controls smaller than `least` either way. */
export async function controlProblems(page: Page, least: number): Promise<string[]> {
  const boxes = await controlBoxes(page);
  const problems: string[] = [];
  for (const box of boxes) {
    if (least > 0 && (box.w < least - 0.5 || box.h < least - 0.5)) problems.push(`${box.name} is ${Math.round(box.w)} by ${Math.round(box.h)}`);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let k = i + 1; k < boxes.length; k++) {
      const a = boxes[i];
      const b = boxes[k];
      if (!a || !b) continue;
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (overlapX > 1.5 && overlapY > 1.5) problems.push(`${a.name} overlaps ${b.name}`);
    }
  }
  return problems;
}

/** Text that is cut off: one-line boxes whose words run past their edge. */
export function clippedText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cut: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('body *')) {
      if (node.closest('[inert]') || node.closest('svg') || node.classList.contains('sr')) continue;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const hasText = Array.from(node.childNodes).some((child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').trim() !== '');
      if (!hasText) continue;
      if (style.overflowX !== 'visible' && node.scrollWidth > node.clientWidth + 1) cut.push(`${node.className}: "${(node.textContent ?? '').slice(0, 40)}" needs ${node.scrollWidth}, has ${node.clientWidth}`);
    }
    return cut;
  });
}

// ---------------------------------------------------------------- playing as a player does

/**
 * Plays with real clicks (the pointer, not the page's own script), at random
 * under a fixed seed, until `until` (an expression over g, the test hook)
 * holds, the game ends, or `most` clicks have been made. Returns the clicks
 * made. Slower than botPlay, and nearer to a person.
 */
export async function clickPlay(page: Page, seed: number, most: number, until: string): Promise<number> {
  let random = seed >>> 0;
  const next = (n: number): number => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return n <= 1 ? 0 : Math.floor((random / 4294967296) * n);
  };
  for (let clicks = 0; clicks < most; clicks++) {
    if (await game<boolean>(page, `g.state().ending !== null || (${until})`)) return clicks;
    const more = page.locator('.sheet .continue:visible', { hasText: 'Continue' });
    if ((await more.count()) > 0) {
      await more.first().click();
      continue;
    }
    const open = page.locator('.sheet .choices .choice:not(.locked)');
    const n = await open.count();
    if (n === 0) return clicks;
    const marks = page.locator('.picture:not(.folded) .mark');
    const marked = await marks.count();
    if (marked > 0 && next(3) === 0) {
      await marks.nth(next(marked)).click();
      continue;
    }
    const checks = page.locator('.sheet .choices .choice:not(.locked):not(.before):has(.check-line)');
    const fresh = page.locator('.sheet .choices .choice:not(.locked):not(.before)');
    const checkCount = await checks.count();
    const freshCount = await fresh.count();
    if (checkCount > 0 && next(3) !== 0) await checks.nth(next(checkCount)).click();
    else if (freshCount > 0 && next(8) !== 0) await fresh.nth(next(freshCount)).click();
    else await open.nth(next(n)).click();
  }
  return most;
}

/** The first chapter's id, from the page's own script. */
export function firstChapter(page: Page): Promise<string> {
  return game<string>(page, 'Object.keys(g.story.chapters)[0]');
}

/** How readable one colour is on another: the contrast ratio of WCAG, 1 to 21. Colours as "rgb(r, g, b)". */
export function contrast(a: string, b: string): number {
  const light = (colour: string): number => {
    const parts = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const [r, g, bl] = parts.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (bl ?? 0);
  };
  const la = light(a);
  const lb = light(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
