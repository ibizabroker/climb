import type { ChunkStack } from '../biome';
import { A_SHORE } from './a-shore';
import { B_SEA } from './b-sea';
import { C_VAULT } from './c-vault';
import { D_GILLS } from './d-gills';
import { E_EMBER } from './e-ember';

/**
 * Biome 2's sections, bottom first, 900 tiles. Every run starts with the dash, as Umbo arrives through the gate with it. Each section's bottom is the sum of the heights below it, and
 * src/game/biome-2/world.test.ts holds every height and seam row fixed, so each section lane's coordinates hold.
 */
export const BIOME_2: ChunkStack = [{ ...A_SHORE, entry: { dash: true, glide: false, sling: false } }, B_SEA, C_VAULT, D_GILLS, E_EMBER];
