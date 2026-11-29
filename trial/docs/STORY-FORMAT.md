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

## What can be declared

Each declaration starts at the left margin. Its details are indented beneath it
as `KEY: value` lines.

### RULES (once)

Numbers the engine uses. Every key is optional.

```
RULES
  XP_PER_POINT: 100       familiarity needed for each point to spend on a voice
  XP_PER_CHECK: 5         familiarity for each check attempted, pass or fail
  XP_PER_CHAPTER: 20      for each chapter begun
  XP_PER_IDEA: 15         for each idea that matures
  MAX_RATING: 8           a voice cannot be raised above this with points
  IDEA_SLOTS: 3           ideas that can be turned over or held at once
  MAX_IDEA_SLOTS: 6       the most room that can be bought with points
  DROP_COST: 1            points it costs to let go of a matured idea
  SECONDS_PER_LINE: 20    game time that passes for each line read
  CUSTOM_POINTS: 12       points to share among the groups in a hand-made character
  CUSTOM_MIN: 1           least and most a single group may be given
  CUSTOM_MAX: 5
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
```

`LOCKED` (optional) means the player cannot spend points on the voice.
`GROWS: number / n` (optional) makes the voice rise by itself: one rating for
every `n` of the number named, which is a counter or one of the engine's own
numbers (`leaves`, `doors_tried`, `doors_untried`).

### METER

A reserve that can run out.

```
METER breath "Breath" BASE 2 VOICE lungs
  ABOUT: What it is.
  ZERO -> common.faint
```

Its maximum is `BASE` plus the current rating of the `VOICE` named (the `VOICE`
part is optional). `ZERO` is optional: the node named there interrupts whatever
is happening when the meter reaches zero, and must finish with `RETURN` (carry
on where the story was), `END`, or a `->` to somewhere else.

### COUNTER

A number the script counts with. It never goes below zero.

```
COUNTER defiance "Defiance" CONDUCT
  ABOUT: What it measures.
```

The last word is optional. `CONDUCT` counters are the axes on which the game
keeps account of how K. behaves and are shown on the character sheet. `PURSE`
counters are always visible (money). With neither word the counter is private
bookkeeping.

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

A thought K. can take up, turn over for a while, and then hold.

```
IDEA all_a_joke "It Is All a Joke"
  PROMPT: The idea as it first occurs to him. Shown when offered and while it is turned over.
  MINUTES: 90
  WHILE: reason -1
  RESULT: What it turns out to mean. Shown when it matures.
  AFTER: pride +1, nerve +1, set knows_no_joke
```

`WHILE` applies while it is being turned over, `AFTER` from the moment it
matures; both use the same words as an item's `BONUS` and both are optional.
An idea matures after `MINUTES` of game time, or at once when a chapter ends.

Add the line `ENDLESS: yes` for an idea that can be taken up but never matures:
its `WHILE` applies for as long as it is kept, and it needs no `RESULT` or
`AFTER`.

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
  WEEK: 1
  DATE: The morning of your thirtieth birthday
```

`WEEK` is the week of the year-long trial the chapter falls in (1 to 52).

### BUILD

A ready-made starting character. It must give a rating to every voice.

```
BUILD official "The Official"
  ABOUT: Two sentences.
  RATINGS: procedure 4, ledger 4, standing 3, lungs 2
```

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
  the first whose condition holds is shown.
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
> xp 20
> give item                 > take item
> offer idea                (the idea becomes available to take up)
> task task_id              > done task_id
> raise voice 1             (changes a voice's rating for good; may be negative)
> move lodging.parlour      (K. is now there; the conversation carries on)
> chapter first_inquiry     (title card, new date; ideas being turned over mature)
> clock 09:30               (sets the time of day)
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
xp >= 100                 familiarity earned so far
leaves >= 12              how many leaves the file has
doors_tried >= 1          "not now" options taken (see Choices)
doors_untried >= 3        "not now" options that were offered and never taken
week >= 30                the week the current chapter falls in
before_like_a_dog         an earlier game on this device reached that ending
seen(arrest.wake)         that node has been entered before
has(apple)                the item is carried
idea(all_a_joke)          the idea has matured and is held
mulling(all_a_joke)       the idea is being turned over now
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
- `TAG counter`: picking the option adds one to that counter, and the counter's
  name is shown on the option. This is how K.'s habits are marked and counted.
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

An option can be a dice check. Two dice are rolled and added to the voice's
rating and any modifiers; the total must reach the difficulty.

```
* CHECK standing 10 "I am the chief clerk of a bank. Stand up when you speak to me."
  MOD +1 IF dressed "You are properly dressed"
  MOD -2 IF !ate_breakfast "They have eaten your breakfast"
  PASS
    WILLEM: Sir.
    > add defiance 1
  FAIL
    WILLEM: And I am the Emperor of China.
    > hurt composure 1
  NARRATOR: Whatever happens under PASS or FAIL, the story carries on here.
  LOOP
```

- `CHECK voice difficulty label`, then optionally `FINAL`, `DOOR`, `TAG
  counter` and `IF condition`, in that order.
- Without `FINAL` a failed check locks, and reopens when the player's total for
  it has gone up (a higher rating, or a modifier that now applies). With
  `FINAL` there is one attempt, ever.
- `MOD +n IF condition "reason"` lines come first. Reasons are shown to the
  player, so write them as facts about K.'s situation.
- `PASS` and `FAIL` must both be present. Lines after them, at the same depth,
  follow either outcome.
- Two ones always fail and two sixes always succeed.

Difficulty guide for a voice rated 3: 7 is easy (83%), 9 is even odds (58%),
11 is hard (28%), 13 is a long shot (8%), 15 needs a better K.

### Checks the player does not choose

```
ROLL lungs 11 "Stay on your feet"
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
- a spot names an anchor its picture does not have, or a character's look uses
  words the art does not know;
- a node or location cannot be reached from `START` (a warning; an error with
  `--strict`).

It also warns about flags set but never read, very long lines, and difficulties
far outside the usual range.

## Habits that keep a script healthy

- Give flags names that say what happened: `told_inspector_name`, not `flag7`.
- When a line should appear only the first time, test `seen(...)` or use `ONCE`.
- A conversation hub is a node that ends in one `CHOICE` whose options `LOOP`
  and one always-available option that leaves.
- Let failure be worth reading. The `FAIL` branch is not a punishment box; it
  is the other half of the scene.
