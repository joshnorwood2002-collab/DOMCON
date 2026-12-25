// Plates of the town: the painter's stair and studio, the cathedral (nave,
// altarpiece, side pulpit), the last night (square, bridge, quarry), the room
// of the accused's mother, the churchyard of the dream, the landing, and the
// town the accused walks out into of an evening (its streets, the inn, the
// fair, the quay). They are drawn in the files beside this one whose names
// begin with "town-"; see ../plate.ts for how a plate is written and
// ./first.ts for three finished ones.

import type { Plate } from '../plate.ts';
import { cathedralPlates } from './town-cathedral.ts';
import { lastPlates } from './town-last.ts';
import { outPlates } from './town-out.ts';
import { painterPlates } from './town-painter.ts';
import { roomPlates } from './town-rooms.ts';

export const townPlates: readonly Plate[] = [
  ...painterPlates,
  ...cathedralPlates,
  ...lastPlates,
  ...roomPlates,
  ...outPlates,
];
