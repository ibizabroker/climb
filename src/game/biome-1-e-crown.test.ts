import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { worldNamed } from './worlds';
import { runEvents } from '../sim/events';
import { startAtLantern } from '../sim/lanterns';
import { playReplay } from '../sim/replay';
import { DYING_STEPS, stepRun } from '../sim/run';
import { startRun, type RunState } from '../sim/run-types';
import type { InputFrame } from '../sim/types';
import { loadWorld } from '../level/worlds';

const world = loadWorld('biome-1');
const section = world.entities.sections.find((s) => s.id === 'e-crown')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('e-crown:'));
const crown = world.entities.shrines.find((s) => s.kind === 'crown')!;
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;
/** The last lantern's floor, where the potion rooms above the lantern at 618 end and the finale begins. */
const CROWN_FLOOR = 809;
/** The potions the main route drinks, in order: the pods are few, and each is a room's key. */
const CLEAR_POTIONS = ['lumen', 'lumen', 'wisp', 'wisp', 'wisp', 'feather', 'feather', 'lumen', 'wisp', 'lumen', 'wisp'];
/** The secrets replay drinks Lumen first for the seed ladder, and Ember above the Feather ledges for the seed beside the wall. */
const SECRETS_POTIONS = ['lumen', ...CLEAR_POTIONS.slice(0, 6), 'ember', ...CLEAR_POTIONS.slice(6)];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

const potionsTaken = (events: ReturnType<typeof play>['events']) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const standsAt = (run: RunState, y: number) => run.player.mode.kind === 'grounded' && run.player.pos.y === y;

describe('e-crown, the gauntlet and the crown', () => {
  it('has six lanterns: the gauntlet base, the one under the potion rooms, one before each later act, and the crown', () => {
    expect(ours(world.entities.lanterns).map((l) => l.id)).toEqual(['e-crown:0', 'e-crown:1', 'e-crown:2', 'e-crown:3', 'e-crown:4', 'e-crown:5']);
    const heights = ours(world.entities.lanterns).map((l) => l.base.y);
    expect(heights[0]! - section.bottom).toBeLessThan(5);
    expect(heights[1]).toBe(618);
    expect(section.top - heights[5]!).toBeGreaterThan(20);
    for (const [i, y] of heights.entries()) if (i > 1) expect(y - heights[i - 1]!).toBeLessThanOrEqual(70);
  });

  it('puts the crown shrine near the top and two seeds in the section', () => {
    expect(crown.base.y).toBeGreaterThan(section.top - 5);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-1-e-crown-clear', 'biome-1-e-crown-secrets']) {
    it(`${name} starts at the entry lantern with the dash and ends grounded at the crown with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: lantern('e-crown:0').index, powers: { dash: true, glide: false } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(events.filter((e) => e.kind === 'biomeFinished')).toHaveLength(1);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(crown.base.y);
    });
  }

  it('drinks eleven potions on the main route, in the rooms\' order, and takes no seed', () => {
    const { events } = play('biome-1-e-crown-clear');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
    expect(events.some((e) => e.kind === 'dashed')).toBe(true);
  });

  it('takes a potion before each seed of the section on the secrets replay', () => {
    const { events } = play('biome-1-e-crown-secrets');
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
    const picks = events.filter((e) => e.kind === 'potionTaken' || e.kind === 'seedTaken');
    for (const [i, pick] of picks.entries()) if (pick.kind === 'seedTaken') expect(picks[i - 1]?.kind).toBe('potionTaken');
    expect(potionsTaken(events)).toEqual(SECRETS_POTIONS);
  });

  it('climbs from the lantern at 618 to the crown\'s floor on the upper replay, as a start at e-crown:1 does', () => {
    const { replay, trace, events } = play('biome-1-e-crown-upper');
    expect(replay.start).toEqual(startAtLantern(world, 'e-crown:1'));
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
    expect(trace.some((run) => standsAt(run, CROWN_FLOOR))).toBe(true);
  });

  it('retries the potion rooms after a death on the second Lumen run: every pod is back and the same inputs climb again', () => {
    const { replay, trace } = play('biome-1-e-crown-upper');
    const onLadder = trace.findIndex((run) => run.potion?.kind === 'lumen' && run.player.pos.y > 646 && standsAt(run, run.player.pos.y));
    expect(onLadder).toBeGreaterThan(0);
    const idle: InputFrame = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
    const there = trace[onLadder]!;
    let run: RunState = { ...there, player: { ...there.player, mode: { kind: 'dead', cause: 'thorns' } }, phase: { kind: 'dying', steps: 0 } };
    for (let i = 0; i < DYING_STEPS; i++) run = stepRun(run, idle, world, replay.tuning);
    const fresh = startRun(world, replay.start);
    expect(run.potion).toBeNull();
    expect(run.potionSpots).toEqual(fresh.potionSpots);
    expect(run.crumblers).toEqual(fresh.crumblers);
    expect(run.player).toEqual(fresh.player);
    let climbed = false;
    for (const frame of replay.frames) {
      run = stepRun(run, frame, world, replay.tuning);
      expect(run.player.mode.kind).not.toBe('dead');
      climbed ||= standsAt(run, CROWN_FLOOR);
    }
    expect(climbed).toBe(true);
  });
});
