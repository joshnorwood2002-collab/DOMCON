// The form a new game begins with, in a real browser, on a phone and on a
// wide page: it opens from the cover already filled in; Next, Next, Open the
// file begins a game about whoever the office entered; filled in as Marta M.
// or as Robin T. the game's first line says so; what cannot be accepted is
// refused in words; a name is only ever text; a disposition placed by hand is
// what the game starts with, and one the rules do not allow cannot be opened;
// the keyboard alone is enough; nothing scrolls sideways; backing out harms
// nothing; and the next time the form arrives filled in with the same person.
// Further down: a second quick press (of a finger, a mouse or a key) is never
// a press of what a button has become; a form left half filled in comes back
// as it was left, and a doctored one is not believed; what the office
// supposes of the person follows the pronouns until something is chosen by
// hand; what a screen reader and the keyboard are given; and how long names,
// large type and narrow columns are set.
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
    // The button that was pressed is gone with the form: the focus is put on the sheet, where the game is read, and is not left on nothing.
    assert.deepEqual(await page.evaluate(() => [document.activeElement?.className, document.activeElement?.getAttribute('role'), document.activeElement?.getAttribute('aria-label')]), ['sheet', 'region', 'The sheet'], 'the focus is on the sheet');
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
  // This test used to expect the game to have the name exactly as the field shows it. Since a forename typed
  // without any capital is entered with one for its first letter, what is pasted here is entered as
  // "He<img src=x one": the field keeps what was typed, and the slip and the game have the name as entered.
  const enteredAs = 'He<img src=x one';
  assert.equal(await written(page, '.entry-sentence').then((text) => text.startsWith(`Somebody must have slandered ${enteredAs} `)), true, 'the name is printed as text');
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
  assert.deepEqual([who.forename, who.letter], [enteredAs, 'M'], 'the game has the name the form showed as it would be entered, unchanged');
  assert.ok((await firstLine(page)).startsWith(`Somebody must have slandered ${enteredAs} M., because`));
  assert.ok((await sheetText(page)).includes(`${enteredAs} M.`), 'and it is read on the sheet as it was entered');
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
  // This used to expect the focus on "one point fewer": the button at its limit handed the focus to its
  // neighbour, and that was the fault, because the next press of the same key then took the point back.
  // The button now keeps the focus, says that it cannot be pressed, and refuses the press.
  const atLimit = (): Promise<{ label: string | null; said: string | null; gone: boolean; score: string }> =>
    page.evaluate(() => {
      const on = document.activeElement as HTMLButtonElement;
      return { label: on.getAttribute('aria-label'), said: on.getAttribute('aria-disabled'), gone: on.disabled, score: document.querySelector('.creation-group[data-group="lodging"] .creation-score-n')?.textContent ?? '' };
    });
  const reached = { label: 'The Lodging: one point more', said: 'true', gone: false, score: '4' };
  assert.deepEqual(await atLimit(), reached, 'the focus stays on the button that was pressed, which says it can do no more and is still a button');
  const leftNow = await written(page, '.creation-left');
  for (const key of ['Enter', 'Space', 'Enter']) {
    await page.keyboard.press(key);
    assert.deepEqual(await atLimit(), reached, `${key} on a button at its limit does nothing, and the focus stays`);
    assert.equal(await written(page, '.creation-left'), leftNow);
  }
  assert.equal(await fewer('lodging').isDisabled(), false, 'the way back is open');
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
    // This used to expect the focus on "The Bank: one point more": at its limit the button gave the focus to
    // its neighbour, so that a second Enter put back the point the first had taken. That was the fault. The
    // focus now stays on the button that was pressed, which says it can do no more, and a second press of
    // Enter or of Space does nothing.
    for (const again of ['Enter', 'Space', 'Enter']) {
      const on = await focused(page);
      assert.equal(on.text, 'The Bank: one point fewer', 'at its limit the button keeps the focus');
      assert.ok(on.ring && on.onScreen, 'and the focus is still drawn on it');
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-disabled')), 'true', 'it says that it cannot be pressed');
      assert.equal(await page.evaluate(() => (document.activeElement as HTMLButtonElement).disabled), false, 'and is still a button the Tab key stops at');
      await page.keyboard.press(again);
      assert.equal(await written(page, '.creation-left'), 'Points left to place: one.', `${again} at the limit takes no point and gives none back`);
      assert.equal(await written(page, '.creation-group[data-group="bank"] .creation-score-n'), '1');
    }
    // The other way: "+" brings the Lodging to its highest, keeps the focus, and a second press does nothing.
    await tabTo(page, called('The Lodging: one point more'), 'the Lodging\u2019s plus', 12);
    for (const [press, score, leftover] of [['Space', '2', 'Points left to place: none.'], ['Enter', '3', 'Points placed beyond the seven: one.'], ['Enter', '4', 'Points placed beyond the seven: two.'], ['Enter', '4', 'Points placed beyond the seven: two.'], ['Space', '4', 'Points placed beyond the seven: two.']] as const) {
      await page.keyboard.press(press);
      assert.equal(await written(page, '.creation-group[data-group="lodging"] .creation-score-n'), score);
      assert.equal(await written(page, '.creation-left'), leftover);
      assert.equal((await focused(page)).text, 'The Lodging: one point more', 'the focus stays on the plus, at its limit too');
    }
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-disabled')), 'true');
    // Back one stop to the minus, which is the way out of the limit; the plus can be pressed again after it.
    await page.keyboard.press('Shift+Tab');
    assert.equal((await focused(page)).text, 'The Lodging: one point fewer', 'the button at its limit is still in the order of the Tab key');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    assert.equal(await written(page, '.creation-group[data-group="lodging"] .creation-score-n'), '2');
    assert.equal(await page.locator('.creation-group[data-group="lodging"]').getByRole('button', { name: /one point more$/ }).getAttribute('aria-disabled'), null, 'away from the limit the plus can be pressed again');
    assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
    // The voice singled out: one stop among the voices, moved by the arrows.
    await tabTo(page, (at) => at.type === 'radio' && at.cls.includes('answer-input'), 'the voice singled out', 12);
    await arrowTo(page, called(/^The Window/), 'the voice singled out', 'ArrowDown');
    await tabTo(page, called('Open the file'), 'Open the file', 12);
    await page.keyboard.press('Enter');
    await page.locator('.sheet .page .e').first().waitFor();
    // The keyboard is not left on nothing when the form goes: the focus is on the sheet, and is drawn there.
    const onSheet = await page.evaluate(() => {
      const on = document.activeElement as HTMLElement;
      const style = getComputedStyle(on);
      return { tag: on.tagName, label: on.getAttribute('aria-label'), role: on.getAttribute('role'), ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 };
    });
    assert.deepEqual(onSheet, { tag: 'DIV', label: 'The sheet', role: 'region', ring: true }, 'after Open the file the focus is on the sheet, with its ring');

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
    // This used to expect a full stop after the name. The name ends in the stop of its letter ("Hugo T."), so
    // the notice read "The office has entered Hugo T..": the expectation had the fault in it. One stop ends both.
    assert.equal(await written(page, '.creation [role="status"].sr'), `The office has entered ${now}`);
    assert.match(await written(page, '.creation [role="status"].sr'), /^The office has entered \S+ \p{Lu}\.$/u, 'one full stop, and only one');
    assert.doesNotMatch(now, /Josef|K\.$/);
    others.add(now);
  }
  assert.ok(others.size >= 3 && !others.has('Marta M.'));
  // Nothing was begun by any of that: Marta M. is still who is remembered.
  assert.equal((await remembered(page))?.who.forename, 'Marta');

  // The form was changed and left: it is kept for this visit as it was left, and would come back so, before
  // anybody remembered. What follows is about the record of the protagonist, so the form left behind is
  // put away first (the form half filled in has tests of its own, further down).
  assert.notEqual(await page.evaluate(() => window.sessionStorage.getItem('matter-of-k.draft')), null, 'the form as it was left is kept for the visit');
  await page.evaluate(() => window.sessionStorage.removeItem('matter-of-k.draft'));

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
  // The leaves were turned: the form is kept again as it was left, with the doctored name tidied on it.
  assert.match(await page.evaluate(() => window.sessionStorage.getItem('matter-of-k.draft') ?? ''), /"forename":"Josef<i>x<\/i>"/);

  // Actual acquittal: nothing remains, and the office enters its own again.
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('button', { name: 'Actual acquittal: destroy the file' }).click();
  await dialog.getByRole('button', { name: 'Destroy the file', exact: true }).click();
  await dialog.getByRole('button', { name: 'Yes: destroy it' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null);
  assert.equal(await page.evaluate(() => window.sessionStorage.getItem('matter-of-k.draft')), null, 'the form half filled in is destroyed with the rest');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.draft')), null, 'and was never among what is kept between visits');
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

// ================================================================ the second press
//
// One button at the foot of the form is Next and then "Open the file", the
// other is Back and then "Back to the cover", and the tabs of the notebook
// appear where the two of them were. A second quick press, of a finger, a
// mouse or a key, must never be a press of what the button has become.

/** Longer than the form lets its buttons rest after a leaf has turned: whatever a second press was going to do has been done by then. */
const LATER = 650;

/** Waits until the screen takes presses again: for a moment after a leaf has turned, or a screen has been put up, it takes none. */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const screen = document.querySelector<HTMLElement>('.stage > *');
    return screen !== null && screen.style.pointerEvents !== 'none' && document.querySelector('.creation-foot.settling, .cover-begin.settling') === null;
  });
}

/** Where the player now stands: on which leaf of the form, on the cover, or in the game and on which tab. */
function standing(page: Page): Promise<{ leaf: string | null; cover: boolean; tab: string | null; dialogs: number; focus: string }> {
  return page.evaluate(() => {
    const on = document.activeElement;
    return {
      leaf: document.querySelector('.creation')?.getAttribute('data-leaf') ?? null,
      cover: document.querySelector('.cover') !== null,
      tab: document.querySelector('.game [role="tab"][aria-selected="true"] .tab-label')?.textContent ?? null,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      focus: on === null || on === document.body ? 'nothing' : (on.getAttribute('aria-label') ?? on.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
    };
  });
}

/** Counts the presses the page is given from now on, wherever they fall. */
async function countPresses(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const kept = window as unknown as { __presses?: number; __counting?: boolean };
    kept.__presses = 0;
    if (kept.__counting) return;
    kept.__counting = true;
    window.addEventListener('pointerdown', () => { kept.__presses = (kept.__presses ?? 0) + 1; }, true);
  });
  return () => page.evaluate(() => (window as unknown as { __presses?: number }).__presses ?? 0);
}

type Twice = 'a double click' | 'two quick clicks' | 'a double tap';

/**
 * Presses a button twice at the same spot, with nothing in between: as a
 * double click (the browser counts the second press as the second), as two
 * clicks each counted as a first, or as two taps of a finger.
 */
async function pressTwice(page: Page, name: string, how: Twice): Promise<void> {
  await settled(page);
  const target = page.getByRole('button', { name, exact: true });
  const box = await target.boundingBox();
  assert.ok(box, `"${name}" is on the page`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const presses = await countPresses(page);
  if (how === 'a double click') await target.dblclick();
  else if (how === 'two quick clicks') {
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
  } else {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  }
  assert.equal(await presses(), 2, `the page was pressed twice (${how} on "${name}")`);
  await page.waitForTimeout(LATER);
}

interface Opened {
  record: number;
  mode: string;
  shown: number;
}

/** How far a game has got: what is on its record, what it waits for, and how much the sheet shows. */
async function howFar(page: Page): Promise<Opened> {
  return { record: await game<number>(page, 'g.state().record.length'), mode: await game<string>(page, 'g.view().mode'), shown: await page.locator('.sheet .page .e').count() };
}

/**
 * How far a game is just after the form has opened the file with one press
 * and nothing else was pressed: to compare a double press with. As the
 * accused given, or as whoever the office entered.
 */
const opened = new Map<string, Promise<Opened>>();
function openedOnce(size: 'phone' | 'desktop', seed: number, accused?: Accused): Promise<Opened> {
  const key = `${size}:${seed}:${accused?.forename ?? ''}`;
  let known = opened.get(key);
  if (!known) {
    known = (async () => {
      const { page, context } = await openGame(harness, size === 'phone' ? PHONE : DESKTOP, `e2e&seed=${seed}`);
      await beginThroughForm(page, accused);
      await page.waitForTimeout(LATER);
      const now = await howFar(page);
      await context.close();
      return now;
    })();
    opened.set(key, known);
  }
  return known;
}

for (const [size, options, how] of [
  ['phone', PHONE, 'a double click'],
  ['phone', PHONE, 'two quick clicks'],
  ['phone', PHONE, 'a double tap'],
  ['desktop', DESKTOP, 'a double click'],
] as const) {
  test(`${how} on Next, on Back and on Open the file (${size}) turns one leaf, loses no game in progress, and opens the game on the Sheet`, async () => {
    const seed = 7;
    const once = await openedOnce(size, seed, MARTA);
    const { page, context, errors } = await openGame(harness, options, `e2e&seed=${seed}`);
    // A game in progress, to be lost only by an "Open the file" that was meant.
    await begin(page);
    for (let turn = 0; turn < 6; turn++) await playStep(page, turn);
    await page.reload();
    await ready(page);
    const save = await page.evaluate(() => window.localStorage.getItem('matter-of-k.save'));
    assert.ok(save !== null && save.length > 100, 'there is a game in progress');
    await openForm(page);
    await fillParticulars(page, MARTA);

    // ---- leaf 1: the second press does not turn leaf 2 as well.
    await pressTwice(page, 'Next', how);
    assert.deepEqual(await standing(page), { leaf: '2', cover: false, tab: null, dialogs: 0, focus: 'Leaf 2 of 3. Description of the person' }, 'leaf 2 is showing, with the focus on its heading');

    // ---- leaf 2: the button has become "Open the file" under the second press, and the file is not opened.
    await pressTwice(page, 'Next', how);
    assert.deepEqual(await standing(page), { leaf: '3', cover: false, tab: null, dialogs: 0, focus: 'Leaf 3 of 3. Disposition' }, 'leaf 3 is showing: the accused sees the disposition before anything is opened');
    assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'no game was begun');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), save, 'the game in progress is as it was');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null, 'and nobody was made');
    assert.equal(await page.getByRole('button', { name: 'Open the file', exact: true }).count(), 1, 'the button waits to be pressed on purpose');

    // ---- back on leaf 2: the other button has become "Back to the cover" under the second press, and the form is not left.
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await pressTwice(page, 'Back', how);
    assert.deepEqual(await standing(page), { leaf: '1', cover: false, tab: null, dialogs: 0, focus: 'Leaf 1 of 3. Particulars of the accused' }, 'leaf 1 is showing, not the cover');
    assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Marta', 'and what was entered is still there');

    // ---- the last leaf: the tabs of the notebook come up under the second press, and none of them is pressed.
    await nextLeaf(page);
    await nextLeaf(page);
    await pressTwice(page, 'Open the file', how);
    const now = await standing(page);
    assert.deepEqual({ leaf: now.leaf, cover: now.cover, tab: now.tab, dialogs: now.dialogs }, { leaf: null, cover: false, tab: 'Sheet', dialogs: 0 }, 'the game is open on the Sheet');
    assert.equal(await page.locator('#tab-sheet').isVisible(), true, 'the sheet is showing');
    assert.equal(await page.locator('#tab-panel').isVisible(), false, 'and no other tab is');
    assert.equal(await game<string>(page, 'g.state().who.forename'), 'Marta');
    // Nothing in the game was pressed by the second press either: it is where one press leaves it.
    assert.deepEqual(await howFar(page), once, 'the game is where a single press of the button leaves it');
    assert.equal(now.focus, 'The sheet', 'the focus is on the sheet');
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('a key held down, or pressed again at once, is one press: on Next, in a field, on Open the file and on Back to the cover', async () => {
  const seed = 7;
  const once = await openedOnce('desktop', seed);
  const hold = async (page: Page, key: string, repeats = 8): Promise<void> => {
    // The key goes down and repeats as a held key does, and is let go.
    for (let n = 0; n < repeats; n++) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };
  /** How far the game is after one press of Enter on the sheet, once the sheet has been seen. */
  let afterOnePress: Opened | null = null;
  {
    const { page, context, errors } = await openGame(harness, DESKTOP, `e2e&seed=${seed}`);
    // Enter held on Begin opens the form and presses nothing on it.
    await page.getByRole('button', { name: 'Begin', exact: true }).focus();
    await hold(page, 'Enter');
    assert.deepEqual(await standing(page), { leaf: '1', cover: false, tab: null, dialogs: 0, focus: 'Leaf 1 of 3. Particulars of the accused' });
    // Enter held in a field turns one leaf.
    await page.getByRole('textbox', { name: 'Forename' }).focus();
    await hold(page, 'Enter');
    assert.equal((await standing(page)).leaf, '2', 'Enter held in the forename turns to leaf 2 and no further');
    // Enter held on Next turns one leaf; so does Space.
    await page.getByRole('button', { name: 'Back', exact: true }).focus();
    await hold(page, 'Space');
    assert.equal((await standing(page)).leaf, '1', 'Space held on Back turns back one leaf, and does not leave the form');
    await page.getByRole('button', { name: 'Next', exact: true }).focus();
    await hold(page, 'Enter');
    assert.equal((await standing(page)).leaf, '2', 'Enter held on Next turns to leaf 2 and no further');
    await page.getByRole('button', { name: 'Next', exact: true }).focus();
    await hold(page, 'Space');
    assert.equal((await standing(page)).leaf, '3', 'Space held on Next turns to leaf 3, and does not open the file');
    assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted');
    // Enter held on "Open the file" opens it, and reads nothing on: the lines of the sheet wait for a press of their own.
    await page.getByRole('button', { name: 'Open the file', exact: true }).focus();
    await hold(page, 'Enter', 12);
    // Pressed again at once, before the sheet has been seen: nothing.
    await page.keyboard.press('Enter');
    await page.locator('.sheet .page .e').first().waitFor();
    assert.equal((await standing(page)).focus, 'The sheet', 'the focus is on the sheet, not lost on the body');
    await page.waitForTimeout(LATER);
    assert.deepEqual(await howFar(page), once, 'no line was read on by the key that opened the file: the game is where one press leaves it');
    // Once the sheet has been seen, the same key reads on from where the focus is.
    await page.keyboard.press('Enter');
    await page.waitForTimeout(LATER);
    const read = await howFar(page);
    assert.ok(read.record > once.record || read.shown > once.shown, `Enter on the sheet brings the next line (${JSON.stringify(once)} then ${JSON.stringify(read)})`);
    afterOnePress = read;
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    // The same with Space, which presses a button as it comes up: held on "Open the file" and pressed again at once.
    const { page, context, errors } = await openGame(harness, DESKTOP, `e2e&seed=${seed}`);
    await openForm(page);
    await nextLeaf(page);
    await nextLeaf(page);
    await page.getByRole('button', { name: 'Open the file', exact: true }).focus();
    await hold(page, 'Space', 12);
    await page.keyboard.press('Space');
    await page.locator('.sheet .page .e').first().waitFor();
    assert.equal((await standing(page)).focus, 'The sheet');
    await page.waitForTimeout(LATER);
    assert.deepEqual(await howFar(page), once, 'no line was read on by a second press of Space: the game is where one press leaves it');
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    // It is one press that is let rest, of the key that opened the file, and no more. Somebody who reads on by
    // the keyboard as fast as the keys can be pressed is not kept waiting; and the tests that play by the
    // keyboard alone, which count their presses, lose one press and not as many as the machine can make in the time.
    const { page, context, errors } = await openGame(harness, DESKTOP, `e2e&seed=${seed}`);
    await openForm(page);
    await nextLeaf(page);
    await nextLeaf(page);
    await page.evaluate(() => {
      const times: number[] = [];
      (window as unknown as { __enters: number[] }).__enters = times;
      window.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.repeat) times.push(performance.now()); }, true);
    });
    await page.getByRole('button', { name: 'Open the file', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.sheet .continue:visible').first().waitFor();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const times = await page.evaluate(() => (window as unknown as { __enters: number[] }).__enters);
    assert.equal(times.length, 3);
    assert.ok((times[2] ?? 0) - (times[0] ?? 0) < 300, `the three presses came within the moment the new screen is let settle (${Math.round((times[2] ?? 0) - (times[0] ?? 0))} ms; if the machine was too slow for that, this says nothing)`);
    await page.waitForTimeout(LATER);
    assert.deepEqual(await howFar(page), afterOnePress, 'the second press of Enter was let rest and the third read on: the game is where one press of Enter on the sheet leaves it');
    assert.equal((await standing(page)).tab, 'Sheet');
    assert.deepEqual(errors, []);
    await context.close();
  }
  for (const key of ['Enter', 'Space']) {
    // A key pressed after a finger or a mouse opened the file is no second press of anything: it is a press of
    // its own, and reads on, however soon it comes. (The tests elsewhere that open the file with a click and
    // then play by the keyboard at once depend on it.)
    const { page, context, errors } = await openGame(harness, DESKTOP, `e2e&seed=${seed}`);
    await openForm(page);
    await nextLeaf(page);
    await nextLeaf(page);
    await openTheFile(page);
    await page.keyboard.press(key);
    await page.waitForTimeout(LATER);
    assert.deepEqual(await howFar(page), afterOnePress, `${key} pressed at once after a click opened the file reads on: the game is where one press of a key on the sheet leaves it`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    const { page, context, errors } = await openGame(harness, DESKTOP, `e2e&seed=${seed}`);
    await openForm(page);
    await page.getByRole('textbox', { name: 'Forename' }).fill('Ottla');
    // Enter held on "Back to the cover" goes to the cover and stays there: Begin, which has the focus, is not pressed by it.
    await page.getByRole('button', { name: 'Back to the cover' }).focus();
    await hold(page, 'Enter', 12);
    assert.deepEqual(await standing(page), { leaf: null, cover: true, tab: null, dialogs: 0, focus: 'Begin' }, 'the cover is showing, with the focus on Begin');
    // Nor by the same key pressed again at once.
    await page.keyboard.press('Enter');
    assert.deepEqual(await standing(page), { leaf: null, cover: true, tab: null, dialogs: 0, focus: 'Begin' });
    // But the keyboard is not dead: a press that is meant opens the form again.
    await page.waitForTimeout(LATER);
    await page.keyboard.press('Enter');
    await leafHeading(page, /Particulars of the accused/).waitFor();
    assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Ottla', 'as it was left');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('on the cover a second press of Begin does not throw away the game in progress, and a second press of Back to the cover presses nothing there', async () => {
  for (const [options, how] of [[PHONE, 'a double tap'], [DESKTOP, 'two quick clicks']] as const) {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=7');
    await begin(page);
    for (let turn = 0; turn < 6; turn++) await playStep(page, turn);
    await page.reload();
    await ready(page);
    const save = await page.evaluate(() => window.localStorage.getItem('matter-of-k.save'));
    // Begin over a game in progress asks to be pressed again. The second press of a double press is not that press.
    await pressTwice(page, 'Begin', how);
    assert.deepEqual(await standing(page), { leaf: null, cover: true, tab: null, dialogs: 0, focus: 'Begin again: the file in progress is lost' }, `${how} on Begin only asks`);
    assert.equal(await page.getByRole('button', { name: 'Begin again: the file in progress is lost' }).count(), 1);
    // Pressed on purpose, it opens the form; the game in progress is still there until a file is opened.
    await page.getByRole('button', { name: 'Begin again: the file in progress is lost' }).click();
    await leafHeading(page, /Particulars of the accused/).waitFor();
    assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), save);
    // "Back to the cover", twice: the cover, and nothing on it pressed (Begin, Settings and the Archive lie where the foot was).
    await pressTwice(page, 'Back to the cover', how);
    assert.deepEqual(await standing(page), { leaf: null, cover: true, tab: null, dialogs: 0, focus: 'Begin' }, `${how} on Back to the cover goes to the cover and presses nothing on it`);
    assert.equal(await page.getByRole('button', { name: /^Resume/ }).count(), 1, 'Resume is still offered');
    assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.save')), save);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // With no game in progress Begin opens the form at once, and the second press of a double press presses nothing on it.
  for (const [options, how] of [[PHONE, 'a double tap'], [DESKTOP, 'a double click'], [DESKTOP, 'two quick clicks']] as const) {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=7');
    const office = await (async () => {
      const other = await openGame(harness, options, 'e2e&seed=7');
      await openForm(other.page);
      const leaf = { name: await written(other.page, '.creation-name'), line: await written(other.page, '.creation-line'), card: await other.page.locator('.creation-card').innerHTML() };
      await other.context.close();
      return leaf;
    })();
    await pressTwice(page, 'Begin', how);
    assert.deepEqual(await standing(page), { leaf: '1', cover: false, tab: null, dialogs: 0, focus: 'Leaf 1 of 3. Particulars of the accused' }, `${how} on Begin opens the form on its first leaf`);
    assert.deepEqual({ name: await written(page, '.creation-name'), line: await written(page, '.creation-line'), card: await page.locator('.creation-card').innerHTML() }, office, 'and nothing on the form was changed by the second press');
    assert.equal(await page.evaluate(() => window.sessionStorage.getItem('matter-of-k.draft')), null);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ the form half filled in

interface KeptForm {
  typed: { forename: string; letter: string; address: string; pronouns: string };
  appearance: { face: string; drawing: string | null; look: Record<string, string> };
  disposition: { scores: Record<string, number>; signature: string | null } | null;
  leaf: number;
  byHand: boolean;
}

/** The form as it is kept for the visit, read out of the tab's own storage. */
function keptForm(page: Page): Promise<KeptForm | null> {
  return page.evaluate(() => JSON.parse(window.sessionStorage.getItem('matter-of-k.draft') ?? 'null') as KeptForm | null);
}

/** What the head of the form shows of the accused. */
async function headOfForm(page: Page): Promise<{ name: string; line: string; card: string }> {
  return { name: await written(page, '.creation-name'), line: await written(page, '.creation-line'), card: await page.locator('.creation-card').innerHTML() };
}

test('a form left half filled in comes back as it was left: from the cover, and after the page is loaded again on the leaf it was left on; it is kept in the tab only', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  const office = await headOfForm(page);
  // A form that was only looked at is not a draft of anything.
  assert.equal(await keptForm(page), null, 'opening the form keeps nothing');
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  assert.equal(await keptForm(page), null, 'nor does leaving it untouched');
  await openForm(page);
  assert.deepEqual(await headOfForm(page), office);

  // All three leaves are filled in, and the last is left unfinished: one point is not placed.
  await fillParticulars(page, { forename: 'Ottla', letter: 'D', address: 'doktor', pronouns: 'they' });
  await nextLeaf(page);
  await headsDrawn(page);
  await pickHead(page, 9);
  await dress(page, 'hair', 'plait');
  await nextLeaf(page);
  await setDisposition(page, { scores: { bank: 3, lodging: 2, attic: 1 }, signature: 'ledger' });
  assert.equal(await written(page, '.creation-left'), 'Points left to place: one.');
  const left = await headOfForm(page);
  assert.equal(left.name, 'Ottla D.');

  const kept = await keptForm(page);
  assert.deepEqual(kept?.typed, { forename: 'Ottla', letter: 'D', address: 'doktor', pronouns: 'they' });
  assert.equal(kept?.appearance.face, '9');
  assert.equal(kept?.appearance.look['hair'], 'plait');
  assert.deepEqual(kept?.disposition, { scores: { bank: 3, lodging: 2, attic: 1 }, signature: 'ledger' });
  assert.deepEqual([kept?.leaf, kept?.byHand], [2, true], 'the leaf it stands on, counted from nought, and that the description was chosen by hand');
  // It is in the tab's own storage, and nothing of it is among what is kept between visits.
  const forGood = await page.evaluate(() => Object.keys(window.localStorage).map((key) => `${key}=${window.localStorage.getItem(key) ?? ''}`).join('\n'));
  assert.doesNotMatch(forGood, /draft|Ottla/, 'nothing of the form is in the storage that outlives the tab');
  assert.equal(await page.evaluate(() => window.localStorage.getItem('matter-of-k.accused')), null, 'and nobody is remembered who was not made');

  const asLeft = async (where: string): Promise<void> => {
    // Called on leaf 3; goes back through the leaves and returns to leaf 3.
    assert.deepEqual(await page.locator('.creation-score-n').allInnerTexts(), ['3', '2', '1'], `${where}: the points`);
    assert.equal(await page.locator('.voice-pick[data-voice="ledger"]').getByRole('radio').isChecked(), true, `${where}: the voice singled out`);
    assert.equal(await written(page, '.creation-left'), 'Points left to place: one.', `${where}: what is still to be placed`);
    assert.equal(await page.getByRole('radiogroup', { name: /^Ready-made/ }).getByRole('radio', { checked: true }).getAttribute('value'), 'own');
    assert.deepEqual(await headOfForm(page), left, `${where}: the head of the form`);
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await headsDrawn(page);
    assert.equal(await page.getByRole('radio', { name: 'Head 9', exact: true }).isChecked(), true, `${where}: the head`);
    assert.equal(await written(page, '.wardrobe-group[data-key="hair"] .wardrobe-value'), 'In a plait', `${where}: the wardrobe`);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Ottla', `${where}: the forename`);
    assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'D', `${where}: the letter`);
    assert.equal(await page.getByRole('radio', { name: 'Doktor', exact: true }).isChecked(), true, `${where}: the form of address`);
    assert.equal(await page.getByRole('radio', { name: 'they', exact: true }).isChecked(), true, `${where}: the pronouns`);
    await nextLeaf(page);
    await nextLeaf(page);
  };

  // ---- back to the cover, and Begin again: the form is as it was left, on leaf 1, where the way to the cover is.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await leafHeading(page, /Particulars of the accused/).waitFor();
  assert.equal((await standing(page)).leaf, '1');
  assert.equal(await page.getByRole('textbox', { name: 'Forename' }).inputValue(), 'Ottla', 'what was entered is shown again');
  await nextLeaf(page);
  await nextLeaf(page);
  await asLeft('after the cover');

  // ---- the page is loaded again on leaf 3: the form opens on leaf 3, as it was left.
  await page.reload();
  await ready(page);
  assert.equal((await standing(page)).cover, true, 'a page loaded again begins at the cover');
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await leafHeading(page, /Disposition/).waitFor();
  assert.deepEqual(await standing(page), { leaf: '3', cover: false, tab: null, dialogs: 0, focus: 'Leaf 3 of 3. Disposition' }, 'the form opens on the leaf it was left on, with the focus on its heading');
  assert.equal(await written(page, '.creation-count'), 'Leaf 3 of 3');
  assert.equal(await page.getByRole('button', { name: 'Open the file', exact: true }).count(), 1);
  await asLeft('after the page was loaded again');

  // ---- another tab of the same browser has what is kept between visits, and not this form.
  const other = await context.newPage();
  await other.goto(page.url());
  await ready(other);
  await openForm(other);
  assert.deepEqual(await headOfForm(other), office, 'another tab begins with the office\u2019s own entry');
  await other.close();

  // ---- unfinished, it cannot be opened; finished, it is opened as it was filled in, and is a draft no longer.
  await settled(page);
  await page.getByRole('button', { name: 'Open the file', exact: true }).click();
  assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'a point is still to be placed');
  await setDisposition(page, { scores: { bank: 3, lodging: 2, attic: 2 }, signature: 'ledger' });
  await openTheFile(page);
  assert.equal(await keptForm(page), null, 'once the file is opened, no draft is kept');
  assert.deepEqual(await game(page, '(({ forename, letter, address, pronouns }) => ({ forename, letter, address, pronouns }))(g.state().who)'), { forename: 'Ottla', letter: 'D', address: 'doktor', pronouns: 'they' });
  assert.equal(await game<string>(page, 'g.state().who.appearance.face'), '9');
  assert.equal(await game<string>(page, 'g.state().who.appearance.look.hair'), 'plait');
  assert.deepEqual(await game(page, 'g.state().scores'), { bank: 3, lodging: 2, attic: 2 });
  assert.equal(await game(page, 'g.state().signature'), 'ledger');
  // The next form arrives with the person now remembered, on its first leaf.
  await page.reload();
  await ready(page);
  await openForm(page);
  assert.equal((await standing(page)).leaf, '1');
  assert.equal(await written(page, '.creation-name'), 'Ottla D.');
  assert.deepEqual(errors, []);
  await context.close();
});

test('a form left on its last leaf is opened as it was filled in, though its other leaves were never turned to; with the forename missing, the last button turns back to it', async () => {
  const leftOnTheLast = (forename: string) => ({ format: 1, typed: { forename, letter: 'D', address: 'doktor', pronouns: 'they' }, appearance: { face: '9', drawing: null, look: { hair: 'plait' } }, disposition: { scores: { bank: 3, lodging: 2, attic: 2 }, signature: 'ledger' }, leaf: 2, byHand: true });
  const madeAsLeft = async (page: Page): Promise<void> => {
    assert.deepEqual(await game(page, '(({ forename, letter, address, pronouns }) => ({ forename, letter, address, pronouns }))(g.state().who)'), { forename: 'Ottla', letter: 'D', address: 'doktor', pronouns: 'they' });
    assert.deepEqual([await game<string>(page, 'g.state().who.appearance.face'), await game<string>(page, 'g.state().who.appearance.look.hair')], ['9', 'plait']);
    assert.deepEqual(await game(page, 'g.state().scores'), { bank: 3, lodging: 2, attic: 2 });
    assert.equal(await game(page, 'g.state().signature'), 'ledger');
    assert.equal(await keptForm(page), null);
  };
  {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await page.evaluate((value) => window.sessionStorage.setItem('matter-of-k.draft', JSON.stringify(value)), leftOnTheLast('Ottla'));
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await leafHeading(page, /Disposition/).waitFor();
    assert.equal(await written(page, '.creation-name'), 'Ottla D.');
    // The first two leaves have never been shown, and are looked over all the same.
    await openTheFile(page);
    await madeAsLeft(page);
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await page.evaluate((value) => window.sessionStorage.setItem('matter-of-k.draft', JSON.stringify(value)), leftOnTheLast(''));
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await leafHeading(page, /Disposition/).waitFor();
    assert.equal(await written(page, '.creation-name'), 'Not yet entered');
    await settled(page);
    await page.getByRole('button', { name: 'Open the file', exact: true }).click();
    await leafHeading(page, /Particulars of the accused/).waitFor();
    assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'no file is opened without a forename');
    assert.equal(await written(page, '.field-forename .field-error'), 'A forename is required.');
    const forename = page.getByRole('textbox', { name: 'Forename' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), await forename.getAttribute('id'), 'the form turns back to the field that is empty');
    assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'D', 'and the rest of the leaf is as it was left');
    assert.equal(await page.getByRole('radio', { name: 'they', exact: true }).isChecked(), true);
    await forename.fill('Ottla');
    await nextLeaf(page);
    await nextLeaf(page);
    await openTheFile(page);
    await madeAsLeft(page);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('a doctored draft is never believed: rubbish is no draft, markup stays text, and what the script has not is the office\u2019s own instead', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
  await openForm(page);
  const office = await headOfForm(page);
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  // The draft is read when Begin is pressed. Rubbish in its place is no draft: the form arrives as the office entered it.
  // (Every other kind of rubbish is tried without a browser, in src/ui/accused.test.ts.)
  const rubbish = ['not json', 'null', '[]', '{"typed":{"forename":7,"letter":"M"}}', '"<img src=x onerror=window.__struck=1>"', `{"typed":{"forename":"Marta","letter":"M"},"pad":"${'x'.repeat(30_000)}"}`];
  for (const text of rubbish) {
    await page.evaluate((value) => window.sessionStorage.setItem('matter-of-k.draft', value), text);
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await leafHeading(page, /Particulars of the accused/).waitFor();
    assert.deepEqual(await headOfForm(page), office, `no draft: ${text.slice(0, 40)}`);
    await page.getByRole('button', { name: 'Back to the cover' }).click();
  }

  // A draft that has been tampered with: every part of it is tidied or refused, each for itself.
  const doctored = {
    typed: { forename: '{Mar}tha<img src=x onerror="window.__struck=1"><b>x</b>', letter: '<{m}>', address: 'contessa', pronouns: 'it' },
    appearance: { face: '"><script>window.__struck=2</script>', drawing: '../../x', look: { hair: '<b>bold</b>' } },
    disposition: { scores: { bank: 99, lodging: -1, attic: 2 }, signature: 'accused' },
    leaf: 99,
    byHand: 'yes',
  };
  await page.evaluate((value) => window.sessionStorage.setItem('matter-of-k.draft', JSON.stringify(value)), doctored);
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await leafHeading(page, /Particulars of the accused/).waitFor();
  assert.equal((await standing(page)).leaf, '1', 'a leaf the form has not is its first');
  const forename = await page.getByRole('textbox', { name: 'Forename' }).inputValue();
  assert.equal(forename, 'Martha<img src=x', 'the forename is cut and kept as the game would keep it, as text');
  assert.equal(await page.getByRole('textbox', { name: 'Surname' }).inputValue(), 'M');
  assert.deepEqual(await page.evaluate(() => ({ made: document.querySelectorAll('#app img, #app b, #app script, #app [onerror]').length, struck: (window as unknown as { __struck?: unknown }).__struck })), { made: 0, struck: undefined }, 'nothing in the draft became an element');
  assert.ok((await written(page, '.entry-sentence')).startsWith('Somebody must have slandered Martha<img src=x M., because'), 'and the name is printed as text');
  await assertNoBraces(page, 'leaf 1, from a doctored draft');
  assert.equal(await written(page, '.creation-line'), office.line, 'a form of address and pronouns the script has not are the office\u2019s own');
  assert.equal(await page.locator('.creation-card').innerHTML(), office.card, 'and so is a face that is no face');
  await nextLeaf(page);
  await headsDrawn(page);
  assert.equal(await page.getByRole('radiogroup', { name: 'The head' }).getByRole('radio', { checked: true }).count(), 1);
  await assertNoBraces(page, 'leaf 2, from a doctored draft');
  await nextLeaf(page);
  assert.equal(await written(page, '.creation-left'), 'Points left to place: none.', 'a disposition outside the rules is not taken from the draft');
  assert.equal(await page.locator('.creation-problems').isHidden(), true);
  assert.equal(await page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio', { checked: true }).count(), 1);
  // What is "by hand" only if it plainly says so: the office still supposes for this form.
  assert.equal((await keptForm(page))?.byHand, false);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a remembered record with no voice singled out comes back with one; and a form left with none says so, and cannot be opened until one is chosen', async () => {
  const marta = { forename: 'Marta', letter: 'M', address: 'fraulein', pronouns: 'she', appearance: { face: '7', drawing: null, look: {} } };
  {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await page.evaluate((who) => window.localStorage.setItem('matter-of-k.accused', JSON.stringify({ format: 1, who, disposition: { scores: { bank: 2, lodging: 3, attic: 2 }, signature: null } })), marta);
    await openForm(page);
    assert.equal(await written(page, '.creation-name'), 'Marta M.', 'the record is taken');
    await nextLeaf(page);
    await nextLeaf(page);
    assert.deepEqual(await page.locator('.creation-score-n').allInnerTexts(), ['2', '3', '2'], 'with its points');
    const singled = page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio', { checked: true });
    assert.equal(await singled.count(), 1, 'one voice is singled out, as the form always has it');
    assert.equal(await singled.getAttribute('value'), 'nightshirt', 'the first voice that can be taught of the group with the most points');
    assert.equal(await page.locator('.creation-problems').isHidden(), true);
    await openTheFile(page);
    assert.equal(await game(page, 'g.state().signature'), 'nightshirt');
    assert.equal(await game<number>(page, 'g.engine.rating("nightshirt")'), 4, 'and it begins one higher, as a voice singled out does');
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await page.evaluate((who) => {
      const { appearance, ...typed } = who;
      window.sessionStorage.setItem('matter-of-k.draft', JSON.stringify({ format: 1, typed, appearance, disposition: { scores: { bank: 2, lodging: 3, attic: 2 }, signature: null }, leaf: 2, byHand: true }));
    }, marta);
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await leafHeading(page, /Disposition/).waitFor();
    assert.equal(await written(page, '.creation-left'), 'Points left to place: none.');
    assert.equal(await page.getByRole('radiogroup', { name: 'The voice singled out' }).getByRole('radio', { checked: true }).count(), 0, 'the form was left with no voice singled out');
    const problems = page.locator('.creation-problems');
    assert.equal(await problems.isVisible(), true);
    assert.deepEqual(await problems.locator('li').allInnerTexts(), ['No voice has been singled out: the accused is to choose one.']);
    await settled(page);
    await page.getByRole('button', { name: 'Open the file', exact: true }).click();
    assert.equal(await game<string>(page, 'g.view().mode'), 'unstarted', 'no game is begun without one');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('creation-problems')), true, 'the button points at what stands in the way');
    await page.locator('.voice-pick[data-voice="window"]').getByRole('radio').check();
    assert.equal(await problems.isHidden(), true);
    await openTheFile(page);
    assert.equal(await game(page, 'g.state().signature'), 'window');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ what the office supposes of the person

/** What is chosen on leaf 2, in the art's own words: the head and every answer of the wardrobe. */
function described(page: Page): Promise<{ head: string; look: Record<string, string> }> {
  return page.evaluate(() => {
    const look: Record<string, string> = {};
    for (const group of document.querySelectorAll<HTMLElement>('.wardrobe-group')) look[group.dataset['key'] ?? ''] = group.querySelector<HTMLInputElement>('input:checked')?.value ?? '';
    return { head: document.querySelector<HTMLInputElement>('.heads-sheet input:checked')?.value ?? '', look };
  });
}

/** What the office supposes of somebody the file calls he, she or they: the answers it draws from (src/ui/accused.ts). */
const SUPPOSED = {
  he: { hair: ['short', 'cropped', 'parted', 'quiff', 'tousled', 'curls', 'bald'], face: ['clean', 'stubble', 'moustache', 'goatee', 'full_beard', 'whiskers'], head: ['bare', 'bowler', 'cap'], dress: ['suit', 'frock_coat', 'overcoat', 'travelling_suit', 'jumper'] },
  she: { hair: ['bob', 'long', 'plait', 'bun', 'curls', 'tousled'], face: ['clean'], head: ['bare', 'kerchief', 'shawl'], dress: ['blouse', 'dress', 'apron', 'overcoat', 'travelling_suit'] },
  they: { hair: ['short', 'cropped', 'parted', 'tousled', 'curls', 'bob', 'long'], face: ['clean'], head: ['bare', 'cap'], dress: ['suit', 'overcoat', 'travelling_suit', 'jumper', 'blouse', 'smock'] },
} as const;

/** True when a face can be made out in a look: the rule the office and the draughtsman keep to. */
function canBeRead(look: Record<string, string>): boolean {
  if (look['skin'] === 'blue') return false;
  if (look['skin'] !== 'graphite') return true;
  return look['medium'] !== 'pencil' && look['ground'] !== 'hatch' && look['eyes'] !== 'hollow' && look['eyes'] !== 'shadowed';
}

test('when the pronouns are corrected and nothing of the description was chosen by hand, the office supposes the description again for them', async () => {
  // Seed 7: the office enters a man with a moustache and an overcoat, as in the finding this answers.
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=7');
  await openForm(page);
  const pronouns = (which: 'he' | 'she' | 'they') => page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { name: which, exact: true });
  assert.equal(await pronouns('he').isChecked(), true, 'the office entered a man');
  const first = await headOfForm(page);
  await nextLeaf(page);
  await headsDrawn(page);
  const asHe = await described(page);
  for (const key of ['hair', 'face', 'head', 'dress'] as const) assert.ok((SUPPOSED.he[key] as readonly string[]).includes(asHe.look[key] ?? ''), `supposed of a man: ${key} ${asHe.look[key]}`);
  assert.notEqual(asHe.look['face'], 'clean', 'this one has a beard of some kind, which is what would be wrong on Marta M.');
  await settled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // Corrected to "she": supposed again, said so, and drawn so on the card.
  await fillParticulars(page, MARTA);
  assert.equal(await written(page, '.creation [role="status"].sr'), 'The office has supposed the description of the person again, for \u201Cshe\u201D.');
  const asMarta = await headOfForm(page);
  assert.notEqual(asMarta.card, first.card, 'the card is drawn again');
  await nextLeaf(page);
  await headsDrawn(page);
  const asShe = await described(page);
  assert.equal(asShe.head, asHe.head, 'the head stays: it is the dress and the hair that are supposed again');
  assert.equal(asShe.look['face'], 'clean', 'no beard is supposed of her');
  for (const key of ['hair', 'face', 'head', 'dress'] as const) assert.ok((SUPPOSED.she[key] as readonly string[]).includes(asShe.look[key] ?? ''), `supposed of a woman: ${key} ${asShe.look[key]}`);
  assert.ok(canBeRead(asShe.look), 'and her face can be read');
  assert.equal(await page.locator('.creation-card').innerHTML(), await page.locator(`.heads-office .head-card:has(input[value="${asShe.head}"]) .head-face`).innerHTML(), 'the sheet of heads is drawn with the description now supposed');
  assert.deepEqual([(await keptForm(page))?.byHand, (await keptForm(page))?.appearance.look['face']], [false, 'clean'], 'nothing of it was chosen by hand, and that is kept with the form');
  await settled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  // "they": supposed again. Back to "he": the first description again, exactly.
  await pronouns('they').check();
  await nextLeaf(page);
  await headsDrawn(page);
  const asThey = await described(page);
  for (const key of ['hair', 'face', 'head', 'dress'] as const) assert.ok((SUPPOSED.they[key] as readonly string[]).includes(asThey.look[key] ?? ''), `supposed of somebody the file calls they: ${key} ${asThey.look[key]}`);
  await settled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await pronouns('he').check();
  await nextLeaf(page);
  await headsDrawn(page);
  assert.deepEqual(await described(page), asHe, 'corrected back, the description is the one first supposed');
  await settled(page);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await pronouns('she').check();
  assert.equal((await headOfForm(page)).card, asMarta.card, 'and each is supposed the same every time');

  // The form is left and opened again: the office is still only supposing.
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  await page.getByRole('button', { name: 'Begin', exact: true }).click();
  await leafHeading(page, /Particulars of the accused/).waitFor();
  assert.equal((await headOfForm(page)).card, asMarta.card);
  await pronouns('they').check();
  assert.notEqual((await headOfForm(page)).card, asMarta.card, 'a form that comes back from the cover is supposed again as before');
  await pronouns('she').check();

  // The game begins with what was supposed for her.
  await nextLeaf(page);
  await nextLeaf(page);
  await openTheFile(page);
  const look = await game<Record<string, string>>(page, 'g.state().who.appearance.look');
  assert.deepEqual(look, asShe.look, 'the game has the description supposed for her');
  assert.equal(look['face'], 'clean');
  assert.deepEqual(errors, []);
  await context.close();
});

test('once anything of the description was chosen by hand it is never changed behind the accused\u2019s back; nor is somebody remembered supposed again', async () => {
  const pronounsOf = (page: Page, which: 'he' | 'she' | 'they') => page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { name: which, exact: true });
  /** Corrects the pronouns twice over on leaf 1 and says whether the card or the description changed at all. */
  const unchangedBy = async (page: Page, what: string): Promise<void> => {
    await headsDrawn(page);
    const before = await described(page);
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    const card = (await headOfForm(page)).card;
    await page.evaluate(() => { const status = document.querySelector('.creation [role="status"].sr'); if (status) status.textContent = ''; });
    for (const which of ['she', 'they', 'he', 'she'] as const) {
      await pronounsOf(page, which).check();
      assert.equal((await headOfForm(page)).card, card, `${what}: the card is not drawn again when the pronouns become "${which}"`);
    }
    assert.equal(await written(page, '.creation [role="status"].sr'), '', `${what}: and nothing is said to have been supposed`);
    await nextLeaf(page);
    await headsDrawn(page);
    assert.deepEqual(await described(page), before, `${what}: the description is as it was chosen`);
    assert.equal((await keptForm(page))?.byHand, true);
  };
  {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=7');
    // ---- a head chosen by hand
    await openForm(page);
    await nextLeaf(page);
    await headsDrawn(page);
    const chosen = (await described(page)).head === 'o:5' ? 6 : 5;
    await pickHead(page, chosen);
    await unchangedBy(page, 'a head chosen by hand');
    assert.equal((await described(page)).look['face'], 'moustache', 'the moustache the accused has seen and kept is still there');

    // ---- the office enters somebody else: its own supposing again, until an answer of the wardrobe is chosen
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Have the office enter somebody else' }).click();
    assert.equal((await keptForm(page))?.byHand, false, 'somebody else is the office\u2019s own supposing again');
    const somebody = await headOfForm(page);
    const other = (await pronounsOf(page, 'she').isChecked()) ? 'he' : 'she';
    await pronounsOf(page, other).check();
    assert.notEqual((await headOfForm(page)).card, somebody.card, 'and is supposed again when the pronouns are corrected');
    await nextLeaf(page);
    await headsDrawn(page);
    const hair = (await described(page)).look['hair'];
    await dress(page, 'hair', hair === 'bald' ? 'bun' : 'bald');
    await unchangedBy(page, 'an answer of the wardrobe chosen by hand');

    // ---- the draughtsman asked to decide: what he decided has been seen, and stays
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Have the office enter somebody else' }).click();
    await nextLeaf(page);
    await headsDrawn(page);
    await page.getByRole('button', { name: 'Let the draughtsman decide' }).click();
    await unchangedBy(page, 'the draughtsman\u2019s decision');

    // ---- left and opened again, it is still the accused's own
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Back to the cover' }).click();
    await page.getByRole('button', { name: 'Begin', exact: true }).click();
    await leafHeading(page, /Particulars of the accused/).waitFor();
    await nextLeaf(page);
    await unchangedBy(page, 'a form that comes back from the cover');
    assert.deepEqual(errors, []);
    await context.close();
  }
  {
    // ---- somebody remembered was made by hand, every part of them
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=7');
    await beginThroughForm(page, { ...ROBIN, face: '4', look: { hair: 'bun', face: 'full_beard', dress: 'apron' } });
    await page.reload();
    await ready(page);
    await openForm(page);
    assert.equal(await written(page, '.creation-name'), 'Robin T.');
    await nextLeaf(page);
    await unchangedBy(page, 'somebody remembered');
    const now = await described(page);
    assert.deepEqual([now.head, now.look['hair'], now.look['face'], now.look['dress']], ['o:4', 'bun', 'full_beard', 'apron']);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('what the draughtsman decides is always a head in which a face can be read; by hand any combination can still be chosen', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP, 'e2e&seed=7');
  await openForm(page);
  const decided = new Set<string>();
  for (const which of ['she', 'he', 'they'] as const) {
    await page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { name: which, exact: true }).check();
    await nextLeaf(page);
    for (let press = 0; press < 8; press++) {
      await page.getByRole('button', { name: 'Let the draughtsman decide' }).click();
      const look = (await keptForm(page))?.appearance.look ?? {};
      assert.ok(canBeRead(look), `the draughtsman's decision ${press + 1} for "${which}" can be read: ${JSON.stringify(look)}`);
      for (const key of ['hair', 'face', 'head', 'dress'] as const) assert.ok((SUPPOSED[which][key] as readonly string[]).includes(look[key] ?? ''), `decided for "${which}": ${key} ${look[key]}`);
      decided.add(JSON.stringify(look));
    }
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
  }
  assert.ok(decided.size >= 20, `the draughtsman still decides differently each time (${decided.size} descriptions in 24 decisions)`);
  // By hand: the darkest of everything, which the draughtsman never decides, is still offered and is kept.
  await nextLeaf(page);
  await pickHead(page, 3);
  for (const [key, value] of [['skin', 'blue'], ['ground', 'hatch'], ['medium', 'pencil'], ['eyes', 'shadowed']] as const) await dress(page, key, value);
  const byHand = (await keptForm(page))?.appearance.look ?? {};
  assert.deepEqual([byHand['skin'], byHand['ground'], byHand['medium'], byHand['eyes']], ['blue', 'hatch', 'pencil', 'shadowed']);
  await nextLeaf(page);
  await openTheFile(page);
  const look = await game<Record<string, string>>(page, 'g.state().who.appearance.look');
  assert.deepEqual([look['skin'], look['ground'], look['medium'], look['eyes']], ['blue', 'hatch', 'pencil', 'shadowed'], 'what the accused chose is what the game has');
  assert.deepEqual(errors, []);
  await context.close();
});

// ================================================================ what the keyboard and a screen reader are given

/**
 * Where the thing with the focus lies on leaf 3, with the ring drawn round
 * it: against the line that says what is left to place, which stays at the
 * head of the leaf while the leaf scrolls under it, and against the edges of
 * the leaf.
 */
function focusOnLeaf3(page: Page): Promise<{ what: string; top: number; bottom: number; lineTop: number; lineBottom: number; pageTop: number; pageBottom: number; ring: boolean }> {
  return page.evaluate(() => {
    const on = document.activeElement as HTMLElement;
    // An answer's own button is unseen: it is its label that is seen, and the box beside it that is ringed.
    const answer = on.classList.contains('answer-input');
    const shown = answer ? (on.closest('label') as HTMLElement) : on;
    const ringed = answer ? (on.nextElementSibling as HTMLElement) : on;
    const style = getComputedStyle(ringed);
    const drawn = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2;
    const reach = drawn ? parseFloat(style.outlineWidth) + Math.max(0, parseFloat(style.outlineOffset)) : 0;
    const box = shown.getBoundingClientRect();
    const ringBox = ringed.getBoundingClientRect();
    const line = (document.querySelector('.creation-left') as HTMLElement).getBoundingClientRect();
    const leaf = (document.querySelector('.creation-page') as HTMLElement).getBoundingClientRect();
    return {
      what: (on.getAttribute('aria-label') ?? shown.querySelector('.voice-name, .disposition-name')?.textContent ?? shown.textContent ?? '').trim().slice(0, 40),
      top: Math.min(box.top, ringBox.top - reach),
      bottom: Math.max(box.bottom, ringBox.bottom + reach),
      lineTop: line.top,
      lineBottom: line.bottom,
      pageTop: leaf.top,
      pageBottom: leaf.bottom,
      ring: drawn,
    };
  });
}

for (const [name, options] of [
  ['a wide page', DESKTOP],
  ['a phone-sized window', { ...PHONE, hasTouch: false, isMobile: false }],
] as const) {
  test(`on ${name}, whatever the keyboard brings into view on leaf 3 is wholly in sight under the line that says what is left to place, with its ring`, async () => {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=7');
    await openForm(page);
    await nextLeaf(page);
    await nextLeaf(page);
    const inSight = async (how: string): Promise<string> => {
      const at = await focusOnLeaf3(page);
      assert.ok(at.ring, `${how}: the focus is drawn on "${at.what}"`);
      assert.ok(at.bottom <= at.lineTop + 0.5 || at.top >= at.lineBottom - 0.5, `${how}: "${at.what}" (${Math.round(at.top)} to ${Math.round(at.bottom)}) is not under the line that says what is left (${Math.round(at.lineTop)} to ${Math.round(at.lineBottom)})`);
      assert.ok(at.top >= at.pageTop - 0.5 && at.bottom <= at.pageBottom + 0.5, `${how}: "${at.what}" (${Math.round(at.top)} to ${Math.round(at.bottom)}) is wholly on the leaf (${Math.round(at.pageTop)} to ${Math.round(at.pageBottom)})`);
      return at.what;
    };
    // Every stop of the Tab key, down the leaf and back up it.
    const stops: string[] = [];
    for (let presses = 0; presses < 30; presses++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.closest('.creation-page') === null)) break;
      stops.push(await inSight('Tab'));
    }
    assert.ok(stops.length >= 8, `the Tab key stops at the ready-made dispositions, the six buttons for the points and the voices (${stops.join(', ')})`);
    for (let presses = 0; presses < stops.length; presses++) {
      await page.keyboard.press('Shift+Tab');
      await inSight('Shift+Tab');
    }
    // The voices: the arrows go from one to the next, down one column and up into the next, and round.
    for (let presses = 0; presses < 30 && !(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name?.startsWith('creation-signature') === true)); presses++) await page.keyboard.press('Tab');
    const voices = new Set<string>();
    for (const key of [...Array<string>(11).fill('ArrowDown'), ...Array<string>(11).fill('ArrowUp'), 'ArrowRight', 'ArrowRight', 'ArrowLeft']) {
      voices.add(await inSight(key));
      await page.keyboard.press(key);
    }
    voices.add(await inSight('the last arrow'));
    assert.equal(voices.size, await game<number>(page, 'Object.values(g.story.voices).filter((v) => !v.locked).length'), `the arrows reach every voice that can be singled out (${[...voices].join(', ')})`);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('what cannot be accepted is spoken when it appears, once, also when the focus is already in the field; and it is still tied to its field', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP, 'e2e&seed=1');
  await openForm(page);
  const forename = page.getByRole('textbox', { name: 'Forename' });
  const letter = page.getByRole('textbox', { name: 'Surname' });
  // The regions that speak are in the page before anything is wrong, and say nothing.
  assert.deepEqual(
    await page.evaluate(() => [...document.querySelectorAll('.creation [role="alert"]')].map((node) => [node.className, node.textContent])),
    [['field-error', ''], ['field-error', ''], ['creation-refused', '']],
    'an alert for each field and one at the foot, in the page from the start and empty',
  );
  assert.equal(await page.locator('.field-error:visible, .creation-refused:visible').count(), 0, 'and while they say nothing they take no room');
  // Everything written from now on into anything that is spoken as it changes.
  await page.evaluate(() => {
    const heard: string[] = [];
    (window as unknown as { __heard: string[] }).__heard = heard;
    for (const region of document.querySelectorAll<HTMLElement>('[role="alert"], [role="status"], [aria-live]')) {
      const kind = region.getAttribute('role') ?? `live ${region.getAttribute('aria-live')}`;
      new MutationObserver(() => {
        const text = (region.textContent ?? '').trim();
        if (text !== '') heard.push(`${kind}: ${text}`);
      }).observe(region, { childList: true, characterData: true, subtree: true });
    }
  });
  const heard = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __heard: string[] }).__heard.splice(0));
  /**
   * What the browser's accessibility tree says of a field: its description,
   * and whether it is marked invalid. The browser gives the words out as the
   * stylesheet sets them (labels and refusals in capitals), so they are
   * compared here in small letters.
   */
  const client = await context.newCDPSession(page);
  await client.send('Accessibility.enable');
  const described = async (name: string): Promise<{ description: string; invalid: string }> => {
    const { nodes } = await client.send('Accessibility.getFullAXTree');
    const node = nodes.find((one) => one.role?.value === 'textbox' && String(one.name?.value ?? '').toLowerCase() === name.toLowerCase());
    assert.ok(node, `the accessibility tree has a text field called ${name}`);
    return { description: String(node.description?.value ?? '').toLowerCase(), invalid: String(node.properties?.find((property) => property.name === 'invalid')?.value.value ?? 'false') };
  };
  assert.deepEqual(await described('Forename'), { description: 'at most sixteen characters.', invalid: 'false' });

  // ---- the focus is already in the field: Enter is pressed in the empty forename.
  await forename.fill('');
  await forename.focus();
  await heard();
  await page.keyboard.press('Enter');
  assert.equal(await written(page, '.creation-count'), 'Leaf 1 of 3', 'the leaf is not turned');
  assert.equal(await page.evaluate(() => document.activeElement?.id), await forename.getAttribute('id'), 'the focus has not moved: it was in the field already');
  assert.deepEqual(await heard(), ['alert: A forename is required.'], 'the refusal is spoken once, by the alert of its field, and by nothing else');
  const error = page.locator('.field-forename .field-error');
  assert.equal(await error.getAttribute('role'), 'alert');
  assert.equal(await error.isVisible(), true);
  assert.ok((await forename.getAttribute('aria-describedby'))?.split(' ').includes(await error.getAttribute('id') ?? 'none'), 'the words still belong to the field');
  assert.deepEqual(await described('Forename'), { description: 'at most sixteen characters. a forename is required.', invalid: 'true' }, 'and the browser gives them out as the field\u2019s description');
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('[role="alert"], [role="status"], [aria-live]')].filter((region) => (region.textContent ?? '').includes('A forename is required.')).length), 1, 'the words stand in one place that speaks, not in two');
  const snapshot = await page.locator('.leaf-particulars').ariaSnapshot();
  assert.equal(snapshot.split('A forename is required.').length - 1, 1, `the accessibility tree has the words once:\n${snapshot}`);
  assert.match(snapshot, /- alert: A forename is required\./);

  // ---- asked again, it is said again: once.
  await page.keyboard.press('Enter');
  assert.deepEqual(await heard(), ['alert: A forename is required.'], 'pressed again, it is said again, once');
  // ---- by the button at the foot, the focus moves to the field: said once all the same.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), await forename.getAttribute('id'));
  assert.deepEqual(await heard(), ['alert: A forename is required.']);

  // ---- put right, the words go, and nothing is said of their going.
  await page.keyboard.type('Marta');
  assert.equal(await error.isHidden(), true);
  assert.equal(await written(page, '.field-forename .field-error'), '');
  assert.deepEqual(await described('Forename'), { description: 'at most sixteen characters.', invalid: 'false' });
  assert.deepEqual((await heard()).filter((said) => said.startsWith('alert')), [], 'no alert is raised by a field put right');

  // ---- the surname the same, with the focus already in it.
  await letter.fill('');
  await letter.focus();
  await heard();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), await letter.getAttribute('id'));
  assert.deepEqual(await heard(), ['alert: A letter is required.']);
  assert.deepEqual(await described('Surname'), { description: 'the form has room for one letter. a letter is required.', invalid: 'true' });
  // ---- both at once: each is said once, by its own field.
  await forename.fill('');
  await heard();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  assert.deepEqual((await heard()).sort(), ['alert: A forename is required.', 'alert: A letter is required.']);
  assert.deepEqual(errors, []);
  await context.close();
});

test('a forename typed all in small letters is entered with a capital first letter, and the game begins with that name; the field keeps what was typed', async () => {
  const sentence = (name: string): string => `Somebody must have slandered ${name} X., because one morning, without her having done anything wrong, she was arrested.`;
  {
    // What the slip shows, for one forename after another typed into the same field.
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await openForm(page);
    const forename = page.getByRole('textbox', { name: 'Forename' });
    await page.getByRole('textbox', { name: 'Surname' }).fill('x');
    await page.getByRole('radio', { name: 'she', exact: true }).check();
    for (const [typed, entered] of [
      ['anna maria', 'Anna maria'],
      ['marta', 'Marta'],
      ['\u00E9lodie', '\u00C9lodie'],
      ['wilhelmine luise', 'Wilhelmine luise'],
      // A capital anywhere, and the forename is the accused's own business.
      ['anna Maria', 'anna Maria'],
      ['mcKay', 'mcKay'],
      ['ANNA', 'ANNA'],
      // A forename that does not begin with a letter that has a capital of its own is left as it was typed.
      ['7 of nine', '7 of nine'],
      ['\u00DFeta', '\u00DFeta'],
      ['\u2019t hooft', '\u2019t hooft'],
    ] as const) {
      await forename.fill('');
      await forename.focus();
      await page.keyboard.insertText(typed);
      assert.equal(await forename.inputValue(), typed, `"${typed}": the field keeps what was typed`);
      assert.equal(await written(page, '.entry-sentence'), sentence(entered), `"${typed}": the slip shows the name as it will be entered`);
      assert.equal(await written(page, '.creation-name'), `${entered} X.`, `"${typed}": and so does the head of the form`);
      // Leaving the field does not write the capital into it.
      await page.getByRole('textbox', { name: 'Surname' }).focus();
      assert.equal(await forename.inputValue(), typed, `"${typed}": nor is the field changed when it is left`);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  for (const [typed, entered, held] of [
    ['anna maria', 'Anna maria', 'anna maria'],
    // A forename that does not begin with a letter that has a capital is left as it was typed.
    ['7 of nine', '7 of nine', '7 of nine'],
  ] as const) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1');
    await openForm(page);
    const forename = page.getByRole('textbox', { name: 'Forename' });
    await forename.fill('');
    await forename.focus();
    await page.keyboard.type(typed);
    await page.getByRole('textbox', { name: 'Surname' }).fill('x');
    await page.getByRole('radio', { name: 'she', exact: true }).check();
    assert.equal(await forename.inputValue(), held, 'the field keeps what was typed');
    assert.equal(await written(page, '.entry-sentence'), sentence(entered), 'the slip shows the name as it will be entered');
    assert.equal(await written(page, '.creation-name'), `${entered} X.`, 'and so does the head of the form');
    assert.equal((await keptForm(page))?.typed.forename, held, 'the form is kept as it was typed');
    await nextLeaf(page);
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    assert.equal(await forename.inputValue(), held, 'turning the leaves does not change the field');
    await nextLeaf(page);
    await nextLeaf(page);
    await openTheFile(page);
    assert.equal(await game<string>(page, 'g.state().who.forename'), entered, 'the game has the name as the slip showed it');
    assert.equal(await firstLine(page), `Somebody must have slandered ${entered} X., because one morning, without her having done anything wrong, she was arrested.`);
    assert.equal((await remembered(page))?.who.forename, entered, 'and it is remembered so');
    // The next form shows the name as it was entered, and leaves it alone.
    await page.reload();
    await ready(page);
    await openForm(page);
    assert.equal(await forename.inputValue(), entered);
    assert.equal(await written(page, '.creation-name'), `${entered} X.`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ long names, large type, and where lines break

/** The tops of the lines a node's own text is set in, in pixels, from the highest down. */
function lineTops(page: Page, selector: string): Promise<number[]> {
  return page.locator(selector).first().evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const tops: number[] = [];
    for (const box of range.getClientRects()) {
      if (box.width < 1) continue;
      // Words on one line stand within a pixel or two of one another; another line is most of a line lower.
      if (!tops.some((top) => Math.abs(top - box.top) < 6)) tops.push(box.top);
    }
    return tops.sort((a, b) => a - b);
  });
}

test('at 360 pixels wide the longest name in the widest letters stays on one line in the head of the form, above the band, at every size of text', async () => {
  for (const size of [-1, 0, 1, 2]) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=2', async (ctx: BrowserContext) => {
      await ctx.addInitScript((textSize) => window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize })), size);
    });
    await openForm(page);
    await page.getByRole('textbox', { name: 'Surname' }).fill('W');
    await page.getByRole('radio', { name: 'Fr\u00E4ulein', exact: true }).check();
    await page.getByRole('radio', { name: 'they', exact: true }).check();
    const head = (): Promise<{ lines: number; cut: number; lineBottom: number; bandTop: number; lineShown: boolean; size: number; captionRight: number; nameRight: number }> =>
      page.evaluate(() => {
        const name = document.querySelector('.creation-name') as HTMLElement;
        const line = document.querySelector('.creation-line') as HTMLElement;
        const band = document.querySelector('.creation-band') as HTMLElement;
        const side = document.querySelector('.creation-side') as HTMLElement;
        const range = document.createRange();
        range.selectNodeContents(name);
        const tops = new Set([...range.getClientRects()].filter((box) => box.width > 1).map((box) => Math.round(box.top / 4)));
        const lineBox = line.getBoundingClientRect();
        const sideBox = side.getBoundingClientRect();
        return {
          lines: tops.size,
          cut: name.scrollWidth - name.clientWidth,
          lineBottom: lineBox.bottom,
          bandTop: band.getBoundingClientRect().top,
          lineShown: lineBox.top >= sideBox.top && lineBox.bottom <= sideBox.bottom,
          size: parseFloat(getComputedStyle(name).fontSize),
          captionRight: (document.querySelector('.creation-caption') as HTMLElement).getBoundingClientRect().right,
          nameRight: range.getBoundingClientRect().right,
        };
      });
    const inOrder = async (where: string): Promise<void> => {
      const now = await head();
      assert.equal(now.lines, 1, `${where}: the name is on one line`);
      assert.ok(now.cut <= 0 && now.nameRight <= now.captionRight + 0.5, `${where}: and none of it is cut off (${now.cut} pixels too wide)`);
      assert.ok(now.size >= 10, `${where}: in type that can still be read (${now.size}px)`);
      assert.ok(now.lineShown && now.lineBottom <= now.bandTop, `${where}: the line that says how the accused is addressed (bottom at ${now.lineBottom}) is above the band (top at ${now.bandTop})`);
    };
    for (const forename of ['Wwwwwwwwwwwwwwww', 'Mmmmmmmmmmmmmmmm', 'Wilhelmine Luise', 'Wilhelmina-Maria', 'WWWWWWWWWWWWWWWW']) {
      await page.getByRole('textbox', { name: 'Forename' }).fill(forename);
      assert.equal((await written(page, '.creation-name')).length, 19, 'sixteen characters, a space, the letter and its stop');
      await inOrder(`"${forename}", text size ${size}, leaf 1`);
    }
    assert.equal(await written(page, '.creation-line'), 'Fr\u00E4ulein; they');
    // On the other leaves the same head stands over the leaf, with the widest name still in it.
    await nextLeaf(page);
    await inOrder(`the widest name, text size ${size}, leaf 2`);
    await nextLeaf(page);
    await inOrder(`the widest name, text size ${size}, leaf 3`);
    await settled(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    // A short name is set in the type the head of the form is designed in: nothing is made small that need not be.
    await page.getByRole('textbox', { name: 'Forename' }).fill('Ida');
    const short = await head();
    await page.getByRole('textbox', { name: 'Forename' }).fill('WWWWWWWWWWWWWWWW');
    const long = await head();
    assert.ok(short.size >= long.size && short.lines === 1, `text size ${size}: a short name is not set smaller than a long one (${short.size}px against ${long.size}px for the widest)`);
    // In the smallest type the widest name fits as it is; in every other it had to be set smaller, and was.
    if (size >= 0) assert.ok(short.size > long.size, `text size ${size}: the widest name was set smaller to fit (${long.size}px against ${short.size}px)`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('at 360 pixels wide and the largest text the forename field shows all sixteen characters, and a heading that needs two lines sets them one rule apart', async () => {
  for (const size of [-1, 0, 1, 2]) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=2', async (ctx: BrowserContext) => {
      await ctx.addInitScript((textSize) => window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize })), size);
    });
    await openForm(page);
    const rule = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rule')));
    assert.ok(rule >= 20 && rule <= 34, `the ruling of the page is known (${rule})`);
    const forename = page.getByRole('textbox', { name: 'Forename' });
    for (const name of ['Wilhelmina-Maria', 'Wwwwwwwwwwwwwwww', 'MMMMMMMMMMMMMMMM']) {
      await forename.fill(name);
      const field = await forename.evaluate((input: HTMLInputElement) => ({ needs: input.scrollWidth, has: input.clientWidth, type: parseFloat(getComputedStyle(input).fontSize), body: parseFloat(getComputedStyle(document.body).fontSize) }));
      assert.ok(field.needs <= field.has, `text size ${size}: all sixteen characters of "${name}" are in sight in the field (it needs ${field.needs} pixels and has ${field.has})`);
      assert.ok(field.type >= field.body, `text size ${size}: and are no smaller than the writing of the leaf (${field.type}px against ${field.body}px)`);
    }
    // The headings of the three leaves: one line where there is room, and where there is not, the second line one rule under the first.
    let wrapped = 0;
    for (const title of ['Particulars of the accused', 'Description of the person', 'Disposition']) {
      const tops = await lineTops(page, '.creation-leaf:not([hidden]) .creation-title');
      const height = await page.locator('.creation-leaf:not([hidden]) .creation-title').evaluate((node) => node.getBoundingClientRect().height);
      assert.ok(tops.length === 1 || tops.length === 2, `text size ${size}: "${title}" is set in one line or two (${tops.length})`);
      if (tops.length === 2) {
        wrapped++;
        assert.ok(Math.abs((tops[1] ?? 0) - (tops[0] ?? 0) - rule) <= 1, `text size ${size}: the two lines of "${title}" are one rule apart (${(tops[1] ?? 0) - (tops[0] ?? 0)} pixels; a rule is ${rule})`);
      }
      assert.ok(Math.abs(height - (tops.length + 1) * rule) <= 1, `text size ${size}: "${title}" stands in whole rules, a line of them and one more (${height} pixels)`);
      if (title !== 'Disposition') await nextLeaf(page);
    }
    if (size === 2) assert.ok(wrapped >= 1, 'at the largest text a heading does need two lines at this width, so the measure above was taken');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('lines break between sentences and between the parts of a line: a voice\u2019s numbers on a wide leaf 3, and the line under Resume on a narrow cover', async () => {
  // ---- a voice's numbers: "Begins at 1. Can be taught to 3." never leaves "to 3." alone.
  // The narrowest window in which the three groups stand side by side, in the largest type, is the hardest case.
  for (const [options, size, columns] of [[DESKTOP, 0, 3], [{ viewport: { width: 1140, height: 800 } }, 2, 3], [{ viewport: { width: 1139, height: 800 } }, 2, 1], [PHONE, 2, 1]] as const) {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=7', async (ctx: BrowserContext) => {
      await ctx.addInitScript((textSize) => window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize })), size);
    });
    await openForm(page);
    await nextLeaf(page);
    await nextLeaf(page);
    assert.equal(await page.evaluate(() => new Set([...document.querySelectorAll('.creation-group')].map((group) => Math.round(group.getBoundingClientRect().left))).size), columns, `the groups of voices stand in ${columns === 1 ? 'one column' : 'three columns'}`);
    const numbers = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.voice-pick:not(.voice-locked) .voice-numbers')].map((node) => {
        const range = document.createRange();
        return {
          text: node.textContent ?? '',
          sentences: [...node.querySelectorAll<HTMLElement>('.voice-number')].map((sentence) => {
            range.selectNodeContents(sentence);
            const tops = new Set([...range.getClientRects()].filter((box) => box.width > 1).map((box) => Math.round(box.top / 4)));
            return { text: sentence.textContent ?? '', lines: tops.size };
          }),
        };
      }),
    );
    assert.equal(numbers.length, await game<number>(page, 'Object.values(g.story.voices).filter((v) => !v.locked).length'));
    const width = (options.viewport as { width: number }).width;
    for (const voice of numbers) {
      assert.match(voice.text, /^Begins at \d\. Can be taught to \d\.( Singled out\.)?$/, 'read out, the numbers are the sentences they were');
      assert.deepEqual(voice.sentences.map((sentence) => sentence.text).join(' '), voice.text);
      for (const sentence of voice.sentences) assert.equal(sentence.lines, 1, `${width} wide, text size ${size}: "${sentence.text}" is kept whole on one line`);
    }
    assert.equal(await fitsSideways(page), true);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // ---- the cover: whose file, the month, the chapter and the leaves. No part is broken, and "leaf" is not left alone.
  for (const [size, steps] of [[0, 14], [2, 0]] as const) {
    const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', async (ctx: BrowserContext) => {
      await ctx.addInitScript((textSize) => { if (window.localStorage.getItem('matter-of-k.settings') === null) window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize })); }, size);
    });
    await begin(page);
    for (let turn = 0; turn < steps; turn++) await playStep(page, turn);
    await page.reload();
    await ready(page);
    const note = await page.evaluate(() => {
      const node = document.querySelector('.cover-button-note') as HTMLElement;
      const range = document.createRange();
      const parts = [...node.querySelectorAll<HTMLElement>('.cover-note-part')].map((part) => {
        range.selectNodeContents(part);
        const boxes = [...range.getClientRects()].filter((box) => box.width > 1);
        return { text: part.textContent ?? '', lines: new Set(boxes.map((box) => Math.round(box.top / 4))).size, top: Math.round((boxes[0]?.top ?? 0) / 4) };
      });
      return { text: node.textContent ?? '', parts, inside: node.scrollWidth <= node.clientWidth + 1 };
    });
    const where = `text size ${size}, after ${steps} steps`;
    assert.match(note.text, /^Josef K\. \u00B7 Month 1 of twelve \u00B7 .+ \u00B7 \d+ lea(f|ves)$/, 'read out, the line is what it was');
    assert.equal(note.parts.map((part) => part.text).join(' '), note.text, 'and it is made of its parts and nothing else');
    assert.equal(note.parts.length, 4);
    for (const part of note.parts) assert.equal(part.lines, 1, `${where}: "${part.text}" is not broken`);
    const last = note.parts[note.parts.length - 1];
    assert.match(last?.text ?? '', /^\d+ lea(f|ves)$/, 'the number of leaves and its word are one part, and stay together');
    const lines = [...new Set(note.parts.map((part) => part.top))];
    // In the type the cover is designed in, the line is two lines of two parts each.
    if (size === 0) assert.deepEqual(lines.map((top) => note.parts.filter((part) => part.top === top).length), [2, 2], `${where}: two parts to a line (${note.parts.map((part) => `${part.text}@${part.top}`).join(' | ')})`);
    else assert.ok(lines.length <= 3, `${where}: the line is broken between its parts (${lines.length} lines)`);
    assert.equal(note.inside, true);
    assert.equal(await fitsSideways(page), true);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// ================================================================ the sheet of heads

test('the office\u2019s heads are framed closer on the sheet than on the card, so that one face can be told from the next; nothing spills from a card, and the sketchbook\u2019s heads are shown as drawn', async () => {
  for (const options of [PHONE, DESKTOP]) {
    const { page, context, errors } = await openGame(harness, options, 'e2e&seed=7');
    await openForm(page);
    await nextLeaf(page);
    await headsDrawn(page);
    const framing = (selector: string): Promise<{ scale: number; covers: boolean; clips: boolean }[]> =>
      page.evaluate((which) =>
        // (On a narrow leaf the sketchbook keeps some of its heads folded away until they are asked for: those have no size.)
        [...document.querySelectorAll<HTMLElement>(which)].filter((face) => face.getBoundingClientRect().width > 0).map((face) => {
          const drawing = face.firstElementChild as Element;
          const card = face.getBoundingClientRect();
          const drawn = drawing.getBoundingClientRect();
          return {
            scale: drawn.width / card.width,
            // The drawing reaches every edge of its card: closer framing leaves no bare margin inside it.
            covers: drawn.left <= card.left + 1.5 && drawn.right >= card.right - 1.5 && drawn.top <= card.top + 1.5 && drawn.bottom >= card.bottom - 1.5,
            clips: getComputedStyle(face).overflowX === 'hidden' && getComputedStyle(face).overflowY === 'hidden',
          };
        }), selector);
    const office = await framing('.heads-office .head-face');
    assert.equal(office.length, 16, 'a sheet of sixteen');
    for (const [i, head] of office.entries()) {
      assert.ok(head.scale > 1.2 && head.scale < 1.5, `head ${i + 1} is drawn about a third larger than its card and framed on the face (${head.scale.toFixed(2)})`);
      assert.ok(head.covers && head.clips, `head ${i + 1} fills its card, and what lies outside the card is cut off`);
    }
    // The card at the head of the form shows the whole of the head that is chosen.
    const whole = await framing('.creation-card');
    assert.ok(whole.length === 1 && (whole[0]?.scale ?? 0) <= 1.02, `the card of the accused is not framed closer (${whole[0]?.scale.toFixed(2)})`);
    const sketchbook = await framing('.heads-drawn .head-face');
    if (WITHOUT) assert.equal(sketchbook.length, 0);
    else {
      assert.ok(sketchbook.length >= 1, 'a build with the drawings shows the sketchbook\u2019s heads');
      for (const head of sketchbook) assert.ok(head.scale <= 1.02, `a head of the sketchbook is shown as it was drawn (${head.scale.toFixed(2)})`);
    }
    // Sixteen different drawings.
    const drawings = await page.locator('.heads-office .head-face').evaluateAll((faces) => new Set(faces.map((face) => face.innerHTML)).size);
    assert.equal(drawings, 16, 'no two heads on the sheet are the same drawing');
    assert.equal(await fitsSideways(page), true);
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
  // The sheet of sixteen heads as the office supposes it of a man, of a woman and of somebody the file calls
  // "they": to see that the sixteen read as sixteen different people at the size they are shown.
  for (const [, options, size] of SIZES) {
    for (const pronouns of ['he', 'she', 'they'] as const) {
      const { page, context } = await openGame(harness, { ...options, reducedMotion: 'reduce' }, 'e2e&seed=7');
      await openForm(page);
      await page.getByRole('radiogroup', { name: 'The file is to say' }).getByRole('radio', { name: pronouns, exact: true }).check();
      await nextLeaf(page);
      await headsDrawn(page);
      await page.getByRole('heading', { name: /^(Drawn by the office|The sheet of heads)$/ }).evaluate((node) => node.scrollIntoView({ block: 'start' }));
      await page.waitForTimeout(150);
      await page.screenshot({ path: path.join(SHOTS, `fix-leaf2-${size}-${pronouns}${WITHOUT ? '' : '-with'}.png`) });
      await context.close();
    }
  }
});
