import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, rebind } from '../input/bindings';
import { loadWorld } from '../level/worlds';
import { startAtLantern } from '../sim/lanterns';
import { GAMER_START, NEW_CLIMB, startRun } from '../sim/run-types';
import { biomeName, climbOf, continueNote, continueOf, keyLines, SCREENS, type ClimbView, type MenuContext } from './menu-model';

const world = loadWorld('proving-lanterns');
const [lower, upper] = world.entities.lanterns;
if (!lower || !upper) throw new Error('the proving world needs two lanterns');
const atLower = startRun(world, startAtLantern(world, lower.id) ?? NEW_CLIMB);

const CLIMB: ClimbView = { biome: 'Biome 2', mode: 'normal', lanterns: [{ at: 0.4, passed: true, checkpoint: true }], umbo: 0.4, quitSaves: true };
const ctx = (over: Partial<MenuContext> = {}): MenuContext => ({
  touch: false,
  room: true,
  continue: null,
  climb: CLIMB,
  bindings: DEFAULT_BINDINGS,
  ...over,
});
const ids = (c: MenuContext, kind: keyof typeof SCREENS) => SCREENS[kind](c).rows.flatMap((row) => row.items.map((i) => i.id));
const item = (c: MenuContext, kind: keyof typeof SCREENS, id: string) => SCREENS[kind](c).rows.flatMap((r) => r.items).find((i) => i.id === id);

describe('climbOf', () => {
  it('marks each lantern from the bottom, the checkpoint lit and the ones above it ahead', () => {
    const view = climbOf(atLower, world, 'biome-1', true);
    expect(view.lanterns.map(({ passed, checkpoint }) => ({ passed, checkpoint }))).toEqual([
      { passed: true, checkpoint: true },
      { passed: false, checkpoint: false },
    ]);
    expect(view.lanterns[0]?.at).toBeLessThan(view.lanterns[1]?.at ?? 0);
    expect(view).toMatchObject({ biome: 'Biome 1', mode: 'normal', quitSaves: true });
  });

  it('puts Umbo on the climb between the spawn and the top', () => {
    const up = { ...atLower, player: { ...atLower.player, pos: { ...atLower.player.pos, y: (world.spawn.y + world.height) / 2 } } };
    expect(climbOf(up, world, 'biome-1', false).umbo).toBeCloseTo(0.5);
    expect(climbOf(startRun(world, NEW_CLIMB), world, 'biome-1', false).umbo).toBe(0);
  });

  it('shows no lantern passed before one is lit', () => {
    const view = climbOf(startRun(world, NEW_CLIMB), world, 'biome-1', false);
    expect(view.lanterns.some((l) => l.passed || l.checkpoint)).toBe(false);
  });

  it('draws no lanterns in Gamer, which has none', () => {
    expect(climbOf(startRun(world, GAMER_START), world, 'biome-1', false)).toMatchObject({ mode: 'gamer', lanterns: [] });
  });
});

describe('what Continue says', () => {
  it('names the biome, the saved lantern counted from the bottom, and Normal', () => {
    expect(continueNote(continueOf(upper.index, world, 'biome-2'))).toBe('Biome 2 · lantern 2 of 2 · Normal');
    expect(continueNote(continueOf(lower.index, world, 'biome-1'))).toBe('Biome 1 · lantern 1 of 2 · Normal');
  });

  it('says the climb is at the start for a save at the spawn', () => {
    expect(continueNote(continueOf(null, world, 'biome-1'))).toBe('Biome 1 · at the start · Normal');
  });

  it('names a world that is not a biome by its id', () => {
    expect(biomeName('proving-wind')).toBe('proving-wind');
  });
});

describe('the title and New Climb', () => {
  it('offers Continue only with a save, and says what it holds', () => {
    expect(ids(ctx(), 'title')).toEqual(['new-climb', 'settings']);
    const withSave = ctx({ continue: { biome: 'Biome 2', lantern: { number: 6, of: 11 } } });
    expect(ids(withSave, 'title')).toEqual(['continue', 'new-climb', 'settings']);
    expect(item(withSave, 'title', 'continue')).toMatchObject({ label: 'Continue', note: 'Biome 2 · lantern 6 of 11 · Normal' });
  });

  it('opens New Climb on Normal and says what a save is kept through only when one exists', () => {
    const open = SCREENS.newClimb(ctx());
    expect(open.start).toBe('normal');
    expect(open.footnote).toBeUndefined();
    expect(ids(ctx(), 'newClimb')).toEqual(['new-climb', 'normal', 'gamer', 'back']);
    expect(item(ctx(), 'newClimb', 'normal')).toMatchObject({ note: 'Lanterns keep your place', action: { kind: 'start', mode: 'normal' } });
    expect(item(ctx(), 'newClimb', 'gamer')).toMatchObject({ note: 'No lanterns. Beat your time', action: { kind: 'start', mode: 'gamer' } });
    const withSave = ctx({ continue: { biome: 'Biome 1', lantern: null } });
    expect(SCREENS.newClimb(withSave).footnote).toMatch(/saved climb is kept until a new Normal climb lights a lantern/);
  });
});

describe('the pause menu', () => {
  it('labels Restart by what it does in each mode', () => {
    expect(item(ctx(), 'paused', 'restart')).toMatchObject({ label: 'Back to last lantern', note: 'Keeps lanterns, powers, seeds' });
    expect(item(ctx({ climb: { ...CLIMB, lanterns: [] } }), 'paused', 'restart')).toMatchObject({ label: 'Back to the start' });
    expect(item(ctx({ climb: { ...CLIMB, mode: 'gamer', lanterns: [], quitSaves: false } }), 'paused', 'restart')).toMatchObject({ label: 'Start over' });
  });

  it('says Quit saves only when the save is written', () => {
    expect(item(ctx(), 'paused', 'quit')).toMatchObject({ note: 'Your climb is saved' });
    expect(item(ctx({ climb: { ...CLIMB, quitSaves: false } }), 'paused', 'quit')).toMatchObject({ note: 'Light a lantern to save' });
    expect(item(ctx({ climb: { ...CLIMB, mode: 'gamer', quitSaves: false } }), 'paused', 'quit')).toMatchObject({ note: 'Gamer climbs are not saved' });
  });

  it('heads the screen with the biome and the mode', () => {
    expect(SCREENS.paused(ctx()).head).toEqual({ kind: 'title', title: 'Paused', note: 'Biome 2 · Normal' });
  });

  it('draws the climb and keys panels, and a Change keys button, only on a desktop with room', () => {
    expect(SCREENS.paused(ctx()).panels).toEqual(['climb', 'keys']);
    expect(ids(ctx(), 'paused')).toContain('change-keys');
    for (const bare of [ctx({ room: false }), ctx({ touch: true })]) {
      expect(SCREENS.paused(bare).panels).toEqual([]);
      expect(ids(bare, 'paused')).toEqual(['resume', 'restart', 'settings', 'quit']);
    }
  });
});

describe('settings and controls', () => {
  it('keeps every setting reachable on a keyboard screen', () => {
    expect(ids(ctx(), 'settings')).toEqual(['music', 'sfx', 'quality-auto', 'quality-low', 'quality-high', 'controls', 'back']);
  });

  it('swaps Controls for the touch buttons on a touch screen', () => {
    expect(ids(ctx({ touch: true }), 'settings')).toEqual(['music', 'sfx', 'quality-auto', 'quality-low', 'quality-high', 'touch-size', 'touch-opacity', 'back']);
  });

  it('gives each action exactly the keys it has, then Reset and Back', () => {
    expect(ids(ctx(), 'controls')).toEqual([
      'left-0', 'left-1', 'right-0', 'right-1', 'jump-0', 'jump-1', 'jump-2', 'jump-3', 'dash-0', 'dash-1', 'pause-0', 'reset', 'back',
    ]);
  });

  it('notes Settings by what it holds on each kind of screen', () => {
    expect(item(ctx(), 'title', 'settings')).toMatchObject({ note: 'Sound · Graphics · Keys' });
    expect(item(ctx({ touch: true }), 'title', 'settings')).toMatchObject({ note: 'Sound · Graphics · Buttons' });
  });
});

describe('the keys panel', () => {
  it('lists the live bindings, with Move interleaved as the keys sit on a keyboard', () => {
    const lines = keyLines(DEFAULT_BINDINGS);
    expect(lines.map((l) => l.name)).toEqual(['Move', 'Jump', 'Dash', 'Glide', 'Pause']);
    expect(lines[0]?.caps).toEqual(['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD']);
    expect(lines[1]?.caps).toEqual(['Space', 'ArrowUp', 'KeyW', 'KeyZ']);
    expect(lines[3]).toEqual({ name: 'Glide', caps: [], words: 'hold Jump in the air' });
    expect(lines[4]?.caps).toEqual(['KeyP', 'Escape']);
  });

  it('follows a rebind', () => {
    const rebound = rebind(DEFAULT_BINDINGS, 'dash', 0, 'KeyC');
    expect(keyLines(rebound)[2]?.caps).toEqual(['KeyC', 'KeyJ']);
  });
});
