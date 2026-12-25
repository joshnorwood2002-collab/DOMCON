// The three tabs beside the sheet: the File (place a point; the accounts as
// stamps and never numbers; tallies; doors; every leaf), the Submission (take
// up an idea, rub it out; how much remains) and the Calendar (twelve leaves;
// what he has to see to; use something from his pockets).

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import { DESKTOP, DOOR_KEYS, PHONE, begin, doctorAndResume, fastPace, fitsSideways, game, openGame, readOn, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

/**
 * Definitions from the script as the interface shows them: their names and
 * descriptions printed for the protagonist (the script writes "{he}" and
 * "{his}"; the page says "he" and "his"). `list` is an expression over g.
 */
function printed(list: string): string {
  return `(${list}).map((d) => ({ ...d, ...Object.fromEntries(['name', 'about', 'prompt', 'result', 'date'].filter((k) => typeof d[k] === 'string').map((k) => [k, g.engine.tell(d[k])])) }))`;
}

async function tab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
}

test('the File tab: the stage, the voices and a point to place, what a rating is made of', async () => {
  const { page, context, errors, externalRequests } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  await doctorAndResume(page, `state.points = 2;`);

  // A red dot on the tab says something waits there; its name says what.
  const fileTab = page.getByRole('tab', { name: /^File/ });
  assert.equal(await fileTab.getAttribute('aria-label'), 'File: a point to place');
  assert.equal(await fileTab.locator('.tab-mark').isVisible(), true);
  await fileTab.click();
  assert.equal(await page.locator('.picture').isVisible(), false, 'on a phone the picture makes way for the tab');

  const leaves = await game<number>(page, 'g.state().file.length');
  assert.equal(await page.locator('.panel-file .file-count').innerText(), `${leaves} ${leaves === 1 ? 'leaf' : 'leaves'}.`);
  assert.equal(await page.locator('.panel-file .stage-row.present').textContent(), 'Arrest (the present stage)');
  assert.equal(await page.locator('.panel-file .stage-row').count(), 5, 'five stages, those to come left blank');
  assert.equal(await page.locator('.panel-file .panel-note').innerText(), 'TWO POINTS TO PLACE.');

  // Three groups, each with its mark, its name and what it is; twelve voices with pips and their `about`.
  const groups = await game<{ id: string; name: string; about: string }[]>(page, printed('Object.values(g.story.groups)'));
  const voices = await game<{ id: string; name: string; about: string; group: string; locked: boolean }[]>(page, printed('Object.values(g.story.voices)'));
  assert.equal(await page.locator('.panel-file .voices').count(), groups.length);
  for (const [index, group] of groups.entries()) {
    const box = page.locator('.panel-file .voices').nth(index);
    assert.equal((await box.locator('.panel-title .group-name').innerText()).toUpperCase(), group.name.toUpperCase());
    // The group's score, when the game has one for it.
    const score = await game<number | null>(page, `g.state().scores[${JSON.stringify(group.id)}] ?? null`);
    if (score === null) assert.equal(await box.locator('.panel-title .group-score').count(), 0);
    else assert.equal((await box.locator('.panel-title .group-score').innerText()).toUpperCase(), `SCORE ${score}`);
    assert.equal(await box.locator('.panel-title .emblem svg').count(), 1, "the group's mark");
    assert.equal(await box.locator('.voice-row').count(), voices.filter((voice) => voice.group === group.id).length);
  }
  for (const voice of voices) {
    const row = page.locator(`.voice-row[data-voice="${voice.id}"]`);
    const rating = await game<number>(page, `g.engine.rating(${JSON.stringify(voice.id)})`);
    assert.equal(await row.locator('.pip.on').count(), Math.max(0, rating), `${voice.name} shows its rating as pips`);
    assert.equal(await row.locator('.voice-about').innerText(), voice.about);
    assert.equal(await row.locator('.place-point').count(), voice.locked ? 0 : 1, `${voice.name}: a point can${voice.locked ? 'not' : ''} be placed`);
  }

  // What a rating is made of, on demand.
  const ledger = voices.find((voice) => !voice.locked) as { id: string; name: string };
  const row = page.locator(`.voice-row[data-voice="${ledger.id}"]`);
  const toggle = row.locator('.made-toggle');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await row.locator('.made').count(), 0);
  await toggle.click();
  assert.equal(await row.locator('.made-toggle').getAttribute('aria-expanded'), 'true');
  const parts = await game<{ reason: string; n: number }[]>(page, `g.engine.ratingParts(${JSON.stringify(ledger.id)})`);
  assert.equal(await row.locator('.made li').count(), parts.length + 2, 'every part, the sum, and how far the voice can be taught');
  const ceiling = await game<number>(page, `g.engine.ceiling(${JSON.stringify(ledger.id)})`);
  assert.match(await row.locator('.made .made-ceiling').innerText(), new RegExp(`^${ceiling}\\s*As far as it can be taught$`), 'the last line says how far');
  assert.match(await row.locator('.made li').first().innerText(), new RegExp(`^${parts[0]?.n}\\s*By itself$`));
  assert.match(await row.locator('.made-sum').innerText(), /As it stands$/);

  // Placing a point.
  const before = await game<number>(page, `g.state().ratings[${JSON.stringify(ledger.id)}]`);
  const pips = await row.locator('.pip.on').count();
  await row.locator('.place-point').click();
  assert.equal(await game<number>(page, `g.state().ratings[${JSON.stringify(ledger.id)}]`), before + 1, 'the voice has the point');
  assert.equal(await game<number>(page, 'g.state().points'), 1);
  assert.equal(await page.locator(`.voice-row[data-voice="${ledger.id}"] .pip.on`).count(), pips + 1, 'and one more pip');
  assert.equal(await page.locator('.panel-file .panel-note').innerText(), 'A POINT TO PLACE.');
  assert.equal(await page.locator(`.voice-row[data-voice="${ledger.id}"] .made`).count(), 1, 'what was open stays open');
  // The second point: on the same voice while it can still be taught; at its ceiling the row says so, and the point goes elsewhere.
  if (before + 1 < ceiling) {
    await page.locator(`.voice-row[data-voice="${ledger.id}"] .place-point`).click();
  } else {
    assert.equal(await page.locator(`.voice-row[data-voice="${ledger.id}"] .place-point`).count(), 0, 'a voice at its ceiling offers no button');
    assert.equal(await page.locator(`.voice-row[data-voice="${ledger.id}"] .voice-closed`).innerText(), 'As far as this voice can be taught.');
    await page.locator('.panel-file .place-point').first().click();
  }
  assert.equal(await game<number>(page, 'g.state().points'), 0);
  assert.equal(await page.locator('.panel-file .place-point').count(), 0, 'with no point left there is nothing to place');
  assert.equal(await page.locator('.panel-file .panel-note').count(), 0);
  assert.equal(await page.getByRole('tab', { name: /^File/ }).getAttribute('aria-label'), 'File');
  // It was saved.
  assert.equal(await page.evaluate((id) => (JSON.parse(window.localStorage.getItem('matter-of-k.save') ?? '{}') as { state: { ratings: Record<string, number> } }).state.ratings[id], ledger.id), Math.min(before + 2, ceiling));

  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  assert.deepEqual(externalRequests, []);
  await context.close();
});

test('the File tab: the three accounts as facing columns of stamps and never numbers, the tallies, the doors, every leaf', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  await doctorAndResume(
    page,
    `
    state.counters = { ...state.counters, protest: 4, deference: 1, the_case: 0, the_life: 3, use: 7, regard: 2, rank: 7, helper: 0, haste: 5, oration: 12, as_required: 1 };
    const doors = ${DOOR_KEYS};
    state.doorsSeen = {}; state.doorsTried = {};
    doors.slice(0, 5).forEach((key, i) => { state.doorsSeen[key] = true; if (i < 2) state.doorsTried[key] = true; });
    const chapters = Object.keys(story.chapters);
    state.file = [];
    for (let i = 0; i < 14; i++) state.file.push({ text: 'Leaf number ' + (i + 1) + ' was entered.', chapter: chapters[i < 6 ? 0 : 1] });
  `,
  );
  await tab(page, 'File');

  // The accounts are the story's counters of kind 'conduct', in pairs, in the order they are declared.
  const conduct = await game<{ id: string; name: string }[]>(page, printed(`Object.values(g.story.counters).filter((c) => c.kind === 'conduct')`));
  assert.equal(conduct.length, 6);
  const accounts = page.locator('.panel-file .account');
  assert.equal(await accounts.count(), 3);
  for (let pair = 0; pair < 3; pair++) {
    const left = conduct[pair * 2] as { id: string; name: string };
    const right = conduct[pair * 2 + 1] as { id: string; name: string };
    const account = accounts.nth(pair);
    assert.equal(await account.getAttribute('aria-label'), `${left.name} and ${right.name}`);
    for (const [side, counter] of [['left', left], ['right', right]] as const) {
      const column = account.locator(`.account-${side}`);
      const n = await game<number>(page, `g.state().counters[${JSON.stringify(counter.id)}] ?? 0`);
      assert.equal((await column.locator('.account-name').innerText()).toUpperCase(), counter.name.toUpperCase());
      assert.equal(await column.locator('.small-stamp svg').count(), n, `${counter.name}: one stamp for each entry`);
    }
    // Facing: the two columns stand side by side with a line between them.
    const boxes = await account.locator('.account-side').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right, top: r.top })));
    assert.ok(Math.abs((boxes[0]?.top ?? 0) - (boxes[1]?.top ?? 1)) < 1 && Math.abs((boxes[0]?.right ?? 0) - (boxes[1]?.left ?? 1)) < 2, 'the columns face each other');
  }
  assert.equal(await page.locator('.panel-file .accounts').evaluate((node) => /\d/.test((node as HTMLElement).innerText)), false, 'no number is shown in the accounts');
  assert.match(await accounts.first().locator('.account-left .sr').innerText(), /four stamps/, 'a screen reader is told how many, in words');

  // The habit tallies: five strokes to a bundle.
  const habits = await game<{ id: string; name: string; about: string }[]>(page, printed(`Object.values(g.story.counters).filter((c) => c.kind === 'habit')`));
  assert.equal(await page.locator('.panel-file .tally-row').count(), habits.length);
  for (const habit of habits) {
    const row = page.locator(`.tally-row[data-counter="${habit.id}"]`);
    const n = await game<number>(page, `g.state().counters[${JSON.stringify(habit.id)}] ?? 0`);
    assert.equal(await row.locator('.tally-bundle').count(), Math.ceil(n / 5), `${habit.name}: ${n} is ${Math.ceil(n / 5)} bundles`);
    assert.equal(await row.locator('.tally-none').count(), n === 0 ? 1 : 0);
    assert.equal(await row.locator('.task-about').innerText(), habit.about);
  }
  // A bundle of five is four strokes and one across them; the last bundle of twelve has two strokes.
  assert.equal(await page.locator('.tally-row[data-counter="rank"] .tally-bundle').first().locator('path').count(), 5);
  assert.equal(await page.locator('.tally-row[data-counter="oration"] .tally-bundle').last().locator('path').count(), 2);

  // Doors offered and doors tried.
  assert.equal(await page.locator('.panel-file .doors-line').innerText(), 'Doors offered: five. Doors tried: two.');
  assert.equal(await page.locator('.panel-file .door-mark').count(), 5);
  assert.equal(await page.locator('.panel-file .door-mark.tried').count(), 2);

  // Every leaf of the file so far, typed, numbered straight through, under its chapter.
  const items = page.locator('.panel-file .leaf-groups .leaves li');
  assert.equal(await items.count(), 14);
  assert.equal(await items.nth(8).innerText(), 'Leaf number 9 was entered.');
  assert.match(await items.first().evaluate((node) => getComputedStyle(node).fontFamily), /Courier/);
  assert.match(await items.nth(8).evaluate((node) => getComputedStyle(node, '::before').content), /counter\(leaf\)/);
  assert.equal(await page.locator('.panel-file .leaf-chapter').count(), 2, 'the leaves are kept under their chapters');
  // Fourteen leaves: the second stage.
  assert.equal(await page.locator('.panel-file .stage-row.present').textContent(), 'Examination (the present stage)');

  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('the Submission tab: the document, pencil and ink, slips to take up, and what remains to be written', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  await doctorAndResume(
    page,
    `
    const ideas = Object.keys(story.ideas);
    state.ideas = {};
    state.ideas[ideas[0]] = { status: 'held' };
    state.ideas[ideas[1]] = { status: 'mulling' };
    state.ideas[ideas[2]] = { status: 'mulling' };
    state.ideas[ideas[3]] = { status: 'offered' };
    state.ideas[ideas[4]] = { status: 'offered' };
  `,
  );
  const ideas = await game<{ id: string; name: string; prompt: string; result: string }[]>(page, printed('Object.values(g.story.ideas)'));
  const [inked, pencilA, , offeredA, offeredB] = ideas as [(typeof ideas)[0], (typeof ideas)[0], (typeof ideas)[0], (typeof ideas)[0], (typeof ideas)[0]];
  assert.equal(await page.getByRole('tab', { name: /^Submission/ }).getAttribute('aria-label'), 'Submission: an idea to take up');
  await tab(page, 'Submission');

  // Ink is typed; pencil is violet italic, with what it is costing.
  const ink = page.locator(`.document .paragraph.inked[data-idea="${inked.id}"]`);
  assert.equal(await ink.locator('p').innerText(), inked.result);
  assert.match(await ink.locator('p').evaluate((node) => getComputedStyle(node).fontFamily), /Courier/);
  const pencil = page.locator(`.document .paragraph.pencilled[data-idea="${pencilA.id}"]`);
  assert.equal(await pencil.locator('.pencil-text').innerText(), pencilA.prompt);
  assert.deepEqual(await pencil.locator('.pencil-text').evaluate((node) => ({ colour: getComputedStyle(node).color, style: getComputedStyle(node).fontStyle })), { colour: 'rgb(59, 52, 112)', style: 'italic' });
  assert.match(await pencil.locator('.paragraph-cost').first().innerText(), /^While it stays in pencil(:| it costs nothing)/);
  assert.equal(await page.locator('.document .doc-remains').innerText(), 'One half remains to be written.');
  assert.equal(await page.locator('.pencil-places').innerText(), 'In pencil: two of three places.');

  // The slips at the foot, below the document.
  const slips = page.locator('.slips-foot .slip');
  assert.equal(await slips.count(), 2);
  const order = await page.evaluate(() => (document.querySelector('.document') as Element).compareDocumentPosition(document.querySelector('.slips-foot') as Element) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(order > 0, 'the slips come after the document');
  assert.equal(await slips.first().locator('.pencil-text').innerText(), offeredA.prompt);

  // Take up: one of the three pencil places is free.
  await page.locator(`.slip[data-idea="${offeredA.id}"] .take-up`).click();
  assert.equal(await game<string>(page, `g.state().ideas[${JSON.stringify(offeredA.id)}].status`), 'mulling');
  assert.equal(await page.locator(`.document .paragraph.pencilled[data-idea="${offeredA.id}"]`).count(), 1, 'the paragraph is in the document now, in pencil');
  assert.equal(await page.locator('.pencil-places').innerText(), 'In pencil: three of three places.');
  // No place is free: the remaining slip has no Take up.
  assert.equal(await page.locator('.take-up').count(), 0);
  assert.match(await page.locator(`.slip[data-idea="${offeredB.id}"]`).innerText(), /No pencil place is free\./);
  assert.equal(await page.getByRole('tab', { name: /^Submission/ }).getAttribute('aria-label'), 'Submission');

  // Rub one out: it goes back among the slips, and Take up returns.
  await page.locator(`.paragraph.pencilled[data-idea="${pencilA.id}"] .rub-out`).click();
  assert.equal(await game<string>(page, `g.state().ideas[${JSON.stringify(pencilA.id)}].status`), 'offered');
  assert.equal(await page.locator('.take-up').count(), 2);
  assert.equal(await page.locator(`.paragraph.inked[data-idea="${inked.id}"] button`).count(), 0, 'ink cannot be withdrawn');

  // The line that halves: a half, a quarter, an eighth, and never nothing.
  for (const [n, words] of [[0, 'All of it remains to be written.'], [2, 'One quarter remains to be written.'], [3, 'One eighth remains to be written.'], [9, 'One part in 512 remains to be written.']] as const) {
    await tab(page, 'Sheet');
    await doctorAndResume(page, `state.ideas = {}; Object.keys(story.ideas).slice(0, ${n}).forEach((id) => { state.ideas[id] = { status: 'held' }; });`);
    await tab(page, 'Submission');
    assert.equal(await page.locator('.document .doc-remains').innerText(), words);
    assert.equal(await page.locator('.document .paragraph.inked').count(), n);
  }

  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('the Calendar tab: twelve leaves with those gone torn off, what he has to see to, and his pockets with Use', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  await doctorAndResume(
    page,
    `
    const usable = Object.values(story.items).find((item) => item.use && item.use.some((fx) => fx.fx === 'heal'));
    const plain = Object.values(story.items).find((item) => !item.use);
    state.items = {}; state.items[usable.id] = 2; state.items[plain.id] = 1;
    const heals = usable.use.find((fx) => fx.fx === 'heal');
    state.meters[heals.meter] = 2;
    const tasks = Object.keys(story.tasks);
    state.tasks = {}; state.tasks[tasks[0]] = 'done'; state.tasks[tasks[1]] = 'open';
    state.chapter = Object.values(story.chapters).find((chapter) => chapter.month === 5).id;
  `,
  );
  await tab(page, 'Calendar');

  // Twelve leaves: four gone, the fifth marked, seven to come.
  assert.equal(await page.locator('.cal-leaf').count(), 12);
  assert.equal(await page.locator('.cal-leaf.gone').count(), 4);
  assert.equal(await page.locator('.cal-leaf.present').count(), 1);
  assert.equal(await page.locator('.cal-leaf.present').getAttribute('data-month'), '5');
  assert.equal(await page.locator('.cal-leaf.to-come').count(), 7);
  assert.equal(await page.locator('.cal-leaf.gone .sr').first().innerText(), 'Month one: torn off.');
  assert.equal(await page.locator('.cal-leaf.present .sr').innerText(), 'Month five: the present month.');
  const chapter = await game<{ name: string; date: string }>(page, `${printed('[g.story.chapters[g.state().chapter]]')}[0]`);
  assert.equal(await page.locator('.cal-line').innerText(), `Month 5 of twelve. ${chapter.name}: ${chapter.date}.`);

  // Open and done.
  const tasks = await game<{ name: string; about: string }[]>(page, printed('Object.values(g.story.tasks)'));
  assert.equal(await page.locator('.task-list:not(.done) .task-name').innerText(), tasks[1]?.name);
  assert.equal(await page.locator('.task-list:not(.done) .task-about').innerText(), tasks[1]?.about);
  assert.equal(await page.locator('.task-list.done .task-name').innerText(), tasks[0]?.name);
  assert.match(await page.locator('.task-list.done .task-name').evaluate((node) => getComputedStyle(node).textDecorationLine), /line-through/);

  // Pockets: the thing with a use has Use; the other has not.
  const usable = await game<{ id: string; name: string; meter: string }>(page, `(() => { const item = Object.values(g.story.items).find((i) => i.use && i.use.some((fx) => fx.fx === 'heal')); return { id: item.id, name: g.engine.tell(item.name), meter: item.use.find((fx) => fx.fx === 'heal').meter }; })()`);
  assert.equal(await page.locator('.pocket-list li').count(), 2);
  assert.equal(await page.locator(`.pocket-list li[data-item="${usable.id}"] .task-name`).innerText(), `${usable.name} (two)`);
  assert.equal(await page.locator('.pocket-list .use-item').count(), 1);

  const meter = await game<number>(page, `g.state().meters[${JSON.stringify(usable.meter)}]`);
  await page.locator(`.pocket-list li[data-item="${usable.id}"] .use-item`).click();
  assert.equal(await game<number>(page, `g.state().items[${JSON.stringify(usable.id)}]`), 1, 'one of them is used up');
  assert.ok((await game<number>(page, `g.state().meters[${JSON.stringify(usable.meter)}]`)) > meter, 'and it did what it does');
  // Using a thing is a move: the page goes back to the sheet and says what happened.
  assert.equal(await page.getByRole('tab', { name: /^Sheet/ }).getAttribute('aria-selected'), 'true');
  await readOn(page);
  assert.match(await page.locator('.sheet .page').innerText(), new RegExp(`Gone: ${usable.name}`));
  assert.match(await page.locator('.topbar .meter').first().getAttribute('aria-label') ?? '', /: \d of \d/);

  assert.ok(await fitsSideways(page));
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('on a wide screen the tabs stand above the sheet, and a tab keeps the picture beside it', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  for (const name of ['File', 'Submission', 'Calendar']) {
    await tab(page, name);
    const selected = page.getByRole('tab', { selected: true });
    assert.match((await selected.innerText()).trim(), new RegExp(`^${name}$`, 'i'));
    const panel = page.getByRole('tabpanel');
    assert.equal(await panel.count(), 1, 'one panel is showing');
    assert.equal(await panel.getAttribute('aria-labelledby'), await selected.getAttribute('id'));
    assert.equal(await page.locator('.picture').isVisible(), true);
    assert.ok(await fitsSideways(page));
  }
  assert.deepEqual(errors, []);
  await context.close();
});
