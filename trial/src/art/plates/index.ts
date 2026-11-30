// Gathers every drawn plate from the four files of plates.

import type { Plate } from '../plate.ts';
import { courtPlates } from './court.ts';
import { firstPlates } from './first.ts';
import { lodgingPlates } from './lodging.ts';
import { townPlates } from './town.ts';

export const PLATES: readonly Plate[] = [...firstPlates, ...lodgingPlates, ...courtPlates, ...townPlates];
