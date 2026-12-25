// The Archive on the cover: every ending reached is shown with its caption as
// it was printed for the accused whose file it was, and a brace of the script
// never reaches the screen. One file is closed for real here, by the one
// ending that is walked into: the table under the placard, and the train.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright';
import { DESKTOP, PHONE, ROBIN, beginAs, doctorAndResume, fastPace, fitsSideways, game, openGame, readOn, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

/** Two files closed on this device before the page is opened: one that kept its caption, and one from before captions were kept. */
async function twoFiles(context: BrowserContext): Promise<void> {
  await fastPace(context);
  await context.addInitScript(() => {
    try {
      if (window.localStorage.getItem('matter-of-k.archive') === null) {
        window.localStorage.setItem(
          'matter-of-k.archive',
          JSON.stringify([
            { id: 'not_fetched', date: '2026-12-01', leaves: 60, who: 'Marta M.', about: 'She held herself in readiness.' },
            { id: 'advocates_client', date: '2026-11-01', leaves: 50 },
          ]),
        );
      }
    } catch {
      // No storage: the test below will say so.
    }
  });
}

async function archiveText(page: Page): Promise<string> {
  await page.getByRole('button', { name: /^Archive/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Archive' });
  await dialog.waitFor();
  return (await dialog.innerText()).replace(/\s+/g, ' ');
}

test('the archive shows each caption for whose file it was, and an older file as the script has it', async () => {
  for (const size of [PHONE, DESKTOP]) {
    const { page, context, errors } = await openGame(harness, size, 'e2e&seed=3', twoFiles);
    const text = await archiveText(page);
    assert.match(text, /Not Fetched/);
    assert.match(text, /She held herself in readiness\./, 'the caption kept with the file');
    assert.match(text, /In the matter of Marta M\./i);
    assert.match(text, /The Advocate’s Client|The Advocate's Client/);
    assert.match(text, /He was represented to the last\./, 'a file that kept no caption is told about the script’s own protagonist');
    assert.doesNotMatch(text, /[{}]/, 'no brace of the script is shown');
    assert.ok(await fitsSideways(page), 'the archive does not scroll sideways');
    assert.deepEqual(errors, [], 'no console errors');
    await context.close();
  }
});

test('the table under the placard: somebody who is "they" is taken on, and the file is kept with its caption told for them', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=9', fastPace);
  await beginAs(page, ROBIN);
  // The last Interim of the year, on the meadow: as a save would have it for somebody who went out to the variety that evening.
  await doctorAndResume(
    page,
    `state.location = 'fair.tent'; state.at = null; state.stack = [];
     state.seen['interim.eight'] = true; state.flags['interim_at_town'] = true;
     state.counters['month'] = 11; state.counters['fair_visits'] = 1; state.counters['town_evenings'] = 1; state.counters['evenings'] = 1;`,
  );
  assert.equal(await game<string>(page, 'g.view().mode'), 'explore', 'the accused is looking round the variety');
  const table = page.locator('.picture .mark[aria-label*="A gentleman at the table"]');
  assert.equal(await table.count(), 1, 'tonight somebody is sitting at the table');
  await table.click();
  await readOn(page);

  const taken: string[] = [];
  for (const wanted of [/Step up to the table/, /I have none that would interest a theatre|bicycle licence/, /Robin T\./, /For this last year I could not tell you/, /Get on the train/]) {
    await readOn(page);
    const choice = page.locator('.sheet .choices .choice:not(.locked)', { hasText: wanted });
    assert.ok((await choice.count()) > 0, `a choice like ${wanted} is offered; there are: ${(await page.locator('.sheet .choices .choice').allInnerTexts()).join(' | ')}`);
    taken.push((await choice.first().innerText()).replace(/\s+/g, ' '));
    await choice.first().click();
  }
  await readOn(page);
  assert.equal(await game<string | null>(page, 'g.state().ending'), 'taken_on');
  const sheet = (await page.locator('.sheet').innerText()).replace(/\s+/g, ' ');
  assert.doesNotMatch(sheet, /[{}]/, 'no brace on the last page');
  assert.match(sheet, /T\. did not shut the window\./, 'the last sentence is about them');
  assert.match(sheet, /The accused was taken on, under the name T\. gave\. The file was forwarded\./, 'the last leaf of the file');

  // The Reading, then the file is closed and the notebook shut.
  for (let presses = 0; presses < 12 && (await page.getByRole('button', { name: /^Archive/ }).count()) === 0; presses++) {
    const more = page.locator('.sheet .continue:visible');
    if ((await more.count()) === 0) break;
    await more.first().click();
  }
  await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0, 'a closed file is not resumed');

  const text = await archiveText(page);
  assert.match(text, /Taken On/);
  assert.match(text, /A place had been kept for them\./, 'the caption is told for the accused whose file it was');
  assert.match(text, /In the matter of Robin T\./i);
  assert.doesNotMatch(text, /[{}]/, 'no brace of the script is shown');
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem('matter-of-k.archive') ?? '[]') as { id: string; who?: string; about?: string }[]);
  assert.deepEqual(
    kept.map((entry) => [entry.id, entry.who, entry.about]),
    [['taken_on', 'Robin T.', 'A place had been kept for them.']],
  );

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, []);
  assert.equal(taken.length, 5);
  await context.close();
});
