import type { Mesh } from 'three';
import type { HiddenPlatform } from '../level/entities';
import { isHiddenSolid } from '../sim/potions';
import { POTION_ENDING_STEPS, type ActivePotion, type RunState } from '../sim/run-types';
import { msToSteps } from '../sim/tuning';
import type { TerrainPiece } from './terrain';

/** Seconds a ledge takes to appear, and to go once it is no longer solid. */
const FADE_IN = 0.25;
const FADE_OUT = 0.15;
/** An ending potion pulses three times a second, slow enough to read as a warning and not a flicker. */
const PULSE_STEPS = msToSteps(1000 / 3);
const PULSE_FLOOR = 0.2;

/** How bright a potion's signs draw, from `PULSE_FLOOR` to 1: steady until it is ending, then a pulse that starts at full. */
export function endingPulse(potion: ActivePotion): number {
  const into = POTION_ENDING_STEPS - potion.stepsLeft;
  if (into < 0) return 1;
  return PULSE_FLOOR + (1 - PULSE_FLOOR) * (0.5 + 0.5 * Math.cos((2 * Math.PI * into) / PULSE_STEPS));
}

export interface HiddenLedges {
  /** The ledges' loose meshes, to add to the gameplay scene. */
  readonly meshes: readonly Mesh[];
  /** Shows each ledge that is solid in `run` and hides the rest. Call once per rendered frame. */
  readonly frame: (run: RunState, now: number) => void;
}

/**
 * Lumen's ledges: gone until they are solid, faded in when Lumen shows them, pulsing through its last 1.5 seconds.
 * A ledge shown in full and not pulsing is seated in the terrain, so it joins the rock it touches and costs no draw call.
 * `pieces` may hold other lanes' pieces; a ledge's piece is the one made from its rect.
 */
export function createHiddenLedges(platforms: readonly HiddenPlatform[], pieces: readonly TerrainPiece[]): HiddenLedges {
  const ledges = platforms.flatMap((platform) => {
    const piece = pieces.find(({ rect }) => rect === platform.rect);
    if (!piece) return [];
    piece.seat(false);
    piece.mesh.visible = false;
    piece.mesh.name = `hidden-ledge-${platform.index}`;
    return [{ platform, piece, shown: 0 }];
  });
  let last = 0;
  return {
    meshes: ledges.map(({ piece }) => piece.mesh),
    frame(run, now) {
      const dt = last === 0 ? 0 : Math.min(0.05, now - last);
      last = now;
      const lumen = run.potion?.kind === 'lumen' ? run.potion : null;
      const pulse = lumen ? endingPulse(lumen) : 1;
      // The pulse touches 1 at each peak, and a ledge seated for that one frame would rebake the rock around it.
      const pulsing = lumen !== null && lumen.stepsLeft <= POTION_ENDING_STEPS;
      for (const ledge of ledges) {
        const solid = isHiddenSolid(run, ledge.platform);
        ledge.shown = solid ? Math.min(1, ledge.shown + dt / FADE_IN) : Math.max(0, ledge.shown - dt / FADE_OUT);
        const steady = solid && ledge.shown === 1 && !pulsing;
        ledge.piece.seat(steady);
        ledge.piece.mesh.visible = !steady && ledge.shown > 0;
        ledge.piece.setOpacity(ledge.shown * pulse);
      }
    },
  };
}
