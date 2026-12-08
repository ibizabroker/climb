import { contactsAt, isBesideWall, isStopped, moveAndCollide } from './collide';
import { msToSteps, type Tuning } from './tuning';
import {
  STEP_HZ,
  STEP_SECONDS,
  type Body,
  type Contacts,
  type InputFrame,
  type Player,
  type PlayerMode,
  type Side,
  type Vec2,
} from './types';
import type { World } from './world';

export const PLAYER_BODY: Body = { halfWidth: 0.375, height: 0.875 };

const WALL_GRACE_MARGIN_TILES = 0.01;
export const WALL_CATCH_MS = 200;

export function spawnPlayer(world: World): Player {
  const standing = contactsAt(world.spawn, PLAYER_BODY, world.solids).below;
  return {
    pos: world.spawn,
    vel: { x: 0, y: 0 },
    mode: standing
      ? { kind: 'grounded' }
      : {
          kind: 'airborne',
          origin: { via: 'drop' },
          steps: 0,
          bufferedJump: null,
          fallFrom: world.spawn.y,
        },
  };
}

function approach(value: number, target: number, maxChange: number): number {
  return value < target
    ? Math.min(value + maxChange, target)
    : Math.max(value - maxChange, target);
}

export function isInputLocked(mode: PlayerMode, tuning: Tuning): boolean {
  return (
    mode.kind === 'airborne' &&
    mode.origin.via === 'wallJump' &&
    mode.steps < msToSteps(tuning.wallJumpLockMs)
  );
}

function verticalVelocity(player: Player, input: InputFrame, tuning: Tuning): number {
  const { mode } = player;
  if (mode.kind === 'grounded') return 0;

  let vy = player.vel.y;
  if (mode.kind === 'airborne' && !input.jumpHeld) {
    if (mode.origin.via === 'jump') {
      vy = Math.min(vy, tuning.jumpVelocity * tuning.jumpCutMultiplier);
    } else if (mode.origin.via === 'wallJump') {
      vy = Math.min(vy, tuning.wallJumpVelocityY * tuning.jumpCutMultiplier);
    }
  }

  const gravity = vy > 0 ? tuning.gravity : tuning.gravity * tuning.fallGravityMultiplier;
  vy = Math.max(vy - gravity * STEP_SECONDS, -tuning.maxFallSpeed);
  return mode.kind === 'wallSlide' ? Math.max(vy, -tuning.wallSlideSpeed) : vy;
}

export function isInLedgeGrace(mode: PlayerMode, coyoteSteps: number): boolean {
  return mode.kind === 'airborne' && mode.origin.via === 'ledge' && mode.steps <= coyoteSteps;
}

function isWallCatch(slide: Extract<PlayerMode, { kind: 'wallSlide' }>): boolean {
  const heldSteps = slide.steps + 1;
  return heldSteps >= msToSteps(WALL_CATCH_MS);
}

export function fallStart(mode: PlayerMode, y: number): number {
  switch (mode.kind) {
    case 'airborne':
    case 'dash':
      return mode.fallFrom;
    case 'wallSlide':
      return isWallCatch(mode) ? y : mode.fallFrom;
    case 'grounded':
    case 'dead':
      return y;
  }
}

function keepFalling(
  previous: PlayerMode,
  jumpBuffer: number | null,
  highest: number,
): PlayerMode {
  switch (previous.kind) {
    case 'grounded':
      return {
        kind: 'airborne',
        origin: { via: 'ledge' },
        steps: 0,
        bufferedJump: jumpBuffer,
        fallFrom: highest,
      };
    case 'wallSlide':
      return {
        kind: 'airborne',
        origin: { via: 'wall', from: previous.side },
        steps: 0,
        bufferedJump: jumpBuffer,
        fallFrom: highest,
      };
    case 'airborne':
      return {
        ...previous,
        steps: previous.steps + 1,
        bufferedJump: jumpBuffer,
        fallFrom: highest,
      };
    case 'dash':
      return {
        kind: 'airborne',
        origin: previous.sinceGround === null ? { via: 'drop' } : { via: 'ledge' },
        steps: previous.sinceGround ?? 0,
        bufferedJump: jumpBuffer,
        fallFrom: highest,
      };
    case 'dead':
      return previous;
  }
}

function classify(
  previous: PlayerMode,
  contacts: Contacts,
  move: -1 | 0 | 1,
  vy: number,
  jumpBuffer: number | null,
  coyoteSteps: number,
  highest: number,
): PlayerMode {
  if (contacts.below && vy <= 0) return { kind: 'grounded' };

  const falling = keepFalling(previous, jumpBuffer, highest);
  const pressingIntoWall = (move === -1 && contacts.left) || (move === 1 && contacts.right);
  const ledgeJumpStillOpen = isInLedgeGrace(falling, coyoteSteps);
  if (pressingIntoWall && vy <= 0 && !ledgeJumpStillOpen) {
    const steps = previous.kind === 'wallSlide' && previous.side === move ? previous.steps + 1 : 0;
    return { kind: 'wallSlide', side: move, steps, fallFrom: highest };
  }
  return falling;
}

function touchedWall(
  mode: PlayerMode,
  before: Contacts,
  after: Contacts,
  move: -1 | 0 | 1,
): Side | null {
  if (mode.kind === 'wallSlide') return mode.side;
  if (mode.kind !== 'airborne') return null;

  const left = before.left || after.left;
  const right = before.right || after.right;
  if (left && right) return move === 1 ? 1 : -1;
  if (left) return -1;
  if (right) return 1;
  return null;
}

function wallGraceReach(tuning: Tuning, coyoteSteps: number): number {
  const gainPerStep = tuning.runAcceleration * tuning.airControl * STEP_SECONDS;
  let vx = 0;
  let drift = 0;
  for (let step = 0; step <= coyoteSteps; step++) {
    vx = Math.min(vx + gainPerStep, tuning.runSpeed);
    drift += vx * STEP_SECONDS;
  }
  return drift + WALL_GRACE_MARGIN_TILES;
}

function wallLeftInGrace(
  mode: PlayerMode,
  pos: Vec2,
  world: World,
  tuning: Tuning,
  coyoteSteps: number,
): Side | null {
  if (mode.kind !== 'airborne' || mode.origin.via !== 'wall') return null;
  if (mode.steps > coyoteSteps) return null;
  const { from, blown = 0 } = mode.origin;
  return isBesideWall(pos, PLAYER_BODY, world.solids, from, wallGraceReach(tuning, coyoteSteps) + blown) ? from : null;
}

/** The steps a dash moves on. The last moves only what is left of `dashMs`, so the distance is the speed times the time. */
export function dashSteps(tuning: Tuning): number {
  return Math.ceil((tuning.dashMs / 1000) * STEP_HZ - 1e-9);
}

function launchJump(pos: Vec2, vx: number, highest: number, tuning: Tuning): Player {
  return {
    pos,
    vel: { x: vx, y: tuning.jumpVelocity },
    mode: { kind: 'airborne', origin: { via: 'jump' }, steps: 0, bufferedJump: null, fallFrom: highest },
  };
}

/** A jump this step wants, from a press now or one buffered earlier, and the buffer the next mode carries. */
function jumpWanted(previous: PlayerMode, input: InputFrame, tuning: Tuning) {
  const held = previous.kind === 'airborne' || previous.kind === 'dash' ? previous.bufferedJump : null;
  const age = held === null ? null : held + 1;
  const buffered = age !== null && age <= msToSteps(tuning.jumpBufferMs);
  return { wantsJump: input.jumpPressed || buffered, jumpBuffer: input.jumpPressed ? 0 : buffered ? age : null };
}

/** The jump a wanted jump launches from where the move left the player: off a floor, in coyote time, or off a wall. */
function jumpFrom(mode: PlayerMode, from: Vec2, pos: Vec2, contacts: Contacts, move: -1 | 0 | 1, vx: number, highest: number, world: World, tuning: Tuning): Player | null {
  const coyoteSteps = msToSteps(tuning.coyoteMs);
  if (mode.kind === 'grounded' || isInLedgeGrace(mode, coyoteSteps)) return launchJump(pos, vx, highest, tuning);

  const before = contactsAt(from, PLAYER_BODY, world.solids);
  const wall = touchedWall(mode, before, contacts, move) ?? wallLeftInGrace(mode, pos, world, tuning, coyoteSteps);
  if (wall === null) return null;
  return {
    pos,
    vel: { x: -wall * tuning.wallJumpVelocityX, y: tuning.wallJumpVelocityY },
    mode: { kind: 'airborne', origin: { via: 'wallJump', from: wall }, steps: 0, bufferedJump: null, fallFrom: highest },
  };
}

const DASH_LEFT: Vec2 = { x: -1, y: 0 };
const DASH_RIGHT: Vec2 = { x: 1, y: 0 };

/**
 * One step of a dash. A jump, pressed now or buffered, fires on the floor or in coyote time and turns the dash
 * into a jump. A wall or the end of `dashMs` ends it, and a jump still buffered then fires as it would after any
 * move. The dash leaves at no more than run speed, so steering works again at once.
 *
 * A sling is the same dash along its aim, so it ends where its thread says, or at the first solid in the way: a wall,
 * a floor or a ceiling, where it stops dead. A rising one slips past a ledge corner as a jump does. Once it leaves the
 * floor it has no coyote time, so no jump fires in mid air. It counts as a fall: the height it loses can kill, in
 * flight as in a fall, and it never resets the height fallen.
 */
function stepDashing(player: Player, mode: Extract<PlayerMode, { kind: 'dash' }>, input: InputFrame, world: World, tuning: Tuning): Player {
  const seconds = Math.min(STEP_SECONDS, tuning.dashMs / 1000 - mode.steps * STEP_SECONDS);
  const aim = mode.aim ?? (mode.side === 1 ? DASH_RIGHT : DASH_LEFT);
  const delta = { x: aim.x * tuning.dashSpeed * seconds, y: aim.y * tuning.dashSpeed * seconds };
  const { pos, contacts } = moveAndCollide(player.pos, PLAYER_BODY, delta, world.solids, tuning.cornerCorrection);
  const sinceGround = contacts.below ? 0 : mode.sinceGround === null || mode.aim ? null : mode.sinceGround + 1;
  const coyoteSteps = msToSteps(tuning.coyoteMs);
  const highest = Math.max(mode.fallFrom, pos.y);
  if (mode.aim && !contacts.below && highest - pos.y > world.fallLimit) return { pos, vel: { x: 0, y: 0 }, mode: { kind: 'dead', cause: 'fall' } };
  const leaving = aim.x * Math.min(tuning.dashSpeed, tuning.runSpeed);
  const { wantsJump, jumpBuffer } = jumpWanted(mode, input, tuning);
  if (wantsJump && sinceGround !== null && sinceGround <= coyoteSteps) return launchJump(pos, leaving, highest, tuning);

  const stopped = isStopped(contacts, aim);
  const moved: PlayerMode = { ...mode, steps: mode.steps + 1, sinceGround, bufferedJump: jumpBuffer };
  if (!stopped && moved.steps < dashSteps(tuning)) return { pos, vel: { x: aim.x * tuning.dashSpeed, y: aim.y * tuning.dashSpeed }, mode: moved };
  const next = classify(moved, contacts, input.move, 0, jumpBuffer, coyoteSteps, highest);
  const vx = stopped ? 0 : leaving;
  const jumped = wantsJump ? jumpFrom(next, player.pos, pos, contacts, input.move, vx, highest, world, tuning) : null;
  return jumped ?? { pos, vel: { x: vx, y: 0 }, mode: next };
}

/**
 * Advances the player by one fixed step. The result depends only on the four
 * arguments. Every jump launches after the move, from the mode and contacts the
 * move produced, so a buffered press fires on the step that lands.
 */
export function stepPlayer(
  player: Player,
  input: InputFrame,
  world: World,
  tuning: Tuning,
): Player {
  const previous = player.mode;
  if (previous.kind === 'dead') return player;
  if (previous.kind === 'dash') return stepDashing(player, previous, input, world, tuning);

  const locked = isInputLocked(previous, tuning);
  const move = locked ? 0 : input.move;

  let vx = player.vel.x;
  if (!locked) {
    const control = previous.kind === 'grounded' ? 1 : tuning.airControl;
    vx = approach(vx, move * tuning.runSpeed, tuning.runAcceleration * control * STEP_SECONDS);
  }
  let vy = verticalVelocity(player, input, tuning);

  const { pos, contacts } = moveAndCollide(
    player.pos,
    PLAYER_BODY,
    { x: vx * STEP_SECONDS, y: vy * STEP_SECONDS },
    world.solids,
    tuning.cornerCorrection,
  );
  if ((contacts.left && vx < 0) || (contacts.right && vx > 0)) vx = 0;
  if ((contacts.below && vy < 0) || (contacts.above && vy > 0)) vy = 0;

  const { wantsJump, jumpBuffer } = jumpWanted(previous, input, tuning);

  const coyoteSteps = msToSteps(tuning.coyoteMs);
  const highest = Math.max(fallStart(previous, player.pos.y), pos.y);
  const mode = classify(previous, contacts, move, vy, jumpBuffer, coyoteSteps, highest);
  if (mode.kind === 'wallSlide') vy = Math.max(vy, -tuning.wallSlideSpeed);

  if (mode.kind === 'airborne' && mode.fallFrom - pos.y > world.fallLimit) {
    return { pos, vel: { x: 0, y: 0 }, mode: { kind: 'dead', cause: 'fall' } };
  }

  const jumped = wantsJump ? jumpFrom(mode, player.pos, pos, contacts, move, vx, highest, world, tuning) : null;
  return jumped ?? { pos, vel: { x: vx, y: vy }, mode };
}
