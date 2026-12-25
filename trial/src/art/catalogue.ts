// The complete list of plates, from the table in docs/LOOK.md: each one's id,
// whether it is one of the Court's own places, what is on the page, and the
// names of its anchors in order (things first, then the places people stand).
// A test reads the Markdown and checks this list against it, so the document
// stays the single source: change the table first, then this.

import type { LookChoice } from '../contracts.ts';

export interface CatalogueEntry {
  readonly id: string;
  /** True when the description in LOOK.md begins "Court.": always drawn dark. */
  readonly court: boolean;
  /** What is on the page, without the "Court." */
  readonly description: string;
  /** Anchors for things to examine. */
  readonly things: readonly string[];
  /** Anchors for standing people, given last in LOOK.md. */
  readonly people: readonly string[];
}

export const CATALOGUE: readonly CatalogueEntry[] = [
  { id: 'cover', court: false, description: 'The notebook\'s cover', things: [], people: [] },
  { id: 'bedroom', court: false, description: 'K.\'s room in the morning: the bed, a washstand with an apple on it, a wardrobe, a desk; a window with the house opposite and somebody at a window there; the door', things: ['bed', 'washstand', 'wardrobe', 'desk', 'window', 'door', 'chair'], people: ['by_door', 'middle'] },
  { id: 'bedroom_night', court: false, description: 'The same room by lamplight', things: ['bed', 'washstand', 'wardrobe', 'desk', 'window', 'door', 'chair'], people: ['by_door', 'middle'] },
  { id: 'parlour', court: false, description: 'Frau Grubach\'s living room: too much furniture, a small table at the open window, photographs, a door each side', things: ['table', 'window', 'sofa', 'cabinet', 'door_bedroom', 'door_hall'], people: ['at_table', 'by_window', 'middle'] },
  { id: 'burstner', court: false, description: 'Fräulein Bürstner\'s room: a night table pulled into the middle, the bed, photographs pinned on a mat, a white blouse on the window latch', things: ['nighttable', 'bed', 'photographs', 'window', 'door'], people: ['behind_table', 'by_photographs', 'middle'] },
  { id: 'hall', court: false, description: 'The lodging\'s hall: five doors and a coat stand', things: ['door_k', 'door_burstner', 'door_parlour', 'door_dining', 'front_door', 'coatstand'], people: ['middle'] },
  { id: 'dining_room', court: false, description: 'A long narrow room, the table laid for Sunday, one window at the far end', things: ['table', 'window', 'door'], people: ['near_end', 'far_end'] },
  { id: 'office', court: false, description: 'K.\'s office: a big desk with two telephones, a great window over the square, a door to the anteroom and one to the Deputy Director', things: ['desk', 'telephones', 'drawer', 'window', 'door_anteroom', 'door_deputy', 'visitor_chair'], people: ['at_desk', 'by_window', 'middle'] },
  { id: 'corridor', court: false, description: 'The bank\'s corridor in the evening: doors, one with light under it, a window on the courtyard, two clerks at a copying press under a bulb, the stair head', things: ['lumber_door', 'window', 'clerks', 'stairs'], people: ['middle'] },
  { id: 'lumber_room', court: true, description: 'Old forms, empty ink bottles, a candle on a shelf, a ceiling too low to stand under', things: ['shelf', 'candle', 'forms', 'threshold'], people: ['left', 'centre', 'right'] },
  { id: 'street', court: false, description: 'The suburb on a Sunday: tall tenements, windows full of people and bedding, a fruit barrow, a gateway', things: ['gateway', 'barrow', 'windows', 'shop_steps'], people: ['middle'] },
  { id: 'stairwell', court: false, description: 'A tenement stair: flights turning, children on the steps, doors standing open', things: ['stairs_up', 'stairs_down', 'door_left', 'door_right', 'children'], people: ['landing'] },
  { id: 'usher_room', court: false, description: 'The room before the hall: a washtub, a wall clock, the door into the hall, and by the landing door a narrow wooden stair with a note pinned beside it', things: ['tub', 'clock', 'door_hall', 'door_landing', 'attic_stair', 'note'], people: ['middle'] },
  { id: 'assembly', court: true, description: 'The hearing: a room packed to the walls in two halves, a gallery under the ceiling where people stoop, a low platform with a small table', things: ['platform', 'table', 'aisle', 'left_half', 'right_half', 'gallery', 'door'], people: ['at_table', 'behind_table', 'on_platform'] },
  { id: 'assembly_empty', court: false, description: 'The same room a week later, empty: the table, some books on it, the platform\'s step, a window', things: ['platform', 'table', 'books', 'step', 'window', 'door'], people: ['by_window', 'middle'] },
  { id: 'offices', court: true, description: 'The attic corridor: benches down both sides, lattice partitions, rafters, washing, a hatch in the roof', things: ['bench_left', 'bench_right', 'lattice', 'opening', 'hatch', 'exit_door'], people: ['near', 'middle', 'far'] },
  { id: 'sickroom', court: true, description: 'The advocate\'s bedroom: a big bed in the corner, one candle, a small table in the darkest corner', things: ['bed', 'candle', 'corner_table', 'door'], people: ['in_bed', 'at_bedside', 'in_corner', 'by_door'] },
  { id: 'study', court: false, description: 'The advocate\'s study by moonlight: three tall windows, a heavy desk, a carved chest, a large portrait of a judge on a throne', things: ['portrait', 'desk', 'chest', 'windows', 'carpet', 'door'], people: ['on_chest', 'middle'] },
  { id: 'kitchen', court: false, description: 'The advocate\'s kitchen: an enormous stove, one small lamp, an armchair, a little door', things: ['stove', 'lamp', 'armchair', 'maid_door', 'door'], people: ['at_stove', 'in_armchair', 'middle'] },
  { id: 'maids_room', court: true, description: 'No window: a narrow bed, a niche with a candle, ink and papers', things: ['bed', 'niche', 'door'], people: ['on_bed'] },
  { id: 'painter_stair', court: false, description: 'A narrow stair without a turn, ending at a plank door with TITORELLI on it in red; girls on the steps', things: ['door', 'stair', 'girls', 'window'], people: ['landing'] },
  { id: 'studio', court: true, description: 'The painter\'s attic: all wood, a bed against a second small door, an easel with a shirt over it, an iron stove, a pane that does not open', things: ['easel', 'bed', 'back_door', 'window', 'stove', 'door', 'under_bed'], people: ['on_chair', 'on_bed', 'middle'] },
  { id: 'nave', court: true, description: 'The cathedral: pillars, a tall candle on one, a far triangle of candles on the altar, benches, the great pulpit', things: ['bench', 'altar', 'great_pulpit', 'side_chapel', 'pillar_candle', 'doors'], people: ['sexton', 'middle'] },
  { id: 'altarpiece', court: true, description: 'A circle of pocket-lamp light on a painting: a knight in armour leaning on his sword', things: ['knight', 'picture', 'balustrade'], people: [] },
  { id: 'side_pulpit', court: true, description: 'A small bare pulpit with its lamp and a vault too low to stand under; somebody below', things: ['pulpit', 'lamp', 'stair'], people: ['in_pulpit', 'below'] },
  { id: 'square', court: false, description: 'An empty square at night; a short flight of steps comes up out of a lane', things: ['steps', 'lamp'], people: ['middle', 'far'] },
  { id: 'bridge', court: false, description: 'A bridge by moonlight; the river parts round an island of trees', things: ['railing', 'island'], people: ['middle', 'far_end'] },
  { id: 'quarry', court: false, description: 'A small quarry: the cut wall, one loose stone, and beside it a house with a window on its top floor', things: ['stone', 'wall', 'house', 'window'], people: ['left', 'right', 'at_stone'] },
  { id: 'calendar', court: false, description: 'A tear-off calendar on a wall, and under it a desk with two columns of entries', things: ['leaf', 'columns'], people: [] },
  { id: 'desk', court: false, description: 'A desk at night: a lamp, and the pages of the Submission', things: ['pages', 'lamp'], people: ['at_desk'] },
  { id: 'tavern', court: false, description: 'The regulars\' table: a long table, hats on hooks, smoke', things: ['table', 'hooks', 'door'], people: ['head_of_table'] },
  { id: 'mother', court: false, description: 'A room in a small town: a window, a chair, an old woman who does not see well', things: ['chair', 'window', 'door'], people: ['in_chair', 'middle'] },
  { id: 'dream', court: false, description: 'A churchyard: a fresh mound, two men holding a stone, an artist with a pencil', things: ['mound', 'stone'], people: ['artist'] },
  { id: 'streets', court: false, description: 'The town towards evening, from the head of the bridge: roofs going down to the river, an inn with a lamp, the lights of a fair on the meadow, masts at the quay, and over it all a hill with the Castle on it, half in mist', things: ['inn', 'fair', 'quay', 'hill_road', 'hoarding', 'house_door'], people: ['middle', 'corner'] },
  { id: 'inn', court: false, description: 'The taproom of the Bridge Inn: a long table, benches along the wall, a stove, and a telephone on a desk by the counter', things: ['table', 'telephone', 'stove', 'counter', 'door'], people: ['at_table', 'on_bench', 'middle'] },
  { id: 'fair', court: false, description: 'The variety on the meadow: a ring under canvas with a gallery over it, a cage with straw in the passage, a table under a placard', things: ['ring', 'gallery', 'cage', 'placard'], people: ['in_ring', 'in_cage', 'at_table', 'middle'] },
  { id: 'quay', court: false, description: 'The landing stage at dusk: a bark with a bier on its deck, a steamer with the gangway down, a crate, and the Castle hill across the water', things: ['bark', 'steamer', 'crate', 'steps'], people: ['on_bier', 'at_gangway', 'by_crate', 'middle'] },
  { id: 'landing', court: false, description: 'A landing in a tenement: a flat\'s door ajar, a second door kept shut, the stair going on up, something small on one step', things: ['shut_door', 'flat_door', 'stair', 'step'], people: ['in_doorway', 'middle'] },
];

/** Every anchor of a plate, things first. */
export function anchorNames(entry: CatalogueEntry): string[] {
  return [...entry.things, ...entry.people];
}

export function catalogueEntry(id: string): CatalogueEntry | undefined {
  return CATALOGUE.find((e) => e.id === id);
}

/** The words a LOOK may use, from the table in docs/LOOK.md. */
export const LOOK_VOCABULARY: Readonly<Record<string, readonly string[]>> = {
  build: ['slight', 'medium', 'stout', 'tall', 'bent', 'small'],
  age: ['young', 'middle', 'old'],
  turn: ['front', 'three_quarter', 'profile'],
  hair: ['bald', 'cropped', 'short', 'scribble', 'long', 'bun', 'parted', 'curls', 'tousled', 'bob', 'plait', 'quiff'],
  face: ['clean', 'stubble', 'moustache', 'goatee', 'full_beard', 'long_beard', 'whiskers'],
  head: ['bare', 'bowler', 'top_hat', 'cap', 'peaked_cap', 'panama', 'shawl', 'kerchief', 'hood', 'coif'],
  dress: ['nightshirt', 'suit', 'travelling_suit', 'frock_coat', 'overcoat', 'uniform', 'dress', 'apron', 'blouse', 'robe', 'cassock', 'leather', 'smock', 'dressing_gown', 'rags', 'jumper', 'tunic', 'shirt'],
  prop: ['none', 'cane', 'notebook', 'candle', 'rod', 'briefcase', 'hat', 'book', 'lamp', 'stocking', 'tub', 'handbag', 'snuffbox', 'papers', 'crayon', 'cigar', 'tray'],
  pose: ['standing', 'sitting', 'bowed', 'kneeling', 'leaning', 'arms_out', 'carrying', 'lying'],
  skin: ['paper', 'violet', 'blue', 'graphite', 'red'],
  ground: ['none', 'hatch', 'red', 'flames', 'violet'],
  medium: ['pen', 'pencil', 'colour', 'red'],
  eyes: ['plain', 'staring', 'hollow', 'shadowed'],
  extra: ['none', 'spectacles', 'earring', 'stripes'],
};

/** What is drawn for a key the look does not give. */
export const LOOK_DEFAULTS: Readonly<Record<string, string>> = {
  build: 'medium',
  age: 'middle',
  turn: 'front',
  hair: 'short',
  face: 'clean',
  head: 'bare',
  dress: 'suit',
  prop: 'none',
  pose: 'standing',
  skin: 'paper',
  ground: 'none',
  medium: 'pen',
  eyes: 'plain',
  extra: 'none',
};

const choice = (key: string, name: string, values: readonly (readonly [string, string])[]): LookChoice => ({
  key,
  name,
  values: values.map(([value, word]) => ({ value, name: word })),
});

/**
 * What a player chooses when describing their protagonist, in the order a
 * form asks it. Only what a portrait card shows is here: nothing carried and
 * no pose. The dress is what an accused might own; the robe, the cassock, the
 * uniform and the Whipper's leather stay with the people they belong to.
 */
export const WARDROBE: readonly LookChoice[] = [
  choice('hair', 'Hair', [
    ['short', 'Short'],
    ['cropped', 'Cropped'],
    ['parted', 'Parted and combed'],
    ['quiff', 'Swept up in front'],
    ['tousled', 'Tousled, over the brow'],
    ['curls', 'Close curls'],
    ['scribble', 'Wild'],
    ['bob', 'Bobbed to the jaw'],
    ['long', 'Long, with a fringe'],
    ['plait', 'In a plait'],
    ['bun', 'In a bun'],
    ['bald', 'Bald'],
  ]),
  choice('face', 'Beard', [
    ['clean', 'None'],
    ['stubble', 'Stubble'],
    ['moustache', 'Moustache'],
    ['goatee', 'Goatee'],
    ['full_beard', 'Full beard'],
    ['long_beard', 'Long beard'],
    ['whiskers', 'Side whiskers'],
  ]),
  choice('head', 'On the head', [
    ['bare', 'Nothing'],
    ['bowler', 'Bowler'],
    ['top_hat', 'Top hat'],
    ['cap', 'Soft cap'],
    ['peaked_cap', 'Peaked cap'],
    ['panama', 'Panama'],
    ['kerchief', 'Kerchief'],
    ['shawl', 'Shawl'],
    ['hood', 'Hood'],
    ['coif', 'Close cap, strapped under the chin'],
  ]),
  choice('eyes', 'Eyes', [
    ['plain', 'As they come'],
    ['staring', 'Staring'],
    ['hollow', 'Hollow'],
    ['shadowed', 'In shadow'],
  ]),
  choice('extra', 'Something more', [
    ['none', 'Nothing'],
    ['spectacles', 'Spectacles'],
    ['earring', 'An earring'],
    ['stripes', 'Red stripes'],
  ]),
  choice('dress', 'Dress', [
    ['suit', 'Suit and tie'],
    ['frock_coat', 'Frock coat'],
    ['overcoat', 'Overcoat'],
    ['travelling_suit', 'Travelling suit'],
    ['shirt', 'Collarless shirt'],
    ['jumper', 'Jumper'],
    ['tunic', 'High-collared tunic'],
    ['blouse', 'Blouse'],
    ['dress', 'Dress'],
    ['apron', 'Dress and apron'],
    ['smock', 'Smock'],
    ['rags', 'Rags'],
  ]),
  choice('age', 'Age', [
    ['young', 'Young'],
    ['middle', 'Middle-aged'],
    ['old', 'Old'],
  ]),
  choice('build', 'Build', [
    ['slight', 'Slight'],
    ['medium', 'Medium'],
    ['stout', 'Stout'],
    ['tall', 'Tall'],
    ['small', 'Small'],
    ['bent', 'Bent'],
  ]),
  choice('turn', 'Turn of the head', [
    ['front', 'Full face'],
    ['three_quarter', 'Three-quarter'],
    ['profile', 'Profile'],
  ]),
  choice('skin', 'Wash on the skin', [
    ['paper', 'None'],
    ['violet', 'Violet'],
    ['blue', 'Blue-black'],
    ['graphite', 'Graphite'],
    ['red', 'Red, over the brow'],
  ]),
  choice('ground', 'Ground behind', [
    ['none', 'None'],
    ['hatch', 'Hatched'],
    ['red', 'Red'],
    ['violet', 'Violet'],
    ['flames', 'Red flames'],
  ]),
  choice('medium', 'Drawn in', [
    ['pen', 'Ballpoint'],
    ['red', 'Red ballpoint'],
    ['pencil', 'Pencil'],
    ['colour', 'Ballpoint and coloured pencil'],
  ]),
];
