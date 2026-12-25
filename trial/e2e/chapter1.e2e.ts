// Chapter 1 played through by clicking, with fixed dice, and what must then
// be on the sheet: a voice's note, a file line, a check with its dice and its
// stamp, a door, a habit's word. And looking around a place, by the numbered
// marks on its picture and by the list under it.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { DESKTOP, PHONE, begin, clickPlay, firstChapter, fitsSideways, game, openGame, readOn, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

test('chapter 1, clicked through with fixed dice: voices, the file, a check and its stamp, a door, a habit', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=7');
  await begin(page);
  const first = await firstChapter(page);

  // What stood at the foot of the page on the way is noted as it appears, since choices do not stay on the page.
  await page.evaluate(() => {
    const offered = { door: 0, notNow: 0, tag: 0, checkLine: 0, struck: 0 };
    (window as unknown as { offered: typeof offered }).offered = offered;
    const look = (): void => {
      const door = document.querySelector('.sheet .choice.door');
      offered.door = Math.max(offered.door, document.querySelectorAll('.sheet .choice.door').length);
      offered.notNow = Math.max(offered.notNow, Array.from(document.querySelectorAll('.sheet .choice.door .not-now')).filter((n) => n.textContent === 'Not now.').length);
      offered.tag = Math.max(offered.tag, document.querySelectorAll('.sheet .choice .tag').length);
      offered.checkLine = Math.max(offered.checkLine, document.querySelectorAll('.sheet .choice .check-line').length);
      const label = door?.querySelector('.label');
      if (label && getComputedStyle(label).textDecorationLine.includes('line-through')) offered.struck = 1;
    };
    new MutationObserver(look).observe(document.querySelector('.sheet .foot') as Element, { childList: true, subtree: true });
    look();
  });
  const clicks = await clickPlay(page, 7, 2500, `g.state().chapter !== '${first}'`);
  const offered = await page.evaluate(() => (window as unknown as { offered: { door: number; notNow: number; tag: number; checkLine: number; struck: number } }).offered);
  assert.notEqual(await game<string>(page, 'g.state().chapter'), first, `the first chapter was played to its end (${clicks} clicks)`);

  // A voice: its name in capitals, its group's mark, and the note in deep violet italic.
  const voice = page.locator('.sheet .e-voice').first();
  assert.ok((await page.locator('.sheet .e-voice').count()) > 0, 'a voice has spoken');
  const voiceName = await voice.locator('.who').innerText();
  const names = await game<string[]>(page, 'Object.values(g.story.voices).map((v) => v.name.toUpperCase())');
  assert.ok(names.includes(voiceName.toUpperCase()), `the note is headed with a voice's name (${voiceName})`);
  assert.equal(await voice.locator('.emblem svg').count(), 1, "the group's mark is drawn beside the name");
  const voiceStyle = await voice.locator('p').evaluate((node) => ({ colour: getComputedStyle(node).color, style: getComputedStyle(node).fontStyle }));
  assert.deepEqual(voiceStyle, { colour: 'rgb(59, 52, 112)', style: 'italic' });

  // The file: typed, with the word FILE and a red tick; one line for each leaf.
  const leaves = await game<number>(page, 'g.state().file.length');
  assert.ok(leaves > 0, 'the file has leaves');
  const fileLines = page.locator('.sheet .e-file');
  assert.equal(await fileLines.count(), leaves, 'every leaf is a line on the sheet');
  assert.equal(await fileLines.first().locator('.file-word').innerText(), 'FILE');
  assert.equal(await fileLines.first().locator('.tick svg').count(), 1);
  assert.match(await fileLines.first().evaluate((node) => getComputedStyle(node).fontFamily), /Courier/);
  assert.equal(await page.locator('.sheet .e-file p').first().innerText(), `FILE ${await game<string>(page, 'g.state().file[0].text')}`);
  assert.match(await page.locator('.topbar .bar-leaves').innerText(), new RegExp(`^${leaves} LEA(F|VES)`, 'i'), 'the spine counts the leaves');

  // A check: the form's heading, two dice, two totals, the slanted stamp.
  const tally = await game<{ checksPassed: number; checksFailed: number }>(page, 'g.state().tally');
  const checks = page.locator('.sheet .e-check');
  assert.ok(tally.checksPassed + tally.checksFailed > 0, 'a check was rolled');
  assert.equal(await checks.count(), tally.checksPassed + tally.checksFailed, 'every roll is a strip on the sheet');
  assert.equal(await page.locator('.sheet .e-check.passed').count(), tally.checksPassed);
  const check = checks.first();
  assert.match(await check.locator('.check-head').innerText(), /^(APPLICATION|HEARING) · THE? ?[A-Z ]+ · (A Formality|Customary|Irregular|Unheard-of|Reserved to Higher Officials)$/);
  assert.equal(await check.locator('.die svg').count(), 2, "K.'s die and the Court's");
  assert.equal(await check.locator('.check-total').count(), 2, 'both totals');
  const stamps = await page.locator('.sheet .e-check .stamp').allInnerTexts();
  assert.ok(stamps.every((word) => ['GRANTED', 'REFUSED', 'ADJOURNED'].includes(word)), `the stamps are the three words (${[...new Set(stamps)].join(', ')})`);
  assert.equal(stamps.filter((word) => word === 'GRANTED').length, tally.checksPassed, 'GRANTED once for each check passed');
  const stamp = await check.locator('.stamp').evaluate((node) => ({ colour: getComputedStyle(node).color, turned: getComputedStyle(node).transform !== 'none' }));
  assert.deepEqual(stamp, { colour: 'rgb(163, 43, 30)', turned: true }, 'the stamp is red and struck at an angle');
  assert.match(await check.locator('.sr').innerText(), /K\. rolls \d and has -?\d+\. The Court rolls \d and has \d+\./, 'the check is told in words as well');

  // A door and a habit were offered on the way.
  assert.ok(offered.door > 0 && offered.notNow > 0 && offered.struck > 0, 'a door was offered: struck through, with "Not now."');
  assert.ok(offered.tag > 0, "a habit's word was offered in its box");
  assert.ok(offered.checkLine > 0, 'a check was offered with its typed line');
  assert.ok((await game<number>(page, 'Object.keys(g.state().doorsSeen).length')) > 0);

  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, [], 'no request leaves the local server');
  await context.close();
});

test('a choice is set out as the page says: the habit first in its box, the check with its line, the door struck through', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=3');
  await begin(page);
  await readOn(page);
  // The first choice of the script, as the engine offers it, against what stands at the foot of the page.
  const options = await game<{ label: string; tag?: string; door: boolean; check?: { chance: number; voice: string; final: boolean; locked: boolean } }[]>(page, 'g.view().options');
  const rows = page.locator('.sheet .choices .choice');
  assert.equal(await rows.count(), options.length);
  for (const [index, option] of options.entries()) {
    const row = rows.nth(index);
    assert.equal(await row.locator('.num').innerText(), `§${index + 1}`);
    assert.equal(await row.locator('.label').innerText(), option.label);
    assert.equal(await row.locator('.tag').count(), option.tag === undefined ? 0 : 1);
    if (option.tag !== undefined) {
      const name = await game<string>(page, `g.story.counters[${JSON.stringify(option.tag)}].name`);
      assert.equal((await row.locator('.tag').innerText()).toUpperCase(), name.toUpperCase());
    }
    assert.equal(await row.locator('.not-now').count(), option.door ? 1 : 0);
    assert.equal(await row.locator('.check-line').count(), option.check ? 1 : 0);
    if (option.check) {
      const line = await row.locator('.check-line').innerText();
      assert.match(line, new RegExp(`^(APPLICATION|HEARING) · .+ · .+ · (${option.check.locked ? 'adjourned' : `${Math.round(option.check.chance * 100)}%`})$`));
    }
  }
  // Choices come at the end of the page and are never pinned over it.
  const position = await rows.first().evaluate((node) => getComputedStyle(node.closest('.foot') as Element).position);
  assert.equal(position, 'static');
  assert.deepEqual(errors, []);
  await context.close();
});

for (const [name, options] of [
  ['a phone', PHONE],
  ['a wide screen', DESKTOP],
] as const) {
  test(`looking around a place on ${name}: the numbered marks on the picture, and the same things listed below`, async () => {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=5');
    await begin(page);
    await clickPlay(page, 5, 400, `g.view().mode === 'explore' && g.view().place.spots.length > 1`);
    await readOn(page);
    assert.equal(await game<string>(page, 'g.view().mode'), 'explore', 'K. is free to look around');

    const place = await game<{ name: string; about: string; spots: { key: string; label: string; anchor: string }[]; ways: { key: string; label: string }[] }>(page, 'g.view().place');
    const entries = [...place.spots.map((spot) => ({ ...spot, way: false })), ...place.ways.map((way) => ({ ...way, way: true }))];

    // The picture says what it shows, and stays open while he looks.
    assert.equal(await page.locator('.picture .plate').getAttribute('aria-label'), place.about, "the picture carries the place's description");
    assert.equal(await page.locator('.picture .plate').getAttribute('role'), 'img');
    assert.equal(await page.locator('.picture.folded').count(), 0, 'the picture is open');
    assert.equal(await page.locator('.picture .plate svg').count(), 1);

    // The list, numbered as the marks are.
    const rows = page.locator('.sheet .choices.around .choice');
    assert.equal(await rows.count(), entries.length);
    for (const [index, entry] of entries.entries()) {
      assert.equal(await rows.nth(index).locator('.num').innerText(), `§${index + 1}`);
      assert.equal(await rows.nth(index).locator('.label').innerText(), entry.label);
    }
    const anchors = await game<Record<string, unknown>>(page, 'g.view().place.spots.concat(g.view().place.ways).reduce((all, s) => ({ ...all, [s.anchor]: true }), {})');
    const marks = page.locator('.picture .mark');
    assert.ok((await marks.count()) > 0 && (await marks.count()) <= entries.length, 'the things that have a place in the picture are marked');
    assert.ok(Object.keys(anchors).length > 0);
    const labels = await marks.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    for (const label of labels) {
      const match = /^(\d+): (.+)$/.exec(label ?? '');
      assert.ok(match, `a mark is named by its number and its thing (${label})`);
      assert.equal(entries[Number(match[1]) - 1]?.label, match[2], 'the mark and the list agree');
    }
    // No mark lies on another, and every mark is inside the picture.
    const boxes = await marks.evaluateAll((nodes) => {
      const plate = (document.querySelector('.picture .plate') as HTMLElement).getBoundingClientRect();
      return nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, inside: r.left >= plate.left - 1 && r.right <= plate.right + 1 && r.top >= plate.top - 1 && r.bottom <= plate.bottom + 1 };
      });
    });
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.inside, 'a mark is inside the picture');
      assert.ok(a.w >= 43.5, 'a mark is a place for a thumb');
      for (const b of boxes.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 43, 'no two marks share a place');
    }

    // By a mark: a spot that leads somewhere.
    const spotLabel = labels.map((label) => /^(\d+): /.exec(label ?? '')).map((match) => Number(match?.[1])).find((n) => entries[n - 1]?.way === false);
    assert.ok(spotLabel !== undefined, 'at least one thing in the room is marked');
    const viaMark = entries[spotLabel - 1];
    assert.ok(viaMark);
    await page.locator(`.picture .mark[aria-label^="${spotLabel}: "]`).click();
    assert.equal(await game<boolean>(page, `g.state().fired[${JSON.stringify(viaMark.key)}] === true`), true, `the mark led to its thing (${viaMark.label})`);

    // And by the list: back to looking around, then the first thing listed that has not been used.
    await clickPlay(page, 11, 300, `g.view().mode === 'explore'`);
    await readOn(page);
    assert.equal(await game<string>(page, 'g.view().mode'), 'explore');
    const now = await game<{ spots: { key: string; usedBefore: boolean }[] }>(page, 'g.view().place');
    const pick = now.spots.findIndex((spot) => !spot.usedBefore);
    const index = pick >= 0 ? pick : 0;
    const target = now.spots[index];
    assert.ok(target);
    const firedBefore = await game<number>(page, 'g.state().tally.lines');
    await page.locator('.sheet .choices.around .choice').nth(index).click();
    assert.equal(await game<boolean>(page, `g.state().fired[${JSON.stringify(target.key)}] === true`), true, 'the paragraph led to its thing');
    assert.ok((await game<number>(page, 'g.state().tally.lines')) >= firedBefore);

    assert.ok(await fitsSideways(page));
    assert.deepEqual(errors, [], 'no console errors');
    await context.close();
  });
}
