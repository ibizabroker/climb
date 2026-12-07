import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseReplay } from '../debug/replay-json';
import { PLAYER_BODY, stepPlayer } from '../sim/player';
import { playReplay } from '../sim/replay';
import { TOWER } from '../sim/testkit';
import { IDLE_FRAME, STEP_HZ } from '../sim/types';
import { cameraView, followCamera, type CameraState } from './camera';

const load = (name: string) => parseReplay(readFileSync(`scripts/replays/${name}.json`, 'utf8'), () => TOWER).replay;

describe('the committed tower replays', () => {
  const clearReplay = load('test-tower-clear');
  const clear = playReplay(clearReplay, TOWER).map((run) => run.player);

  it('kill the fall off the shaft top that brushes the shaft wall once, 20 tiles down', () => {
    const edge = load('test-tower-shaft-edge');
    let player = playReplay(edge, TOWER).at(-1)!.player;
    const brushBelow = player.pos.y - 20;
    let slideSteps = 0;
    for (let step = 0; step < 10 * STEP_HZ && player.mode.kind !== 'grounded' && player.mode.kind !== 'dead'; step++) {
      const move = slideSteps === 0 && player.pos.y < brushBelow ? -1 : 0;
      player = stepPlayer(player, { ...IDLE_FRAME, move, jumpHeld: false, jumpPressed: false }, TOWER, edge.tuning);
      if (player.mode.kind === 'wallSlide') slideSteps++;
    }
    expect(slideSteps).toBe(1);
    expect(player.mode.kind).toBe('dead');
  });

  for (const visibleHeight of [32, 42]) {
    it(`keep the player inside a ${visibleHeight} tile view the whole way`, () => {
      const view = cameraView(visibleHeight, TOWER.height, clearReplay.tuning);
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
