import { describe, expect, it } from 'vitest';
import { musicKeyAt } from '../../audio/music';
import { BIOME_3 } from '../../level/biome-3';
import { checkWorld, MAX_LEVEL_TILES } from '../../level/check';
import { loadWorld, WORLDS, type WorldId } from '../../level/worlds';
import { respawned, stepRun } from '../../sim/run';
import { GAMER_START, NEW_CLIMB, startRun, type RunState } from '../../sim/run-types';
import { DEFAULT_TUNING } from '../../sim/tuning';
import { IDLE_FRAME, type InputFrame } from '../../sim/types';
import { parseSave, saveOf } from '../../store/save';

const IDS = (Object.keys(WORLDS) as WorldId[]).filter((id) => id.startsWith('biome-3'));
const world = loadWorld('biome-3');

const OPEN = '#................#';
const THORNED = '#^...............#';
const K_TOP = BIOME_3.findIndex(({ id }) => id === '3k-ruin');

describe('Biome 3', () => {
  it('passes every layout rule, whole and by section', () => {
    expect(IDS.map((id) => [id, checkWorld(WORLDS[id], { maxHeight: MAX_LEVEL_TILES })])).toEqual(IDS.map((id) => [id, []]));
  });

  it('keeps the seam rows, top first, so the sections meet whoever authors them', () => {
    const foot = (thorned: boolean) => [OPEN, '#............L...#', thorned ? '#^........########' : '#.........########', thorned ? THORNED : OPEN];
    expect(BIOME_3.slice(1).map(({ rows }) => rows.slice(-4))).toEqual(BIOME_3.slice(1).map((_, i) => foot(i === K_TOP)));
    expect(BIOME_3.slice(0, -1).map(({ rows }) => rows[0])).toEqual(BIOME_3.slice(0, -1).map((_, i) => (i === K_TOP ? THORNED : OPEN)));
  });

  it('names music for every section, and leaves the last tiles to the pad', () => {
    const { sections } = world.entities;
    expect([...new Set(sections.map(({ bottom }) => musicKeyAt(sections, bottom, null)))]).not.toContain('climb');
    expect(musicKeyAt(sections, world.height - 2, null)).toBe('cap');
  });

  it('starts every section above the first sick, alone, at its lantern, on a Continue and after a death', () => {
    for (const { id } of world.entities.sections.slice(1)) {
      const { index } = world.entities.lanterns.find((lantern) => lantern.id === `${id}:0`)!;
      const run = startRun(world, { ...NEW_CLIMB, checkpoint: index });
      const resumed = parseSave(JSON.stringify(saveOf(run, world, 'biome-3', 0)), world, 'biome-3')!;
      const alone = loadWorld(`biome-3-${id[1]}` as WorldId);
      expect([run, respawned(run, world), startRun(world, resumed.start), startRun(alone, NEW_CLIMB)].map(({ sick }) => sick?.path), id).toEqual([[], [], [], []]);
    }
  });

  it('starts sick at the bottom, in Normal and after a Gamer death', () => {
    const runs = [startRun(world, NEW_CLIMB), respawned(startRun(world, GAMER_START), world)];
    expect(runs.map((run) => [run.player.pos, run.sick?.path])).toEqual([[world.spawn, []], [world.spawn, []]]);
  });

  it('keeps the shadow behind Umbo from his first step, with no dash, through lantern light and while he stands', () => {
    let run: RunState = startRun(world, NEW_CLIMB);
    const trail = [run.player.pos];
    const step = (move: InputFrame['move']) => (run = stepRun(run, { ...IDLE_FRAME, move }, world, DEFAULT_TUNING));
    for (let i = 0; i < 240; i++) {
      step(i < 60 ? 1 : 0);
      if (run.player.pos.x !== trail.at(-1)!.x) trail.push(run.player.pos);
    }
    expect(trail.length).toBeGreaterThan(30);
    expect([run.player.mode.kind, run.sick?.path]).toEqual(['grounded', trail]);
  });
});
