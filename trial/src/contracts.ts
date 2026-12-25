// The seams between the game's parts.
//
//   story/   reads the script files (story/*.docket) and compiles them into the
//            Story below. Knows nothing about play.
//   engine/  plays a Story: holds the GameState, runs nodes, rolls checks,
//            matures ideas, saves and loads. Knows nothing about the screen.
//   art/     draws places, figures and portraits as SVG text. Pure functions.
//   audio/   synthesises every sound at run time.
//   ui/      the interface. Talks to the engine through Engine, to the art
//            through Art and to the sound through AudioEngine, and never
//            reaches into their files.
//   main.ts  wires them together.
//
// The script format itself is described in docs/STORY-FORMAT.md. This file is
// what that format compiles to and what everything else may rely on.

/** Lowercase identifier: letters, digits, underscore. Nodes and locations use two parts joined by a dot. */
export type Id = string;

// ================================================================ the compiled story

/** A condition, already parsed. Flags are true when set; numbers are true when above zero. */
export type Expr =
  | { readonly k: 'flag'; readonly id: Id }
  | { readonly k: 'num'; readonly v: number }
  /**
   * The current value of a voice (effective rating), a meter or a counter, or
   * one of the numbers the engine keeps by itself (`special`):
   *   leaves         how many leaves the file has
   *   stage          the stage of the proceedings, 1 to 5 (one for every Rules.leavesPerStage leaves)
   *   doors_tried    "not now" options taken
   *   doors_untried  "not now" options that were offered and never taken
   *   month          the month of the trial the current chapter falls in (0 before the first chapter)
   *   inked          how many paragraphs of the Submission have been fair-copied
   */
  | { readonly k: 'var'; readonly kind: 'voice' | 'meter' | 'counter' | 'special'; readonly id: Id }
  | { readonly k: 'not'; readonly e: Expr }
  | { readonly k: 'and'; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'or'; readonly a: Expr; readonly b: Expr }
  | { readonly k: 'cmp'; readonly op: '<' | '<=' | '>' | '>=' | '==' | '!='; readonly a: Expr; readonly b: Expr }
  /**
   * seen(node)     the node has been entered at least once
   * has(item)      the item is being carried
   * idea(id)       that paragraph of the Submission has been fair-copied in ink
   * mulling(id)    that paragraph is in pencil now
   * task(id)       the task is open
   * done(id)       the task has been completed
   */
  | { readonly k: 'call'; readonly fn: 'seen' | 'has' | 'idea' | 'mulling' | 'task' | 'done'; readonly arg: Id };

/** Something a script line does to the game. One per `> ...` line. */
export type Effect =
  | { readonly fx: 'set'; readonly flag: Id }
  | { readonly fx: 'unset'; readonly flag: Id }
  /** Adds n (which may be negative) to a counter. Counters never go below zero. */
  | { readonly fx: 'add'; readonly counter: Id; readonly n: number }
  /** Lowers a meter by n (n is positive). At zero the meter's ZERO node interrupts, if it has one. */
  | { readonly fx: 'hurt'; readonly meter: Id; readonly n: number }
  /** Raises a meter by n, never above its maximum. */
  | { readonly fx: 'heal'; readonly meter: Id; readonly n: number }
  /** Gives the player n points to place on voices. */
  | { readonly fx: 'point'; readonly n: number }
  | { readonly fx: 'give'; readonly item: Id }
  | { readonly fx: 'take'; readonly item: Id }
  /** Makes an idea available to take up. No effect if it was already offered, taken up or held. */
  | { readonly fx: 'offer'; readonly idea: Id }
  | { readonly fx: 'task'; readonly task: Id }
  | { readonly fx: 'done'; readonly task: Id }
  /** Permanently changes a voice's base rating by n. */
  | { readonly fx: 'raise'; readonly voice: Id; readonly n: number }
  /** Changes where K. is, without ending the conversation. */
  | { readonly fx: 'move'; readonly location: Id }
  /** Begins a chapter: title card and new date. Every chapter after the first also brings Rules.pointsPerChapter points. */
  | { readonly fx: 'chapter'; readonly chapter: Id }
  /** An evening at the desk: every paragraph in pencil is fair-copied in ink (endless ones excepted). */
  | { readonly fx: 'faircopy' }
  | { readonly fx: 'sound'; readonly cue: Id };

/**
 * One conditional bonus or penalty on a check, shown to the player with its reason.
 * A slip the script writes with no condition (`MOD +2 "He is a superior here"`)
 * has one that always holds: `{ k: 'num', v: 1 }`.
 */
export interface CheckMod {
  readonly n: number;
  readonly cond: Expr;
  readonly reason: string;
}

/**
 * A dice check. K. rolls one die and the Court rolls one. K. passes when
 *
 *     rating + modifiers + K.'s die  >=  difficulty + the Court's die
 *
 * Nothing passes or fails automatically, so a chance can be 0 or 1 exactly.
 */
export interface CheckDef {
  /** Stable name for this check: `<node id>#c<n>`, counting the node's checks (CHECK options and ROLLs together) from 1. */
  readonly key: string;
  readonly voice: Id;
  readonly difficulty: number;
  /** What is being attempted, as shown on the stamp. For a chosen check this is the option's label. */
  readonly title: string;
  readonly mods: readonly CheckMod[];
}

/** One entry of a CHOICE. `to`, `pass` and `fail` are indexes into the node's ops. */
export interface OptionDef {
  /** Stable name: `<node id>#o<n>`, counting the node's options from 1. Saves refer to options by this. */
  readonly key: string;
  readonly label: string;
  /** False when K. says the label aloud (written in quotes), true when it is something he does (written in square brackets). */
  readonly action: boolean;
  /** The option is offered only while this holds. */
  readonly cond?: Expr;
  /** The option disappears once it has been picked. */
  readonly once: boolean;
  /**
   * A door: the Doorkeeper marks the option "not now" and it is shown greyed,
   * but it can be picked like any other. The game counts the doors that were
   * offered and never tried.
   */
  readonly door: boolean;
  /** A counter that goes up by one when the option is picked; its name is shown on the option as a tag (K.'s habits). */
  readonly tag?: Id;
  /** Plain options: where its body starts. */
  readonly to?: number;
  /** Check options: the check, whether it is final (one attempt ever), and where each outcome's body starts. */
  readonly check?: CheckDef;
  readonly final?: boolean;
  readonly pass?: number;
  readonly fail?: number;
}

/** Who a line belongs to. */
export type Speaker =
  | { readonly kind: 'narrator' }
  /** The protagonist speaking outside a choice. */
  | { readonly kind: 'k' }
  | { readonly kind: 'character'; readonly id: Id }
  | { readonly kind: 'voice'; readonly id: Id }
  /** The Court's file noting something down. Every such line also adds a leaf to the file. */
  | { readonly kind: 'file' };

/**
 * A node's body, flattened into a list of ops with jumps. The engine's place
 * in the story is always (node id, index of the next op), which is what makes
 * saving and resuming simple.
 */
export type Op =
  /**
   * A line of text. With a gate, the line is shown only when the voice's rating
   * is at least `threshold` (or, when `below` is true, only when it is lower).
   */
  | { readonly op: 'line'; readonly who: Speaker; readonly text: string; readonly gate?: { readonly voice: Id; readonly threshold: number; readonly below: boolean } }
  | { readonly op: 'fx'; readonly fx: Effect }
  /** Jump to `to` when the condition is false; otherwise carry on with the next op. */
  | { readonly op: 'jf'; readonly cond: Expr; readonly to: number }
  | { readonly op: 'jmp'; readonly to: number }
  /**
   * Offer the options that are currently available and wait for the player.
   * When none is available, carry on at `next` (the first op after the CHOICE
   * block). LOOP inside an option compiles to a jmp back to this op.
   */
  | { readonly op: 'choice'; readonly options: readonly OptionDef[]; readonly next: number }
  /** A check the player did not choose: rolled as soon as it is reached, every time. */
  | { readonly op: 'roll'; readonly check: CheckDef; readonly pass: number; readonly fail: number }
  | { readonly op: 'goto'; readonly node: Id }
  /** Leave the conversation and return to looking around the current location. */
  | { readonly op: 'exit' }
  /** Resume whatever an interrupt (a meter reaching zero) cut into. With nothing to resume, behaves as exit. */
  | { readonly op: 'return' }
  | { readonly op: 'end'; readonly ending: Id };

export interface SourceRef {
  readonly file: string;
  readonly line: number;
}

export interface NodeDef {
  readonly id: Id;
  readonly ops: readonly Op[];
  readonly source: SourceRef;
}

export interface GroupDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
}

export interface VoiceDef {
  readonly id: Id;
  readonly name: string;
  readonly group: Id;
  readonly about: string;
  /** Points cannot be spent on a locked voice and habit does not raise it; it changes only through the story. */
  readonly locked: boolean;
  /** An unrolled voice only ever speaks: no check may use it. */
  readonly unrolled: boolean;
  /** A meter this voice can never be rated above: its effective rating is at most the meter's current value. */
  readonly cap?: Id;
  /**
   * A voice that grows by itself: its rating gains one for every `per` of the
   * named number (a counter, or one of the specials listed under Expr).
   */
  readonly grows?: { readonly kind: 'counter' | 'special'; readonly id: Id; readonly per: number };
}

export interface MeterDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /** Maximum = base + the effective rating of `voice` (when given) + the score of `group` (when given) + modifiers from ideas and items; never below 1. */
  readonly base: number;
  readonly voice?: Id;
  /** A group of voices whose score in the game in progress (GameState.scores, 0 when the game has none) is added to the maximum. */
  readonly group?: Id;
  /** Node that interrupts when the meter reaches zero. */
  readonly zero?: Id;
}

export interface CounterDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /**
   * 'conduct' counters are the accounts the game keeps of how K. behaves,
   * shown in the file as columns. 'habit' counters are K.'s habits: an option
   * tagged with one shows its name, and picking it adds one. 'purse' counters
   * are shown at all times. 'hidden' counters are bookkeeping for the script.
   */
  readonly kind: 'conduct' | 'habit' | 'purse' | 'hidden';
  /** Another counter that gains whatever this one gains (a habit feeding an account of conduct). */
  readonly feeds?: Id;
}

/** A change an idea or an item makes for as long as it applies. */
export type Modifier =
  | { readonly m: 'voice'; readonly id: Id; readonly n: number }
  /** Changes the meter's maximum. */
  | { readonly m: 'meter'; readonly id: Id; readonly n: number }
  /** The flag reads as set for as long as the modifier applies (it is not stored). */
  | { readonly m: 'flag'; readonly id: Id };

export interface ItemDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /** Applies for as long as the item is carried. */
  readonly bonus: readonly Modifier[];
  /** When present the item can be used from the file: these effects happen and one of it is used up. */
  readonly use?: readonly Effect[];
}

/**
 * An idea is a paragraph of K.'s Submission. Offered, it can be taken up in
 * pencil (Rules.pencilSlots at once); a 'faircopy' effect then writes it out
 * in ink, for good.
 */
export interface IdeaDef {
  readonly id: Id;
  readonly name: string;
  /** Shown when the idea is offered and while it is in pencil. */
  readonly prompt: string;
  /** An endless idea can be pencilled but is never fair-copied: only its `during` ever applies. */
  readonly endless: boolean;
  /** Applies while the paragraph is in pencil. */
  readonly during: readonly Modifier[];
  /** Shown when it is fair-copied. */
  readonly result: string;
  /** Applies from the moment it is fair-copied, for good. */
  readonly after: readonly Modifier[];
  /** What the file notes when it is fair-copied (a leaf). Optional. */
  readonly entry?: string;
}

/**
 * How a person looks, as key=value pairs the art understands. The art module
 * publishes the keys and values it accepts (Art.lookVocabulary) and ignores
 * anything else, so a character with an empty look still draws.
 */
export type Look = Readonly<Record<string, string>>;

export interface CharacterDef {
  readonly id: Id;
  readonly name: string;
  /** A few words under the name: "Warder", "Your landlady". */
  readonly role: string;
  readonly look: Look;
}

export interface TaskDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
}

export interface EndingDef {
  readonly id: Id;
  readonly name: string;
  /** One or two sentences for the list of endings reached. Must not spoil how it is reached. */
  readonly about: string;
}

export interface ChapterDef {
  readonly id: Id;
  readonly name: string;
  /** Position in the story, from 1. */
  readonly number: number;
  /** The date line on the title card: "The morning of your thirtieth birthday". */
  readonly date: string;
  /** Month of the year-long trial the chapter falls in, 1 to 12. */
  readonly month: number;
}

/** A ready-made starting character. */
export interface BuildDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /** Starting rating for every voice. */
  readonly ratings: Readonly<Record<Id, number>>;
  /**
   * A score for each group of voices, when the build gives them: they set how
   * far its voices can be raised (Engine.ceiling) and what a meter with a
   * `group` holds. A build without scores has neither.
   */
  readonly scores?: Readonly<Record<Id, number>>;
}

// ================================================================ the protagonist

/** The words that stand for the protagonist in the third person. */
export type Pronouns = 'he' | 'she' | 'they';

/**
 * Who the protagonist is. The script is written about its own protagonist
 * (Story.protagonist: Josef K., "Herr", "he"), and names him only through the
 * words in braces listed in docs/STORY-FORMAT.md ("The protagonist's words"):
 * `{Josef}`, `{K}`, `{Herr}`, `{sir}`, `{he}`, `{him}`, `{his}`, `{hers}`,
 * `{himself}` and three-way forms such as `{man|woman|person}`. Wherever one
 * of them stands, the words of the protagonist the player made are printed.
 */
export interface Particulars {
  /** "Anna". As typed, trimmed; 1 to 16 characters, none of them a brace or a control character. */
  readonly forename: string;
  /**
   * The one capital letter the surname is reduced to: "M". The script writes
   * the full stop after it itself (`{K}.`), so there is none here.
   */
  readonly letter: string;
  /** How strangers address them: an id of Story.addresses ("herr", whose word is "Herr"). */
  readonly address: Id;
  readonly pronouns: Pronouns;
}

/** How the protagonist is drawn. */
export interface Appearance {
  /**
   * Chooses the proportions of a head drawn by code: any short word, and the
   * same word is always the same face ("3", "k"). Lowercase letters, digits
   * and hyphens, 1 to 24 characters.
   */
  readonly face: string;
  /**
   * One of the owner's own drawn faces (an id from Art.faces) taken as the
   * protagonist's portrait, or null for a head drawn by code. An id the build
   * does not have is treated as null.
   */
  readonly drawing: Id | null;
  /** Hair, dress and the rest, in the art's vocabulary (Art.wardrobe lists what a player may choose). */
  readonly look: Look;
}

/** The protagonist as the player made them: who they are and how they are drawn. */
export interface Protagonist extends Particulars {
  readonly appearance: Appearance;
}

/** A form of address a protagonist may be given. */
export interface AddressDef {
  readonly id: Id;
  /** The word before the letter: "Herr", "Fräulein". */
  readonly name: string;
  /** What is said in place of "sir" to somebody so addressed: "sir", "madam". Written lowercase unless it is a title. */
  readonly sir: string;
}

/**
 * The rules by which a player makes their own starting character: points are
 * placed on the groups of voices, every voice begins at its group's score, and
 * one voice is singled out. Null in a story that offers only ready-made BUILDs.
 */
export interface CreationRules {
  /** Points to place on the groups. All of them must be placed. */
  readonly points: number;
  /** The least and the most a group may be given. */
  readonly lowest: number;
  readonly highest: number;
  /** How far above its group's score points and habit can raise a voice (and never above Rules.maxRating). */
  readonly reach: number;
  /** What the signature voice begins above its group's score, and how much further than the others it can be raised. */
  readonly signature: number;
}

/** A starting character in the player's own proportions: a score for every group and one voice singled out. */
export interface Disposition {
  readonly scores: Readonly<Record<Id, number>>;
  /** An unlocked voice, or null for none. */
  readonly signature: Id | null;
}

/** A disposition the script offers ready-made when a character is made. */
export interface DispositionDef extends Disposition {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
}

/**
 * What a starting character would come to, worked out before the game begins
 * so that the form on which it is made can show it.
 */
export interface Draft {
  /** The base rating every voice would start with. */
  readonly ratings: Readonly<Record<Id, number>>;
  /** How far each unlocked voice could be raised (Engine.ceiling). */
  readonly ceilings: Readonly<Record<Id, number>>;
  /** What every meter would hold at the start. */
  readonly meters: Readonly<Record<Id, number>>;
  /** Points of CreationRules.points not yet placed (negative when too many are). */
  readonly left: number;
  /** Why a game cannot be started like this, in words for the player; empty when it can. */
  readonly problems: readonly string[];
}

/** Something in a location that can be looked at or spoken to. */
export interface SpotDef {
  /** Stable name: `<location id>#s<n>`, counting from 1. Ways are `#w<n>` and ENTER lines `#e<n>`. */
  readonly key: string;
  /** Where it sits in the picture: an anchor name of the location's art. */
  readonly anchor: string;
  readonly label: string;
  /** When given, this character's figure is drawn standing at the anchor. */
  readonly character?: Id;
  readonly node: Id;
  readonly cond?: Expr;
  /** The spot disappears after it has been used once. */
  readonly once: boolean;
}

/** A way out of a location into another. */
export interface WayDef {
  readonly key: string;
  readonly anchor: string;
  readonly label: string;
  readonly to: Id;
  readonly cond?: Expr;
}

export interface LocationDef {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /** Pictures for this place; the first whose condition holds (or which has none) is shown. */
  readonly art: readonly { readonly id: Id; readonly cond?: Expr }[];
  /**
   * Conversations that start by themselves when K. arrives or is left to look
   * around here. Each fires at most once in a game; the first whose condition
   * holds wins.
   */
  readonly enter: readonly { readonly key: string; readonly node: Id; readonly cond?: Expr }[];
  readonly spots: readonly SpotDef[];
  readonly ways: readonly WayDef[];
  readonly source: SourceRef;
}

/** Numbers the script may tune. */
export interface Rules {
  /** No voice's base rating can be raised above this by points or by habit. */
  readonly maxRating: number;
  /** Habit: a voice gains a point of rating after this many checks attempted with it, pass or fail. 0 switches habit off. */
  readonly attemptsPerPoint: number;
  /** Points to place that each chapter after the first brings. */
  readonly pointsPerChapter: number;
  /** How many paragraphs of the Submission can be in pencil at once. */
  readonly pencilSlots: number;
  /** Leaves of the file that make up one stage of the proceedings. */
  readonly leavesPerStage: number;
}

/** One sentence in which the Court's world intrudes, used when the two dice of a check match. */
export interface CoincidenceDef {
  /** Stable name: `coincidence#<ordinal>`. */
  readonly key: string;
  readonly text: string;
  readonly cond?: Expr;
}

export interface Story {
  /** Short hash of the compiled script. A save remembers it, so that it is never resumed mid-node against a rewritten script. */
  readonly version: string;
  readonly rules: Rules;
  /** Every table is keyed by id and keeps the order of declaration, which is the order to show things in. */
  readonly groups: Readonly<Record<Id, GroupDef>>;
  readonly voices: Readonly<Record<Id, VoiceDef>>;
  readonly meters: Readonly<Record<Id, MeterDef>>;
  readonly counters: Readonly<Record<Id, CounterDef>>;
  readonly items: Readonly<Record<Id, ItemDef>>;
  readonly ideas: Readonly<Record<Id, IdeaDef>>;
  readonly characters: Readonly<Record<Id, CharacterDef>>;
  readonly tasks: Readonly<Record<Id, TaskDef>>;
  readonly endings: Readonly<Record<Id, EndingDef>>;
  readonly chapters: Readonly<Record<Id, ChapterDef>>;
  readonly builds: Readonly<Record<Id, BuildDef>>;
  /** The protagonist the script was written about, and the one a game has when it is started without another. */
  readonly protagonist: Protagonist;
  /** The forms of address a protagonist may be given. Never empty. */
  readonly addresses: Readonly<Record<Id, AddressDef>>;
  /** How a player makes their own starting character, or null when the story offers only its builds. */
  readonly creation: CreationRules | null;
  /** Ready-made dispositions, in the order to offer them. */
  readonly dispositions: Readonly<Record<Id, DispositionDef>>;
  /** In order of declaration. */
  readonly coincidences: readonly CoincidenceDef[];
  readonly locations: Readonly<Record<Id, LocationDef>>;
  readonly nodes: Readonly<Record<Id, NodeDef>>;
  /** The node a new game begins in. */
  readonly start: Id;
}

/** A problem found in the script. Errors stop the build; warnings do not. */
export interface Diagnostic {
  readonly severity: 'error' | 'warning';
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

// ================================================================ the game in progress

export interface Position {
  readonly node: Id;
  /** Index of the next op to run. */
  readonly pc: number;
}

/** 'mulling' is in pencil; 'held' is fair-copied in ink. */
export interface IdeaState {
  status: 'offered' | 'mulling' | 'held';
}

/** What the game remembers about a check the player chose. */
export interface CheckMemory {
  /** 'failed' on a final check is permanent. 'locked' is a failed retryable check waiting for better odds. */
  status: 'passed' | 'failed' | 'locked';
  /** Rating plus modifiers at the time of the failed attempt. A locked check reopens when the current total is higher. */
  bonus: number;
}

/** The result of one roll. */
export interface CheckResult {
  readonly key: string;
  readonly voice: Id;
  readonly title: string;
  readonly difficulty: number;
  /** K.'s die, then the Court's. */
  readonly dice: readonly [number, number];
  /** The voice's effective rating at the time. */
  readonly rating: number;
  /** Only the modifiers that applied. */
  readonly mods: readonly { readonly reason: string; readonly n: number }[];
  /** K.'s side: rating + modifiers + his die. */
  readonly total: number;
  /** The Court's side: difficulty + its die. */
  readonly against: number;
  /** total >= against. */
  readonly success: boolean;
  /** The two dice showed the same number. */
  readonly matched: boolean;
  /** True when the check allowed one attempt only. */
  readonly final: boolean;
  /** True when the player did not choose it (a ROLL in the script). */
  readonly forced: boolean;
}

/** Small things the interface tells the player about as they happen. */
export type Notice =
  | { readonly kind: 'meter'; readonly id: Id; readonly delta: number }
  | { readonly kind: 'counter'; readonly id: Id; readonly delta: number }
  | { readonly kind: 'item'; readonly id: Id; readonly gained: boolean }
  /** A new point is ready to be placed on a voice. */
  | { readonly kind: 'point' }
  /** 'matured' means fair-copied in ink. */
  | { readonly kind: 'idea'; readonly id: Id; readonly what: 'offered' | 'matured' }
  | { readonly kind: 'task'; readonly id: Id; readonly what: 'opened' | 'done' }
  /** A voice's base rating changed. `habit` is true when it grew from use. */
  | { readonly kind: 'voice'; readonly id: Id; readonly delta: number; readonly habit: boolean };

/** Everything that can appear on the record. Engine calls return these in the order they happened. */
export type GameEvent =
  | { readonly t: 'line'; readonly who: Speaker; readonly text: string; readonly gate?: { readonly voice: Id; readonly threshold: number; readonly below: boolean } }
  /** The option the player picked, entered on the record as K.'s own words or deed. */
  | { readonly t: 'echo'; readonly text: string; readonly action: boolean }
  | { readonly t: 'check'; readonly result: CheckResult }
  /** The dice matched and the Court's world intruded for a sentence. */
  | { readonly t: 'coincidence'; readonly text: string }
  | { readonly t: 'notice'; readonly notice: Notice }
  | { readonly t: 'chapter'; readonly id: Id }
  /** K. is now somewhere else. */
  | { readonly t: 'place'; readonly id: Id }
  | { readonly t: 'sound'; readonly cue: Id }
  | { readonly t: 'ending'; readonly id: Id };

/** One leaf of the file. */
export interface FileLeaf {
  readonly text: string;
  /** Chapter it was entered in. */
  readonly chapter: Id | null;
}

export interface Tally {
  lines: number;
  checksPassed: number;
  checksFailed: number;
  /** Times a meter reached zero. */
  collapses: number;
}

/**
 * The whole game in progress. Plain data: it can be turned into JSON and back.
 * Only the engine changes it.
 */
export interface GameState {
  /** Story.version this state was last played against. */
  story: string;
  /** Endings reached in earlier games, as given when this one started. */
  before: Id[];
  /** State of the random-number generator, so that a game replays the same from the same save. */
  rng: number;
  /** The protagonist of this game. A save from before there was one is read as the story's own (Story.protagonist). */
  who: Protagonist;
  /** The score of each group of voices in this game: from the disposition it was started with, or the build's. Empty when neither gave any. */
  scores: Record<Id, number>;
  /** The voice singled out when the character was made, or null. */
  signature: Id | null;
  /** Base rating per voice: the starting build or disposition, plus points spent, plus raises from the script. */
  ratings: Record<Id, number>;
  meters: Record<Id, number>;
  /** A counter at zero has no entry: read it as `counters[id] ?? 0`. The same holds for `items` and `attempts`. */
  counters: Record<Id, number>;
  flags: Record<Id, true>;
  items: Record<Id, number>;
  ideas: Record<Id, IdeaState>;
  /** Checks attempted with each voice since it last grew from habit. */
  attempts: Record<Id, number>;
  /** Coincidences already used, by key: each happens once in a game. */
  coincidences: Record<string, true>;
  tasks: Record<Id, 'open' | 'done'>;
  /** Nodes entered at least once. */
  seen: Record<Id, true>;
  /** Option keys picked at least once. */
  chosen: Record<string, true>;
  /** By the check's key (`<node id>#c<n>`), not the option's. */
  checks: Record<string, CheckMemory>;
  /** ENTER lines that have fired and spots that have been used (every spot, not only ONCE ones), by key. */
  fired: Record<string, true>;
  /** Meters whose ZERO node is running; stops it interrupting itself. */
  collapsing: Record<Id, true>;
  /** The file: every line the Court has noted down, in order. */
  file: FileLeaf[];
  /** "Not now" options that have been offered, and those that were taken, by option key. */
  doorsSeen: Record<string, true>;
  doorsTried: Record<string, true>;
  /** Points waiting to be placed. */
  points: number;
  chapter: Id | null;
  location: Id | null;
  /** Where the story is waiting. Null while K. is free to look around. */
  at: Position | null;
  /** What to resume after an interrupt. */
  stack: Position[];
  ending: Id | null;
  /** The tail of the record, kept so that a loaded game can show what was just said. */
  record: GameEvent[];
  tally: Tally;
}

// ================================================================ the engine, as the interface sees it

/** A modifier on a check as shown before rolling: every one the script lists, with whether it applies now. */
export interface ModView {
  readonly reason: string;
  readonly n: number;
  readonly active: boolean;
}

export interface CheckView {
  readonly voice: Id;
  readonly difficulty: number;
  /** Chance of success right now: the share of the 36 rolls of the two dice on which K. passes. It can be exactly 0 or exactly 1. */
  readonly chance: number;
  readonly rating: number;
  readonly mods: readonly ModView[];
  readonly final: boolean;
  /** A failed retryable check that has not reopened yet. Shown, but cannot be picked. */
  readonly locked: boolean;
}

export interface OptionView {
  readonly key: string;
  readonly label: string;
  readonly action: boolean;
  /** Picked before in this game. */
  readonly chosenBefore: boolean;
  /** Marked "not now" by the Doorkeeper. It can still be picked. */
  readonly door: boolean;
  /** Counter id of the habit this option belongs to, when it has one. */
  readonly tag?: Id;
  readonly check?: CheckView;
}

export interface SpotView {
  readonly key: string;
  readonly anchor: string;
  readonly label: string;
  readonly character?: Id;
  /** Used before in this game. */
  readonly usedBefore: boolean;
}

export interface WayView {
  readonly key: string;
  readonly anchor: string;
  readonly label: string;
  readonly to: Id;
}

export interface PlaceView {
  readonly id: Id;
  readonly name: string;
  readonly about: string;
  /** Art id to draw. */
  readonly art: Id;
  readonly spots: readonly SpotView[];
  readonly ways: readonly WayView[];
}

/** What the game is waiting for. */
export type View =
  /** No game has been started or loaded yet. */
  | { readonly mode: 'unstarted' }
  | { readonly mode: 'choice'; readonly options: readonly OptionView[]; readonly place: PlaceView | null }
  | { readonly mode: 'explore'; readonly place: PlaceView }
  | { readonly mode: 'ended'; readonly ending: Id };

export interface RatingPart {
  readonly reason: string;
  readonly n: number;
}

/**
 * How a new game starts. `seed` drives the dice. `before` lists the endings
 * reached in earlier games on this device: for each, the flag
 * `before_<ending id>` reads as set, so the script can remember (a second
 * arrest, for instance).
 */
export interface NewGame {
  /**
   * The ready-made build the game starts from. With a `disposition`, the build
   * still gives the locked voices their ratings; everything else comes from
   * the disposition.
   */
  readonly build: Id;
  readonly seed: number;
  readonly before: readonly Id[];
  /** Who is accused. Left out, the game is played by the story's own protagonist. start() tidies what it is given (Engine.tidy) and never throws over it. */
  readonly who?: Protagonist;
  /** The player's own starting character. start() throws when Engine.draft finds a problem with it. */
  readonly disposition?: Disposition;
}

export interface Engine {
  readonly story: Story;
  /** The live state. Read it freely; never write to it. */
  readonly state: GameState;

  /** Replaces the state with a fresh game and runs the opening until the player is needed. */
  start(choice: NewGame): GameEvent[];
  /** Replaces the state with a loaded one. Nothing runs; call view() next. */
  load(state: GameState): void;
  view(): View;

  /** Picks an option of the current choice. Throws if the key is not among the options offered or the check is locked. */
  choose(key: string): GameEvent[];
  /** Uses a spot of the current place. Only while exploring. */
  interact(key: string): GameEvent[];
  /** Takes a way out of the current place. Only while exploring. */
  travel(key: string): GameEvent[];

  /** A voice's rating as checks use it, and what it is made of. */
  rating(voice: Id): number;
  ratingParts(voice: Id): RatingPart[];
  meterMax(meter: Id): number;
  /** Spends a point on a voice. Returns false when there is no point or the voice is at its ceiling. */
  spendPoint(voice: Id): boolean;
  /**
   * The highest points and habit can take a voice's base rating in this game:
   * its group's score plus CreationRules.reach (and the signature's extra),
   * never above Rules.maxRating; simply Rules.maxRating in a game without
   * scores or a story without creation rules. 0 for a locked voice.
   */
  ceiling(voice: Id): number;

  /**
   * Prints the protagonist's words into a text that describes something (a
   * name, an ABOUT, a ROLE, a PROMPT): the interface reads those straight
   * from the story, where they still hold `{he}` and `{K}`. Without `who`,
   * the protagonist of the game in progress (the story's own when no game has
   * been started). Texts that arrive in events and views are already printed.
   */
  tell(text: string, who?: Particulars): string;
  /** Makes whatever it is given into a protagonist that can be played: text trimmed and cut to length, unknown ids and words replaced by the story's own. Never throws. */
  tidy(who: unknown): Protagonist;
  /** What a starting character would come to. Pure: it changes nothing. */
  draft(build: Id, disposition?: Disposition): Draft;

  /** The stage of the proceedings, 1 to 5. */
  stage(): number;

  /** Paragraphs in pencil, and how many may be at once. */
  pencilSlots(): { readonly used: number; readonly total: number };
  /** Takes an offered idea up in pencil. False when there is no room or it is not on offer. */
  takeUpIdea(idea: Id): boolean;
  /** Rubs out a paragraph that is in pencil: it goes back to being on offer. Inked paragraphs cannot be withdrawn (false). */
  dropIdea(idea: Id): boolean;

  /** Uses an item that has a use. Only while exploring or at a choice. */
  useItem(item: Id): GameEvent[];
}

/** Where saves are kept. Every call may fail quietly: the game must run without storage. */
export interface SaveStore {
  read(slot: string): string | null;
  write(slot: string, text: string): boolean;
  remove(slot: string): void;
}

// ================================================================ art

export interface Anchor {
  /** Position in the picture's own units: x 0 to 1000 left to right, y 0 to 600 top to bottom. */
  readonly x: number;
  readonly y: number;
  /** Rough height in picture units of a standing adult at this spot, so that figures further back are smaller. */
  readonly scale: number;
}

export interface FigureOnStage {
  readonly anchor: string;
  /** Character id: the same person is always drawn the same. */
  readonly character: Id;
  readonly look: Look;
}

/** How a plate is to be drawn this time. */
export interface SceneMood {
  /** True when this place is to be drawn the Court's way (the page scribbled dark) although its plate is an ordinary one. */
  readonly inverted: boolean;
  /** 0 to 1: how short of breath K. is. In Court plates the hatching thickens and the ceiling comes down. */
  readonly closeness: number;
}

/**
 * Everything the art module offers. All functions are pure and return SVG
 * markup as text; none touches the document, so the story validator can load
 * this module under Node to check anchors and looks.
 */
export interface Art {
  /** Every plate id with its anchors. */
  sceneAnchors(): Readonly<Record<Id, Readonly<Record<string, Anchor>>>>;
  /** True for the plates that are the Court's own places (always drawn dark). */
  isCourt(id: Id): boolean;
  /** A complete <svg> element, viewBox 0 0 1000 600, for a plate with the given people standing in it. */
  scene(id: Id, figures: readonly FigureOnStage[], mood: SceneMood): string;
  /**
   * A complete <svg> element, viewBox 0 0 300 400, for a character's portrait
   * card: the owner's drawing when one exists for this id, otherwise a head
   * drawn by code from the look.
   */
  portrait(character: Id, look: Look): string;
  /** True when portrait() has anything better than a blank card to show for this character. */
  hasPortrait(character: Id, look: Look): boolean;
  /** A small square <svg> mark (viewBox 0 0 100 100) for a group of voices. */
  emblem(group: Id): string;
  /** The cover figure, a complete <svg> element, viewBox 0 0 480 880. */
  cover(): string;
  /** The keys and values a Look may use, for the validator. */
  lookVocabulary(): Readonly<Record<string, readonly string[]>>;
  /**
   * The owner's own drawn faces that a player may take as their protagonist's
   * portrait, in the order to show them. Empty when the build has none (the
   * public one never has).
   */
  faces(): readonly Id[];
  /**
   * The protagonist's portrait card, a complete <svg> element, viewBox
   * 0 0 300 400 like portrait(): the drawn face when the appearance names one
   * this build has, otherwise a head drawn by code from the look, with the
   * proportions `appearance.face` chooses.
   */
  self(appearance: Appearance): string;
  /** What a player chooses when describing their protagonist, in the order to ask it. */
  wardrobe(): readonly LookChoice[];
}

/** One thing about the protagonist's appearance that the player chooses. */
export interface LookChoice {
  /** A key of the look vocabulary: "hair". */
  readonly key: string;
  /** What the form calls it: "Hair". */
  readonly name: string;
  /** The choices, each a value of the vocabulary with the words the form shows for it: "bun" / "In a bun". */
  readonly values: readonly { readonly value: string; readonly name: string }[];
}

// ================================================================ sound

export interface AudioEngine {
  /** Browsers allow sound only after a tap or key press: call this from the first one. */
  unlock(): void;
  setVolume(music: number, effects: number): void;
  /** Silences everything, for example while the tab is hidden. */
  setSuspended(suspended: boolean): void;
  /** Background sound for a place, by art id; null for silence. Changes cross-fade. */
  setAmbience(id: Id | null): void;
  /** A one-off sound named by the script (`> sound ...`) or by the interface. Unknown names are ignored. */
  cue(id: Id): void;
  /** The names cue() understands, for the validator. */
  cues(): readonly string[];
}

// ================================================================ settings

export interface Settings {
  /** 0 to 1. */
  musicVolume: number;
  effectsVolume: number;
  /** 'line' shows one line at a time and waits; 'all' shows everything up to the next choice at once. */
  pace: 'line' | 'all';
  /** Text size step: -1 small, 0 normal, 1 large, 2 larger. */
  textSize: number;
  reducedMotion: boolean;
}
