// Takes pictures of the game for looking at: every screen (the cover,
// Settings, the Archive, the sheet with a check and a place to look around,
// the three tabs with something on them, a portrait, the end) on two phones
// and a desktop, into e2e/artifacts/shots/. Not a test: a page cannot be
// judged from its code.
//
//   node e2e/shots.ts              every size
//   node e2e/shots.ts desktop      one size (phone360, phone390, desktop, narrow)

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright';
import { ARTIFACTS, DOOR_KEYS, begin, botPlay, doctorAndResume, openGame, playStep, readOn, ready, startHarness } from './helpers.ts';

const SHOTS = path.join(ARTIFACTS, 'shots');

const SIZES = [
  { name: 'phone360', width: 360, height: 740, scale: 2 },
  { name: 'phone390', width: 390, height: 844, scale: 2 },
  { name: 'desktop', width: 1280, height: 800, scale: 1 },
  { name: 'narrow', width: 920, height: 640, scale: 1 },
] as const;

const only = process.argv[2];
const harness = await startHarness();
await mkdir(SHOTS, { recursive: true });
const problems: string[] = [];

/** A save with something on every tab: accounts, tallies, doors, ideas in each state, a point, a later month. */
const FULL = `
  const ideas = Object.keys(story.ideas);
  state.ideas = {};
  if (ideas[0]) state.ideas[ideas[0]] = { status: 'held' };
  if (ideas[1]) state.ideas[ideas[1]] = { status: 'held' };
  if (ideas[2]) state.ideas[ideas[2]] = { status: 'mulling' };
  if (ideas[3]) state.ideas[ideas[3]] = { status: 'offered' };
  if (ideas[4]) state.ideas[ideas[4]] = { status: 'offered' };
  state.points = 1;
  state.counters = { ...state.counters, protest: 7, deference: 3, the_case: 2, the_life: 5, use: 9, regard: 1, rank: 7, helper: 3, haste: 0, oration: 12, as_required: 1 };
  const doors = ${DOOR_KEYS};
  state.doorsSeen = {};
  state.doorsTried = {};
  doors.slice(0, 7).forEach((key, i) => { state.doorsSeen[key] = true; if (i % 3 === 0) state.doorsTried[key] = true; });
  const tasks = Object.keys(story.tasks);
  state.tasks = {};
  if (tasks[0]) state.tasks[tasks[0]] = 'done';
  if (tasks[1]) state.tasks[tasks[1]] = 'open';
  if (tasks[2]) state.tasks[tasks[2]] = 'open';
  const items = Object.keys(story.items);
  state.items = {};
  items.slice(0, 3).forEach((id) => { state.items[id] = 1; });
  const chapters = Object.keys(story.chapters);
  state.chapter = chapters[4] ?? state.chapter;
  for (let i = state.file.length; i < 17; i++) state.file.push({ text: 'The accused was observed to consult his watch in the course of an answer. The watch was a good one.', chapter: chapters[Math.min(chapters.length - 1, Math.floor(i / 6))] });
`;

for (const size of SIZES) {
  if (only && only !== size.name) continue;
  const { page, context, errors } = await openGame(harness, {
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
    // Pictures are taken of the page at rest, not half way through a stamp.
    reducedMotion: 'reduce',
  });
  const shot = async (name: string, of: Page = page): Promise<void> => {
    await of.waitForTimeout(250);
    await of.screenshot({ path: path.join(SHOTS, `${size.name}-${name}.png`) });
  };
  await shot('01-cover');
  await page.getByRole('button', { name: 'Settings' }).click();
  await shot('01b-settings');
  await page.getByRole('button', { name: 'Export the file as text' }).click();
  await page.getByRole('button', { name: 'Actual acquittal: destroy the file' }).click();
  await page.locator('.sheet-dialog').evaluate((node) => node.scrollTo(0, node.scrollHeight));
  await shot('01c-settings-foot');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Archive' }).click();
  await shot('01d-archive-empty');
  await page.getByRole('button', { name: 'Back' }).click();

  await begin(page);
  await shot('02-chapter');
  for (let turn = 0; turn < 3; turn++) await playStep(page, 0);
  await shot('03-lines');
  // On until the first choice, then until a check has been stamped and K. is looking around.
  await readOn(page);
  await shot('04-choice');
  let seenCheck = false;
  let seenAround = false;
  let seenVoice = false;
  for (let turn = 0; turn < 120 && !(seenCheck && seenAround && seenVoice); turn++) {
    await playStep(page, turn);
    if (!seenCheck && (await page.locator('.e-check').count()) > 0) {
      seenCheck = true;
      await shot('05-check');
    }
    if (!seenAround && (await page.locator('.choices.around').count()) > 0) {
      seenAround = true;
      await shot('06-around');
    }
    if (!seenVoice && seenAround && (await page.locator('.e-voice').count()) > 1 && (await page.locator('.e-said').count()) > 2) {
      seenVoice = true;
      await shot('07-voices');
    }
  }
  for (let turn = 0; turn < 14; turn++) await playStep(page, turn);
  await shot('07b-later');
  const card = page.locator('.e-said .card').last();
  if ((await card.count()) > 0) {
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await shot('09-portrait');
    await page.getByRole('button', { name: 'Put it back' }).click();
  }

  await readOn(page);
  await doctorAndResume(page, FULL);
  await shot('10-resumed');
  for (const tab of ['File', 'Submission', 'Calendar']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    await shot(`11-${tab.toLowerCase()}`);
    const panel = page.locator('.view-panel');
    const tall = await panel.evaluate((node) => node.scrollHeight - node.clientHeight);
    for (let part = 1; part <= 4 && part * (size.height - 220) < tall + (size.height - 220); part++) {
      await panel.evaluate((node, top) => node.scrollTo(0, top), part * (size.height - 220));
      await shot(`11-${tab.toLowerCase()}-${part}`);
    }
    if (tab === 'File') {
      await panel.evaluate((node) => node.scrollTo(0, 0));
      await page.locator('.made-toggle').first().click();
      await shot('11-file-made');
    }
  }
  await page.getByRole('tab', { name: /^Sheet/ }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await shot('12-settings-in-game');
  await page.getByRole('radio', { name: 'Larger' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await shot('12b-larger-text');
  await page.getByRole('tab', { name: /^File/ }).click();
  await shot('12c-larger-file');
  await page.getByRole('tab', { name: /^Sheet/ }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Usual' }).check();
  await page.getByRole('radio', { name: 'Everything up to the next choice' }).check();
  await page.getByRole('button', { name: 'Done' }).click();

  // On to an ending, by the bot.
  let ended: string | null = null;
  for (let seed = 1; seed <= 6 && ended === null; seed++) {
    const result = await botPlay(page, seed, 6000);
    ended = result.ending;
    if (ended === null) {
      await page.goto(`${harness.url}?e2e&seed=${seed + 1}`);
      await ready(page);
      await begin(page);
    }
  }
  if (ended !== null) {
    await readOn(page);
    await page.getByRole('button', { name: 'The Reading' }).waitFor();
    await shot('13-ending');
    await page.getByRole('button', { name: 'The Reading' }).click();
    await page.getByRole('button', { name: 'Close the file' }).waitFor();
    await shot('14-read');
    await page.locator('.sheet').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await shot('14b-accounts');
    await page.getByRole('button', { name: 'Close the file' }).click();
    await shot('15-cover-after');
    // As if three more files had been closed before this one.
    await page.evaluate(() => {
      const kept = JSON.parse(window.localStorage.getItem('matter-of-k.archive') ?? '[]') as { id: string; date: string; leaves: number }[];
      const ids = Object.keys(window.__matterOfK?.story.endings ?? {});
      const more = ids.slice(1, 4).map((id, i) => ({ id, date: `2026-1${i}-0${i + 3}`, leaves: 31 + i * 9 }));
      window.localStorage.setItem('matter-of-k.archive', JSON.stringify([...more, ...kept]));
    });
    await page.getByRole('button', { name: 'Archive' }).click();
    await shot('16-archive');
    await page.locator('.sheet-dialog').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await shot('16b-archive-legends');
  } else {
    problems.push(`${size.name}: no ending was reached`);
  }
  problems.push(...errors.map((error) => `${size.name}: ${error}`));
  await context.close();
}

await harness.close();
console.log(problems.length > 0 ? `problems:\n${problems.join('\n')}` : `shots written to ${path.relative(process.cwd(), SHOTS)}`);
