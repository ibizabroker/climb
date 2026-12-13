import { describe, expect, it } from 'vitest';
import { loadWorld } from '../level/worlds';
import type { RunEvent } from '../sim/events';
import { GAMER_START, NEW_CLIMB, startRun } from '../sim/run-types';
import type { InputFrame } from '../sim/types';
import type { Recording } from '../store/recording';
import { chainSteps } from './contract';
import { arrives, biomeSplits, followChain, newChain, saveLink, type ChainRecorder } from './record';

const IDLE: InputFrame = { move: 0, jumpHeld: false, jumpPressed: false, dashHeld: false, dashPressed: false };
const RIGHT: InputFrame = { ...IDLE, move: 1 };
const JUMP: InputFrame = { ...IDLE, jumpHeld: true, jumpPressed: true };
const run = startRun(loadWorld('biome-1'), NEW_CLIMB);
const gamerRun = startRun(loadWorld('biome-1'), GAMER_START);

function feed(chain: ChainRecorder, frames: readonly InputFrame[], events: readonly RunEvent[] = []): void {
  frames.forEach((frame, index) => chain.step(frame, run, index === frames.length - 1 ? events : []));
}

const finish: RunEvent[] = [{ kind: 'biomeFinished', steps: 3 }];

describe('a chain as it records', () => {
  it('keeps one row for a run of equal frames', () => {
    const chain = newChain('normal');
    feed(chain, [RIGHT, RIGHT, JUMP, RIGHT, RIGHT, RIGHT]);
    expect(chain.recording(6)?.chain).toEqual({ mode: 'normal', first: [[2, 1, 0, 0, 0, 0], [1, 0, 1, 1, 0, 0], [3, 1, 0, 0, 0, 0]], rest: [] });
  });

  it('counts each death and the seeds held at each finish', () => {
    const chain = newChain('normal');
    feed(chain, [IDLE], [{ kind: 'died', cause: 'thorns' }]);
    feed(chain, [IDLE], [{ kind: 'died', cause: 'thorns' }]);
    const holding = { ...run, taken: run.taken.map((_, index) => index < 2) as unknown as typeof run.taken };
    chain.step(IDLE, holding, finish);
    expect(chain.tally()).toEqual({ deaths: 2, collectibles: 2 });
  });

  it('stores a cut that later frames do not change', () => {
    const chain = newChain('normal');
    feed(chain, [RIGHT, RIGHT]);
    const cut = chain.recording(2);
    feed(chain, [RIGHT, IDLE]);
    expect(cut).toMatchObject({ chain: { first: [[2, 1, 0, 0, 0, 0]] }, world: 'biome-1', steps: 2, finished: false });
  });
});

describe('the links between pieces', () => {
  const stored = (over: Partial<Recording> = {}): Recording => ({
    chain: { mode: 'normal', first: [[5, 1, 0, 0, 0, 0]], rest: [] },
    world: 'biome-1',
    steps: 5,
    finished: false,
    deaths: 1,
    collectibles: 0,
    ...over,
  });

  it('continues a Normal chain only from the save it was cut beside', () => {
    expect(saveLink(stored(), 'biome-1', 5)).toBe('continue');
    expect(saveLink(stored(), 'biome-1', 6)).toBeNull();
    expect(saveLink(stored(), 'biome-2', 5)).toBeNull();
    expect(saveLink(stored({ chain: { mode: 'gamer', first: [], rest: [] } }), 'biome-1', 5)).toBeNull();
  });

  it('follows a finish through the gate, on arrival or from the arrival save', () => {
    const done = stored({ finished: true });
    expect(saveLink(done, 'biome-2', 0)).toBe('gate');
    expect(saveLink(done, 'biome-2', 40)).toBeNull();
    expect(saveLink(done, 'biome-1', 5)).toBeNull();
    expect(arrives(done, 'biome-2', 'normal')).toBe(true);
    expect(arrives(done, 'biome-2', 'gamer')).toBe(false);
    expect(arrives(done, 'biome-3', 'normal')).toBe(false);
    expect(arrives(stored(), 'biome-2', 'normal')).toBe(false);
  });

  it('opens a piece after the stored ones and carries the tally on', () => {
    const chain = followChain(stored(), 'continue', 'biome-1');
    feed(chain, [JUMP]);
    chain.restart();
    feed(chain, [IDLE, IDLE], [{ kind: 'died', cause: 'thorns' }]);
    expect(chain.recording(9)?.chain.rest).toEqual([
      { link: 'continue', frames: [[1, 0, 1, 1, 0, 0]] },
      { link: 'restart', frames: [[2, 0, 0, 0, 0, 0]] },
    ]);
    expect(chain.tally()).toEqual({ deaths: 2, collectibles: 0 });
  });

  it('keeps a Gamer death or Restart above Biome 1 in the chain', () => {
    const chain = followChain(stored({ chain: { mode: 'gamer', first: [[5, 1, 0, 0, 0, 0]], rest: [] }, finished: true }), 'gate', 'biome-2');
    feed(chain, [RIGHT], [{ kind: 'died', cause: 'thorns' }]);
    feed(chain, [IDLE], [{ kind: 'respawned' }]);
    chain.restart();
    expect(chain.recording(0)?.chain.rest.map(({ link }) => link)).toEqual(['gate', 'restart']);
    expect(chain.tally().deaths).toBe(2);
  });
});

describe('a Gamer climb in Biome 1', () => {
  it('begins the chain again on the step a death respawns', () => {
    const chain = newChain('gamer');
    feed(chain, [RIGHT, RIGHT], [{ kind: 'died', cause: 'thorns' }]);
    chain.step(IDLE, gamerRun, [{ kind: 'respawned' }]);
    feed(chain, [JUMP]);
    expect(chain.recording(1)).toMatchObject({ chain: { mode: 'gamer', first: [[1, 0, 1, 1, 0, 0]], rest: [] }, deaths: 0 });
  });

  it('begins it again on Restart', () => {
    const chain = newChain('gamer');
    feed(chain, [RIGHT, RIGHT], [{ kind: 'died', cause: 'thorns' }]);
    chain.restart();
    expect(chain.recording(0)).toMatchObject({ chain: { first: [], rest: [] }, deaths: 0 });
  });
});

describe('the whole run', () => {
  it('claims the splits it is given and the tally it counted', () => {
    const chain = newChain('normal');
    feed(chain, [RIGHT, RIGHT, RIGHT], finish);
    expect(chain.upload([3, 4, 5])).toEqual({
      v: 1,
      sim: 1,
      claimed: { splits: [3, 4, 5], deaths: 0, collectibles: 0 },
      chain: { mode: 'normal', first: [[3, 1, 0, 0, 0, 0]], rest: [] },
    });
  });

  it('is null before a finish, or after a frame past it', () => {
    const unfinished = newChain('normal');
    feed(unfinished, [RIGHT]);
    expect(unfinished.upload([1, 0, 0])).toBeNull();

    const overrun = newChain('normal');
    feed(overrun, [RIGHT], finish);
    feed(overrun, [RIGHT]);
    expect(overrun.recording(2)).toBeNull();
    expect(overrun.upload([1, 0, 0])).toBeNull();
  });

  it('sends a run of any length', () => {
    const tenHours = 10 * 3600 * 120;
    const long = newChain('normal');
    for (let i = 0; i < tenHours - 1; i++) long.step(i % 2 ? RIGHT : { ...RIGHT, jumpHeld: true }, run, []);
    long.step(RIGHT, run, finish);
    const upload = long.upload([tenHours, 0, 0]);
    expect(upload && chainSteps(upload.chain)).toBe(tenHours);
  });

  it('orders the splits up the ladder', () => {
    expect(biomeSplits({ 'biome-3': 30, 'biome-1': 10, 'biome-2': 20 })).toEqual([10, 20, 30]);
  });
});
