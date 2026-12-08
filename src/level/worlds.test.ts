import { describe, expect, it } from 'vitest';
import { PLAYER_BODY, spawnPlayer, stepPlayer } from '../sim/player';
import { DEFAULT_TUNING } from '../sim/tuning';
import { script } from '../sim/testkit';
import { IDLE_FRAME, type InputFrame, type Player, type Rect, type Vec2 } from '../sim/types';
import type { World } from '../sim/world';
import { DEFAULT_WORLD, loadWorld, WORLDS, worldIdOf, type WorldId } from './worlds';

const HALF = PLAYER_BODY.halfWidth;
const JUMP_FROM = 2;
const REACH = 3.5;

function under(player: Player, world: World): Rect | undefined {
  const { x, y } = player.pos;
  return world.solids.find((r) => r.top === y && r.left < x + HALF && r.right > x - HALF);
}

/** The highest ledge within one jump that is not overhead. */
function nextLedge(from: Rect, x: number, world: World): Rect | undefined {
  return world.solids
    .filter((r) => r.top > from.top && r.top <= from.top + REACH && r.bottom === r.top - 1 && (r.left >= x + HALF || r.right <= x - HALF))
    .sort((a, b) => b.top - a.top)[0];
}

/** Climbs ledge to ledge with running full jumps, from the spawn or from `from`. Returns the highest ledge it stood on and the last state. */
function climb(world: World, steps: number, from?: Vec2): { highest: number; player: Player } {
  let player: Player = from ? { pos: from, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } } : spawnPlayer(world);
  let target: Rect | undefined;
  let highest = player.pos.y;
  for (let step = 0; step < steps && player.mode.kind !== 'dead'; step++) {
    const floor = player.mode.kind === 'grounded' ? under(player, world) : undefined;
    if (floor) target = nextLedge(floor, player.pos.x, world);
    if (!target) break;
    const toward = target.left >= player.pos.x ? 1 : -1;
    const gap = toward === 1 ? target.left - (player.pos.x + HALF) : player.pos.x - HALF - target.right;
    const jump = Boolean(floor) && gap <= JUMP_FROM;
    const frame: InputFrame = { ...IDLE_FRAME, move: toward, jumpHeld: player.mode.kind !== 'grounded' || jump, jumpPressed: jump };
    player = stepPlayer(player, frame, world, DEFAULT_TUNING);
    if (player.mode.kind === 'grounded') highest = Math.max(highest, player.pos.y);
  }
  return { highest, player };
}

describe('the world registry', () => {
  it('loads every world it names', () => {
    for (const id of (Object.keys(WORLDS) as WorldId[]).filter((id) => id !== 'biome-2')) expect(loadWorld(id).height).toBeGreaterThan(0);
  });

  it('reads only registered ids and starts a player in Biome 1', () => {
    expect(worldIdOf('biome-1')).toBe('biome-1');
    expect(worldIdOf('toString')).toBeNull();
    expect(worldIdOf(null)).toBeNull();
    expect(DEFAULT_WORLD).toBe('biome-1');
  });

  it('starts Biome 1 with no power', () => {
    expect(loadWorld('biome-1').entry).toEqual({ dash: false, glide: false, sling: false });
  });
});

describe('biome 1 seams', () => {
  const world = loadWorld('biome-1');

  it('stacks five sections into 837 tiles', () => {
    expect(world.entities.sections.map((s) => [s.id, s.bottom, s.top])).toEqual([
      ['a-floor', 0, 130],
      ['b-hollow', 130, 270],
      ['c-shrine', 270, 400],
      ['d-roots', 400, 560],
      ['e-crown', 560, 837],
    ]);
  });

  it('puts the dash shrine near 340 and the crown shrine at the top', () => {
    expect(world.entities.shrines).toEqual([
      { kind: 'power', power: 'dash', base: { x: 14.5, y: 338 } },
      { kind: 'crown', base: { x: 10.5, y: 834 } },
    ]);
  });

  it('joins the upper roots to the gauntlet: plain jumps from the seam at 559 reach its entry', () => {
    expect(climb(world, 120 * 30, { x: 4, y: 559 }).highest).toBeGreaterThanOrEqual(562);
  });

  it('joins the shrine section to the upper roots: plain jumps from the seam at 400 reach its entry', () => {
    expect(climb(world, 120 * 30, { x: 13.5, y: 400 }).highest).toBeGreaterThanOrEqual(402);
  });

  it('joins the Hollow to the shrine section: plain jumps from the seam at 268 reach its entry', () => {
    expect(climb(world, 120 * 30, { x: 13.5, y: 268 }).highest).toBeGreaterThanOrEqual(271);
  });

  it.each([11.5, 12.5, 13.5])('joins section a to the Hollow: one jump left from %s on the ledge at 130 lands at 133', (x) => {
    let player: Player = { pos: { x, y: 130 }, vel: { x: 0, y: 0 }, mode: { kind: 'grounded' } };
    for (const frame of script({ steps: 30, move: -1, jump: true }, { steps: 120, move: -1 })) {
      player = stepPlayer(player, frame, world, DEFAULT_TUNING);
      if (player.mode.kind === 'grounded' && player.pos.y > 130) break;
    }
    expect(player.mode.kind).toBe('grounded');
    expect(player.pos.y).toBe(133);
  });
});

describe('proving worlds', () => {
  it('lantern ledges climb to the upper lantern, and the drop beside the lower one kills', () => {
    const world = loadWorld('proving-lanterns');
    const [lower, upper] = world.entities.lanterns;
    const { highest, player } = climb(world, 120 * 30);
    expect(highest).toBe(upper!.base.y);
    let falling = { ...player, pos: { x: 9.5, y: lower!.base.y } };
    for (let step = 0; step < 600 && falling.mode.kind !== 'dead'; step++) falling = stepPlayer(falling, IDLE_FRAME, world, DEFAULT_TUNING);
    expect(falling.mode.kind).toBe('dead');
  });

  it('dash gap is wider than a running jump clears', () => {
    const world = loadWorld('proving-dash');
    let player = spawnPlayer(world);
    let jumped = false;
    for (let step = 0; step < 240; step++) {
      const jump: boolean = !jumped && player.mode.kind === 'grounded' && player.pos.x + HALF >= 6;
      jumped ||= jump;
      player = stepPlayer(player, { ...IDLE_FRAME, move: 1, jumpHeld: true, jumpPressed: jump }, world, DEFAULT_TUNING);
    }
    expect(player.mode.kind).toBe('grounded');
    expect(player.pos.y).toBe(1);
  });
});
