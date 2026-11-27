export interface PressLatencies {
  readonly touchToStepMs: number;
  readonly handlerToStepMs: number;
}

export interface PressLatency {
  pressed: (stamp: number, heardAt: number) => void;
  stepped: (stepTime: number, now: number) => PressLatencies[];
}

interface Waiting {
  readonly stamp: number;
  readonly heardAt: number;
}

export function createPressLatency(): PressLatency {
  let waiting: Waiting[] = [];
  return {
    pressed: (stamp, heardAt) => void waiting.push({ stamp, heardAt }),
    stepped(stepTime, now) {
      const applied = waiting.filter((press) => press.stamp <= stepTime);
      if (applied.length === 0) return [];
      waiting = waiting.filter((press) => press.stamp > stepTime);
      return applied.map((press) => ({
        touchToStepMs: now - press.stamp,
        handlerToStepMs: now - press.heardAt,
      }));
    },
  };
}
