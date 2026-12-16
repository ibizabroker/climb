import { scoreSteps, type Score } from '../../src/standings/contract.js';

/** Where a command talks to the person running it. */
export interface Io {
  out(line: string): void;
  /** True only for an explicit yes. */
  ask(question: string): Promise<boolean>;
}

/** A time in sim steps (1/120 s) as m:ss.cc. */
export function timeText(steps: number): string {
  const centis = Math.floor((steps * 100) / 120);
  const minutes = Math.floor(centis / 6000);
  const rest = centis - minutes * 6000;
  return `${minutes}:${String(Math.floor(rest / 100)).padStart(2, '0')}.${String(rest % 100).padStart(2, '0')}`;
}

export const scoreText = (score: Score): string => `${timeText(scoreSteps(score))}, ${score.deaths} deaths, ${score.collectibles} seeds`;
