import { describe, expect, it } from 'vitest';
import type { Score } from '../../src/standings/contract.js';
import { gzipChain } from '../../src/standings/client.js';
import { normalChain } from '../../src/standings/fixtures.js';
import { verdictOf } from '../../src/standings/verify.js';
import { gunzip, judgeRecording, parseChain } from './replay.js';

const gzipped = async (value: unknown): Promise<Uint8Array> => new Uint8Array(await new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

describe('judging a recording', () => {
  const chain = normalChain();
  const real = verdictOf(chain);
  if (!real.ok) throw new Error('the fixture chain must replay');
  const claimed = real.score;
  const faster: Score = { ...claimed, splits: [claimed.splits[0] - 1, claimed.splits[1], claimed.splits[2]] };

  it('passes a chain that replays to exactly its claim and fails one claiming a better time', async () => {
    const recording = new Uint8Array(await (await gzipChain(chain))!.arrayBuffer());
    expect(await judgeRecording(recording, claimed, 'normal')).toEqual({ ok: true });
    const fake = await judgeRecording(recording, faster, 'normal');
    expect(fake).toMatchObject({ ok: false, reason: expect.stringContaining('more than the') });
  }, 30_000);

  it('fails a chain on the wrong board and a claim of a seed the replay did not take', async () => {
    const recording = await gzipped(chain);
    expect(await judgeRecording(recording, claimed, 'gamer')).toMatchObject({ ok: false, reason: expect.stringContaining('normal run on the gamer board') });
    expect(await judgeRecording(recording, { ...claimed, collectibles: claimed.collectibles + 1 }, 'normal')).toMatchObject({ ok: false, reason: expect.stringContaining('not the claimed') });
  }, 30_000);

  it('fails what is not a gzip stream, not JSON, or not a chain, without throwing', async () => {
    expect(await judgeRecording(new Uint8Array([1, 2, 3]), claimed, 'normal')).toMatchObject({ ok: false });
    expect(await judgeRecording(await gzipped('hello'), claimed, 'normal')).toMatchObject({ ok: false, reason: 'the recording is not a run chain' });
    expect(await judgeRecording(await gzipped({ mode: 'normal', first: [[0, 9, 0, 0, 0, 0]], rest: [] }), claimed, 'normal')).toMatchObject({ ok: false });
  });

  it('stops inflating a recording past the limit', async () => {
    const bomb = await gzipped('x'.repeat(100_000));
    expect(await gunzip(bomb, 1000)).toBeNull();
    expect((await gunzip(bomb))?.length).toBe(100_002);
  });

  it('reads only the shape the browser sends', () => {
    expect(parseChain(chain)).not.toBeNull();
    expect(parseChain({ ...chain, rest: [{ link: 'teleport', frames: [] }] })).toBeNull();
    expect(parseChain({ ...chain, mode: 'hard' })).toBeNull();
  });
});
