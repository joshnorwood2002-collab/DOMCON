// The form a new game begins with, in a real browser, on a phone and on a
// wide page: it opens from the cover already filled in; Next, Next, Open the
// file begins a game about whoever the office entered; filled in as Marta M.
// or as Robin T. the game's first line says so; what cannot be accepted is
// refused in words; a name is only ever text; a disposition placed by hand is
// what the game starts with, and one the rules do not allow cannot be opened;
// the keyboard alone is enough; nothing scrolls sideways; backing out harms
// nothing; and the next time the form arrives filled in with the same person.
//
// Everything here passes with the owner's drawings in the build and without
// them (TRIAL_NO_DRAWINGS=1): where a test looks at the sketchbook's heads it
// looks only when there are some.

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { BrowserContext, Page } from 'playwright';
import {
  ARTIFACTS,
  DESKTOP,
  MARTA,
  PHONE,
  ROBIN,
  begin,
  beginThroughForm,
  botPlay,
  dress,
  fastPace,
  fillParticulars,
  firstLine,
  fitsSideways,
  game,
  headsDrawn,
  leafHeading,
  nextLeaf,
  openForm,
  openGame,
  openTheFile,
  pickHead,
  playStep,
  readOn,
  ready,
  seenCount,
  setDisposition,
  sheetText,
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

/** Whether this build was made without the owner's drawings, as the public one is. */
const WITHOUT = Boolean(process.env['TRIAL_NO_DRAWINGS']);
const SHOTS = path.join(ARTIFACTS, 'shots');

const SIZES = [
  ['a phone', PHONE, 'phone'],
  ['a wide page', DESKTOP, 'desktop'],
] as const;

const FIRST = {
  marta: 'Somebody must have slandered Marta M., because one morning, without her having done anything wrong, she was arrested.',
  robin: 'Somebody must have slandered Robin T., because one morning, without their having done anything wrong, T. was arrested.',
};

/** The text of a node as it is written, whatever the stylesheet does to its letters. */
function written(page: Page, selector: string): Promise<string> {
  return page.locator(selector).first().evaluate((node) => (node.textContent ?? '').trim());
}

/** Everything the form says: what is seen, what is typed in its fields, and what its attributes read out. */
function formWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const words: string[] = [document.body.innerText, document.getElementById('app')?.textContent ?? ''];
    for (const node of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
      for (const name of ['aria-label', 'title', 'placeholder']) {
        const value = node.getAttribute(name);
        if (value !== null) words.push(value);
      }
    }
    for (const input of document.querySelectorAll<HTMLInputElement>('input[type="text"]')) words.push(input.value);
    return words;
  });
}

async function assertNoBraces(page: Page, where: string): Promise<void> {
  for (const text of await formWords(page)) {
    const at = text.search(/[{}]/);
    assert.equal(at, -1, `${where}: a brace on the form: ${at < 0 ? '' : JSON.stringify(text.slice(Math.max(0, at - 50), at + 50))}`);
  }
}

/** Things on the form that can be pressed and are showing, smaller than a thumb either way. */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const small: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('.creation button, .creation label.answer, .creation input.field-input')) {
      if (node.closest('[hidden]')) continue;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      if (box.width < 43.5 || box.height < 43.5) small.push(`${node.tagName.toLowerCase()}.${node.className} "${(node.getAttribute('aria-label') ?? node.textContent ?? '').trim().slice(0, 30)}" is ${Math.round(box.width)} by ${Math.round(box.height)}`);
    }
    return small;
  });
}

/** What every leaf must be: free of braces, no wider than the page, and with nothing too small to press. */
async function checkLeaf(page: Page, where: string): Promise<void> {
  await assertNoBraces(page, where);
  assert.equal(await fitsSideways(page), true, `${where}: nothing scrolls sideways`);
  assert.deepEqual(await smallTargets(page), [], `${where}: everything that is pressed is at least 44 pixels each way`);
}

/** Opens every question of the wardrobe, so that all of the leaf is on the page at once. */
async function openWardrobe(page: Page): Promise<void> {
  const shut = page.locator('.wardrobe:not([hidden]) .wardrobe-toggle[aria-expanded="false"]');
  for (let n = await shut.count(); n > 0; n--) await shut.first().click();
}

interface Focused {
  tag: string;
  type: string | null;
  text: string;
  cls: string;
  checked: boolean;
  ring: boolean;
  onScreen: boolean;
}

/** What has the focus, and whether a ring is drawn to show it: on the thing itself, or, for an answer, on its box or its card. */
function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const node = document.activeElement as HTMLElement;
    const drawn = (el: Element | null | undefined): boolean => {
      if (!el) return false;
      const style = getComputedStyle(el);
      return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 && !/rgba\(.*, 0\)$/.test(style.outlineColor) && style.opacity !== '0' && style.display !== 'none';
    };
    // An answer's own button is unseen: its ring is drawn on the box beside it, or on the card of a head.
    const answer = node.classList.contains('answer-input');
    const ring = answer ? drawn(node.nextElementSibling) || drawn(node.parentElement?.querySelector('.head-face')) : drawn(node);
    const label = answer ? (node.closest('label')?.textContent ?? '') : (node.getAttribute('aria-label') ?? node.textContent ?? '');
    const shown = answer ? (node.closest('label') as HTMLElement) : node;
    const box = shown.getBoundingClientRect();
    return {
      tag: node.tagName.toLowerCase(),
      type: node.getAttribute('type'),
      text: label.trim().replace(/\s+/g, ' ').slice(0, 90),
      cls: node.className,
      checked: node instanceof HTMLInputElement && node.checked,
      ring,
      onScreen: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth,
    };
  });
}

/** Presses Tab until the focus is on what `wanted` describes. Every stop on the way must be seen and ringed, and inside the form. */
async function tabTo(page: Page, wanted: (now: Focused) => boolean, what: string, most = 40): Promise<Focused> {
  for (let presses = 0; presses < most; presses++) {
    await page.keyboard.press('Tab');
    const now = await focused(page);
    assert.notEqual(now.tag, 'body', `the focus is not lost on the way to ${what}`);
    assert.ok(now.ring, `the focus is drawn on "${now.text}" (${now.tag}.${now.cls})`);
    assert.ok(now.onScreen, `what has the focus is on the screen: "${now.text}"`);
    if (wanted(now)) return now;
  }
  assert.fail(`Tab did not reach ${what} in ${most} presses`);
}

const called = (name: string | RegExp) => (now: Focused): boolean => (typeof name === 'string' ? now.text === name : name.test(now.text));

/** Presses an arrow key in a group of answers until the one wanted is chosen. */
async function arrowTo(page: Page, wanted: (now: Focused) => boolean, what: string, key = 'ArrowRight', most = 20): Promise<void> {
  for (let presses = 0; presses <= most; presses++) {
    const now = await focused(page);
    assert.equal(now.type, 'radio', `${what}: the arrows move among radio buttons`);
    assert.ok(now.checked, `${what}: the answer with the focus is the one chosen`);
    assert.ok(now.ring, `${what}: the focus is drawn on "${now.text}"`);
    if (wanted(now)) return;
    await page.keyboard.press(key);
  }
  assert.fail(`the arrows did not reach ${what}`);
}

function remembered(page: Page): Promise<{ who: { forename: string; letter: string; address: string; pronouns: string; appearance: { face: string; drawing: string | null; look: Record<string, string> } }; disposition: { scores: Record<string, number>; signature: string | null } | null } | null> {
  return page.evaluate(() => JSON.parse(window.localStorage.getItem('matter-of-k.accused') ?? 'null'));
}

// ================================================================ in a hurry

for (const [name, options] of SIZES) {
  test(`on ${name} the form opens from the cover already filled in, and Next, Next, Open the file begins a game about whoever the office entered`, async () => {
    const { page, context, errors, externalRequests } = await openGame(harness, options, 'e2e&seed=3');
    await openForm(page);
    assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'nothing is begun by opening the form');
    assert.equal(await page.locator('.cover').count(), 0, 'the form is a screen of its own');

    // ---- leaf 1
    assert.equal(await written(page, '.creation-count'), 'Leaf 1 of 3');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 1 of 3. Particulars of the accused', 'the heading has the focus, and says where it is');
    const whose = await written(page, '.creation-name');
    const sentence = await written(page, '.entry-sentence');
    assert.match(whose, /^\p{Lu}\p{Ll}+ \p{Lu}\.$/u);
    assert.match(sentence, /^Somebody must have slandered \S+ \p{Lu}\., because one morning, without (his|her|their) having done anything wrong, (he|she|\p{Lu}\.) was arrested\.$/u);
    assert.ok(sentence.includes(`slandered ${whose},`), 'the sentence is about the person on the form');
    assert.doesNotMatch(`${whose} ${sentence}`, /Josef|K\./, 'nobody is offered Josef K.');
    assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), whose.split(' ')[0]);
    assert.equal(`${await page.getByRole('textbox', { name: 'Surname' }).inputValue()}.`, whose.split(' ')[1]);
    assert.equal(await page.getByRole('radiogroup', { name: 'Form of address' }).getByRole('radio').count(), await game<number>(page, 'Object.keys(g.story.addresses).length'));
    assert.equal(await page.getByRole('radiogroup', { name: 'Form of address' }).getByRole('radio', { checked: true }).count(), 1);
    assert.equal(await page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { checked: true }).count(), 1);
    assert.match(await written(page, '.entry-address'), /^To strangers: (Herr|Frau|Fräulein|Doktor) \p{Lu}\.$/u);
    assert.equal(await page.locator('.creation-card svg').count(), 1, 'the accused has a card from the first leaf on');
    await checkLeaf(page, 'leaf 1');

    // ---- leaf 2
    await nextLeaf(page);
    assert.equal(await written(page, '.creation-count'), 'Leaf 2 of 3');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 2 of 3. Description of the person');
    await headsDrawn(page);
    assert.equal(await page.locator('.heads-office .head-card').count(), 16, 'sixteen heads to a sheet');
    assert.equal(await page.locator('.heads-office .head-card svg').count(), 16, 'each of them drawn');
    assert.equal(await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).count(), 1, 'one head is chosen already');
    const sketchbook = await page.locator('.heads-drawn .head-card').count();
    if (WITHOUT) assert.equal(sketchbook, 0, 'a build without the drawings offers none');
    assert.equal(await page.getByRole('heading', { name: 'From the sketchbook' }).count(), sketchbook > 0 ? 1 : 0);
    const questions = await page.locator('.wardrobe-toggle').count();
    assert.ok(questions >= 9, `the wardrobe asks its questions (${questions})`);
    for (const value of await page.locator('.wardrobe-value').allInnerTexts()) assert.notEqual(value.trim(), '', 'every question shows what is chosen');
    await openWardrobe(page);
    assert.equal(await page.locator('.wardrobe-body:not([hidden])').count(), questions);
    assert.equal(await page.locator('.wardrobe-body input:checked').count(), questions, 'one answer to each');
    await checkLeaf(page, 'leaf 2');

    // ---- leaf 3
    await nextLeaf(page);
    assert.equal(await written(page, '.creation-count'), 'Leaf 3 of 3');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 3 of 3. Disposition');
    assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
    assert.equal(await page.locator('.creation-left').getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('.creation-problems').isHidden(), true);
    assert.equal(await page.getByRole('radiogroup', { name: /^Ready-made/ }).getByRole('radio', { checked: true }).count(), 1);
    assert.equal(await page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio', { checked: true }).count(), 1);
    await checkLeaf(page, 'leaf 3');

    await openTheFile(page);
    assert.equal(await firstLine(page), sentence, 'the first line of the game names the person the office entered');
    assert.ok((await sheetText(page)).includes(sentence));
    const who = await game<{ forename: string; letter: string }>(page, 'g.state().who');
    assert.equal(`${who.forename} ${who.letter}.`, whose);
    assert.deepEqual((await remembered(page))?.who, await game(page, 'g.state().who'), 'the protagonist is remembered as the game has them');
    assert.deepEqual((await remembered(page))?.disposition, await game(page, '({ scores: g.state().scores, signature: g.state().signature })'));

    assert.deepEqual(errors, [], 'no console errors');
    assert.deepEqual(externalRequests, [], 'no request leaves the local server');
    await context.close();
  });
}

test('the same seed in the address enters the same person every time, and another seed somebody else', async () => {
  const entered = async (seed: number): Promise<string> => {
    const { page, context } = await openGame(harness, PHONE, `e2e&seed=${seed}`);
    await openForm(page);
    const person = [await written(page, '.creation-name'), await written(page, '.creation-line'), await written(page, '.entry-sentence'), await page.locator('.creation-card').innerHTML()];
    await nextLeaf(page);
    person.push(await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).getAttribute('value') ?? '');
    person.push((await page.locator('.wardrobe-value').allInnerTexts()).join('|'));
    await nextLeaf(page);
    person.push((await page.locator('.creation-score-n').allInnerTexts()).join('|'));
    person.push(await page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio', { checked: true }).getAttribute('value') ?? '');
    await context.close();
    return JSON.stringify(person);
  };
  const first = await entered(5);
  assert.equal(await entered(5), first);
  assert.notEqual(await entered(6), first);
});

// ================================================================ filled in

for (const [name, options] of SIZES) {
  for (const [accused, first, about, addressed] of [
    [MARTA, FIRST.marta, 'The mind she took to the office each morning: rank, reckoning, the hour, the speech.', 'To strangers: Fräulein M.'],
    [ROBIN, FIRST.robin, 'The mind T. took to the office each morning: rank, reckoning, the hour, the speech.', 'To strangers: Doktor T.'],
  ] as const) {
    test(`on ${name}, filled in as ${accused.forename} ${accused.letter}. (${accused.pronouns}), the form shows the first line of the game, and the game begins with it`, async () => {
      const { page, context, errors } = await openGame(harness, options, 'e2e&seed=1');
      await openForm(page);
      await fillParticulars(page, accused);
      // The form shows it as it will be entered, while it is filled in.
      assert.equal(await written(page, '.entry-sentence'), first);
      assert.equal(await written(page, '.entry-address'), addressed);
      assert.equal(await written(page, '.creation-name'), `${accused.forename} ${accused.letter}.`);
      const note = page.locator('.they-note');
      if (accused.pronouns === 'they') assert.equal(await note.innerText(), 'This file writes the letter where another would say \u201Che\u201D: \u201CT. rang.\u201D');
      else assert.equal(await note.isHidden(), true);
      await assertNoBraces(page, 'leaf 1');
      await nextLeaf(page);
      await nextLeaf(page);
      // What the script says of the accused's mind is said of this one.
      assert.equal(await written(page, '.creation-group[data-group="bank"] .creation-group-about'), about);
      await assertNoBraces(page, 'leaf 3');
      await openTheFile(page);
      assert.equal(await firstLine(page), first, 'the first thing the sheet says');
      assert.equal(await game<string>(page, `(g.state().record.find((e) => e.t === 'line') || { text: '' }).text`), first, 'and the first line on the record');
      assert.deepEqual(await game(page, '(({ forename, letter, address, pronouns }) => ({ forename, letter, address, pronouns }))(g.state().who)'), { forename: accused.forename, letter: accused.letter, address: accused.address, pronouns: accused.pronouns });

      // The cover says whose file it is that can be resumed.
      await page.reload();
      await ready(page);
      assert.match(await written(page, '.cover-button-note'), new RegExp(`^${accused.forename} ${accused.letter}\\. \u00B7 Month 1 of twelve \u00B7 .+ \u00B7 \\d+ lea(f|ves)$`));
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}

// ================================================================ what is refused, and what a name may be

test('an empty forename is refused in words beside the field, and so is a surname without a letter; the letter is kept as the game will keep it', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  const forename = page.getByRole('textbox', { name: 'Forename' });
  const letter = page.getByRole('textbox', { name: 'Surname' });
  assert.equal(await written(page, '.field-forename .field-note'), 'At most sixteen characters.');
  assert.equal(await written(page, '.field-surname .field-note'), 'The form has room for one letter.');

  await forename.fill('');
  assert.equal(await written(page, '.entry-sentence'), 'Nothing can be entered until the form has a forename and a letter.');
  assert.equal(await written(page, '.creation-name'), 'Not yet entered');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await written(page, '.creation-count'), 'Leaf 1 of 3', 'the leaf is not turned');
  const error = page.locator('.field-forename .field-error');
  assert.equal(await error.isVisible(), true);
  assert.equal(await written(page, '.field-forename .field-error'), 'A forename is required.');
  assert.equal(await forename.getAttribute('aria-invalid'), 'true');
  assert.ok((await forename.getAttribute('aria-describedby'))?.includes(await error.getAttribute('id') ?? 'none'), 'the words belong to the field');
  assert.equal(await page.evaluate(() => document.activeElement?.id), await forename.getAttribute('id'), 'the focus goes to the field');
  // Spaces and braces are no forename either.
  await forename.fill('   ');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await error.isVisible(), true);
  await forename.fill('{}');
  assert.equal(await forename.inputValue(), '', 'braces are never kept');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await written(page, '.creation-count'), 'Leaf 1 of 3');
  // Once there is one, the words go.
  await forename.fill('Marta');
  assert.equal(await error.isHidden(), true);
  assert.equal(await forename.getAttribute('aria-invalid'), null);

  // The surname: one letter, a capital, and the first when more are given.
  await letter.fill('m');
  assert.equal(await letter.inputValue(), 'M');
  await letter.fill('bauer');
  assert.equal(await letter.inputValue(), 'B');
  await letter.fill('\u00F6zdemir');
  assert.equal(await letter.inputValue(), '\u00D6');
  await letter.fill('7');
  assert.equal(await letter.inputValue(), '', 'a figure is no letter');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await written(page, '.field-surname .field-error'), 'A letter is required.');
  assert.equal(await page.evaluate(() => document.activeElement?.id), await letter.getAttribute('id'));
  assert.equal(await written(page, '.creation-count'), 'Leaf 1 of 3');
  // Typed over the letter that is there, a new one takes its place.
  await letter.fill('M');
  assert.equal(await page.locator('.field-surname .field-error').isHidden(), true);
  await letter.click();
  await page.keyboard.type('t');
  assert.equal(await letter.inputValue(), 'T');
  await page.keyboard.press('End');
  await page.keyboard.type('m');
  assert.equal(await letter.inputValue(), 'M');
  await page.getByRole('radio', { name: 'she', exact: true }).check();
  assert.equal(await written(page, '.entry-sentence'), FIRST.marta);

  // A forename longer than the form has room for is cut as the game would cut it, and shown so.
  await forename.fill('  Wilhelmine   Luise Auguste ');
  await forename.blur();
  assert.equal(await forename.inputValue(), 'Wilhelmine Luise');
  // Enter in a field turns the leaf.
  await forename.press('Enter');
  await leafHeading(page, /Description of the person/).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('a pasted name with braces and angle brackets is shown as text, never as markup, and ends up with no brace in it', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  const forename = page.getByRole('textbox', { name: 'Forename' });
  await forename.focus();
  await forename.press('ControlOrMeta+a');
  await page.keyboard.insertText('{he}<img src=x onerror="window.__struck=1"><b>Marta</b>{K}');
  const kept = await forename.inputValue();
  assert.equal(kept, 'he<img src=x one', 'cut to sixteen characters, the braces gone, the brackets kept as what they are');
  assert.doesNotMatch(kept, /[{}]/);
  assert.equal(await written(page, '.entry-sentence').then((text) => text.startsWith('Somebody must have slandered he<img src=x one ')), true, 'the name is printed as text');
  const markup = (): Promise<{ made: number; struck: unknown }> => page.evaluate(() => ({ made: document.querySelectorAll('#app img, #app b, #app script, #app [onerror]').length, struck: (window as unknown as { __struck?: unknown }).__struck }));
  assert.deepEqual(await markup(), { made: 0, struck: undefined }, 'nothing typed became an element');
  await page.getByRole('textbox', { name: 'Surname' }).fill('<{m}>');
  assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'M');
  await assertNoBraces(page, 'leaf 1');
  await nextLeaf(page);
  await assertNoBraces(page, 'leaf 2');
  await nextLeaf(page);
  await assertNoBraces(page, 'leaf 3');
  await openTheFile(page);
  assert.deepEqual(await markup(), { made: 0, struck: undefined }, 'nor on the sheet');
  const who = await game<{ forename: string; letter: string }>(page, 'g.state().who');
  assert.deepEqual([who.forename, who.letter], [kept, 'M'], 'the game has the name the form showed, unchanged');
  assert.ok((await firstLine(page)).startsWith('Somebody must have slandered he<img src=x one M., because'));
  assert.ok((await sheetText(page)).includes('he<img src=x one M.'), 'and it is read on the sheet as it was typed');
  assert.equal((await sheetText(page)).search(/[{}]/), -1);
  assert.deepEqual(errors, []);
  await context.close();
});

// ================================================================ the description of the person

for (const [name, options] of SIZES) {
  test(`on ${name} a head and the wardrobe are chosen, the card is drawn again at every change, and the sketchbook's heads are never drawn twice`, async () => {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=1');
    await openForm(page);
    await nextLeaf(page);
    await headsDrawn(page);
    const card = (): Promise<string> => page.locator('.creation-card').innerHTML();
    const sketchbook = await page.locator('.heads-drawn .head-card').count();
    if (WITHOUT) assert.equal(sketchbook, 0);

    // Every node drawn so far is marked, to see afterwards which were drawn again.
    await page.evaluate(() => {
      for (const svg of document.querySelectorAll('.head-card svg')) svg.setAttribute('data-first', 'yes');
    });
    const unmarked = (svg: string): string => svg.replace(' data-first="yes"', '');
    const still = (sheet: string): Promise<number> => page.locator(`${sheet} .head-card svg[data-first]`).count();

    // Another head: the card changes, and nothing on the sheet is drawn again.
    const chosen = await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).getAttribute('value');
    const other = chosen === 'o:5' ? 6 : 5;
    let before = await card();
    await pickHead(page, other);
    assert.notEqual(await card(), before, 'the portrait is drawn again');
    assert.equal(await page.locator('.creation-card').innerHTML(), unmarked(await page.locator(`.heads-office .head-card:has(input[value="o:${other}"]) .head-face`).innerHTML()), 'and is the head that was chosen');
    assert.equal(await still('.heads-office'), 16, 'choosing a head draws no head again');
    assert.equal(await still('.heads-drawn'), sketchbook);

    // The wardrobe: the card changes, the office's heads are drawn again with the new look, the sketchbook's are left alone.
    assert.equal(await page.locator('.wardrobe-group[data-key="hair"] .wardrobe-body').isHidden(), true, 'a question is shut until it is opened');
    const hair = await page.locator('.wardrobe-group[data-key="hair"] input:checked').getAttribute('value');
    before = await card();
    await dress(page, 'hair', hair === 'bald' ? 'bun' : 'bald');
    assert.equal(await written(page, '.wardrobe-group[data-key="hair"] .wardrobe-value'), hair === 'bald' ? 'In a bun' : 'Bald', 'the question shows the answer');
    assert.notEqual(await card(), before);
    await headsDrawn(page);
    assert.equal(await still('.heads-office'), 0, 'the heads of the sheet are drawn with the look now chosen');
    assert.equal(await still('.heads-drawn'), sketchbook, 'the sketchbook is never drawn again');
    assert.equal(await page.locator('.creation-card').innerHTML(), unmarked(await page.locator(`.heads-office .head-card:has(input[value="o:${other}"]) .head-face`).innerHTML()));

    // Sixteen more.
    await page.getByRole('button', { name: 'Sixteen more heads' }).click();
    await headsDrawn(page);
    assert.equal(await page.locator('.heads-office .head-card svg').count(), 32);
    await pickHead(page, 29);
    assert.equal(await page.locator('.creation-card').innerHTML(), await page.locator('.heads-office .head-card:has(input[value="o:29"]) .head-face').innerHTML());

    // The draughtsman decides: something changes, and one head is chosen.
    before = await card();
    await page.getByRole('button', { name: 'Let the draughtsman decide' }).click();
    await headsDrawn(page);
    assert.notEqual(await card(), before);
    assert.equal(await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).count(), 1);
    assert.match(await written(page, '.creation [role="status"].sr'), /^The draughtsman has decided: (sketchbook )?head \d+\.$/);

    if (sketchbook > 0) {
      // A head from the sketchbook is taken as it was drawn: the wardrobe is put aside, and comes back with the office's heads.
      if ((await page.locator('.heads-rest').isVisible())) {
        assert.equal(await page.locator('.heads-drawn .head-card:visible').count(), 12, 'a narrow leaf shows three rows until it is asked for the rest');
        await page.getByRole('button', { name: /^The rest of the sketchbook/ }).click();
      }
      assert.equal(await page.locator('.heads-drawn .head-card:visible').count(), sketchbook);
      await page.getByRole('radio', { name: 'Sketchbook head 2', exact: true }).check();
      assert.equal(await page.locator('.wardrobe').isHidden(), true);
      assert.equal(await page.locator('.wardrobe-aside').innerText(), 'A head from the sketchbook is taken as it was drawn. The wardrobe does not apply to it, and is put aside.');
      assert.equal(await page.locator('.creation-card image').count(), 1, 'the card is the drawing');
      assert.equal(await still('.heads-drawn'), sketchbook);
      await nextLeaf(page);
      await openTheFile(page);
      assert.equal(await game<string>(page, 'g.state().who.appearance.drawing'), 'face_02');
    } else {
      assert.equal(await page.locator('.wardrobe-aside').isHidden(), true);
      await pickHead(page, 3);
      await dress(page, 'dress', 'overcoat');
      await nextLeaf(page);
      await openTheFile(page);
      const appearance = await game<{ face: string; drawing: string | null; look: Record<string, string> }>(page, 'g.state().who.appearance');
      assert.equal(appearance.face, '3');
      assert.equal(appearance.drawing, null);
      assert.equal(appearance.look['dress'], 'overcoat');
    }
    assert.deepEqual(errors, []);
    await context.close();
  });
}

// ================================================================ the disposition

test('a disposition of the accused\u2019s own is what the game starts with: the scores, the voice singled out, and what the voices are rated', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  await nextLeaf(page);
  await nextLeaf(page);
  const rules = await game<{ points: number; lowest: number; highest: number; reach: number; signature: number }>(page, 'g.story.creation');
  const most = await game<number>(page, 'g.story.rules.maxRating');
  assert.deepEqual(await page.locator('.leaf-disposition > .creation-office').allInnerTexts(), [
    'Seven points are to be placed on the three groups of voices: no fewer than one and no more than four on each.',
    'A voice that can be taught begins at the score of its group, and can be taught two further, never beyond six.',
  ]);
  assert.deepEqual([rules.points, rules.lowest, rules.highest, rules.reach, most], [7, 1, 4, 2, 6], 'the sentences say what the script\u2019s rules are');

  // A ready-made one sets the scores and the voice singled out.
  const lodger = await game<{ scores: Record<string, number>; signature: string }>(page, 'g.story.dispositions.lodger');
  await setDisposition(page, { readyMade: 'The Lodger' });
  for (const [group, score] of Object.entries(lodger.scores)) assert.equal(await written(page, `.creation-group[data-group="${group}"] .creation-score-n`), String(score));
  assert.equal(await page.locator(`.voice-pick[data-voice="${lodger.signature}"]`).getByRole('radio').isChecked(), true);
  assert.equal(await written(page, `.voice-pick[data-voice="${lodger.signature}"] .voice-numbers`), `Begins at ${(lodger.scores['lodging'] ?? 0) + rules.signature}. Can be taught to ${Math.min(most, (lodger.scores['lodging'] ?? 0) + rules.reach + rules.signature)}. Singled out.`);

  // Changing a score makes it the accused's own.
  const own = { scores: { bank: 2, lodging: 2, attic: 3 }, signature: 'stair' };
  await setDisposition(page, own);
  assert.equal(await page.getByRole('radiogroup', { name: /^Ready-made/ }).getByRole('radio', { checked: true }).getAttribute('value'), 'own');
  assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
  assert.equal(await written(page, '.voice-pick[data-voice="stair"] .voice-numbers'), 'Begins at 4. Can be taught to 6. Singled out.');
  assert.equal(await written(page, '.voice-pick[data-voice="ledger"] .voice-numbers'), 'Begins at 2. Can be taught to 4.');
  assert.equal(await written(page, '.voice-pick[data-voice="window"] .voice-numbers'), 'Begins at 3. Can be taught to 5.');
  // The voices nobody arrives with are shown, and are nobody's to set.
  for (const locked of ['accused', 'doorkeeper']) {
    assert.equal(await written(page, `.voice-locked[data-voice="${locked}"] .voice-numbers`), 'Not set on this form. Nobody arrives with it.');
    assert.equal(await page.locator(`.voice-locked[data-voice="${locked}"] input`).count(), 0);
  }
  assert.equal(await page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio').count(), await game<number>(page, 'Object.values(g.story.voices).filter((v) => !v.locked).length'));
  // What the reserves would hold: Breath is four and the Attic.
  assert.equal(await written(page, '.creation-meter[data-meter="breath"]'), 'Breath7');
  assert.equal(await written(page, '.creation-meter[data-meter="standing"]'), `Standing${await game<number>(page, 'g.engine.draft(Object.keys(g.story.builds)[0], { scores: { bank: 2, lodging: 2, attic: 3 }, signature: "stair" }).meters.standing')}`);
  await assertNoBraces(page, 'leaf 3');

  await openTheFile(page);
  assert.deepEqual(await game(page, 'g.state().scores'), own.scores);
  assert.equal(await game(page, 'g.state().signature'), 'stair');
  assert.equal(await game<number>(page, 'g.state().ratings.stair'), 4);
  assert.equal(await game<number>(page, 'g.engine.rating("stair")'), 4, 'the voice singled out begins one higher');
  assert.equal(await game<number>(page, 'g.engine.rating("ledger")'), 2);
  assert.equal(await game<number>(page, 'g.engine.rating("intercessor")'), 2);
  assert.equal(await game<number>(page, 'g.engine.ceiling("stair")'), 6);
  assert.equal(await game<number>(page, 'g.engine.ceiling("ledger")'), 4);
  assert.equal(await game<number>(page, 'g.state().meters.breath'), 7);
  assert.deepEqual(errors, []);
  await context.close();
});

test('too few points or too many cannot be opened: the last button points at what stands in the way, and the buttons stop at the limits', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  await nextLeaf(page);
  await nextLeaf(page);
  await setDisposition(page, { readyMade: 'The Official' });
  const row = (group: string) => page.locator(`.creation-group[data-group="${group}"]`);
  const fewer = (group: string) => row(group).getByRole('button', { name: /one point fewer$/ });
  const more = (group: string) => row(group).getByRole('button', { name: /one point more$/ });
  // The Official has the most the Bank may have and the least the Attic may: those buttons are not to be pressed.
  assert.equal(await more('bank').isDisabled(), true);
  assert.equal(await fewer('bank').isDisabled(), false);
  assert.equal(await fewer('attic').isDisabled(), true);
  assert.equal(await more('attic').isDisabled(), false);
  assert.equal(await more('bank').getAttribute('aria-label'), 'The Bank: one point more');
  assert.equal(await row('bank').getByRole('group', { name: 'The Bank: points' }).count(), 1);

  // One too few.
  await fewer('bank').click();
  assert.equal(await written(page, '.creation-left'), 'Points left to place: one.');
  assert.equal(await written(page, '.creation [role="status"].sr'), 'The Bank: three points.');
  assert.equal(await page.getByRole('radiogroup', { name: /^Ready-made/ }).getByRole('radio', { checked: true }).getAttribute('value'), 'own', 'it is the accused\u2019s own now');
  const problems = page.locator('.creation-problems');
  assert.equal(await problems.isVisible(), true);
  assert.equal(await problems.evaluate((node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim()), 'The file cannot be opened as it stands.1 point is still to be placed.');
  assert.deepEqual(await problems.locator('li').allInnerTexts(), ['1 point is still to be placed.']);
  await page.getByRole('button', { name: 'Open the file', exact: true }).click();
  assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'no game is begun');
  assert.equal(await page.locator('.creation').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('creation-problems')), true, 'the focus is put on what stands in the way');
  assert.equal(await problems.evaluate((node) => { const box = node.getBoundingClientRect(); return box.top >= 0 && box.bottom <= window.innerHeight; }), true, 'and it is brought into view');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null, 'and nobody is remembered yet');

  // Two too many.
  await more('lodging').click();
  await more('lodging').click();
  assert.equal(await more('lodging').isDisabled(), true, 'four is the most');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'The Lodging: one point fewer', 'the focus moves from a button that can no longer be pressed to its neighbour');
  await more('attic').click();
  assert.equal(await written(page, '.creation-left'), 'Points placed beyond the seven: two.');
  assert.match(await problems.innerText(), /2 points too many have been placed: there are 7 in all\./);
  await page.getByRole('button', { name: 'Open the file', exact: true }).click();
  assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('creation-problems')), true);

  // Put right, it opens.
  await fewer('lodging').click();
  await fewer('lodging').click();
  assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
  assert.equal(await problems.isHidden(), true);
  await openTheFile(page);
  assert.deepEqual(await game(page, 'g.state().scores'), { bank: 3, lodging: 2, attic: 2 });
  assert.deepEqual(errors, []);
  await context.close();
});

// ================================================================ the keyboard alone

for (const [name, options] of [
  ['a phone-sized window', { ...PHONE, hasTouch: false, isMobile: false }],
  ['a wide page', DESKTOP],
] as const) {
  test(`the whole form can be completed with the keyboard alone, in ${name}`, async () => {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=4');
    await page.getByRole('heading', { name: 'In the Matter of K.' }).waitFor();
    for (let presses = 0; presses < 8 && (await page.evaluate(() => document.activeElement?.textContent)) !== 'Begin'; presses++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 1 of 3. Particulars of the accused');

    // ---- leaf 1: the two fields, the two questions, and somebody else altogether.
    await tabTo(page, (now) => now.tag === 'input' && now.type === 'text' && !now.cls.includes('field-letter'), 'the forename');
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Marta');
    await tabTo(page, (now) => now.cls.includes('field-letter'), 'the surname', 2);
    await page.keyboard.type('m');
    await page.keyboard.press('Tab');
    await arrowTo(page, called('Fr\u00E4ulein'), 'the form of address');
    await page.keyboard.press('Tab');
    await arrowTo(page, called('she'), 'how the file is to refer to them', 'ArrowDown');
    assert.equal(await written(page, '.entry-sentence'), FIRST.marta);
    await tabTo(page, called('Have the office enter somebody else'), 'the office\u2019s other entry', 3);
    await tabTo(page, called('Back to the cover'), 'the way back', 2);
    await tabTo(page, called('Next'), 'Next', 2);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 2 of 3. Description of the person');

    // ---- leaf 2: the draughtsman, the sheet of heads, sixteen more, a question of the wardrobe.
    await headsDrawn(page);
    await tabTo(page, called('Let the draughtsman decide'), 'the draughtsman', 2);
    // A narrow leaf folds the sketchbook after three rows, and the button for the rest of it comes before the office's sheet.
    if (await page.locator('.heads-rest').isVisible()) await tabTo(page, called(/^The rest of the sketchbook/), 'the rest of the sketchbook', 2);
    await page.keyboard.press('Tab');
    let now = await focused(page);
    assert.equal(now.type, 'radio', 'the sheet of heads is one stop, at the head that is chosen');
    assert.ok(now.checked && now.ring);
    const before = await page.locator('.creation-card').innerHTML();
    await page.keyboard.press('ArrowRight');
    now = await focused(page);
    assert.ok(now.checked && now.ring && now.onScreen, 'an arrow chooses the next head');
    assert.notEqual(await page.locator('.creation-card').innerHTML(), before, 'and the card is drawn again');
    const head = await page.evaluate(() => (document.activeElement as HTMLInputElement).value);
    await tabTo(page, called('Sixteen more heads'), 'more heads', 4);
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.heads-office .head-card').count(), 32);
    assert.equal((await focused(page)).text, 'Head 17', 'the focus goes to the first of the new heads');
    await tabTo(page, called('Sixteen more heads'), 'more heads again', 3);
    if ((await page.locator('.wardrobe').isVisible())) {
      const toggle = await tabTo(page, called(/^Hair: /), 'the first question of the wardrobe', 3);
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded')), 'false');
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded')), 'true');
      await page.keyboard.press('Tab');
      const was = await focused(page);
      assert.equal(was.type, 'radio');
      assert.ok(toggle.text.endsWith(was.text), 'the question showed the answer that is chosen');
      await page.keyboard.press('ArrowDown');
      const chosen = await focused(page);
      assert.ok(chosen.checked && chosen.ring && chosen.text !== was.text);
      assert.equal(await written(page, '.wardrobe-group[data-key="hair"] .wardrobe-value'), chosen.text);
    }
    await tabTo(page, called('Next'), 'Next', 30);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 3 of 3. Disposition');

    // ---- leaf 3: a ready-made disposition, the points, the voice singled out.
    await page.keyboard.press('Tab');
    await arrowTo(page, called(/^The Climber/), 'a ready-made disposition', 'ArrowDown');
    const fewer = await tabTo(page, called('The Bank: one point fewer'), 'the Bank\u2019s minus', 3);
    assert.equal(fewer.tag, 'button');
    await page.keyboard.press('Enter');
    assert.equal(await written(page, '.creation-left'), 'Points left to place: one.');
    assert.equal((await focused(page)).text, 'The Bank: one point more', 'at its limit the button gives the focus to its neighbour');
    await tabTo(page, called('The Lodging: one point more'), 'the Lodging\u2019s plus', 12);
    await page.keyboard.press('Space');
    assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
    // The voice singled out: one stop among the voices, moved by the arrows.
    await tabTo(page, (at) => at.type === 'radio' && at.cls.includes('answer-input'), 'the voice singled out', 12);
    await arrowTo(page, called(/^The Window/), 'the voice singled out', 'ArrowDown');
    await tabTo(page, called('Open the file'), 'Open the file', 12);
    await page.keyboard.press('Enter');
    await page.locator('.sheet .page .e').first().waitFor();

    assert.equal(await firstLine(page), FIRST.marta);
    assert.deepEqual(await game(page, '(({ forename, letter, address, pronouns }) => ({ forename, letter, address, pronouns }))(g.state().who)'), { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she' });
    assert.equal(`o:${await game<string>(page, 'g.state().who.appearance.face')}`, head, 'the head chosen with the arrows');
    assert.deepEqual(await game(page, 'g.state().scores'), { bank: 1, lodging: 2, attic: 4 });
    assert.equal(await game(page, 'g.state().signature'), 'window');
    assert.deepEqual(errors, []);
    await context.close();
  });
}

// ================================================================ a narrow page

test('at 360 pixels wide nothing scrolls sideways on any leaf, with the longest name, the largest text and every question open', async () => {
  for (const size of [0, 2]) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=2', async (ctx: BrowserContext) => {
      await ctx.addInitScript((textSize) => window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize })), size);
    });
    assert.equal(await page.evaluate(() => document.documentElement.clientWidth), 360);
    await openForm(page);
    await page.getByRole('textbox', { name: 'Forename' }).fill('Wilhelmine Luise');
    await page.getByRole('textbox', { name: 'Surname' }).fill('W');
    await page.getByRole('radio', { name: 'Fr\u00E4ulein', exact: true }).check();
    await page.getByRole('radio', { name: 'they', exact: true }).check();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    // Both refusals showing at once.
    await page.getByRole('textbox', { name: 'Forename' }).fill('');
    await page.getByRole('textbox', { name: 'Surname' }).fill('');
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    assert.equal(await page.locator('.field-error:visible').count(), 2);
    await checkLeaf(page, `leaf 1, refused, text size ${size}`);
    await page.getByRole('textbox', { name: 'Forename' }).fill('Wilhelmine Luise');
    await page.getByRole('textbox', { name: 'Surname' }).fill('W');
    await checkLeaf(page, `leaf 1, text size ${size}`);
    await nextLeaf(page);
    await headsDrawn(page);
    const rest = page.getByRole('button', { name: /^The rest of the sketchbook/ });
    if (await rest.isVisible()) await rest.click();
    await page.getByRole('button', { name: 'Sixteen more heads' }).click();
    await openWardrobe(page);
    await headsDrawn(page);
    await checkLeaf(page, `leaf 2, text size ${size}`);
    // The head of the form does not crowd the leaf out: most of the page is the leaf.
    const share = await page.evaluate(() => (document.querySelector('.creation-page') as HTMLElement).clientHeight / window.innerHeight);
    assert.ok(share > 0.55, `the leaf has ${Math.round(share * 100)}% of the page`);
    await nextLeaf(page);
    await page.locator('.creation-group[data-group="bank"]').getByRole('button', { name: /one point (more|fewer)$/ }).first().click();
    await checkLeaf(page, `leaf 3, with a problem showing, text size ${size}`);
    // Scrolled to its end, the leaf is still no wider, and its last line clears the foot.
    await page.locator('.creation-page').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    assert.equal(await fitsSideways(page), true);
    assert.equal(await page.evaluate(() => { const last = document.querySelector('.creation-meters') as HTMLElement; const foot = document.querySelector('.creation-foot') as HTMLElement; return last.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top; }), true, 'the last line can be read above the foot');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ backing out, and back and forth

test('backing out of the form leaves a game in progress as it was, to be resumed; and Begin is asked for twice before the form opens over one', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await begin(page);
  for (let turn = 0; turn < 12; turn++) await playStep(page, turn);
  const seen = await seenCount(page);
  await page.reload();
  await ready(page);
  const save = await page.evaluate(() => window.localStorage.getItem('matter-of-k.save'));
  const line = await written(page, '.cover-button-note');
  assert.match(line, /^Josef K\. \u00B7 /, 'the cover says whose file it is');

  // Once: nothing but the warning. Twice: the form.
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Begin again: the file in progress is lost' }).count(), 1);
  assert.equal(await page.locator('.creation').count(), 0);
  await page.getByRole('button', { name: 'Begin again: the file in progress is lost' }).click();
  await leafHeading(page, /Particulars of the accused/).waitFor();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), save, 'the file in progress is not lost by opening the form');

  // From the first leaf, and from further in.
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  assert.equal(await written(page, '.cover-button-note'), line, 'Resume is as it was');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Begin', 'the focus is back on Begin');
  await openForm(page);
  await fillParticulars(page, MARTA);
  await nextLeaf(page);
  await nextLeaf(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  assert.equal(await written(page, '.cover-button-note'), line);
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), save);
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null, 'nobody was made');

  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.locator('.sheet .page .e').first().waitFor();
  assert.equal(await seenCount(page), seen, 'the game is where it was');
  assert.equal(await game<string>(page, 'g.state().who.forename'), 'Josef');
  assert.deepEqual(errors, []);
  await context.close();
});

test('going back and forth between the leaves loses nothing', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  await fillParticulars(page, ROBIN);
  await nextLeaf(page);
  await headsDrawn(page);
  await pickHead(page, 11);
  await dress(page, 'hair', 'plait');
  await dress(page, 'ground', 'red');
  const card = await page.locator('.creation-card').innerHTML();
  await nextLeaf(page);
  const own = { scores: { bank: 3, lodging: 1, attic: 3 }, signature: 'plea' };
  await setDisposition(page, own);

  const back = page.getByRole('button', { name: 'Back', exact: true });
  await back.click();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Leaf 2 of 3. Description of the person', 'turning back, too, puts the focus on the heading');
  assert.equal(await page.getByRole('radio', { name: 'Head 11', exact: true }).isChecked(), true);
  assert.equal(await written(page, '.wardrobe-group[data-key="hair"] .wardrobe-value'), 'In a plait');
  assert.equal(await page.locator('.wardrobe-group[data-key="hair"] .wardrobe-toggle').getAttribute('aria-expanded'), 'true', 'a question that was opened is still open');
  assert.equal(await page.locator('.creation-card').innerHTML(), card);
  await back.click();
  assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Robin');
  assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'T');
  assert.equal(await page.getByRole('radio', { name: 'Doktor', exact: true }).isChecked(), true);
  assert.equal(await page.getByRole('radio', { name: 'they', exact: true }).isChecked(), true);
  assert.equal(await written(page, '.entry-sentence'), FIRST.robin);
  await nextLeaf(page);
  assert.equal(await page.getByRole('radio', { name: 'Head 11', exact: true }).isChecked(), true);
  await nextLeaf(page);
  for (const [group, score] of Object.entries(own.scores)) assert.equal(await written(page, `.creation-group[data-group="${group}"] .creation-score-n`), String(score));
  assert.equal(await page.locator('.voice-pick[data-voice="plea"]').getByRole('radio').isChecked(), true);
  assert.equal(await page.getByRole('radiogroup', { name: /^Ready-made/ }).getByRole('radio', { checked: true }).getAttribute('value'), 'own');
  await openTheFile(page);
  assert.equal(await firstLine(page), FIRST.robin);
  const who = await game<{ appearance: { face: string; look: Record<string, string> } }>(page, 'g.state().who');
  assert.equal(who.appearance.face, '11');
  assert.equal(who.appearance.look['hair'], 'plait');
  assert.equal(who.appearance.look['ground'], 'red');
  assert.deepEqual(await game(page, 'g.state().scores'), own.scores);
  assert.equal(await game(page, 'g.state().signature'), 'plea');
  assert.deepEqual(errors, []);
  await context.close();
});

// ================================================================ the next time

test('after a game is begun the form arrives filled in with the same person, whatever the seed; the office can still enter somebody else; and actual acquittal forgets them', async () => {
  const marta: Accused = { ...MARTA, face: '7', look: { hair: 'bun', dress: 'blouse' }, disposition: { scores: { bank: 2, lodging: 3, attic: 2 }, signature: 'nightshirt' } };
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  const office = await written(page, '.creation-name');
  assert.notEqual(office, 'Marta M.');
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  await beginThroughForm(page, marta);
  assert.equal(await firstLine(page), FIRST.marta);
  const made = await remembered(page);
  assert.deepEqual(made?.who, await game(page, 'g.state().who'));
  assert.deepEqual(made?.disposition, marta.disposition);

  // Another visit, and other dice.
  await page.goto(page.url().replace('seed=1', 'seed=77'));
  await ready(page);
  await openForm(page);
  assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Marta');
  assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'M');
  assert.equal(await page.getByRole('radio', { name: 'Fr\u00E4ulein', exact: true }).isChecked(), true);
  assert.equal(await page.getByRole('radio', { name: 'she', exact: true }).isChecked(), true);
  assert.equal(await written(page, '.entry-sentence'), FIRST.marta);
  await nextLeaf(page);
  assert.equal(await page.getByRole('radio', { name: 'Head 7', exact: true }).isChecked(), true);
  assert.equal(await written(page, '.wardrobe-group[data-key="hair"] .wardrobe-value'), 'In a bun');
  assert.equal(await written(page, '.wardrobe-group[data-key="dress"] .wardrobe-value'), 'Blouse');
  await nextLeaf(page);
  assert.deepEqual(await page.locator('.creation-score-n').allInnerTexts(), ['2', '3', '2']);
  assert.equal(await page.locator('.voice-pick[data-voice="nightshirt"]').getByRole('radio').isChecked(), true);

  // The office enters somebody else altogether, each time another, and says whom.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  const others = new Set<string>();
  for (let i = 0; i < 4; i++) {
    const was = await written(page, '.creation-name');
    await page.getByRole('button', { name: 'Have the office enter somebody else' }).click();
    const now = await written(page, '.creation-name');
    assert.notEqual(now.split(' ')[0], was.split(' ')[0], 'never the same forename twice running');
    assert.equal(await written(page, '.creation [role="status"].sr'), `The office has entered ${now}.`);
    assert.doesNotMatch(now, /Josef|K\.$/);
    others.add(now);
  }
  assert.ok(others.size >= 3 && !others.has('Marta M.'));
  // Nothing was begun by any of that: Marta M. is still who is remembered.
  assert.equal((await remembered(page))?.who.forename, 'Marta');

  // A record that has been tampered with is not believed.
  await page.evaluate(() => window.localStorage.setItem('matter-of-k.accused', JSON.stringify({ who: { forename: '{Josef}<i>x</i>', letter: '{k}', address: 'contessa', pronouns: 'it', appearance: { face: '../x', drawing: 'javascript:1', look: { hair: '<b>' } } }, disposition: { scores: { bank: 99 }, signature: 'accused' } })));
  await page.reload();
  await ready(page);
  await openForm(page);
  assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Josef<i>x</i>');
  assert.equal(await page.locator('#app i').count(), 0);
  await assertNoBraces(page, 'leaf 1, from a doctored record');
  await nextLeaf(page);
  await headsDrawn(page);
  assert.equal(await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).count(), 1);
  await nextLeaf(page);
  assert.equal(await written(page, '.creation-left'), 'Points left to place: none.', 'a disposition the rules do not allow is not taken from the record');
  assert.equal(await page.locator('.creation-problems').isHidden(), true);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the cover' }).click();

  // Actual acquittal: nothing remains, and the office enters its own again.
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Actual acquittal: destroy the file' }).click();
  await dialog.getByRole('button', { name: 'Destroy the file', exact: true }).click();
  await dialog.getByRole('button', { name: 'Yes: destroy it' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null);
  await openForm(page);
  const again = await written(page, '.creation-name');
  assert.doesNotMatch(again, /Marta|Josef/);
  assert.deepEqual(errors, []);
  await context.close();
});

// ================================================================ the archive

test('the Archive shows whose file each closed file was, as text, and nothing for a file closed before the accused had a name', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', async (ctx: BrowserContext) => {
    await ctx.addInitScript(() => {
      if (window.localStorage.getItem('matter-of-k.archive') !== null) return;
      window.localStorage.setItem(
        'matter-of-k.archive',
        JSON.stringify([
          { id: 'like_a_dog', date: '2026-11-30', leaves: 31 },
          { id: 'protraction', date: '2026-12-24', leaves: 14, who: 'Marta M.' },
          { id: 'apparent_acquittal', date: '2026-12-25', leaves: 9, who: '<b>Robin</b> {T}.' },
        ]),
      );
    });
  });
  await page.getByRole('button', { name: 'Archive' }).click();
  const frame = (ending: string) => page.locator('.archive .frame.reached', { has: page.locator('.frame-name', { hasText: ending }) });
  const names = await game<Record<string, { name: string }>>(page, 'g.story.endings');
  assert.equal(await frame(names['protraction']?.name ?? '').locator('.frame-whose').innerText(), 'In the matter of Marta M.');
  assert.equal(await frame(names['like_a_dog']?.name ?? '').locator('.frame-whose').count(), 0, 'an old entry has no name and shows none');
  assert.equal(await frame(names['apparent_acquittal']?.name ?? '').locator('.frame-whose').innerText(), 'In the matter of <b>Robin</b> T .');
  assert.equal(await page.locator('.archive b').count(), 0);
  assert.match(await frame(names['protraction']?.name ?? '').locator('.frame-when').first().innerText(), /^24 December 2026\. 14 leaves\.$/);
  assert.equal(await fitsSideways(page), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a file closed at its ending is entered in the Archive under the name of the accused it was about', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=11', fastPace);
  await beginThroughForm(page, ROBIN);
  const played = await botPlay(page, 11, 9000);
  assert.ok(played.ending !== null, `the game ended (${played.steps} clicks)`);
  await readOn(page);
  await page.getByRole('button', { name: 'The Reading' }).click();
  await page.getByRole('button', { name: 'Close the file' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
  const archive = await page.evaluate(() => JSON.parse(window.localStorage.getItem('matter-of-k.archive') ?? '[]') as { id: string; who?: string }[]);
  assert.deepEqual(archive.map((entry) => [entry.id, entry.who]), [[played.ending, 'Robin T.']]);
  await page.getByRole('button', { name: 'Archive' }).click();
  assert.equal(await page.locator('.archive .frame.reached .frame-whose').innerText(), 'In the matter of Robin T.');
  assert.equal(await fitsSideways(page), true);
  await page.getByRole('button', { name: 'Back' }).click();
  // The file is closed, and the accused is still who the form remembers.
  await openForm(page);
  assert.equal(await written(page, '.creation-name'), 'Robin T.');
  assert.deepEqual(errors, []);
  await context.close();
});

test('a game resumed against a revised script says so in the accused\u2019s own words', async () => {
  for (const [accused, words] of [
    [MARTA, 'Resumed. The script has been revised since this page was written: whatever was being said is over, and M. is where she was.'],
    [ROBIN, 'Resumed. The script has been revised since this page was written: whatever was being said is over, and T. is where T. was.'],
  ] as const) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await beginThroughForm(page, accused);
    for (let turn = 0; turn < 12; turn++) await playStep(page, turn);
    await page.evaluate(() => {
      const saved = JSON.parse(window.localStorage.getItem('matter-of-k.save') ?? '{}') as { state: { story: string } };
      saved.state.story = 'an-older-script';
      window.localStorage.setItem('matter-of-k.save', JSON.stringify(saved));
    });
    await page.reload();
    await ready(page);
    await page.getByRole('button', { name: /^Resume/ }).click();
    await page.locator('.sheet .page .e').first().waitFor();
    assert.ok((await sheetText(page)).includes(words), `the sheet says: ${words}`);
    assert.equal((await sheetText(page)).search(/[{}]/), -1);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ pictures, for looking at

test('pictures of each leaf are taken, on a phone and on a wide page, for looking at', async () => {
  await mkdir(SHOTS, { recursive: true });
  const tag = WITHOUT ? 'without' : 'with';
  for (const [, options, size] of SIZES) {
    const { page, context } = await openGame(harness, { ...options, reducedMotion: 'reduce' }, 'e2e&seed=1');
    const shot = async (leaf: string): Promise<void> => {
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `creation-${leaf}-${size}-${tag}.png`) });
    };
    await openForm(page);
    await fillParticulars(page, MARTA);
    await shot('1');
    await nextLeaf(page);
    await headsDrawn(page);
    await pickHead(page, 6);
    await page.locator('.creation-page').evaluate((node) => node.scrollTo(0, 0));
    await shot('2');
    // Further down the leaf: the office's sheet and the wardrobe, with a question open.
    await dress(page, 'hair', 'bun');
    await headsDrawn(page);
    await page.locator('.wardrobe-group[data-key="hair"]').evaluate((node) => node.scrollIntoView({ block: 'center' }));
    await shot('2-wardrobe');
    await page.getByRole('heading', { name: /^(Drawn by the office|The sheet of heads)$/ }).evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await shot('2-sheet');
    await nextLeaf(page);
    await shot('3');
    await page.locator('.creation-group[data-group="bank"]').getByRole('button', { name: /one point fewer$/ }).click();
    await page.locator('.creation-group[data-group="bank"]').evaluate((node) => node.scrollIntoView({ block: 'start' }));
    await shot('3-points');
    await page.locator('.creation-page').evaluate((node) => node.scrollTo(0, node.scrollHeight));
    await shot('3-end');
    await context.close();
  }
});
