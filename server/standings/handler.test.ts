import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIMITS } from './limits.js';
import { addressBlock, handleStandings, type Standings } from './handler.js';

describe('handleStandings with no pepper', () => {
  it('refuses every request as unavailable before it touches the database, and says why once', async () => {
    const untouched = () => {
      throw new Error('the database was reached');
    };
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const pepper of ['', undefined]) {
      const standings = { db: { prepare: untouched, batch: untouched }, pepper, limits: DEFAULT_LIMITS, now: Date.now, visitorView: untouched } as unknown as Standings;
      const reply = await handleStandings(new Request('https://umbo.test/api/standings?op=view&board=normal'), standings);
      expect(reply.status).toBe(503);
      expect(await reply.json()).toEqual({ ok: false, error: { code: 'unavailable' } });
    }
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0])).toContain('STANDINGS_PEPPER');
    logged.mockRestore();
  });
});

describe('addressBlock', () => {
  it('leaves an IPv4 address alone', () => {
    expect(addressBlock('203.0.113.7')).toBe('203.0.113.7');
  });

  it('counts every address of one IPv6 /64 as one, however it is written', () => {
    const block = '2001:db8:1:2::/64';
    expect(addressBlock('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(block);
    expect(addressBlock('2001:0db8:0001:0002::1')).toBe(block);
    expect(addressBlock('2001:db8:1:2::')).toBe(block);
    expect(addressBlock('2001:db8:1:3::1')).not.toBe(block);
  });

  it('reads the IPv4 address out of a mapped one and folds a short IPv6 address', () => {
    expect(addressBlock('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(addressBlock('::1')).toBe('0:0:0:0::/64');
    expect(addressBlock('fe80::1')).toBe('fe80:0:0:0::/64');
  });
});
