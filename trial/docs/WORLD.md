# In the Matter of K. — the town

The city of the trial is also the rest of Kafka's world. On an Evening of
their own the accused may go out into the town, and there the other stories
are going on: the man the Castle will not admit, the hunger artist in his
cage, the hunter whose death went astray, the family in Charlottenstrasse with
the door they keep shut.

Read [DESIGN.md](DESIGN.md), [STYLE.md](STYLE.md) and
[STORY-FORMAT.md](STORY-FORMAT.md) first. This page fixes what every writer of
the town must have the same in their head.

## 1. What the town is for

- **It is the life, not the case.** Nothing in the town advances the
  proceedings, and nobody there has heard of them. An Evening in the town
  costs an Evening, counts for The Life, and gives back two points of Breath:
  it is the one air in the game that is not the Court's.
- **Every story there rhymes with the trial, and nobody says so.** The
  surveyor cannot get in; the accused cannot get out. The hunter cannot finish
  dying; the case cannot finish. The household has locked its burden in a room
  and got used to it. The game puts the two side by side and leaves it there.
  No character and no voice ever draws the comparison aloud. The file may, by
  accident, as it does everything.
- **The accused is a visitor in other people's stories.** They cannot be
  fixed. He may watch, ask, carry something, speak for somebody, or do a small
  kindness that changes nothing. What he takes away is an hour of other air,
  now and then a thing for his pocket or a paragraph for the Submission, and
  once, on the last evening of the year, a way that is not a way out.
- **Short.** Each visit is a small parable: forty to seventy lines of script,
  one or two choices, at most one check. A player who never goes to the town
  loses nothing they need. A player who goes every Evening finds it different
  each time.

## 2. An Evening in the town

`[Go out into the town.]` is on the list of Evenings (`95-interims.docket`).
It goes to `town.begin`, which spends the Evening, adds to The Life, gives the
Breath back and puts the accused at the head of the bridge (`town.streets`),
free to look around.

- **One place an evening.** From the bridge the accused chooses where to go.
  A place is entered through its `<place>.begin`. When what there is to do
  there tonight is done, the place sends him to `town.late`, which takes him
  home and returns to `interim.evenings`. Nothing in a place leads back to the
  bridge.
- **Things met on the bridge itself** (section 4) are short, happen once, and
  end with `EXIT`, so that the evening is still to be spent.
- **Visits.** Each place counts its own visits (`COUNTER inn_visits`,
  `fair_visits`, `quay_visits`, `house_visits`, with no name: private
  bookkeeping). `<place>.begin` adds one and branches: the
  first visit, the second, the third, and after that a short "as it was"
  piece of three to six lines with something small that differs. A place may
  also look at the month (`month >= 9`) where its story has a late turn.
- **Inside a place** the plate has spots. A visit opens with a few lines of
  arrival and then `EXIT`s into the place's `LOCATION`, where the people and
  things of that visit are spots (`IF inn_visits == 2`). The spot that is the
  way out is always there and goes to `town.late`.
- **The file is kept here too.** Each visit ends on one `FILE:` line in the
  Court's flat hand, which has noticed the evening and can make nothing of it.

    FILE: The accused attended a variety. No connection with the proceedings could be established. This was entered.

## 3. The five places

Plates, anchors and room tones exist already ([LOOK.md](LOOK.md)): a
location's `ART` is the plate's name and its air follows from it.

### The streets (`96-town.docket`, ids `town.`)

Plate `streets`: the town towards evening from the head of the bridge. Spots
`inn` `fair` `quay` `hill_road` `hoarding` `house_door`; figures at `middle`
`corner`. This is the hub. The file also holds `town.late`, the things met on
the bridge, and the sixth ending (ids `theatre.`).

### The Bridge Inn (`99-inn.docket`, ids `inn.`)

Plate `inn`: a long table, benches, a stove, a telephone on a desk by the
counter. Spots `table` `telephone` `stove` `counter` `door`; figures
`at_table` `on_bench` `middle`. Sound: `castle_hum`.

*From The Castle.* A man came to the town late one night saying he was the
land surveyor the Castle had sent for. The Castle first knew nothing of him
and then, on the telephone, confirmed it. Nobody has shown him any land. He
has two assistants he cannot tell apart, who were sent to him and are no use.
A messenger brings him letters from an official he has never seen, and the
latest praises the surveying he has done so far, of which there is none. The
road up the hill does not go to the Castle: it comes near and turns aside. On
the telephone the Castle is a hum, as of a great many children's voices far
off, and sometimes a voice that asks who is there.

He is **the Surveyor**. He is never named, and nobody calls him by a letter.

- *The first visit.* The two of them make each other out. He has been sent
  for and cannot get in; nobody is accusing him of anything, and he would
  almost prefer it. The accused has been noticed. The Surveyor envies that.
- *The second.* The messenger and the letter of praise. The Surveyor asks a
  person of business how one answers such a letter. The telephone: lifting
  the receiver is a door (the hum; a voice that asks who is speaking, and what
  the accused answers).
- *The third.* The night interview. A secretary of the Castle has sat down in
  the taproom by mistake, sleepy and affable, and explains that an applicant
  who surprises a secretary at night, unannounced, must be granted what he
  asks: there is no defence against it. The Surveyor is asleep with his head
  on the table. The accused is awake. The matter of the accused is not the
  Castle's and cannot be granted; the Surveyor's is. He may ask for the other
  man, wake him (too late), or let the secretary talk himself to sleep.

### The variety on the meadow (`97-fair.docket`, ids `fair.`)

Plate `fair`: a ring under canvas with a gallery over it, a cage with straw
in the passage, a table under a placard. Spots `ring` `gallery` `cage`
`placard`; figures `in_ring` `in_cage` `at_table` `middle`. Sounds:
`fair_organ`, `applause`, `crowd`.

*From A Hunger Artist.* A man fasts in a cage with straw and a clock. Once
the whole town came, and an impresario stopped the fast at forty days with a
band and two ladies. Now the cage stands in the passage on the way to the
animals, the board with the number of days has not been changed for a long
time, and people hurry past. At the end he says that nobody should admire
him: he never found the food he liked. A young panther gets the cage.

*From Up in the Gallery.* A rider goes round the ring. If she were ill and
driven by a merciless ringmaster with a whip before an audience that never
tired, somebody in the gallery might run down and shout for it to stop. Since
she is lovely, and the director lifts her from the horse as if she were his
granddaughter, the visitor in the gallery puts his face on the rail and weeps
without knowing it.

*From A Report to an Academy.* An ape, caught on the Gold Coast and shipped
in a cage too low to stand in, saw that there was no way out and so became a
man: he learned to spit, to smoke, to drink schnapps, and one evening said
"Hallo". He chose the variety stage over the zoo. He is exact about one
thing: he never wanted freedom, only a way out. He is **Red Peter**.

*From the last chapter of the novel about America.* A placard: the great
Theatre of Oklahoma is engaging people today, only today, until midnight;
everybody is welcome, everybody has a place; whoever does not believe it is
cursed. Applicants are entered at a table by what they are, are asked for
papers, and are taken on whatever they answer. A train goes that night.

- *The first visit.* The gallery and the rider. The cage in the passage, which
  he passes.
- *The second.* Red Peter receives after his number. The accused may ask him
  about getting out. The cage: the board with the days, and the man in the
  straw, who talks.
- *The third.* The panther. Nobody remembers what was in the cage before. An
  overseer does, a little.
- *The table under the placard* (`fair.placard`) is the Theatre's. It is
  manned only on the last evening of the year, when the node goes on to
  `theatre.begin` (section 5); before that it is a table.

### The quay (`99-quay.docket`, ids `quay.`)

Plate `quay`: the landing stage at dusk, a bark with a bier on its deck, a
steamer with the gangway down, a crate, the Castle hill across the water.
Spots `bark` `steamer` `crate` `steps`; figures `on_bier` `at_gangway`
`by_crate` `middle`. Sound: `ship_horn`.

*From The Hunter Gracchus.* A bark comes in as if carried over the water. A
man lies on a bier under a fringed cloth. He is a hunter who fell from a rock
in the Black Forest a great many years ago and died, gladly; and then his
death ship went wrong, a turn of the tiller, a moment's inattention of the
boatman, and he has been sailing the waters of this world since. He is always
on the great stair that leads up, now higher, now lower, never there. He does
not blame himself. He does not think of staying.

*From The Stoker.* On the steamer a stoker has a grievance against the chief
engineer and nobody to state it. A young passenger once went up with him to
the captain's office and spoke for him well; the stoker then spoke for
himself, badly; and the matter was dropped when the young man turned out to
be somebody's nephew.

*From In the Penal Colony.* A traveller has come back from an island where he
was shown a machine. The condemned man there is not told his sentence: he
learns it on his body, over twelve hours, and about the sixth hour he
understands. Guilt there is never in doubt. The traveller told the officer
privately that he was against it, would not say so before the colony, and
left by the first boat.

- *The first visit.* The bark comes in. The hunter on the bier, who answers
  questions.
- *The second.* The stoker on the crate. The accused, who has a position and
  a speaking voice, may go up the gangway and speak for him in the captain's
  office: for once he is the advocate. It goes as such things go.
- *The third.* The traveller, waiting for his luggage, a man who judged and
  would not be seen to, who asks the accused whether he knows his sentence.

### A landing in Charlottenstrasse (`98-house.docket`, ids `house.`)

Plate `landing`: a flat's door ajar, a second door kept shut, the stair going
on up, something small on one step. Spots `shut_door` `flat_door` `stair`
`step`; figures `in_doorway` `middle`. Sounds: `violin`, `leaves`, `bounce`,
`tram`.

*From The Metamorphosis.* The Samsas. The son, a commercial traveller in
cloth, kept the family; something happened to him one morning, and he has
been kept in his room since. The father, whose business failed, is now a
messenger at a bank and sleeps in his uniform. The mother sews. The sister,
who plays the violin, takes in his food and has begun to say "it". Three
lodgers have the best room and like order. A charwoman is not afraid of what
is behind the door. In the end it is found dead one morning, and the family
takes the tram out into the country, and the parents notice how the daughter
has grown.

*From The Cares of a Family Man.* On the stair lives a thing like a flat
star-shaped spool wound with odd ends of thread, with a little crossbar it
stands on. It is nimble and cannot be caught. Asked its name it says
**Odradek**; asked where it lives it says "No fixed abode" and laughs, a
laugh with no lungs behind it, like leaves. It has no purpose and so cannot
wear out.

*From Blumfeld, an Elderly Bachelor.* A bachelor on the floor above has two
small celluloid balls that bounce behind him wherever he goes in his room.

- *The first visit.* The landing. The charwoman, the shut door, the sister's
  violin through the other one. The accused is a senior clerk of a bank, and
  the father is a bank's messenger: that is all the reason he has for being
  there, and the family is afraid he has been sent.
- *The second.* The lodgers give notice on the landing. The thing on the
  step. The shut door is a door: he may listen at it. He does not see what is
  behind it. Nobody in the game does.
- *The third.* The door stands open and the room is being aired. The
  charwoman lets it be known that the thing next door need trouble nobody
  any further. The family is on the tram.

## 4. Met on the bridge

Short pieces in `96-town.docket`, each once in a game, each ending with `EXIT`.

- **The road up the hill** (`hill_road`). He may take it. It does not go to
  the Castle. This one does cost the evening: it ends in `town.late`, tired.
- **The hoarding** (`hoarding`). Bills for the variety. On the last evening
  of the year the Theatre's placard is pasted over them.
- **A policeman at the corner** (`corner`), early, with clocks that disagree.
  *From Give It Up!* The accused asks him the way. He is asked whether it is
  from him that one wants to learn the way, and is advised to give it up.
- **A messenger** (`middle`), in the middle months. *From An Imperial
  Message.* A strong man with the sign of the sun on his chest is forcing his
  way through the crowd with a message from somebody who has since died, for
  one person only. He is still, by his own account, in the inner courts. He
  will not arrive. He has not asked whom it is for.

## 5. The sixth ending: Taken On

On the last evening of the year (`seen(interim.eight)`), and only then, the
hoarding carries the placard, and the table under the placard at the variety
is manned. The Theatre takes everybody. It asks for papers and is content
with any paper: a bicycle licence will do, and does (`has(bicycle_licence)`,
if he still has it; without it he is taken on all the same, as it takes
everybody). It asks for a name and enters whatever it is given. It asks what
he was, and enters that as what he is. A train goes at midnight.

Choosing it is a door, marked by the Doorkeeper, and what it costs is said
beforehand: everything on this side of the train. It is not acquittal and it
is not escape. Kafka noted of his two young men, the one in America and the
one of the trial, that both were to be done away with at the end, the
innocent one with a gentler hand, more pushed aside than struck down. This is
the gentler hand.

- `ENDING taken_on "Taken On"`, declared in `96-town.docket`, where the scene
  is written: `theatre.begin`, entered from `fair.placard`, ends either on the
  train (`END taken_on`) or, if he turns away from the table, in `town.late`.
- The last lines are the train: two days and a night, the mountain valleys,
  the cold off the streams on his face. Then the file:

    FILE: The accused was taken on, under the name {he} gave. The file was forwarded.

## 6. What may be declared, and where

The town's files declare what they need themselves, at the top of the file
that uses it, with ids that begin with the place's name:

- characters (`inn_surveyor`, `fair_red_peter`, `quay_hunter`,
  `house_charwoman`, `town_policeman`), each with a `ROLE` and a `LOOK` in the
  vocabulary of [LOOK.md](LOOK.md);
- locations (`inn.taproom`, `fair.tent`, `quay.stage`, `house.landing`);
- private counters and flags (`inn_visits`, `quay_spoke_for_stoker`);
- at most one item and one paragraph for the Submission each
  (`ITEM fair_programme`, `IDEA fair_way_out`), and only if the visit earns it.

Nothing global is touched: no voice, meter, conduct counter or chapter. The
conduct counters may be added to where an act deserves it (`> add regard 1`).
A check uses the voices there are, at the usual difficulties.

A flag is set only if something in the same file reads it: a later visit
that remembers what he did (`inn_asked_for_surveyor`,
`quay_spoke_for_stoker`, `house_listened_at_door`). The one thing read across
files is the four counters of visits (`inn_visits`, `fair_visits`,
`quay_visits`, `house_visits`): the Theatre's clerk asks what he has seen of
the town.

## 7. How to adapt

- **Write fresh.** Every line is new English from the sense of the German.
  Quote no published translation, not even a famous sentence. If a sentence
  is famous, that is a reason to come at it from the side.
- **Take the situation, not the plot.** A visit shows one moment of the other
  story, at whatever point the month has brought it to, and leaves before it
  resolves. The accused must not become the hero of it.
- **Names.** Kafka's own may be used where he gives them: Gracchus, Odradek,
  Samsa (on the door plate), Grete, Barnabas, Klamm, Red Peter. Where he
  gives a letter or nothing, the game gives a description: the Surveyor, the
  stoker, the traveller, the rider.
- **The registers hold.** Narration in the past tense at the accused's
  shoulder; the voices say "you" and are sure of themselves; the file is flat
  and beside the point. The protagonist's words are in braces, as everywhere
  ([STORY-FORMAT.md](STORY-FORMAT.md), "The protagonist's words").
- **The voices that have most to say here.** The Window sees. The Stair
  knows the hill road and the gangway. The Doorkeeper marks the shut door,
  the receiver and the train. The Breakfast has opinions about a man who will
  not eat. The Nightshirt knows what a household thinks. The Plea wants to
  speak for the stoker. The Appointment hears "only today". The Procurist
  recognises a senior clerk's errand when it is mistaken for one. The Accused
  repeats what is said in the taproom.
- **Light, and not kind.** The town is funnier and airier than the attics.
  Nothing in it is cosy.
