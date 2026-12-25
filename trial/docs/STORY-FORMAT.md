# The story script format

Everything the player reads is written in plain text files in `story/`, with the
extension `.docket`. The build reads all of them in file-name order, checks
them, and compiles them into the game. This page is the whole format.

A complete small example that uses every construct is in
[`src/story/fixtures/sample.docket`](../src/story/fixtures/sample.docket). Read
it next to this page.

To check your work:

```bash
npm run lint-story            # every problem, with file and line
npm run lint-story -- --stats # also word counts, checks per voice, and so on
```

## The basics

- Plain UTF-8 text. No tab characters anywhere.
- Indentation is **exactly two spaces per level** and it is what shows which
  lines belong to which block.
- Blank lines mean nothing. Use them freely.
- A line whose first characters are `//` is a comment. Comments cannot follow
  other content on the same line.
- An **id** is lowercase letters, digits and underscores, starting with a
  letter: `frau_grubach`. **Nodes and locations have two-part ids** joined by a
  dot: `arrest.wake`, `lodging.bedroom`. Everywhere else ids have one part.
  Ids are always written out in full; there is no shorthand.
- A **label** or **name** is written in double quotes: `"The Arrest"`. Write
  `\"` for a quotation mark inside one.
- Everything declared is global, whichever file it is in. Declaring the same
  id twice is an error.

## Text

Wherever the player reads text (lines, labels, names, descriptions) these are
converted for you:

| You type | The player sees |
|---|---|
| `--` | an em dash |
| `...` | an ellipsis |
| `"word"` and `it's` | typographic quotation marks and apostrophes |
| `*word*` | italics |

Write every piece of text on one line, however long.

A line, a label or a check's title may print a number the story keeps: write
its name in braces. `{doors_tried}` prints the number in words up to twelve
and in figures above ("three", "14"; "none" for nothing, and with a capital
where it begins a sentence), and `{doors_tried:figures}` prints it in figures
always. The name is anything a condition can read as a number: a voice, a
meter, a counter, or one of `leaves`, `stage`, `doors_tried`, `doors_untried`,
`month` and `inked`. The number is the one that holds when the line is read.

    NARRATOR: He had tried {doors_tried} of the doors on that landing.

### The protagonist's words

The player makes their own protagonist: a forename, the one letter of a
surname, a form of address, pronouns. The script is written about its own
protagonist, Josef K. (declared by `PROTAGONIST`, below), and it never names
him or calls him "he" outright. It writes his words in braces, and whatever
the player's protagonist is called is printed in their place:

| You type | For Josef K. | For Marta M., Fräulein, "she" | For Robin T., Doktor, "they" |
|---|---|---|---|
| `{Josef}` | Josef | Marta | Robin |
| `{K}.` | K. | M. | T. |
| `{Herr} {K}.` | Herr K. | Fräulein M. | Doktor T. |
| `{sir}` | sir | Fräulein | Doktor |
| `{he}` `{He}` | he, He | she, She | T., T. |
| `{him}` | him | her | them |
| `{his}` | his | her | their |
| `{hers}` | his | hers | theirs |
| `{himself}` | himself | herself | themself |
| `{man\|woman\|person}` | man | woman | person |

- A word that begins with a capital is printed with one: `{He}`, `{His}`,
  `{Sir}`, `{Man|Woman|Person}`.
- `{K}` is the letter alone. The script writes the full stop after it, every
  time: `{K}.`, `{K}.'s hat`. The checker refuses a `{K}` with no stop.
- `{his}` is the word before a noun ("his hat"); `{hers}` is the word that
  stands alone ("the hat was his").
- Somebody who is "they" has no subject pronoun in this game: where the script
  says `{he}`, their letter is printed ("T. rang"), so the verb never has to
  change, and "they" is left free for the warders. Never write a contraction
  on a pronoun (`{he}'d`): the checker refuses it. A possessive on the name
  is fine (`{K}.'s hat`, `{Josef}'s`).
- A three-way form gives the word for "he", for "she" and for "they", in that
  order, and may hold any text, including none: `Yes{, my boy|, my girl|}.`
  The first form is always Josef K.'s.
- These words may be used anywhere the player reads text, including names,
  `ABOUT`, `ROLE` and `PROMPT` (numbers may not be printed in those).
- They are only for the protagonist. Another man is "he" in plain letters; and
  what the inner voices say to the protagonist is "you", which needs nothing.

    NARRATOR: Somebody must have slandered {Josef} {K}., because one morning, without {his} having done anything wrong, {he} was arrested.
    GRUBACH: But {Herr} {K}., it is nothing bad. Not for a {man|woman|person} like you.

The checker warns about a bare `K.`, `Josef K.` or `Herr K.` in text. It cannot
tell whose a bare "he" is; that is the writer's care.

## What can be declared

Each declaration starts at the left margin. Its details are indented beneath it
as `KEY: value` lines.

### RULES (once)

Numbers the engine uses. Every key is optional.

```
RULES
  MAX_RATING: 6           no voice is raised above this by points or by habit
  ATTEMPTS_PER_POINT: 4   habit: a voice grows after this many checks tried with it (0 = never)
  POINTS_PER_CHAPTER: 1   points to place that each chapter after the first brings
  PENCIL_SLOTS: 3         paragraphs of the Submission that can be in pencil at once
  LEAVES_PER_STAGE: 12    leaves of the file to one stage of the proceedings
```

(The explanations above are not part of the syntax: a real file has just the
key, a colon and the number.)

### GROUP and VOICE

The inner voices, and the groups they come in.

```
GROUP bureau "The Bureau"
  ABOUT: One or two sentences for the character sheet.

VOICE procedure "Procedure" IN bureau
  ABOUT: One or two sentences for the character sheet.

VOICE accused "The Accused" IN attic LOCKED
  ABOUT: One or two sentences for the character sheet.
  GROWS: leaves / 12

VOICE doorkeeper "The Doorkeeper" IN attic LOCKED UNROLLED
  ABOUT: One or two sentences for the character sheet.
  GROWS: doors_untried / 2

VOICE procurist "The Procurist" IN bank
  ABOUT: One or two sentences for the character sheet.
  CAPPED: standing
```

- `LOCKED` (optional): the player cannot place points on the voice and habit
  does not raise it.
- `UNROLLED` (optional, after `LOCKED` when both are used): the voice only ever
  speaks. No `CHECK` or `ROLL` may use it.
- `GROWS: number / n` (optional): the voice rises by itself, one rating for
  every `n` of the number named, which is a counter or one of the engine's own
  numbers (`leaves`, `stage`, `doors_tried`, `doors_untried`, `inked`).
- `CAPPED: meter` (optional): the voice is never rated higher than that
  meter's current value.

### METER

A reserve that can run out.

```
METER breath "Breath" BASE 2 VOICE lungs
  ABOUT: What it is.
  ZERO -> common.faint
```

Its maximum is `BASE` plus the current rating of the `VOICE` named (the `VOICE`
part is optional). `GROUP attic` in the same place adds the score that the
character has in that group of voices (see `CREATION`; nothing in a game
without scores). `ZERO` is optional: the node named there interrupts whatever
is happening when the meter reaches zero, and must finish with `RETURN` (carry
on where the story was), `END`, or a `->` to somewhere else.

### COUNTER

A number the script counts with. It never goes below zero.

```
COUNTER defiance "Defiance" CONDUCT
  ABOUT: What it measures.
```

The name may be left out for a bookkeeping counter (`COUNTER visits`). The
last word is optional. `CONDUCT` counters are the accounts the game keeps
of how K. behaves, shown in the file. `HABIT` counters are K.'s habits: a
choice tagged with one shows its name (see Choices). `PURSE` counters are
always visible. With none of these words the counter is private bookkeeping.

A counter may have the line `FEEDS: other_counter`: whatever it gains, the
other gains too. That is how a habit is entered in an account of conduct.

```
COUNTER rank "Rank" HABIT
  ABOUT: Times he reminded somebody who he was.
  FEEDS: use
```

### ITEM

```
ITEM apple "An apple"
  ABOUT: What it is.
  BONUS: pride +1, breath +1, set wearing_badge
  USE: heal breath 1, add money -2
```

`BONUS` (optional) applies for as long as the item is carried: `voice +n`
changes a rating, `meter +n` changes a meter's maximum, and `set flag` makes a
flag read as set. `USE` (optional) makes the item usable: the listed effects
happen (same words as effect lines, without the `>`) and one of it is used up.

### IDEA

A paragraph of K.'s Submission: something he takes up in pencil and may later
write out in ink.

```
IDEA all_a_joke "It Is a Joke for My Birthday"
  PROMPT: The idea as it first occurs to him. Shown when it is offered and while it is in pencil.
  WHILE: ledger -1
  RESULT: What it turns out to mean. Shown when it is fair-copied.
  AFTER: nightshirt +1, set knows_no_joke
  ENTRY: The accused submitted that his arrest was a joke arranged by colleagues.
```

`WHILE` applies while the paragraph is in pencil, `AFTER` from the moment it is
fair-copied and for good; both use the same words as an item's `BONUS` and
both are optional. `ENTRY` (optional) is what the file notes when it is
fair-copied: one more leaf. A pencilled paragraph is fair-copied when the
script says `> faircopy` (an evening at the desk), not before.

Add the line `ENDLESS: yes` for a paragraph that can be pencilled but is never
finished: its `WHILE` applies for as long as it is kept, and it needs no
`RESULT`, `AFTER` or `ENTRY`.

### CHARACTER

Anyone who speaks.

```
CHARACTER willem "Willem"
  ROLE: Warder
  LOOK: build=stout head=bare face=clean dress=suit
```

`ROLE` is a few words shown under the name. `LOOK` tells the art how to draw
the person; the keys and values it understands are listed by
`npm run lint-story -- --looks`. Both are optional.

### TASK

An entry in K.'s list of things to see to.

```
TASK find_office "Find the office"
  ABOUT: One sentence.
```

### ENDING

```
ENDING like_a_dog "Like a Dog"
  ABOUT: One or two sentences for the list of endings reached. Do not give away how it is reached.
```

### CHAPTER

```
CHAPTER arrest "The Arrest"
  NUMBER: 1
  MONTH: 1
  DATE: The morning of his thirtieth birthday
```

`MONTH` is the month of the year-long trial the chapter falls in (1 to 12).

### COINCIDENCE

One sentence in which the Court's world intrudes. When the two dice of a check
show the same number, the engine puts one of these on the sheet: one that has
not been used yet in this game and whose condition holds.

```
COINCIDENCE IF in_court
  TEXT: A washerwoman crossed the room with a tub and did not look at anybody.

COINCIDENCE
  TEXT: Somewhere below, a gramophone began the same record again.
```

### BUILD

The starting character. It must give a rating to every voice.

```
BUILD official "The Official"
  ABOUT: Two sentences.
  RATINGS: procedure 4, ledger 4, standing 3, lungs 2
  SCORES: office 3, home 2
```

`SCORES` is optional: a score for every group of voices, as a character made
under `CREATION` has. They add to a meter that names a `GROUP`, and they set
how far a voice can be raised (its group's score and `REACH`). A build without
them has neither: its voices can be raised to `MAX_RATING`.

### PROTAGONIST (once) and ADDRESS

Who the script is written about, and so who a game is played by when the
player has made nobody.

```
PROTAGONIST
  FORENAME: Josef
  LETTER: K
  ADDRESS: herr
  PRONOUNS: he
  FACE: k
  LOOK: build=slight age=young hair=cropped dress=suit

ADDRESS herr "Herr"
  SIR: sir
ADDRESS fraulein "Fräulein"
  SIR: Fräulein
```

`PRONOUNS` is `he`, `she` or `they`. `FACE` is the word that chooses the
proportions of a head drawn by code, and `LOOK` is checked against the art's
vocabulary like a character's. An `ADDRESS` is a form of address the player
may choose: its name is the word before the letter, and `SIR` is what is said
where the script has `{sir}`. The protagonist's must be one of those
declared. A script that declares none has `herr`, "Herr", "sir"; and a script
with no `PROTAGONIST` is played by "Josef K.", "Herr", "he".

### CREATION (once) and DISPOSITION

How the player makes their own starting character. Without `CREATION` there
is no such thing, and a game starts from a `BUILD`.

```
CREATION
  POINTS: 7
  LOWEST: 1
  HIGHEST: 4
  REACH: 2
  SIGNATURE: 1

DISPOSITION official "The Official"
  ABOUT: Two sentences.
  SCORES: bank 4, lodging 2, attic 1
  SIGNATURE: procurist
```

The player places `POINTS` on the groups of voices, giving each at least
`LOWEST` and at most `HIGHEST`, and singles out one voice. Every voice that is
not `LOCKED` then begins at its group's score, and can be raised by points and
by habit as far as the score and `REACH`, never above `MAX_RATING`. The voice
singled out begins `SIGNATURE` higher and can be raised `SIGNATURE` further. A
locked voice begins at what the game's `BUILD` gives it, whatever was placed.

A `DISPOSITION` is one such character ready-made, offered beside "make your
own". Its scores must obey the rules of `CREATION`; its `SIGNATURE` is
optional and must be a voice that is not locked.

### START (once)

```
START -> arrest.wake
```

The node a new game begins in.

## Locations

A location is a place K. can look around. While he is looking around, the
player sees its picture, the things in it that can be examined or spoken to
(spots), and the ways out.

```
LOCATION lodging.bedroom "Your room"
  ART bedroom_night IF night
  ART bedroom
  ABOUT: One or two sentences shown under the name of the place.
  ENTER -> arrest.wake
  ENTER -> arrest.inspector_calls IF spoke_to_both_warders
  SPOT bed "The bed" -> arrest.bed
  SPOT by_door "The man in the doorway" AS willem -> arrest.willem IF !warders_gone
  SPOT wardrobe "The wardrobe" -> arrest.wardrobe ONCE
  WAY door "The next room" -> lodging.parlour IF may_leave_bedroom
```

- `ART` names the picture. With several `ART` lines the first whose condition
  holds is used, so put the plain one last.
- `ENTER` starts a conversation by itself when K. arrives here or is left to
  look around here. **Each `ENTER` line fires at most once in a game.** When
  several could fire, the first one listed does.
- `SPOT anchor "Label" -> node` is something to click. The **anchor** is a named
  position in the picture; `npm run lint-story -- --anchors` lists the anchors
  each picture has. `AS character` draws that person standing there. `ONCE`
  removes the spot after it has been used. When several spots share an anchor,
  the first whose condition holds is shown (a `ONCE` spot that has been used
  gives its anchor up to the next).
- `WAY anchor "Label" -> location` is a way out.
- The order on a `SPOT` line is fixed: anchor, label, `AS`, `->`, `ONCE`, `IF`.
  `IF` always comes last on any line.
- **Every location must have at least one `SPOT` or `WAY` with no `IF` and no
  `ONCE`**, so that the player can never be left in a place with nothing to do.

## Nodes

A node is a stretch of story: lines, things that happen, choices. It runs from
the top and must finish by going somewhere.

```
NODE arrest.wake
  NARRATOR: The cook, who brought your breakfast at eight every morning, did not come.
  WILLEM: You are not allowed to leave. You are under arrest.
  K: So it would seem.
  -> arrest.first_questions
```

### Lines

`SPEAKER: text`. The speaker is the id of a `CHARACTER` or a `VOICE` written in
capitals, or one of two built-in speakers: `NARRATOR` for narration and `K` for
the protagonist speaking outside a choice.

A voice's line can be **gated** by its rating. This is how inner voices
interject only when they are strong enough:

```
PROCEDURE [5]: There will be a form for this. There is a form for everything.
LUNGS [<3]: Five flights. You counted them with your chest.
```

`[5]` shows the line only when that voice's rating is 5 or more; `[<3]` only
when it is below 3. A voice line with no gate is always shown.

A third built-in speaker is `FILE`: the Court's file noting something down.

```
FILE: The accused produced a certificate that had not been asked for.
```

Every `FILE` line adds one leaf to the file, which the player can read back at
any time and which is read out in full at the end. Write it as the Court would
enter it: third person, past tense, flat, and never a judgement.

Do not put quotation marks around what characters say. The interface sets
speech off by itself.

### Things that happen

One per line, starting with `>`.

```
> set flag_name             > unset flag_name
> add counter 2             > add counter -1
> hurt meter 1              > heal meter 2
> point 1                   (the player gets a point to place on a voice)
> give item                 > take item
> offer idea                (a paragraph for the Submission becomes available)
> faircopy                  (every paragraph in pencil is written out in ink)
> task task_id              > done task_id
> raise voice 1             (changes a voice's rating for good; may be negative)
> move lodging.parlour      (K. is now there; the conversation carries on)
> chapter first_inquiry     (title card and new date)
> sound door_slam           (plays a sound; `npm run lint-story -- --cues` lists them)
```

A **flag** needs no declaration: it exists once some line sets it. Reading a
flag that nothing ever sets is an error (it is almost always a misspelling).
Setting one that nothing reads is a warning. Flags that begin `before_` are
set by the game itself (see Conditions) and cannot be set by the script.

### Conditions

Used after `IF` anywhere.

```
flag_name                 true once the flag has been set
!flag_name                not
a and b      a or b       (brackets allowed)
procedure >= 5            a voice's current rating
breath <= 1               a meter's current value
defiance > 2              a counter's value
leaves >= 12              how many leaves the file has
stage >= 3                the stage of the proceedings, 1 to 5
doors_tried >= 1          "not now" options taken (see Choices)
doors_untried >= 3        "not now" options that were offered and never taken
month >= 8                the month the current chapter falls in
inked >= 2                paragraphs of the Submission fair-copied so far
before_like_a_dog         an earlier game on this device reached that ending
seen(arrest.wake)         that node has been entered before
has(apple)                the item is carried
idea(all_a_joke)          that paragraph has been fair-copied
mulling(all_a_joke)       that paragraph is in pencil now
task(find_office)         the task is open
done(find_office)         the task has been completed
```

Comparisons are `<  <=  >  >=  ==  !=` between numbers.

### Branching on a condition

```
IF defiance >= 3
  INSPECTOR: You make a great deal of noise.
ELIF talked_clerk
  INSPECTOR: You have been asking questions.
ELSE
  INSPECTOR: You have been very quiet.
```

`ELIF` and `ELSE` are optional. After the block the story carries on with the
next line, unless the branch taken went somewhere else.

### Choices

```
CHOICE
  * "Who are you?" ONCE
    WILLEM: That is not a question for today.
    LOOP
  * [Look past him to the window.] ONCE IF !looked_out
    NARRATOR: The old woman opposite has brought a chair.
    > set looked_out
    LOOP
  * "Very well. What happens now?"
    -> arrest.what_now
```

- Each option starts with `*`. **Quotation marks** mean K. says it; **square
  brackets** mean K. does it. Whichever it is, the label is entered on the
  record when picked, so do not repeat it as the first line of the body.
- `ONCE`: the option disappears after it has been picked.
- `DOOR`: the Doorkeeper marks the option "not now". It is shown greyed, as if
  it were forbidden, and it works exactly like any other option. The game
  counts the doors that were offered and never tried.
- `TAG counter`: the counter must be a `HABIT`. Picking the option adds one to
  it, and its name is shown on the option. This is how K.'s habits are marked
  and counted.
- `IF condition`: the option is offered only while the condition holds.
- These words come after the label in this order: `ONCE`, `DOOR`, `TAG`, `IF`.
- The lines indented under an option are what happens when it is picked.
- `LOOP` goes back and offers the same choice again. This is how to write a
  conversation where the player asks about several things in any order.
- **If an option's lines do not finish by going somewhere, the story carries on
  with whatever follows the whole `CHOICE` block.** The same happens when no
  option is available at all (for example once every `ONCE` option has been
  used).

So a choice of small remarks that all lead to the same place needs no gotos:

```
CHOICE
  * "Yes."
    WILLEM: Good.
  * "No."
    WILLEM: That changes nothing.
NARRATOR: He goes on as if you had said the other thing.
```

### Checks the player chooses

An option can be a dice check. K. rolls one die and the Court rolls one:

    the voice's rating + modifiers + K.'s die   must reach   the difficulty + the Court's die

```
* CHECK procurist 3 "I am the senior clerk of a bank. Stand up when you speak to me." TAG rank
  MOD +2 IF dressed "He is properly dressed"
  MOD -1 IF !ate_breakfast "They have eaten his breakfast"
  MOD +2 "He is a superior here"
  PASS
    WILLEM: Sir.
  FAIL
    WILLEM: And I am the Emperor of China.
    > hurt standing 1
  NARRATOR: Whatever happens under PASS or FAIL, the story carries on here.
  LOOP
```

- `CHECK voice difficulty label`, then optionally `FINAL`, `DOOR`, `TAG
  counter` and `IF condition`, in that order.
- Without `FINAL` the check is an **Application**: failed, it locks, and
  reopens when the player's total for it has gone up (a higher rating, or a
  modifier that now applies). With `FINAL` it is a **Hearing**: one attempt,
  ever.
- `MOD +n IF condition "reason"` lines come first. Reasons are shown to the
  player, so write them as facts about K.'s situation, in the third person.
  A slip that always applies is written without the `IF`:
  `MOD +2 "He is a superior here"`. The reason is always the last thing on the
  line.
- `PASS` and `FAIL` must both be present. Lines after them, at the same depth,
  follow either outcome.
- Nothing passes or fails automatically. A check can be impossible (0%) and
  can still be tried. For a check that is *meant* to be impossible, write the
  difficulty 99: the checker questions any other difficulty that no voice
  could reach unaided.

Difficulties and what they are called on the screen:

| Difficulty | Name | A voice rated 2 | rated 3 | rated 4 | rated 5 | rated 6 |
|---|---|---|---|---|---|---|
| 1 | A Formality | 72% | 83% | 92% | 97% | 100% |
| 3 | Customary | 42% | 58% | 72% | 83% | 92% |
| 5 | Irregular | 17% | 28% | 42% | 58% | 72% |
| 7 | Unheard-of | 3% | 8% | 17% | 28% | 42% |
| 9 | Reserved to Higher Officials | 0% | 0% | 3% | 8% | 17% |

Use the odd numbers. K. begins with most voices at 2 or 3 and ends with a few
at 5 or 6. Difficulty 99 is called Reserved to the Highest Court on the screen,
and its chance is given as "nil (0%)", as any chance of exactly nothing is.

### Checks the player does not choose

```
ROLL stair 5 "Stay on his feet"
  MOD -2 IF attic "The air up here has been used before"
  PASS
    NARRATOR: You stay on your feet.
  FAIL
    NARRATOR: The floor comes up at an angle.
    > hurt breath 1
```

Rolled as soon as the story reaches it, every time. Otherwise it behaves like
the check above.

### Finishing a node

Every path through a node must end in one of these:

```
-> arrest.next_node      go on to another node
EXIT                     end the conversation; the player looks around the current location
RETURN                   only in a node that a meter's ZERO line names: carry on with what was interrupted
END like_a_dog           the game ends with that ending
LOOP                     only inside a CHOICE option: offer the choice again
```

Before the first `EXIT` of the game some line must have set where K. is
(`> move ...`).

## What the checker enforces

`npm run lint-story` refuses a script in which:

- a line is not valid in the place it appears, or is indented wrongly;
- an id is declared twice, or something refers to an id that does not exist
  (a speaker, a voice, a node, a location, an item, and so on);
- a flag is read but never set;
- a path through a node falls off the end without going anywhere, or there are
  lines after a point the story cannot get past;
- a `CHOICE` can never be left (an option that is always available loops, and
  nothing leads out);
- a location has no `SPOT` or `WAY` that is always there;
- a spot names an anchor its picture does not have;
- a voice, group, idea, meter or counter is named after something in another
  game.

It warns about, and with `--strict` refuses, a node or location that cannot be
reached from `START`.

It only warns about: a flag set but never read; anything declared and never
used (an item never given, an idea never offered, a task never opened, a
character who never speaks or stands anywhere, an ending nothing reaches);
`RETURN` in a node that no meter's `ZERO` line leads to; an `EXIT` that can be
reached before any `> move`; a look that uses words the art does not know; a
sound the game does not have; a line over 600 characters or a label over 160;
a spoken line that begins with a quotation mark; and a difficulty no voice
could reach unaided (other than 99).

## Habits that keep a script healthy

- Give flags names that say what happened: `told_inspector_name`, not `flag7`.
- When a line should appear only the first time, test `seen(...)` or use `ONCE`.
- A conversation hub is a node that ends in one `CHOICE` whose options `LOOP`
  and one always-available option that leaves.
- Let failure be worth reading. The `FAIL` branch is not a punishment box; it
  is the other half of the scene.
