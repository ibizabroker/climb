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
/** The ledge under the gap in the crown's floor, where the potion climb above the middle lantern ends. */
const CROWN_LEDGE = 669;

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
  it('keeps the placeholder lantern ids: the gauntlet base, its middle, and the crown', () => {
    expect(ours(world.entities.lanterns).map((l) => l.id)).toEqual(['e-crown:0', 'e-crown:1', 'e-crown:2']);
    const [base, middle, top] = ours(world.entities.lanterns).map((l) => l.base.y);
    expect(base! - section.bottom).toBeLessThan(5);
    expect(middle! - base!).toBeGreaterThan(40);
    expect(section.top - top!).toBeGreaterThan(20);
  });

  it('puts the crown shrine near the top and two seeds in the section', () => {
    expect(crown.base.y).toBeGreaterThan(section.top - 5);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-1-e-crown-clear', 'biome-1-e-crown-secrets']) {
    it(`${name} starts at the entry lantern with the dash and ends grounded at the crown with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: lantern('e-crown:0').index, powers: { dash: true } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(events.filter((e) => e.kind === 'biomeFinished')).toHaveLength(1);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(crown.base.y);
    });
  }

  it('climbs above the middle lantern on potions, Lumen, Feather, Lumen, then Feather, and takes no seed', () => {
    const { events } = play('biome-1-e-crown-clear');
    expect(potionsTaken(events)).toEqual(['lumen', 'feather', 'lumen', 'feather']);
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
    expect(events.some((e) => e.kind === 'dashed')).toBe(true);
  });

  it('takes a potion before each seed of the section on the secrets replay', () => {
    const { events } = play('biome-1-e-crown-secrets');
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
    const picks = events.filter((e) => e.kind === 'potionTaken' || e.kind === 'seedTaken');
    for (const [i, pick] of picks.entries()) if (pick.kind === 'seedTaken') expect(picks[i - 1]?.kind).toBe('potionTaken');
  });

  it('climbs from the middle lantern to the crown ledge on the upper replay, as a start at e-crown:1 does', () => {
    const { replay, trace, events } = play('biome-1-e-crown-upper');
    expect(replay.start).toEqual(startAtLantern(world, 'e-crown:1'));
    expect(events.filter((e) => e.kind === 'died')).toEqual([]);
    expect(trace.some((run) => standsAt(run, CROWN_LEDGE))).toBe(true);
  });

  it('retries the potion climb after a death on the second Lumen ladder: every pod is back and the same inputs climb again', () => {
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
      climbed ||= standsAt(run, CROWN_LEDGE);
    }
    expect(climbed).toBe(true);
  });
});
