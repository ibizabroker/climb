import { TextureLoader, type Texture } from 'three';

const loaded = new Map<string, Texture>();

/** The texture at `url`, one for the page, so a second scenery costs no second atlas in memory. */
export function textureAt(url: string): Texture {
  const texture = loaded.get(url) ?? new TextureLoader().load(url);
  loaded.set(url, texture);
  return texture;
}
