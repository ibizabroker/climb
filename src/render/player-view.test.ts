import { LineLoop, Mesh, Scene, Texture } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UMBO } from '../art/umbo/spec';
import { PLAYER_BODY } from '../sim/player';
import { createGlow } from './glow';
import { createPlayerView } from './player-view';

const rasterise = vi.hoisted(() => vi.fn<() => Promise<Texture>>());
vi.mock('./umbo-atlas', async (actual) => ({ ...(await actual()), rasteriseAtlas: rasterise }));

function drawn() {
  const scene = new Scene();
  const view = createPlayerView(scene, PLAYER_BODY, UMBO.palettes.violet, createGlow());
  const find = <T>(kind: new (...args: never[]) => T): T => scene.children.find((c) => c instanceof kind) as T;
  return { view, umbo: find(Mesh), outline: find(LineLoop) };
}

afterEach(() => vi.restoreAllMocks());

describe('createPlayerView', () => {
  it('shows Umbo once the atlas is drawn, and the collision box only when asked', async () => {
    rasterise.mockResolvedValue(new Texture());
    const { view, umbo, outline } = drawn();
    await vi.waitFor(() => expect(umbo.visible).toBe(true));
    expect(outline.visible).toBe(false);
    view.showCollisionBox(true);
    expect(outline.visible).toBe(true);
  });

  it('logs why and keeps the collision box drawn when the atlas cannot be drawn', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    rasterise.mockRejectedValue(new Error('image decode failed'));
    const { view, umbo, outline } = drawn();
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(expect.any(String), expect.any(Error)));
    expect(umbo.visible).toBe(false);
    expect(outline.visible).toBe(true);
    view.showCollisionBox(false);
    expect(outline.visible).toBe(true);
  });
});
