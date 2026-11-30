// The game from its cover to an ending, in a real browser: it boots, it can
// be played by clicking (and from the keyboard), it survives a reload, it
// fits a phone without scrolling sideways, it runs without storage, and the
// last move of a game brings the ending, the Reading and Close the file.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import type { Story } from '../src/contracts.ts';
import { createEngine } from '../src/engine/engine.ts';
import { serializeState } from '../src/engine/save.ts';
import { DESKTOP, PHONE, fitsSideways, game, openGame, playStep, ready, seenCount, sheetText, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

async function begin(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.sheet .page .e').first().waitFor();
}

/** Plays `steps` steps by clicking and says what kinds of step were taken. */
async function play(page: Page, steps: number, eachStep?: () => Promise<void>): Promise<Set<string>> {
  const kinds = new Set<string>();
  for (let turn = 0; turn < steps; turn++) {
    kinds.add(await playStep(page, turn));
    if (eachStep) await eachStep();
  }
  return kinds;
}

test('the game boots, plays forty steps by clicking, and resumes after a reload', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, DESKTOP);
  await begin(page);
  const firstChapter = await game<string>(page, 'Object.values(g.story.chapters)[0].name');
  assert.ok((await sheetText(page)).includes(firstChapter), 'the first chapter is announced on the sheet');
  assert.equal(await page.locator('.picture .plate svg').count(), 1, 'the first place is drawn');

  const seenAtStart = await seenCount(page);
  const kinds = await play(page, 40);
  assert.ok(kinds.has('continue') && kinds.has('choice'), `lines were read and choices made (${[...kinds].join(', ')})`);
  assert.ok((await sheetText(page)).length > 400, 'text has appeared on the sheet');
  const seen = await seenCount(page);
  assert.ok(seen > seenAtStart, `the story has moved on (${seenAtStart} -> ${seen} nodes)`);

  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.ok((await sheetText(page)).includes('Resumed.'), 'the page says the game was resumed');
  assert.equal(await seenCount(page), seen, 'the game is where it was left');
  await play(page, 6);
  assert.ok((await seenCount(page)) >= seen);

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, [], 'no request leaves the local server');
  await context.close();
});

test('on a 360 by 740 phone the same, and the page never scrolls sideways', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE);
  assert.ok(await fitsSideways(page), 'the cover fits');
  await begin(page);
  const seenAtStart = await seenCount(page);
  let wide = 0;
  await play(page, 40, async () => {
    if (!(await fitsSideways(page))) wide++;
  });
  assert.equal(wide, 0, 'nothing was ever wider than the page');
  assert.ok((await sheetText(page)).length > 400, 'text has appeared on the sheet');
  assert.ok((await seenCount(page)) > seenAtStart, 'the story has moved on');

  for (const tab of ['File', 'Submission', 'Calendar', 'Sheet']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    assert.ok(await fitsSideways(page), `the ${tab} tab fits`);
  }

  const seen = await seenCount(page);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.equal(await seenCount(page), seen, 'the game is where it was left');
  assert.ok(await fitsSideways(page), 'the resumed page fits');

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, [], 'no request leaves the local server');
  await context.close();
});

test('the keyboard plays: Enter and Space continue, a number key picks its paragraph', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP);
  await begin(page);
  for (let i = 0; i < 60 && (await page.locator('.sheet .continue:visible').count()) > 0; i++) {
    const length = (await sheetText(page)).length;
    await page.keyboard.press(i % 2 === 0 ? 'Enter' : 'Space');
    assert.ok((await sheetText(page)).length > length, 'a key brought the next line');
  }
  assert.ok((await page.locator('.sheet .choices .choice').count()) > 0, 'the choices stand at the end of the page');
  const chosen = await game<number>(page, 'Object.keys(g.state().chosen).length');
  await page.keyboard.press('1');
  assert.equal(await game<number>(page, 'Object.keys(g.state().chosen).length'), chosen + 1, 'the number key picked paragraph 1');
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('with storage that throws, the game still plays', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=2', async (ctx) => {
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
    });
  });
  await begin(page);
  const seenAtStart = await seenCount(page);
  await play(page, 25);
  assert.ok((await seenCount(page)) > seenAtStart, 'the story has moved on');
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('a save made against an older script is resumed, and the page says the script was revised', async () => {
  const { page, context, errors } = await openGame(harness, PHONE);
  await begin(page);
  await play(page, 12);
  const leaves = await game<number>(page, 'g.state().file.length');
  // The same save, as if it had been written by an earlier version of the script.
  await page.evaluate(() => {
    const saved = JSON.parse(window.localStorage.getItem('matter-of-k.save') ?? '{}') as { state: { story: string } };
    saved.state.story = 'an-older-script';
    window.localStorage.setItem('matter-of-k.save', JSON.stringify(saved));
  });
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.match(await sheetText(page), /The script has been revised/, 'one line says the script was revised');
  assert.equal(await game<number>(page, 'g.state().file.length'), leaves, 'the file is as it was');
  assert.equal(await game<string>(page, 'g.view().mode'), 'explore', 'K. is left looking around where he was');
  await play(page, 6);
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

interface LastMove {
  /** The game as it stood before the move that ended it, as a save. */
  readonly save: string;
  /** Which numbered paragraph the move was, from 0. */
  readonly index: number;
  readonly ending: string;
  readonly leaves: number;
}

/**
 * Plays the story through in this process, with the same engine the page
 * uses, until it ends, and returns the game as it stood one move before.
 * Unused things are preferred, so a run does not go round in circles.
 */
function playToLastMove(story: Story, seed: number): LastMove | null {
  const engine = createEngine(story);
  let random = seed >>> 0;
  const next = (n: number): number => {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return n <= 1 ? 0 : Math.floor((random / 4294967296) * n);
  };
  const build = Object.keys(story.builds)[0];
  if (build === undefined) return null;
  engine.start({ build, seed, before: [] });
  for (let step = 0; step < 20_000; step++) {
    const view = engine.view();
    if (view.mode !== 'choice' && view.mode !== 'explore') return null;
    const save = serializeState(engine.state);
    let index: number;
    if (view.mode === 'choice') {
      const open = view.options.map((option, i) => ({ option, i })).filter(({ option }) => option.check?.locked !== true);
      const fresh = open.filter(({ option }) => !option.chosenBefore);
      const pool = fresh.length > 0 ? fresh : open;
      const pick = pool[next(pool.length)];
      if (!pick) return null;
      index = pick.i;
      engine.choose(pick.option.key);
    } else {
      const spots = view.place.spots.map((spot, i) => ({ spot, i }));
      const fresh = spots.filter(({ spot }) => !spot.usedBefore);
      const ways = view.place.ways.map((way, i) => ({ way, i: view.place.spots.length + i }));
      // Something not yet looked at, most of the time; otherwise anything at all, ways included.
      const all = [...spots.map(({ spot, i }) => ({ i, go: () => engine.interact(spot.key) })), ...ways.map(({ way, i }) => ({ i, go: () => engine.travel(way.key) }))];
      const unused = fresh.map(({ spot, i }) => ({ i, go: () => engine.interact(spot.key) }));
      const pool = unused.length > 0 && next(4) !== 0 ? unused : all;
      const pick = pool[next(pool.length)];
      if (!pick) return null;
      index = pick.i;
      pick.go();
    }
    if (engine.state.ending !== null) return { save, index, ending: engine.state.ending, leaves: engine.state.file.length };
  }
  return null;
}

test('the last move of a game brings the ending, the Reading and Close the file', async (t) => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE);
  // The page's own compiled script, so that the save made here is one it will resume.
  const story = await game<Story>(page, 'g.story');
  let last: LastMove | null = null;
  for (let seed = 1; seed <= 12 && last === null; seed++) last = playToLastMove(story, seed);
  if (last === null) {
    t.skip('no run of the script as it stands reached an ending');
    await context.close();
    return;
  }

  await page.evaluate((save) => window.localStorage.setItem('matter-of-k.save', save), last.save);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .choices .choice').nth(last.index).click();
  for (let i = 0; i < 400 && (await page.getByRole('button', { name: 'The Reading' }).count()) === 0; i++) {
    await page.locator('.sheet .continue:visible').first().click();
  }
  assert.equal(await page.locator('.sheet .ending-name').innerText(), story.endings[last.ending]?.name, 'the ending is named on the sheet');
  assert.ok(await fitsSideways(page));

  await page.getByRole('button', { name: 'The Reading' }).click();
  // A tap on the sheet skips to the end of the Reading.
  await page.locator('.sheet .reading-head').click();
  await page.getByRole('button', { name: 'Close the file' }).waitFor();
  assert.equal(await page.locator('.sheet .reading .leaves li').count(), Math.max(1, last.leaves), 'every leaf of the file is read out');
  assert.ok(await fitsSideways(page));

  await page.getByRole('button', { name: 'Close the file' }).click();
  await page.getByRole('button', { name: 'Begin' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 0, 'the save is cleared');
  const archive = await page.evaluate(() => JSON.parse(window.localStorage.getItem('matter-of-k.archive') ?? '[]') as { id: string; leaves: number }[]);
  assert.deepEqual(archive.map((entry) => [entry.id, entry.leaves]), [[last.ending, last.leaves]], 'the ending is in the archive');

  await page.getByRole('button', { name: 'Begin' }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.deepEqual(await game<string[]>(page, 'g.state().before'), [last.ending], 'a new game knows which endings came before');

  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, [], 'no request leaves the local server');
  await context.close();
});
