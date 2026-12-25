# In the Matter of K. — how it looks and sounds

Read [DESIGN.md](DESIGN.md) first. This page is the contract between the
people who draw, the people who write, and the interface.

## The idea: a ruled pocket notebook

The whole game is one object: a small ruled notebook that is kept on K., and
that somebody has been drawing in. The transcript is its pages. The places are
sketched on its pages in ballpoint. The people are heads drawn in it.

The model is the owner's own sketchbook: portraits in ballpoint, pencil and two
coloured pencils on cream ruled paper, with blots. For the principal characters
those drawings **are** the portraits (see `portraits/README.md`). Everything
else is drawn by code, at run time, in the same hand. Nothing is drawn by an
image model and no picture files are needed for the game to run.

What the hand looks like, so that code can hold the pen the same way:

- **Paper.** Cream, faintly ruled, rounded corners. The ruling shows through
  light drawing and disappears under heavy hatching. Now and then a blot of
  orange-red, a thumb smudge, a line that ran on past where it was meant to
  stop.
- **Line.** Ballpoint. No line is straight and no curve is clean. Every outline
  is gone over two or three times, each pass a little off the last.
- **Tone is hatching.** Nothing is filled flat. Light tone is one set of
  parallel strokes, leaning the way a right hand leans; middle tone is crossed;
  dark is a mass of scribble, as for hair or a black coat. Strokes run a little
  past the edge of what they shade.
- **Two colours and no more.** Violet for the skin of faces. Red for grounds,
  auras, and whatever belongs to the Court. Lips are a dark red. All else is
  black ballpoint or graphite.
- **The halo.** Where a head stands against a hatched ground, a band of bare
  paper is left around it.
- **Heads.** Frontal or three-quarter, long-necked, heavy-browed; almond eyes
  under dark lids; a long nose with the nostrils insisted on; a closed mouth.
  They stare. They are a little like masks.
- **Bodies.** Thin and long, in long coats, hatched; small dark heads; hands
  drawn large.

Rules for the renderer: seeded, so that a drawing is the same every time; no
SVG filters; a plate is drawn once and kept; no more than about 4,000 strokes
in a plate and 1,500 in a head; nothing animates except, where wanted, hands.

## Colour

| Name | Hex | Used for |
|---|---|---|
| paper | `#E9E1CF` | every page |
| ruling | `#CFC7B4` | the ruled lines, hairlines |
| ink | `#16130F` | ballpoint; all body text |
| blue-black | `#1D2033` | a second pen, for variety in drawings |
| graphite | `#4A4640` | pencil drawings; secondary text |
| violet | `#6E63B5` | skin of faces in drawings |
| deep violet | `#3B3470` | the voices' pencil (text) |
| red | `#C8242B` | hatched grounds, the Court's colour in drawings |
| stamp red | `#A32B1E` | stamps, the file's tick, anything red that is text |
| maroon | `#5A1420` | lips |
| blot | `#D9623A` | blots and stains |
| gaslight | `#D9A441` | a lamp or a candle flame, sparingly |

Text is always ink, deep violet or stamp red on paper, all of which pass 4.5:1.
Nothing is told by colour alone: a voice has its name, a habit has its word, a
door has its strike-through and its "Not now."

**The inversion.** Ordinary places are light drawings on the page. The Court's
places are pages scribbled nearly black, with the shapes left bare and red in
the air. As the file passes each stage, one more ordinary place is drawn the
Court's way from then on (the order: the corridor at the bank, the hall of the
lodging, K.'s office, K.'s bedroom). Only the picture changes. The sheet the
player reads stays paper for the whole game.

## Type

No fonts are downloaded.

- Narration and speech: `"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", "Noto Serif", "DejaVu Serif", Georgia, serif`.
- The file, checks, forms: `"Courier Prime", "Courier New", Courier, "Nimbus Mono PS", "Liberation Mono", "DejaVu Sans Mono", monospace`.
- Speaker names, headings, tabs: `"Franklin Gothic Medium", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif`, small capitals, lightly letter-spaced. Names must not wrap: size them to fit.
- Voices: the serif, italic, deep violet.

## The sheet

One continuous ruled page that grows downward.

- **Narration** is plain text.
- **A character's line** has the name above it in small capitals and, when the
  character has a portrait, a small card of it at the left (56 px wide on a
  phone). Tapping the card shows it large. No dash, no quotation marks.
- **K.'s own words** (the choice just picked) are set under "K.", with his own
  card at the left as a character's line has (on a phone it is the one place
  on the sheet where his portrait is); a thing he did is in italic.
- **A voice** is a pencil note: deep violet italic, set in from the left behind
  a violet rule, with the voice's name in small capitals and its group's mark.
  On a wide screen it sits in the left margin beside the line it follows; if
  that proves fragile, indent it in the column as on a phone.
- **A file line** is typed (the monospace), with a red tick in the margin and
  the word FILE. It is the only typed thing on the page.
- **A check** is a strip of typed form: `APPLICATION` or `HEARING`, the voice,
  the difficulty's name, then the two dice (K.'s is a pen-drawn square of paper
  with ink pips; the Court's is a square scribbled black with paper pips), the
  two totals, and a stamp struck at a slight angle in uneven red: GRANTED,
  REFUSED or ADJOURNED. The slips (modifiers) are listed under it with their
  reasons.
- **A coincidence** is one sentence in graphite italic, with a small blot.
- **Small notices** (Breath, Standing, a thing pocketed, a paragraph for the
  Submission, a habit grown) are short graphite lines at the right.

**Pace.** By default text arrives a line at a time and waits for a tap, a click
on Continue, or Space/Enter. A setting shows everything up to the next choice
at once. The newest line is always scrolled into view.

**Choices** come at the end of the page, never pinned over it, as numbered
paragraphs: §1, §2 … On a keyboard the number keys pick them.

- A habit choice carries its word in a small pencilled box (RANK, HELPER,
  HASTE, ORATION, AS REQUIRED) and is listed first.
- A check carries one typed line under it: kind, voice, difficulty name, chance.
  A chance of exactly nothing reads "nil (0%)". A locked Application is shown
  in graphite with "adjourned".
- A door is printed in full-contrast ink, **struck through**, followed by
  *Not now.* in the Doorkeeper's violet. It is a normal button.

## Layout

**Phone, upright** (design for 360 px wide first).

- A thin top bar: the month and chapter; Breath and Standing as six pips each,
  with their names; the file's spine with its leaf count.
- The picture, full width (5:3). When the page is scrolled it folds down to a
  64 px strip that can be tapped open again. While K. is looking around a
  place it stays open, with numbered marks on the things that can be examined,
  and the same things listed below as §-paragraphs.
- The sheet.
- A bottom strip of four tabs: **Sheet**, **File**, **Submission**,
  **Calendar**. Nothing interactive on the right edge.

**Wide screens** (900 px and up): three columns. Left, a margin for the
voices' notes. Centre, the sheet (no wider than about 62 characters). Right,
the picture, the card of whoever is speaking (tucked under a black elastic
strap, as cards are kept in a pencil case), the meters and the file's spine.
The four tabs sit above the sheet.

**File tab.** The stage of the proceedings and the leaf count; the voices in
their three groups with their ratings as pips, and a point to place when there
is one; the three accounts of conduct as facing columns of small stamps, never
numbers; the four habit tallies; doors offered and tried; and every leaf of
the file so far, typed.

**Submission tab.** The document. Inked paragraphs are typed; pencilled ones
are in violet italic with what they are costing; ideas not yet taken up are
slips at the foot with *Take up* (when one of the three pencil places is
free). A line says how much remains to be written, which halves and never
reaches nothing.

**Calendar tab.** Twelve leaves, the ones gone torn off. What K. has to see
to. What is in his pockets.

**Cover.** The notebook shut: *In the Matter of K.*, the standing figure, and
*Begin*, *Resume*, *Archive* (endings reached, the empty frame, the legends),
*Settings*.

**Chapter card.** A calendar leaf tears off; the chapter's name and date line.

**The end.** The last picture, then the Reading: the file typed out leaf by
leaf, then the three accounts, then *Close the file*.

**Settings.** Text size (four steps), pace, sound and its volume, less motion,
export and import of a save as text, and *Actual acquittal: destroy the file*
(erases everything saved; asks twice).

**Access.** Everything works from the keyboard. The sheet is a live region
read in order. Every picture has its place's description as text. Stamps and
dice do not move when less motion is asked for, by the setting or by the
system.

## Portraits

A portrait is a card, three wide by four high.

- If `portraits/<character id>.jpg` exists it is the portrait.
- Otherwise the head is drawn by code from the character's `LOOK`.
- K. has the standing thin man of the cover; without that drawing he is a
  hatched bust with no face. He is the only one without a face.
- The protagonist is whoever the player made, and has a face: see "The
  protagonist's portrait" below.
- Voices have no portraits. Each group has a small mark drawn in pen: the Bank
  a ruled square, the Lodging a key, the Attic a gable.

**The words a `LOOK` may use** (`key=value`, separated by spaces; all optional):

| Key | Values |
|---|---|
| `build` | `slight` `medium` `stout` `tall` `bent` `small` |
| `age` | `young` `middle` `old` |
| `turn` | `front` `three_quarter` `profile` |
| `hair` | `bald` `cropped` `short` `scribble` `long` `bun` `parted` `curls` `tousled` `bob` `plait` `quiff` |
| `face` | `clean` `stubble` `moustache` `goatee` `full_beard` `long_beard` `whiskers` |
| `head` | `bare` `bowler` `top_hat` `cap` `peaked_cap` `panama` `shawl` `kerchief` `hood` `coif` |
| `dress` | `nightshirt` `suit` `travelling_suit` `frock_coat` `overcoat` `uniform` `dress` `apron` `blouse` `robe` `cassock` `leather` `smock` `dressing_gown` `rags` `jumper` `tunic` `shirt` |
| `prop` | `none` `cane` `notebook` `candle` `rod` `briefcase` `hat` `book` `lamp` `stocking` `tub` `handbag` `snuffbox` `papers` `crayon` `cigar` `tray` |
| `pose` | `standing` `sitting` `bowed` `kneeling` `leaning` `arms_out` `carrying` `lying` |
| `skin` | `paper` `violet` `blue` `graphite` `red` |
| `ground` | `none` `hatch` `red` `flames` `violet` |
| `medium` | `pen` `pencil` `colour` `red` |
| `eyes` | `plain` `staring` `hollow` `shadowed` |
| `extra` | `none` `spectacles` `earring` `stripes` |

People who belong to the Court are drawn with red in the ground.

Some of these want a word. `curls` are close curls, `tousled` a mop with locks
down on the brow, `bob` hair cut level with the jaw and parted, `plait` hair
drawn back into one plait over the shoulder, `quiff` the front hair swept up.
A `coif` is a close netted cap with a strap under the chin and two cords. A
`tunic` has a collar standing to the jaw and a row of studs; a `shirt` has no
collar and laces at the throat. `skin=red` is a red pencil over the brow and
the eyes that dies away toward the mouth. `medium=red` is the whole drawing in
red ballpoint. `eyes=staring` leaves white all round a ringed iris,
`eyes=hollow` blacks the sockets in, `eyes=shadowed` lays a band of shadow from
temple to temple. `extra=stripes` is red drawn down the brow and the cheeks.

### The protagonist's portrait

The player makes the protagonist, and the card is made from what they chose:
an `Appearance`, which is a face word, perhaps the id of a drawing, and a look.

- **Faces.** A drawing whose id begins `face_` (`portraits/face_01.jpg`,
  `face_02` and so on) is a face the player may take as it is. `faces()` lists
  those ids in ascending order; without drawings it is empty.
- **`self(appearance)`** gives the card. If `appearance.drawing` is one of
  `faces()`, the card is that drawing. Otherwise the head is drawn by code from
  `appearance.look`, with a face, and `appearance.face` settles everything the
  look does not: see "What a face word decides" below. The same word is always
  the same face; two words are two faces. The cast is not drawn this way: their
  heads keep the settled features they always had, and K.'s own card stays
  faceless.
- **What a face word decides.** `featuresOf(word)` in `src/art/head.ts` deals
  some forty measures from the word alone, each within the range
  `FEATURE_RANGE` gives it:
  - the head: one of eight shapes (oval, long, round, square, heart,
    heavy-jawed, gaunt, lantern) and then its breadth at the crown, the cheek,
    the jaw and the chin, the height of the forehead, the length of the face
    and of the chin, the hairline;
  - the eyes: size, spacing, tilt, how heavy the lid, the bags under them, the
    shadow of the socket;
  - the brows: weight, arch, tilt, height, length, and whether they meet;
  - the nose: breadth, length, bend (snub to hooked), how far it stands out;
  - the mouth: fullness of the lips, width, the turn of the corners;
  - the ears, the neck, how the head is carried, how much of the face is in
    shade, hollow cheeks, and whether the face is one of the soft ones
    (lashes, no shadow under the lip) or one of the hard ones.

  The measures are dealt independently of one another and of the pronouns the
  player chose: no face is a man's face or a woman's. Variety of shape is a
  warp of the head's own space, so hair, hats, beards, spectacles and ears
  follow the skull by construction. Age lines still come from the look's
  `age`. The office's faces are the words `1` to `192`, sixteen to a sheet,
  and on any one sheet every measure is dealt from a shuffled pack, so that
  the sixteen are spread over the whole of each range and no two are alike.
  Other words (a name, say) are dealt by plain seeded draws. If the number of
  heads on a sheet ever changes, `SHEET` in `head.ts` changes with it.
- **The wardrobe.** `wardrobe()` is what a creation form asks, in order, with a
  name for each question and each answer. It is a selection from the table
  above: nothing that is carried and no pose, and not the dress that belongs
  to somebody's office (the robe, the cassock, the uniform, the leather, the
  nightshirt and the dressing gown). A look may still use every word of the
  table; the wardrobe is only what the form offers.

| The form asks | Key | Answers, in order |
|---|---|---|
| Hair | `hair` | Short (`short`) · Cropped (`cropped`) · Parted and combed (`parted`) · Swept up in front (`quiff`) · Tousled, over the brow (`tousled`) · Close curls (`curls`) · Wild (`scribble`) · Bobbed to the jaw (`bob`) · Long, with a fringe (`long`) · In a plait (`plait`) · In a bun (`bun`) · Bald (`bald`) |
| Beard | `face` | None (`clean`) · Stubble (`stubble`) · Moustache (`moustache`) · Goatee (`goatee`) · Full beard (`full_beard`) · Long beard (`long_beard`) · Side whiskers (`whiskers`) |
| On the head | `head` | Nothing (`bare`) · Bowler (`bowler`) · Top hat (`top_hat`) · Soft cap (`cap`) · Peaked cap (`peaked_cap`) · Panama (`panama`) · Kerchief (`kerchief`) · Shawl (`shawl`) · Hood (`hood`) · Close cap, strapped under the chin (`coif`) |
| Eyes | `eyes` | As they come (`plain`) · Staring (`staring`) · Hollow (`hollow`) · In shadow (`shadowed`) |
| Something more | `extra` | Nothing (`none`) · Spectacles (`spectacles`) · An earring (`earring`) · Red stripes (`stripes`) |
| Dress | `dress` | Suit and tie (`suit`) · Frock coat (`frock_coat`) · Overcoat (`overcoat`) · Travelling suit (`travelling_suit`) · Collarless shirt (`shirt`) · Jumper (`jumper`) · High-collared tunic (`tunic`) · Blouse (`blouse`) · Dress (`dress`) · Dress and apron (`apron`) · Smock (`smock`) · Rags (`rags`) |
| Age | `age` | Young (`young`) · Middle-aged (`middle`) · Old (`old`) |
| Build | `build` | Slight (`slight`) · Medium (`medium`) · Stout (`stout`) · Tall (`tall`) · Small (`small`) · Bent (`bent`) |
| Turn of the head | `turn` | Full face (`front`) · Three-quarter (`three_quarter`) · Profile (`profile`) |
| Wash on the skin | `skin` | None (`paper`) · Violet (`violet`) · Blue-black (`blue`) · Graphite (`graphite`) · Red, over the brow (`red`) |
| Ground behind | `ground` | None (`none`) · Hatched (`hatch`) · Red (`red`) · Violet (`violet`) · Red flames (`flames`) |
| Drawn in | `medium` | Ballpoint (`pen`) · Red ballpoint (`red`) · Pencil (`pencil`) · Ballpoint and coloured pencil (`colour`) |

`node scripts/art-preview.ts --self` draws sheets of protagonists to look at,
and `--faces` only the sheets that show the range of faces: a sheet of sixteen
at the size the form shows them, every measure at its least and its most, and
the unlikeliest heads under every hair, hat and beard.

## The pictures

A picture ("plate") is a page of the notebook, 1000 units wide by 600 high,
with a room sketched on it: one room, one door, one window, one light. Light is
bare paper. At most four figures stand in a plate; a crowd is a hatched mass
with a few heads.

A plate has **anchors**: named places in it. The script puts things to examine
and people to speak to at anchors, so these names are fixed. Anchors for
standing people are given last in each list.

| Plate | What is on the page | Anchors |
|---|---|---|
| `cover` | The notebook's cover | (none) |
| `bedroom` | K.'s room in the morning: the bed, a washstand with an apple on it, a wardrobe, a desk; a window with the house opposite and somebody at a window there; the door | `bed` `washstand` `wardrobe` `desk` `window` `door` `chair` · `by_door` `middle` |
| `bedroom_night` | The same room by lamplight | as `bedroom` |
| `parlour` | Frau Grubach's living room: too much furniture, a small table at the open window, photographs, a door each side | `table` `window` `sofa` `cabinet` `door_bedroom` `door_hall` · `at_table` `by_window` `middle` |
| `burstner` | Fräulein Bürstner's room: a night table pulled into the middle, the bed, photographs pinned on a mat, a white blouse on the window latch | `nighttable` `bed` `photographs` `window` `door` · `behind_table` `by_photographs` `middle` |
| `hall` | The lodging's hall: five doors and a coat stand | `door_k` `door_burstner` `door_parlour` `door_dining` `front_door` `coatstand` · `middle` |
| `dining_room` | A long narrow room, the table laid for Sunday, one window at the far end | `table` `window` `door` · `near_end` `far_end` |
| `office` | K.'s office: a big desk with two telephones, a great window over the square, a door to the anteroom and one to the Deputy Director | `desk` `telephones` `drawer` `window` `door_anteroom` `door_deputy` `visitor_chair` · `at_desk` `by_window` `middle` |
| `corridor` | The bank's corridor in the evening: doors, one with light under it, a window on the courtyard, two clerks at a copying press under a bulb, the stair head | `lumber_door` `window` `clerks` `stairs` · `middle` |
| `lumber_room` | Court. Old forms, empty ink bottles, a candle on a shelf, a ceiling too low to stand under | `shelf` `candle` `forms` `threshold` · `left` `centre` `right` |
| `street` | The suburb on a Sunday: tall tenements, windows full of people and bedding, a fruit barrow, a gateway | `gateway` `barrow` `windows` `shop_steps` · `middle` |
| `stairwell` | A tenement stair: flights turning, children on the steps, doors standing open | `stairs_up` `stairs_down` `door_left` `door_right` `children` · `landing` |
| `usher_room` | The room before the hall: a washtub, a wall clock, the door into the hall, and by the landing door a narrow wooden stair with a note pinned beside it | `tub` `clock` `door_hall` `door_landing` `attic_stair` `note` · `middle` |
| `assembly` | Court. The hearing: a room packed to the walls in two halves, a gallery under the ceiling where people stoop, a low platform with a small table | `platform` `table` `aisle` `left_half` `right_half` `gallery` `door` · `at_table` `behind_table` `on_platform` |
| `assembly_empty` | The same room a week later, empty: the table, some books on it, the platform's step, a window | `platform` `table` `books` `step` `window` `door` · `by_window` `middle` |
| `offices` | Court. The attic corridor: benches down both sides, lattice partitions, rafters, washing, a hatch in the roof | `bench_left` `bench_right` `lattice` `opening` `hatch` `exit_door` · `near` `middle` `far` |
| `sickroom` | Court. The advocate's bedroom: a big bed in the corner, one candle, a small table in the darkest corner | `bed` `candle` `corner_table` `door` · `in_bed` `at_bedside` `in_corner` `by_door` |
| `study` | The advocate's study by moonlight: three tall windows, a heavy desk, a carved chest, a large portrait of a judge on a throne | `portrait` `desk` `chest` `windows` `carpet` `door` · `on_chest` `middle` |
| `kitchen` | The advocate's kitchen: an enormous stove, one small lamp, an armchair, a little door | `stove` `lamp` `armchair` `maid_door` `door` · `at_stove` `in_armchair` `middle` |
| `maids_room` | Court. No window: a narrow bed, a niche with a candle, ink and papers | `bed` `niche` `door` · `on_bed` |
| `painter_stair` | A narrow stair without a turn, ending at a plank door with TITORELLI on it in red; girls on the steps | `door` `stair` `girls` `window` · `landing` |
| `studio` | Court. The painter's attic: all wood, a bed against a second small door, an easel with a shirt over it, an iron stove, a pane that does not open | `easel` `bed` `back_door` `window` `stove` `door` `under_bed` · `on_chair` `on_bed` `middle` |
| `nave` | Court. The cathedral: pillars, a tall candle on one, a far triangle of candles on the altar, benches, the great pulpit | `bench` `altar` `great_pulpit` `side_chapel` `pillar_candle` `doors` · `sexton` `middle` |
| `altarpiece` | Court. A circle of pocket-lamp light on a painting: a knight in armour leaning on his sword | `knight` `picture` `balustrade` |
| `side_pulpit` | Court. A small bare pulpit with its lamp and a vault too low to stand under; somebody below | `pulpit` `lamp` `stair` · `in_pulpit` `below` |
| `square` | An empty square at night; a short flight of steps comes up out of a lane | `steps` `lamp` · `middle` `far` |
| `bridge` | A bridge by moonlight; the river parts round an island of trees | `railing` `island` · `middle` `far_end` |
| `quarry` | A small quarry: the cut wall, one loose stone, and beside it a house with a window on its top floor | `stone` `wall` `house` `window` · `left` `right` `at_stone` |
| `calendar` | A tear-off calendar on a wall, and under it a desk with two columns of entries | `leaf` `columns` |
| `desk` | A desk at night: a lamp, and the pages of the Submission | `pages` `lamp` · `at_desk` |
| `tavern` | The regulars' table: a long table, hats on hooks, smoke | `table` `hooks` `door` · `head_of_table` |
| `mother` | A room in a small town: a window, a chair, an old woman who does not see well | `chair` `window` `door` · `in_chair` `middle` |
| `dream` | A churchyard: a fresh mound, two men holding a stone, an artist with a pencil | `mound` `stone` · `artist` |
| `streets` | The town towards evening, from the head of the bridge: roofs going down to the river, an inn with a lamp, the lights of a fair on the meadow, masts at the quay, and over it all a hill with the Castle on it, half in mist | `inn` `fair` `quay` `hill_road` `hoarding` `house_door` · `middle` `corner` |
| `inn` | The taproom of the Bridge Inn: a long table, benches along the wall, a stove, and a telephone on a desk by the counter | `table` `telephone` `stove` `counter` `door` · `at_table` `on_bench` `middle` |
| `fair` | The variety on the meadow: a ring under canvas with a gallery over it, a cage with straw in the passage, a table under a placard | `ring` `gallery` `cage` `placard` · `in_ring` `in_cage` `at_table` `middle` |
| `quay` | The landing stage at dusk: a bark with a bier on its deck, a steamer with the gangway down, a crate, and the Castle hill across the water | `bark` `steamer` `crate` `steps` · `on_bier` `at_gangway` `by_crate` `middle` |
| `landing` | A landing in a tenement: a flat's door ajar, a second door kept shut, the stair going on up, something small on one step | `shut_door` `flat_door` `stair` `step` · `in_doorway` `middle` |

As Breath falls in a Court plate the hatching thickens and the ceiling comes
down (the interface passes the art a number from 0 to 1).

## Sound

Everything is synthesised in the browser. It is off until the first tap, it
has a mute, it stops when the page is hidden, and nothing is ever told by
sound alone. Phone speakers do not reproduce much below 150 Hz: every sound
must have audible upper partials.

**Room tone** is chosen from the plate. Lodging: a quiet room, and through the
wall, now and then, four notes on a muffled upright piano. Bank: a clock, far
typewriters. Tenement: a Sunday street, voices, a worn gramophone. Court
plates: close, warm air, low-passed, with a slow pulse that comes up as Breath
goes down, so that Breath is heard before it is seen. Advocate: a gas flame
hissing. Cathedral: a large stone hush, and a harmonium of detuned reeds. The
last night: almost nothing.

**Named sounds** the script may ask for with `> sound`:

`knock` `bell` `door` `door_slam` `laugh` `spoon` `footsteps` `stairs` `crowd`
`applause` `shriek` `gramophone` `telephone` `tram` `plate` `whip` `match`
`rain` `harmonium` `piano` `clock` `window` `faint` `fair_organ` `ship_horn`
`castle_hum` `leaves` `train` `violin` `bounce`

and those the interface plays itself: `type` (a typewriter key, for file
lines only), `pencil` (a voice's note), `page` (a calendar leaf), `stamp`,
`dice`.

The four notes on the piano are heard in the first chapter and again at the
quarry.
