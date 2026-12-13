import type { ChunkStack } from '../biome.js';
import type { Chunk } from '../chunk.js';
import { A_SKIN } from './a-skin.js';
import { B_FOLDS } from './b-folds.js';
import { C_ECHOES } from './c-echoes.js';
import { D_THREADS } from './d-threads.js';
import { E_EMBERS } from './e-embers.js';
import { F_STORM } from './f-storm.js';
import { G_CRACKS } from './g-cracks.js';
import { H_VEINS } from './h-veins.js';
import { I_HOLLOWS } from './i-hollows.js';
import { J_GALE } from './j-gale.js';
import { K_RUIN } from './k-ruin.js';
import { L_CAP } from './l-cap.js';

/** Umbo arrives through Biome 2's gate with both powers. */
const ENTRY = { dash: true, glide: true };

/** Biome 3's sections, bottom first. A section may be any height, and keeps the seam rows src/game/biome-3/world.test.ts holds. */
export const BIOME_3: ChunkStack = [{ ...A_SKIN, entry: ENTRY }, B_FOLDS, C_ECHOES, D_THREADS, E_EMBERS, F_STORM, G_CRACKS, H_VEINS, I_HOLLOWS, J_GALE, K_RUIN, L_CAP];

/** A section above the first as a world of its own: Umbo starts beside its entry lantern. */
const alone = (section: Chunk): ChunkStack => [
  { ...section, entry: ENTRY, sick: true, rows: [...section.rows.slice(0, -3), '#..........S.L...#', ...section.rows.slice(-2)] },
];

/** Each section as a dev world. Lantern ids are the same as in `biome-3`, and heights count from the section's bottom. */
export const BIOME_3_SECTIONS = {
  a: [BIOME_3[0]],
  b: alone(B_FOLDS),
  c: alone(C_ECHOES),
  d: alone(D_THREADS),
  e: alone(E_EMBERS),
  f: alone(F_STORM),
  g: alone(G_CRACKS),
  h: alone(H_VEINS),
  i: alone(I_HOLLOWS),
  j: alone(J_GALE),
  k: alone(K_RUIN),
  l: alone(L_CAP),
} as const satisfies Record<string, ChunkStack>;
