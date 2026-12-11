import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Writes a placeholder clip for every film slot into public/films/, where the real films go under the same names: 1080x1920
 * at 60 fps, 3 s, with a tone of its own per slot, as MP4 (H.264, AAC) and WebM (VP9, Opus).
 * Run `node scripts/films-placeholders.mjs`; it needs ffmpeg. The clips stay out of git, through a .gitignore it writes
 * beside them that names each one. To commit a real film, delete its line from that file.
 */
const SLOTS = ['biome1-start', 'biome1-end', 'biome2-start', 'biome2-end', 'biome3-start', 'biome3-end'];
const dir = new URL('../public/films/', import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const inputs = (index) => [
  '-f', 'lavfi', '-i', `${index % 2 === 0 ? 'testsrc' : 'testsrc2'}=size=1080x1920:rate=60:duration=3`,
  '-f', 'lavfi', '-i', `sine=frequency=${220 * (index + 1)}:duration=3`,
];
const ENCODERS = {
  mp4: ['-c:v', 'libx264', '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p', '-crf', '30', '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart'],
  webm: ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '40', '-b:v', '0', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-c:a', 'libopus', '-b:a', '48k'],
};

const written = [];
SLOTS.forEach((slot, index) => {
  for (const [ext, encoder] of Object.entries(ENCODERS)) {
    const out = join(dir, `${slot}.${ext}`);
    const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs(index), ...encoder, '-shortest', out], { stdio: 'inherit' });
    if (run.status !== 0) {
      console.error(`ffmpeg failed for ${slot}.${ext}`);
      process.exit(1);
    }
    written.push(`${slot}.${ext}`);
  }
});
writeFileSync(join(dir, '.gitignore'), `${['.gitignore', ...written].join('\n')}\n`);
console.log(`wrote ${written.length} placeholder clips to public/films/`);
