// Settings, from the cover and from the bar: the size of the text in four
// steps, the pace, sound, less motion (also when the device asks); all of it
// kept across a reload. And "Actual acquittal: destroy the file", which asks
// twice within the page and then leaves nothing.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import { MARTA, PHONE, begin, beginThroughForm, botPlay, clickPlay, fitsSideways, game, openForm, openGame, readOn, ready, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

function kept(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(() => JSON.parse(window.localStorage.getItem('matter-of-k.settings') ?? 'null') as Record<string, unknown> | null);
}

test('settings from the cover: four sizes of text, the pace, sound and less motion, all kept across a reload', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=1');
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  assert.equal(await dialog.count(), 1);

  // As it comes: the usual size, a line at a time, sound on, motion as the device has it.
  assert.equal(await dialog.getByRole('radio', { name: 'Usual' }).isChecked(), true);
  assert.equal(await dialog.getByRole('radio', { name: 'A line at a time' }).isChecked(), true);
  assert.equal(await dialog.getByRole('checkbox', { name: 'Sound' }).isChecked(), true);
  assert.equal(await dialog.getByRole('checkbox', { name: 'Less motion' }).isChecked(), false);
  assert.deepEqual(await dialog.getByRole('radio').evaluateAll((nodes) => nodes.map((node) => (node.closest('label') as HTMLElement).innerText.trim())), ['Small', 'Usual', 'Large', 'Larger', 'A line at a time', 'Everything up to the next choice']);

  // Four steps of size, each larger than the last, each applied at once.
  const sizes: number[] = [];
  for (const [name, step] of [['Small', '-1'], ['Usual', '0'], ['Large', '1'], ['Larger', '2']] as const) {
    await dialog.getByRole('radio', { name, exact: true }).check();
    assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), step);
    sizes.push(await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)));
    assert.ok(await fitsSideways(page), `${name} text fits the phone`);
  }
  assert.ok((sizes[0] ?? 0) < (sizes[1] ?? 0) && (sizes[1] ?? 0) < (sizes[2] ?? 0) && (sizes[2] ?? 0) < (sizes[3] ?? 0), `each step is larger (${sizes.join(', ')})`);
  assert.ok((sizes[0] ?? 0) >= 14, 'the smallest is still a size for reading');

  await dialog.getByRole('radio', { name: 'Large', exact: true }).check();
  await dialog.getByRole('radio', { name: 'Everything up to the next choice' }).check();
  await dialog.getByRole('checkbox', { name: 'Less motion' }).check();
  assert.equal(await page.evaluate(() => document.documentElement.dataset['motion']), 'less');
  const volume = dialog.getByRole('slider', { name: 'Volume' });
  await volume.fill('35');
  await dialog.getByRole('checkbox', { name: 'Sound' }).uncheck();
  assert.equal(await volume.isDisabled(), true, 'with the sound off there is no volume to set');

  assert.deepEqual(await kept(page), { textSize: 1, pace: 'all', reducedMotion: true, musicVolume: 0.35 * 0.875, effectsVolume: 0.35, soundOn: false });
  await dialog.getByRole('button', { name: 'Done' }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);

  // After a reload they are as they were left: on the page, and in the dialog.
  await page.reload();
  await ready(page);
  assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), '1');
  assert.equal(await page.evaluate(() => document.documentElement.dataset['motion']), 'less');
  await page.getByRole('button', { name: 'Settings' }).click();
  assert.equal(await dialog.getByRole('radio', { name: 'Large', exact: true }).isChecked(), true);
  assert.equal(await dialog.getByRole('radio', { name: 'Everything up to the next choice' }).isChecked(), true);
  assert.equal(await dialog.getByRole('checkbox', { name: 'Less motion' }).isChecked(), true);
  assert.equal(await dialog.getByRole('checkbox', { name: 'Sound' }).isChecked(), false);
  assert.equal(await dialog.getByRole('slider', { name: 'Volume' }).inputValue(), '35');
  await dialog.getByRole('button', { name: 'Done' }).click();

  // And they do what they say. Pace: everything up to the next choice, with no Continue between.
  await begin(page);
  // (A chapter's card is the one thing that always waits for its tap.)
  assert.equal(await page.locator('.sheet .page .e').last().evaluate((node) => node.classList.contains('e-chapter')), true, "the chapter's card waits");
  await page.locator('.sheet .continue:visible').click();
  assert.equal(await page.locator('.sheet .continue:visible').count(), 0, 'after it nothing waits to be continued');
  assert.equal(await page.locator('.sheet .page .e').count() > 3, true, 'the whole opening is on the page');
  assert.equal(await page.locator('.sheet .choices .choice').count() > 0, true, 'down to the first choice');
  assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.sheet .page') as Element).fontSize)) > 17.5, true, 'in the larger type');
  // Less motion: a stamp is simply there, at once, and no die turns.
  await botPlay(page, 1, 400, 'g.state().tally.checksPassed + g.state().tally.checksFailed > 0');
  const still = await page.evaluate(() => {
    const names = (selector: string): string[] => Array.from(document.querySelectorAll(selector)).map((node) => getComputedStyle(node).animationName);
    return { stamp: names('.sheet .e-check .stamp'), dice: names('.sheet .e-check .die'), entries: names('.sheet .page .e').slice(-3) };
  });
  assert.ok(still.stamp.length > 0, 'a check has been stamped');
  assert.deepEqual([...new Set([...still.stamp, ...still.dice, ...still.entries])], ['none'], 'nothing on the sheet moves');

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test('settings from the bar, in the middle of a game: applied at once to the page behind, and the notebook can be shut', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=2');
  await begin(page);
  assert.equal(await page.locator('.sheet .continue:visible').count(), 1, 'a line at a time to begin with');
  await page.locator('.topbar').getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const before = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.sheet .page') as Element).fontSize));
  await dialog.getByRole('radio', { name: 'Larger', exact: true }).check();
  assert.ok((await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.sheet .page') as Element).fontSize))) > before, 'the page behind is larger at once');
  await dialog.getByRole('radio', { name: 'Everything up to the next choice' }).check();
  await dialog.getByRole('button', { name: 'Done' }).click();
  // What was waiting line by line comes all together at the next tap.
  await page.locator('.sheet .continue:visible').click();
  if ((await page.locator('.sheet .continue:visible').count()) > 0) await page.locator('.sheet .continue:visible').click();
  await page.locator('.sheet .choices .choice').first().waitFor();
  assert.equal(await page.locator('.sheet .continue:visible').count(), 0);

  // With the larger type nothing runs off the phone, on the sheet or on any tab.
  assert.ok(await fitsSideways(page));
  for (const name of ['File', 'Submission', 'Calendar', 'Sheet']) {
    await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
    assert.ok(await fitsSideways(page), `${name} fits with the larger type`);
  }

  // Shut the notebook: back to the cover, the game kept.
  const state = await game<string>(page, 'JSON.stringify(g.state().chosen)');
  await page.locator('.topbar').getByRole('button', { name: 'Settings' }).click();
  await dialog.getByRole('button', { name: 'Shut the notebook' }).click();
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.equal(await game<string>(page, 'JSON.stringify(g.state().chosen)'), state);
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('less motion is honoured when the device asks for it, whatever the setting says', async () => {
  const { page, context, errors } = await openGame(harness, { ...PHONE, reducedMotion: 'reduce' }, 'e2e&seed=3');
  await page.getByRole('button', { name: 'Settings' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Less motion' }).isChecked(), false, 'the setting itself is off');
  assert.match(await page.locator('.settings').innerText(), /This device already asks for less motion/);
  await page.getByRole('button', { name: 'Done' }).click();
  await begin(page);
  await clickPlay(page, 3, 600, 'g.state().tally.checksPassed + g.state().tally.checksFailed > 0');
  await readOn(page);
  const moving = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('.game *, .game'));
    return all.filter((node) => getComputedStyle(node).animationName !== 'none' || parseFloat(getComputedStyle(node).transitionDuration) > 0.01).map((node) => (node as HTMLElement).className);
  });
  assert.deepEqual(moving, [], 'nothing in the game moves or eases');
  assert.ok((await page.locator('.sheet .e-check .stamp').count()) > 0, 'and a stamp has been struck');
  assert.ok(Number(await page.locator('.sheet .e-check .stamp').first().evaluate((node) => getComputedStyle(node).opacity)) > 0.8, 'the stamp is there in full');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Actual acquittal: destroy the file asks twice within the page, and then nothing remains', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=4');
  let nativeDialogs = 0;
  page.on('dialog', (dialog) => {
    nativeDialogs++;
    void dialog.dismiss();
  });
  // Something of everything to destroy: a game in progress, settings, an ending in the archive, and somebody
  // entered on the form, whom the form would remember. (The game is begun through the form for that reason: begun
  // through the test hook, as it used to be here, nobody is remembered and there was nothing of that to destroy.)
  await page.evaluate(() => window.localStorage.setItem('matter-of-k.archive', JSON.stringify([{ id: 'like_a_dog', date: '2026-03-02', leaves: 41 }])));
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Large', exact: true }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await beginThroughForm(page, MARTA);
  await clickPlay(page, 4, 12, 'false');
  const slots = (): Promise<(string | null)[]> => page.evaluate(() => ['matter-of-k.save', 'matter-of-k.settings', 'matter-of-k.archive', 'matter-of-k.accused'].map((slot) => window.localStorage.getItem(slot)));
  assert.ok((await slots()).every((value) => value !== null), 'a save, settings, an archive and a remembered accused exist');
  assert.match((await slots())[3] ?? '', /"forename":"Marta"/, 'the accused remembered is the one who was entered');

  await page.locator('.topbar').getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  const destroy = dialog.getByRole('button', { name: 'Actual acquittal: destroy the file' });

  // The first asking; and leaving it does nothing.
  await destroy.click();
  // The warning names everything that goes, the accused the form remembers among it.
  assert.equal(await dialog.getByRole('alert').innerText(), 'In an actual acquittal the file is destroyed: the game in progress, the settings, the archive of endings reached, and the accused last entered. Nothing remains.');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leave it', 'the safe answer has the focus');
  await dialog.getByRole('button', { name: 'Leave it' }).click();
  assert.equal(await destroy.count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Actual acquittal: destroy the file');
  assert.ok((await slots()).every((value) => value !== null));

  // The first asking, then the second; leaving at the second does nothing either.
  await destroy.click();
  await dialog.getByRole('button', { name: 'Destroy the file', exact: true }).click();
  assert.equal(await dialog.getByRole('alert').innerText(), 'Asked a second time, as is required. It cannot be undone.');
  assert.ok((await slots()).every((value) => value !== null), 'asked twice, and nothing has been destroyed yet');
  await dialog.getByRole('button', { name: 'Leave it' }).click();
  assert.ok((await slots()).every((value) => value !== null));

  // Escape at the second asking shuts the dialog and destroys nothing.
  await destroy.click();
  await dialog.getByRole('button', { name: 'Destroy the file', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.ok((await slots()).every((value) => value !== null));

  // And in earnest.
  await page.locator('.topbar').getByRole('button', { name: 'Settings' }).click();
  await destroy.click();
  await dialog.getByRole('button', { name: 'Destroy the file', exact: true }).click();
  await dialog.getByRole('button', { name: 'Yes: destroy it' }).click();

  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
  assert.deepEqual(await slots(), [null, null, null, null], 'the save, the settings, the archive and the remembered accused are gone');
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), '0', 'the text is the usual size again');
  await page.getByRole('button', { name: 'Archive' }).click();
  assert.equal(await page.locator('.archive .frame.reached').count(), 0);
  assert.equal(await page.locator('.archive .legend').count(), 0);
  await page.getByRole('button', { name: 'Back' }).click();
  assert.equal(nativeDialogs, 0, 'the browser was never asked to ask');

  // Still gone after a reload.
  await page.reload();
  await ready(page);
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0);
  assert.deepEqual(await slots(), [null, null, null, null]);

  // And the form of a new game no longer arrives with her on it: the office enters somebody of its own.
  await openForm(page);
  const entered = await page.getByRole('textbox', { name: 'Forename' }).inputValue();
  assert.notEqual(entered, 'Marta', 'the accused who was remembered is forgotten');
  assert.ok(entered.length > 0, 'and the office has entered somebody in her place');

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, []);
  await context.close();
});
