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
const section = world.entities.sections.find((s) => s.id === '2b-sea')!;
const ours = <T extends { readonly id: string }>(list: readonly T[]) => list.filter((e) => e.id.startsWith('2b-sea:'));
const inSection = (y: number) => y >= section.bottom && y < section.top;
const lantern = (id: string) => world.entities.lanterns.find((l) => l.id === id)!;
/** Each room's key, bottom first, as [pod, height]: Feather with the wind, Wisp under the roof, Feather both ways, Lumen's ladder, the carried Wisp, Feather in two winds. */
const KEYS = [['feather', 178], ['wisp', 194], ['feather', 205], ['lumen', 215], ['wisp', 254], ['feather', 293]] as const;
/** The Ember beside the first Feather replaces it. The Feather beside the first Wisp floats into the thorn roof over the lantern. */
const DECOYS = [['ember', 178], ['feather', 194]] as const;
/** The seam ledge, where 2c-vault's entry lantern is one hop up. */
const TOP_LEDGE = 339;
/** Where the clear replay stands beside a socket with the first spark still carried: the floor under the step at 206, and M beside the ledge at 230. */
const PASSED = [205, 230];

function play(name: string) {
  const { replay } = parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), worldNamed);
  const trace = playReplay(replay, world);
  const runs = [startRun(world, replay.start), ...trace];
  const events = trace.flatMap((run, i) => runEvents(runs[i]!, run, world).map((event) => ({ ...event, at: run })));
  return { replay, trace, events, end: trace.at(-1)! };
}

type Events = ReturnType<typeof play>['events'];
const potionsTaken = (events: Events) => events.flatMap((e) => (e.kind === 'potionTaken' ? [e.potion] : []));
const kindled = (events: Events) => events.flatMap((e) => (e.kind === 'lanternKindled' ? [world.entities.lanterns[e.lantern]!.id] : []));
const pods = () => world.entities.potions.filter((p) => inSection(p.pos.y)).map((p) => [p.kind, Math.floor(p.pos.y)]);

describe('2b-sea, the Cap Sea', () => {
  it('has fixed lanterns at 152, 194 and 254, sockets at 206 and 230 between the first two, and one at 269 above', () => {
    const lanterns = ours(world.entities.lanterns).map((l) => [l.id, l.base.y, l.dormant]);
    expect(lanterns).toEqual([
      ['2b-sea:0', 152, false],
      ['2b-sea:1', 194, false],
      ['2b-sea:2', 206, true],
      ['2b-sea:3', 230, true],
      ['2b-sea:4', 254, false],
      ['2b-sea:5', 269, true],
    ]);
  });

  it('has two sparks for three sockets, the first on the main line and the second on a hidden ledge', () => {
    expect(ours(world.entities.sparks).map((s) => s.pos.y)).toEqual([175.5, 227.5]);
  });

  // The plan asks for at most one main-route pod per 30 tiles. The section breaks that on purpose at the bottom: Feather,
  // Wisp, Feather and Lumen are taught and tested in four short rooms from 178 to 215, and the upper half spaces its
  // two keys 39 tiles apart.
  it('holds six keys and two decoys where the rooms put them, with four keys in the 37 tiles from 178 to 215', () => {
    expect(pods().sort()).toEqual([...KEYS, ...DECOYS].map(([kind, y]) => [kind, y]).sort());
    const keyHeights = KEYS.map(([, y]) => y);
    expect(keyHeights.slice(1).map((y, i) => y - keyHeights[i]!)).toEqual([16, 11, 10, 39, 39]);
    expect(ours(world.entities.seeds)).toHaveLength(2);
  });

  for (const name of ['biome-2-b-sea-clear', 'biome-2-b-sea-secrets']) {
    it(`${name} starts at the entry lantern with the dash and ends on the seam ledge with no death`, () => {
      const { replay, trace, events, end } = play(name);
      expect(replay.start).toMatchObject({ mode: 'normal', checkpoint: lantern('2b-sea:0').index, powers: { dash: true, glide: false } });
      expect(events.filter((e) => e.kind === 'died')).toEqual([]);
      expect(trace.every((run) => run.player.pos.y >= section.bottom)).toBe(true);
      expect(end.player.mode.kind).toBe('grounded');
      expect(end.player.pos.y).toBe(TOP_LEDGE);
    });
  }

  it('drinks only the keys on the clear replay, in the rooms\' order, and takes no seed', () => {
    const { events } = play('biome-2-b-sea-clear');
    expect(potionsTaken(events)).toEqual(KEYS.map(([kind]) => kind));
    expect(events.some((e) => e.kind === 'seedTaken')).toBe(false);
  });

  it('carries the first spark past both lower sockets on the clear replay and lights the socket at 269 with it', () => {
    const { trace, events } = play('biome-2-b-sea-clear');
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(1);
    expect(kindled(events)).toEqual(['2b-sea:5']);
    for (const y of PASSED) {
      const standing = trace.filter((run) => run.player.mode.kind === 'grounded' && run.player.pos.y === y);
      expect(standing.length).toBeGreaterThan(0);
      expect(standing.every((run) => run.mode === 'normal' && run.sparks === 1)).toBe(true);
    }
    const lit = events.find((e) => e.kind === 'lanternKindled')!;
    expect(lit.at.player.pos.y).toBe(269);
  });

  it('spends the first spark on the step at 206 on the secrets replay, fetches the second off Lumen\'s ladder for the ledge above it, and takes both seeds', () => {
    const { events } = play('biome-2-b-sea-secrets');
    expect(potionsTaken(events)).toEqual(KEYS.map(([kind]) => kind));
    expect(events.filter((e) => e.kind === 'sparkTaken')).toHaveLength(2);
    expect(kindled(events)).toEqual(['2b-sea:2', '2b-sea:3']);
    const seeds = events.flatMap((e) => (e.kind === 'seedTaken' ? [world.entities.seeds[e.seed]!.id] : []));
    expect(seeds.sort()).toEqual(ours(world.entities.seeds).map((s) => s.id).sort());
  });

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
    const lightsSocket = (run: RunState) => run.mode === 'normal' && stateAt(run.lit, socket.index);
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
      for (let r = 0; r < 40; r += 2) holdLeft.push((t) => input(-1, t >= r, t === r));
      for (let a = 0; a < 60; a += 3) holdLeft.push((t) => input(t < a ? 0 : -1, true, t === 0));
      for (let h = 1; h < 40; h += 2) holdLeft.push((t) => input(-1, t < h, t === 0));
      const jumpDashes: Strategy[] = [];
      for (let h = 8; h <= 32; h += 4) for (let k = 4; k <= 44; k += 4) jumpDashes.push((t) => dashing(t < h, t === 0, t === k));
      const letGo: Strategy[] = [];
      for (let b = 0; b < 60; b += 3) letGo.push((t) => input(t < b ? -1 : 0, true, t === 0));
      const dashMisses = missed(jumpDashes);
      const held = [...missed(holdLeft), ...dashMisses];
      const released = missed(letGo);
      const misses = [...held, ...released];
      const where = (list: typeof misses) => list.map(({ landing }) => landing?.player.pos);
      expect(where(misses.filter(({ lit }) => lit))).toEqual([]);
      expect(where(misses.filter(({ died, end }) => !died && !keptSpark(end)))).toEqual([]);
      expect(where(released.filter(({ died }) => died))).toEqual([]);
      expect(where(held.filter(({ died }) => !died))).toEqual([]);
      expect(released.length).toBeGreaterThan(15);
      expect(dashMisses.length).toBeGreaterThan(50);
    });

    /** A jump that lands on 236 is no miss. In the two cases below, Umbo with left held leaves the 2-wide crumbler 33 and 38 steps after landing and lights the socket 61 and 66 steps after landing. A drop toward the wall lights it from x 5.5 or less. */
    it('accepts lighting the second socket by walking off 236 after a landing with left held, or in a drop from x 5.5 with the stick toward the wall', () => {
      const walkOff = restAt(233);
      const lights = (h: number, k: number) => {
        const { landing, end } = fall(walkOff, (t) => dashing(t < h, t === 0, t === k));
        return landing!.player.pos.y === 236 && lightsSocket(end);
      };
      expect(lights(24, 40)).toBe(true);
      expect(lights(24, 32)).toBe(true);
      const rest = restAt(236);
      const nearWall = { ...rest, player: { ...rest.player, pos: { ...rest.player.pos, x: 5.5 } } };
      const { end } = fall(nearWall, (_, left) => input(left ? -1 : 0, false, false));
      expect(lightsSocket(end)).toBe(true);
    });
  });
});

