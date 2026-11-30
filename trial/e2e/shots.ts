// Takes pictures of the game for looking at: the cover, the opening, a check,
// looking around, the tabs and a portrait, on two phones and a desktop, into
// e2e/artifacts/shots/. Not a test: a page cannot be judged from its code.
//
//   node e2e/shots.ts

import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { ARTIFACTS, openGame, playStep, startHarness } from './helpers.ts';

const SHOTS = path.join(ARTIFACTS, 'shots');

const SIZES = [
  { name: 'phone360', width: 360, height: 740, scale: 2 },
  { name: 'phone390', width: 390, height: 844, scale: 2 },
  { name: 'desktop', width: 1280, height: 800, scale: 1 },
] as const;

const harness = await startHarness();
await mkdir(SHOTS, { recursive: true });
const problems: string[] = [];

for (const size of SIZES) {
  const { page, context, errors } = await openGame(harness, {
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
    // Pictures are taken of the page at rest, not half way through a stamp.
    reducedMotion: 'reduce',
  });
  const shot = async (name: string): Promise<void> => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, `${size.name}-${name}.png`) });
  };
  await shot('01-cover');
  await page.getByRole('button', { name: 'Begin' }).click();
  await shot('02-chapter');
  for (let turn = 0; turn < 3; turn++) await playStep(page, 0);
  await shot('03-lines');
  // On until the first choice, then until a check has been stamped and K. is looking around.
  for (let turn = 0; turn < 40 && (await page.locator('.sheet .choices').count()) === 0; turn++) await playStep(page, 0);
  await shot('04-choice');
  let seenCheck = false;
  let seenAround = false;
  for (let turn = 0; turn < 80 && !(seenCheck && seenAround); turn++) {
    await playStep(page, turn);
    if (!seenCheck && (await page.locator('.e-check').count()) > 0) {
      seenCheck = true;
      await shot('05-check');
    }
    if (!seenAround && (await page.locator('.choices.around').count()) > 0) {
      seenAround = true;
      await shot('06-around');
    }
  }
  for (let turn = 0; turn < 14; turn++) await playStep(page, turn);
  await shot('07-later');
  for (const tab of ['File', 'Submission', 'Calendar']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    await shot(`08-${tab.toLowerCase()}`);
  }
  await page.getByRole('tab', { name: /^Sheet/ }).click();
  const card = page.locator('.e-said .card').last();
  if ((await card.count()) > 0) {
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await shot('09-portrait');
  }
  problems.push(...errors.map((error) => `${size.name}: ${error}`));
  await context.close();
}

await harness.close();
console.log(problems.length > 0 ? `problems:\n${problems.join('\n')}` : `shots written to ${path.relative(process.cwd(), SHOTS)}`);
