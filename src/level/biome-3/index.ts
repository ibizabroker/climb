import type { ChunkStack } from '../biome';
import type { Chunk } from '../chunk';
import { A_SKIN } from './a-skin';
import { B_FOLDS } from './b-folds';
import { C_THREADS } from './c-threads';
import { D_STORM } from './d-storm';
import { E_VEINS } from './e-veins';
import { F_CAP } from './f-cap';

/** Umbo arrives through Biome 2's gate with both powers. */
const ENTRY = { dash: true, glide: true };

/** Biome 3's sections, bottom first. A section may be any height, and keeps the seam rows src/game/biome-3/world.test.ts holds. */
export const BIOME_3: ChunkStack = [{ ...A_SKIN, entry: ENTRY }, B_FOLDS, C_THREADS, D_STORM, E_VEINS, F_CAP];

/** A section above the first as a world of its own: Umbo starts beside its entry lantern. */
const alone = (section: Chunk): ChunkStack => [
  { ...section, entry: ENTRY, sick: true, rows: [...section.rows.slice(0, -3), '#..........S.L...#', ...section.rows.slice(-2)] },
];

/** Each section as a dev world. Lantern ids are the same as in `biome-3`, and heights count from the section's bottom. */
export const BIOME_3_SECTIONS = {
  a: [BIOME_3[0]],
  b: alone(B_FOLDS),
  c: alone(C_THREADS),
  d: alone(D_STORM),
  e: alone(E_VEINS),
  f: alone(F_CAP),
} as const satisfies Record<string, ChunkStack>;
