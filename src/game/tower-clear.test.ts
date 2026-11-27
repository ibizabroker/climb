import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { PLAYER_BODY } from '../sim/player';
import { playReplay } from '../sim/replay';
import { TOWER } from '../sim/testkit';
import { STEP_HZ } from '../sim/types';
import { cameraView, followCamera, type CameraState } from './camera';

const load = (name: string) => parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'));

describe('the committed tower replays', () => {
  const clear = playReplay(load('test-tower-clear'), TOWER);

  it('climb from spawn to the top row without dying', () => {
    expect(clear.some((p) => p.mode.kind === 'dead')).toBe(false);
    const last = clear.at(-1)!;
    expect(last.mode.kind).toBe('grounded');
    expect(last.pos.y).toBe(TOWER.height);
  });

  it('take a human-scale climb', () => {
    const seconds = clear.length / STEP_HZ;
    expect(seconds).toBeGreaterThan(45);
    expect(seconds).toBeLessThan(240);
  });

  it('stop on the stair top and on the shaft top for the drive scenarios', () => {
    const stairs = playReplay(load('test-tower-stairs'), TOWER).at(-1)!;
    const shaft = playReplay(load('test-tower-shaft-top'), TOWER).at(-1)!;
    expect([stairs.mode.kind, stairs.pos.y]).toEqual(['grounded', 69]);
    expect([shaft.mode.kind, shaft.pos.y]).toEqual(['grounded', 169]);
  });

  it('climb the corner band alone, from standing on the shaft top', () => {
    const corner = playReplay(load('test-tower-corner'), TOWER);
    expect(corner.some((p) => p.mode.kind === 'dead')).toBe(false);
    expect([corner.at(-1)?.mode.kind, corner.at(-1)?.pos.y]).toEqual(['grounded', TOWER.height]);
  });

  for (const visibleHeight of [32, 42]) {
    it(`keep the player inside a ${visibleHeight} tile view the whole way`, () => {
      const view = cameraView(visibleHeight, TOWER.height);
      let camera: CameraState = { y: view.minY };
      let worst = Infinity;
      for (const player of clear) {
        camera = followCamera(camera, player, view);
        const bottom = camera.y - visibleHeight / 2;
        const top = camera.y + visibleHeight / 2;
        worst = Math.min(worst, player.pos.y - bottom, top - (player.pos.y + PLAYER_BODY.height));
      }
      expect(worst).toBeGreaterThan(0);
    });
  }
});
