import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { stepRun } from '../../sim/run';
import { startRun, stateAt, type RunState } from '../../sim/run-types';
import type { InputFrame } from '../../sim/types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const section = world.entities.sections.find((s) => s.id === '2d-gills')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2d-gills:'));
const inSection = <T extends { readonly pos: { readonly y: number } }>(list: readonly T[]) =>
  list.filter((e) => e.pos.y >= section.bottom && e.pos.y < section.top);
/** The last ledge on the left, a seam row of the section's top. */
const TOP_LEDGE = 719;
/** The keys the main route drinks, one room each: Wisp, Feather, Lumen then Wisp, Lumen then Feather. */
const CLEAR_POTIONS = ['wisp', 'feather', 'lumen', 'wisp', 'lumen', 'feather'];
/** The sockets, each off the way on: on a step under the Feather's floor, in a pocket on the lid beside the middle hole, and at the end of a tunnel right of the top hole. */
const SOCKETS = [547, 607, 674];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.base.y] : []));
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const count = (events: Events, kind: Events[number]['kind']) => events.filter((e) => e.kind === kind).length;

describe('2d-gills, the gills', () => {
  it('has fixed lanterns at 522, 588 and 639, and a socket off the way on between each pair and above the last', () => {
    expect(ours(world.entities.lanterns).map((l) => [l.base.y, l.dormant])).toEqual([
      [522, false],
      [547, true],
      [588, false],
      [607, true],
      [639, false],
      [674, true],
    ]);
  });

  it('has six keys, two decoys, two sparks and two seeds', () => {
    expect(inSection(world.entities.potions).map((p) => p.kind)).toEqual(['wisp', 'feather', 'lumen', 'ember', 'wisp', 'lumen', 'wisp', 'feather']);
    expect(ours(world.entities.sparks)).toHaveLength(2);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-2-d-gills-clear', 'biome-2-d-gills-secrets']) {
    it(`${name} starts at the entry lantern with the dash and the glide and ends on the top ledge, with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', powers: { dash: true, glide: true } });
      expect(count(events, 'died')).toBe(0);
      expect(trace.every((run) => run.player.pos.y >= section.bottom && run.player.pos.y < section.top)).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(TOP_LEDGE);
    });
  }

  it('drinks the six keys on the main route and carries its one spark past every socket', () => {
    const { events, end } = play('biome-2-d-gills-clear');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(count(events, 'sparkTaken')).toBe(1);
    expect(kindled(events)).toEqual([]);
    expect(end).toMatchObject({ mode: 'normal', sparks: 1 });
    expect(count(events, 'seedTaken')).toBe(0);
  });

  it('kindles the first socket with the first spark, then carries the second past the middle socket to the last', () => {
    const { events } = play('biome-2-d-gills-secrets');
    expect(potionsTaken(events)).toEqual(CLEAR_POTIONS);
    expect(count(events, 'sparkTaken')).toBe(2);
    expect(kindled(events)).toEqual([SOCKETS[0], SOCKETS[2]]);
    expect(count(events, 'seedTaken')).toBe(2);
  });

  describe('each socket stays dark on natural play past it with the spark', () => {
    const { replay, trace } = play('biome-2-d-gills-clear');
    const frame = (move: -1 | 0 | 1, jumpHeld: boolean, jumpPressed: boolean, dash = false): InputFrame => ({ move, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
    const IDLE = frame(0, false, false);
    /** Where the clear replay first lands on `y` with the spark, left to stop. */
    const restAt = (y: number): RunState => {
      let run = trace.find((r, i) => i > 0 && r.player.mode.kind === 'grounded' && r.player.pos.y === y && trace[i - 1]!.player.mode.kind !== 'grounded')!;
      for (let n = 0; n < 120 && run.player.vel.x !== 0; n++) run = stepRun(run, IDLE, world, replay.tuning);
      return run;
    };
    const DELAYS = [0, 6, 12, 18, 24, 36, 48];
    /**
     * Natural moves toward the next ledge: jumps (wait-then-steer, run-up, steer-then-let-go), jumps that dash on the way
     * and dashes from the ledge, walk-offs with and without the glide, and jumps that turn back in the air, with full and
     * short holds. Each is played to its first landing and then let go for 60 steps.
     */
    const tries = (dir: -1 | 1) => [
      ...DELAYS.flatMap((v) =>
        [999, 29].flatMap((hold) => [
          (t: number) => frame(t < v ? 0 : dir, t < hold, t === 0),
          (t: number) => frame(dir, t >= v && t - v < hold, t === v),
          (t: number) => frame(t < v ? dir : 0, t < hold, t === 0),
          (t: number) => frame(dir, t < hold, t === 0, t === v + 6),
          (t: number) => frame(v + 6 > t ? dir : (-dir as -1 | 1), t < hold, t === 0),
        ]),
      ),
      ...DELAYS.flatMap((v) => [(t: number) => frame(dir, false, false, t === v), (t: number) => frame(dir, t >= v, false)]),
      () => frame(dir, false, false),
    ];
    it('lights the middle socket for a spark carried over the hole into its pocket with a run-up jump', () => {
      const lantern = world.entities.lanterns.find((l) => l.dormant && l.base.y === SOCKETS[1])!;
      let run = restAt(607);
      const inputs = [...Array(10).fill(frame(-1, false, false)), ...Array(10).fill(IDLE), ...Array(12).fill(frame(1, false, false)), frame(1, true, true), ...Array(15).fill(frame(1, true, false)), ...Array(172).fill(frame(1, false, false)), ...Array(30).fill(IDLE)];
      for (const input of inputs) run = stepRun(run, input, world, replay.tuning);
      expect(run.mode === 'normal' && stateAt(run.lit, lantern.index)).toBe(true);
    });

    /** Each socket, and the ledges around it with the way the route goes on from each. */
    const cases: [number, [number, -1 | 1][]][] = [
      [SOCKETS[0]!, [[547, 1], [550, -1], [553, 1]]],
      [SOCKETS[1]!, [[607, -1], [610, 1], [613, 1]]],
      [SOCKETS[2]!, [[674, -1], [677, -1], [680, 1]]],
    ];
    for (const [socket, froms] of cases) {
      it(`leaves the socket at ${socket} dark on the way on from ${froms.map(([y]) => y).join(', ')}`, () => {
        const lantern = world.entities.lanterns.find((l) => l.dormant && l.base.y === socket)!;
        const lit: string[] = [];
        for (const [from, dir] of froms) {
          const rest = restAt(from);
          expect(rest.mode === 'normal' && rest.sparks).toBe(1);
          for (const [n, input] of tries(dir).entries()) {
            let run = rest;
            let left = false;
            let landed = -1;
            for (let t = 0; t < 600 && run.player.mode.kind !== 'dead' && (landed < 0 || t < landed + 60); t++) {
              run = stepRun(run, landed < 0 ? input(t) : IDLE, world, replay.tuning);
              if (run.player.mode.kind !== 'grounded') left = true;
              else if (left && landed < 0) landed = t;
            }
            if (run.mode === 'normal' && stateAt(run.lit, lantern.index)) lit.push(`${from} dir ${dir} try ${n}`);
          }
        }
        expect(lit).toEqual([]);
      });
    }
  });
});
