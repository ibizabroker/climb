import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { stepRun } from '../../sim/run';
import { startRun, type RunState } from '../../sim/run-types';
import { sparkCount } from '../../sim/sparks';
import type { InputFrame } from '../../sim/types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2c-vault')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2c-vault:'));
const inSection = <T extends { readonly pos: { readonly y: number } }>(list: readonly T[]) =>
  list.filter((e) => e.pos.y >= section.bottom && e.pos.y < section.top);
/** The last ledge on the left, a seam row of the section's top. */
const TOP_LEDGE = 519;
/** The keys the main route drinks: Lumen for the dark vault, then Wisp for each of the two crossings past the shrine. */
const CLEAR_POTIONS = ['lumen', 'wisp', 'wisp'];

/** Plays the replay `name`, carrying `sparks` from its start when given. */
function play(name: string, sparks = 0) {
  const parsed = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed).replay;
  const replay = parsed.start.mode === 'normal' ? { ...parsed, start: { ...parsed.start, sparks: sparkCount(sparks) } } : parsed;
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

const kindled = (events: ReturnType<typeof play>['events']) =>
  events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.base.y] : []));
const potionsTaken = (events: ReturnType<typeof play>['events']) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));

describe('2c-vault, the Gill Vault', () => {
  it('has fixed lanterns 90 tiles apart, with a socket before the long glide and one before the last crossing', () => {
    expect(ours(world.entities.lanterns).map((l) => [l.id, l.base.y, l.dormant])).toEqual([
      ['2c-vault:0', 342, false],
      ['2c-vault:1', 397, true],
      ['2c-vault:2', 432, false],
      ['2c-vault:3', 449, true],
    ]);
  });

  it('holds the glide shrine near tile 370, in the hall above the dark vault', () => {
    const glide = world.entities.shrines.filter((s) => s.kind === 'power' && s.power === 'glide');
    expect(glide.map((s) => s.base.y)).toEqual([371]);
  });

  it('has five pods, two of them decoys, one spark and two seeds', () => {
    expect(inSection(world.entities.potions).map((p) => p.kind)).toEqual(['lumen', 'wisp', 'ember', 'wisp', 'lumen']);
    expect(ours(world.entities.sparks)).toHaveLength(1);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-2-c-vault-clear', 'biome-2-c-vault-secrets']) {
    it(`${name} starts at the entry lantern with only the dash and ends on the top ledge gliding, with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', powers: { dash: true, glide: false } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(end.powers.glide).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(TOP_LEDGE);
    });
  }

  it('drinks only the three keys on the main route, and takes no seed and no spark', () => {
    const { events } = play('biome-2-c-vault-clear');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(events.some((e) => e.kind === 'seedTaken' || e.kind === 'sparkTaken')).toBe(false);
  });

  it('lets a spark carried along the main route pass the socket at 397 and light the one at 449', () => {
    expect(kindled(play('biome-2-c-vault-clear', 1).events)).toEqual([449]);
  });

  it('has no Feather, since its float crosses either Wisp crossing without the Wisp', () => {
    expect(inSection(world.entities.potions).filter((p) => p.kind === 'feather')).toEqual([]);
  });

  it('keeps a miss off the block at 460 in the pocket at 457 with the stick and any glide still held, short of the last crossing', () => {
    const { replay, trace } = play('biome-2-c-vault-clear');
    const frame = (move: InputFrame['move'], jumpHeld: boolean, jumpPressed: boolean): InputFrame => ({ move, jumpHeld, jumpPressed, dashHeld: false, dashPressed: false });
    const settle = (run: RunState, move: InputFrame['move']) => {
      for (let t = 0; t < 40; t++) run = stepRun(run, frame(move, false, false), world, replay.tuning);
      while (run.player.vel.x !== 0) run = stepRun(run, frame(0, false, false), world, replay.tuning);
      return run;
    };
    const landed = trace.find((run) => run.player.mode.kind === 'grounded' && run.player.pos.y === 460)!;
    const rests = [settle(landed, 0), settle(landed, 1)];
    const misses: Record<string, (t: number) => InputFrame> = {};
    for (const walk of [20, 32, 48, 64, 96, 300]) misses[`walk left ${walk} steps`] = (t) => frame(t < walk ? -1 : 0, false, false);
    for (let hold = 1; hold <= 15; hold++) misses[`jump ${hold} steps holding left`] = (t) => frame(-1, t < hold, t === 0);
    for (const late of [30, 45, 46, 47, 60]) misses[`full jump, left from step ${late}`] = (t) => frame(t < late ? 0 : -1, t < 27, t === 0);
    misses['walk left gliding'] = () => frame(-1, true, false);
    for (const late of [66, 80, 100]) misses[`full jump gliding, left from step ${late}`] = (t) => frame(t < late ? 0 : -1, true, t === 0);
    const backOnBlock = (run: RunState) => run.player.pos.y === 460 && run.player.pos.x >= 15.6;
    const outcomes = rests.flatMap((rest) =>
      Object.entries(misses).map(([name, input]) => {
        const miss = `${name} from x ${rest.player.pos.x.toFixed(2)}`;
        let run = rest;
        let left = false;
        let landedAt: number | null = null;
        for (let t = 0; t < 600; t++) {
          run = stepRun(run, input(t), world, replay.tuning);
          if (run.player.mode.kind === 'dead') return `${miss}: dies`;
          if (run.player.mode.kind !== 'grounded') left = true;
          else if (left && landedAt === null && !backOnBlock(run)) landedAt = t;
          if (landedAt !== null && t === landedAt + 60) {
            const kept = run.player.mode.kind === 'grounded' && run.player.pos.y >= 457;
            return kept ? null : `${miss}: ${run.player.mode.kind} at ${run.player.pos.y.toFixed(2)} 60 steps after landing`;
          }
        }
        return left ? `${miss}: never lands` : null;
      }),
    );
    expect(outcomes.filter((miss) => miss !== null)).toEqual([]);
  });

  it('takes both seeds and the spark on the secrets replay, and kindles the socket before the long glide', () => {
    const { events } = play('biome-2-c-vault-secrets');
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(1);
    expect(kindled(events)).toEqual([397]);
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
  });
});
