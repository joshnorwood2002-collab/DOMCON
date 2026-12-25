// The keyboard alone, with no pointer at all: from the cover into a game,
// through lines and choices, around a place, across the four tabs, into
// Settings and the Archive and out again. Focus is always somewhere that can
// be seen, dialogs take it and give it back, and nothing traps it.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright';
import { DESKTOP, PHONE, doctorAndResume, fastPace, game, openGame, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

interface Focused {
  tag: string;
  text: string;
  label: string | null;
  role: string | null;
  /** True when the focus is drawn: an outline of some width in a colour that is not transparent. */
  ring: boolean;
  onScreen: boolean;
}

function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const node = document.activeElement as HTMLElement;
    // The ring is on the thing itself or, for a mark on the picture, on the dot inside it.
    const drawn = (style: CSSStyleDeclaration): boolean => style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 && !/rgba\(.*, 0\)$/.test(style.outlineColor);
    const ring = drawn(getComputedStyle(node)) || Array.from(node.children).some((child) => drawn(getComputedStyle(child)));
    const box = node.getBoundingClientRect();
    return {
      tag: node.tagName.toLowerCase(),
      text: (node.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80),
      label: node.getAttribute('aria-label'),
      role: node.getAttribute('role'),
      ring,
      onScreen: box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth,
    };
  });
}

/** Presses Tab until the focus is on something `wanted` describes; fails after `most` presses. Every stop on the way must be visible and ringed. */
async function tabTo(page: Page, wanted: (now: Focused) => boolean, what: string, most = 60, back = false): Promise<Focused> {
  let wraps = 0;
  for (let presses = 0; presses < most; presses++) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    const now = await focused(page);
    if (now.tag === 'body') {
      // Past the last thing on the page the browser takes the focus for itself for one press, and then gives it back.
      assert.ok(++wraps <= 1, `Tab goes round the page and is not lost (looking for ${what})`);
      continue;
    }
    assert.ok(now.ring, `the focus is drawn on "${now.label ?? now.text}" (${now.tag})`);
    assert.ok(now.onScreen, `the focused thing is on the screen: "${now.label ?? now.text}"`);
    if (wanted(now)) return now;
  }
  assert.fail(`Tab did not reach ${what} in ${most} presses`);
}

const named = (name: string | RegExp) => (now: Focused): boolean => {
  const text = now.label ?? now.text;
  return typeof name === 'string' ? text === name : name.test(text);
};

for (const [name, options] of [
  ['a phone-sized window', { ...PHONE, hasTouch: false, isMobile: false }],
  ['a wide screen', DESKTOP],
] as const) {
  test(`the keyboard alone on ${name}: cover, lines, choices, a place, the tabs, Settings, the Archive`, async () => {
    const { page, context, errors, externalRequests } = await openGame(harness, options, 'e2e&seed=9');

    // ---- the cover: Archive and Settings open as dialogs, hold the focus, and give it back.
    await tabTo(page, named('Archive'), 'Archive on the cover');
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('dialog', { name: 'Archive' }).count(), 1);
    assert.equal((await focused(page)).text, 'Back', 'the Archive takes the focus');
    // Tab goes round inside the dialog and never out to the cover behind.
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), true, 'the focus stays in the Archive');
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal((await focused(page)).text, 'Archive', 'and gives it back to the button that opened it');

    await tabTo(page, named('Settings'), 'Settings on the cover');
    await page.keyboard.press('Enter');
    assert.equal((await focused(page)).text, 'Done', 'Settings takes the focus');
    // Radios by the arrow keys; a checkbox by Space.
    await tabTo(page, (now) => now.tag === 'input', 'the text sizes');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), '1', 'an arrow key picks the next size');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => document.documentElement.dataset['text']), '0');
    await tabTo(page, () => true, 'the pace');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => (JSON.parse(window.localStorage.getItem('matter-of-k.settings') ?? '{}') as { pace: string }).pace), 'all');
    await page.keyboard.press('ArrowUp');
    await tabTo(page, () => true, 'Sound');
    await page.keyboard.press('Space');
    assert.equal(await page.getByRole('checkbox', { name: 'Sound' }).isChecked(), false, 'Space unticks the sound');
    await page.keyboard.press('Space');
    // Round the whole dialog and back: the focus never leaves it.
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press('Tab');
      const now = await focused(page);
      assert.ok(now.ring, `the focus is drawn in Settings on "${now.label ?? now.text}" (${now.tag})`);
      assert.equal(await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), true, 'the focus stays in Settings');
    }
    await page.keyboard.press('Escape');
    assert.equal((await focused(page)).text, 'Settings', 'the focus is back on Settings');

    // ---- Begin.
    await tabTo(page, named('Begin'), 'Begin', 10, true);
    await page.keyboard.press('Enter');
    // The form: whoever the office has entered is taken as they stand.
    for (const last of ['Next', 'Next', 'Open the file']) {
      await tabTo(page, named(last), last, 40);
      await page.keyboard.press('Enter');
    }
    await page.locator('.sheet .page .e').first().waitFor();

    // ---- lines: Space and Enter continue, wherever the focus is not on another control.
    let turns = 0;
    while ((await game<string>(page, 'g.view().mode')) !== 'explore' || (await page.locator('.sheet .continue:visible').count()) > 0) {
      assert.ok(turns++ < 400, 'the keyboard reaches a place to look around');
      if ((await page.locator('.sheet .continue:visible').count()) > 0) {
        await page.keyboard.press(turns % 2 === 0 ? 'Enter' : 'Space');
        continue;
      }
      // A choice: sometimes its number, sometimes Tab to it and Enter.
      const before = await game<number>(page, 'g.state().tally.lines + Object.keys(g.state().chosen).length');
      const open = await page.locator('.sheet .choices .choice').evaluateAll((nodes) => nodes.map((node, i) => (node.classList.contains('locked') ? 0 : i + 1)).filter((n) => n > 0));
      assert.ok(open.length > 0);
      const pick = open[turns % open.length] as number;
      if (turns % 3 === 0) {
        await tabTo(page, (now) => now.text.startsWith(`§${pick}`), `paragraph ${pick}`, 40);
        await page.keyboard.press('Enter');
      } else {
        await page.keyboard.press(String(pick));
      }
      assert.ok((await game<number>(page, 'g.state().tally.lines + Object.keys(g.state().chosen).length')) > before, `§${pick} was taken by the keyboard`);
      // After a move the focus is never lost to the top of the document.
      assert.notEqual((await focused(page)).tag, 'body', 'the focus is kept after a choice');
    }

    // ---- a place: the marks on the picture can be reached and pressed; so can the list.
    assert.ok((await page.locator('.picture .mark').count()) > 0);
    const mark = await tabTo(page, (now) => /^\d+: /.test(now.label ?? ''), 'a mark on the picture', 40, true);
    const fired = await game<number>(page, 'Object.keys(g.state().fired).length');
    await page.keyboard.press('Enter');
    assert.equal(await game<number>(page, 'Object.keys(g.state().fired).length'), fired + 1, `the mark "${mark.label}" was pressed from the keyboard`);
    assert.notEqual((await focused(page)).tag, 'body', 'the focus is kept after a mark');

    // ---- the tabs: Tab reaches the strip once (one stop), the arrows move along it, the panel follows.
    await doctorAndResume(page, `state.points = 1; const ideas = Object.keys(story.ideas); state.ideas = {}; state.ideas[ideas[0]] = { status: 'offered' };`);
    await page.keyboard.press('Enter');
    await tabTo(page, (now) => now.role === 'tab', 'the tab strip');
    assert.equal((await focused(page)).text, 'Sheet', 'the tab that is showing is the one stop in the strip');
    await page.keyboard.press('ArrowRight');
    assert.match((await focused(page)).label ?? '', /^File/);
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-file');
    assert.equal(await page.locator('.panel-file').count(), 1);
    // Into the panel: a voice, what it is made of, and the point placed.
    await tabTo(page, named(/: what its rating is made of$/), 'what a voice is made of');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.voice-row .made').count(), 1);
    assert.equal((await focused(page)).text, 'Made of', 'the focus stays on the button that was pressed, though the panel was redrawn');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded')), 'true');
    await tabTo(page, named(/^Place the point on /), 'Place the point', 6);
    await page.keyboard.press('Enter');
    assert.equal(await game<number>(page, 'g.state().points'), 0, 'the point was placed from the keyboard');
    assert.notEqual((await focused(page)).tag, 'body', 'the focus is kept when the panel is redrawn');

    // Along to the Submission and the Calendar, and round again with Home and End.
    await tabTo(page, (now) => now.role === 'tab', 'the tab strip again', 80, true);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-submission');
    await tabTo(page, named(/^Take up: /), 'Take up');
    await page.keyboard.press('Enter');
    assert.equal(await game<number>(page, `Object.values(g.state().ideas).filter((i) => i.status === 'mulling').length`), 1, 'the idea was taken up from the keyboard');
    assert.match((await focused(page)).label ?? '', /^Rub it out: /, 'the focus follows the paragraph into the document');
    await tabTo(page, (now) => now.role === 'tab', 'the tab strip a third time', 80, true);
    await page.keyboard.press('End');
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-calendar');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-sheet', 'the arrows go round');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-calendar');
    await page.keyboard.press('Home');
    assert.equal(await page.getByRole('tab', { selected: true }).getAttribute('id'), 'tabname-sheet');
    // Numbers pick paragraphs only on the sheet: on another tab they do nothing.
    await page.keyboard.press('ArrowRight');
    const chosen = await game<string>(page, 'JSON.stringify(g.state().fired)');
    await page.keyboard.press('1');
    await page.keyboard.press('Space');
    assert.equal(await game<string>(page, 'JSON.stringify(g.state().fired)'), chosen);
    await page.keyboard.press('Home');

    // ---- Settings from the bar, and out with Escape: the focus goes back to the bar.
    await tabTo(page, named('Settings'), 'Settings in the bar', 80);
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('dialog', { name: 'Settings' }).count(), 1);
    // While it is open, the keys belong to it: a number does not pick a paragraph behind it.
    await page.keyboard.press('1');
    assert.equal(await game<string>(page, 'JSON.stringify(g.state().fired)'), chosen);
    await page.keyboard.press('Escape');
    assert.equal((await focused(page)).label, 'Settings');
    assert.equal(await page.evaluate(() => document.activeElement?.closest('.topbar') !== null), true);

    assert.deepEqual(errors, [], 'no console errors');
    assert.deepEqual(externalRequests, []);
    await context.close();
  });
}

test('a portrait is opened large and put back from the keyboard, and the focus returns to the card', async () => {
  const { page, context, errors } = await openGame(harness, { ...PHONE, hasTouch: false, isMobile: false }, 'e2e&seed=9', fastPace);
  await tabTo(page, named('Begin'), 'Begin');
  await page.keyboard.press('Enter');
  for (const last of ['Next', 'Next', 'Open the file']) {
    await tabTo(page, named(last), last, 40);
    await page.keyboard.press('Enter');
  }
  await page.locator('.sheet .page .e').first().waitFor();
  for (let i = 0; i < 300 && (await page.locator('.sheet .page button.card').count()) === 0; i++) {
    if ((await page.locator('.sheet .continue:visible').count()) > 0) await page.keyboard.press('Enter');
    else await page.keyboard.press(String(1 + (i % 3)));
  }
  if ((await page.locator('.sheet .page button.card').count()) === 0) {
    // No drawing of anyone met so far: nothing to open. (The owner's drawings decide this.)
    await context.close();
    return;
  }
  const card = await tabTo(page, (now) => /portrait/i.test(now.label ?? ''), 'a portrait card', 80, true);
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('dialog').count(), 1);
  assert.equal((await focused(page)).text, 'Put it back');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal((await focused(page)).label, card.label, 'the focus is back on the card');
  assert.deepEqual(errors, []);
  await context.close();
});
