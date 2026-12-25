# In the Matter of K.

A role-playing game of inner voices, dice and proceedings, after Franz Kafka's
*The Trial*. One morning somebody is arrested without having done anything
wrong, and is left at liberty. The year that follows is the game.

It is played by reading and choosing. There is no combat. Twelve voices in the
accused's head argue over every decision, some of them can be put to the test
against the Court's die, and the Court keeps a file of everything that is done.
The game runs in a browser from static files: no server, no account, no
network, no runtime dependencies.

The accused is the player's own. A new game begins with a form in three
leaves: who they are (a forename, the one letter the form has room for, how
they are addressed, and whether the file says he, she or they), how they are
drawn, and their disposition (points placed on the three groups of voices, and
one voice singled out). The script is written about Josef K. and printed about
whoever was made. How to play is in [docs/PLAYING.md](docs/PLAYING.md).

The city of the case is also the city of Kafka's other stories. On a free
evening the accused can walk out into it: an inn by a bridge where a land
surveyor is waiting, a variety on a meadow, a quay, a landing in a tenement
with one door kept shut. There are six endings, and one of them is there.

This folder is self-contained. It shares nothing with the other game in this
repository.

## Running it

Node 22.18 or later.

```
npm install
npm run dev        # builds, serves on a local port and rebuilds on change
npm run build      # the release build, in dist/
```

`node scripts/single-file.ts out.html` writes the whole game as one HTML file.

## Checking it

```
npm run typecheck                      # TypeScript, the whole folder
npm run lint-story -- --strict         # the script: syntax, names, reachability
npm test                               # unit tests
node scripts/playtest.ts --runs 60     # automatic play-throughs
npm run e2e                            # the game in a real browser (Chromium)
```

The play-through bots play as the story's own protagonist, as a "she" and as a
"they", with ready-made and random dispositions, and fail on any error, any
dead end, and any brace left in a text.

A game played at random nearly always ends the same way, so every other
ending also has a guided route (`scripts/routes.ts`: the choices that lead to
it, named by their labels), which the playtest plays first. The same file has
tours: guided games that are after no ending and spend every evening they can
in one place of the town, so that the later evenings there are played at all.
`npm run playtest` is the strict one: it fails if any ending, place or scene
is never reached. `node scripts/routes.ts` plays the routes and tours alone.

`npm run check` runs all of it.

## What is where

| Folder | Holds |
|---|---|
| `story/` | The script: every line of the game, in `.docket` files |
| `src/story/` | The compiler and checker that turn the script into data |
| `src/engine/` | The rules: voices, checks, meters, the file, saves, the bots |
| `src/art/` | Everything drawn: plates, heads, figures, the cover, all by code |
| `src/audio/` | Sound, synthesised in the browser |
| `src/ui/` | The interface: cover, form, notebook, panels, settings |
| `src/contracts.ts` | The types every part agrees on |
| `scripts/` | Build, checker, playtest, previews |
| `e2e/` | Browser tests |
| `docs/` | The design and the rules for writing |
| `portraits/` | The owner's sketchbook drawings, when present (see below) |

## The documents

- [docs/DESIGN.md](docs/DESIGN.md): what the game is and how its systems work.
- [docs/STORY-FORMAT.md](docs/STORY-FORMAT.md): how the script is written.
- [docs/STYLE.md](docs/STYLE.md): the one hand all the text is written in.
- [docs/NARRATIVE.md](docs/NARRATIVE.md): the story chapter by chapter.
- [docs/WORLD.md](docs/WORLD.md): the town of the free evenings, place by place.
- [docs/SOURCE.md](docs/SOURCE.md): the novel, digested for consistency.
- [docs/LOOK.md](docs/LOOK.md): how everything is drawn.
- [docs/PLAYING.md](docs/PLAYING.md): how to play.

## The drawings

The game's manner of drawing follows the owner's sketchbook: ballpoint on
ruled paper. The drawings themselves are not in this repository. A build made
where `portraits/*.jpg` exist uses them for the cast and offers the drawn
heads as faces for the accused; a build made without them, like the public
one, draws every head by code. See [portraits/README.md](portraits/README.md).

## What it is not

Nothing here is taken from any other game: the rules, the names of the voices,
the interface and every line of text were made for this one. No published
translation of Kafka is quoted. The novel is in the public domain; the script
is written fresh from the sense of the German.
