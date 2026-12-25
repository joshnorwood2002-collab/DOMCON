// Saving and coming back: a game left in the middle of a conversation and one
// left in the middle of a place are resumed exactly where they were; the file
// goes out as text and comes back in by pasting; and with storage that throws
// on every call the game still plays, settings and all.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { BrowserContext } from 'playwright';
import { PHONE, begin, botPlay, clickPlay, fitsSideways, game, openGame, readOn, ready, reloadAndResume, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

/**
 * Everything about the game in progress that a save must bring back, with the
 * keys of every table in one order (a loaded game lists them in the script's
 * order, a played one in the order things happened).
 */
const STATE = `(() => {
  const tidy = (v) => (Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, tidy(v[key])])) : v);
  return JSON.stringify(tidy(Object.fromEntries(Object.entries(g.state()).filter(([key]) => key !== 'record'))));
})()`;

test('a game left in the middle of a conversation is resumed with the same choice at the foot of the page', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=4');
  await begin(page);
  await clickPlay(page, 4, 300, `g.view().mode === 'choice' && Object.keys(g.state().chosen).length >= 6`);
  await readOn(page);
  assert.equal(await game<string>(page, 'g.view().mode'), 'choice', 'the game waits at a choice');
  const state = await game<string>(page, STATE);
  const choices = await page.locator('.sheet .choices .choice').allInnerTexts();
  const lastLines = (await page.locator('.sheet .page .e').allInnerTexts()).slice(-3);
  const bar = await page.locator('.topbar').innerText();
  assert.ok(choices.length > 0);

  await reloadAndResume(page);
  assert.equal(await game<string>(page, STATE), state, 'the game is exactly as it was');
  assert.deepEqual(await page.locator('.sheet .choices .choice').allInnerTexts(), choices, 'the same choice stands at the foot of the page');
  const shown = await page.locator('.sheet .page .e').allInnerTexts();
  assert.equal(shown[shown.length - 1], 'Resumed.');
  assert.deepEqual(shown.slice(-4, -1), lastLines, 'what was last said is on the page again');
  assert.equal(await page.locator('.topbar').innerText(), bar, 'the bar shows what it showed');
  assert.equal(await page.locator('.sheet .continue:visible').count(), 0, 'nothing is waiting to be read again');
  // The page is at its end, where the choice is.
  assert.ok(await page.locator('.sheet').evaluate((node) => node.scrollTop + node.clientHeight >= node.scrollHeight - 2));

  // And it goes on from there.
  const chosen = await game<number>(page, 'Object.keys(g.state().chosen).length');
  await page.locator('.sheet .choices .choice:not(.locked)').first().click();
  assert.ok((await game<number>(page, 'Object.keys(g.state().chosen).length')) >= chosen);
  assert.notEqual(await game<string>(page, STATE), state);

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test('a game left in the middle of a place is resumed looking around it, marks and all', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=5');
  await begin(page);
  await clickPlay(page, 5, 400, `g.view().mode === 'explore' && Object.keys(g.state().fired).length >= 2`);
  await readOn(page);
  assert.equal(await game<string>(page, 'g.view().mode'), 'explore');
  const state = await game<string>(page, STATE);
  const list = await page.locator('.sheet .choices.around .choice').allInnerTexts();
  const marks = await page.locator('.picture .mark').evaluateAll((nodes) => nodes.map((node) => `${node.getAttribute('aria-label')}|${node.className}`));
  const plate = await page.locator('.picture .plate').getAttribute('aria-label');

  await reloadAndResume(page);
  assert.equal(await game<string>(page, STATE), state);
  assert.equal(await game<string>(page, 'g.view().mode'), 'explore');
  assert.deepEqual(await page.locator('.sheet .choices.around .choice').allInnerTexts(), list, 'the same things are listed');
  assert.deepEqual(await page.locator('.picture .mark').evaluateAll((nodes) => nodes.map((node) => `${node.getAttribute('aria-label')}|${node.className}`)), marks, 'the same marks are on the picture, the used ones still dashed');
  assert.equal(await page.locator('.picture .plate').getAttribute('aria-label'), plate);
  assert.equal(await page.locator('.picture.folded').count(), 0, 'the picture is open');
  assert.equal(await page.locator('.picture .plate svg').count(), 1);

  // A mark still leads somewhere.
  await page.locator('.picture .mark').first().click();
  assert.notEqual(await game<string>(page, STATE), state);
  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('the game is saved after every move: closing the page at any moment loses nothing', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=6');
  await begin(page);
  for (let round = 0; round < 5; round++) {
    await clickPlay(page, 60 + round, 9, 'false');
    const live = await game<string>(page, 'JSON.stringify(g.state())');
    const kept = await page.evaluate(() => JSON.stringify((JSON.parse(window.localStorage.getItem('matter-of-k.save') ?? '{}') as { state: unknown }).state));
    assert.equal(kept, live, 'what is in storage is the game as it stands');
  }
  // Lines still waiting to be read are not lost either: the save is ahead of the page, never behind it.
  await page.reload();
  await ready(page);
  assert.match(await page.getByRole('button', { name: /^Resume/ }).innerText(), /Month 1 of twelve · .+ · \d+ lea(f|ves)/i, 'the cover says where the file stands');
  assert.deepEqual(errors, []);
  await context.close();
});

test('the file goes out as text and comes back in by pasting, on another device', async () => {
  const first = await openGame(harness, PHONE, 'e2e&seed=8');
  await begin(first.page);
  await botPlay(first.page, 8, 60);
  await readOn(first.page);
  const state = await game<string>(first.page, STATE);

  await first.page.getByRole('button', { name: 'Settings' }).click();
  await first.page.getByRole('button', { name: 'Export the file as text' }).click();
  const box = first.page.getByRole('textbox', { name: 'The file in progress, as text' });
  const text = await box.inputValue();
  assert.ok(text.length > 200 && text.startsWith('{'), 'the file is there as text');
  assert.equal(await box.getAttribute('readonly'), '', 'it is for copying, not for editing');
  await first.page.getByRole('button', { name: 'Select it all' }).click();
  assert.equal(await box.evaluate((node: HTMLTextAreaElement) => node.selectionEnd - node.selectionStart), text.length, 'the whole of it is selected');
  // Nothing was downloaded and nothing left the page.
  assert.deepEqual(first.externalRequests, []);
  assert.deepEqual(first.errors, []);
  await first.context.close();

  // Another device: nothing saved there.
  const second = await openGame(harness, PHONE, 'e2e&seed=99');
  const { page } = second;
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0);
  await page.getByRole('button', { name: 'Settings' }).click();
  const paste = page.getByRole('textbox', { name: 'A file to import: paste its text here' });

  // Nothing, and nonsense, are refused in words, within the page.
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  assert.equal(await page.locator('.settings [role="status"]').last().innerText(), 'Paste the text of a file first.');
  await paste.fill('{"format":2,"state":"not a game"}');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  assert.equal(await page.locator('.settings [role="status"]').last().innerText(), 'That is not a file this notebook can read.');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), null);

  await paste.fill(text);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  // With no game in progress it is taken at once: the dialog shuts and the cover offers to resume.
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.equal(await game<string>(page, STATE), state, 'the imported game is the exported one');

  // Importing over a game in progress is asked for twice.
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('textbox', { name: 'A file to import: paste its text here' }).fill(text);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Import: the file in progress is lost' }).count(), 1);
  assert.equal(await page.getByRole('dialog', { name: 'Settings' }).count(), 1, 'nothing has happened yet');
  await page.getByRole('button', { name: 'Import: the file in progress is lost' }).click();
  await page.getByRole('button', { name: /^Resume/ }).waitFor();

  assert.deepEqual(second.errors, [], 'no console errors');
  assert.deepEqual(second.externalRequests, []);
  await second.context.close();
});

/** Every way into storage throws, as in a frame that forbids it. */
async function brokenStorage(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const refuse = (): never => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    for (const name of ['localStorage', 'sessionStorage'] as const) Object.defineProperty(window, name, { get: refuse });
  });
}

/** Storage that can be reached, and then throws on every call. */
async function throwingStorage(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const refuse = (): never => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    for (const method of ['getItem', 'setItem', 'removeItem', 'clear', 'key'] as const) Storage.prototype[method] = refuse;
  });
}

for (const [name, breakIt] of [
  ['that cannot be reached', brokenStorage],
  ['that throws on every call', throwingStorage],
] as const) {
  test(`with storage ${name} the game plays to an ending, keeps its settings while it is open, and remembers the ending`, async () => {
    const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=2', breakIt);
    // Settings can be changed and are honoured, though they cannot be kept.
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Large', exact: true }).check();
    await page.getByRole('radio', { name: 'Everything up to the next choice' }).check();
    await page.getByRole('checkbox', { name: 'Less motion' }).check();
    await page.getByRole('button', { name: 'Done' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), '1');

    await begin(page);
    const result = await botPlay(page, 2, 8000);
    assert.ok(result.steps > 20, 'the game was played');
    assert.ok(result.ending !== null, 'and reached an ending');
    await readOn(page);

    // The tabs work too.
    for (const tab of ['File', 'Submission', 'Calendar', 'Sheet']) await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    await page.getByRole('button', { name: 'The Reading' }).click();
    await page.getByRole('button', { name: 'Close the file' }).click();

    // Back on the cover: within this visit the ending is remembered, and nothing is left to resume.
    await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0);
    await page.getByRole('button', { name: 'Archive' }).click();
    assert.equal(await page.locator('.archive .frame.reached').count(), 1);
    assert.equal(await page.locator('.archive .legend').count(), 1);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await page.locator('.sheet .page .e').first().waitFor();
    assert.deepEqual(await game<string[]>(page, 'g.state().before'), [result.ending], 'the next game knows what came before');

    assert.deepEqual(errors, [], 'no console errors');
    assert.deepEqual(externalRequests, []);
    await context.close();
  });
}
