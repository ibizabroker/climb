import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import { runEvents } from './events';
import { dashSteps } from './player';
import { stepRun } from './run';
import { NEW_CLIMB, startRun, type RunState } from './run-types';
import { PIT, script, simulateRun } from './testkit';
import { DEFAULT_TUNING, msToSteps } from './tuning';
import { BASE_TILES, touchesReach } from './triggers';
import { TEST_ROOM, type World } from './world';

const PROVING = loadWorld('proving-dash');
const DASH_TILES = (DEFAULT_TUNING.dashSpeed * DEFAULT_TUNING.dashMs) / 1000;
const POWERED = { ...NEW_CLIMB, powers: { dash: true, glide: false } };
/** The left face of proving-dash's right wall, less the body's half width. */
const AGAINST_RIGHT_WALL = 17 - 0.375;

const SHRINE = PROVING.entities.shrines[0]!;
/** The bell cap as src/render/shrine.ts draws it, in tiles from the shrine's base. */
const DRAWN_CAP = { left: -0.75, bottom: 2.33, right: 0.69, top: 3.07 };
/** A hop left from the spawn that turns back right in the air, so the body crosses the cap but never the base tiles. */
const HOP_THROUGH_CAP = script({ steps: 2, move: -1 }, { steps: 40, move: -1, jump: true }, { steps: 40, move: 1 }, { steps: 120 });

const powered = (world: World): RunState => startRun(world, POWERED);
const placed = (run: RunState, x: number, y: number): RunState => ({ ...run, player: { ...run.player, pos: { x, y } } });
const onFarLedge = () => placed(powered(PROVING), 14.5, 6);
/** A floor that ends at 5 with nothing past it. */
const PLATEAU: World = { ...TEST_ROOM, solids: [{ left: 0, bottom: 0, right: 5, top: 1 }] };
const dashing = (run: RunState) => run.player.mode.kind === 'dash';
/** The steps on which a dash began. */
const starts = (trace: readonly RunState[]) =>
  trace.flatMap((run, i) => (dashing(run) && (i === 0 || !dashing(trace[i - 1]!)) ? [i] : []));

describe('stepDash', () => {
  it('covers the speed times the time and keeps its height, off the ledge and over the gap', () => {
    const start = powered(PROVING);
    const trace = simulateRun(start, script({ steps: 1, dash: true }, { steps: 40 }), PROVING);
    const end = trace.findIndex((run) => !dashing(run));
    expect(end).toBe(dashSteps(DEFAULT_TUNING) - 1);
    expect(trace[end]!.player.pos.x - start.player.pos.x).toBeCloseTo(DASH_TILES, 9);
    for (const run of trace.slice(0, end + 1)) expect(run.player.pos.y).toBe(start.player.pos.y);
    expect(trace[end + 1]!.player.pos.y).toBeLessThan(start.player.pos.y);
  });

  it('does nothing before the dash shrine is taken', () => {
    const trace = simulateRun(startRun(PROVING, NEW_CLIMB), script({ steps: 1, dash: true }, { steps: 10 }), PROVING);
    expect(trace.some(dashing)).toBe(false);
    expect(trace.at(-1)!.dash).toEqual({ charges: 1, cooldown: 0 });
  });

  it('takes the shrine on touch, reports the unlock once, and dashes after', () => {
    const trace = simulateRun(startRun(PROVING, NEW_CLIMB), script({ steps: 60, move: -1 }, { steps: 1, move: 1, dash: true }, { steps: 5 }), PROVING);
    const events = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? startRun(PROVING, NEW_CLIMB), run, PROVING));
    expect(events.filter((event) => event.kind === 'powerUnlocked')).toEqual([{ kind: 'powerUnlocked', power: 'dash' }]);
    expect(trace.at(-1)!.powers.dash).toBe(true);
    expect(trace.slice(60).some(dashing)).toBe(true);
  });

  it('takes the shrine when a hop toward it turns back through its cap, clear of the tile at its base', () => {
    const trace = simulateRun(startRun(PROVING, NEW_CLIMB), HOP_THROUGH_CAP, PROVING);
    expect(trace.some((run) => touchesReach(run.player, SHRINE.base, BASE_TILES))).toBe(false);
    expect(trace.some((run) => touchesReach(run.player, SHRINE.base, DRAWN_CAP))).toBe(true);
    expect(trace.at(-1)!.player.mode.kind).toBe('grounded');
    expect(trace.at(-1)!.powers.dash).toBe(true);
  });

  it('takes nothing from a step right of the cap or a step above it', () => {
    const start = startRun(PROVING, NEW_CLIMB);
    for (const at of [{ x: SHRINE.base.x + 1.1, y: SHRINE.base.y }, { x: SHRINE.base.x, y: SHRINE.base.y + 3.1 }]) {
      expect(stepRun(placed(start, at.x, at.y), script({ steps: 1 })[0]!, PROVING, DEFAULT_TUNING).powers.dash).toBe(false);
    }
  });

  it('goes toward the held side, else the facing, and off a wall slide away from the wall', () => {
    const left = simulateRun(powered(TEST_ROOM), script({ steps: 4, move: -1 }, { steps: 1, dash: true }), TEST_ROOM).at(-1)!;
    expect(left.player.mode).toMatchObject({ kind: 'dash', side: -1 });
    const slide = simulateRun(powered(TEST_ROOM), script({ steps: 40, move: -1 }, { steps: 1, move: -1, jump: true }, { steps: 40, move: -1 }), TEST_ROOM);
    expect(slide.at(-1)!.player.mode.kind).toBe('wallSlide');
    const off = simulateRun(slide.at(-1)!, script({ steps: 1, move: -1, dash: true }), TEST_ROOM).at(-1)!;
    expect(off.player.mode).toMatchObject({ kind: 'dash', side: 1 });
  });

  it('allows one dash in the air, refilled by landing', () => {
    const frames = script({ steps: 1, jump: true }, { steps: 10, jump: true }, { steps: 1, jump: true, dash: true }, { steps: 40 }, { steps: 1, dash: true }, { steps: 200 }, { steps: 1, dash: true }, { steps: 2 });
    const trace = simulateRun(powered(TEST_ROOM), frames, TEST_ROOM);
    expect(starts(trace)).toEqual([11, 253]);
  });

  it('stops at a wall without passing it at the fastest dash, slides when the stick holds into it, and the slide refills it', () => {
    const tuning = { ...DEFAULT_TUNING, dashSpeed: 60, dashMs: 500 };
    const frames = script({ steps: 1, jump: true }, { steps: 8, jump: true }, { steps: 1, move: 1, dash: true }, { steps: 30, move: 1 }, { steps: 1, move: 1, dash: true }, { steps: 2 });
    const trace = simulateRun(onFarLedge(), frames, PROVING, tuning);
    expect(Math.max(...trace.map((run) => run.player.pos.x))).toBe(AGAINST_RIGHT_WALL);
    expect(trace[39]!.player.mode.kind).toBe('wallSlide');
    expect(starts(trace)).toEqual([9, 40]);
    expect(trace[40]!.player.mode).toMatchObject({ kind: 'dash', side: -1 });
  });

  it('blocks the next dash for exactly the cooldown, and reports each dash once', () => {
    const tuning = { ...DEFAULT_TUNING, dashCooldownMs: 400 };
    const onFloor = placed(powered(TEST_ROOM), 5, 1);
    const trace = simulateRun(onFloor, script({ steps: 1, dash: true }, { steps: 60, dash: true }).map((frame) => ({ ...frame, dashPressed: frame.dashHeld })), TEST_ROOM, tuning);
    const cooldown = msToSteps(tuning.dashCooldownMs);
    expect(starts(trace).slice(0, 2)).toEqual([0, cooldown]);
    const dashed = trace.flatMap((run, i) => runEvents(trace[i - 1] ?? onFloor, run, TEST_ROOM)).filter((event) => event.kind === 'dashed');
    expect(dashed).toHaveLength(starts(trace).length);
  });

  it('turns into a jump at a jump press on the floor', () => {
    const ground = simulateRun(powered(TEST_ROOM), script({ steps: 1, dash: true }, { steps: 3 }, { steps: 1, jump: true }), TEST_ROOM).at(-1)!.player;
    expect(ground.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' } });
    expect(ground.vel.x).toBe(DEFAULT_TUNING.runSpeed);
  });

  it.each([
    ['on the floor it began on', 3, 3],
    ['in coyote time during it', 3.9, 8],
    ['in coyote time after it', 2.5, 22],
  ])('does not refill at a jump out of a floor dash, %s', (_, x, wait) => {
    const trace = simulateRun(placed(powered(PLATEAU), x, 1), script({ steps: 1, move: 1, dash: true }, { steps: wait }, { steps: 10, jump: true }), PLATEAU);
    expect(trace[wait + 1]!.player.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' }, steps: 0 });
    expect(trace.at(-1)!.dash.charges).toBe(0);
  });

  it.each([1, 0] as const)('wall-jumps where an air dash meets the wall when jump was pressed during it, stick %i', (move) => {
    const frames = script({ steps: 1, jump: true }, { steps: 10, jump: true }, { steps: 1, move: 1, dash: true }, { steps: 4, move }, { steps: 1, move, jump: true }, { steps: 6, move, jump: true });
    const trace = simulateRun(placed(powered(PROVING), 15, 6), frames, PROVING);
    const after = trace.slice(11).find((run) => !dashing(run))!;
    expect(after.player.mode).toMatchObject({ kind: 'airborne', origin: { via: 'wallJump', from: 1 } });
    expect(after.player.pos.x).toBe(AGAINST_RIGHT_WALL);
  });

  it('jumps off the far floor when jump was pressed over a gap past coyote time', () => {
    const gap: World = { ...TEST_ROOM, solids: [{ left: 0, bottom: 0, right: 3, top: 1 }, { left: 6.5, bottom: 0, right: 18, top: 1 }], spawn: { x: 2.6, y: 1 } };
    const trace = simulateRun(powered(gap), script({ steps: 1, move: 1, dash: true }, { steps: 16 }, { steps: 1, jump: true }, { steps: 6, jump: true }), gap);
    expect(trace[17]!.player.mode).toMatchObject({ kind: 'dash', sinceGround: msToSteps(DEFAULT_TUNING.coyoteMs) + 2 });
    const jump = trace.find((run) => run.player.mode.kind === 'airborne')!.player;
    expect(jump.mode).toMatchObject({ origin: { via: 'jump' } });
    expect(jump.pos.x + 0.375).toBeGreaterThan(6.5);
  });

  it('refills at a wall jump fired on the step the dash reaches the wall', () => {
    const frames = script({ steps: 11, jump: true }, { steps: 1, move: 1, dash: true }, { steps: 4, move: 1 }, { steps: 30, move: 1, jump: true }, { steps: 1, dash: true });
    const trace = simulateRun(placed(powered(PROVING), 15, 6), frames, PROVING);
    expect(trace.some((run) => run.player.mode.kind === 'wallSlide')).toBe(false);
    expect(starts(trace)).toEqual([11, 46]);
  });

  it('refills at a jump buffered before the landing', () => {
    const start = placed(powered(TEST_ROOM), 11, 1);
    const hop = [{ steps: 11, jump: true }, { steps: 1, dash: true }];
    const landing = simulateRun(start, script(...hop, { steps: 200 }), TEST_ROOM).findIndex((run) => run.player.mode.kind === 'grounded');
    const press = landing - 8;
    const trace = simulateRun(start, script(...hop, { steps: press - 12 }, { steps: 20, jump: true }, { steps: 1, jump: true, dash: true }), TEST_ROOM);
    expect(trace.some((run) => run.player.mode.kind === 'grounded')).toBe(false);
    expect(starts(trace)).toEqual([11, press + 20]);
  });

  it('faces the way it dashed off a wall, so a neutral dash after goes that way too', () => {
    const slide = simulateRun(powered(TEST_ROOM), script({ steps: 40, move: -1 }, { steps: 1, move: -1, jump: true }, { steps: 40, move: -1 }), TEST_ROOM).at(-1)!;
    const trace = simulateRun(slide, script({ steps: 1, move: -1, dash: true }, { steps: 200 }, { steps: 1, dash: true }), TEST_ROOM);
    expect(trace[0]!.facing).toBe(1);
    expect(trace.at(-1)!.player.mode).toMatchObject({ kind: 'dash', side: 1 });
  });

  it('lets a jump pressed with the dash on the floor win, keeping the charge and making no dash', () => {
    const start = powered(TEST_ROOM);
    const trace = simulateRun(start, script({ steps: 1, move: 1, jump: true, dash: true }, { steps: 3, jump: true }), TEST_ROOM);
    expect(trace[0]!.player.mode).toMatchObject({ kind: 'airborne', origin: { via: 'jump' } });
    expect(trace.some(dashing)).toBe(false);
    expect(trace[0]!.dash).toEqual({ charges: 1, cooldown: 0 });
    expect(runEvents(start, trace[0]!, TEST_ROOM).map((event) => event.kind)).not.toContain('dashed');
  });

  it('does not dash into a wall the body already touches', () => {
    const start = placed(powered(TEST_ROOM), 17 - 0.375, 1);
    const trace = simulateRun(start, script({ steps: 1, move: 1, dash: true }, { steps: 2, move: 1 }), TEST_ROOM);
    expect(trace.some(dashing)).toBe(false);
    expect(trace.at(-1)!.dash).toEqual({ charges: 1, cooldown: 0 });
    expect(runEvents(start, trace[0]!, TEST_ROOM).map((event) => event.kind)).not.toContain('dashed');
  });

  it('keeps the power through a death and refills the charge on respawn', () => {
    const trace = simulateRun(powered(PIT), script({ steps: 60, move: 1 }, { steps: 1, dash: true }, { steps: 600 }), PIT);
    expect(trace.some((run) => run.dash.charges === 0)).toBe(true);
    expect(trace.some((run) => run.phase.kind === 'arriving')).toBe(true);
    expect(trace.at(-1)).toMatchObject({ powers: { dash: true, glide: false }, dash: { charges: 1 } });
  });
});
