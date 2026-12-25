// A whole game, played by clicking at random under a fixed seed until it
// ends: the ending's name under the last picture, the Reading typed leaf by
// leaf (and skippable), the three accounts, Close the file; then the Archive,
// with the ending in its frame, the last frame (actual acquittal) empty, and
// one legend for each game completed. The script has six endings, so the
// Archive has seven frames.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LEGENDS } from '../src/ui/archive.ts';
import { DESKTOP, PHONE, begin, botPlay, fastPace, fitsSideways, game, openGame, readOn, ready, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

test('a game played at random to its ending: the last picture, the Reading leaf by leaf, the accounts, Close the file, the Archive and its legend', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=11', fastPace);
  // Before any game: an empty frame for each of the six endings and one more, and no legend.
  await page.getByRole('button', { name: 'Archive' }).click();
  const endings = await game<{ id: string; name: string; about: string }[]>(page, 'Object.values(g.story.endings)');
  assert.equal(endings.length, 6);
  assert.deepEqual(endings.map((e) => e.id), ['like_a_dog', 'not_fetched', 'advocates_client', 'apparent_acquittal', 'protraction', 'taken_on']);
  assert.equal(await page.locator('.archive .frame').count(), endings.length + 1);
  assert.equal(await page.locator('.archive .frame.reached').count(), 0);
  assert.equal(await page.locator('.archive .legend').count(), 0);
  assert.equal(await page.locator('.archive .acquittal-none').innerText(), 'It is known only from legends. None has been told yet.');
  await page.getByRole('button', { name: 'Back' }).click();

  await begin(page);
  const played = await botPlay(page, 11, 9000);
  assert.ok(played.ending !== null, `the game ended (${played.steps} clicks)`);
  assert.ok((played.saw['voice'] ?? 0) > 0 && (played.saw['file'] ?? 0) > 0 && (played.saw['check'] ?? 0) > 0, 'voices, file lines and checks were seen on the way');
  await readOn(page);
  const ending = endings.find((e) => e.id === played.ending) as { id: string; name: string; about: string };
  const leaves = await game<{ text: string }[]>(page, 'g.state().file');
  assert.ok(leaves.length > 0);
  // The caption as the Archive is to keep it: printed for the accused of this game.
  const told = await game<string>(page, `g.engine.tell(${JSON.stringify(ending.about)}, g.state().who)`);

  // The ending is named under the last picture, which is open, and nothing else can be done.
  assert.equal(await page.locator('.sheet .ending-name').innerText(), ending.name);
  assert.equal(await page.locator('.picture.folded').count(), 0, 'the last picture is open');
  assert.equal(await page.locator('.picture .plate svg').count(), 1);
  assert.equal(await page.locator('.sheet .choices').count(), 0);
  assert.equal(await game<string>(page, 'g.view().mode'), 'ended');

  // The Reading: typed out, a leaf at a time. (Less motion is switched off for this, so that it types.)
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: 'Less motion' }).uncheck();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'The Reading' }).click();
  await page.locator('.sheet .reading .leaves li').first().waitFor();
  const early = await page.evaluate(() => ({ items: document.querySelectorAll('.sheet .reading .leaves li').length, text: (document.querySelector('.sheet .reading .leaves li') as HTMLElement).textContent ?? '' }));
  assert.ok(early.items < leaves.length || leaves.length === 1, 'the leaves do not arrive all at once');
  assert.ok((leaves[0]?.text ?? '').startsWith(early.text), 'the first leaf is being typed out letter by letter');
  await page.waitForFunction((n) => document.querySelectorAll('.sheet .reading .leaves li').length >= Math.min(3, n), leaves.length);
  assert.equal(await page.getByRole('button', { name: 'Close the file' }).count(), 0, 'the file cannot be closed while it is being read');
  // It can be skipped.
  await page.getByRole('button', { name: 'Skip the typing' }).click();
  await page.getByRole('button', { name: 'Close the file' }).waitFor();
  assert.deepEqual(await page.locator('.sheet .reading .leaves li').allInnerTexts(), leaves.map((leaf) => leaf.text), 'every leaf of the file was read out, in order');
  assert.match(await page.locator('.sheet .reading .leaves').evaluate((node) => getComputedStyle(node).fontFamily), /Courier/);

  // Then the three accounts, as columns of stamps, and then Close the file.
  const accounts = page.locator('.sheet .end-accounts .account');
  assert.equal(await accounts.count(), 3);
  const counters = await game<Record<string, number>>(page, 'g.state().counters');
  for (const id of ['protest', 'deference', 'the_case', 'the_life', 'use', 'regard']) {
    assert.equal(await page.locator(`.sheet .end-accounts [data-counter="${id}"] .small-stamp`).count(), Math.min(60, counters[id] ?? 0), `${id} has a stamp for each entry`);
  }
  assert.equal(await page.locator('.sheet .end-accounts .accounts').evaluate((node) => /\d/.test((node as HTMLElement).innerText)), false, 'never numbers');
  const order = await page.evaluate(() => {
    const reading = document.querySelector('.sheet .reading') as Element;
    const accountsBox = document.querySelector('.sheet .end-accounts') as Element;
    const close = document.querySelector('.sheet .close-file') as Element;
    const after = (a: Element, b: Element): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    return after(reading, accountsBox) && after(accountsBox, close);
  });
  assert.ok(order, 'the Reading, then the accounts, then Close the file');
  assert.ok(await fitsSideways(page));

  await page.getByRole('button', { name: 'Close the file' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0, 'there is nothing left to resume');

  // The Archive: the ending in its frame, the last frame empty, and one legend.
  await page.getByRole('button', { name: 'Archive' }).click();
  assert.equal(await page.locator('.archive .frame').count(), endings.length + 1);
  const reached = page.locator('.archive .frame.reached');
  assert.equal(await reached.count(), 1);
  assert.equal(await reached.locator('.frame-name').innerText(), ending.name);
  assert.equal(await reached.locator('.frame-about').innerText(), told, 'the caption as it was printed for the accused of that game');
  assert.doesNotMatch(told, /[{}]/);
  const today = new Date();
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  assert.match(await reached.locator('.frame-when').first().innerText(), new RegExp(`^\\d{1,2} (${months[today.getUTCMonth()]}|${months[(today.getUTCMonth() + 11) % 12]}|${months[(today.getUTCMonth() + 1) % 12]}) \\d{4}\\. ${leaves.length} lea(f|ves)\\.$`), 'the date, and the leaves');
  // The frame stands where the script lists the ending.
  assert.equal(await page.locator('.archive .frame').nth(endings.indexOf(ending)).locator('.frame-name').innerText(), ending.name);
  const last = page.locator('.archive .frame').nth(endings.length);
  assert.equal((await last.locator('.frame-plate').innerText()).toUpperCase(), 'ACTUAL ACQUITTAL');
  assert.equal(await last.locator('.frame-mat').evaluate((node) => (node as HTMLElement).innerText.trim()), 'This frame is empty.', 'the last frame has nothing in it but those words for a screen reader');
  assert.deepEqual(await page.locator('.archive .legend').allInnerTexts(), [LEGENDS[0]], 'one game completed, one legend');
  assert.ok(await fitsSideways(page));
  await page.getByRole('button', { name: 'Back' }).click();

  // It is kept: after a reload the Archive still has it.
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Archive' }).click();
  assert.equal(await page.locator('.archive .frame.reached .frame-name').innerText(), ending.name);
  assert.equal(await page.locator('.archive .legend').count(), 1);

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, [], 'no request leaves the local server');
  await context.close();
});

test('the legends accumulate, one for each game completed, in their order, and there are six', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP, 'e2e&seed=1');
  const ids = await game<string[]>(page, 'Object.keys(g.story.endings)');
  assert.equal(LEGENDS.length, 6);
  assert.match(LEGENDS[0] ?? '', /^It is told that in the time of the old judges/);
  assert.match(LEGENDS[5] ?? '', /acquitted six times in six ways, each acquittal being required to cancel the one before\.$/);
  for (const completed of [1, 2, 3, 4, 5, 6, 9]) {
    await page.evaluate(
      ([n, endingIds]) => {
        const entries = Array.from({ length: n as number }, (_, i) => ({ id: (endingIds as string[])[i % 2] as string, date: `2026-0${(i % 9) + 1}-1${i % 9}`, leaves: 30 + i }));
        window.localStorage.setItem('matter-of-k.archive', JSON.stringify(entries));
      },
      [completed, ids] as const,
    );
    await page.getByRole('button', { name: 'Archive' }).click();
    assert.deepEqual(await page.locator('.archive .legend').allInnerTexts(), LEGENDS.slice(0, Math.min(6, completed)), `${completed} completed`);
    assert.equal(await page.locator('.archive .frame').count(), ids.length + 1);
    assert.equal(await page.locator('.archive .frame.reached').count(), Math.min(2, completed), 'an ending reached twice still has one frame');
    assert.equal(await page.locator('.archive .frame.acquittal-frame.empty').count(), 1, 'the frame of actual acquittal is always empty');
    if (completed >= 3) assert.match(await page.locator('.archive .frame.reached').first().innerText(), /Reached (two|three|four|five) times\./);
    assert.ok(await fitsSideways(page));
    await page.getByRole('button', { name: 'Back' }).click();
  }
  // An archive that has been tampered with does no harm.
  await page.evaluate(() => window.localStorage.setItem('matter-of-k.archive', '[{"id":"<b>no</b>","date":3,"leaves":"x"}, 7, {"id":"no_such_ending","date":"never","leaves":-4}]'));
  await page.getByRole('button', { name: 'Archive' }).click();
  assert.equal(await page.locator('.archive .frame.reached').count(), 0);
  assert.equal(await page.locator('.archive .frame').count(), ids.length + 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('with less motion asked for, the Reading is on the page at once and nothing is typed', async () => {
  const { page, context, errors } = await openGame(harness, { ...PHONE, reducedMotion: 'reduce' }, 'e2e&seed=12', fastPace);
  await begin(page);
  const played = await botPlay(page, 12, 9000);
  assert.ok(played.ending !== null);
  await readOn(page);
  const leaves = await game<number>(page, 'g.state().file.length');
  await page.getByRole('button', { name: 'The Reading' }).click();
  assert.equal(await page.locator('.sheet .reading .leaves li').count(), Math.max(1, leaves), 'every leaf at once');
  assert.equal(await page.getByRole('button', { name: 'Close the file' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Skip the typing' }).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();
});
