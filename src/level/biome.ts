import { NO_POWERS, type Powers } from '../sim/run-types.js';
import type { Rect, Vec2 } from '../sim/types.js';
import { parseChunk, type Chunk } from './chunk.js';
import { entitiesOf, type Entities, type EntityDrafts, type Section } from './entities.js';

/** A stack of chunks parsed into one level, y up from the bottom of the first chunk. */
export interface Level {
  readonly width: number;
  readonly height: number;
  readonly solids: readonly Rect[];
  /** Bottom-centre of the `S` tile, which only the first chunk may hold. */
  readonly spawn: Vec2;
  readonly entities: Entities;
  /** The bottom chunk's `entry`. */
  readonly entry: Powers;
  /** The bottom chunk's `sick`. */
  readonly sick?: true;
}

/** At least one chunk, bottom first. */
export type ChunkStack = readonly [Chunk, ...Chunk[]];

const up = (dy: number) => (p: Vec2): Vec2 => ({ x: p.x, y: p.y + dy });
const raise = (dy: number) => (r: Rect): Rect => ({ ...r, bottom: r.bottom + dy, top: r.top + dy });

/** Stacks chunks bottom to top, offsets their entities, and gives each chunk one section. */
export function parseBiome(chunks: ChunkStack): Level {
  const width = chunks[0].width;
  const solids: Rect[] = [];
  const sections: Section[] = [];
  const drafts = {
    lanterns: [] as EntityDrafts['lanterns'][number][],
    hazards: [] as EntityDrafts['hazards'][number][],
    crumblers: [] as EntityDrafts['crumblers'][number][],
    hidden: [] as EntityDrafts['hidden'][number][],
    potions: [] as EntityDrafts['potions'][number][],
    shrines: [] as EntityDrafts['shrines'][number][],
    seeds: [] as EntityDrafts['seeds'][number][],
    winds: [] as EntityDrafts['winds'][number][],
    sparks: [] as EntityDrafts['sparks'][number][],
  };
  let spawn: Vec2 | null = null;
  let bottom = 0;
  chunks.forEach((chunk, n) => {
    if (chunk.width !== width) throw new Error(`chunk ${chunk.id}: ${chunk.width} wide, expected ${width} like ${chunks[0].id}`);
    if (n > 0 && chunk.entry) throw new Error(`chunk ${chunk.id}: entry powers outside the first chunk, ${chunks[0].id}`);
    const level = parseChunk(chunk);
    if (level.spawn) {
      if (n > 0) {
        const { x, y } = level.spawn;
        throw new Error(`chunk ${chunk.id}, row ${level.height - 1 - y}, column ${x - 0.5}: a spawn outside the first chunk, ${chunks[0].id}`);
      }
      spawn = level.spawn;
    }
    const d = level.drafts;
    const at = up(bottom);
    const rect = raise(bottom);
    solids.push(...level.solids.map(rect));
    drafts.lanterns.push(...d.lanterns.map((l) => ({ ...l, base: at(l.base) })));
    drafts.hazards.push(...d.hazards.map((h) => ({ ...h, rect: rect(h.rect) })));
    drafts.crumblers.push(...d.crumblers.map((c) => ({ rect: rect(c.rect) })));
    drafts.hidden.push(...d.hidden.map((h) => ({ ...h, rect: rect(h.rect) })));
    drafts.potions.push(...d.potions.map((p) => ({ ...p, pos: at(p.pos) })));
    drafts.shrines.push(...d.shrines.map((s) => ({ ...s, base: at(s.base) })));
    drafts.seeds.push(...d.seeds.map((s) => ({ ...s, pos: at(s.pos) })));
    drafts.winds.push(...d.winds.map((w) => ({ ...w, rect: rect(w.rect) })));
    drafts.sparks.push(...d.sparks.map((s) => ({ ...s, pos: at(s.pos) })));
    sections.push({ id: chunk.id, bottom, top: bottom + level.height });
    bottom += level.height;
  });
  if (!spawn) throw new Error(`chunk ${chunks[0].id}: no spawn`);
  return { width, height: bottom, solids, spawn, entities: entitiesOf({ ...drafts, sections }), entry: chunks[0].entry ?? NO_POWERS, ...(chunks[0].sick && { sick: true }) };
}
