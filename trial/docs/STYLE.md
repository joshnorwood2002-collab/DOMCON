# In the Matter of K. — how the text is written

One hand must seem to have written all of it. This page is that hand. Read
[DESIGN.md](DESIGN.md) first.

## The three registers

Everything on the sheet is in one of three registers, and they never mix.

**The narration** is in the third person and the past tense, at K.'s shoulder.
It reports what he did and what he told himself about it, and it endorses
neither. It never addresses the player. It never says "you".

(This page says "K." and "he" because the script is written about Josef K.
The player's accused is somebody of their own making, so the script itself
never writes those words outright: see "The protagonist's words" below.)

> K. was satisfied with how he had behaved, and surprised not to be more satisfied.

**The voices** speak to K. as "you", in the present tense. Each is sure of
itself. Each has its own manner (see the table below).

> You are in bed. He is in boots. Whatever you say next will be said in a nightshirt.

**The file** calls him "the accused". Past tense, flat, exact, and never a
judgement. It describes what he did as a clerk would enter it, which is always
slightly beside the point. It is often the punchline. Nobody in the scene ever
hears it.

> The accused established his right to ride a bicycle.

**Characters** speak as people of their station in a middle-European city
before the first war: correct, a little formal, never slangy, never archaic.
The script writes their lines without quotation marks.

**Choices.** What K. says is written in quotation marks, in his own first
person: `"I want to see your papers."` What he does is written in square
brackets as an instruction: `[Look past him to the window.]` Keep labels under
about 90 characters. The label is entered on the sheet when it is picked, so
the lines that follow must not repeat it.

## Sentences

- Exact nouns. "A close black suit with pleats, pockets, buckles, buttons and a
  belt", not "a strange outfit".
- Plain verbs. No adverbs of mood ("ominously", "nervously"). Say what was
  done.
- No exclamation marks, except where somebody actually shouts.
- No simile K. would not think of. He is a bank official: his comparisons are
  to offices, accounts, clients, schoolboys.
- No knowing joke, no wink, no modern idiom, no word "Kafkaesque" in any form.
  The comedy is in exactness.
- A paragraph of narration is one to three sentences. Kafka's sentences are
  long; a phone screen is not. Prefer two sentences of twenty words to one of
  forty.
- British spelling.
- The frightening fact and the funny prop belong in the same scene, and when
  possible the same sentence.

## How much, how often

- A **beat** is what happens between one choice and the next. Aim for 60 to 120
  words; never more than about 160.
- At most **two voices** speak in a beat, each for no more than about 30 words.
  Use the gate (`VOICE [n]:`) so that a voice speaks when it is strong.
  Thresholds: 2 for what any K. hears, 3 or 4 for most lines, 5 or 6 for the
  rare line that rewards a K. built that way.
- At most **five choices** at once, and at most one tag on each.
- Every scene of any length has: one **habit** choice (listed first), and, in
  Court scenes, one **As required** choice. Most scenes of weight have one
  **door**.
- Every check has both outcomes written, about 40 words each. **The FAIL branch
  is the other half of the scene**: a different event, a new fact, an object, an
  idea. Never "you fail" and never a refusal that leaves the player where they
  were.
- **File lines:** about six to eight are reached in one pass through a chapter.
  Enter one after anything K. does about his case, well or badly.
- The narration never states a rule of the world. If the player is to learn how
  the Court works, somebody says it, and says it as somebody who half knows.

## The voices' manners

| Voice | Manner | It never |
|---|---|---|
| THE PROCURIST | Short orders. Titles, staff, telephones, anterooms. Speaks of people by their rank. | asks; apologises |
| THE LEDGER | Counts. "Carry that forward." Items, sums, how many times a word was used. No adjectives. | guesses aloud; says "perhaps" |
| THE APPOINTMENT | The hour, the minutes, what is waiting at the bank. Prices everything. | lingers |
| THE PLEA | Long sentences with clauses in them. Legal distinctions. Loves "gentlemen". | is brief |
| THE NIGHTSHIRT | Who saw. What one is wearing. What was thought of it. Remembers earlier chapters; no other voice does. | forgets |
| THE INTERCESSOR | Who knows whom. Warm, reasonable, counting favours. | sees a person as only a person |
| THE BREAKFAST | Meals, sleep, chairs, the usual hour for things. Calm. "The situation is not without resources." | panics |
| TWENTY HANDS | Reports what has already been done, in the perfect tense. "You have taken hold of the handle." | deliberates |
| THE STAIR | Flights, landings, doors, the air on each floor. Counts upward. | suggests going down |
| THE WINDOW | Who is watching, from where, since when. One or two flat sentences. | interprets |
| THE ACCUSED | Hearsay with its chain of sources. Customs without reasons. "It is therefore established." | says of what |
| THE DOORKEEPER | Courteous, tired. "Not now." What is and is not forbidden, which are different. | says no |

## The protagonist's words

The player makes their own accused: a forename, a letter, a form of address,
and whether the file says he, she or they. Write the script about Josef K.,
as this page does, and put every word that names him or stands for him in
braces. The game prints the player's own in its place.

| Write | Never |
|---|---|
| `{K}.` and `{K}.'s` | K. |
| `{Josef} {K}.` | Josef K. |
| `{Herr} {K}.` | Herr K. |
| `{sir}` (said to him) | sir |
| `{he}` `{him}` `{his}` `{himself}`, and `{hers}` for the "his" that stands alone | he, him, his, himself, when they are K.'s |
| `{man\|woman\|person}`, `{nephew\|niece\|ward}`, `{gentleman\|lady\|visitor}` | man, nephew, gentleman, when they are said of K. |

- Only K.'s words. The Inspector is "he" in plain letters. This is the one
  thing the checker cannot check for you: read each "he" and ask whose it is.
- A capital stays a capital: `{He} rang.`
- No contractions on these words, and nothing that turns on the letters of
  the name (nobody spells it out, nobody draws a J).
- For somebody who is "they", `{he}` prints their letter ("T. rang"), so every
  verb can stay as written. A general "he" that follows a three-way noun is
  not K.'s letter, and needs its verb inside the form:

      ACCUSED [1]: A {man|woman|person} is held to what {he has|she has|they have} heard.

- A maxim aimed at K. is tailored to K. Men in general stay men.

      WHIPPER: An accused {man|woman|person} is not to be touched while {his} proceedings last.

- The same things happen to every accused. Nobody's dress, lovers or relations
  change with the form; only the words do.

The full list is in [STORY-FORMAT.md](STORY-FORMAT.md).

## Names and spellings

Use these and no others.

- **Josef K.** The narration says "K." Characters say "Herr K." or, at the
  bank, "Herr Prokurist" is avoided: they say "sir" or "Herr K."; the voice is
  THE PROCURIST and his title in English is "senior clerk of the bank".
- The lodging: **Frau Grubach** (landlady), **Fräulein Bürstner**, **Fräulein
  Montag**, **Captain Lanz** (Frau Grubach's nephew), **Anna** (the cook).
- The arrest: the warders **Franz** and **Willem**; **the Inspector**; the
  clerks **Rabensteiner**, **Kullich** and **Kaminer**.
- The Court: **the Examining Magistrate**; **the usher**; **the usher's wife**;
  **Berthold**, a student; **the Information Officer**; **the Whipper**;
  **the Chief Clerk of the Court**; **the prison chaplain**.
- The bank: **the Director**; **the Deputy Director**; **the manufacturer**;
  **the Italian**.
- Others: **Uncle Karl** (the advocate calls him Albert, and nobody corrects
  him); **Erna**, his daughter; **Advocate Huld**; **Leni**; **Block**, a corn
  merchant; **Titorelli**, a painter; **Elsa**; **Hasterer**, a public
  prosecutor.
- "The Court", "the Law" and "the file" as written here: capitals for the
  first two, none for the third except as the speaker FILE.
- Keep the umlauts.

## Working from the novel

The novel is in the public domain in German. Published English translations
are not, and they are not our source.

- Write from knowledge of the book and of the German. Every sentence is new.
- Do not reproduce the distinctive wording of any published translation. The
  first sentence, for example, is ours: *Somebody must have slandered Josef K.,
  because one morning, without his having done anything wrong, he was
  arrested.*
- This is an adaptation and not a transcription. In any scene at most a few
  exchanges follow the novel's own dialogue, freshly put; the rest is what the
  game needs: choices, voices, consequences.
- When the novel is inconsistent (it is unfinished), keep the inconsistency if
  it is funny and pick one version if it is not. [SOURCE.md](SOURCE.md) says
  which.

## The comedy to use

These are the novel's and should all be in the game: the warders eating K.'s
breakfast and offering to fetch him a worse one for money; the bicycle licence;
the black coat they insist on; the Inspector rearranging a pincushion and a
matchbox as if they were evidence; the handshake nobody takes; three clerks
from his own bank whom he fails to recognise; the invented joiner called Lanz;
"You are a house-painter?"; the law books; the hole in the floor of the
lawyers' room, with a leg hanging through it into the corridor below; the old
official who throws lawyers downstairs until he is tired; the officials who
grow faint at their own front door; "only a dog howling in the yard"; an uncle
called Karl whom his oldest friend calls Albert; the judge painted on a throne
who sits on a kitchen chair with a horse blanket; Leni's two webbed fingers
("a pretty claw"); the first submission that is always nearly finished; three
identical heath landscapes; a night spent on Italian grammar for a man who
speaks a dialect; the gentlemen passing the knife back and forth with great
politeness.

## A worked example

This is the opening of the game, in the script format, and it is the model for
everything else: the three registers, a gated voice, a habit, a door, a check
whose failure is better than its success, and a file line as the punchline.

```
NODE arrest.begin
  > chapter arrest
  > move arrest.bedroom
  NARRATOR: Somebody must have slandered {Josef} {K}., because one morning, without {his} having done anything wrong, {he} was arrested.
  NARRATOR: The cook, who brought {his} breakfast at eight every day, did not come. That had never happened before. From {his} pillow {K}. could see the old woman who lived opposite, watching {him} with a curiosity that was new to her.
  APPOINTMENT [2]: Four minutes past eight. Something in this household has stopped working, and it is not you.
  NARRATOR: Put out and hungry at once, {he} rang. There was a knock straight away, and a man came in whom {he} had never seen in the flat: slim, solidly built, in a close black suit with pleats, pockets, buckles, buttons and a belt, which looked extremely practical without one's knowing what it was for.
  FRANZ: You rang?
  CHOICE
    * "Who are you?" TAG rank
      NARRATOR: The man passed over the question, as if his being there simply had to be put up with.
      FRANZ: You rang, I think.
      > raise procurist 1
    * "Anna is to bring me my breakfast."
      BREAKFAST: Quite right. Take the first irregularity first.
      > raise breakfast 1
    * [Say nothing. See how long he is prepared to stand there.]
      NARRATOR: He was prepared to stand there a good while. It was {K}. who ran out of silence.
      > raise doorkeeper 1
  NARRATOR: The man opened the door a hand's width and said to somebody in the next room: {He} wants Anna to bring {him} {his} breakfast. There was a short laugh. From the sound of it one could not tell how many people were laughing.
  FRANZ: It can't be done.
  -> arrest.papers

NODE arrest.papers
  NIGHTSHIRT [2]: You are in bed. He is in boots. Whatever you say next will be said in a nightshirt.
  CHOICE
    * CHECK ledger 3 [Go to the desk and find your papers.]
      PASS
        NARRATOR: The drawer was in order. {K}. laid {his} birth certificate on the night table. The man did not pick it up.
        FRANZ: What is that to us? We are the lowest there is. We can hardly tell one paper from another. We are paid to watch you ten hours a day, and that is all we know about it.
        FILE: The accused produced a certificate that had not been asked for.
      FAIL
        NARRATOR: The drawer was in order, but {his} hand was not. What it brought out was {his} bicycle licence, and {he} had already held it out. The man read both sides with respect.
        FRANZ: This permits you to ride a bicycle. Nobody is disputing that.
        FILE: The accused established {his} right to ride a bicycle.
        > give bicycle_licence
    * "We shall see what Frau Grubach has to say about this." TAG helper
      NARRATOR: {He} got out of bed and pulled on {his} trousers. Nobody stopped {him}, which was the first thing that day to go as {he} expected.
      > set invoked_grubach
    * [Walk past him and out by the front door.] DOOR
      DOORKEEPER: Not now. Nobody has said you may not. Nobody has said you may.
      NARRATOR: {He} was in the hall in {his} nightshirt before the man had turned round. The front door was not locked. On the landing a second man, whom {he} had also never seen, looked up from a newspaper, folded it, and came back in with {him}.
      FILE: The accused went as far as the landing and returned of {his} own accord.
      > hurt standing 1
  -> arrest.next_room
```

(In the game the opening goes on from there; this is enough to show the manner.)
