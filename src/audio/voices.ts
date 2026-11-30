export const MAX_VOICES = 16;

export interface Voice {
  /** Context time the voice falls silent. */
  readonly endsAt: number;
  stop(): void;
}

export interface VoicePool {
  start(voice: Voice, now: number): void;
  size(now: number): number;
}

/** Callers pass `MAX_VOICES - 1`: the wall-slide loop lives outside the pool, so pool plus loop never exceeds the cap. */
export function createVoicePool(cap: number): VoicePool {
  let voices: Voice[] = [];
  const live = (now: number) => {
    voices = voices.filter((voice) => voice.endsAt > now);
    return voices;
  };
  return {
    start(voice, now) {
      const alive = live(now);
      while (alive.length >= cap) alive.shift()?.stop();
      alive.push(voice);
    },
    size: (now) => live(now).length,
  };
}
