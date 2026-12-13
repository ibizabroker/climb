import { contactsAt } from './collide.js';
import { fallStart, isInLedgeGrace, isInputLocked, PLAYER_BODY } from './player.js';
import { DASH_CHARGES, type Powers, type RunState, type SystemStep } from './run-types.js';
import { activeWorld } from './solids.js';
import { touchesReach } from './triggers.js';
import { msToSteps, type Tuning } from './tuning.js';
import type { InputFrame, Player, Rect, Side } from './types.js';
import type { World } from './world.js';

/**
 * The power shrine as `drawnShrine` in src/render/shrine.ts draws it, in tiles from its base: the stalk under a bell
 * cap that hangs a little left of it. A body that touches any of it takes the power.
 */
export const POWER_SHRINE_REACH: Rect = { left: -0.75, bottom: 0, right: 0.69, top: 3.07 };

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
    if (shrine.kind === 'power' && !after[shrine.power] && touchesReach(player, shrine.base, POWER_SHRINE_REACH)) after = { ...after, [shrine.power]: true };
  }
  return after;
}

/** A dash off a wall slide leaves the wall, since the stick still presses into it. */
function dashSide(player: Player, facing: Side): Side {
  const { mode } = player;
  return mode.kind === 'wallSlide' ? (mode.side === 1 ? -1 : 1) : facing;
}

/** A press that launches a jump this step wins over a dash on the same step, so it keeps the charge. */
function jumpsNow(player: Player, input: InputFrame, tuning: Tuning): boolean {
  const { mode } = player;
  return input.jumpPressed && (mode.kind === 'grounded' || mode.kind === 'wallSlide' || isInLedgeGrace(mode, msToSteps(tuning.coyoteMs)));
}

/**
 * A jump buffered in the air rides through the dash, as does one pressed in it, and fires as the dash ends if it still
 * can. With the glide, such a press still held then may spend Wisp, as `stepPotions` decides.
 */
function startDash(player: Player, side: Side, tuning: Tuning): Player {
  const { mode, pos } = player;
  return {
    pos,
    vel: { x: side * tuning.dashSpeed, y: 0 },
    mode: {
      kind: 'dash',
      side,
      steps: 0,
      sinceGround: mode.kind === 'grounded' ? 0 : null,
      bufferedJump: mode.kind === 'airborne' ? mode.bufferedJump : null,
      fallFrom: fallStart(mode, pos.y),
    },
  };
}

/**
 * Runs before the player moves, so a dash press moves the player on its own step. It reads the player as the
 * last step left it: the floor or a wall slide refills the charge, as does a jump that skips them, in
 * `refillOnLaunch`, and the dash shrine grants the dash. A dash
 * into a wall the body already touches would not move, so it does not start.
 */
export const stepDash: SystemStep = (run, { input, world, tuning }) => {
  const { player } = run;
  const facing = facingOf(run, input, tuning);
  const powers = powersAfter(run.powers, player, world);
  const touching = player.mode.kind === 'grounded' || player.mode.kind === 'wallSlide';
  const charges = touching ? DASH_CHARGES : run.dash.charges;
  const cooldown = Math.max(0, run.dash.cooldown - 1);
  const free = player.mode.kind !== 'dash' && player.mode.kind !== 'dead';
  if (input.dashPressed && powers.dash && charges > 0 && cooldown === 0 && free && !jumpsNow(player, input, tuning)) {
    const side = dashSide(player, facing);
    const contacts = contactsAt(player.pos, PLAYER_BODY, activeWorld(run, world).solids);
    if (!(side === 1 ? contacts.right : contacts.left)) {
      const dash = { charges: charges - 1, cooldown: msToSteps(tuning.dashCooldownMs) };
      return { ...run, facing: side, powers, dash, player: startDash(player, side, tuning) };
    }
  }
  if (facing === run.facing && powers === run.powers && charges === run.dash.charges && cooldown === run.dash.cooldown) return run;
  return { ...run, facing, powers, dash: { charges, cooldown } };
};

/**
 * A jump that fires on the step Umbo reaches a wall or a floor skips the slide or the landing that `stepDash` refills
 * on, so the launch refills instead. A jump in coyote time has no floor under it. A dash with a `sinceGround` was
 * already on a floor, so a floor jump out of it does not refill.
 */
export const refillOnLaunch: SystemStep = (run, { before, world }) => {
  const { mode, pos } = run.player;
  if (run.dash.charges === DASH_CHARGES || mode.kind !== 'airborne' || mode.steps !== 0) return run;
  const was = before.player.mode;
  const offFloor = () => !(was.kind === 'dash' && was.sinceGround !== null) && contactsAt(pos, PLAYER_BODY, activeWorld(run, world).solids).below;
  const refills = mode.origin.via === 'wallJump' || (mode.origin.via === 'jump' && offFloor());
  return refills ? { ...run, dash: { ...run.dash, charges: DASH_CHARGES } } : run;
};
