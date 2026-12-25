// Plates of the town: the painter's stair and studio, the cathedral (nave,
// altarpiece, side pulpit), the last night (square, bridge, quarry), the room
// of K.'s mother and the churchyard of his dream. They are drawn in the files
// beside this one whose names begin with "town-"; see ../plate.ts for how a
// plate is written and ./first.ts for three finished ones.

import type { Plate } from '../plate.ts';
import { cathedralPlates } from './town-cathedral.ts';
import { painterPlates } from './town-painter.ts';

export const townPlates: readonly Plate[] = [...painterPlates, ...cathedralPlates];
