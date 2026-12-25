// The accused is whoever the player made. The script is written about Josef
// K. in braces; nothing on the screen may show a brace, and while somebody
// else is played nothing may say "K." or "Josef". Played by clicking, as
// Marta M. (Fräulein, she) and as Robin T. (Doktor, they), on a phone and on
// a wide page, with every tab, the picture's marks and Settings looked into
// along the way; and once as the story's own protagonist, who is still K.

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContextOptions, Page } from 'playwright';
import {
  ARTIFACTS,
  DESKTOP,
  MARTA,
  PHONE,
  ROBIN,
  begin,
  beginAs,
  botPlay,
  controlProblems,
  fastPace,
  fillParticulars,
  fitsSideways,
  game,
  headsDrawn,
  nextLeaf,
  openForm,
  openGame,
  openTheFile,
  pickHead,
  playStep,
  readOn,
  reloadAndResume,
  startHarness,
  type Accused,
  type Harness,
} from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

const STEPS = 160;
const GAME_NAME = /In the Matter of K\./g;

/** Everything the page says: what is seen, what is in the document, and what the attributes that are read out hold. */
function allWords(page: Page): Promise<{ seen: string; written: string; attributes: string[] }> {
  return page.evaluate(() => {
    const attributes: string[] = [];
    for (const node of document.querySelectorAll('[aria-label], [title], [alt], [placeholder]')) {
      for (const name of ['aria-label', 'title', 'alt', 'placeholder']) {
        const value = node.getAttribute(name);
        if (value !== null) attributes.push(`${name}="${value}"`);
      }
    }
    for (const title of document.querySelectorAll('svg title, svg desc')) attributes.push(`svg text "${title.textContent ?? ''}"`);
    const app = document.getElementById('app') ?? document.body;
    return { seen: document.body.innerText, written: app.textContent ?? '', attributes };
  });
}

/** The words around a find, for the message of a failed assertion. */
function around(text: string, at: number): string {
  return JSON.stringify(text.slice(Math.max(0, at - 60), at + 60));
}

/** No brace anywhere; and, for somebody who is not Josef K., no "K." and no "Josef" (the name of the game apart). */
async function assertWords(page: Page, where: string, other: boolean): Promise<void> {
  const { seen, written, attributes } = await allWords(page);
  for (const [name, text] of [
    ['what is seen', seen],
    ['what is in the document', written],
  ] as const) {
    const brace = text.search(/[{}]/);
    assert.equal(brace, -1, `${where}: a brace in ${name}: ${brace < 0 ? '' : around(text, brace)}`);
  }
  for (const attribute of attributes) assert.doesNotMatch(attribute, /[{}]/, `${where}: a brace in an attribute`);
  if (!other) return;
  const texts = [seen, written, ...attributes].map((text) => text.replace(GAME_NAME, ''));
  for (const text of texts) {
    // "K." standing by itself: not the end of "THE BANK." or of "Block."
    const letter = text.search(/(^|[^A-Za-zÀ-ÿ])K\./);
    assert.equal(letter, -1, `${where}: "K." is said of somebody who is not K.: ${letter < 0 ? '' : around(text, letter)}`);
    const josef = text.search(/Josef/i);
    assert.equal(josef, -1, `${where}: "Josef" is said of somebody else: ${josef < 0 ? '' : around(text, josef)}`);
  }
}

/** The protagonist's words as the script would have them printed. */
interface Words {
  name: string;
  letter: string;
  addressed: string;
  habits: string;
  pockets: string;
  first: string;
}

const AS_MARTA: Words = {
  name: 'Marta M.',
  letter: 'M.',
  addressed: 'Fräulein M.',
  habits: 'Her habits',
  pockets: 'In her pockets',
  first: 'Somebody must have slandered Marta M., because one morning, without her having done anything wrong, she was arrested.',
};
const AS_ROBIN: Words = {
  name: 'Robin T.',
  letter: 'T.',
  addressed: 'Doktor T.',
  habits: 'Their habits',
  pockets: 'In their pockets',
  first: 'Somebody must have slandered Robin T., because one morning, without their having done anything wrong, T. was arrested.',
};
const AS_JOSEF: Words = {
  name: 'Josef K.',
  letter: 'K.',
  addressed: 'Herr K.',
  habits: 'His habits',
  pockets: 'In his pockets',
  first: 'Somebody must have slandered Josef K., because one morning, without his having done anything wrong, he was arrested.',
};

async function tab(page: Page, name: string): Promise<void> {
  await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
}

/** Titles of sections as they are read, whatever the stylesheet does to their letters. */
async function sectionTitles(page: Page): Promise<string[]> {
  return page.locator('.view-panel .panel-title').evaluateAll((nodes) => nodes.map((node) => (node.textContent ?? '').trim()));
}

/** Opens every tab, the picture's marks and Settings, and checks what each says. Returns how many dice were seen thrown. */
async function lookEverywhere(page: Page, words: Words, where: string, other: boolean, laidOut = false): Promise<number> {
  // The sheet, with the picture's marks when there are any, and whatever dice have been thrown.
  await assertWords(page, `${where}, the sheet`, other);
  assert.equal(await fitsSideways(page), true, `${where}: the sheet does not scroll sideways`);
  const marks = await page.locator('.picture .mark').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label') ?? ''));
  for (const mark of marks) assert.match(mark, /^\d+: [^{}]+$/, `${where}: a mark on the picture is named`);
  const sides = await page.locator('.sheet .e-check .check-side:first-child .check-who').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''));
  for (const side of sides) assert.equal(side, words.letter, `${where}: the accused's side of the dice`);
  const spoken = await page.locator('.sheet .e-check > .sr').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''));
  for (const line of spoken) assert.ok(line.includes(` ${words.letter} rolls `), `${where}: the roll is read out with the accused's letter (${line})`);
  // The accused's own words. Their first line of a run is headed with the letter and has their card beside it; a
  // line that follows another of theirs has neither. (The letter used to be found as a child of the line itself:
  // it now stands beside the card, in the body of the line, as a speaker's name does.)
  const ownLines = await page.locator('.sheet .e-k').evaluateAll((nodes) =>
    nodes.map((node) => ({
      again: node.classList.contains('again'),
      letters: Array.from(node.querySelectorAll('.who')).map((who) => who.textContent ?? ''),
      cards: Array.from(node.querySelectorAll('button.card')).map((card) => `${card.classList.contains('card-self') ? 'self' : 'other'}: ${card.getAttribute('aria-label') ?? ''}`),
    })),
  );
  for (const line of ownLines) {
    assert.deepEqual(line.letters, line.again ? [] : [words.letter], `${where}: the accused's own words are headed with the letter`);
    assert.deepEqual(line.cards, line.again ? [] : [`self: ${words.name}, the accused: show the portrait`], `${where}: and have the accused's card beside them, named`);
  }
  const list = page.locator('.sheet .choices:not(.around)');
  if ((await list.count()) > 0) assert.equal(await list.first().getAttribute('aria-label'), `What ${words.letter} may do`);

  // The File: the accused as the file has them, and the voices.
  await tab(page, 'File');
  const head = page.locator('.panel-file .accused-head');
  assert.equal(await head.locator('.accused-name').innerText(), words.name, `${where}: the File names the accused`);
  assert.equal(await head.locator('.accused-addressed').innerText(), words.addressed, `${where}: and says how they are addressed`);
  const card = head.locator('button.card');
  assert.equal(await card.getAttribute('aria-label'), `${words.name}, the accused: show the portrait`);
  assert.equal(
    await card.evaluate((node) => {
      const use = node.querySelector('use');
      const drawing = use ? document.getElementById((use.getAttribute('href') ?? '').slice(1)) : null;
      const box = node.getBoundingClientRect();
      return drawing !== null && drawing.querySelectorAll('path, circle, ellipse, rect, polygon, line, image').length > 0 && box.width >= 44 && box.height >= 44;
    }),
    true,
    `${where}: with a portrait that is drawn, and large enough to press`,
  );
  assert.equal(await page.locator('.panel-file .stage-row.present').count(), 1, `${where}: and the stage of the proceedings`);
  assert.ok((await sectionTitles(page)).includes(words.habits), `${where}: "${words.habits}" (${(await sectionTitles(page)).join(' | ')})`);
  const rows = await page.locator('.panel-file .voice-row .voice-top .sr').evaluateAll((nodes) => nodes.map((node) => node.textContent ?? ''));
  assert.ok(rows.length > 0);
  for (const row of rows) assert.match(row, /^[^{}]+, \d+(; can be taught to \d+|; taught as far as it can be)?\.$/, `${where}: a voice says where it stands and how far it can be taught`);
  await assertWords(page, `${where}, the File`, other);
  assert.equal(await fitsSideways(page), true, `${where}: the File does not scroll sideways`);
  // Every voice laid out in its parts: the reasons are names from the script.
  if (laidOut) {
    for (const toggle of await page.locator('.panel-file .made-toggle').all()) await toggle.click();
    await assertWords(page, `${where}, the File with every rating laid out`, other);
    assert.equal(await fitsSideways(page), true);
    for (const toggle of await page.locator('.panel-file .made-toggle').all()) await toggle.click();
  }

  await tab(page, 'Submission');
  await assertWords(page, `${where}, the Submission`, other);
  assert.equal(await fitsSideways(page), true, `${where}: the Submission does not scroll sideways`);

  await tab(page, 'Calendar');
  assert.ok((await sectionTitles(page)).includes(words.pockets), `${where}: "${words.pockets}" (${(await sectionTitles(page)).join(' | ')})`);
  await assertWords(page, `${where}, the Calendar`, other);
  assert.equal(await fitsSideways(page), true, `${where}: the Calendar does not scroll sideways`);

  await tab(page, 'Sheet');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.locator('.dialog-done').waitFor();
  await assertWords(page, `${where}, Settings`, other);
  assert.equal(await fitsSideways(page), true, `${where}: Settings does not scroll sideways`);
  await page.locator('.dialog-done').click();
  await page.locator('.dialog-done').waitFor({ state: 'detached' });
  return sides.length;
}

async function playAs(accused: Accused | null, words: Words, options: BrowserContextOptions, size: string): Promise<void> {
  const { page, context, errors, externalRequests } = await openGame(harness, options, 'e2e&seed=1', fastPace);
  if (accused) await beginAs(page, accused);
  else await begin(page);
  const who = `${words.name}, ${size}`;
  const other = accused !== null;

  // The chapter's leaf waits for its tap; the first line of the game comes after it.
  for (let taps = 0; taps < 5 && (await page.locator('.sheet .page .e-narr').count()) === 0; taps++) await page.locator('.sheet .continue:visible').first().click();
  assert.equal(await page.locator('.sheet .page .e-narr').first().innerText(), words.first, 'the first line of the game');

  let dice = 0;
  let steps = 0;
  for (; steps < STEPS; steps++) {
    if (steps % 10 === 0) dice = Math.max(dice, await lookEverywhere(page, words, `${who}, step ${steps}`, other, steps % 50 === 0));
    if ((await playStep(page, steps)) === 'nothing') break;
  }
  dice = Math.max(dice, await lookEverywhere(page, words, `${who}, the last step (${steps})`, other));
  const ended = await game<boolean>(page, 'g.state().ending !== null');
  assert.ok(steps >= 150 || ended, `${who}: at least 150 steps were played, or the game ended (${steps})`);
  assert.ok(dice > 0, `${who}: dice were thrown on the way`);

  assert.deepEqual(errors, []);
  assert.deepEqual(externalRequests, []);
  await context.close();
}

test('Marta M. on a phone: her words everywhere, no brace, no "K."', async () => {
  await playAs(MARTA, AS_MARTA, PHONE, 'phone');
});

test('Marta M. on a wide page: her words everywhere, no brace, no "K."', async () => {
  await playAs(MARTA, AS_MARTA, DESKTOP, 'wide');
});

test('Robin T. on a phone: their words everywhere, the letter where "he" would stand', async () => {
  await playAs(ROBIN, AS_ROBIN, PHONE, 'phone');
});

test('Robin T. on a wide page: their words everywhere, the letter where "he" would stand', async () => {
  await playAs(ROBIN, AS_ROBIN, DESKTOP, 'wide');
});

test("the story's own protagonist is still Josef K.: \"K.\" on the dice, \"His habits\", \"In his pockets\"", async () => {
  await playAs(null, AS_JOSEF, PHONE, 'phone');
});

test('a whole game as Robin T., played at random to its ending: no brace and no "K." in any chapter, in the Reading or in the accounts', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=11', fastPace);
  await beginAs(page, ROBIN);
  let random = 11;
  let clicks = 0;
  let ending: string | null = null;
  const chapters = new Set<string>();
  for (let leg = 0; leg < 300 && ending === null; leg++) {
    const played = await botPlay(page, random, 30);
    random += 7919;
    clicks += played.steps;
    ending = played.ending;
    chapters.add(await game<string>(page, 'String(g.state().chapter)'));
    await lookEverywhere(page, AS_ROBIN, `Robin T., a whole game, ${clicks} clicks`, true, true);
  }
  assert.ok(ending !== null, `the game ended (${clicks} clicks)`);
  assert.ok(chapters.size > 3, `more than three chapters were looked into (${[...chapters].join(', ')})`);
  await readOn(page);
  assert.equal(await page.locator('.sheet .ending-name').innerText(), await game<string>(page, `g.engine.tell(g.story.endings[${JSON.stringify(ending)}].name)`));
  await page.getByRole('button', { name: 'The Reading' }).click();
  await page.getByRole('button', { name: 'Close the file' }).waitFor();
  await assertWords(page, 'Robin T., the Reading and the accounts', true);
  assert.equal(await fitsSideways(page), true);
  assert.deepEqual(errors, []);
  await context.close();
});

// ---------------------------------------------------------------- the accused's portrait on the sheet

/** Whether this build was made without the owner's drawings, as the public one is. */
const WITHOUT = Boolean(process.env['TRIAL_NO_DRAWINGS']);
const SHOTS = path.join(ARTIFACTS, 'shots');

/**
 * On a phone there is no strap beside the page, and the accused's portrait
 * used to be nowhere on the sheet: it was reached only through the File. Now
 * their own words have their card beside them, as anybody's who speaks. The
 * form is gone through as a player goes through it, once with a head drawn by
 * the office and, in a build that holds the sketchbook, once with one of its
 * heads; on a phone, and on a wide page as well. Pictures are taken for
 * looking at.
 */
for (const head of ['office', 'sketchbook'] as const) {
  for (const [size, options] of [
    ['phone', PHONE],
    ['desktop', DESKTOP],
  ] as const) {
    test(`on a ${size === 'phone' ? 'phone' : 'wide page'} the accused's own words have their card beside them, a head ${head === 'office' ? 'drawn by the office' : 'from the sketchbook'}: named, large enough to press, and shown large when pressed`, async (t) => {
      if (head === 'sketchbook' && WITHOUT) {
        t.skip('this build has no sketchbook');
        return;
      }
      const { page, context, errors, externalRequests } = await openGame(harness, { ...options, reducedMotion: 'reduce' }, 'e2e&seed=1', fastPace);
      await openForm(page);
      await fillParticulars(page, MARTA);
      await nextLeaf(page);
      await headsDrawn(page);
      if (head === 'office') await pickHead(page, 3);
      else {
        assert.ok((await page.locator('.heads-drawn .head-card').count()) > 0, 'a build with the drawings offers the sketchbook');
        await page.getByRole('radio', { name: 'Sketchbook head 1', exact: true }).check();
      }
      if ((await page.getByRole('button', { name: 'Next', exact: true }).count()) > 0) await nextLeaf(page);
      await openTheFile(page);
      const drawing = await game<string | null>(page, 'g.state().who.appearance.drawing');
      if (head === 'office') assert.equal(drawing, null, 'the head is one drawn by the office');
      else assert.match(drawing ?? '', /^face_/, 'the head is one of the sketchbook');

      // Until the accused has said or done something, and the page is waiting again.
      for (let turn = 0; turn < 80 && (await page.locator('.sheet .e-k').count()) === 0; turn++) await playStep(page, turn);
      await readOn(page);
      const line = page.locator('.sheet .e-k:not(.again)').last();
      assert.equal(await line.count(), 1, 'the accused has said or done something');
      const card = line.locator('button.card.card-self');
      assert.equal(await card.count(), 1, 'their own words have their card');
      assert.equal(await card.getAttribute('aria-label'), 'Marta M., the accused: show the portrait', 'named for a screen reader');
      assert.equal(await line.locator('.who').textContent(), 'M.', 'with the letter over the words, as before');
      await card.scrollIntoViewIfNeeded();

      const seen = await line.evaluate((entry) => {
        const button = entry.querySelector('button.card') as HTMLElement;
        const words = entry.querySelector('p') as HTMLElement;
        const letter = entry.querySelector('.who') as HTMLElement;
        const sheet = (entry.closest('.sheet') as HTMLElement).getBoundingClientRect();
        const b = button.getBoundingClientRect();
        const w = words.getBoundingClientRect();
        const l = letter.getBoundingClientRect();
        const use = button.querySelector('use');
        const kept = use ? document.getElementById((use.getAttribute('href') ?? '').slice(1)) : null;
        // The line of another speaker who has a card, to compare with.
        const other = document.querySelector('.sheet .e-said.has-card:not(.again)');
        const o = other?.querySelector('button.card')?.getBoundingClientRect();
        const ow = other?.querySelector('p')?.getBoundingClientRect();
        return {
          width: b.width,
          height: b.height,
          insideSheet: b.left >= sheet.left - 0.5 && b.right <= sheet.right + 0.5 && w.right <= sheet.right + 0.5,
          wordsBesideCard: w.left >= b.right && l.left >= b.right,
          letterLevelWithCard: l.top >= b.top - 4 && l.bottom <= b.bottom + 4,
          href: use?.getAttribute('href') ?? '',
          strokes: kept ? kept.querySelectorAll('path, circle, ellipse, rect, polygon, line').length : 0,
          images: kept ? kept.querySelectorAll('image').length : 0,
          likeAnother: o && ow ? Math.abs(o.width - b.width) < 0.5 && Math.abs(o.height - b.height) < 0.5 && Math.abs(o.left - b.left) < 0.5 && Math.abs(ow.left - w.left) < 0.5 : null,
        };
      });
      assert.ok(seen.width >= 44 && seen.height >= 44, `the card is large enough to press (${seen.width} by ${seen.height})`);
      assert.ok(seen.insideSheet, 'the card and the words are on the page');
      assert.ok(seen.wordsBesideCard && seen.letterLevelWithCard, 'the letter and the words stand beside the card');
      assert.equal(seen.href, '#self-portrait', 'the card shows the portrait kept of the accused');
      if (head === 'office') assert.ok(seen.strokes > 10 && seen.images === 0, `a head drawn by the office, in pen (${seen.strokes} strokes, ${seen.images} drawings)`);
      else assert.equal(seen.images, 1, 'the sketchbook head, as it was drawn');
      // Where somebody else with a card has spoken, the two cards are the same size and stand in the same place.
      if (seen.likeAnother !== null) assert.equal(seen.likeAnother, true, 'the card is set as any speaker’s is');
      assert.equal(await fitsSideways(page), true, 'nothing scrolls sideways');
      assert.deepEqual(await controlProblems(page, size === 'phone' ? 44 : 24), [], 'no control lies on another or is too small');
      // The File's card is of the same portrait.
      await tab(page, 'File');
      assert.equal(await page.locator('.panel-file .accused-head button.card use').getAttribute('href'), '#self-portrait');
      await tab(page, 'Sheet');

      await mkdir(SHOTS, { recursive: true });
      const tag = `${head}-${size}-${WITHOUT ? 'without' : 'with'}`;
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `own-card-${tag}.png`) });

      // Pressed, it shows the portrait large, as anybody's card does; put back, the focus is on the card again.
      const small = (await card.boundingBox())?.width ?? 0;
      await card.click();
      const large = page.getByRole('dialog', { name: 'Portrait: Marta M., the accused' });
      await large.waitFor();
      assert.equal(await large.locator('.card-large use').getAttribute('href'), '#self-portrait');
      assert.ok(((await large.locator('.card-large').boundingBox())?.width ?? 0) >= small * 3, 'the portrait is shown large');
      assert.equal(await large.locator('.lightbox-name').textContent(), 'Marta M.');
      assert.equal(await large.locator('.lightbox-role').textContent(), 'The accused');
      assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Put it back');
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `own-card-large-${tag}.png`) });
      await large.getByRole('button', { name: 'Put it back' }).click();
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Marta M., the accused: show the portrait', 'the focus is back on the card');

      // A reload and Resume: the sheet is written out again, and the card with it.
      await reloadAndResume(page);
      assert.ok((await page.locator('.sheet .e-k:not(.again) button.card.card-self').count()) > 0, 'resumed, the card is on the sheet again');
      assert.equal(await page.locator('.sheet .e-k:not(.again) button.card.card-self use').first().getAttribute('href'), '#self-portrait');

      assert.deepEqual(errors, []);
      assert.deepEqual(externalRequests, []);
      await context.close();
    });
  }
}

test('a disposition of the accused’s own: scores on the groups, the signature marked in words, and a ceiling that says so', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  const groups = await game<string[]>(page, 'Object.keys(g.story.groups)');
  const creation = await game<{ points: number; lowest: number; highest: number } | null>(page, 'g.story.creation');
  assert.ok(creation && groups.length > 0, 'the script lets an accused be made');
  // The points laid out from the first group on, as full as the rules let each be.
  const scores: Record<string, number> = {};
  let left = creation.points - groups.length * creation.lowest;
  for (const group of groups) {
    const more = Math.min(left, creation.highest - creation.lowest);
    scores[group] = creation.lowest + more;
    left -= more;
  }
  const lowGroup = groups.reduce((a, b) => ((scores[a] ?? 0) <= (scores[b] ?? 0) ? a : b));
  const signature = await game<string>(page, `Object.values(g.story.voices).find((v) => !v.locked && v.group !== ${JSON.stringify(lowGroup)}).id`);
  await beginAs(page, { ...MARTA, disposition: { scores, signature } });
  // Points enough to take a voice to its ceiling and find it shut.
  const low = await game<{ id: string; name: string }>(page, `(() => { const v = Object.values(g.story.voices).find((v) => !v.locked && v.group === ${JSON.stringify(lowGroup)}); return { id: v.id, name: g.engine.tell(v.name) }; })()`);
  const ceiling = await game<number>(page, `g.engine.ceiling(${JSON.stringify(low.id)})`);
  const base = await game<number>(page, `g.state().ratings[${JSON.stringify(low.id)}]`);
  await page.evaluate((n) => {
    const g = window.__matterOfK;
    if (g) (g.state() as { points: number }).points = n;
  }, ceiling - base + 1);

  await tab(page, 'File');
  for (const [index, group] of groups.entries()) {
    assert.equal(await page.locator('.panel-file .voices').nth(index).locator('.group-score').innerText(), `SCORE ${scores[group]}`.toUpperCase(), 'each group shows its score');
  }
  const marked = page.locator('.panel-file .voice-row.signature');
  assert.equal(await marked.count(), 1);
  assert.equal(await marked.getAttribute('data-voice'), signature);
  assert.match(await marked.locator('.voice-signature').innerText(), /^the signature voice\.$/i, 'the signature voice is marked in words');

  const row = page.locator(`.voice-row[data-voice="${low.id}"]`);
  assert.equal(await row.locator('.voice-top .sr').textContent(), `${low.name}, ${await game<number>(page, `g.engine.rating(${JSON.stringify(low.id)})`)}; can be taught to ${ceiling}.`);
  assert.equal(await row.locator('.pip').count(), Math.max(ceiling, await game<number>(page, `g.engine.rating(${JSON.stringify(low.id)})`)), 'pips are drawn as far as the voice can be taught, and no further');
  for (let placed = base; placed < ceiling; placed++) await page.locator(`.voice-row[data-voice="${low.id}"] .place-point`).click();
  assert.equal(await game<number>(page, `g.state().ratings[${JSON.stringify(low.id)}]`), ceiling);
  assert.equal(await game<number>(page, 'g.state().points'), 1, 'a point is still waiting');
  const shut = page.locator(`.voice-row[data-voice="${low.id}"]`);
  assert.equal(await shut.locator('.place-point').count(), 0, 'at its ceiling the voice offers no button');
  assert.equal(await shut.locator('.voice-closed').innerText(), 'As far as this voice can be taught.');
  assert.match((await shut.locator('.voice-top .sr').textContent()) ?? '', /; taught as far as it can be\.$/);
  assert.equal(await fitsSideways(page), true);

  // A game from an old save has no scores: nothing is shown for them, and nothing breaks.
  await page.evaluate(() => {
    const g = window.__matterOfK;
    if (!g) return;
    const state = g.state() as unknown as { scores: Record<string, number>; signature: string | null };
    for (const key of Object.keys(state.scores)) delete state.scores[key];
    state.signature = null;
  });
  await tab(page, 'Calendar');
  await tab(page, 'File');
  assert.equal(await page.locator('.panel-file .group-score').count(), 0);
  assert.equal(await page.locator('.panel-file .voice-signature').count(), 0);
  assert.equal(await page.locator('.panel-file .voice-row').count() > 0, true);
  assert.deepEqual(errors, []);
  await context.close();
});
