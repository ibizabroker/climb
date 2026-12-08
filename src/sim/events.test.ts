import { describe, expect, it } from 'vitest';
import { runEvents, type RunEvent } from './events';
import { stepPlayer } from './player';
import { GAMER_START, NEW_CLIMB, POTION_ENDING_STEPS, startRun, withStateAt, type NormalRun, type RunState } from './run-types';
import { GARDEN, script } from './testkit';
import { DEFAULT_TUNING } from './tuning';
import { IDLE_FRAME, type InputFrame, type Player } from './types';
import { TEST_ROOM, type World } from './world';

interface Step {
  readonly player: Player;
  readonly events: readonly RunEvent[];
}

/** Steps the player and reads each step's events. `input` sees the player before the step. */
function play(world: World, steps: number, input: (player: Player, step: number) => InputFrame): Step[] {
  const trace: Step[] = [];
  let run: RunState = startRun(world, NEW_CLIMB);
  for (let step = 0; step < steps; step++) {
    const player = stepPlayer(run.player, input(run.player, step), world, DEFAULT_TUNING);
    const next: RunState = { ...run, step: run.step + 1, player };
    trace.push({ player, events: runEvents(run, next, world) });
    run = next;
  }
  return trace;
}

const kinds = (trace: readonly Step[]) => trace.flatMap((s) => s.events.map((e) => e.kind));
const falling = (player: Player) => player.mode.kind === 'airborne' && player.vel.y < 0;

describe('runEvents, from the player', () => {
  it('reports a jump on the step that launches and a landing with the speed of the fall', () => {
    const frames = script({ steps: 10, jump: true }, { steps: 200 });
    const trace = play(TEST_ROOM, frames.length, (_, step) => frames[step]!);
    expect(trace[0]?.events).toEqual([{ kind: 'jumped' }]);
    expect(kinds(trace)).toEqual(['jumped', 'landed']);
    const landing = trace.findIndex((s) => s.events.some((e) => e.kind === 'landed'));
    expect(trace[landing]?.events).toEqual([{ kind: 'landed', speed: -trace[landing - 1]!.player.vel.y }]);
    expect(trace[landing - 1]!.player.vel.y).toBeLessThan(-5);
  });

  it('reports a landing and then a jump when a buffered jump fires on the landing step', () => {
    const nearFloor = (player: Player) => falling(player) && player.pos.y - TEST_ROOM.spawn.y < 0.3;
    let rePressed = false;
    const trace = play(TEST_ROOM, 200, (player, step) => {
      const press = step === 0 || (!rePressed && nearFloor(player));
      if (step > 0 && press) rePressed = true;
      return { ...IDLE_FRAME, jumpHeld: press, jumpPressed: press };
    });
    expect(trace.map((s) => s.events.map((e) => e.kind)).filter((e) => e.length > 0)).toEqual([
      ['jumped'],
      ['landed', 'jumped'],
      ['landed'],
    ]);
  });

  it('reports no landing for a coyote jump off a ledge', () => {
    let pressed = false;
    const trace = play(TEST_ROOM, 120, (player) => {
      const press = !pressed && player.mode.kind === 'airborne';
      if (press) pressed = true;
      return { ...IDLE_FRAME, move: 1, jumpHeld: press, jumpPressed: press };
    });
    expect(pressed).toBe(true);
    expect(kinds(trace).slice(0, 2)).toEqual(['jumped', 'landed']);
  });

  it('reports a wall slide starting, and ending in a landing', () => {
    const trace = play(TEST_ROOM, 300, (_, step) => ({ ...IDLE_FRAME, move: -1, jumpHeld: step < 20, jumpPressed: step === 0 }));
    expect(kinds(trace)).toEqual(['jumped', 'wallSlideStarted', 'wallSlideEnded', 'landed']);
    expect(trace.at(-1)?.player.mode.kind).toBe('grounded');
  });

  it('reports a wall jump as the slide ending and then the jump', () => {
    let slideSteps = 0;
    const trace = play(TEST_ROOM, 80, (player, step) => {
      if (player.mode.kind === 'wallSlide') slideSteps++;
      const press = step === 0 || slideSteps === 5;
      return { ...IDLE_FRAME, move: -1, jumpHeld: true, jumpPressed: press };
    });
    expect(kinds(trace).slice(0, 4)).toEqual(['jumped', 'wallSlideStarted', 'wallSlideEnded', 'wallJumped']);
    const jump = trace.find((s) => s.events.some((e) => e.kind === 'wallJumped'));
    expect(jump?.events).toEqual([{ kind: 'wallSlideEnded' }, { kind: 'wallJumped' }]);
  });

  it('reports one death by a fall, and nothing after it', () => {
    const pit: World = { ...TEST_ROOM, solids: [], spawn: { x: 9, y: 100 } };
    const trace = play(pit, 600, () => IDLE_FRAME);
    expect(trace.flatMap((s) => s.events)).toEqual([{ kind: 'died', cause: 'fall' }]);
  });

  it('reports nothing for a player the step did not advance', () => {
    const run = startRun(TEST_ROOM, NEW_CLIMB);
    const jumping = { ...run, player: stepPlayer(run.player, script({ steps: 1, jump: true })[0]!, TEST_ROOM, DEFAULT_TUNING) };
    expect(runEvents(run, jumping, TEST_ROOM)).toEqual([{ kind: 'jumped' }]);
    expect(runEvents(jumping, { ...jumping, step: 1 }, TEST_ROOM)).toEqual([]);
  });
});

describe('runEvents, from the run', () => {
  const start = startRun(GARDEN, NEW_CLIMB);
  const { lanterns, crumblers, potions, seeds } = GARDEN.entities;
  const lantern = lanterns[1]!.index;
  const crumbler = crumblers[0]!.index;
  const spot = potions[0]!.index;
  const seed = seeds[1]!.index;
  const crumbling = (state: NormalRun['crumblers'][number]) => ({ crumblers: withStateAt(start.crumblers, crumbler, state) });
  const wisp = (stepsLeft: number) => ({ potion: { kind: 'wisp' as const, stepsLeft } });
  const dying = { phase: { kind: 'dying' as const, steps: 47 } };
  const arriving = { phase: { kind: 'arriving' as const, steps: 0 } };
  const above = { player: { ...start.player, pos: { x: 9, y: 10 } } };

  it.each<[string, Partial<NormalRun>, Partial<NormalRun>, RunEvent[]]>([
    ['a lantern lighting', {}, { lit: withStateAt(start.lit, lantern, true) }, [{ kind: 'lanternLit', lantern }]],
    ['a potion taken', {}, { potionSpots: withStateAt(start.potionSpots, spot, { kind: 'taken' }), ...wisp(960) }, [{ kind: 'potionTaken', potion: 'wisp' }]],
    ['a potion running down', wisp(POTION_ENDING_STEPS + 2), wisp(POTION_ENDING_STEPS + 1), []],
    ['a potion starting to end', wisp(POTION_ENDING_STEPS + 1), wisp(POTION_ENDING_STEPS), [{ kind: 'potionEnding' }]],
    ['a potion still ending', wisp(POTION_ENDING_STEPS), wisp(POTION_ENDING_STEPS - 1), []],
    ['a potion ending', wisp(1), { potion: null }, [{ kind: 'potionEnded' }]],
    ['a crumbler starting to shake', {}, crumbling({ kind: 'shaking', steps: 0 }), [{ kind: 'crumbleStarted', crumbler }]],
    ['a crumbler still shaking', crumbling({ kind: 'shaking', steps: 0 }), crumbling({ kind: 'shaking', steps: 1 }), []],
    ['a crumbler falling', crumbling({ kind: 'shaking', steps: 53 }), crumbling({ kind: 'gone', steps: 0 }), [{ kind: 'crumbled', crumbler }]],
    ['a crumbler growing back', crumbling({ kind: 'gone', steps: 360 }), crumbling({ kind: 'standing' }), [{ kind: 'restored', crumbler }]],
    ['a shaking crumbler reset by a respawn', { ...dying, ...crumbling({ kind: 'shaking', steps: 9 }) }, { ...arriving, ...crumbling({ kind: 'standing' }) }, [{ kind: 'respawned' }]],
    ['a fallen crumbler reset by a respawn', { ...dying, ...crumbling({ kind: 'gone', steps: 9 }) }, { ...arriving, ...crumbling({ kind: 'standing' }) }, [{ kind: 'respawned' }]],
    ['a potion cleared by a respawn', { ...dying, ...wisp(9) }, { ...arriving, potion: null }, [{ kind: 'respawned' }]],
    ['the dash unlocking', {}, { powers: { dash: true, glide: false, sling: false } }, [{ kind: 'powerUnlocked', power: 'dash' }]],
    ['a seed taken', {}, { taken: withStateAt(start.taken, seed, true) }, [{ kind: 'seedTaken', seed }]],
    ['a dash spending its charge', {}, { dash: { charges: 0, cooldown: 30 } }, [{ kind: 'dashed' }]],
    ['a dash charge refilling', { dash: { charges: 0, cooldown: 0 } }, {}, []],
    ['a dash on the step a landing refills its charge', { dash: { charges: 0, cooldown: 0 } }, { dash: { charges: 0, cooldown: 30 } }, [{ kind: 'dashed' }]],
    ['a dash cooldown running down', { dash: { charges: 0, cooldown: 30 } }, { dash: { charges: 0, cooldown: 29 } }, []],
    ['a fade-out going on', { phase: { kind: 'dying', steps: 46 } }, dying, []],
    ['a respawn', dying, arriving, [{ kind: 'respawned' }]],
    ['a climb into the next section', {}, above, [{ kind: 'sectionEntered', section: 'high' }]],
    ['a fall back into the section below', above, {}, [{ kind: 'sectionEntered', section: 'low' }]],
    ['the crown shrine reached', {}, { finishedAt: 7200 }, [{ kind: 'biomeFinished', steps: 7200 }]],
    ['a step that changes nothing but the count', {}, { step: 1 }, []],
  ])('reports %s', (_, before, after, events) => {
    expect(runEvents({ ...start, ...before }, { ...start, ...after }, GARDEN)).toEqual(events);
  });

  it('reports a gamer restart after a death as a respawn and no more', () => {
    const fresh = startRun(GARDEN, GAMER_START);
    const dead: RunState = { ...fresh, ...dying, ...above, powers: { dash: true, glide: false, sling: false }, finishedAt: 9 };
    expect(runEvents(dead, fresh, GARDEN)).toEqual([{ kind: 'respawned' }, { kind: 'sectionEntered', section: 'low' }]);
  });
});
