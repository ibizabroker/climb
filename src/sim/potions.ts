import type { HiddenPlatform } from '../level/entities';
import type { ActivePotion, RunState, SystemStep } from './run-types';
import type { Tuning } from './tuning';

/** The tuning the player moves with while `potion` lasts. No potion changes it yet. */
export const effectiveTuning: (tuning: Tuning, potion: ActivePotion | null) => Tuning = (tuning) => tuning;

export const isHiddenSolid: (run: RunState, platform: HiddenPlatform) => boolean = (run) => run.potion?.kind === 'lumen';

/** Takes the potion the player touches, counts the active one down, and returns spent spots. Nothing is taken yet. */
export const stepPotions: SystemStep = (run) => run;
