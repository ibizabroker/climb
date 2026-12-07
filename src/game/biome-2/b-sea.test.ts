import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../../debug/replay-json';
import { loadWorld } from '../../level/worlds';
import { runEvents } from '../../sim/events';
import { playReplay } from '../../sim/replay';
import { stepRun } from '../../sim/run';
import { startRun, stateAt, type RunState } from '../../sim/run-types';
import { DEFAULT_TUNING } from '../../sim/tuning';
import type { InputFrame } from '../../sim/types';
import { worldNamed } from '../worlds';

const world = loadWorld('biome-2');
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world).map((event) => ({ ...event, at: run })));
  return { replay, trace, events, end: trace.at(-1)! };
}


describe('2b-sea, the Cap Sea', () => {
  describe('a miss in the crosswind band above M', () => {
    const socket = lantern('2b-sea:3');
    /** Where the clear replay comes to rest on first landing at `y`, still carrying the first spark. */
    const restAt = (y: number) => {
      const { trace } = play('biome-2-b-sea-clear');
      let run = trace.find((r) => r.player.mode.kind === 'grounded' && r.player.pos.y === y)!;
      for (let n = 0; n < 60 && run.player.vel.x !== 0; n++) run = stepRun(run, input(0, false, false), world, DEFAULT_TUNING);
      return run;
    };
    const input = (move: -1 | 0 | 1, jumpHeld: boolean, jumpPressed: boolean): InputFrame => ({ move, jumpHeld, jumpPressed, dashHeld: false, dashPressed: false });
    /**
     * Steps `frameAt`, told whether the feet have left the ground yet, until they land again and then for `tail` steps
     * more with the same input. Returns the first landing, the end, whether the socket was lit on any step on the
     * way (a death included), and whether Umbo died. The tail outlasts every outcome: the last miss that holds left
     * into the thorn wall dies 123 steps after landing, and nothing changes from 130 steps on.
     */
    const fall = (start: RunState, frameAt: (t: number, left: boolean) => InputFrame, tail = 300) => {
      let run = start;
      let left = false;
      let landing: RunState | null = null;
      let lit = false;
      let died = false;
      for (let t = 0; t < 1200 && (landing === null || run.step <= landing.step + tail); t++) {
        run = stepRun(run, frameAt(t, left), world, DEFAULT_TUNING);
        if (run.mode === 'normal' && stateAt(run.lit, socket.index)) lit = true;
        if (run.phase.kind === 'dying') died = true;
        if (run.player.mode.kind !== 'grounded') left = true;
        else if (left && landing === null) landing = run;
      }
      return { landing, end: run, lit, died };
    };
    const dashing = (jumpHeld: boolean, jumpPressed: boolean, dash: boolean): InputFrame => ({ move: -1, jumpHeld, jumpPressed, dashHeld: dash, dashPressed: dash });
    const keptSpark = (run: RunState) => run.mode === 'normal' && run.sparks === 1 && !stateAt(run.lit, socket.index);

    it('lets an idle Umbo live with the first spark when the crumbler at 236 drops under him', () => {
      const rest = restAt(236);
      expect(keptSpark(rest)).toBe(true);
      const { landing, end, lit, died } = fall(rest, () => input(0, false, false));
      expect(landing!.player.pos.y).toBeLessThan(236);
      expect(lit).toBe(false);
      expect(died).toBe(false);
      expect(keptSpark(end)).toBe(true);
    });

    it('lands Umbo on 227 when he steers toward 239 as the crumbler drops, walks him right into the thorns to die, and keeps the carried spark through the death', () => {
      const { landing, end, lit, died } = fall(restAt(236), (_, left) => input(left ? 1 : 0, false, false));
      expect(landing!.player.pos.y).toBe(227);
      expect(lit).toBe(false);
      expect(died).toBe(true);
      expect(keptSpark(end)).toBe(true);
    });

    it('never lights 230 on a miss from 233, keeps the first spark through every miss that lets go of left, and lets every miss that holds left die on the thorn wall', () => {
      const rest = restAt(233);
      type Strategy = (t: number) => InputFrame;
      const missed = (strategies: Strategy[]) =>
        strategies.map((s) => fall(rest, s)).filter(({ landing }) => landing?.player.pos.y !== 236);
      const holdLeft: Strategy[] = [];
      for (let r = 0; r < 40; r += 13) holdLeft.push((t) => input(-1, t >= r, t === r));
      for (let a = 0; a < 60; a += 20) holdLeft.push((t) => input(t < a ? 0 : -1, true, t === 0));
      for (let h = 1; h < 40; h += 13) holdLeft.push((t) => input(-1, t < h, t === 0));
      const jumpDashes: Strategy[] = [];
      for (let h = 8; h <= 32; h += 12) for (let k = 4; k <= 44; k += 10) jumpDashes.push((t) => dashing(t < h, t === 0, t === k));
      const letGo: Strategy[] = [];
      for (let b = 0; b < 60; b += 20) letGo.push((t) => input(t < b ? -1 : 0, true, t === 0));
      const dashMisses = missed(jumpDashes);
      const held = [...missed(holdLeft), ...dashMisses];
      const released = missed(letGo);
      const misses = [...held, ...released];
      const where = (list: typeof misses) => list.map(({ landing }) => landing?.player.pos);
      expect(where(misses.filter(({ lit }) => lit))).toEqual([]);
      expect(where(misses.filter(({ died, end }) => !died && !keptSpark(end)))).toEqual([]);
      expect(where(released.filter(({ died }) => died))).toEqual([]);
      expect(where(held.filter(({ died }) => !died))).toEqual([]);
      expect(released.length).toBeGreaterThan(0);
      expect(dashMisses.length).toBeGreaterThan(0);
    });
  });
});
