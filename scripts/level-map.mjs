// Writes a PNG map of a registered world: one colour per tile kind, lantern ids and section edges labelled.
// usage: npm run level:map -- <world id ...|--all> [--out dir]   (default out: /tmp/climb-level-map)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { runnerImport } from 'vite';
import { parseArgs } from './lib/browser.mjs';

const root = new URL('..', import.meta.url).pathname;
const load = async (path) => (await runnerImport(new URL(`../${path}`, import.meta.url).pathname, { root, logLevel: 'error' })).module;

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
  return Buffer.concat([head, data, crc]);
}

/** An 8-bit RGBA PNG, every scanline with filter 0. */
function encodePng({ width, height, rgba }) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const { positional, flags } = parseArgs(process.argv.slice(2), { valueFlags: ['out'], boolFlags: ['all'] });
const [{ WORLDS, loadWorld, worldIdOf }, { mapOf, MAP_SCALE }] = await Promise.all([load('src/level/worlds.ts'), load('src/level/map.ts')]);
const ids = flags.all ? Object.keys(WORLDS) : positional;
const unknown = ids.filter((id) => !worldIdOf(id));
if (ids.length === 0 || unknown.length) {
  console.error(`${unknown.length ? `unknown world ${unknown.join(', ')}\n` : ''}usage: npm run level:map -- <${Object.keys(WORLDS).join('|')}>... | --all [--out dir]`);
  process.exit(2);
}
const out = flags.out ?? '/tmp/climb-level-map';
mkdirSync(out, { recursive: true });
for (const id of ids) {
  const world = loadWorld(id);
  const image = mapOf(world);
  const path = join(out, `${id}.png`);
  writeFileSync(path, encodePng(image));
  console.log(JSON.stringify({ id, path, width: image.width, height: image.height, tiles: world.height, scale: MAP_SCALE }));
}
