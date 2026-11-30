import { fallStart, isInputLocked } from './player';
import { DASH_CHARGES, type Powers, type RunState, type SystemStep } from './run-types';
import { touchesBase } from './triggers';
import { msToSteps, type Tuning } from './tuning';
import type { InputFrame, Player, Side } from './types';
import type { World } from './world';

/** The side of this step's sideways input, else the way a wall jump just launched, else the side before. */
function facingOf(run: RunState, input: InputFrame, tuning: Tuning): Side {
  const { mode } = run.player;
  if (input.move !== 0 && !isInputLocked(mode, tuning)) return input.move;
  if (mode.kind === 'airborne' && mode.origin.via === 'wallJump' && mode.steps === 0) return mode.origin.from === 1 ? -1 : 1;
  return run.facing;
}

function powersAfter(powers: Powers, player: Player, world: World): Powers {
  let after = powers;
  for (const shrine of world.entities.shrines) {
    if (shrine.kind === 'power' && !after[shrine.power] && touchesBase(player, shrine.base)) after = { ...after, [shrine.power]: true };
  }
  return after;
}

/** A dash off a wall slide leaves the wall, since the stick still presses into it. */
function startDash(player: Player, facing: Side, tuning: Tuning): Player {
  const { mode, pos } = player;
  const side = mode.kind === 'wallSlide' ? (mode.side === 1 ? -1 : 1) : facing;
  return {
    pos,
    vel: { x: side * tuning.dashSpeed, y: 0 },
    mode: { kind: 'dash', side, steps: 0, sinceGround: mode.kind === 'grounded' ? 0 : null, bufferedJump: mode.kind === 'airborne' ? mode.bufferedJump : null, fallFrom: fallStart(mode, pos.y) },
  };
}

/**
 * Runs before the player moves, so a dash press moves the player on its own step. It reads the player as the
 * last step left it: the floor or a wall slide refills the charge, and the dash shrine grants the dash.
 */
export const stepDash: SystemStep = (run, { input, world, tuning }) => {
  const { player } = run;
  const facing = facingOf(run, input, tuning);
  const powers = powersAfter(run.powers, player, world);
  const touching = player.mode.kind === 'grounded' || player.mode.kind === 'wallSlide';
  const charges = touching ? DASH_CHARGES : run.dash.charges;
  const cooldown = Math.max(0, run.dash.cooldown - 1);
  const free = player.mode.kind !== 'dash' && player.mode.kind !== 'dead';
  if (input.dashPressed && powers.dash && charges > 0 && cooldown === 0 && free) {
    const dash = { charges: charges - 1, cooldown: msToSteps(tuning.dashCooldownMs) };
    return { ...run, facing, powers, dash, player: startDash(player, facing, tuning) };
  }
  if (facing === run.facing && powers === run.powers && charges === run.dash.charges && cooldown === run.dash.cooldown) return run;
  return { ...run, facing, powers, dash: { charges, cooldown } };
};
