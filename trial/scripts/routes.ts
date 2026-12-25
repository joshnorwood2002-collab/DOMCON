// The routes to the endings: for each ending that a wandering bot does not
// reach, how a player who wants it plays. An ending of this game is a year of
// decisions that agree with one another (an advocate kept and knelt to; three
// evenings on the judges' stairs), and no random walk makes them. A route is
// a BotGuide (src/engine/bot.ts): patterns for what to take when it is on
// offer and what to leave alone. Everything it does not decide is left to the
// bot's ordinary wandering, so a route is tried with one seed after another
// until the ending is reached.
//
// The playtest (scripts/playtest.ts) plays these before it wanders, and its
// strict verdict counts an ending a route reached as reached. Run this file
// to see how hard each route is:
//
//   node scripts/routes.ts [--tries N]
//
// The tours, further down, are guides of the same kind that are after no
// ending: each spends every evening it can in one place of the town, so that
// the later evenings there are played at all. This file plays them too and
// says whether any of their games went wrong.
//
// The patterns are tested against the key of an option, then its label as the
// script writes it (the protagonist's words still in braces), then what a
// player can see about it. They name labels and not keys wherever they can:
// a label says what the route means, and a writer who rewords one will see
// the route fail and know why.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Id } from '../src/contracts.ts';
import { ROUTE_TRIES, sweep } from '../src/engine/bot.ts';
import type { BotGuide } from '../src/engine/bot.ts';
import { loadStoryDir } from '../src/story/load.ts';
import { parseStory } from '../src/story/parse.ts';

/** The Evenings that count as the life and not the case. */
const THE_LIFE: readonly RegExp[] = [/Stay late at the bank/, /Go to Elsa/, /Go to the regulars' table/, /Go out into the town/, /Take the train to .* mother/];

export const ROUTES: Readonly<Record<Id, BotGuide>> = {
  // The advocate is kept, and the client learns from Block how it is done.
  advocates_client: {
    prefer: [/Watch how it is done/, /^block\.kept\S* Kneel/, /Say nothing tonight, and let it stand/],
    avoid: [/You are dismissed/],
    ideas: ['dogs_patience'],
  },
  // The painter carries the sheet round, and the accused brings the evenings.
  apparent_acquittal: {
    prefer: [/Get me the apparent acquittal/, /Go the round of the judges with the painter/],
    avoid: [/Protraction\. I shall report/, /unsummoned/],
  },
  // The case is kept where it is, by reporting as each month turns.
  protraction: {
    prefer: [/Protraction\. I shall report/, /Report to the Examining Magistrate/],
    avoid: [/Get me the apparent acquittal/],
  },
  // Neither of the painter's two, no advocate, the parable read as a door meant
  // for one person only and that reading kept, written into the Submission and
  // copied fair on an evening at the desk (the one evening given to the case),
  // and for the rest a year given to the life. Breath is saved for the cathedral:
  // no door is tried but that one.
  not_fetched: {
    prefer: [/I want neither/, /You are dismissed/, /Say that the door was his own/, /I keep my reading all the same/, ...THE_LIFE],
    avoid: [/Get me the apparent acquittal/, /Protraction\. I shall report/, /unsummoned/, /Go to the advocate/, /Sit down at \S+ desk/, / DOOR/],
    ideas: ['door_only_for_me'],
    now: (state) => (state.ideas['door_only_for_me']?.status === 'mulling' ? [/Sit down at \S+ desk/] : []),
  },
  // The last evening of the year, at the variety on the meadow: the table under
  // the placard, and the train. Going out into the town that evening is left to
  // chance, so that the route does not spend its preference on earlier evenings.
  taken_on: {
    prefer: [/Get on the train/, /Step up to the table/, /gentleman at the table|Tonight somebody is sitting at it/, / Lights on the meadow.* SPOT/],
    avoid: [/Turn away from the table/, /Keep the place for me/],
  },
};

/** The Evening that is spent in the town. */
const THE_TOWN = /Go out into the town/;

/**
 * The tours: guided games that are after no ending. A wanderer has at most
 * eight evenings in the town and spreads them over its places, so it seldom
 * sees the third evening in one place and hardly ever the fourth. A tour goes
 * out whenever it can and always to the same place. The playtest plays each a
 * few times after the routes, and what they reach counts as reached.
 */
export const TOURS: Readonly<Record<string, BotGuide>> = {
  inn: { prefer: [THE_TOWN, / The inn by the bridge.* SPOT/] },
  fair: { prefer: [THE_TOWN, / Lights on the meadow.* SPOT/] },
  quay: { prefer: [THE_TOWN, / Masts at the quay.* SPOT/] },
  house: { prefer: [THE_TOWN, / A house door in Charlottenstrasse.* SPOT/] },
};

async function main(): Promise<number> {
  const at = process.argv.indexOf('--tries');
  const asked = at >= 0 ? Number(process.argv[at + 1]) : ROUTE_TRIES;
  if (!Number.isInteger(asked) || asked < 1) {
    console.error('usage: node scripts/routes.ts [--tries N]');
    return 2;
  }
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { story, diagnostics } = parseStory(await loadStoryDir(path.join(root, 'story')));
  if (!story || diagnostics.some((d) => d.severity === 'error')) {
    console.error('The script in story/ does not compile. Run "npm run lint-story".');
    return 2;
  }
  const unknown = Object.keys(ROUTES).filter((id) => !Object.hasOwn(story.endings, id));
  if (unknown.length > 0) {
    console.error(`scripts/routes.ts has a route to an ending the story does not have: ${unknown.join(', ')}`);
    return 2;
  }
  const report = sweep(story, { runs: 0, routes: ROUTES, routeTries: asked, tours: TOURS });
  let failed = 0;
  for (const [ending, result] of Object.entries(report.routes)) {
    if (result.run === null) {
      failed++;
      console.log(`${ending.padEnd(20)} NOT REACHED in ${result.tries} tries`);
    } else {
      console.log(`${ending.padEnd(20)} reached at try ${result.tries} (seed ${result.run.seed}, ${result.run.policy}, played by ${result.run.cast})`);
    }
  }
  for (const [name, games] of Object.entries(report.tours)) {
    const wrong = [...report.stuck, ...report.errored, ...report.stepLimit, ...report.braces].filter((run) => run.route === name);
    failed += wrong.length;
    console.log(`tour ${name.padEnd(15)} ${games} games${wrong.length === 0 ? '' : `, ${wrong.length} went wrong (seed ${wrong.map((run) => run.seed).join(', ')}): node scripts/playtest.ts --seed N --policy P --route ${name}`}`);
  }
  return failed === 0 ? 0 : 1;
}

// Run only when executed directly, so the playtest can import the routes.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (status) => {
      process.exitCode = status;
    },
    (error: unknown) => {
      console.error(error instanceof Error ? (error.stack ?? error.message) : error);
      process.exitCode = 2;
    },
  );
}
