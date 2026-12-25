# In the Matter of K. — the story, chapter by chapter

Read [DESIGN.md](DESIGN.md), [STYLE.md](STYLE.md) and [SOURCE.md](SOURCE.md)
first. This page fixes what must be the same in every writer's head: who is
declared where, how one chapter hands over to the next, and every fact that is
set in one chapter and read in another.

## 1. Who writes what

| File in `story/` | Holds | Node and location ids begin |
|---|---|---|
| `00-rules.docket` | rules, groups, voices, meters, counters, the build, `START` | |
| `01-cast.docket` | every character | |
| `02-submission.docket` | the paragraphs of the Submission (ideas) | |
| `03-things.docket` | items, tasks, endings, chapters, coincidences | |
| `10-arrest.docket` | chapter 1 | `arrest.` |
| `20-examination.docket` | chapter 2 | `examination.` |
| `30-offices.docket` | chapter 3 | `offices.` |
| `40-whipper.docket` | chapter 4 | `whipper.` |
| `50-uncle.docket` | chapter 5 | `uncle.` |
| `60-painter.docket` | chapter 6 | `painter.` |
| `70-block.docket` | chapter 7 | `block.` |
| `80-cathedral.docket` | chapter 8 | `cathedral.` |
| `90-the-end.docket` | chapter 9 and every ending | `the_end.` |
| `95-interims.docket` | the eight Interims, the Evenings, The Friend, A Dream, the Deputy Director, fainting | `interim.` `evening.` `friend.` `dream.` `deputy.` `common.` |
| `96-town.docket` | the town's streets, the hill, the hoarding, the two people met on the bridge, and the sixth ending | `town.` `theatre.` |
| `97-fair.docket` | the variety on the meadow | `fair.` |
| `98-house.docket` | the landing in Charlottenstrasse | `house.` |
| `99-inn.docket` | the inn by the bridge | `inn.` |
| `99-quay.docket` | the quay | `quay.` |

The five files of the town are written to [WORLD.md](WORLD.md), which is to
them what this page is to the chapters. They declare their own characters,
counters and the ending `taken_on`.

The four `0x` files are already written. **A chapter's writer declares nothing
global**: no voices, counters, items, ideas, characters, tasks or endings. If a
chapter needs a minor character that `01-cast.docket` lacks, declare it at the
top of the chapter's own file with an id that starts with the chapter's name
(`offices_guard`). Locations are declared by the chapter that uses them, with
ids in its own namespace (`arrest.bedroom`), on the plates and anchors listed
in [LOOK.md](LOOK.md).

## 2. How the chapters join

```
START -> arrest.begin
arrest … -> interim.one     -> examination.begin
examination … -> interim.two   -> offices.begin
offices … -> interim.three -> whipper.begin
whipper … -> interim.four  -> uncle.begin
uncle … -> interim.five  -> painter.begin
painter … -> interim.six   -> block.begin
block … -> interim.seven -> cathedral.begin
cathedral … -> interim.eight -> the_end.begin
```

- A chapter's first node is `<chapter>.begin`. Its first lines are
  `> chapter <chapter>` and `> move <its first location>`.
- A chapter ends by going to its Interim (`-> interim.three`), having unset
  `court_scene` if it set it.
- **Fainting.** When Breath reaches zero the engine interrupts with
  `common.faint`. During a chapter that sets the flag `court_scene`,
  `common.faint` goes on to `<chapter>.after_faint`, which that chapter must
  provide: K. has been carried out; wind the chapter up from there, briefly,
  and go to the Interim. The chapters that set `court_scene` and provide
  `after_faint` are: `offices`, `uncle`, `painter`, `block`, `cathedral`.
  Anywhere else fainting just costs what `common.faint` says and the story
  resumes.
- **Standing at zero** interrupts with `common.standing_lost` (a scene with
  the Deputy Director), which returns to where the story was.

## 3. The numbers

**Voices** (ids): `procurist` `ledger` `appointment` `plea` · `nightshirt`
`intercessor` `breakfast` `twenty_hands` · `stair` `window` `accused`
`doorkeeper`. `window` and `doorkeeper` are never rolled. `accused` and
`doorkeeper` cannot be bought.

**Meters:** `standing` is six. `breath` is four and the score of the Attic:
six for Josef K., from five to eight for an accused the player has made.

**Accounts of conduct** (counters): `protest` / `deference`, `the_case` /
`the_life`, `use` / `regard`.

**Habits** (counters, used with `TAG`): `rank` (also adds to `use`), `helper`
(adds to `use`, and by convention the body adds a Debt: `> add debts 1`),
`haste`, `oration` (adds to `protest`), `as_required` (adds to `deference`).

**Bookkeeping counters:** `debts`, `evenings`, `nudges`, `privileges_lost`,
`rounds` (Evenings spent on the painter's rounds of the judges), `attended`
(Evenings spent reporting to the magistrate), `uninvited` (visits to the
attics nobody asked for), `legends`.

**What things cost.** Use these so the game is consistent:

| Thing | Cost |
|---|---|
| A scene in Court air | Breath −1 on arriving, −1 for each long exchange; a chapter in Court air costs a careful K. 3 and a careless one 5 |
| Shouting, running, a staircase of five floors | Breath −1 |
| Being seen at a disadvantage by the house or the bank | Standing −1 |
| Leaving the bank in working hours, a client kept waiting | Standing −1 or −2 |
| A habit of Rank tried on the Court | the check at −2, and Standing −1 on failure |
| A door | always one of: Breath −1, Standing −1, a Debt, or somebody's good opinion; say which in the label's last words |
| The Breakfast passing a check | Breath +1 or Standing +1 |
| The month's turn (every Interim, as the leaf comes off) | Breath +2 |
| An Evening in the town | Breath +2 |

**Short of breath.** When `breath <= 2` a decisive choice is withheld and
*leave the room* is offered in its place (`IF breath > 2` on the one,
`IF breath <= 2` on the other).

**Regard** is never suggested by a voice. Each chapter has at least two
chances to show it (ask somebody about their own affairs, take a cost on
somebody's behalf), each marked `> add regard 1`. **Use** is what the helpful
voices recommend (`> add use 1`).

**The file.** Six to eight `FILE:` lines on any one path through a chapter.

**Checks.** Difficulty 3 for what a competent man manages half the time, 5
for what needs a strength or a slip in his favour, 7 for what needs both. Per
chapter: six to ten checks reachable, at least four different voices, at
least one `ROLL` for `twenty_hands` where the scene allows.

## 4. Everything that carries

A flag in this table is set only by the chapter named and may be read by any
later one. Spell them exactly. A writer who needs another carried fact adds
it here first.

| Flag | Set in | Means | Read in |
|---|---|---|---|
| `showed_licence` | arrest | he held out the bicycle licence | examination, any |
| `paid_for_breakfast` | arrest | he gave the warders money to fetch him a breakfast | examination, whipper |
| `gave_linen` | arrest | he let the warders keep his linen "for safety" | examination, whipper |
| `offered_inspector_hand` | arrest | he held out his hand and it was not taken | arrest (evening), cathedral |
| `telephoned_hasterer` | arrest | he insisted on the telephone call | interims (the table) |
| `shouted_at_watchers` | arrest | he shouted at the people opposite | the_end |
| `defended_burstner` | arrest | he quarrelled with Frau Grubach on her behalf | friend |
| `asked_burstner_work` | arrest | he asked Fräulein Bürstner about herself and listened | friend, the_end |
| `reenacted_arrest` | arrest | he played the Inspector for her and shouted his name | friend |
| `kissed_burstner` | arrest | he seized and kissed her | friend, the_end |
| `clause_warders` | examination | in his speech he denounced the warders | whipper |
| `clause_inspector` | examination | he denounced the Inspector | whipper, uncle |
| `clause_clerks` | examination | he denounced the bringing of the three clerks | deputy, whipper |
| `clause_for_all` | examination | he said he spoke for all who are treated so | offices, block |
| `clause_organisation` | examination | he spoke of the great organisation behind it all | cathedral |
| `took_notebook` | examination | he picked the Magistrate's notebook up by two fingers | uncle, cathedral |
| `no_complaint` | examination | he made no complaint about anyone | whipper |
| `renounced_hearings` | examination | he told them to keep their interrogations | offices, uncle |
| `saw_law_books` | offices | he looked at the books on the Magistrate's table | painter |
| `wife_ally` | offices | he accepted the usher's wife's offer of help | painter, cathedral |
| `asked_wife_about_her` | offices | he asked what she wanted for herself | cathedral, the_end |
| `struck_student` | offices | he laid hands on the student | uncle |
| `promised_usher` | offices | he promised the usher to deal with the student | painter |
| `colleague_to_accused` | offices | he spoke to the man on the bench as a colleague and let him be | block |
| `seized_accused` | offices | he took the man by the arm | block |
| `fainted_in_offices` | offices | he was carried out | interims (dream), painter |
| `friend_done` | friend | Fräulein Montag has spoken to him | the_end |
| `opened_burstner_door` | friend | he opened her door and looked in | the_end |
| `visited_mother` | evening | he made the journey | cathedral, the_end |
| `lost_client_list` `lost_signature` `lost_private_office` | deputy | bank privileges gone | painter, cathedral, the_end |
| `offered_bribe_whipper` | whipper | he took out his wallet | cathedral |
| `offered_self` | whipper | he offered himself in the warders' place | cathedral, the_end |
| `shut_the_door` | whipper | he shut the door on it | cathedral |
| `said_only_a_dog` | whipper | he told the clerks it was a dog in the yard | the_end |
| `opened_again` | whipper | he opened the door the next evening | painter |
| `stayed_in_sickroom` | uncle | he sat the conversation out | painter, block |
| `went_to_leni` | uncle | he left it for Leni | painter, block, cathedral |
| `chief_clerk_offended` | uncle | the Chief Clerk left unsatisfied | painter, block |
| `asked_leni_about_her` | uncle | he asked Leni about herself | block, cathedral |
| `noticed_albert` | uncle | he noticed his uncle Karl being called Albert | block |
| `left_clients_waiting` | painter | he went to the painter in working hours | cathedral |
| `bought_landscapes` | painter | he owns three identical heath landscapes | block, cathedral, the_end |
| `applied_actual_acquittal` | painter | he applied for the acquittal that exists in legend | the_end |
| `chose_apparent` | painter | he asked the painter to seek an apparent acquittal | interims, block, the_end |
| `chose_protraction` | painter | he chose protraction | interims, block, the_end |
| `refused_both` | painter | he refused both to the painter's face | block, cathedral, the_end |
| `dismissed_huld` | block | he withdrew his case from the advocate | cathedral, interims, the_end |
| `kept_huld` | block | he did not | cathedral, interims, the_end |
| `knelt` | block | he knelt at the advocate's bed | the_end |
| `defended_block` | block | he objected to what was done to Block | cathedral, the_end |
| `betrayed_block` | block | he told the advocate of Block's other lawyers | cathedral, the_end |
| `walked_on` | cathedral | he kept walking when his name was called | the_end |
| `reading_deceived` | cathedral | his reading: the doorkeeper deceived the man | the_end |
| `reading_duty` | cathedral | his reading: the doorkeeper did his duty | the_end |
| `reading_keeper_deceived` | cathedral | his reading: the doorkeeper is the one deceived | the_end |
| `reading_only_for_him` | cathedral | his reading: the door was his and he might have gone in | the_end |
| `reading_necessary` | cathedral | his reading: not true, only necessary | the_end |

Counters that carry: the six accounts, the five habits, `debts`, `rounds`,
`attended`, `uninvited`, `privileges_lost`; and the engine's own `leaves`,
`stage`, `doors_tried`, `doors_untried`, `inked`.

Items that carry: `bicycle_licence`, `apple`, `house_key` (Leni's),
`letter_of_introduction`, `heath_landscape`, `album`, `pocket_lamp`,
`elsa_photograph`.

## 5. The chapters

For each: the plates it is played on, who is in it, what must happen, the
choices that matter, and what it sets. Everything else is the writer's.

### 1. The Arrest (`arrest`, month 1, about 5,500 words)

*Plates:* `bedroom`, `parlour`, `burstner`; in the evening `hall`, `parlour`,
`burstner`. *Cast:* Franz, Willem, the Inspector, Rabensteiner, Kullich,
Kaminer, Frau Grubach, Fräulein Bürstner, (heard) Captain Lanz.

The opening two nodes are written (they are the worked example in STYLE.md):
keep them word for word and carry on from `arrest.next_room`.

**This chapter makes this playthrough's K.** The first six times the player
does what a voice advised, that voice gains a point (`> raise voice 1`, and
`> add nudges 1`; stop at six with `IF nudges < 6`). Let nine or ten voices
have such a moment so that the six are a real choice.

**Morning, must happen:** the next room and Willem; "you are arrested"; the
linen (give it or not: `gave_linen`); the joke hypothesis (failing a Ledger
check to count the laughter offers the paragraph `joke_for_birthday`); the
papers (written); Frau Grubach at the door, withdrawing; the warders eating
his breakfast; "drawn by guilt"; the offer to fetch a worse breakfast for
money (`paid_for_breakfast`); the apple (he may eat it: the Breakfast, Breath
+1) and the schnapps; the black coat (a Nightshirt beat); the Inspector with
the pincushion; "it is not usual" to sit; "I cannot tell you that you are
accused"; saying he is innocent offers `done_nothing_wrong`; the telephone
(`telephoned_hasterer`); the watchers opposite, growing from one to three
across the morning (the Window narrates; shouting sets
`shouted_at_watchers`); the hand not taken (`offered_inspector_hand`); the
three clerks he fails to recognise (a Ledger check to know them before he is
told); the bank.

*Explore:* the bedroom before the Inspector calls (bed, washstand, wardrobe,
desk, window, door) and the parlour (the warders at the table, the window).

**Evening, must happen:** the hall as a small place to look around; Frau
Grubach darning ("something learned"; the hand again; her remark about
Fräulein Bürstner: quarrel (`defended_burstner`, Standing −1) or let it
pass); waiting up; Fräulein Bürstner's room. With her: the apology; her
interest in the Court; **one chance to ask about her** (the post at the
lawyer's office next month, how late the theatre runs, how tired she is:
`asked_burstner_work`, Regard); the re-enactment (`reenacted_arrest`), in
which **the player performs the morning and the narration sets it beside what
they actually did**; the shouted name; the Captain's knock; then a `ROLL` for
`twenty_hands`: on a pass K. has already seized her (the player chooses
whether he kisses her, `kissed_burstner`, or lets go and apologises); on a
fail he stands with his hands at his sides and says good night. One sentence
either way.

*Habits:* Rank on the warders (works: they are below him); Rank on the
Inspector (fails: −2); Helper (Frau Grubach, Hasterer); Haste (go back to
bed; go to the bank early); As required (answer the Inspector's questions).
*Doors:* out by the front door (written); into the next room before he is
sent for; sitting down in front of the Inspector.

**If `before_apparent_acquittal`:** it is a second arrest. Franz says "You
rang?" and K. knows the suit. About 300 words of changed lines in the first
scene, no more.

*Ends:* in bed, satisfied with himself and surprised not to be more
satisfied. `-> interim.one`.

### 2. First Examination (`examination`, month 1, about 3,800 words)

*Plates:* `street`, `stairwell`, `usher_room`, `assembly`. *Cast:* the usher's
wife (as "a young woman at a washtub": he does not know who she is), the
Examining Magistrate, a boy, tenants, the crowd.

**Must happen:** the Sunday street (the barrow, the gramophone; the Window);
three staircases and no direction (the Stair: on a fail he still arrives,
later, `> hurt breath 1`); the joiner Lanz at open doors, each household
trying to help (two or three small comic scenes; one Regard chance: a woman
with a sick child asks him to fetch water); the clock at ten; "after you I
must shut the door"; the hall; "an hour and five minutes ago"; applause from
one half; **"You are a house-painter?"**

**The speech.** K. builds it clause by clause from a menu, each clause a
choice or a Plea check, with Oration tags; the right half applauds, the left
is silent, and the Plea hears both as agreement. The clauses and their flags:
the warders (`clause_warders`), the Inspector in a lady's room
(`clause_inspector`), the three clerks (`clause_clerks`), "not for myself"
(`clause_for_all`), the great organisation (`clause_organisation`; offers
`great_organisation`), and the notebook lifted by two fingers
(`took_notebook`). Saying that it is a trial only if he recognises it offers
`trial_if_recognised`. A K. who makes none of the three accusations sets
`no_complaint`. The *As required* path: answer the question ("No. The senior
clerk of a large bank."), ask what is required, and be examined: short,
polite, and it makes just as many leaves.

Then the shriek at the back; the hands on his collar (a `ROLL` for
`twenty_hands`); the badges; the Magistrate at the door: he has deprived
himself of the advantage an interrogation gives. "Keep your interrogations"
(`renounced_hearings`) or ask when he is next required.

*Doors:* taking the notebook; stepping down into the crowd. *Breath:* the
hall's air costs 1 or 2; it is noticed here and explained in chapter 3.

### 3. The Offices (`offices`, month 2, about 4,500 words) — sets `court_scene`

*Plates:* `usher_room`, `assembly_empty`, `offices`. *Cast:* the usher's
wife, Berthold, the usher, the accused man on the bench, a guard, the girl,
the Information Officer.

**Must happen:** no sitting today; the furnished room; the books (a door:
they may not be looked at; `saw_law_books`); her offer of help (accept:
Helper, `wife_ally`, offers `help_through_women`; **or ask what she wants for
herself**: `asked_wife_about_her`, Regard; she wants to be away from here and
does not expect to be); the stockings; Berthold at the window; the carrying
off (`ROLL twenty_hands`: `struck_student`, or stand and watch); "it would be
my ruin"; the note in a child's hand; the usher and his two gilt buttons, his
dream of the student on the wall, his request (`promised_usher`: Helper in
reverse, a Debt K. takes on); "nobody will take any notice of you".

**The attic.** This is where Breath is taught, by losing it. The benches; the
accused rising like beggars (if `clause_for_all`: "They say you spoke for
us"); the grey man and his applications for evidence (speak to him as a
colleague and let him be: `colleague_to_accused`, Regard; or take his arm:
`seized_accused`, and he screams); the lattices with officials watching; the
wish to leave and the lost way; the chair; the hatch and the soot; the
Information Officer, who answers one question exactly and unverifiably; the
arms under his; the corridor pitching like a ship; the door, the air, and the
two officials sickening.

A K. who keeps his breath (the Stair) walks out on his own feet past the man
he spoke to. A K. who loses it is carried past him (`fainted_in_offices`,
offers `seasickness_on_land`). `offices.after_faint` is the carried-out
ending of the chapter.

*Doors:* the books; the attic stair itself ("Not now": nobody summoned him);
asking the Information Officer what he is charged with.

### 4. The Whipper (`whipper`, month 3, about 2,400 words)

*Plates:* `corridor`, `lumber_room`. *Cast:* the Whipper, Franz, Willem, two
bank clerks.

The corridor is looked around first (the window, the two clerks at the press,
the stairs, the door with light under it and the sighs). Then the door.

**The room is always occupied.** Why they are being punished depends on the
speech: for his complaint (`clause_warders`); or, if `no_complaint`, **for
his not complaining** ("The Magistrate asked if you had any complaint to make
of us and you made none, so our report of the arrest had nothing to be
checked against, and a report that cannot be checked is taken to be false");
otherwise for a clause that was about somebody else and has been attributed,
in the usual way, downward. If `gave_linen` or `paid_for_breakfast` they say
so. Offer `whippers_arithmetic`.

**Choices:** the wallet (`offered_bribe_whipper`: he does not take bribes,
he says, eyeing it); the argument that the organisation is guilty (the Plea);
**a door: offer himself in their place** (`offered_self`, Regard +2, Standing
−2; the Whipper refuses, regretfully: K. is not to be touched while the
proceedings last); Franz on his arm; then one sound, K.'s hand already on the
door (`ROLL twenty_hands`), the door shut (`shut_the_door`); the clerks: "only
a dog howling in the yard" (`said_only_a_dog`) or say nothing and let them
look at him.

**The next evening:** the corridor again. The door can be opened
(`opened_again`): everything exactly as it was, and "Sir!" Or walked past
(Haste). "Clear the lumber-room out. We are drowning in dirt."

Nothing is shown. No blow is described.

### 5. The Uncle (`uncle`, month 5, about 3,400 words) — sets `court_scene` from the sickroom on

*Plates:* `office`, `sickroom`, `study`. *Cast:* Uncle Karl, Leni, Advocate
Huld, the Chief Clerk of the Court.

**Must happen:** the uncle's irruption; Erna's letter; "to have such a case
is to have lost it"; the country proposed and declined; the cab; the eyes at
the peephole; "the advocate is ill"; Leni with the candle; the bed in the
dark; **"Albert"** (a Ledger line, `noticed_albert`); the advocate reviving
at the word business; he has heard of the case already; the man in the corner
who has been there all the time; the Chief Clerk talking, K. ignored.

**The decisive conversation is long and dull**, and written to feel so in
three short beats, each costing Breath (the room is close) and each offering
*leave* tagged Haste. Then the plate breaks. **Stay** (`stayed_in_sickroom`;
the Chief Clerk at last addresses one remark to K., which is worth knowing
and cannot be verified; `the_case` +1) **or go to Leni** (`went_to_leni`,
`chief_clerk_offended`).

With Leni, in the study: the portrait and the kitchen chair; "you are too
unyielding" (varies with `took_notebook`, `renounced_hearings`); "one must
confess"; **one chance to ask about her** (`asked_leni_about_her`, Regard:
how long she has nursed him, what she does when the clients have gone);
Elsa's photograph; the webbed fingers; the key (`> give house_key`). If he
stayed in the sickroom she meets him in the hall on the way out and gives him
the key anyway, with one sentence.

The uncle in the rain. The advocate is K.'s advocate from now on: K. did not
choose it.

`uncle.after_faint`: he comes round in the cab; the uncle is saying all of
the above anyway.

### 6. Advocate, Manufacturer, Painter (`painter`, month 8, about 6,000 words) — sets `court_scene` from the studio on

*Plates:* `office`, `painter_stair`, `studio`, `offices`. *Cast:* the
manufacturer, the Deputy Director, three waiting clients, the girls,
Titorelli, an usher.

**The bank, a winter morning** (a place to look around: the desk, the window
and the snow, the visitor's chair, the two doors). The advocate's talk is
remembered, not staged: the first submission, the lawyers' room and the hole
in its floor, the official who threw lawyers downstairs, "only attract no
attention". The thought of writing his own account of his whole life (offers
the endless paragraph `account_of_my_life`). The manufacturer; the Deputy
Director taking him and his business away; the manufacturer's return and the
letter (`> give letter_of_introduction`). Then: **go at once**, with three
clients waiting (`left_clients_waiting`, Standing −2, Haste), or see them
first and go in the evening (a Procurist or Appointment check to get through
them; Standing +1).

**The stair.** The girls are children, a nuisance, and the Court's. Nothing
else.

**The studio** (a place to look around: the easel, the bed, the stove, the
window that does not open, what is under the bed, the door with the cracks).
Every exchange costs Breath. The judge in pastel; Justice running; "it is all
invention"; the inherited rules. "You are innocent?" The three outcomes, told
as he tells them, never as rules of the game. The legends (offers
`old_acquittals`; he tells one, and one more for each ending already reached:
test `before_like_a_dog` and the others; each contradicts the last).

**Always available: `CHECK plea 19 "I apply for actual acquittal." FINAL`.**
It shows 0%. It rolls. It fails. The painter is touched.
`applied_actual_acquittal`; `FILE: The accused applied for actual acquittal.`

**The commitment** (one of): ask for an apparent acquittal (`chose_apparent`;
the painter will need Evenings of K.'s company on his rounds of the judges);
choose protraction (`chose_protraction`; K. must report to the magistrate at
every Interim from now on, without a gap); say what they have in common and
refuse both (`refused_both`, Protest); or leave without deciding. If
`stage >= 5` the painter says that it is too late for the first: the file has
been passed upward.

The landscapes: one, then its companion, then a third (`bought_landscapes`,
`> give heath_landscape` three times, offers `same_landscape`). Leaving: the
girls hold the door (a `twenty_hands` roll gets him through them, Breath −1)
or **the door behind the bed** (a door: Breath −1): Court offices. "There are
Court offices in almost every attic." The usher with the gilt button carries
the pictures (if `promised_usher`, it is the same usher, and he asks). The
bottom drawer.

`painter.after_faint`: he comes round on the street with three pictures
beside him and no memory of having agreed to buy them. He has bought them.
He has decided nothing.

### 7. Block (`block`, month 10, about 3,400 words) — sets `court_scene`

*Plates:* `kitchen`, `maids_room`, `sickroom`. *Cast:* Block, Leni, Advocate
Huld.

**Must happen:** the door opened by a small man in shirtsleeves with a
candle; Leni running off; the kitchen and the soup (a place to look around:
the stove, the armchair, the little door); Block's five years; the five other
lawyers and the sixth, told in confidence in exchange for a secret; the
business reduced to a back room; the corridor that day (reads
`colleague_to_accused` / `seized_accused`: what the grey man said afterwards);
the lips; the great advocates nobody has seen; the maid's room. K.'s secret:
he has come to dismiss the advocate; Block running round the kitchen.

**The advocate.** "Leni finds all accused men beautiful." He will not let K.
go easily; he will show him how other clients are treated. Block is called.
"You come at the wrong time." The third judge's opinion; Leni's testimonial
(the same page all day, with a finger); "his case has not even begun".

**Choices:** object (`defended_block`, Regard, the advocate is cold to him
from then on); look away; or study it (offers `dogs_patience`). Tell the
advocate about the five other lawyers (`betrayed_block`, Use +2: the advocate
is grateful, which is worth a check later) or keep it. Then the decision,
each a Hearing: **dismiss him** (`dismissed_huld`: a Plea or Procurist
Hearing at 5; on a fail he has dismissed him anyway, and badly), or **keep
him** (`kept_huld`), and, if `mulling(dogs_patience)` or
`idea(dogs_patience)`, the last choice of the chapter is offered: **kneel**
(`knelt`).

If `chose_apparent` or `chose_protraction`, Leni knows, and the advocate has
an opinion of painters.

`block.after_faint`: he comes round in the maid's room, on Block's bed, with
Block sitting on the floor reading. Nothing has been decided: `kept_huld`.

### 8. In the Cathedral (`cathedral`, month 11, about 3,600 words) — sets `court_scene` from the pulpit on

*Plates:* `office`, `nave`, `altarpiece`, `side_pulpit`. *Cast:* the Director,
the Italian, Leni (on the telephone), the sexton, the prison chaplain.

**Must happen:** the night over the grammar; the Italian's dialect; ten
o'clock at the cathedral; the Deputy Director leafing through his dictionary;
Leni: "They are hounding you." The empty square. **The nave** is looked
around: the bench and the album, the side chapel and the knight (with the
pocket lamp), the great pulpit, the tall candle, the sexton who points and
limps away, the doors. The small pulpit with its lamp.

**"Josef K.!"** He can still go. **Walking on is a door** (`walked_on`,
Standing −1: he is in the porch, in the rain, and the chaplain has come down
and is standing behind him; the conversation happens there and in the aisle,
and nothing is skipped).

The exchange from the pulpit: the case goes badly; "that is how the guilty
speak"; the proceedings turn into the verdict; **"You look for too much help
from others."** Here the chaplain says what K. has done, flatly, from the
accounts: his habits by their tallies, whom he used (`wife_ally`,
`went_to_leni`, `betrayed_block`), whom he regarded (`asked_wife_about_her`,
`offered_self`, `defended_block`, `visited_mother`), **and how many doors he
was offered and how many he tried** (`doors_untried`, `doors_tried`). He does
not say which number is the better. The cry from the pulpit.

**Before the Law** is told once, straight, in fixed new words, in about 350.
Then each voice that is strong enough offers a reading in a line; the player
chooses one of five; the chaplain courteously undoes it, whichever it is, in
the commentators' manner; and K. keeps it or does not. Keeping it sets the
`reading_…` flag and offers a paragraph: `door_only_for_me` for
`reading_only_for_him`, `only_necessary` for `reading_necessary`.

"The Court wants nothing from you. It receives you when you come and it lets
you go when you leave." The wall, and the way out along it.

`cathedral.after_faint`: he comes round on the cathedral steps, the sexton
beside him with the album. He remembers the story. He has no reading of it.

### 9. The End (`the_end`, month 12, about 3,000 words with every ending)

*Plates:* `bedroom_night`, `square`, `bridge`, `quarry`; `maids_room`,
`office`, `calendar` for the other endings. *Cast:* the two gentlemen,
Fräulein Bürstner (perhaps), a policeman.

`the_end.begin` decides, in this order:

1. **Not Fetched** (`END not_fetched`): `dismissed_huld` and not
   `chose_apparent` and not `chose_protraction` and `idea(door_only_for_me)`
   and `the_life > the_case`. He sits in black, gloves on, facing the door.
   Nine o'clock. Ten. The stair is quiet. The player may wait, and wait again;
   and then the game says, once, that he sat there the next evening too.
   *Last leaf: The accused held himself in readiness.*
2. **The Advocate's Client** (`END advocates_client`): `kept_huld` and
   `knelt`. The maid's room; the candle; one page, followed with a finger;
   the dent in the mattress; a shadow in the doorway holding the key. If
   `betrayed_block`, the bed is his alone.
3. **Apparent Acquittal** (`END apparent_acquittal`): `chose_apparent` and
   `rounds >= 3`. Spring; his desk at the bank; the affirmation, signed, in a
   drawer above three heath landscapes; and behind the frosted glass of the
   door two figures, knocking.
4. **Protraction** (`END protraction`): `chose_protraction` and
   `attended >= 3`. The year passes. A thirteenth leaf on the calendar. The
   last screen is a choice of two: *[Attend the magistrate.]*, which gives one
   short line (there are six, in rotation; the answers are the same; one has
   them by heart) and offers the choice again, every time; and *[Close the
   file.]*, which ends.
5. **Like a Dog** (`END like_a_dog`): otherwise, including a K. who chose an
   outcome and did not keep it up.

The sixth ending, **Taken On** (`END taken_on`), is not in this file and is
not tested here. It is reached in the town during Interim eight
(`theatre.journey` in `96-town.docket`), and a game that ends there never
comes to `the_end.begin`.

**The last night, for 5.** The two gentlemen; "Which theatre are you playing
at?"; the hold; the square and the refusal to go further; the figure coming
up the steps who is, perhaps, Fräulein Bürstner (the sentence about her
depends on `asked_burstner_work`, `kissed_burstner`, `opened_burstner_door`);
"with twenty hands" (Twenty Hands' last line, if it is the strongest voice);
the bridge and the island; **the policeman: a door** (call to him: he looks
at the two gentlemen, and touches his cap to them); the run; the quarry; the
coat, the waistcoat, the shirt folded (the Nightshirt speaks last, always);
the stone; the knife passed over him with courtesies; the duty he does not
do. The window. **The last questions are the player's**: three or four are
offered, drawn from the accounts (a K. with Regard may ask whether there was
still help; a K. with Protest, where the judge was whom he never saw; a K.
with Use, who it was up there and what he could do for him). He raises his
hands and spreads his fingers. Nothing after that is shown. "Like a dog," he
said; it was as if the shame were to outlive him.

Each ending's last `FILE:` leaf is fixed (it is in DESIGN.md for 1; write the
others in the same hand). The interface then reads the whole file back.

## 6. The Interims (`95-interims.docket`, about 4,500 words)

Each Interim: `> move interim.calendar`; a leaf tears off; **two columns**, a
few lines each, of what the weeks brought at the bank and from the Court,
varying with the flags above; then any scene that belongs to this Interim;
then, if `debts > 0`, a Debt claims one Evening (one sentence: whose favour
was returned; `> add debts -1`); then the Evenings (`evenings` is set to 2,
or 1 after a Debt), spent from a menu that loops until none is left; then on
to the next chapter.

| Interim | Special scenes | Evenings on offer |
|---|---|---|
| one | the telephone summons (a Sunday, no hour); the Deputy Director's invitation to go sailing | desk, bank, Elsa, the table |
| two | the week in which no summons comes | desk, bank, Elsa, the table |
| three | **A Dream** if `fainted_in_offices`; **The Friend** | desk, bank, Elsa, the table, the attics |
| four | | desk, bank, Elsa, the table, the attics |
| five | the advocate begins to send for him | desk, bank, Elsa, the attics, the advocate |
| six | | desk, bank, the attics, the advocate, Mother; **the rounds** if `chose_apparent`; **the magistrate** if `chose_protraction` |
| seven | | the same, without the advocate if `dismissed_huld` |
| eight | | the same |

In every Interim one Evening may also be spent **in the town**
(`[Go out into the town.]`, once an Interim, flag `interim_at_town`). In
Interim eight the table under the placard is manned, and the sixth ending can
be reached from it.

**The Evenings** (each 150 to 250 words, with one small choice or check):

- `evening.desk`: `> faircopy`; `the_case` +1. The text knows how much of the
  Submission remains: half, a quarter, an eighth.
- `evening.bank`: Standing +2; `the_life` +1.
- `evening.elsa`: Breath to full; `the_life` +1. One discreet paragraph. Once,
  the telephone rings there: he is to come to the offices at once. What
  happens if he does not? "We shall know where to find you."
- `evening.table`: Hasterer's circle. Standing +1; `the_life` +1; one piece
  of hearsay from a pool, never repeated, each exact and each contradicting
  another.
- `evening.attics`: uninvited. Breath −2; `the_case` +1; `uninvited` +1; two
  leaves. He may sit on the bench among the accused (Regard), ask the
  Information Officer one thing, or look for the lawyers' room (and find the
  leg).
- `evening.advocate`: he talks. Breath −1; `the_case` +1; a Debt paid down.
  Leni brings the tea.
- `evening.mother` (from Interim six; takes both Evenings): `regard` +2;
  `visited_mother`. She believes he is a director. She does not ask about
  anything.
- `evening.rounds`: the painter's round of the judges. `rounds` +1; Breath −1;
  `the_case` +1; a leaf.
- `evening.magistrate`: he reports. `attended` +1; `the_case` +1; a leaf. If
  an Interim passes without it after `chose_protraction`, protraction is
  lost, and nobody tells him.
- `town.begin` (in `96-town.docket`): the town. `the_life` +1; Breath +2;
  `town_evenings` +1; then the streets, where one place is chosen for the
  evening. Every way out of the town ends in `town.late`, which goes back to
  the menu of Evenings. One leaf for the visit. See [WORLD.md](WORLD.md).

**The Friend** (`friend.`, about 800 words; plates `hall`, `dining_room`,
`burstner`): Fräulein Montag moving in, an armful at a time; Frau Grubach's
relief at being spoken to; the dining room; the message, correct and long;
the Captain kissing Fräulein Montag's hand; her door, which he may open
(`opened_burstner_door`: two beds now) or not. What Fräulein Montag says
turns on chapter 1: a K. who `asked_burstner_work` is told that her friend
was sorry not to say this herself.

**A Dream** (`dream.`, about 300 words; plate `dream`): played once, in the
Interim after his first faint. The mound, the two men, the artist and the
gold letters stopping at "Here lies"; he understands and begins to dig; above
him his name races across the stone. Entranced, he wakes.

**The Deputy Director** (`common.standing_lost` and `deputy.`): three short
scenes, one for each privilege, in order: the Client List (if
`clause_clerks`, one of the three clerks is in the room), the Signature, the
Private Office. The balustrade on his desk comes away in his hand in the
third. After the third there is nothing more of K.'s he wants.

**Fainting** (`common.faint`): two officials, or two strangers who turn out
to be officials; they sicken as they near the air. `FILE: The accused was
unwell.` Breath to 3. Then as section 2 says.
