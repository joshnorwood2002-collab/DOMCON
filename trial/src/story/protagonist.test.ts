// Tests for what the format has so that a player can make their own
// protagonist: the declarations (PROTAGONIST, ADDRESS, CREATION, DISPOSITION,
// the GROUP of a METER, the SCORES of a BUILD), the protagonist's words in
// text, and the warning for a script that still names its protagonist
// outright. Every mistake is reported once, on its line, in words that say
// what to write instead.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Diagnostic, SourceRef, Story } from '../contracts.ts';
import { originsOf, parseStory } from './parse.ts';

// The script under test goes first, so that its line numbers are its own.
const WORLD = `
GROUP bank "The Bank"
GROUP lodging "The Lodging"
GROUP attic "The Attic"
VOICE ledger "The Ledger" IN bank
VOICE manners "Manners" IN lodging
VOICE lungs "The Lungs" IN attic
VOICE accused "The Accused" IN attic LOCKED
COUNTER defiance "Defiance" CONDUCT
ENDING out "Out"
CHAPTER one "One"
  NUMBER: 1
  MONTH: 1
BUILD plain "Plain"
  RATINGS: ledger 2, manners 2, lungs 2, accused 0
LOCATION a.room "Room"
  ART room
START -> a.start
NODE a.start
  > chapter one
  > move a.room
  -> a.begin
`;

function world(script: string): string {
  const text = script === '' || script.endsWith('\n') ? script : `${script}\n`;
  return /^NODE a\.begin$/m.test(text) ? text + WORLD : `${text}${WORLD}NODE a.begin\n  EXIT\n`;
}

function inNode(...body: string[]): string {
  return ['NODE a.begin', ...body.map((line) => `  ${line}`)].join('\n');
}

function check(script: string): { story: Story | null; diagnostics: Diagnostic[] } {
  return parseStory([{ name: 'test.docket', text: world(script) }]);
}

function show(diagnostics: readonly Diagnostic[]): string {
  return diagnostics.map((d) => `  ${d.line} ${d.severity} ${d.message}`).join('\n');
}

function compiled(script: string): Story {
  const { story, diagnostics } = check(script);
  assert.deepEqual(diagnostics, [], show(diagnostics));
  assert.ok(story);
  return story;
}

/** Where something was written, by the key the compiler keeps it under. */
function writtenAt(story: Story, key: string): SourceRef | undefined {
  const origins = originsOf(story);
  assert.ok(origins, 'a compiled story remembers where it was written');
  return origins.at[key];
}

/** Asserts that the script has exactly one problem: its severity, line, and what the message says. */
function only(script: string, severity: 'error' | 'warning', line: number, message: RegExp): void {
  const { diagnostics } = check(script);
  assert.equal(diagnostics.length, 1, `expected one problem, got:\n${show(diagnostics)}\nfor:\n${script}`);
  const [problem] = diagnostics;
  assert.ok(problem);
  assert.equal(problem.severity, severity, problem.message);
  assert.equal(problem.file, 'test.docket');
  assert.equal(problem.line, line, problem.message);
  assert.match(problem.message, message);
}

const CREATION = ['CREATION', '  POINTS: 7', '  LOWEST: 1', '  HIGHEST: 4', '  REACH: 2', '  SIGNATURE: 1'].join('\n');

/** CREATION as above with some of its lines changed or left out (null). */
function creation(change: Readonly<Record<string, string | null>>): string {
  return CREATION.split('\n')
    .flatMap((line) => {
      const key = /^ {2}([A-Z]+):/.exec(line)?.[1];
      if (key === undefined || !(key in change)) return [line];
      const value = change[key];
      return value === null || value === undefined ? [] : [`  ${key}: ${value}`];
    })
    .join('\n');
}

// ================================================================ what a script that declares none of it is

test('a script with none of the new declarations is written about Josef K., addressed as Herr, with no creation', () => {
  const story = compiled('');
  assert.deepEqual(story.protagonist, { forename: 'Josef', letter: 'K', address: 'herr', pronouns: 'he', appearance: { face: 'k', drawing: null, look: {} } });
  assert.deepEqual(story.addresses, { herr: { id: 'herr', name: 'Herr', sir: 'sir' } });
  assert.equal(story.creation, null);
  assert.deepEqual(story.dispositions, {});
  assert.equal(story.builds['plain']?.scores, undefined);
});

// ================================================================ PROTAGONIST

test('PROTAGONIST: everything about who the script is written about', () => {
  const story = compiled(
    ['PROTAGONIST', '  FORENAME: Anna', '  LETTER: B', '  ADDRESS: frau', '  PRONOUNS: she', '  FACE: anna-1', '  LOOK: build=slight hair=long dress=suit_2', 'ADDRESS herr "Herr"', '  SIR: sir', 'ADDRESS frau "Frau"', '  SIR: madam'].join('\n'),
  );
  assert.deepEqual(story.protagonist, { forename: 'Anna', letter: 'B', address: 'frau', pronouns: 'she', appearance: { face: 'anna-1', drawing: null, look: { build: 'slight', hair: 'long', dress: 'suit_2' } } });
  assert.deepEqual(writtenAt(story, 'protagonist'), { file: 'test.docket', line: 1 });
  assert.deepEqual(writtenAt(story, 'protagonist.look'), { file: 'test.docket', line: 7 });
});

test('PROTAGONIST: whatever is left out is Josef K.\u2019s, and the address is the first declared when there is no herr', () => {
  assert.deepEqual(compiled('PROTAGONIST\n  PRONOUNS: they').protagonist, { forename: 'Josef', letter: 'K', address: 'herr', pronouns: 'they', appearance: { face: 'k', drawing: null, look: {} } });
  assert.equal(compiled('PROTAGONIST\n  FORENAME: Anna Maria').protagonist.forename, 'Anna Maria');
  assert.equal(compiled('PROTAGONIST\n  LETTER: \u00D6').protagonist.letter, '\u00D6');
  const titles = 'ADDRESS doktor "Doktor"\n  SIR: Doktor\nADDRESS frau "Frau"\n  SIR: madam';
  assert.equal(compiled(titles).protagonist.address, 'doktor', 'no PROTAGONIST at all');
  assert.equal(compiled(`PROTAGONIST\n  LETTER: B\n${titles}`).protagonist.address, 'doktor', 'a PROTAGONIST without an ADDRESS line');
  assert.equal(compiled(`${titles}\nADDRESS herr "Herr"\n  SIR: sir`).protagonist.address, 'herr', 'herr, wherever it is declared');
  // With no ADDRESS declared, the one there is can still be named.
  assert.equal(compiled('PROTAGONIST\n  ADDRESS: herr').protagonist.address, 'herr');
});

test('PROTAGONIST: it stands alone, once, and has only its own lines', () => {
  only('PROTAGONIST anna', 'error', 1, /PROTAGONIST stands alone on its line; who the protagonist is goes on the lines indented beneath it \(FORENAME: Josef, LETTER: K and the rest\)\./);
  only('PROTAGONIST\n  LETTER: K\nPROTAGONIST\n  LETTER: B', 'error', 3, /PROTAGONIST may appear only once, and it is already at test\.docket:1\./);
  only('PROTAGONIST\n  NAME: Anna', 'error', 2, /This line does not belong to the PROTAGONIST\. Beneath the PROTAGONIST there can be FORENAME:, LETTER:, ADDRESS:, PRONOUNS:, FACE: and LOOK:\./);
  only('PROTAGONIST\n  LETTER: K\n  LETTER: B', 'error', 3, /LETTER is given twice for this PROTAGONIST\./);
});

test('PROTAGONIST: LETTER is exactly one capital letter', () => {
  const says = /LETTER is the one capital letter the protagonist's surname is reduced to, and nothing else: the script writes the full stop after it itself \(\{K\}\.\)\./;
  only('PROTAGONIST\n  LETTER: KB', 'error', 2, says);
  only('PROTAGONIST\n  LETTER: 7', 'error', 2, says);
  only('PROTAGONIST\n  LETTER: k', 'error', 2, /"k" will not do\. Write it as a capital: LETTER: K\.$/);
  only('PROTAGONIST\n  LETTER: K.', 'error', 2, /"K\." will not do\. Leave out the full stop: LETTER: K\.$/);
});

test('PROTAGONIST: PRONOUNS is he, she or they', () => {
  only('PROTAGONIST\n  PRONOUNS: it', 'error', 2, /PRONOUNS is he, she or they: how the script's own protagonist is referred to\. "it" will not do\.$/);
  only('PROTAGONIST\n  PRONOUNS: She', 'error', 2, /"She" will not do\. Write it in lowercase: PRONOUNS: she\.$/);
  only('PROTAGONIST\n  PRONOUNS: thy', 'error', 2, /"thy" will not do\. Did you mean "they"\?$/);
  for (const pronouns of ['he', 'she', 'they'] as const) assert.equal(compiled(`PROTAGONIST\n  PRONOUNS: ${pronouns}`).protagonist.pronouns, pronouns);
});

test('PROTAGONIST: its ADDRESS must be one the script declares', () => {
  const titles = 'ADDRESS frau "Frau"\n  SIR: madam\nADDRESS fraulein "Fr\u00E4ulein"\n  SIR: Fr\u00E4ulein';
  only(`PROTAGONIST\n  ADDRESS: fraulien\n${titles}`, 'error', 2, /There is no address called "fraulien"\. Did you mean "fraulein"\?/);
  only(`PROTAGONIST\n  ADDRESS: lungs\n${titles}`, 'error', 2, /There is no address called "lungs"\. "lungs" is a voice\./);
  only('PROTAGONIST\n  ADDRESS: frau', 'error', 2, /The script declares no ADDRESS, so the one form of address there is is "herr" \(Herr, sir\), and the protagonist's is given as "frau"\. Declare it: ADDRESS frau "Frau", with a SIR: line beneath it\./);
});

test('PROTAGONIST: a forename, a face and a look are what a player\u2019s could be', () => {
  only('PROTAGONIST\n  FORENAME: Wilhelmine Luise Auguste', 'error', 2, /FORENAME is the protagonist's first name as it is printed where the script has \{Josef\}: at most 16 characters, with no braces among them\. "Wilhelmine Luise Auguste" will not do\./);
  only('PROTAGONIST\n  FORENAME: Jo{sef', 'error', 2, /at most 16 characters, with no braces among them\. "Jo\{sef" will not do\./);
  assert.equal(compiled('PROTAGONIST\n  FORENAME: Wilhelmine Luise').protagonist.forename, 'Wilhelmine Luise', 'sixteen is allowed');
  only('PROTAGONIST\n  FACE: Big Face', 'error', 2, /FACE is one short word that chooses the proportions of a head drawn by code.*lowercase letters, digits and hyphens, at most 24 of them\. "Big Face" will not do\./);
  only('PROTAGONIST\n  LOOK: hair = long', 'error', 2, /"hair" cannot be read\. A LOOK is pairs of key=value separated by spaces, with no spaces around the =: LOOK: build=stout head=bare\./);
  only('PROTAGONIST\n  LOOK: hair=long hair=short', 'error', 2, /This LOOK gives "hair" twice\./);
  only('PROTAGONIST\n  LOOK: hair=long-ish', 'error', 2, /"hair=long-ish" will not do in the protagonist's LOOK: its keys and values are lowercase letters, digits and underscores, at most 24 of them each \(no hyphens\), like the ones a player chooses from\./);
  // A CHARACTER's look may still have a hyphen in it: nobody plays a character.
  assert.deepEqual(compiled(`CHARACTER usher "The Usher"\n  LOOK: hair=long-ish\n${inNode('USHER: Yes?', 'EXIT')}`).characters['usher']?.look, { hair: 'long-ish' });
});

// ================================================================ ADDRESS

test('ADDRESS: an id, the word before the letter, and what is said for "sir"', () => {
  const story = compiled('ADDRESS herr "Herr"\n  SIR: sir\nADDRESS fraulein "Fr\u00E4ulein"\n  SIR: Fr\u00E4ulein\nADDRESS doktor "Doktor"\n  SIR: Herr Doktor');
  assert.deepEqual(story.addresses, {
    herr: { id: 'herr', name: 'Herr', sir: 'sir' },
    fraulein: { id: 'fraulein', name: 'Fr\u00E4ulein', sir: 'Fr\u00E4ulein' },
    doktor: { id: 'doktor', name: 'Doktor', sir: 'Herr Doktor' },
  });
  assert.deepEqual(Object.keys(story.addresses), ['herr', 'fraulein', 'doktor'], 'in the order they are declared');
  assert.deepEqual(writtenAt(story, 'address:fraulein'), { file: 'test.docket', line: 3 });
});

test('ADDRESS: what is wrong with one', () => {
  only('ADDRESS frau "Frau"', 'error', 1, /The address "frau" has no SIR line: what is said to somebody so addressed where the script has \{sir\}\. For example: SIR: sir, or SIR: madam, or the title itself \(SIR: Doktor\)\./);
  only('ADDRESS frau\n  SIR: madam', 'error', 1, /ADDRESS needs an id and then a name in quotation marks: ADDRESS herr "Herr"\./);
  only('ADDRESS frau "Frau"\n  SIR: madam\nADDRESS frau "Frau"\n  SIR: madam', 'error', 3, /The address "frau" is declared twice: it is already declared at test\.docket:1\./);
  only('ADDRESS frau "Frau"\n  SIR: {madam}', 'error', 2, /SIR is printed as it stands where the script has \{sir\}, so it cannot have braces in it\./);
  only('ADDRESS frau "{Herr}"\n  SIR: madam', 'error', 1, /The name of an address is printed as it stands where the script has \{Herr\}, so it cannot have braces in it\./);
  only('ADDRESS frau "Frau" LOCKED\n  SIR: madam', 'error', 1, /LOCKED is not expected on this line/);
  only('ADDRESS frau "Frau"\n  SIR: madam\n  ABOUT: A lady.', 'error', 3, /This line does not belong to an ADDRESS\. Beneath an ADDRESS there can be SIR:\./);
});

test('ADDRESS: beneath the PROTAGONIST it is a detail, and at the margin a declaration', () => {
  // The same word at two depths: neither is taken for the other.
  const story = compiled('PROTAGONIST\n  ADDRESS: frau\n  LETTER: B\nADDRESS frau "Frau"\n  SIR: madam');
  assert.equal(story.protagonist.address, 'frau');
  assert.equal(story.protagonist.letter, 'B');
  const { diagnostics } = check('PROTAGONIST\n  ADDRESS frau "Frau"\n  LETTER: B');
  assert.ok(diagnostics.length > 0 && diagnostics.every((d) => d.severity === 'error'), 'a declaration that slipped under the PROTAGONIST is still caught');
});

// ================================================================ CREATION

test('CREATION: its five numbers', () => {
  const story = compiled(CREATION);
  assert.deepEqual(story.creation, { points: 7, lowest: 1, highest: 4, reach: 2, signature: 1 });
  assert.deepEqual(writtenAt(story, 'creation'), { file: 'test.docket', line: 1 });
  assert.deepEqual(compiled(creation({ POINTS: '0', LOWEST: '0', HIGHEST: '0', REACH: '0', SIGNATURE: '0' })).creation, { points: 0, lowest: 0, highest: 0, reach: 0, signature: 0 });
});

test('CREATION: it stands alone, once, with all five numbers, each a whole number from 0', () => {
  only(`CREATION 7\n${CREATION.split('\n').slice(1).join('\n')}`, 'error', 1, /CREATION stands alone on its line; its numbers go on the lines indented beneath it\./);
  only(`${CREATION}\n${CREATION}`, 'error', 7, /CREATION may appear only once, and it is already at test\.docket:1\./);
  only(creation({ REACH: null, SIGNATURE: null }), 'error', 1, /CREATION has no REACH and SIGNATURE\. It needs all five of its numbers: POINTS \(how many are placed on the groups of voices\), LOWEST and HIGHEST/);
  only(creation({ POINTS: null }), 'error', 1, /CREATION has no POINTS\./);
  only(creation({ POINTS: 'seven' }), 'error', 2, /POINTS needs a whole number from 0 up, and nothing else on the line: "seven" will not do\./);
  only(creation({ LOWEST: '-1' }), 'error', 3, /LOWEST needs a whole number from 0 up, and nothing else on the line: "-1" will not do\./);
  only(creation({ REACH: '1.5' }), 'error', 5, /REACH needs a whole number from 0 up/);
  only(creation({ SIGNATURE: '-2' }), 'error', 6, /SIGNATURE needs a whole number from 0 up/);
  only(`${CREATION}\n  BONUS: 3`, 'error', 7, /This line does not belong to CREATION\. Beneath CREATION there can be POINTS:, LOWEST:, HIGHEST:, REACH: and SIGNATURE:\./);
});

test('CREATION: the numbers must be possible', () => {
  only(creation({ LOWEST: '3', HIGHEST: '2' }), 'error', 4, /HIGHEST \(2\) is below LOWEST \(3\): no group of voices could be given anything\. HIGHEST is the most one group may be given and must be at least LOWEST\./);
  only(creation({ POINTS: '13' }), 'error', 2, /POINTS is 13, and they could never all be placed: there are 3 groups of voices, each of which may be given 1 to 4, so POINTS must be between 3 and 12\./);
  only(creation({ POINTS: '2' }), 'error', 2, /POINTS is 2, and they could never all be placed: .* so POINTS must be between 3 and 12\./);
  only(creation({ POINTS: '7', LOWEST: '2', HIGHEST: '2' }), 'error', 2, /each of which may be given exactly 2, so POINTS must be exactly 6\./);
  // The ends of the range are possible.
  assert.equal(compiled(creation({ POINTS: '3' })).creation?.points, 3);
  assert.equal(compiled(creation({ POINTS: '12' })).creation?.points, 12);
});

test('CREATION: a signature that would begin above MAX_RATING is a warning, measured against the script\u2019s own RULES', () => {
  only(creation({ POINTS: '8', HIGHEST: '6' }), 'warning', 6, /A voice singled out in a group given HIGHEST \(6\) would begin at 7, above MAX_RATING \(6\)\. The game can be played like that, but points and habit could then never raise that voice\./);
  only(creation({ POINTS: '8', HIGHEST: '7', SIGNATURE: '0' }), 'warning', 4, /would begin at 7, above MAX_RATING \(6\)/);
  assert.deepEqual(check(creation({ POINTS: '8', HIGHEST: '5' })).diagnostics, [], '5 + 1 is MAX_RATING itself');
  // RULES may be declared after CREATION: it is read first all the same.
  assert.deepEqual(check(`${creation({ POINTS: '8', HIGHEST: '6' })}\nRULES\n  MAX_RATING: 7`).diagnostics, []);
  only(`${CREATION}\nRULES\n  MAX_RATING: 4`, 'warning', 6, /would begin at 5, above MAX_RATING \(4\)/);
});

// ================================================================ DISPOSITION

test('DISPOSITION: a character ready-made within the rules of CREATION', () => {
  const story = compiled(
    [CREATION, 'DISPOSITION official "The Official"', '  ABOUT: At {his} desk by eight.', '  SCORES: bank 4, lodging 2, attic 1', '  SIGNATURE: ledger', 'DISPOSITION lodger "The Lodger"', '  SCORES: bank 1, lodging 4, attic 2'].join('\n'),
  );
  assert.deepEqual(story.dispositions, {
    official: { id: 'official', name: 'The Official', about: 'At {his} desk by eight.', scores: { bank: 4, lodging: 2, attic: 1 }, signature: 'ledger' },
    lodger: { id: 'lodger', name: 'The Lodger', about: '', scores: { bank: 1, lodging: 4, attic: 2 }, signature: null },
  });
  assert.deepEqual(writtenAt(story, 'disposition:lodger'), { file: 'test.docket', line: 11 });
  // CREATION may come after the dispositions it governs.
  assert.equal(Object.keys(compiled(`DISPOSITION lodger "The Lodger"\n  SCORES: bank 1, lodging 4, attic 2\n${CREATION}`).dispositions).length, 1);
});

test('DISPOSITION: without CREATION there are no rules to make it by, said once', () => {
  const two = 'DISPOSITION a "A"\n  SCORES: bank 4, lodging 2, attic 1\nDISPOSITION b "B"\n  SCORES: bank 9, lodging 9, attic 9';
  only(two, 'error', 1, /The disposition "a" is a character made by the rules of CREATION, and the script has no CREATION\. Add one \(CREATION, with POINTS, LOWEST, HIGHEST, REACH and SIGNATURE beneath it\), or offer this character as a BUILD instead\./);
});

test('DISPOSITION: its SCORES name real groups, give every group a score, keep between LOWEST and HIGHEST and add up to POINTS', () => {
  const disposition = (scores: string): string => `${CREATION}\nDISPOSITION clerk "Clerk"\n  SCORES: ${scores}`;
  only(`${CREATION}\nDISPOSITION clerk "Clerk"\n  ABOUT: A clerk.`, 'error', 7, /The disposition "clerk" has no SCORES line\. A disposition gives a score to every group of voices: SCORES: bank 4, lodging 2, attic 1\./);
  only(disposition('bank 4, lodging 3'), 'error', 8, /The disposition "clerk" must give a score to every group of voices, and it leaves out attic\. \(A group that is given nothing is scored 0\.\)/);
  only(disposition('bank 5, lodging 2, attic 0'), 'error', 8, /The disposition "clerk" gives bank 5 and attic 0, and CREATION allows a group no fewer than 1 \(LOWEST\) and no more than 4 \(HIGHEST\)\./);
  only(disposition('bank 3, lodging 2, attic 1'), 'error', 8, /The scores of the disposition "clerk" add up to 6, and CREATION has 7 POINTS to place: all of them, and no more\./);
  only(disposition('bank 4, lodging 2, attic 2'), 'error', 8, /add up to 8, and CREATION has 7 POINTS to place/);
  only(disposition('bank 4, lodging 2, attic 1, bank 1'), 'error', 8, /These SCORES give the group "bank" a score twice\./);
  only(disposition('bank 4, lodging two, attic 1'), 'error', 8, /"lodging two" cannot be read\. SCORES is a list separated by commas, each entry a group of voices and a whole number: bank 4, lodging 2, attic 1\./);
  only(disposition('bank 4, lodging 2, attic 1,'), 'error', 8, /There is an empty entry in this SCORES list \(a comma with nothing beside it\)\./);
  // A group that is misspelt is reported as that, and as the group then left out.
  const { diagnostics } = check(disposition('bnak 4, lodging 2, attic 1'));
  assert.deepEqual(diagnostics.map((d) => [d.severity, d.line]), [['error', 8], ['error', 8]], show(diagnostics));
  assert.match(diagnostics[0]?.message ?? '', /There is no group called "bnak"\. Did you mean "bank"\?/);
  assert.match(diagnostics[1]?.message ?? '', /leaves out bank/);
  only(disposition('bank 4, lodging 2, attic 1, ledger 0'), 'error', 8, /There is no group called "ledger"\. "ledger" is a voice\./);
});

test('DISPOSITION: its SIGNATURE is a voice that is not LOCKED', () => {
  const signed = (voice: string): string => `${CREATION}\nDISPOSITION clerk "Clerk"\n  SCORES: bank 4, lodging 2, attic 1\n  SIGNATURE: ${voice}`;
  only(signed('accused'), 'error', 9, /The voice "accused" is LOCKED: nobody arrives with more of it than anybody else, so it cannot be a SIGNATURE\. The voices that can be singled out are ledger, manners and lungs\./);
  only(signed('leger'), 'error', 9, /There is no voice called "leger"\. Did you mean "ledger"\?/);
  only(signed('bank'), 'error', 9, /There is no voice called "bank"\. "bank" is a group\./);
  only(signed('ledger lungs'), 'error', 9, /SIGNATURE names one voice, the one this disposition singles out: SIGNATURE: procurist\./);
  assert.equal(compiled(signed('lungs')).dispositions['clerk']?.signature, 'lungs');
});

// ================================================================ METER ... GROUP and BUILD SCORES

test('METER: GROUP names a group of voices whose score is added, with or without a VOICE, in either order', () => {
  assert.deepEqual(compiled('METER breath "Breath" BASE 4 GROUP attic').meters['breath'], { id: 'breath', name: 'Breath', about: '', base: 4, group: 'attic' });
  assert.deepEqual(compiled('METER breath "Breath" BASE 4 VOICE lungs GROUP attic').meters['breath'], { id: 'breath', name: 'Breath', about: '', base: 4, voice: 'lungs', group: 'attic' });
  assert.deepEqual(compiled('METER breath "Breath" BASE 4 GROUP attic VOICE lungs').meters['breath'], { id: 'breath', name: 'Breath', about: '', base: 4, voice: 'lungs', group: 'attic' });
  assert.equal(compiled('METER breath "Breath" BASE 4 VOICE lungs').meters['breath']?.group, undefined);
  only('METER breath "Breath" BASE 4 GROUP atic', 'error', 1, /There is no group called "atic"\. Did you mean "attic"\?/);
  only('METER breath "Breath" BASE 4 GROUP lungs', 'error', 1, /There is no group called "lungs"\. "lungs" is a voice\./);
  only('METER breath "Breath" BASE 4 GROUP', 'error', 1, /GROUP needs the id of a group of voices after it: METER breath "Breath" BASE 4 GROUP attic\./);
  only('METER breath "Breath" BASE 4 VOICE', 'error', 1, /VOICE needs the id of a voice after it: METER breath "Breath" BASE 4 VOICE lungs\./);
  only('METER breath "Breath" BASE 4 GROUP attic GROUP bank', 'error', 1, /GROUP is given twice for this meter\./);
  only('METER breath "Breath" BASE 4 GROUP attic LOCKED', 'error', 1, /LOCKED is not expected on this line/);
});

test('BUILD: SCORES gives every group a whole number from 0, whatever CREATION allows a player', () => {
  const build = (scores: string): string => `BUILD other "Other"\n  RATINGS: ledger 1, manners 1, lungs 1, accused 0\n  SCORES: ${scores}`;
  assert.deepEqual(compiled(build('bank 2, lodging 2, attic 2')).builds['other']?.scores, { bank: 2, lodging: 2, attic: 2 });
  // Outside LOWEST and HIGHEST, and not adding up to POINTS: a build is the script's own business.
  assert.deepEqual(compiled(`${CREATION}\n${build('bank 0, lodging 9, attic 12')}`).builds['other']?.scores, { bank: 0, lodging: 9, attic: 12 });
  only(build('bank 2, lodging 2'), 'error', 3, /The build "other" must give a score to every group of voices, and it leaves out attic\./);
  only(build('bank 2, lodging 2, attic -1'), 'error', 3, /"attic -1" cannot be read\. SCORES is a list separated by commas/);
  only(build('bank 2, lodging 2, attic 1.5'), 'error', 3, /"attic 1\.5" cannot be read/);
  only(build('bank 2, lodging 2, attic 100'), 'error', 3, /The score 100 for "attic" is out of all proportion: a group's score runs from 0 to 99\./);
  only(build('bank 2, lodging 2, attic 2, cellar 1'), 'error', 3, /There is no group called "cellar"\./);
  only(`${build('bank 2, lodging 2, attic 2')}\n  SCORES: bank 1, lodging 1, attic 1`, 'error', 4, /SCORES is given twice for this BUILD\./);
});

// ================================================================ the protagonist's words

const WORDS = ['Josef', 'K', 'Herr', 'sir', 'Sir', 'he', 'He', 'him', 'Him', 'his', 'His', 'hers', 'Hers', 'himself', 'Himself'];

test('words: every one of them may stand in a text that is played, and is compiled as it was written', () => {
  const line = WORDS.map((word) => (word === 'K' ? '{K}.' : `{${word}}`)).join(' ');
  const story = compiled(
    inNode(
      `NARRATOR: ${line}`,
      'CHOICE',
      '  * "I am {Josef} {K}., {sir}."',
      '    EXIT',
      '  * [{He} shows {his} papers.]',
      '    EXIT',
      '  * CHECK ledger 3 "Prove who {he} is"',
      '    MOD +1 IF defiance > 0 "{His} own name"',
      '    PASS',
      '    FAIL',
      'ROLL lungs 3 "Does {he} keep {himself} upright?"',
      '  PASS',
      '  FAIL',
      'EXIT',
    ),
  );
  const ops = story.nodes['a.begin']?.ops ?? [];
  assert.deepEqual(ops[0], { op: 'line', who: { kind: 'narrator' }, text: line });
  const choice = ops.find((op) => op.op === 'choice');
  assert.ok(choice && choice.op === 'choice');
  assert.deepEqual(choice.options.map((o) => o.label), ['I am {Josef} {K}., {sir}.', '{He} shows {his} papers.', 'Prove who {he} is']);
  assert.equal(choice.options[2]?.check?.mods[0]?.reason, '{His} own name');
});

test('words: they may stand in a description that is always the same, where a number may not', () => {
  const story = compiled(
    [
      'ITEM summons "{K}.\'s summons"',
      '  ABOUT: It names {Josef} {K}. and nobody else; {he} has read it twice.',
      'IDEA joke "{His} Joke"',
      '  PROMPT: Suppose {he} is the butt of it.',
      '  RESULT: {He} is.',
      '  ENTRY: {K}. held that it was a joke on {him}.',
      'CHARACTER usher "{Herr} {K}.\'s usher"',
      '  ROLE: Shows {him} the door',
      'TASK find "Find {his} office"',
      '  ABOUT: {He} was told the fifth floor.',
      'ENDING gone "{K}. Goes"',
      '  ABOUT: {A man|A woman|Somebody} alone.',
      'COINCIDENCE',
      '  TEXT: Somebody called for {Herr} {K}. on the stairs.',
      inNode('> give summons', '> offer joke', '> task find', 'USHER: This way.', 'EXIT'),
    ].join('\n'),
  );
  assert.equal(story.items['summons']?.name, '{K}.\u2019s summons');
  assert.equal(story.items['summons']?.about, 'It names {Josef} {K}. and nobody else; {he} has read it twice.');
  assert.equal(story.ideas['joke']?.entry, '{K}. held that it was a joke on {him}.');
  assert.equal(story.characters['usher']?.name, '{Herr} {K}.\u2019s usher');
  assert.equal(story.endings['gone']?.about, '{A man|A woman|Somebody} alone.');
  assert.equal(story.coincidences[0]?.text, 'Somebody called for {Herr} {K}. on the stairs.');
  // A number is still not printed there, and the writer is still told.
  only('ENDING gone "Gone"\n  ABOUT: {He} had refused {defiance} times.', 'warning', 2, /\{defiance\} will be printed as it stands, braces and all: a number can be printed only in what a node says and offers/);
});

test('words: a three-way form has exactly three parts, any of them empty, and no brace inside', () => {
  const story = compiled(inNode('NARRATOR: The {man|woman|person} sat. Yes{, my boy|, my girl|}. {||}{a||}{|b|}{||c} {He was|She was|{K}. was} late.'.replace('{He was|She was|{K}. was}', '{was|was|were}'), 'EXIT'));
  assert.equal(story.nodes['a.begin']?.ops[0]?.op, 'line');
  const says = /A three-way form gives the word for "he", for "she" and for "they", in that order, with two bars between them: \{man\|woman\|person\}\. A part may be empty: Yes\{, my boy\|, my girl\|\}\./;
  only(inNode('NARRATOR: The {man|woman} sat.', 'EXIT'), 'error', 2, /\{man\|woman\} has 2 parts, and a form with bars in it has exactly three\./);
  only(inNode('NARRATOR: The {man|woman} sat.', 'EXIT'), 'error', 2, says);
  only(inNode('NARRATOR: The {man|woman|person|child} sat.', 'EXIT'), 'error', 2, /\{man\|woman\|person\|child\} has 4 parts, and a form with bars in it has exactly three\./);
  only(inNode('NARRATOR: {he|she|{K}.} sat.', 'EXIT'), 'error', 2, /\{he\|she\|\{K\} has a brace inside it, and a three-way form holds plain text only\./);
  only('ENDING gone "Gone"\n  ABOUT: A {man|woman} alone.', 'error', 2, /\{man\|woman\} has 2 parts/);
});

test('words: {K} is the letter alone, and the script writes the full stop after it', () => {
  const says = /\{K\} is the protagonist's letter alone, and the script writes the full stop after it, every time: \{K\}\. \(and \{K\}\.'s for what is the protagonist's\)\./;
  only(inNode('NARRATOR: Then {K} got up.', 'EXIT'), 'error', 2, says);
  only(inNode('NARRATOR: Then {K} got up.', 'EXIT'), 'error', 2, /Here " " follows it\.$/);
  only(inNode('NARRATOR: It was {K}', 'EXIT'), 'error', 2, /Here nothing follows it\.$/);
  only(inNode('NARRATOR: It was {K}\'s hat.', 'EXIT'), 'error', 2, /Here "'" follows it\.$/);
  only(inNode('NARRATOR: Was it {K}?', 'EXIT'), 'error', 2, /Here "\?" follows it\.$/);
  only('ITEM hat "{K}\'s hat"', 'error', 1, says);
  only(inNode('CHOICE', '  * "I am {K}"', '    EXIT'), 'error', 3, says);
  // Each slip is reported, though the same one is not said twice of one line.
  assert.equal(check(inNode('NARRATOR: {K} and {K} and {K}.', 'EXIT')).diagnostics.length, 1);
  assert.equal(check(inNode('NARRATOR: {K} and {K}, or {K}.', 'EXIT')).diagnostics.length, 2, 'a space follows one and a comma the other');
  compiled(inNode('NARRATOR: {K}. got up. It was {K}.\'s hat. Was it {K}.? {Herr} {K}.! {K}...', 'EXIT'));
});

test('words: nothing is joined to a pronoun with an apostrophe', () => {
  only(inNode('NARRATOR: {he}\'d gone.', 'EXIT'), 'error', 2, /An apostrophe joins "d" to \{he\}, and nothing can be joined to one of the protagonist's pronouns: no contraction, as in \{he\}'d\. For somebody who is "they" their letter is printed where the script has \{he\} \("T\. had"\), so write the words out: \{he\} had, \{he\} would, \{he\} is\./);
  only(inNode('NARRATOR: {He}\'s here.', 'EXIT'), 'error', 2, /An apostrophe joins "s" to \{He\}/);
  only(inNode('NARRATOR: The hat was {his}\'n.', 'EXIT'), 'error', 2, /An apostrophe joins "n" to \{his\}, and nothing can be joined to one of the protagonist's pronouns\. Another word is printed there for another protagonist \("her", "their"\), so write what is meant without the apostrophe\./);
  only('TASK find "Find what {he}\'d lost"', 'error', 1, /An apostrophe joins "d" to \{he\}/);
  for (const word of ['he', 'He', 'him', 'Him', 'his', 'His', 'hers', 'Hers', 'himself', 'Himself']) {
    only(inNode(`NARRATOR: A {${word}}'s b.`, 'EXIT'), 'error', 2, new RegExp(`An apostrophe joins "s" to \\{${word}\\}`));
  }
  // What belongs to the protagonist is written after the letter's stop, or after the name; and a quotation mark that closes joins nothing.
  compiled(inNode('NARRATOR: {K}.\'s room, {Josef}\'s hat, and \'{he}\' in quotation marks: \'It was {him}\'.', 'EXIT'));
});

test('words: a word for somebody who is not Josef K. is an error that says which of his to write', () => {
  const not = /is not one of the protagonist's words\. The script writes Josef K\.'s own word, and the word of whoever the player made is printed in its place: write /;
  only(inNode('NARRATOR: It was {her} hat.', 'EXIT'), 'error', 2, /\{her\} is not one of the protagonist's words\. The script writes Josef K\.'s own word, and the word of whoever the player made is printed in its place: write \{him\} \(as in "saw him"\) or \{his\} \(as in "his hat"\)\./);
  only(inNode('NARRATOR: {Her} hat.', 'EXIT'), 'error', 2, /write \{Him\} \(as in "saw him"\) or \{His\} \(as in "his hat"\)\./);
  const instead: Readonly<Record<string, string>> = { she: 'he', She: 'He', they: 'he', them: 'him', their: 'his', Their: 'His', theirs: 'hers', herself: 'himself', themself: 'himself', themselves: 'himself', madam: 'sir', Madam: 'Sir' };
  for (const [wrong, right] of Object.entries(instead)) {
    only(inNode(`NARRATOR: a {${wrong}} b`, 'EXIT'), 'error', 2, not);
    only(inNode(`NARRATOR: a {${wrong}} b`, 'EXIT'), 'error', 2, new RegExp(`\\{${wrong}\\} is not one of the protagonist's words.*: write \\{${right}\\}\\.$`));
  }
  only('ENDING gone "Gone"\n  ABOUT: It was {her} doing.', 'error', 2, not);
  // A script that counts something under such a name may print it: it is a number like any other.
  compiled(`COUNTER their "Theirs" CONDUCT\n${inNode('NARRATOR: {their} times.', 'EXIT')}`);
});

test('words: one that is misspelt is caught by the checks there always were, and they now know the words', () => {
  only(inNode('NARRATOR: {josef} got up.', 'EXIT'), 'error', 2, /\{josef\} cannot be printed\. Nothing that is counted is called "josef", and only a number can be printed in a text: .* Did you mean \{Josef\}, one of the protagonist's words\?/);
  only(inNode('NARRATOR: {k}. got up.', 'EXIT'), 'error', 2, /Did you mean \{K\}, one of the protagonist's words\?/);
  only(inNode('NARRATOR: {hmi} got up.', 'EXIT'), 'error', 2, /\{hmi\} cannot be printed\..* Did you mean \{him\}, one of the protagonist's words\?/);
  only(inNode('NARRATOR: {herr} {K}. got up.', 'EXIT'), 'error', 2, /Did you mean \{Herr\}, one of the protagonist's words\?/);
  // A number that is misspelt is still offered the number.
  only(inNode('NARRATOR: {defience} times.', 'EXIT'), 'error', 2, /\{defience\} cannot be printed\..* Did you mean "defiance"\?/);
  // Capitals where no word has them, or a space inside: the brace is left, with a warning that says what was meant.
  only(inNode('NARRATOR: {HE} got up.', 'EXIT'), 'warning', 2, /This text has a brace that is not part of a number, so it will be printed as it stands\. Did you mean \{He\}\?.*\(The protagonist's words are written \{Josef\}, \{K\}\., \{he\} and so on, and a three-way form as \{man\|woman\|person\}\.\)/);
  only(inNode('NARRATOR: { he } got up.', 'EXIT'), 'warning', 2, /Did you mean \{he\}\?/);
  only('ENDING gone "Gone"\n  ABOUT: {josef} left.', 'warning', 2, /\{josef\} will be printed as it stands, braces and all: .* \(Did you mean \{Josef\}, one of the protagonist's words\? Those can be written anywhere\.\)/);
  only('ENDING gone "Gone"\n  ABOUT: { he } left.', 'warning', 2, /This text has a brace that is not part of one of the protagonist's words, so it will be printed as it stands\. Did you mean \{he\}\? The protagonist's words are written \{Josef\}, \{K\}\., \{Herr\}, \{sir\}, \{he\}, \{him\}, \{his\}, \{hers\} and \{himself\}, and a three-way form as \{man\|woman\|person\}\./);
});

test('words: no voice, meter or counter may be called by one of them', () => {
  const says = (id: string, kind: string): RegExp =>
    new RegExp(`"${id}" cannot be the id of ${kind}: \\{${id}\\} in a text is one of the protagonist's words \\(\\{sir\\}, \\{he\\}, \\{him\\}, \\{his\\}, \\{hers\\} and \\{himself\\}\\), so it could not also print a number\\. Choose another id\\.`);
  only('VOICE he "He" IN bank', 'error', 1, says('he', 'a voice'));
  only('VOICE himself "Himself" IN bank', 'error', 1, says('himself', 'a voice'));
  only('METER sir "Sir" BASE 2', 'error', 1, says('sir', 'a meter'));
  only('METER him "Him" BASE 2', 'error', 1, says('him', 'a meter'));
  only('COUNTER his "His" CONDUCT', 'error', 1, says('his', 'a counter'));
  only('COUNTER hers "Hers" CONDUCT', 'error', 1, says('hers', 'a counter'));
  // Nothing else prints a number, so anything else may have such an id.
  compiled(`ITEM him "A likeness"\nTASK his "A task"\n${inNode('> give him', '> task his', 'EXIT')}`);
});

// ================================================================ the protagonist named outright

const outright = (write: string): RegExp => new RegExp(`^This text names the protagonist outright, and the player's has another name: write ${write}, and the name the player chose is printed there\\.$`);

test('named outright: a bare "K.", "Josef K.", "Herr K." or "Josef" is a warning that says what to write', () => {
  only(inNode('NARRATOR: K. got up.', 'EXIT'), 'warning', 2, outright('\\{K\\}\\. for "K\\."'));
  only(inNode('NARRATOR: Somebody must have slandered Josef K., because.', 'EXIT'), 'warning', 2, outright('\\{Josef\\} \\{K\\}\\. for "Josef K\\."'));
  only(inNode('NARRATOR: Good morning, Herr K.', 'EXIT'), 'warning', 2, outright('\\{Herr\\} \\{K\\}\\. for "Herr K\\."'));
  only(inNode('NARRATOR: Josef! Come here.', 'EXIT'), 'warning', 2, outright('\\{Josef\\} for "Josef"'));
  only(inNode('NARRATOR: It was K.\'s hat.', 'EXIT'), 'warning', 2, outright('\\{K\\}\\. for "K\\."'));
  only(inNode('NARRATOR: K. told Herr K. that Josef K. was Josef.', 'EXIT'), 'warning', 2, outright('\\{K\\}\\. for "K\\.", \\{Herr\\} \\{K\\}\\. for "Herr K\\.", \\{Josef\\} \\{K\\}\\. for "Josef K\\." and \\{Josef\\} for "Josef"'));
  // The script compiles all the same: the warning is about what a player with another name would read.
  assert.ok(check(inNode('NARRATOR: K. got up.', 'EXIT')).story);
});

test('named outright: wherever the player reads, and only where the letter or the name is a word of its own', () => {
  only(inNode('CHOICE', '  * "I am Josef K."', '    EXIT'), 'warning', 3, outright('\\{Josef\\} \\{K\\}\\. for "Josef K\\."'));
  only('ITEM hat "K.\'s hat"', 'warning', 1, outright('\\{K\\}\\. for "K\\."'));
  only('ENDING gone "Gone"\n  ABOUT: K. went.', 'warning', 2, outright('\\{K\\}\\. for "K\\."'));
  only('COINCIDENCE\n  TEXT: Somebody called for Herr K. on the stairs.', 'warning', 2, outright('\\{Herr\\} \\{K\\}\\. for "Herr K\\."'));
  only('LOCATION a.study "K.\'s study"\n  ART study', 'warning', 1, outright('\\{K\\}\\. for "K\\."'));
  compiled(inNode('NARRATOR: O.K. Kafka, the U.K., an OK. and a K without its stop; Josefine, and St. Josefs.', 'EXIT'));
  compiled(inNode('NARRATOR: {K}. got up, and {Josef} {K}. with {him}; {Herr} {K}., that is.', 'EXIT'));
  // What stands in braces is not read as a name, whatever it is.
  compiled(inNode('NARRATOR: {Josef|Josefine|K.} got up.', 'EXIT'));
});

test('named outright: it is the script\u2019s own protagonist that is looked for, by the name, letter and address declared', () => {
  const anna = 'PROTAGONIST\n  FORENAME: Anna\n  LETTER: B\n  ADDRESS: frau\nADDRESS frau "Frau"\n  SIR: madam\n';
  only(`${anna}${inNode('NARRATOR: Frau B. told Anna B. so.', 'EXIT')}`, 'warning', 8, outright('\\{Herr\\} \\{K\\}\\. for "Frau B\\." and \\{Josef\\} \\{K\\}\\. for "Anna B\\."'));
  only(`${anna}${inNode('NARRATOR: B. got up.', 'EXIT')}`, 'warning', 8, outright('\\{K\\}\\. for "B\\."'));
  // Josef K. is somebody else in that script.
  compiled(`${anna}${inNode('NARRATOR: K. got up, and Josef K. with him.', 'EXIT')}`);
  // The PROTAGONIST may be declared after the text that names it.
  only(`${inNode('NARRATOR: B. got up.', 'EXIT')}\n${anna}`, 'warning', 2, outright('\\{K\\}\\. for "B\\."'));
});

test('named outright: after the first three in a file the rest are counted in one warning, file by file', () => {
  const lines = Array.from({ length: 90 }, (_, i) => (i % 2 === 0 ? `NARRATOR: K. did thing ${i}.` : 'NARRATOR: Nothing of note.'));
  const { story, diagnostics } = parseStory([
    { name: 'one.docket', text: world(inNode(...lines, 'EXIT')) },
    { name: 'two.docket', text: 'NODE b.one\n  NARRATOR: Josef K. again.\n  NARRATOR: And K. again.\n  -> a.begin\n' },
  ]);
  assert.ok(story);
  assert.ok(diagnostics.every((d) => d.severity === 'warning'), show(diagnostics));
  const one = diagnostics.filter((d) => d.file === 'one.docket');
  assert.deepEqual(one.map((d) => d.line), [2, 4, 6, 8], 'three of them, then one for the rest, at the first of the rest');
  for (const d of one.slice(0, 3)) assert.match(d.message, outright('\\{K\\}\\. for "K\\."'));
  const rest = one[3]?.message ?? '';
  assert.match(rest, /^42 more texts in this file name the protagonist outright, at lines 8, 10, 12, /);
  assert.match(rest, /, 86, 88, 90\. Write /, 'every line, while there are no more than sixty');
  assert.match(rest, /Write \{K\}\. for "K\.", \{Josef\} \{K\}\. for "Josef K\.", \{Herr\} \{K\}\. for "Herr K\." and \{Josef\} for "Josef"\.$/);
  assert.ok(rest.length < 600, 'short enough to read');
  // The other file has only two, so each is shown.
  assert.deepEqual(diagnostics.filter((d) => d.file === 'two.docket').map((d) => d.line), [2, 3]);
});

test('named outright: a file with a great many says how many more there are, without listing every line', () => {
  const lines = Array.from({ length: 200 }, (_, i) => `NARRATOR: K. did thing ${i}.`);
  const { diagnostics } = check(inNode(...lines, 'EXIT'));
  assert.equal(diagnostics.length, 4);
  const rest = diagnostics[3]?.message ?? '';
  assert.match(rest, /^197 more texts in this file name the protagonist outright, at lines 5, 6, 7, .*, 64, and 137 more\. Write /);
  // One more is "1 more text ... names", at "line".
  const four = check(inNode('NARRATOR: K. one.', 'NARRATOR: K. two.', 'NARRATOR: K. three.', 'NARRATOR: K. four.', 'EXIT')).diagnostics;
  assert.match(four[3]?.message ?? '', /^1 more text in this file names the protagonist outright, at line 5\. Write /);
});

// ================================================================ the version

test('version: it changes when any of the new declarations changes, and only then', () => {
  const base = [
    'PROTAGONIST',
    '  FORENAME: Josef',
    '  LETTER: K',
    '  ADDRESS: herr',
    '  PRONOUNS: he',
    '  FACE: k',
    '  LOOK: build=slight hair=cropped',
    'ADDRESS herr "Herr"',
    '  SIR: sir',
    'ADDRESS frau "Frau"',
    '  SIR: madam',
    CREATION,
    'DISPOSITION official "The Official"',
    '  ABOUT: At the desk by eight.',
    '  SCORES: bank 4, lodging 2, attic 1',
    '  SIGNATURE: ledger',
    'METER breath "Breath" BASE 4 GROUP attic',
    'BUILD other "Other"',
    '  RATINGS: ledger 1, manners 1, lungs 1, accused 0',
    '  SCORES: bank 2, lodging 2, attic 2',
  ].join('\n');
  const version = compiled(base).version;
  assert.equal(compiled(base).version, version, 'the same script gives the same version');
  assert.equal(compiled(`// who it is about\n${base}`.replace('  FORENAME: Josef', '  FORENAME: Josef\n\n  // his first name')).version, version, 'comments and blank lines mean nothing');
  const changes: readonly (readonly [string, string])[] = [
    ['FORENAME: Josef', 'FORENAME: Anna'],
    ['LETTER: K', 'LETTER: B'],
    ['ADDRESS: herr', 'ADDRESS: frau'],
    ['PRONOUNS: he', 'PRONOUNS: they'],
    ['FACE: k', 'FACE: k-2'],
    ['hair=cropped', 'hair=long'],
    ['ADDRESS frau "Frau"', 'ADDRESS frau "Fr\u00E4ulein"'],
    ['SIR: madam', 'SIR: Frau'],
    ['ADDRESS frau "Frau"', 'ADDRESS dame "Frau"'],
    ['LOWEST: 1', 'LOWEST: 0'],
    ['HIGHEST: 4', 'HIGHEST: 5'],
    ['REACH: 2', 'REACH: 3'],
    ['SIGNATURE: 1', 'SIGNATURE: 0'],
    ['"The Official"', '"The Clerk"'],
    ['At the desk by eight.', 'At the desk by nine.'],
    ['bank 4, lodging 2, attic 1', 'bank 4, lodging 1, attic 2'],
    ['SIGNATURE: ledger', 'SIGNATURE: manners'],
    ['  SIGNATURE: ledger\n', ''],
    ['BASE 4 GROUP attic', 'BASE 4 GROUP bank'],
    ['BASE 4 GROUP attic', 'BASE 4'],
    ['bank 2, lodging 2, attic 2', 'bank 2, lodging 2, attic 3'],
    ['\n  SCORES: bank 2, lodging 2, attic 2', ''],
  ];
  const seen = new Set([version]);
  for (const [from, to] of changes) {
    assert.ok(base.includes(from), from);
    const changed = base.replace(from, to);
    const story = parseStory([{ name: 'test.docket', text: world(changed) }]).story;
    assert.ok(story, `${from} -> ${to}`);
    assert.notEqual(story.version, version, `${from} -> ${to}`);
    seen.add(story.version);
  }
  assert.ok(seen.size >= changes.length - 1, 'the changes do not collide with one another either');
  // (The disposition above has to add up to POINTS, so that number is changed by itself.)
  assert.notEqual(compiled(creation({ POINTS: '8' })).version, compiled(CREATION).version);
  assert.notEqual(compiled(CREATION).version, compiled('').version);
  // Declaring what a script has anyway changes nothing: Josef K., Herr, sir.
  const bare = compiled('').version;
  assert.equal(compiled('PROTAGONIST\n  FORENAME: Josef\n  LETTER: K\n  PRONOUNS: he\n  FACE: k\nADDRESS herr "Herr"\n  SIR: sir').version, bare);
  assert.notEqual(compiled('PROTAGONIST\n  PRONOUNS: she').version, bare);
});
