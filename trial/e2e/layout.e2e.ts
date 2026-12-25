// Every screen on a 360 by 740 phone, a 390 by 844 phone and a 1280 by 800
// desktop: nothing scrolls sideways, no control lies on another, no tap
// target on a phone is under 44 pixels, no words are cut off (also with the
// largest text), and all text is readable on what it stands on. Then the
// wide layout itself (margin notes, the sheet's measure, the strap, the tabs
// above), and what a screen reader is given.

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { BrowserContextOptions, Page } from 'playwright';
import { DESKTOP, DOOR_KEYS, PHONE, PHONE_390, begin, beginThroughForm, botPlay, clippedText, controlBoxes, controlProblems, doctorAndResume, fastPace, fitsSideways, game, openGame, readOn, startHarness, type Harness } from './helpers.ts';

let harness: Harness;
before(async () => {
  harness = await startHarness();
});
after(async () => {
  await harness.close();
});

// The rule the tests below measure every screen by, tried on pages made for
// the purpose: it must find two controls that share a place, and it must not
// take a control that has scrolled out of sight for one that is in the way.
test('the measure itself: controls that can be seen and pressed in one place are found; one scrolled under a bar is not in the way', async () => {
  const context = await harness.browser.newContext({ viewport: { width: 360, height: 400 } });
  const page = await context.newPage();
  const show = (body: string): Promise<void> => page.setContent(`<!doctype html><html><head><style>
    body { margin: 0; font: 14px sans-serif; }
    button { position: absolute; width: 60px; height: 60px; padding: 0; border: 1px solid #000; background: #ddd; }
    .bar { height: 60px; background: #eee; position: relative; }
    .scroller { position: relative; height: 240px; overflow-y: auto; }
    .tall { position: relative; height: 900px; }
    .head { position: sticky; top: 0; z-index: 2; height: 60px; }
    .paper { background: #eee; }
  </style></head><body>${body}</body></html>`);
  /** The boxes of two controls as the page has them, whole: whether those lie on each other, seen or not. */
  const wholeBoxesMeet = (a: string, b: string): Promise<boolean> =>
    page.evaluate(
      ([first, second]) => {
        const ra = (document.getElementById(first as string) as HTMLElement).getBoundingClientRect();
        const rb = (document.getElementById(second as string) as HTMLElement).getBoundingClientRect();
        return Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left) > 1.5 && Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top) > 1.5;
      },
      [a, b],
    );

  // Two buttons that share a corner, and a third that stands clear.
  await show('<button id="a" style="left: 20px; top: 20px">One</button><button id="b" style="left: 60px; top: 60px">Two</button><button id="c" style="left: 200px; top: 20px">Three</button>');
  assert.deepEqual(await controlProblems(page, 44), ['button. "One" overlaps button. "Two"'], 'two buttons on each other are reported, once, and the third is left alone');
  // Buttons that only touch are not on each other.
  await show('<button id="a" style="left: 20px; top: 20px">One</button><button id="b" style="left: 80px; top: 20px">Two</button>');
  assert.deepEqual(await controlProblems(page, 44), []);

  // A bar with a button, and under it a page that scrolls: a button of the page that has gone half under the bar.
  const underBar = '<div class="bar"><button id="top" style="left: 20px; top: 0">Bar</button></div><div class="scroller"><div class="tall"><button id="low" style="left: 20px; top: 100px">Page</button></div></div>';
  await show(underBar);
  assert.deepEqual(await controlProblems(page, 44), [], 'before the page is scrolled nothing is in the way');
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 130));
  assert.equal(await wholeBoxesMeet('top', 'low'), true, 'scrolled, the two whole boxes lie on each other (which is all the measure used to look at)');
  assert.deepEqual(await controlProblems(page, 44), [], 'but the part of the page button that can be seen is clear of the bar');
  const scrolled = await controlBoxes(page);
  assert.deepEqual(
    scrolled.map((box) => [box.name, box.y, box.h, box.fullH]),
    [
      ['button. "Bar"', 0, 60, 60],
      ['button. "Page" (part)', 60, 30, 60],
    ],
    'the part that can be seen is what the scrolling page shows of it; its size is still its whole size',
  );
  // Half out of sight it is no smaller a thing to press: only a control that is small is reported as small.
  assert.deepEqual(await controlProblems(page, 61), ['button. "Bar" is 60 by 60', 'button. "Page" (part) is 60 by 60']);
  // Scrolled wholly out, it is not on the screen at all.
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 200));
  assert.deepEqual((await controlBoxes(page)).map((box) => box.name), ['button. "Bar"']);

  // A head that stays at the top of its own scrolling page, as the head of Settings does, with a button in it.
  const stickyHead = (ground: string): string =>
    `<div class="scroller"><div class="tall"><div class="head ${ground}"><button id="done" style="left: 20px; top: 0">Done</button></div><button id="option" style="left: 20px; top: 200px">Option</button></div></div>`;
  await show(stickyHead('paper'));
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 170));
  assert.equal(await wholeBoxesMeet('done', 'option'), true);
  assert.deepEqual(await controlProblems(page, 44), [], 'a button under a head of paper is hidden by the paper, not by the button in the head');
  // The same head with no ground of its own hides nothing: both buttons are then to be seen in one place, and that is reported.
  await show(stickyHead(''));
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 170));
  assert.deepEqual(await controlProblems(page, 44), ['button. "Done" overlaps button. "Option"'], 'a bar that can be seen through is no excuse');

  // A sheet of paper laid over a button hides it; a button on that sheet is not on the one beneath. Without the sheet it is.
  const laidOver = (ground: string): string =>
    `<button id="under" style="left: 40px; top: 40px">Under</button><div class="${ground}" style="position: absolute; left: 0; top: 0; width: 300px; height: 300px"><button id="over" style="left: 60px; top: 60px">Over</button></div>`;
  await show(laidOver('paper'));
  assert.deepEqual(await controlProblems(page, 44), []);
  await show(laidOver(''));
  assert.deepEqual(await controlProblems(page, 44), ['button. "Under" overlaps button. "Over"']);

  // A screen that has just come under a press takes none for a moment, and what takes no press the browser does not
  // find at any point: asked then, it would have nothing in the way anywhere. The measure waits for the screen.
  const takesNoPress = (body: string): string => `<div id="screen" style="pointer-events: none">${body}</div>`;
  const takesThemAgain = (): Promise<void> =>
    page.evaluate(() => {
      window.setTimeout(() => ((document.getElementById('screen') as HTMLElement).style.pointerEvents = ''), 300);
    });
  await show(takesNoPress(stickyHead('')));
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 170));
  await takesThemAgain();
  assert.deepEqual(await controlProblems(page, 44), ['button. "Done" overlaps button. "Option"'], 'two controls on each other are found on a screen that was taking no press when it was measured');
  await show(takesNoPress(stickyHead('paper')));
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 170));
  await takesThemAgain();
  assert.deepEqual(await controlProblems(page, 44), [], 'and once it takes them again the browser is asked as before: the paper hides the option');
  // A screen that never takes a press again cannot be asked at all. Then the seen parts alone are gone by, and
  // the option under the paper is reported: that it could not be asked is never taken for nothing being in the way.
  await show(takesNoPress(stickyHead('paper')));
  await page.locator('.scroller').evaluate((node) => (node.scrollTop = 170));
  assert.deepEqual(await controlProblems(page, 44), ['button. "Done" overlaps button. "Option"']);
  await show(takesNoPress('<button id="a" style="left: 20px; top: 20px">One</button><button id="b" style="left: 60px; top: 60px">Two</button><button id="c" style="left: 200px; top: 20px">Three</button>'));
  assert.deepEqual(await controlProblems(page, 44), ['button. "One" overlaps button. "Two"']);

  // A control smaller than a thumb is reported with its size.
  await show('<button id="a" style="left: 20px; top: 20px; width: 30px; height: 40px">Small</button>');
  assert.deepEqual(await controlProblems(page, 44), ['button. "Small" is 30 by 40']);
  assert.deepEqual(await controlProblems(page, 24), []);
  await context.close();
});

/** Text that is hard to read: under 4.5 to 1 against what it stands on (3 to 1 for large or bold display type is not relied on). */
function faintText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Rgba = [number, number, number, number];
    const parse = (colour: string): Rgba => {
      const parts = (colour.match(/[\d.]+/g) ?? []).map(Number);
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? (parts[3] ?? 1) : 1];
    };
    const over = (top: Rgba, under: Rgba): Rgba => {
      const a = top[3];
      return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
    };
    const light = (c: Rgba): number => {
      const f = (v: number): number => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const ground = (node: Element): Rgba => {
      const layers: Rgba[] = [];
      for (let up: Element | null = node; up; up = up.parentElement) {
        const bg = parse(getComputedStyle(up).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 1) break;
      }
      let result: Rgba = [255, 255, 255, 1];
      for (const layer of layers.reverse()) result = over(layer, result);
      return result;
    };
    const faint: string[] = [];
    const seen = new Set<string>();
    for (const node of document.querySelectorAll<HTMLElement>('body *')) {
      if (node.closest('[inert]') || node.closest('svg') || node.closest('[hidden]') || node.classList.contains('sr')) continue;
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const own = Array.from(node.childNodes).some((child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? '').trim() !== '');
      if (!own) continue;
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      // A disabled control is allowed to be faint; so is a placeholder.
      if (node.closest(':disabled')) continue;
      let opacity = 1;
      for (let up: Element | null = node; up; up = up.parentElement) opacity *= parseFloat(getComputedStyle(up).opacity);
      const bg = ground(node);
      const ink = parse(style.color);
      ink[3] *= opacity;
      const fg = over(ink, bg);
      const la = light(fg);
      const lb = light(bg);
      const ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      if (ratio < 4.5) {
        const key = `${node.className}|${style.color}`;
        if (seen.has(key)) continue;
        seen.add(key);
        faint.push(`${node.tagName.toLowerCase()}.${node.className}: "${(node.textContent ?? '').trim().slice(0, 30)}" ${style.color} on rgb(${bg.slice(0, 3).map(Math.round).join(', ')}) is ${ratio.toFixed(2)}`);
      }
    }
    return faint;
  });
}

/** Everything that can be measured about the screen as it stands; scrolls the given box through to its end. */
async function measure(page: Page, what: string, least: number, scroller?: string): Promise<string[]> {
  const problems: string[] = [];
  const look = async (where: string): Promise<void> => {
    if (!(await fitsSideways(page))) problems.push(`${what}${where}: scrolls sideways`);
    for (const problem of await controlProblems(page, least)) problems.push(`${what}${where}: ${problem}`);
    for (const problem of await clippedText(page)) problems.push(`${what}${where}: cut off: ${problem}`);
    for (const problem of await faintText(page)) problems.push(`${what}${where}: faint: ${problem}`);
  };
  if (!scroller) {
    await look('');
    return problems;
  }
  const box = page.locator(scroller).first();
  await box.evaluate((node) => (node.scrollTop = 0));
  for (let part = 0; part < 40; part++) {
    await look(part === 0 ? '' : ` (part ${part + 1})`);
    const more = await box.evaluate((node) => {
      const before = node.scrollTop;
      node.scrollTop = before + Math.max(120, Math.floor(node.clientHeight * 0.7));
      return node.scrollTop > before + 1;
    });
    if (!more) break;
  }
  return [...new Set(problems)];
}

/** A game well on: something of everything in the notebook. */
const FULL = `
  const ideas = Object.keys(story.ideas);
  state.ideas = {};
  state.ideas[ideas[0]] = { status: 'held' }; state.ideas[ideas[1]] = { status: 'held' };
  state.ideas[ideas[2]] = { status: 'mulling' }; state.ideas[ideas[3]] = { status: 'offered' }; state.ideas[ideas[4]] = { status: 'offered' };
  state.points = 1;
  state.counters = { ...state.counters, protest: 9, deference: 3, the_case: 14, the_life: 2, use: 6, regard: 5, rank: 7, helper: 3, haste: 11, oration: 1, as_required: 0 };
  const doors = ${DOOR_KEYS};
  doors.slice(0, 9).forEach((key, i) => { state.doorsSeen[key] = true; if (i % 2 === 0) state.doorsTried[key] = true; });
  const tasks = Object.keys(story.tasks);
  tasks.slice(0, 4).forEach((id, i) => { state.tasks[id] = i === 0 ? 'done' : 'open'; });
  Object.keys(story.items).slice(0, 4).forEach((id) => { state.items[id] = 1; });
  const chapters = Object.keys(story.chapters);
  state.chapter = chapters[4];
  while (state.file.length < 23) state.file.push({ text: 'The accused was observed to consult a timetable in the corridor and to put it away again.', chapter: chapters[Math.min(4, Math.floor(state.file.length / 5))] });
`;

const SIZES: readonly (readonly [string, BrowserContextOptions, number])[] = [
  ['a 360 by 740 phone', PHONE, 44],
  ['a 390 by 844 phone', PHONE_390, 44],
  ['a 1280 by 800 desktop', DESKTOP, 24],
];

for (const textSize of [0, 2] as const) {
  for (const [name, options, least] of SIZES) {
    test(`every screen on ${name}${textSize === 2 ? ' with the largest text' : ''}: no sideways scroll, no control on another, nothing too small, cut off or faint`, async () => {
      const { page, context, errors, externalRequests } = await openGame(harness, options, 'e2e&seed=21', async (ctx) => {
        await ctx.addInitScript((size) => {
          if (window.localStorage.getItem('matter-of-k.settings') === null) window.localStorage.setItem('matter-of-k.settings', JSON.stringify({ textSize: size, pace: 'all', reducedMotion: true }));
        }, textSize);
      });
      const problems: string[] = [];
      const check = async (what: string, scroller?: string): Promise<void> => {
        problems.push(...(await measure(page, what, least, scroller)));
      };
      const size = options.viewport as { width: number; height: number };
      assert.deepEqual(await page.evaluate(() => [window.innerWidth, window.innerHeight]), [size.width, size.height]);

      // The cover, bare; its two dialogs.
      await check('cover');
      await page.getByRole('button', { name: 'Settings' }).click();
      await check('settings from the cover', '.settings');
      await page.getByRole('button', { name: 'Actual acquittal: destroy the file' }).click();
      await check('settings, asked once', '.settings');
      await page.getByRole('button', { name: 'Destroy the file', exact: true }).click();
      await check('settings, asked twice', '.settings');
      await page.getByRole('button', { name: 'Leave it' }).click();
      await page.getByRole('button', { name: 'Done' }).click();
      await page.getByRole('button', { name: 'Archive' }).click();
      await check('archive, empty', '.archive');
      await page.getByRole('button', { name: 'Back' }).click();

      // The sheet: the chapter card, lines, a choice, a place, checks.
      await begin(page);
      await check('the chapter card', '.sheet');
      await readOn(page);
      await check('the first choice', '.sheet');
      await botPlay(page, 21, 600, `g.view().mode === 'explore' && g.state().tally.checksPassed + g.state().tally.checksFailed > 0`);
      await readOn(page);
      assert.equal(await game<string>(page, 'g.view().mode'), 'explore');
      await check('looking around, after checks', '.sheet');

      // The notebook, with something of everything in it.
      await doctorAndResume(page, FULL);
      await readOn(page);
      await check('resumed', '.sheet');
      for (const tab of ['File', 'Submission', 'Calendar']) {
        await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
        if (tab === 'File') await page.locator('.made-toggle').first().click();
        await check(`the ${tab} tab`, '.view-panel');
      }
      await page.getByRole('tab', { name: /^Sheet/ }).click();
      await page.locator('.topbar').getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Export the file as text' }).click();
      await check('settings in the game, with the file exported', '.settings');
      await page.getByRole('button', { name: 'Done' }).click();

      // A portrait, large, if anyone met so far has one.
      if ((await page.locator('.sheet .page button.card').count()) > 0) {
        await page.locator('.sheet .page button.card').last().click();
        await check('a portrait, large');
        await page.keyboard.press('Escape');
      }

      // The end: the ending, the Reading, the accounts; then the cover with a file to resume, and the Archive with a frame filled.
      const played = await botPlay(page, 21, 9000);
      assert.ok(played.ending !== null, 'the game ended');
      await readOn(page);
      await check('the ending', '.sheet');
      await page.getByRole('button', { name: 'The Reading' }).click();
      await page.getByRole('button', { name: 'Close the file' }).waitFor();
      await check('the Reading and the accounts', '.sheet');
      await page.getByRole('button', { name: 'Close the file' }).click();
      await page.getByRole('button', { name: 'Begin', exact: true }).waitFor();
      await page.evaluate(() => {
        const entries = JSON.parse(window.localStorage.getItem('matter-of-k.archive') ?? '[]') as { id: string; date: string; leaves: number }[];
        for (const id of ['not_fetched', 'advocates_client', 'apparent_acquittal', 'protraction', 'like_a_dog']) entries.push({ id, date: '2026-11-30', leaves: 112 });
        window.localStorage.setItem('matter-of-k.archive', JSON.stringify(entries));
      });
      await page.getByRole('button', { name: 'Archive' }).click();
      assert.equal(await page.locator('.archive .legend').count(), 6);
      await check('archive, full, with six legends', '.archive');
      await page.getByRole('button', { name: 'Back' }).click();
      await beginThroughForm(page);
      await page.reload();
      await page.locator('html.game-ready').waitFor();
      await check('cover with a file to resume');

      assert.deepEqual(problems, [], `${problems.length} problems`);
      assert.deepEqual(errors, [], 'no console errors');
      assert.deepEqual(externalRequests, [], 'no request leaves the local server');
      await context.close();
    });
  }
}

test('the wide layout: notes in the margin beside their lines, a sheet of about 62 characters, the strap, the tabs above', async () => {
  const { page, context, errors } = await openGame(harness, DESKTOP, 'e2e&seed=1', fastPace);
  await begin(page);
  await botPlay(page, 1, 500, `g.state().tally.lines > 40`);
  await readOn(page);

  const layout = await page.evaluate(() => {
    const box = (selector: string): DOMRect => (document.querySelector(selector) as HTMLElement).getBoundingClientRect();
    const sheet = box('.view-sheet');
    const side = box('.side');
    const tabs = box('.tabs');
    const picture = box('.picture');
    const strap = box('.strap');
    const topbar = box('.topbar');
    // Each note box against the line before it on the page: same top, and wholly to its left.
    const notes = Array.from(document.querySelectorAll<HTMLElement>('.sheet .page > .notes')).map((note) => {
      let line = note.previousElementSibling as HTMLElement | null;
      while (line && line.classList.contains('notes')) line = line.previousElementSibling as HTMLElement | null;
      const n = note.getBoundingClientRect();
      const l = line?.getBoundingClientRect();
      return { beside: l ? Math.abs(n.top - l.top) < 1.5 : false, left: l ? n.right <= l.left + 0.5 : false, width: n.width, voices: note.querySelectorAll('.e-voice').length, sameRow: line ? note.style.gridRow === line.style.gridRow : false };
    });
    // The lines of narration as they are printed, each counted in characters: the blank a line is broken at is not
    // printed and is not counted. A full line is any line of a paragraph but its last.
    let longest = 0;
    const full: number[] = [];
    for (const p of document.querySelectorAll<HTMLElement>('.sheet .page > .e-narr')) {
      const text = p.firstChild;
      if (!text || text.nodeType !== Node.TEXT_NODE) continue;
      const range = document.createRange();
      const whole = text.textContent ?? '';
      let lineTop = -1;
      let line = '';
      const lines: string[] = [];
      for (let i = 0; i < whole.length; i++) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        if (Math.abs(r.top - lineTop) > 4) {
          if (line) lines.push(line);
          lineTop = r.top;
          line = '';
        }
        line += whole[i];
      }
      if (line) lines.push(line);
      lines.forEach((one, i) => {
        const printed = one.replace(/\s+$/, '').length;
        longest = Math.max(longest, printed);
        if (i < lines.length - 1) full.push(printed);
      });
    }
    const column = (document.querySelector('.sheet .page > .e-narr') as HTMLElement).getBoundingClientRect();
    return {
      sheet: { left: sheet.left, right: sheet.right, top: sheet.top },
      side: { left: side.left, right: side.right, top: side.top, bottom: side.bottom },
      tabs: { top: tabs.top, bottom: tabs.bottom, left: tabs.left, right: tabs.right },
      order: [picture.top, strap.top, topbar.top],
      notes,
      longest,
      fullLines: full.length,
      measure: full.reduce((sum, n) => sum + n, 0) / Math.max(1, full.length),
      column: { left: column.left, width: column.width },
      overlaps: Array.from(document.querySelectorAll<HTMLElement>('.sheet .page > .notes')).filter((note, i, all) => all.slice(i + 1).some((other) => other.getBoundingClientRect().top < note.getBoundingClientRect().bottom - 0.5 && other.getBoundingClientRect().bottom > note.getBoundingClientRect().top + 0.5)).length,
      voicesOutside: document.querySelectorAll('.sheet .page > .e-voice').length,
    };
  });

  // Three columns: margin, sheet, and the right-hand column; four tabs above the sheet.
  assert.ok(layout.tabs.bottom <= layout.sheet.top + 1, 'the tabs are above the sheet');
  assert.ok(layout.tabs.right <= layout.side.left + 1, 'and do not run over the right-hand column');
  assert.equal(await page.getByRole('tab').count(), 4);
  assert.ok(layout.side.left >= layout.sheet.right - 1, 'the right-hand column is to the right of the sheet');
  assert.ok((layout.order[0] ?? 0) < (layout.order[1] ?? 0) && (layout.order[1] ?? 0) < (layout.order[2] ?? 0), 'in it: the picture, the card under its strap, the meters and the spine');

  // The voices' notes stand in the left margin, each beside the line it follows, and none on another.
  assert.ok(layout.notes.length > 2, `voices have spoken (${layout.notes.length} margin notes)`);
  assert.equal(layout.voicesOutside, 0, 'every voice note is in the margin');
  for (const note of layout.notes) {
    assert.ok(note.beside && note.sameRow, 'a note starts level with the line it follows');
    assert.ok(note.left, 'and stands wholly to its left');
    assert.ok(note.voices >= 1 && note.width >= 150, 'with room to be read');
  }
  assert.equal(layout.overlaps, 0, 'no note lies on another');

  // The sheet's measure: how many characters a full line holds, one line with another.
  //
  // This used to take the longest line on the page for the measure and ask that it have no more than 66
  // characters; and it counted the blank a line is broken at, so that a line of 66 was 67. It was never reached
  // (the test failed above, at the notes) and so was never found wrong. The longest line says what happens to be
  // written on the page, not how wide the column is: a line of narrow letters holds more than a line of wide ones.
  // Set in this column, the whole script has full lines of 61.5 characters on the average and of up to 71, and one
  // in thirty has more than 66. So it is the average that is asked for, within four of 62 either way: the old 66
  // above, now asked of the right thing, and below, 58 where the longest line had only to reach 50. Of the longest
  // line it is asked only that it stay inside what a line of print may ever be, 75.
  assert.ok(layout.fullLines >= 20, `there are full lines enough to take an average of (${layout.fullLines})`);
  assert.ok(layout.measure <= 66, `a line of the sheet holds about 62 characters, not more (${layout.measure.toFixed(1)} on the average)`);
  assert.ok(layout.measure >= 58, `and it is not a narrow strip either (${layout.measure.toFixed(1)})`);
  assert.ok(layout.longest <= 75, `no line is longer than a line of print should be (the longest has ${layout.longest})`);

  // The speaker's card is tucked under the black elastic.
  await botPlay(page, 2, 600, `document.querySelector('.strap:not(.empty) .strap-card') !== null`);
  await readOn(page);
  if ((await page.locator('.strap:not(.empty) .strap-card').count()) > 0) {
    const strap = await page.evaluate(() => {
      const card = (document.querySelector('.strap .strap-card') as HTMLElement).getBoundingClientRect();
      const band = document.querySelector('.strap .strap-band') as HTMLElement;
      const b = band.getBoundingClientRect();
      const strapBox = (document.querySelector('.strap') as HTMLElement).getBoundingClientRect();
      return { across: b.left <= card.left && b.right >= card.right, over: b.top > card.top && b.bottom < card.bottom, full: Math.abs(b.width - strapBox.width) < 2, dark: getComputedStyle(band).backgroundImage.includes('gradient'), name: (document.querySelector('.strap .who') as HTMLElement).innerText };
    });
    assert.ok(strap.across && strap.over && strap.full && strap.dark, 'the band runs right across, over the card');
    assert.ok(strap.name.length > 0, "with the speaker's name beside it");
  }

  // Narrower, but still wide: the same holds at 920 pixels, and nothing scrolls sideways.
  await page.setViewportSize({ width: 920, height: 640 });
  await page.waitForTimeout(250);
  assert.ok(await fitsSideways(page));
  assert.deepEqual(await clippedText(page), [], 'no name in the margin is cut off at 920 wide');
  assert.equal(await page.locator('.sheet .page > .e-voice').count(), 0);
  // Below 900 the notes go back into the column, indented, in the same order.
  await page.setViewportSize({ width: 880, height: 640 });
  await page.waitForTimeout(250);
  const narrow = await page.evaluate(() => {
    const note = document.querySelector('.sheet .page > .notes') as HTMLElement;
    let line = note.previousElementSibling as HTMLElement;
    while (line.classList.contains('notes')) line = line.previousElementSibling as HTMLElement;
    return { below: note.getBoundingClientRect().top >= line.getBoundingClientRect().bottom - 1, display: getComputedStyle(document.querySelector('.sheet .page') as Element).display };
  });
  assert.deepEqual(narrow, { below: true, display: 'block' }, 'on a narrow screen a note follows its line');
  assert.ok(await fitsSideways(page));

  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

// The tests above look at the bar in whatever chapter the game happens to be in, and the first chapters have
// short names. The eighth has a long one, "Advocate, Manufacturer, Painter", and its line in the bar was cut off:
// on a phone by a letter, and in the right-hand column of a wide page 920 across by half a word. So every
// chapter's line is looked at here, at every size of text, at the widths a page is shown at.
test('the month and the chapter in the bar are never cut off: every chapter, at every size of text, on phones and on wide pages', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=1', fastPace);
  await begin(page);
  await readOn(page);
  const chapters = await game<string[]>(page, 'Object.keys(g.story.chapters)');
  assert.ok(chapters.length > 3);
  const WIDTHS: readonly (readonly [number, number])[] = [
    [320, 640],
    [360, 740],
    [390, 844],
    [900, 700],
    [920, 640],
    [1280, 800],
  ];
  const cut: string[] = [];
  let lines = 0;
  for (const id of chapters) {
    // The game as it would be taken up again in that chapter: the bar is then filled in as a resumed game's is.
    await doctorAndResume(page, `state.chapter = ${JSON.stringify(id)};`);
    await readOn(page);
    const name = await game<string>(page, `g.engine.tell(g.story.chapters[${JSON.stringify(id)}].name)`);
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      for (const size of [-1, 0, 1, 2]) {
        const bar = await page.evaluate((text) => {
          // The size of text as Settings would set it; the page fits its names again whenever it changes width.
          document.documentElement.dataset['text'] = String(text);
          window.dispatchEvent(new Event('resize'));
          const when = document.querySelector('.topbar .bar-when') as HTMLElement;
          const box = when.getBoundingClientRect();
          const bar = (document.querySelector('.topbar') as HTMLElement).getBoundingClientRect();
          const button = (document.querySelector('.topbar .bar-settings') as HTMLElement).getBoundingClientRect();
          // The words themselves, measured: they must lie inside the line's box, and the box inside the bar and clear of the button.
          const range = document.createRange();
          range.selectNodeContents(when);
          const words = range.getBoundingClientRect();
          return {
            text: when.textContent ?? '',
            has: when.clientWidth,
            needs: when.scrollWidth,
            wordsInside: words.left >= box.left - 0.5 && words.right <= box.right + 0.5,
            insideBar: box.left >= bar.left - 0.5 && box.right <= bar.right + 0.5,
            clearOfButton: box.right <= button.left + 0.5 || box.left >= button.right - 0.5 || box.bottom <= button.top + 0.5 || box.top >= button.bottom - 0.5,
            type: parseFloat(getComputedStyle(when).fontSize),
            rows: Math.round(box.height / parseFloat(getComputedStyle(when).lineHeight)),
          };
        }, size);
        lines++;
        const where = `"${bar.text}" at ${width} wide, text ${size}`;
        assert.ok(bar.text.endsWith(name) && /^Month \d+ of twelve · /.test(bar.text), `${where}: the bar says the month and the chapter`);
        if (bar.needs > bar.has + 1 || !bar.wordsInside) cut.push(`${where}: needs ${bar.needs}, has ${bar.has}`);
        if (!bar.insideBar || !bar.clearOfButton) cut.push(`${where}: the line is not inside the bar, or lies on the Settings button`);
        // On a phone it is one line, in type made smaller to fit but still to be read (fitText goes no lower than six
        // tenths of 10.5 pixels). In the column of a wide page it keeps its size and takes more lines instead: three
        // at the most as the text usually is, four at the largest in the narrowest column.
        if (bar.type < 6.3) cut.push(`${where}: set in type of ${bar.type} pixels`);
        const most = width < 900 ? 1 : size <= 0 ? 3 : 4;
        if (bar.rows > most) cut.push(`${where}: takes ${bar.rows} lines`);
      }
    }
    await page.setViewportSize(PHONE.viewport as { width: number; height: number });
  }
  assert.equal(lines, chapters.length * WIDTHS.length * 4);
  assert.deepEqual(cut, [], 'no chapter’s line in the bar is cut off');
  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});

test('what a screen reader is given: the sheet as a log read in order, pictures with their descriptions, names for everything pressed', async () => {
  const { page, context, errors } = await openGame(harness, PHONE, 'e2e&seed=5');
  await begin(page);

  // The sheet is a polite live region, and what arrives is added at its end, in order.
  const log = page.locator('.sheet .page');
  assert.equal(await log.getAttribute('role'), 'log');
  assert.equal(await log.getAttribute('aria-live'), 'polite');
  await page.evaluate(() => {
    const added: string[] = [];
    (window as unknown as { added: string[] }).added = added;
    const pageNode = document.querySelector('.sheet .page') as HTMLElement;
    // The last thing the page was given, as the records tell it: a line, or the box of margin notes that goes with one.
    let last: Node | null = pageNode.lastElementChild;
    new MutationObserver((records) => {
      // The records are handed over after the event, and many clicks' worth at once: by then a line that was added
      // last has others after it. So where a line stood when it arrived is read from its record (nothing came after
      // it: nextSibling was null), and not from the page as it is by now, which is what this used to look at and
      // why it took every line but the newest for one put in the middle.
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          const atEnd = record.nextSibling === null;
          if (record.target === pageNode) {
            // Added last, never put in above something already read (a box for notes is not a line, but it too must come last).
            if (node.classList.contains('e') || !atEnd) added.push(atEnd ? 'end' : 'middle');
            if (atEnd) last = node;
          } else if (node.classList.contains('e')) {
            // A voice's note goes into the box of the line it follows: the last thing on the page, and the note last in it.
            added.push(atEnd && record.target === last ? 'end' : 'middle');
          }
        }
      }
    }).observe(pageNode, { childList: true, subtree: true });
  });
  await botPlay(page, 5, 120);
  await readOn(page);
  const added = await page.evaluate(() => (window as unknown as { added: string[] }).added);
  assert.ok(added.length > 20, `lines arrived (${added.length})`);
  assert.deepEqual([...new Set(added)], ['end'], 'each line was added after everything before it');
  // The order on the page is the order of the record.
  const record = await game<string[]>(page, `g.state().record.filter((e) => e.t === 'line' && e.kind !== 'voice').map((e) => e.text)`);
  const pageText = await log.evaluate((node) => (node as HTMLElement).textContent ?? '');
  let at = 0;
  for (const text of record.slice(-12)) {
    const found = pageText.indexOf(text, at);
    assert.ok(found >= 0, `the page has the record's lines in the record's order: "${text.slice(0, 40)}"`);
    at = found;
  }

  // Every picture says what it shows; every control has a name; nothing is named by a symbol alone.
  const unnamed = await page.evaluate(() => {
    const out: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('button, [role="tab"], input, textarea, [role="img"]')) {
      if (node.closest('[hidden]')) continue;
      const name = (node.getAttribute('aria-label') ?? node.textContent ?? '').trim() || (node.id && (document.querySelector(`label[for="${node.id}"]`)?.textContent ?? '')) || (node.closest('label')?.textContent ?? '').trim();
      if (!name || name.length < 2) out.push(`${node.tagName.toLowerCase()}.${node.className}`);
    }
    for (const svg of document.querySelectorAll('svg')) {
      // A drawing is either described by the box it is in, or hidden from the reader as decoration.
      if (!svg.closest('[role="img"][aria-label], [aria-hidden="true"], button, [role="tab"]')) out.push(`svg in .${(svg.parentElement as HTMLElement).className}`);
    }
    return out;
  });
  assert.deepEqual(unnamed, []);
  const place = await game<string | null>(page, `(() => { const s = g.state(); const loc = g.story.locations[s.location]; return loc ? loc.about : null; })()`);
  if (place !== null) assert.equal(await page.locator('.picture .plate').getAttribute('aria-label'), place, "the picture carries the place's description as its text");
  assert.equal(await page.locator('.picture .plate').getAttribute('role'), 'img');

  // The page has one main landmark and a language.
  assert.equal(await page.locator('main').count(), 1);
  // English, and, as index.html has said since the first build, British English (the game's spelling throughout).
  // This used to ask for "en" exactly, and was never reached to be found wrong: the test failed before it, above.
  assert.match(await page.evaluate(() => document.documentElement.lang), /^en(-GB)?$/, 'the page says it is in English');

  // The meters and the file are told in words.
  assert.match((await page.locator('.topbar .meter').first().getAttribute('aria-label')) ?? '', /^[A-Z][a-z]+: \d+ of \d+$/);
  assert.match((await page.locator('.topbar .bar-file').getAttribute('aria-label')) ?? '', /^The file: (no leaves|\d+ lea(f|ves))\. Stage: .+\.$/);

  // A tab panel is named by its tab, and takes the focus when its tab is chosen with the pointer.
  await page.getByRole('tab', { name: /^Calendar/ }).click();
  const panel = page.getByRole('tabpanel');
  assert.equal(await panel.getAttribute('aria-labelledby'), 'tabname-calendar');
  assert.equal(await page.getByRole('tab', { selected: true }).count(), 1);
  assert.deepEqual(await page.getByRole('tab').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('tabindex'))), ['-1', '-1', '-1', '0'], 'one stop in the strip: the tab that is showing');
  // Headings in the panel go down in order, none skipped.
  for (const tab of ['File', 'Submission', 'Calendar']) {
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    const levels = await page.locator('.view-panel').evaluate((node) => Array.from(node.querySelectorAll('h1, h2, h3, h4, h5')).map((h) => Number(h.tagName.slice(1))));
    assert.ok(levels.length > 0 && levels[0] === 2, `${tab} begins with its heading`);
    for (let i = 1; i < levels.length; i++) assert.ok((levels[i] ?? 0) - (levels[i - 1] ?? 0) <= 1, `${tab}: no heading level is skipped (${levels.join(' ')})`);
  }

  assert.deepEqual(errors, [], 'no console errors');
  await context.close();
});
