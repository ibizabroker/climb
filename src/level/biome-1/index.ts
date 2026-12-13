import type { ChunkStack } from '../biome.js';
import { A_FLOOR } from './a-floor.js';
import { B_HOLLOW } from './b-hollow.js';
import { C_SHRINE } from './c-shrine.js';
import { D_ROOTS } from './d-roots.js';
import { E_CROWN } from './e-crown.js';

/** Biome 1's sections, bottom first. Each section's `bottom` in its file is the sum of the heights below it. */
export const BIOME_1: ChunkStack = [A_FLOOR, B_HOLLOW, C_SHRINE, D_ROOTS, E_CROWN];
