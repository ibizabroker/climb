import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_INFLATED_BYTES, MAX_UPLOAD_BYTES, type RunUpload } from '../../src/standings/contract';
import { seedsInClimb } from '../../src/standings/verify';
import { decodeJson, parsePost, parseUpload, readBody } from './wire';

const upload = (steps = 10): RunUpload => ({
  v: 1,
  sim: 1,
  claimed: { splits: [steps, 5, 1], deaths: 0, collectibles: 4 },
  chain: { mode: 'normal', first: [[steps, 1, 0, 0, 0, 0]], rest: [{ link: 'gate', frames: [[5, 0, 1, 1, 0, 0]] }] },
});

const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request('http://x/api/standings', { method: 'POST', body, headers });

describe('readBody', () => {
  it('reads a body under the limit', async () => {
    const body = await readBody(post('hello'));
    expect(body.ok && new TextDecoder().decode(body.value)).toBe('hello');
  });

  it('refuses a body over the limit as it arrives, whatever it declares', async () => {
    expect(await readBody(post('x'.repeat(MAX_UPLOAD_BYTES + 1)))).toEqual({ ok: false, fault: 'too-large' });
    expect(await readBody(post('x', { 'content-length': String(MAX_UPLOAD_BYTES + 1) }))).toEqual({ ok: false, fault: 'too-large' });
  });
});

describe('decodeJson', () => {
  it('tells gzip from JSON by the magic bytes', () => {
    const json = JSON.stringify({ a: 1 });
    expect(decodeJson(Buffer.from(json))).toEqual({ ok: true, value: { a: 1 } });
    expect(decodeJson(gzipSync(json))).toEqual({ ok: true, value: { a: 1 } });
  });

  it('refuses a body that inflates past the limit and one that is not JSON', () => {
    expect(decodeJson(gzipSync(Buffer.alloc(MAX_INFLATED_BYTES + 1, 32)))).toEqual({ ok: false, fault: 'too-large' });
    expect(decodeJson(Buffer.from('{nope'))).toEqual({ ok: false, fault: 'malformed' });
    expect(decodeJson(Buffer.from([0x1f, 0x8b, 1, 2, 3]))).toEqual({ ok: false, fault: 'malformed' });
  });
});

describe('parseUpload', () => {
  it('takes a well formed run', () => {
    expect(parseUpload(upload())).toEqual({ ok: true, value: upload() });
  });

  it('takes a long run whose chain fits its claim', () => {
    expect(parseUpload(upload(10 * 3600 * 120)).ok).toBe(true);
  });

  it('takes a run of any length', () => {
    expect(parseUpload(upload(25 * 3600 * 120)).ok).toBe(true);
  });

  it('takes a claim of every seed in the climb', () => {
    expect(parseUpload({ ...upload(), claimed: { ...upload().claimed, collectibles: seedsInClimb() } }).ok).toBe(true);
  });

  it('refuses a tiny upload whose chain is longer than its claim', () => {
    const endless = { ...upload(), chain: { ...upload().chain, first: [[Number.MAX_SAFE_INTEGER, 0, 0, 0, 0, 0]] } };
    expect(parseUpload(endless)).toEqual({ ok: false, fault: 'malformed' });
  });

  it.each([
    ['a null', null],
    ['a wrong version', { ...upload(), v: 2 }],
    ['a negative death count', { ...upload(), claimed: { splits: [1, 2, 3], deaths: -1, collectibles: 0 } }],
    ['a fractional split', { ...upload(), claimed: { splits: [1.5, 2, 3], deaths: 0, collectibles: 0 } }],
    ['more collectibles than the climb holds', { ...upload(), claimed: { ...upload().claimed, collectibles: seedsInClimb() + 1 } }],
    ['a biome of no steps', { ...upload(), claimed: { splits: [10, 0, 5], deaths: 0, collectibles: 0 } }],
    ['more deaths than steps', { ...upload(), claimed: { ...upload().claimed, deaths: 17 } }],
    ['two splits', { ...upload(), claimed: { splits: [1, 2], deaths: 0, collectibles: 0 } }],
    ['an unknown mode', { ...upload(), chain: { ...upload().chain, mode: 'easy' } }],
    ['an unknown link', { ...upload(), chain: { ...upload().chain, rest: [{ link: 'warp', frames: [] }] } }],
    ['a zero step row', { ...upload(), chain: { ...upload().chain, first: [[0, 0, 0, 0, 0, 0]] } }],
    ['a row with a bad move', { ...upload(), chain: { ...upload().chain, first: [[1, 2, 0, 0, 0, 0]] } }],
    ['a row with a bad flag', { ...upload(), chain: { ...upload().chain, first: [[1, 0, 2, 0, 0, 0]] } }],
  ])('refuses %s as malformed', (_name, value) => {
    expect(parseUpload(value)).toEqual({ ok: false, fault: 'malformed' });
  });
});

describe('parsePost', () => {
  const key = 'UMBO-7QK2-M9XF';

  it('takes a submit and a rename', () => {
    expect(parsePost({ op: 'submit', key, name: 'Ann', device: 'phone', run: upload() })).toMatchObject({ ok: true, value: { op: 'submit', device: 'phone' } });
    expect(parsePost({ op: 'rename', key, name: 'Bea' })).toEqual({ ok: true, value: { op: 'rename', key, name: 'Bea' } });
  });

  it('refuses a key that is not in the canonical form, an unknown op and an unknown device', () => {
    expect(parsePost({ op: 'rename', key: 'umbo-7qk2-m9xf', name: 'Bea' }).ok).toBe(false);
    expect(parsePost({ op: 'delete', key, name: 'Bea' }).ok).toBe(false);
    expect(parsePost({ op: 'submit', key, name: 'Ann', device: 'tv', run: upload() }).ok).toBe(false);
  });
});
