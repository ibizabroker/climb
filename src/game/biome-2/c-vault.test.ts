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

describe('2c-vault, the Gill Vault', () => {
  it('lets a spark carried along the main route pass the socket at 397 and light the one at 449', () => {
    expect(kindled(play('biome-2-c-vault-clear', 1).events)).toEqual([449]);
  });

  it('has no Feather, since its float crosses either Wisp crossing without the Wisp', () => {
    const { bottom, top } = world.entities.sections.find((section) => section.id === '2c-vault')!;
    const inside = world.entities.potions.filter(({ pos }) => pos.y >= bottom && pos.y < top);
    expect(inside.filter((potion) => potion.kind === 'feather')).toEqual([]);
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
    for (const walk of [32, 300]) misses[`walk left ${walk} steps`] = (t) => frame(t < walk ? -1 : 0, false, false);
    for (const hold of [1, 8, 15]) misses[`jump ${hold} steps holding left`] = (t) => frame(-1, t < hold, t === 0);
    for (const late of [30, 46, 60]) misses[`full jump, left from step ${late}`] = (t) => frame(t < late ? 0 : -1, t < 27, t === 0);
    misses['walk left gliding'] = () => frame(-1, true, false);
    for (const late of [80]) misses[`full jump gliding, left from step ${late}`] = (t) => frame(t < late ? 0 : -1, true, t === 0);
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
});
